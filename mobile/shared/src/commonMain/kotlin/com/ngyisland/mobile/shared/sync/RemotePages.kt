package com.ngyisland.mobile.shared.sync

import com.ngyisland.mobile.shared.db.*
import io.ktor.http.encodeURLPathPart
import kotlinx.serialization.json.*
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.minus

internal data class RemotePages(
    val todos: List<TodoItemEntity>,
    val ledger: List<LedgerEntryEntity>,
    val projects: List<ProjectEntity>,
    val items: List<ProjectItemEntity>,
    val categories: Map<String,List<String>>,
    val months: Set<String>,
    val history: Boolean,
)

private fun JsonObject.str(field: String): String = get(field)?.jsonPrimitive?.contentOrNull.orEmpty()
private fun JsonObject.number(field: String) = get(field)?.jsonPrimitive?.longOrNull ?: 0L
private fun JsonObject.rows(field: String) = getValue(field).jsonArray.map { it.jsonObject }

internal fun ledgerMonthsFor(month: String, today: String): Set<String> {
    if (!today.startsWith("$month-")) return setOf(month)
    val start = LocalDate.parse(today).minus(6, DateTimeUnit.DAY)
    return setOf(month, start.toString().take(7))
}

internal suspend fun MobileSyncApiClient.loadPages(
    session: MobileAccountSession, token: String, month: String, history: Boolean, today: String,
): RemotePages {
    val key = session.accountKey
    suspend fun pages(path: String, field: String, params: Map<String,String> = emptyMap(),
                      inspect: (JsonObject) -> Unit = {}): List<JsonObject> {
        val result = mutableListOf<JsonObject>()
        var offset = 0
        do {
            val page = readPage(session,token,path,params + mapOf("limit" to "100", "cursor" to offset.toString()))
            inspect(page)
            result += page.rows(field)
            val next = page["nextCursor"]?.jsonPrimitive?.intOrNull ?: break
            require(next > offset && next == result.size) { "分页中断，请重试" }
            offset = next
        } while (true)
        return result
    }

    val tasks = mutableListOf<JsonObject>()
    for (view in listOf("today","scheduled","yesterday-open")) {
        tasks += readPage(session, token, "todos", mapOf("view" to view)).rows("items")
    }
    if (history) {
        val days = pages("todos", "days", mapOf("view" to "history", "days" to "365"))
        for (day in days) tasks += day.rows("todos")
    }
    val todos = tasks.distinctBy { it.str("id") }.map {
        TodoItemEntity(it.str("id"), key, it.str("date"), it.str("title"),
            it["completed"]?.jsonPrimitive?.booleanOrNull == true, it["remindAt"]?.jsonPrimitive?.longOrNull,
            0, false, it.number("createdAt"))
    }
    val categories = mutableMapOf<String,List<String>>()
    val months = ledgerMonthsFor(month, today)
    val ledger = months.flatMap { period ->
        pages("ledger","records",mapOf("month" to period)) { page ->
            for (kind in listOf("expense","income")) {
                categories[kind] = page["categories"]?.jsonObject?.get(kind)?.jsonArray
                    ?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty()
            }
        }
    }.map {
        val at = it.number("occurredAt")
        LedgerEntryEntity(it.str("id"), key, it.str("kind").uppercase(), it.str("category"),
            it.number("amountCents"), it.str("note"), OfflineSyncRules.accountBusinessDate(at,session.timezone), at, false)
    }
    val projects = mutableListOf<ProjectEntity>()
    val items = mutableListOf<ProjectItemEntity>()
    for (summary in pages("projects", "projects")) {
        val id = summary.str("id")
        var description = ""
        val children = pages("projects/${id.encodeURLPathPart()}", "items") { page ->
            description = page.getValue("project").jsonObject.str("description")
        }
        projects += ProjectEntity(id,key,summary.str("name"),description,false,false,0)
        for (item in children) {
            val status = if (item.str("status") == "inProgress") "IN_PROGRESS" else item.str("status").uppercase()
            items += ProjectItemEntity(item.str("id"),key,id,item.str("title"),item.str("note"),status,false,0)
        }
    }
    return RemotePages(todos,ledger,projects,items,categories,months,history)
}

internal suspend fun NgyIslandDatabase.replacePages(key: String, pages: RemotePages, today: String) = write {
    val dao = domainDataDao()
    val pending = dao.listPendingOps(key)
    val protected = pending.mapTo(mutableSetOf()) { it.targetId }
    protected += pending.mapNotNull { it.decode().projectId }
    val localTodos = dao.listTodos(key)
    val keepTodos = localTodos.filter {
        it.id in protected || (!pages.history && it.businessDate < today && pages.todos.none { remote -> remote.id == it.id })
    }
    val localLedger = dao.listLedger(key).filter { it.id in protected }
    val localProjects = dao.listProjects(key).filter { it.id in protected }
    val localItems = dao.listProjectItems(key).filter { it.id in protected }
    val versions = reminderPlanDao().listAllForAccount(key).associate { it.todoId to it.reminderVersion }
    dao.clearTodos(key)
    dao.clearItems(key)
    dao.clearProjects(key)
    for (month in pages.months) dao.clearLedger(key, month + "-%")
    for (row in pages.todos) if (row.id !in protected) dao.upsertTodo(row.copy(reminderVersion = versions[row.id] ?: 0))
    for (row in pages.ledger) if (row.id !in protected) dao.upsertLedger(row)
    for (row in pages.projects) if (row.id !in protected) dao.upsertProject(row)
    for (row in pages.items) if (row.id !in protected) dao.upsertProjectItem(row)
    for (row in keepTodos) dao.upsertTodo(row)
    for (row in localLedger) dao.upsertLedger(row)
    for (row in localProjects) dao.upsertProject(row)
    for (row in localItems) dao.upsertProjectItem(row)
}

suspend fun MobileSyncApiClient.readAnnual(session: MobileAccountSession, token: String, year: Int) =
    readPage(session,token,"ledger",mapOf("year" to year.toString())).rows("months").map {
        val month = it.number("month").toInt()
        com.ngyisland.mobile.shared.domain.LedgerMonthAggregate(month,"$year-${month.toString().padStart(2,'0')}",
            it.number("expenseCents"),it.number("incomeCents"),it.number("expenseCount").toInt(),it.number("incomeCount").toInt())
    }
