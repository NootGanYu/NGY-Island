package com.ngyisland.mobile.shared.sync

import androidx.room.immediateTransaction
import androidx.room.useWriterConnection
import com.ngyisland.mobile.shared.db.*
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.shared.reminder.ReminderEngine
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*

internal suspend fun <T> NgyIslandDatabase.write(block: suspend () -> T): T =
    useWriterConnection { connection -> connection.immediateTransaction { block() } }

internal fun PendingOperationEntity.decode(): PendingOperationRecord = Json.decodeFromString(payloadJson)
internal fun PendingOperationRecord.entityRow() = PendingOperationEntity(
    operationId, accountKey, entity, action, targetId, Json.encodeToString(this), createdAtMs, attemptCount, lastError,
)

internal fun ProjectItemStatus.wire() = when (this) {
    ProjectItemStatus.IN_PROGRESS -> "inProgress"
    else -> name.lowercase()
}

private fun TodoItemEntity.fields() = buildJsonObject {
    put("title", title)
    put("completed", completed)
    put("date", businessDate)
    put("remindAt", JsonPrimitive(remindAtMs))
}

private fun LedgerEntryEntity.fields() = buildJsonObject {
    put("kind", kind.lowercase())
    put("category", category)
    put("amountCents", amountCents)
    put("note", note)
    put("occurredAt", occurredAtMs)
}

private fun ProjectEntity.fields() = buildJsonObject {
    put("name", name)
    put("description", description)
}

private fun ProjectItemEntity.fields() = buildJsonObject {
    put("title", title)
    put("note", detail)
    put("status", ProjectItemStatus.valueOf(status).wire())
}

/** Commit the business row, queue entry and alarm intent before contacting Android or the network. */
class LocalChanges(
    private val db: NgyIslandDatabase,
    private val engine: ReminderEngine,
    private val nextId: () -> String,
    private val now: () -> Long,
) {
    private val dao = db.domainDataDao()
    private val alarms = db.reminderPlanDao()

    private suspend fun queue(
        key: String, type: String, id: String, old: JsonObject?, value: JsonObject, deleted: Boolean,
        date: String? = null, project: String? = null,
    ) {
        val action = when {
            deleted -> "delete"
            old == null -> "create"
            else -> "update"
        }
        val changes = value.filter { (field, v) ->
            !deleted && old?.get(field) != v &&
                !(old == null && type == "todo" && field in setOf("date", "completed")) &&
                !(type == "scheduledTodo" && field == "completed")
        }
        if (action == "update" && changes.isEmpty()) return
        val base = old.orEmpty().filterKeys { it in changes && !(type == "todo" && it == "date") }
        dao.upsertPendingOp(PendingOperationRecord(
            nextId(), key, type, action, id, date, project, JsonObject(base), JsonObject(changes), now(),
        ).entityRow())
    }

    suspend fun todo(session: MobileAccountSession, input: TodoRecordModel, expectedVersion: Long? = null) {
        writeTodos(session, listOf(input), expectedVersion)
    }

    suspend fun deleteTodos(session: MobileAccountSession, selected: List<TodoRecordModel>) {
        require(selected.isNotEmpty() && selected.distinctBy { it.id }.size == selected.size) { "请选择待办" }
        writeTodos(session, selected.map { it.copy(deleted = true) }, null)
    }

    private suspend fun writeTodos(session: MobileAccountSession, inputs: List<TodoRecordModel>, expectedVersion: Long?) {
        val key = session.accountKey
        engine.serialized {
            db.write {
                val today = OfflineSyncRules.accountBusinessDate(now(), session.timezone)
                val existing = dao.listTodos(key).associateBy { it.id }
                for (input in inputs) {
                    val old = existing[input.id]
                    if (input.deleted) {
                        require(old != null && old.businessDate == input.businessDate && old.title == input.title &&
                            old.completed == input.completed && old.remindAtMs == input.remindAtMs) {
                            "待办已变更，请重新选择"
                        }
                    }
                    writeTodo(key, today, input, old, expectedVersion)
                }
            }
        }
        engine.reconcileAll(key)
    }

    private suspend fun writeTodo(
        key: String, today: String, input: TodoRecordModel, old: TodoItemEntity?, expectedVersion: Long?,
    ) {
        val plan = alarms.findPlan(key, input.id)
        if (expectedVersion != null) {
            require(plan != null && !plan.completed && !plan.deleted && plan.remindAtMs != null &&
                plan.reminderVersion == expectedVersion) { "这条提醒已失效" }
        }
        val source = old?.businessDate ?: input.businessDate
        require(source >= today && input.businessDate >= today) { "历史只读" }
        require(!input.completed || input.businessDate == today) { "计划待办到期后可完成" }
        val scheduled = source > today
        val changed = plan?.remindAtMs != input.remindAtMs
        val version = (plan?.reminderVersion ?: old?.reminderVersion ?: 0L) + if (changed) 1 else 0
        val row = TodoItemEntity(input.id, key, input.businessDate, input.title.trim(), input.completed,
            input.remindAtMs, version, input.deleted, now())
        require(row.title.isNotEmpty() || expectedVersion != null) { "请填写待办" }
        val before = old?.fields() ?: if (expectedVersion != null)
            row.copy(completed = false).fields() else null
        queue(key, if (scheduled) "scheduledTodo" else "todo", row.id, before, row.fields(),
            row.deleted, if (scheduled) null else source)
        dao.upsertTodo(row)
        if (plan != null || row.remindAtMs != null) {
            val retain = !changed && !row.completed && !row.deleted && plan?.completed == false && !plan.deleted
            alarms.upsertPlan(ReminderPlanEntity(
                "$key::${row.id}",key,row.id,row.title,row.businessDate,row.remindAtMs,version,row.completed,row.deleted,
                if (retain) plan!!.registrationState else "PENDING",
                if (retain) plan?.registeredVersion else null, if (retain) plan?.registeredAtMs else null,
                if (changed) null else plan?.lastFiredVersion, plan?.lastFiredAtMs,
                retain && plan?.overdueFlag == true, now(),
            ))
        }
    }

    suspend fun addCategory(key: String, kind: LedgerKind, raw: String, existing: List<String>): String = db.write {
        val name = LedgerDomainRules.newCategoryName(raw, existing)
        queue(key, "ledgerCategory", nextId(), null, buildJsonObject {
            put("kind", kind.name.lowercase())
            put("name", name)
        }, false)
        name
    }

    // A page fetched during an offline edit must not hide a category still waiting to upload.
    suspend fun withPendingCategories(key: String, cached: Map<String,List<String>>): Map<String,List<String>> {
        val merged = cached.toMutableMap()
        for (entry in dao.listPendingOps(key)) {
            if (entry.entity != "ledgerCategory") continue
            val fields = entry.decode().changes
            val kind = fields.getValue("kind").jsonPrimitive.content
            val name = fields.getValue("name").jsonPrimitive.content
            val names = merged[kind].orEmpty()
            if (name !in names) merged[kind] = names + name
        }
        return merged
    }

    suspend fun ledger(key: String, value: LedgerEntryModel) = db.write {
        val old = dao.listLedger(key).find { it.id == value.id }
        require(value.amountCents in 1..9_999_999_999L && value.category.isNotBlank())
        val row = LedgerEntryEntity(value.id, key, value.kind.name, value.category, value.amountCents,
            value.note, value.businessDate, value.occurredAtMs, value.deleted)
        queue(key, "ledgerRecord", value.id, old?.fields(), row.fields(), value.deleted)
        dao.upsertLedger(row)
    }

    suspend fun project(key: String, value: ProjectModel) = db.write {
        val old = dao.listProjects(key).find { it.id == value.id }
        require(value.name.isNotBlank() && !value.deleted)
        val row = ProjectEntity(value.id,key,value.name.trim(),value.description,false,false,now())
        queue(key, "project", row.id, old?.fields(), row.fields(), false)
        dao.upsertProject(row)
    }

    suspend fun item(key: String, value: ProjectItemModel) = db.write {
        require(dao.listProjects(key).any { it.id == value.projectId }) { "请选择有效项目" }
        val old = dao.listProjectItems(key).find { it.id == value.id }
        require(value.title.isNotBlank())
        val row = ProjectItemEntity(value.id,key,value.projectId,value.title.trim(),value.detail,value.status.name,value.deleted,now())
        queue(key, "projectItem", row.id, old?.fields(), row.fields(), value.deleted, project = row.projectId)
        dao.upsertProjectItem(row)
    }

    suspend fun choose(key: String, conflictId: String, local: Boolean) = db.write {
        val conflict = dao.listConflicts(key).single { it.conflictId == conflictId }
        val opId = conflictId.substringBefore(':')
        val operation = dao.listPendingOps(key).single { it.operationId == opId }.decode()
        val server = Json.parseToJsonElement(requireNotNull(conflict.serverValueJson))
        val desired = if (local) Json.parseToJsonElement(requireNotNull(conflict.localValueJson)) else server
        // Send both choices with the observed base. A third edit must produce another conflict.
        val resolved = operation.copy(
            base = JsonObject(operation.base + (conflict.field to server)),
            changes = JsonObject(operation.changes + (conflict.field to desired)),
            lastError = null,
        )
        dao.upsertPendingOp(resolved.entityRow())
        dao.deleteConflict(conflictId)
    }

    suspend fun purge(key: String) = engine.serialized {
        db.write {
            dao.clearTodos(key)
            dao.clearLedger(key, "%")
            dao.clearItems(key)
            dao.clearProjects(key)
            dao.clearPending(key)
            dao.clearConflicts(key)
            alarms.deleteAllSnoozesForAccount(key)
            alarms.deleteAllForAccount(key)
        }
    }
}
