package com.ngyisland.mobile.shared.reminder

import com.ngyisland.mobile.shared.db.LocalSnoozeEntity
import com.ngyisland.mobile.shared.db.ReminderPlanDao
import com.ngyisland.mobile.shared.db.ReminderPlanEntity
import com.ngyisland.mobile.shared.sample.SampleClock
import com.ngyisland.mobile.shared.sample.SystemSampleClock
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

interface SystemAlarmScheduler {
    fun scheduleExactAlarm(
        accountScope: String,
        todoId: String,
        reminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit>

    fun cancelAlarm(accountScope: String, todoId: String)

    fun scheduleLocalSnooze(
        snoozeId: String,
        accountScope: String,
        todoId: String,
        parentReminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit>

    fun cancelLocalSnooze(snoozeId: String)
}

interface ReminderNotificationGateway {
    fun showBatch(batch: ReminderNotificationBatch)
    fun cancelNotification(accountScope: String, todoId: String)
    fun showTestNotification()
}

data class ReconciliationSummary(
    val registeredCount: Int,
    val cancelledCount: Int,
    val compensatedCount: Int,
    val overdueCount: Int,
    val blockedCount: Int,
    val failedCount: Int,
)

enum class NotificationActionResult {
    APPLIED,
    REJECTED_LOCKED,
    REJECTED_STALE_OR_MISSING,
    SCHEDULING_FAILED,
}

/**
 * 统一提醒引擎（覆盖 P1 02/03/04/05）：
 * - 持久化优先于 AlarmManager 登记，仅系统接收后记为 REGISTERED
 * - 标题修改不递增 reminderVersion，改期必产生新轮次
 * - 触发保留 remindAtMs，本机按 lastFiredVersion 去重
 * - 同分钟合成一组、响一次，各成员可独立操作
 * - 10 分钟稍后仅本机执行，不改共享时间，改期/取消/完成/删除时自动撤销
 * - 恢复与补偿严格以 targetAtMs 起算：<= 15 分钟合并补响一次，> 15 分钟仅标逾期
 */
class ReminderEngine(
    private val dao: ReminderPlanDao,
    private val alarmScheduler: SystemAlarmScheduler,
    private val notificationGateway: ReminderNotificationGateway,
    private val permissionProvider: () -> ReminderPermissionState,
    private val clock: SampleClock = SystemSampleClock,
) {
    private val gate = Mutex()

    internal suspend fun <T> serialized(block: suspend () -> T): T = gate.withLock { block() }

    private fun deliver(batch: ReminderNotificationBatch): Boolean = try {
        notificationGateway.showBatch(batch)
        true
    } catch (_: SecurityException) {
        false
    }

    fun observeActivePlans(accountScope: String): Flow<List<ReminderPlan>> =
        dao.observeActivePlans(accountScope).map { list -> list.map { it.toDomain() } }

    suspend fun upsertTodoReminder(
        accountScope: String,
        todoId: String,
        title: String,
        businessDate: String,
        remindAtMs: Long?,
        completed: Boolean = false,
        deleted: Boolean = false,
        explicitReminderVersion: Long? = null,
    ): ReminderPlan = gate.withLock {
        // All alarm callbacks and user edits are serialized with this write.
        persist(accountScope, todoId, title, businessDate, remindAtMs, completed, deleted, explicitReminderVersion)
    }

    internal suspend fun mergeRemote(
        accountScope: String, todoId: String, title: String, businessDate: String,
        remindAtMs: Long?, completed: Boolean, deleted: Boolean, version: Long,
        mayReplace: suspend () -> Boolean,
    ) = gate.withLock {
        if (mayReplace()) persist(accountScope,todoId,title,businessDate,remindAtMs,completed,deleted,version)
    }

    private suspend fun persist(
        accountScope: String, todoId: String, title: String, businessDate: String,
        remindAtMs: Long?, completed: Boolean, deleted: Boolean, explicitReminderVersion: Long?,
    ): ReminderPlan {
        val now = clock.nowMs()
        val existing = dao.findPlan(accountScope, todoId)?.toDomain()
        val timeChanged = existing != null && existing.remindAtMs != remindAtMs
        val nextVersion = when {
            explicitReminderVersion != null -> explicitReminderVersion
            existing == null -> if (remindAtMs != null) 1L else 0L
            timeChanged -> existing.reminderVersion + 1L
            else -> existing.reminderVersion
        }

        // 若改期、清除时间、完成或删除，立即撤销关联本机稍后提醒
        if (timeChanged || remindAtMs == null || completed || deleted) {
            cancelActiveSnoozes(accountScope, todoId)
        }
        if (deleted || completed || timeChanged || remindAtMs == null) {
            notificationGateway.cancelNotification(accountScope, todoId)
        }

        val initialState = when {
            deleted || completed || remindAtMs == null -> RegistrationState.CANCELLED
            existing != null && !timeChanged &&
                existing.registrationState == RegistrationState.REGISTERED &&
                existing.registeredVersion == nextVersion -> RegistrationState.REGISTERED
            else -> RegistrationState.PENDING
        }

        val persisted = ReminderPlan(
            accountScope = accountScope,
            todoId = todoId,
            title = title.trim(),
            businessDate = businessDate,
            remindAtMs = remindAtMs,
            reminderVersion = nextVersion,
            completed = completed,
            deleted = deleted,
            registrationState = initialState,
            registeredVersion = if (initialState == RegistrationState.REGISTERED) existing?.registeredVersion else null,
            registeredAtMs = if (initialState == RegistrationState.REGISTERED) existing?.registeredAtMs else null,
            lastFiredVersion = if (timeChanged) null else existing?.lastFiredVersion,
            lastFiredAtMs = existing?.lastFiredAtMs,
            overdueFlag = if (timeChanged || completed || deleted || remindAtMs == null) false else existing?.overdueFlag ?: false,
            updatedAtMs = now,
        )
        // 1) 先持久化计划与轮次
        dao.upsertPlan(persisted.toEntity())

        // 2) 再与 AlarmManager 同步
        if (!persisted.isActiveForScheduling) {
            alarmScheduler.cancelAlarm(accountScope, todoId)
            return persisted
        }

        val targetAt = persisted.remindAtMs ?: return persisted
        val perm = permissionProvider()
        if (!perm.canScheduleExactReminders) {
            alarmScheduler.cancelAlarm(accountScope, todoId)
            val blocked = persisted.copy(
                registrationState = RegistrationState.BLOCKED_PERMISSION,
                registeredVersion = null,
                registeredAtMs = null,
            )
            dao.upsertPlan(blocked.toEntity())
            return blocked
        }

        if (targetAt > now && persisted.registeredVersion != persisted.reminderVersion) {
            val scheduled = alarmScheduler.scheduleExactAlarm(
                accountScope = accountScope,
                todoId = todoId,
                reminderVersion = persisted.reminderVersion,
                triggerAtMs = targetAt,
            )
            val updated = if (scheduled.isSuccess) {
                persisted.copy(
                    registrationState = RegistrationState.REGISTERED,
                    registeredVersion = persisted.reminderVersion,
                    registeredAtMs = clock.nowMs(),
                )
            } else {
                persisted.copy(
                    registrationState = RegistrationState.FAILED,
                    registeredVersion = null,
                    registeredAtMs = null,
                )
            }
            dao.upsertPlan(updated.toEntity())
            return updated
        }

        return persisted
    }

    /**
     * 到点回调：复核账号、开关、权限、有效性、轮次与去重；同分钟成员合成一组只响一次。
     */
    suspend fun onAlarmFired(
        accountScope: String,
        minuteBucket: Long,
        expectedTodoId: String? = null,
        expectedVersion: Long? = null,
    ): ReminderNotificationBatch? = gate.withLock {
        val perm = permissionProvider()
        if (!perm.localRemindersEnabled || !perm.notificationsGranted || !perm.channelEnabled) {
            return null
        }

        val now = clock.nowMs()
        val all = dao.listAllForAccount(accountScope).map { it.toDomain() }
        val dueCandidates = all.filter { plan ->
            if (!plan.isActiveForScheduling) return@filter false
            val targetAt = plan.remindAtMs ?: return@filter false
            if (targetAt / 60_000L != minuteBucket) return@filter false
            if (targetAt > now) return@filter false // 绝不提前
            if (plan.lastFiredVersion == plan.reminderVersion) return@filter false
            if (now - targetAt > ReminderConstants.COMPENSATION_WINDOW_MS) {
                if (!plan.overdueFlag) dao.upsertPlan(plan.copy(overdueFlag = true).toEntity())
                return@filter false
            }
            if (expectedTodoId != null && plan.todoId == expectedTodoId && expectedVersion != null) {
                plan.reminderVersion == expectedVersion
            } else {
                true
            }
        }

        if (dueCandidates.isEmpty()) return null

        val items = dueCandidates.map { plan ->

            ReminderNotificationItem(
                accountScope = plan.accountScope,
                todoId = plan.todoId,
                reminderVersion = plan.reminderVersion,
                targetAtMs = plan.remindAtMs!!,
                unlockedTitle = plan.title,
            )
        }

        val batch = ReminderNotificationBatch(
            groupKey = items.first().groupKey,
            alertOnce = all.none {
                it.lastFiredAtMs?.div(60_000L) == minuteBucket ||
                    (it.minuteBucket == minuteBucket && it.lastFiredVersion == it.reminderVersion)
            },
            items = items,
        )
        if (!deliver(batch)) return null
        for (plan in dueCandidates) {
            dao.upsertPlan(plan.copy(lastFiredVersion = plan.reminderVersion, lastFiredAtMs = now, overdueFlag = false).toEntity())
        }
        return batch
    }

    /**
     * 本机 10 分钟稍后到点回调：不被常规版本防重吞掉，自动读取最新标题。
     */
    suspend fun onLocalSnoozeFired(snoozeId: String): ReminderNotificationBatch? =
        gate.withLock { fireSnooze(snoozeId) }

    private suspend fun fireSnooze(snoozeId: String): ReminderNotificationBatch? {
        val perm = permissionProvider()
        if (!perm.localRemindersEnabled || !perm.notificationsGranted || !perm.channelEnabled) {
            return null
        }
        val snooze = dao.findSnooze(snoozeId) ?: return null
        if (!snooze.active) return null
        val plan = dao.findPlan(snooze.accountScope, snooze.todoId)?.toDomain() ?: return null
        if (!plan.isActiveForScheduling || plan.reminderVersion != snooze.parentReminderVersion) {
            dao.upsertSnooze(snooze.copy(active = false))
            return null
        }
        val now = clock.nowMs()
        if (snooze.snoozeUntilMs > now) return null

        if (now - snooze.snoozeUntilMs > ReminderConstants.COMPENSATION_WINDOW_MS) {
            dao.upsertSnooze(snooze.copy(active = false))
            return null
        }
        val item = ReminderNotificationItem(
            accountScope = plan.accountScope,
            todoId = plan.todoId,
            reminderVersion = plan.reminderVersion,
            targetAtMs = snooze.snoozeUntilMs,
            unlockedTitle = plan.title, // 仅改标题时展示新标题
            isSnooze = true,
            snoozeId = snooze.snoozeId,
        )
        val batch = ReminderNotificationBatch(
            groupKey = "ngy_snooze_${snooze.snoozeId}",
            alertOnce = true,
            items = listOf(item),
        )
        if (!deliver(batch)) return null
        dao.upsertSnooze(snooze.copy(active = false, firedAtMs = now))
        return batch
    }

    /**
     * 解锁后的通知「完成」操作：未解锁或旧通知直接拒绝。
     */
    suspend fun completeFromNotification(
        accountScope: String,
        todoId: String,
        expectedVersion: Long,
        isDeviceUnlocked: Boolean,
    ): NotificationActionResult = gate.withLock {
        if (!isDeviceUnlocked) return NotificationActionResult.REJECTED_LOCKED
        val plan = dao.findPlan(accountScope, todoId)?.toDomain()
            ?: return NotificationActionResult.REJECTED_STALE_OR_MISSING
        if (plan.deleted || plan.completed || plan.reminderVersion != expectedVersion) {
            return NotificationActionResult.REJECTED_STALE_OR_MISSING
        }
        persist(
            accountScope = accountScope,
            todoId = todoId,
            title = plan.title,
            businessDate = plan.businessDate,
            remindAtMs = plan.remindAtMs,
            completed = true,
            deleted = false,
            explicitReminderVersion = plan.reminderVersion,
        )
        notificationGateway.cancelNotification(accountScope, todoId)
        return NotificationActionResult.APPLIED
    }

    /**
     * 解锁后的通知「稍后 10 分钟」操作：仅本机执行，不改共享 remindAtMs。
     */
    suspend fun snoozeFromNotification(
        accountScope: String,
        todoId: String,
        expectedVersion: Long,
        isDeviceUnlocked: Boolean,
    ): NotificationActionResult = gate.withLock {
        if (!isDeviceUnlocked) return NotificationActionResult.REJECTED_LOCKED
        val plan = dao.findPlan(accountScope, todoId)?.toDomain()
            ?: return NotificationActionResult.REJECTED_STALE_OR_MISSING
        if (!plan.isActiveForScheduling || plan.reminderVersion != expectedVersion) {
            return NotificationActionResult.REJECTED_STALE_OR_MISSING
        }
        val now = clock.nowMs()
        val snoozeUntil = now + ReminderConstants.SNOOZE_DURATION_MS
        val snoozeId = "snooze_${accountScope}_${todoId}_${expectedVersion}_$now"
        val entity = LocalSnoozeEntity(
            snoozeId = snoozeId,
            accountScope = accountScope,
            todoId = todoId,
            parentReminderVersion = expectedVersion,
            snoozeUntilMs = snoozeUntil,
            active = true,
            firedAtMs = null,
        )
        cancelActiveSnoozes(accountScope, todoId)
        dao.upsertSnooze(entity)
        val result = alarmScheduler.scheduleLocalSnooze(
            snoozeId = snoozeId,
            accountScope = accountScope,
            todoId = todoId,
            parentReminderVersion = expectedVersion,
            triggerAtMs = snoozeUntil,
        )
        if (result.isFailure) {
            dao.upsertSnooze(entity.copy(active = false))
            return NotificationActionResult.SCHEDULING_FAILED
        }
        notificationGateway.cancelNotification(accountScope, todoId)
        return NotificationActionResult.APPLIED
    }

    /**
     * 恢复与逾期补偿（首次开启、重启解锁、权限恢复、强行停止后重开、换时区、恢复联网）：
     * - 未来项重新登记且不重复登记已登记的同轮次
     * - 迟到 <= 15 分钟（含恰好 15 分钟）且未触发的项合并补响一次
     * - 迟到 > 15 分钟仅标逾期不补响
     */
    suspend fun reconcileAll(accountScope: String, restoreAlarms: Boolean = false): ReconciliationSummary = gate.withLock {
        val now = clock.nowMs()
        val perm = permissionProvider()
        val plans = dao.listAllForAccount(accountScope).map { it.toDomain() }

        var registered = 0
        var cancelled = 0
        var blocked = 0
        var failed = 0
        var overdue = 0
        val compensationItems = mutableListOf<ReminderNotificationItem>()

        for (plan in plans) {
            if (!plan.isActiveForScheduling || !perm.localRemindersEnabled) {
                alarmScheduler.cancelAlarm(accountScope, plan.todoId)
                notificationGateway.cancelNotification(accountScope, plan.todoId)
                if (plan.registrationState != RegistrationState.CANCELLED) {
                    dao.upsertPlan(
                        plan.copy(
                            registrationState = RegistrationState.CANCELLED,
                            registeredVersion = null,
                            registeredAtMs = null,
                        ).toEntity()
                    )
                }
                cancelled++
                continue
            }

            val targetAt = plan.remindAtMs!!
            if (targetAt > now) {
                if (plan.registrationState == RegistrationState.PENDING && plan.lastFiredAtMs != null) {
                    notificationGateway.cancelNotification(accountScope, plan.todoId)
                }
                if (!perm.canScheduleExactReminders) {
                    alarmScheduler.cancelAlarm(accountScope, plan.todoId)
                    dao.upsertPlan(
                        plan.copy(
                            registrationState = RegistrationState.BLOCKED_PERMISSION,
                            registeredVersion = null,
                            registeredAtMs = null,
                        ).toEntity()
                    )
                    blocked++
                } else if (!restoreAlarms && plan.registrationState == RegistrationState.REGISTERED &&
                    plan.registeredVersion == plan.reminderVersion
                ) {
                    // 已登记同轮次，保持幂等不重复登记
                    registered++
                } else {
                    val res = alarmScheduler.scheduleExactAlarm(
                        accountScope = accountScope,
                        todoId = plan.todoId,
                        reminderVersion = plan.reminderVersion,
                        triggerAtMs = targetAt,
                    )
                    if (res.isSuccess) {
                        dao.upsertPlan(
                            plan.copy(
                                registrationState = RegistrationState.REGISTERED,
                                registeredVersion = plan.reminderVersion,
                                registeredAtMs = now,
                                overdueFlag = false,
                            ).toEntity()
                        )
                        registered++
                    } else {
                        dao.upsertPlan(
                            plan.copy(
                                registrationState = RegistrationState.FAILED,
                                registeredVersion = null,
                                registeredAtMs = null,
                            ).toEntity()
                        )
                        failed++
                    }
                }
            } else {
                // 已到期：先看本机是否已触发过同一轮次
                if (plan.lastFiredVersion == plan.reminderVersion) continue
                val delayMs = now - targetAt
                if (delayMs <= ReminderConstants.COMPENSATION_WINDOW_MS) {
                    if (perm.notificationsGranted && perm.channelEnabled) {

                        compensationItems.add(
                            ReminderNotificationItem(
                                accountScope = plan.accountScope,
                                todoId = plan.todoId,
                                reminderVersion = plan.reminderVersion,
                                targetAtMs = targetAt,
                                unlockedTitle = plan.title,
                                isCompensation = true,
                            )
                        )
                    } else {
                        blocked++
                    }
                } else {
                    // 超过 15 分钟：仅在应用内标记逾期，绝不补响
                    if (!plan.overdueFlag) {
                        dao.upsertPlan(plan.copy(overdueFlag = true).toEntity())
                    }
                    overdue++
                }
            }
        }

        if (compensationItems.isNotEmpty()) {
            val batch = ReminderNotificationBatch(
                groupKey = "ngy_reminder_min_${now / 60_000L}",
                alertOnce = plans.none { it.lastFiredAtMs?.div(60_000L) == now / 60_000L },
                items = compensationItems,
            )
            if (deliver(batch)) {
                val byId = plans.associateBy { it.todoId }
                for (item in compensationItems) {
                    val plan = byId.getValue(item.todoId)
                    dao.upsertPlan(plan.copy(lastFiredVersion = plan.reminderVersion, lastFiredAtMs = now, overdueFlag = false).toEntity())
                }
            } else {
                blocked += compensationItems.size
                compensationItems.clear()
            }
        }

        val activeSnoozes = dao.listActiveSnoozes(accountScope)
        for (snooze in activeSnoozes) {
            val parent = plans.firstOrNull { it.todoId == snooze.todoId }
            if (parent == null || !parent.isActiveForScheduling ||
                parent.reminderVersion != snooze.parentReminderVersion ||
                !perm.localRemindersEnabled
            ) {
                alarmScheduler.cancelLocalSnooze(snooze.snoozeId)
                dao.upsertSnooze(snooze.copy(active = false))
            } else if (snooze.snoozeUntilMs > now && perm.canScheduleExactReminders) {
                alarmScheduler.scheduleLocalSnooze(
                    snoozeId = snooze.snoozeId,
                    accountScope = snooze.accountScope,
                    todoId = snooze.todoId,
                    parentReminderVersion = snooze.parentReminderVersion,
                    triggerAtMs = snooze.snoozeUntilMs,
                )
            } else if (snooze.snoozeUntilMs <= now) {
                fireSnooze(snooze.snoozeId)
            }
        }

        return ReconciliationSummary(
            registeredCount = registered,
            cancelledCount = cancelled,
            compensatedCount = compensationItems.size,
            overdueCount = overdue,
            blockedCount = blocked,
            failedCount = failed,
        )
    }

    fun triggerTestNotification() {
        notificationGateway.showTestNotification()
    }

    private suspend fun cancelActiveSnoozes(accountScope: String, todoId: String) {
        val active = dao.listActiveSnoozes(accountScope).filter { it.todoId == todoId }
        active.forEach { alarmScheduler.cancelLocalSnooze(it.snoozeId) }
        dao.deactivateSnoozesForTodo(accountScope, todoId)
    }

    private fun ReminderPlanEntity.toDomain(): ReminderPlan = ReminderPlan(
        accountScope = accountScope,
        todoId = todoId,
        title = title,
        businessDate = businessDate,
        remindAtMs = remindAtMs,
        reminderVersion = reminderVersion,
        completed = completed,
        deleted = deleted,
        registrationState = runCatching { RegistrationState.valueOf(registrationState) }
            .getOrDefault(RegistrationState.PENDING),
        registeredVersion = registeredVersion,
        registeredAtMs = registeredAtMs,
        lastFiredVersion = lastFiredVersion,
        lastFiredAtMs = lastFiredAtMs,
        overdueFlag = overdueFlag,
        updatedAtMs = updatedAtMs,
    )

    private fun ReminderPlan.toEntity(): ReminderPlanEntity = ReminderPlanEntity(
        planKey = "$accountScope::$todoId",
        accountScope = accountScope,
        todoId = todoId,
        title = title,
        businessDate = businessDate,
        remindAtMs = remindAtMs,
        reminderVersion = reminderVersion,
        completed = completed,
        deleted = deleted,
        registrationState = registrationState.name,
        registeredVersion = registeredVersion,
        registeredAtMs = registeredAtMs,
        lastFiredVersion = lastFiredVersion,
        lastFiredAtMs = lastFiredAtMs,
        overdueFlag = overdueFlag,
        updatedAtMs = updatedAtMs,
    )
}
