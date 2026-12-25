package com.ngyisland.mobile.shared.domain

import kotlinx.serialization.Serializable

enum class TodoSection {
    TODAY,
    SCHEDULED,
    YESTERDAY_INCOMPLETE,
    HISTORY_READONLY,
}

@Serializable
data class TodoRecordModel(
    val id: String,
    val businessDate: String,
    val title: String,
    val completed: Boolean = false,
    val remindAtMs: Long? = null,
    val reminderVersion: Long = 1L,
    val deleted: Boolean = false,
    val updatedAtMs: Long = 0L,
)

sealed class TodoWriteResult {
    data class Allowed(val updated: TodoRecordModel) : TodoWriteResult()
    data class BlockedReadOnly(val reason: String) : TodoWriteResult()
}

/**
 * Ticket 17: 每日待办与历史规则（双端一致）
 * - 昨日未完成与历史日期严格只读（包括写路径拦截）
 * - 今日与未来已安排支持新增、改期、清除提醒、完成
 */
object TodoDomainRules {
    fun partitionTodos(
        allTodos: List<TodoRecordModel>,
        todayDate: String,
        yesterdayDate: String,
    ): Map<TodoSection, List<TodoRecordModel>> {
        val active = allTodos.filterNot { it.deleted }
        val today = active.filter { it.businessDate == todayDate }
        val scheduled = active.filter { it.businessDate > todayDate || (it.businessDate == todayDate && it.remindAtMs != null) }
        val yesterdayIncomplete = active.filter { it.businessDate == yesterdayDate && !it.completed }
        val history = active.filter { it.businessDate < todayDate }
        return mapOf(
            TodoSection.TODAY to today,
            TodoSection.SCHEDULED to scheduled,
            TodoSection.YESTERDAY_INCOMPLETE to yesterdayIncomplete,
            TodoSection.HISTORY_READONLY to history,
        )
    }

    fun isReadOnlyDate(targetDate: String, todayDate: String): Boolean = targetDate < todayDate

    fun toggleComplete(
        item: TodoRecordModel,
        todayDate: String,
        nowMs: Long,
    ): TodoWriteResult {
        if (isReadOnlyDate(item.businessDate, todayDate)) {
            return TodoWriteResult.BlockedReadOnly("yesterday_and_history_are_readonly")
        }
        return TodoWriteResult.Allowed(
            item.copy(
                completed = !item.completed,
                updatedAtMs = nowMs,
            )
        )
    }

    fun updateReminder(
        item: TodoRecordModel,
        todayDate: String,
        newRemindAtMs: Long?,
        nowMs: Long,
    ): TodoWriteResult {
        if (isReadOnlyDate(item.businessDate, todayDate)) {
            return TodoWriteResult.BlockedReadOnly("yesterday_and_history_are_readonly")
        }
        val nextVersion = if (item.remindAtMs != newRemindAtMs) item.reminderVersion + 1L else item.reminderVersion
        return TodoWriteResult.Allowed(
            item.copy(
                remindAtMs = newRemindAtMs,
                reminderVersion = nextVersion,
                updatedAtMs = nowMs,
            )
        )
    }
}
