package com.ngyisland.mobile.shared.reminder

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import com.ngyisland.mobile.shared.db.LocalSnoozeEntity
import com.ngyisland.mobile.shared.db.ReminderPlanDao
import com.ngyisland.mobile.shared.db.ReminderPlanEntity
import com.ngyisland.mobile.shared.sample.SampleClock
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private class InMemoryReminderDao : ReminderPlanDao {
    private val plans = MutableStateFlow<Map<String, ReminderPlanEntity>>(emptyMap())
    private val snoozes = mutableMapOf<String, LocalSnoozeEntity>()

    override fun observeActivePlans(accountScope: String): Flow<List<ReminderPlanEntity>> =
        plans.map { map ->
            map.values
                .filter { it.accountScope == accountScope && !it.deleted }
                .sortedBy { it.remindAtMs ?: Long.MAX_VALUE }
        }

    override suspend fun listAllForAccount(accountScope: String): List<ReminderPlanEntity> =
        plans.value.values.filter { it.accountScope == accountScope }

    override suspend fun findPlan(accountScope: String, todoId: String): ReminderPlanEntity? =
        plans.value["$accountScope::$todoId"]

    override suspend fun upsertPlan(entity: ReminderPlanEntity) {
        plans.value = plans.value + (entity.planKey to entity)
    }

    override suspend fun deleteAllForAccount(accountScope: String) {
        plans.value = plans.value.filterValues { it.accountScope != accountScope }
    }

    override suspend fun listActiveSnoozes(accountScope: String): List<LocalSnoozeEntity> =
        snoozes.values.filter { it.accountScope == accountScope && it.active }

    override suspend fun findSnooze(snoozeId: String): LocalSnoozeEntity? = snoozes[snoozeId]

    override suspend fun upsertSnooze(entity: LocalSnoozeEntity) {
        snoozes[entity.snoozeId] = entity
    }

    override suspend fun deactivateSnoozesForTodo(accountScope: String, todoId: String) {
        snoozes.values
            .filter { it.accountScope == accountScope && it.todoId == todoId && it.active }
            .forEach { snoozes[it.snoozeId] = it.copy(active = false) }
    }

    override suspend fun deleteAllSnoozesForAccount(accountScope: String) {
        snoozes.entries.removeAll { it.value.accountScope == accountScope }
    }
}

private class FakeAlarmScheduler : SystemAlarmScheduler {
    val scheduled = mutableMapOf<String, Pair<Long, Long>>() // key -> (version, triggerAt)
    val snoozes = mutableMapOf<String, Long>()
    var failNextSchedule: Boolean = false
    var scheduleCallCount: Int = 0

    override fun scheduleExactAlarm(
        accountScope: String,
        todoId: String,
        reminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit> {
        scheduleCallCount++
        if (failNextSchedule) {
            failNextSchedule = false
            return Result.failure(IllegalStateException("AlarmManager rejected"))
        }
        scheduled["$accountScope::$todoId"] = reminderVersion to triggerAtMs
        return Result.success(Unit)
    }

    override fun cancelAlarm(accountScope: String, todoId: String) {
        scheduled.remove("$accountScope::$todoId")
    }

    override fun scheduleLocalSnooze(
        snoozeId: String,
        accountScope: String,
        todoId: String,
        parentReminderVersion: Long,
        triggerAtMs: Long,
    ): Result<Unit> {
        snoozes[snoozeId] = triggerAtMs
        return Result.success(Unit)
    }

    override fun cancelLocalSnooze(snoozeId: String) {
        snoozes.remove(snoozeId)
    }
}

private class FakeNotificationGateway : ReminderNotificationGateway {
    val batches = mutableListOf<ReminderNotificationBatch>()
    val cancelled = mutableListOf<String>()
    var testNotificationCount: Int = 0
    var deny = false
    override fun showBatch(batch: ReminderNotificationBatch) {
        if (deny) throw SecurityException()
        batches.add(batch)
    }

    override fun cancelNotification(accountScope: String, todoId: String) {
        cancelled.add("$accountScope::$todoId")
    }

    override fun showTestNotification() {
        testNotificationCount++
    }
}

private class MutableClock(var now: Long) : SampleClock {
    override fun nowMs(): Long = now
}

class Xiaomi14ReminderVerificationSuiteTest {
    private val scope = ReminderConstants.ISOLATED_LOCAL_ACCOUNT
    // 2026-12-24 09:00:00 Asia/Shanghai = 2026-12-24 01:00:00Z
    private val shanghai0900 = 1_798_074_000_000L

    @Test
    fun reboot_and_failed_delivery_are_recoverable() = runTest {
        val dao = InMemoryReminderDao()
        val scheduler = FakeAlarmScheduler()
        val notifier = FakeNotificationGateway()
        val at = shanghai0900 / 60000L * 60000L
        val clock = MutableClock(at - 500L)
        val engine = ReminderEngine(dao, scheduler, notifier, { ReminderPermissionState(true,true,true,true) }, clock)
        engine.upsertTodoReminder(scope, "a", "A", "2026-12-24", at)
        engine.upsertTodoReminder(scope, "b", "B", "2026-12-24", at + 10000L)
        scheduler.scheduled.clear()
        engine.reconcileAll(scope, restoreAlarms = true)
        assertEquals(2, scheduler.scheduled.size)
        clock.now = at
        notifier.deny = true
        assertNull(engine.onAlarmFired(scope,at / 60000L))
        assertNull(dao.findPlan(scope,"a")?.lastFiredVersion)
        notifier.deny = false
        assertEquals("a", engine.onAlarmFired(scope, at / 60000L)?.items?.single()?.todoId)
        clock.now += 10000L
        assertFalse(engine.onAlarmFired(scope, at / 60000L)!!.alertOnce)
    }

    @Test
    fun foregroundReconciliationAndAlarmCallbacksShareOneAlertPerMinute() = runTest {
        val dao = InMemoryReminderDao()
        val notifier = FakeNotificationGateway()
        val at = shanghai0900 / 60_000L * 60_000L
        val clock = MutableClock(at - 500L)
        val engine = ReminderEngine(dao, FakeAlarmScheduler(), notifier, { ReminderPermissionState(true,true,true,true) }, clock)
        engine.upsertTodoReminder(scope, "a", "A", "2026-12-24", at)
        engine.upsertTodoReminder(scope, "b", "B", "2026-12-24", at + 10_000L)
        clock.now = at
        engine.reconcileAll(scope)
        assertEquals("a", notifier.batches.single().items.single().todoId)
        clock.now += 10_000L
        engine.onAlarmFired(scope, at / 60_000L)
        assertEquals(listOf(true, false), notifier.batches.map { it.alertOnce })
        assertEquals(1, notifier.batches.map { it.groupKey }.distinct().size)
    }

    @Test
    fun t02_persistBeforeSchedule_titleEditNoRefire_rescheduleNewRound_testNotificationIsolated() = runTest {
        val dao = InMemoryReminderDao()
        val scheduler = FakeAlarmScheduler()
        val notifier = FakeNotificationGateway()
        val clock = MutableClock(shanghai0900 - 300_000L) // 08:55
        var perms = ReminderPermissionState(true, true, true, true)
        val engine = ReminderEngine(dao, scheduler, notifier, { perms }, clock)

        // 1) 调度失败保留可恢复状态，不虚报 REGISTERED
        scheduler.failNextSchedule = true
        val failed = engine.upsertTodoReminder(scope, "todo-1", "开会", "2026-12-24", shanghai0900)
        assertEquals(RegistrationState.FAILED, failed.registrationState)
        assertNull(failed.registeredVersion)

        // 2) 恢复核对后登记成功
        val summary = engine.reconcileAll(scope)
        assertEquals(1, summary.registeredCount)
        assertEquals(RegistrationState.REGISTERED, dao.findPlan(scope, "todo-1")?.registrationState?.let(RegistrationState::valueOf))

        // 3) 到点触发保留 remindAtMs，同轮重复回调只提示一次
        clock.now = shanghai0900 + 5_000L
        val batch1 = engine.onAlarmFired(scope, shanghai0900 / 60_000L, "todo-1", 1L)
        assertNotNull(batch1)
        assertEquals(1, notifier.batches.size)
        assertEquals(shanghai0900, dao.findPlan(scope, "todo-1")?.remindAtMs)

        val duplicate = engine.onAlarmFired(scope, shanghai0900 / 60_000L, "todo-1", 1L)
        assertNull(duplicate)

        // 4) 仅改标题不递增轮次、不重响
        val titleEdited = engine.upsertTodoReminder(scope, "todo-1", "开会（已改标题）", "2026-12-24", shanghai0900)
        assertEquals(1L, titleEdited.reminderVersion)
        assertNull(engine.onAlarmFired(scope, shanghai0900 / 60_000L, "todo-1", 1L))

        // 5) 改期产生新轮次，新时间可正常响铃
        val newTime = shanghai0900 + 600_000L // 09:10
        val rescheduled = engine.upsertTodoReminder(scope, "todo-1", "开会（改期）", "2026-12-24", newTime)
        assertEquals(2L, rescheduled.reminderVersion)
        assertEquals(RegistrationState.REGISTERED, rescheduled.registrationState)
        clock.now = newTime + 1_000L
        assertNotNull(engine.onAlarmFired(scope, newTime / 60_000L, "todo-1", 2L))

        // 6) 测试通知不污染业务计划
        engine.triggerTestNotification()
        assertEquals(1, notifier.testNotificationCount)
        assertEquals(1, dao.listAllForAccount(scope).size)

        // 7) 权限撤回显示受限原因且不阻断编辑
        perms = ReminderPermissionState(true, true, true, exactAlarmAllowed = false)
        assertEquals(RestrictionReason.EXACT_ALARM_DENIED, perms.restrictionReason)
        val blocked = engine.upsertTodoReminder(scope, "todo-2", "受限仍可保存", "2026-12-24", newTime + 300_000L)
        assertEquals(RegistrationState.BLOCKED_PERMISSION, blocked.registrationState)
        assertEquals("受限仍可保存", dao.findPlan(scope, "todo-2")?.title)
    }

    @Test
    fun t03_t05_hundredSameMinuteGroup_lockscreenPrivacy_unlockActions_snoozeLifecycle() = runTest {
        val dao = InMemoryReminderDao()
        val scheduler = FakeAlarmScheduler()
        val notifier = FakeNotificationGateway()
        val clock = MutableClock(shanghai0900 - 120_000L)
        val engine = ReminderEngine(dao, scheduler, notifier, { ReminderPermissionState(true, true, true, true) }, clock)

        // 同一分钟 100 条任务
        for (i in 1..100) {
            engine.upsertTodoReminder(scope, "batch-$i", "百条任务 #$i", "2026-12-24", shanghai0900)
        }
        // 另设 09:03 和 09:05，验证不同分钟不提前凑组
        val t0903 = shanghai0900 + 3 * 60_000L
        val t0905 = shanghai0900 + 5 * 60_000L
        engine.upsertTodoReminder(scope, "dense-0903", "09:03 独立任务", "2026-12-24", t0903)
        engine.upsertTodoReminder(scope, "dense-0905", "09:05 独立任务", "2026-12-24", t0905)

        clock.now = shanghai0900 + 10_000L
        val batch = (1..100).map { i ->
            async { engine.onAlarmFired(scope, shanghai0900 / 60_000L, "batch-$i", 1L) }
        }.awaitAll().filterNotNull().single()
        assertEquals(1, notifier.batches.size)
        assertNotNull(batch)
        assertTrue(batch.alertOnce)
        assertEquals(100, batch.items.size)
        assertEquals(100, batch.items.map { it.todoId }.toSet().size)
        // 锁屏通用摘要不含正文
        assertFalse(batch.items.first().lockscreenSummary.contains("百条任务"))
        assertEquals("百条任务 #1", batch.items.first().unlockedDisplayTitle)

        // 未解锁拒绝完成与稍后
        assertEquals(
            NotificationActionResult.REJECTED_LOCKED,
            engine.completeFromNotification(scope, "batch-1", 1L, isDeviceUnlocked = false),
        )
        assertEquals(
            NotificationActionResult.REJECTED_LOCKED,
            engine.snoozeFromNotification(scope, "batch-2", 1L, isDeviceUnlocked = false),
        )

        // 解锁后独立完成 batch-1，不误改其他成员
        assertEquals(
            NotificationActionResult.APPLIED,
            engine.completeFromNotification(scope, "batch-1", 1L, isDeviceUnlocked = true),
        )
        assertTrue(dao.findPlan(scope, "batch-1")!!.completed)
        assertFalse(dao.findPlan(scope, "batch-2")!!.completed)

        // 解锁后稍后 10 分钟，仅改标题时到点展示新标题
        assertEquals(
            NotificationActionResult.APPLIED,
            engine.snoozeFromNotification(scope, "batch-2", 1L, isDeviceUnlocked = true),
        )
        val snoozeId = dao.listActiveSnoozes(scope).single().snoozeId
        engine.upsertTodoReminder(scope, "batch-2", "百条任务 #2 新标题", "2026-12-24", shanghai0900)
        clock.now += ReminderConstants.SNOOZE_DURATION_MS + 1_000L
        val snoozeBatch = engine.onLocalSnoozeFired(snoozeId)
        assertNotNull(snoozeBatch)
        assertEquals("百条任务 #2 新标题", snoozeBatch.items.single().unlockedDisplayTitle)

        // 稍后期间若改期，旧稍后被撤销
        assertEquals(
            NotificationActionResult.APPLIED,
            engine.snoozeFromNotification(scope, "batch-3", 1L, isDeviceUnlocked = true),
        )
        val staleSnoozeId = dao.listActiveSnoozes(scope).single().snoozeId
        engine.upsertTodoReminder(scope, "batch-3", "百条任务 #3", "2026-12-24", shanghai0900 + 3_600_000L)
        assertTrue(dao.listActiveSnoozes(scope).isEmpty())
        assertNull(engine.onLocalSnoozeFired(staleSnoozeId))
    }

    @Test
    fun t04_t05_compensationBoundaries_latencyVerdicts_timezoneInvariance() = runTest {
        val dao = InMemoryReminderDao()
        val scheduler = FakeAlarmScheduler()
        val notifier = FakeNotificationGateway()
        val clock = MutableClock(shanghai0900 - 300_000L)
        val engine = ReminderEngine(dao, scheduler, notifier, { ReminderPermissionState(true, true, true, true) }, clock)

        // 09:00 计划在 09:15:00 整首次获知 → 补响一次
        dao.upsertPlan(
            ReminderPlanEntity(
                planKey = "$scope::comp-exact-15m",
                accountScope = scope,
                todoId = "comp-exact-15m",
                title = "恰好15分钟补偿",
                businessDate = "2026-12-24",
                remindAtMs = shanghai0900,
                reminderVersion = 1L,
                completed = false,
                deleted = false,
                registrationState = RegistrationState.PENDING.name,
                registeredVersion = null,
                registeredAtMs = null,
                lastFiredVersion = null,
                lastFiredAtMs = null,
                overdueFlag = false,
                updatedAtMs = shanghai0900 - 60_000L,
            )
        )
        clock.now = shanghai0900 + ReminderConstants.COMPENSATION_WINDOW_MS // 09:15:00 整
        val compExact = engine.reconcileAll(scope)
        assertEquals(1, compExact.compensatedCount)
        assertEquals(0, compExact.overdueCount)
        // 重复核对不再次补响
        val compRepeat = engine.reconcileAll(scope)
        assertEquals(0, compRepeat.compensatedCount)

        // 09:00 计划在 09:15:01 首次获知 → 仅标逾期，不补响
        dao.upsertPlan(
            ReminderPlanEntity(
                planKey = "$scope::overdue-15m-1s",
                accountScope = scope,
                todoId = "overdue-15m-1s",
                title = "15分01秒逾期",
                businessDate = "2026-12-24",
                remindAtMs = shanghai0900,
                reminderVersion = 1L,
                completed = false,
                deleted = false,
                registrationState = RegistrationState.PENDING.name,
                registeredVersion = null,
                registeredAtMs = null,
                lastFiredVersion = null,
                lastFiredAtMs = null,
                overdueFlag = false,
                updatedAtMs = shanghai0900 - 60_000L,
            )
        )
        clock.now = shanghai0900 + ReminderConstants.COMPENSATION_WINDOW_MS + 1_000L // 09:15:01
        assertNull(engine.onAlarmFired(scope, shanghai0900 / 60_000L, "overdue-15m-1s", 1))
        assertTrue(dao.findPlan(scope, "overdue-15m-1s")!!.overdueFlag)
        val overdueSummary = engine.reconcileAll(scope)
        assertEquals(0, overdueSummary.compensatedCount)
        assertEquals(1, overdueSummary.overdueCount)
        assertTrue(dao.findPlan(scope, "overdue-15m-1s")!!.overdueFlag)

        // 60s / 61s / 提前 / 未登记 口径分离判定
        assertEquals(
            ReminderLatencyVerdict.EARLY_FAILURE,
            ReminderTelemetryEvaluator.evaluateRegisteredDelivery("t", 1, shanghai0900, shanghai0900 - 1).verdict,
        )
        assertEquals(
            ReminderLatencyVerdict.ON_TIME_PASS,
            ReminderTelemetryEvaluator.evaluateRegisteredDelivery("t", 1, shanghai0900, shanghai0900 + 60_000L).verdict,
        )
        assertEquals(
            ReminderLatencyVerdict.LATE_TIMEOUT_FAILURE,
            ReminderTelemetryEvaluator.evaluateRegisteredDelivery("t", 1, shanghai0900, shanghai0900 + 61_000L).verdict,
        )
        assertEquals(
            ReminderLatencyVerdict.UNREGISTERED_COMPENSATED,
            ReminderTelemetryEvaluator.evaluateUnregisteredDiscovery("t", 1, shanghai0900, shanghai0900 + 900_000L).verdict,
        )
        assertEquals(
            ReminderLatencyVerdict.UNREGISTERED_OVERDUE,
            ReminderTelemetryEvaluator.evaluateUnregisteredDiscovery("t", 1, shanghai0900, shanghai0900 + 901_000L).verdict,
        )

        // 时区不变性：上海 09:00 → 东京 10:00，绝对时刻不变
        assertEquals("09:00", ReminderDisplayFormatter.formatForDeviceZone(shanghai0900, "Asia/Shanghai", "2026-12-24"))
        assertEquals("10:00", ReminderDisplayFormatter.formatForDeviceZone(shanghai0900, "Asia/Tokyo", "2026-12-24"))
    }
}
