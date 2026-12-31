package com.ngyisland.mobile.shared.sync

import com.ngyisland.mobile.shared.db.*
import com.ngyisland.mobile.shared.reminder.*
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.jsonPrimitive

data class SyncResult(
    val cursor: Long,
    val revision: Long,
    val pending: Int,
    val categories: Map<String,List<String>>? = null,
    val blockingReason: String? = null,
    val loadedMonths: Set<String> = emptySet(),
)

/** Single-flight per signed-in account. A Room write transaction never spans an HTTP request. */
class AccountSync(
    private val db: NgyIslandDatabase,
    private val engine: ReminderEngine,
    private val api: MobileSyncApiClient,
    private val permissions: () -> ReminderPermissionState,
    private val now: () -> Long,
) {
    private val dao = db.domainDataDao()

    private suspend fun drain(session: MobileAccountSession, token: String, valid: () -> Boolean): String? {
        val key = session.accountKey
        val blocked = mutableSetOf<String>()
        val blockedCategories = mutableSetOf<Pair<String, String>>()
        val conflicts = dao.listConflicts(key).map { it.targetId }
        var problem: String? = null
        for (entry in dao.listPendingOps(key).sortedBy { it.entity != "ledgerCategory" }) {
            if (!valid()) throw CancellationException()
            val op = entry.decode()
            val categoryBlocked = op.entity == "ledgerRecord" && blockedCategories.any { (kind, name) ->
                op.changes["category"]?.jsonPrimitive?.content == name &&
                    (op.changes["kind"]?.jsonPrimitive?.content ?: kind) == kind
            }
            if (categoryBlocked || op.targetId in conflicts || op.targetId in blocked || op.projectId in blocked) {
                blocked += op.targetId
                continue
            }
            val reply = api.postOperation(session.serverUrl, token, op)
            if (!valid()) throw CancellationException()
            val failure = reply.exceptionOrNull()
            if (failure == null) {
                check(reply.getOrThrow().operationId == op.operationId)
                dao.deletePendingOp(entry.operationId)
                continue
            }
            if (failure === SyncApiError.SessionExpired || failure === SyncApiError.SessionRevoked ||
                failure is SyncApiError.Network) throw failure
            if (failure is SyncApiError.DeletedConflict) {
                // A tombstone wins. Never replay subsequent edits as a create.
                db.write {
                    for (queued in dao.listPendingOps(key).filter { it.targetId == entry.targetId }) {
                        dao.deletePendingOp(queued.operationId)
                    }
                }
                blocked += entry.targetId
                continue
            }
            blocked += op.targetId
            val code = (failure as? SyncApiError)?.code ?: "retry"
            problem = if (code == "carryover_unresolved") "跨日关联不唯一，待手动核对" else failure.message
            if (op.entity == "ledgerCategory") {
                blockedCategories += op.changes.getValue("kind").jsonPrimitive.content to
                    op.changes.getValue("name").jsonPrimitive.content
                if (failure is SyncApiError.Http && failure.status == 400) {
                    problem = "分类尚未同步，请确认同步服务已升级"
                }
            }
            db.write {
                if (failure is SyncApiError.FieldConflict) {
                    for ((field, server) in failure.serverFields) {
                        dao.upsertConflict(SyncConflictEntity(
                            "${op.operationId}:$field", key, op.entity, op.targetId, field,
                            op.changes[field]?.toString(), server.toString(), failure.revision, now(),
                        ))
                    }
                }
                dao.upsertPendingOp(entry.copy(attemptCount = entry.attemptCount + 1, lastError = code))
            }
        }
        return problem
    }

    suspend fun synchronize(
        session: MobileAccountSession,
        token: String,
        cursor: Long,
        knownRevision: Long,
        requestedMonth: String?,
        history: Boolean,
        valid: () -> Boolean = { true },
    ): SyncResult {
        val key = session.accountKey
        val hadWrites = dao.listPendingOps(key).isNotEmpty()
        val reason = drain(session, token, valid)
        suspend fun delta() = api.fetchRemindersDelta(
            session.serverUrl, token, if (hadWrites) 0 else cursor, session.installId,
        ).getOrThrow()

        val remote = delta()
        if (!valid()) throw CancellationException()
        val pending = dao.listPendingOps(key)
        val conflicted = dao.listConflicts(key).map { it.targetId }.toSet()
        val protected = pending.map { it.targetId }.toSet() - conflicted
        val local = dao.listTodos(key).associateBy { it.id }
        val plans = remote.plans.associateBy { it.todoId }
        check(remote.pendingChanges.all { (plans[it.todoId]?.reminderVersion ?: -1L) >= it.reminderVersion }) {
            "提醒变更不完整，等待重试"
        }
        for (plan in remote.plans) {
            if (!valid()) throw CancellationException()
            if (plan.todoId in protected) continue
            val cached = local[plan.todoId]
            engine.mergeRemote(key,plan.todoId,cached?.title.orEmpty(),plan.businessDate,plan.remindAt,
                plan.completed,plan.deleted,plan.reminderVersion) {
                valid() && (plan.todoId in conflicted || !dao.hasPending(key,plan.todoId))
            }
        }
        engine.reconcileAll(key)
        val state = permissions()
        val reports = db.reminderPlanDao().listAllForAccount(key).mapNotNull { localPlan ->
            val current = plans[localPlan.todoId] ?: return@mapNotNull null
            if (localPlan.todoId in protected || localPlan.reminderVersion != current.reminderVersion ||
                localPlan.remindAtMs != current.remindAt || localPlan.completed != current.completed ||
                localPlan.deleted != current.deleted) return@mapNotNull null
            val status = when {
                current.completed || current.deleted || current.remindAt == null -> "cancelled"
                localPlan.lastFiredVersion == current.reminderVersion -> "fired"
                localPlan.overdueFlag -> "missed"
                !state.canScheduleExactReminders -> "restricted"
                localPlan.registrationState == RegistrationState.REGISTERED.name &&
                    localPlan.registeredVersion == current.reminderVersion -> "registered"
                else -> "restricted"
            }
            ReminderReceiptDto(current.todoId,current.reminderVersion,status,
                if (status != "restricted") null else if (state.canScheduleExactReminders) "schedule_failed"
                else state.restrictionReason.name, localPlan.registeredAtMs ?: now())
        }
        if (reports.isNotEmpty() || cursor == 0L) {
            val chunks = reports.chunked(100).ifEmpty { listOf(emptyList()) }
            for (chunk in chunks) {
                if (!valid()) throw CancellationException()
                val result = api.postReminderReceipts(session.serverUrl,token,session.installId,
                    if (state.canScheduleExactReminders) "ok" else state.restrictionReason.name.lowercase(),chunk).getOrThrow()
                check(result.first == chunk.size && result.second == 0) { "提醒计划已变更，正在等待重新核对" }
            }
        }
        val today = OfflineSyncRules.accountBusinessDate(now(),session.timezone)
        var categories: Map<String,List<String>>? = null
        var loadedMonths = emptySet<String>()
        if (requestedMonth != null && (hadWrites || remote.revision != knownRevision)) {
            val pages = api.loadPages(session, token, requestedMonth, history, today)
            check(delta().revision == remote.revision) { "分页期间云端有新修改，请刷新" }
            if (!valid()) throw CancellationException()
            db.replacePages(key,pages,today)
            loadedMonths = pages.months
            categories = pages.categories
            val titles = pages.todos.associateBy { it.id }
            engine.serialized {
                val planDao = db.reminderPlanDao()
                for (row in planDao.listAllForAccount(key)) {
                    val todo = titles[row.todoId] ?: continue
                    if (todo.title != row.title && todo.id !in protected) planDao.upsertPlan(row.copy(title = todo.title))
                }
            }
        }
        return SyncResult(remote.serverTime, remote.revision, dao.listPendingOps(key).size, categories, reason, loadedMonths)
    }
}
