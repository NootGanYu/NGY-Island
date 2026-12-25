package com.ngyisland.mobile.shared.domain

import kotlinx.serialization.Serializable

enum class ProjectItemStatus {
    TODO,
    IN_PROGRESS,
    BLOCKED,
    DONE,
}

@Serializable
data class ProjectModel(
    val id: String,
    val name: String,
    val description: String = "",
    val archived: Boolean = false,
    val deleted: Boolean = false,
    val updatedAtMs: Long = 0L,
)

@Serializable
data class ProjectItemModel(
    val id: String,
    val projectId: String,
    val title: String,
    val detail: String = "",
    val status: ProjectItemStatus = ProjectItemStatus.TODO,
    val deleted: Boolean = false,
    val updatedAtMs: Long = 0L,
)

data class ProjectProgressSummary(
    val totalValidItems: Int,
    val doneItems: Int,
    val inProgressItems: Int,
    val blockedItems: Int,
    val todoItems: Int,
    val completionPercent: Int,
)

/**
 * Tickets 20 & 21: 项目管理、单项目切换、四态筛选与全量进度计算
 * - 默认全部项目视图，可进入单项目
 * - 进度始终按该项目（或全部有效项目）下的全部有效事项计算，不受当前筛选态影响
 */
object ProjectDomainRules {
    fun filterItems(
        items: List<ProjectItemModel>,
        selectedProjectId: String? = null,
        statusFilter: ProjectItemStatus? = null,
    ): List<ProjectItemModel> = items.filter { item ->
        if (item.deleted) return@filter false
        if (selectedProjectId != null && item.projectId != selectedProjectId) return@filter false
        if (statusFilter != null && item.status != statusFilter) return@filter false
        true
    }.sortedByDescending { it.updatedAtMs }

    fun calculateProgress(
        items: List<ProjectItemModel>,
        selectedProjectId: String? = null,
    ): ProjectProgressSummary {
        val valid = items.filter { !it.deleted && (selectedProjectId == null || it.projectId == selectedProjectId) }
        val done = valid.count { it.status == ProjectItemStatus.DONE }
        val inProgress = valid.count { it.status == ProjectItemStatus.IN_PROGRESS }
        val blocked = valid.count { it.status == ProjectItemStatus.BLOCKED }
        val todo = valid.count { it.status == ProjectItemStatus.TODO }
        val total = valid.size
        val pct = if (total == 0) 0 else ((done * 100) / total)
        return ProjectProgressSummary(
            totalValidItems = total,
            doneItems = done,
            inProgressItems = inProgress,
            blockedItems = blocked,
            todoItems = todo,
            completionPercent = pct,
        )
    }

    /**
     * Ticket 22: 首页项目推进看板摘要（仅统计未删除有效项目与事项）。
     */
    fun buildHomeBoardSummary(
        projects: List<ProjectModel>,
        items: List<ProjectItemModel>,
    ): Pair<Int, ProjectProgressSummary> {
        val activeProjects = projects.filterNot { it.deleted || it.archived }
        val activeIds = activeProjects.map { it.id }.toSet()
        val scopedItems = items.filter { !it.deleted && it.projectId in activeIds }
        return activeProjects.size to calculateProgress(scopedItems, selectedProjectId = null)
    }
}

/**
 * Ticket 22: 首页金额隐藏规则（隐藏金额时同时遮罩金额与七日趋势图，绝不触发服务端写入）。
 */
data class HomeLedgerDisplay(
    val monthlyExpenseText: String,
    val monthlyIncomeText: String,
    val showSevenDayChart: Boolean,
    val masked: Boolean,
)

object HomeDisplayRules {
    const val MASKED_AMOUNT = "****"

    fun formatHomeLedger(
        summary: LedgerPeriodSummary,
        hideAmounts: Boolean,
    ): HomeLedgerDisplay = if (hideAmounts) {
        HomeLedgerDisplay(
            monthlyExpenseText = MASKED_AMOUNT,
            monthlyIncomeText = MASKED_AMOUNT,
            showSevenDayChart = false,
            masked = true,
        )
    } else {
        HomeLedgerDisplay(
            monthlyExpenseText = MoneyMath.formatCents(summary.expenseCents, "¥"),
            monthlyIncomeText = MoneyMath.formatCents(summary.incomeCents, "¥"),
            showSevenDayChart = true,
            masked = false,
        )
    }
}
