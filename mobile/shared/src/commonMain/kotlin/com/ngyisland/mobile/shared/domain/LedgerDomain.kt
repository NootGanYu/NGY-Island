package com.ngyisland.mobile.shared.domain

import kotlinx.serialization.Serializable

enum class LedgerKind {
    EXPENSE,
    INCOME,
}

enum class LedgerFilter {
    ALL,
    EXPENSE,
    INCOME,
}

enum class LedgerScope {
    MONTH,
    YEAR,
}

@Serializable
data class LedgerEntryModel(
    val id: String,
    val kind: LedgerKind,
    val category: String,
    val amountCents: Long,
    val note: String = "",
    val businessDate: String, // YYYY-MM-DD in account timezone
    val occurredAtMs: Long,
    val deleted: Boolean = false,
)

data class LedgerPeriodSummary(
    val expenseCents: Long,
    val incomeCents: Long,
    val balanceCents: Long,
    val totalCount: Int,
)

data class LedgerCalendarDayCell(
    val date: String,
    val dayOfMonth: Int,
    val expenseCents: Long,
    val incomeCents: Long,
    val displayValue: String,
    val isToday: Boolean,
    val isFuture: Boolean,
)

data class LedgerMonthAggregate(
    val month: Int, // 1..12
    val monthKey: String, // YYYY-MM
    val expenseCents: Long,
    val incomeCents: Long,
    val expenseCount: Int,
    val incomeCount: Int,
)

/**
 * Tickets 18 & 19: 记账与日月年对账领域逻辑
 * - 整数分校验（正数，上限 99,999,999.99）
 * - 分类筛选同步过滤日汇总和明细行
 * - 整期合计始终以完整汇总为准，不受分页截断影响
 */
object LedgerDomainRules {
    fun newCategoryName(raw: String, existing: List<String>): String {
        val name = raw.trim()
        require(name.isNotEmpty()) { "请输入分类名称" }
        require(name.length <= 32 && name.none { it.isISOControl() }) { "请输入不超过 32 个字符的单行名称" }
        require(name !in existing) { "该分类已存在" }
        return name
    }

    fun categoryOptions(
        entries: List<LedgerEntryModel>, filter: LedgerFilter, categories: Map<String,List<String>>,
    ): List<String> {
        val kinds = if (filter == LedgerFilter.ALL) listOf("expense", "income") else listOf(filter.name.lowercase())
        return (availableCategories(entries, filter) + kinds.flatMap { categories[it].orEmpty() }).distinct()
    }

    fun summarizeEntries(entries: List<LedgerEntryModel>): LedgerPeriodSummary {
        var expense = 0L
        var income = 0L
        var count = 0
        for (e in entries) {
            if (e.deleted) continue
            count++
            if (e.kind == LedgerKind.EXPENSE) expense += e.amountCents else income += e.amountCents
        }
        return LedgerPeriodSummary(
            expenseCents = expense,
            incomeCents = income,
            balanceCents = income - expense,
            totalCount = count,
        )
    }

    fun filterEntries(
        entries: List<LedgerEntryModel>,
        kindFilter: LedgerFilter = LedgerFilter.ALL,
        categoryFilter: String? = null,
        selectedDate: String? = null,
    ): List<LedgerEntryModel> = entries.filter { entry ->
        if (entry.deleted) return@filter false
        if (kindFilter == LedgerFilter.EXPENSE && entry.kind != LedgerKind.EXPENSE) return@filter false
        if (kindFilter == LedgerFilter.INCOME && entry.kind != LedgerKind.INCOME) return@filter false
        if (!categoryFilter.isNullOrBlank() && entry.category != categoryFilter) return@filter false
        if (!selectedDate.isNullOrBlank() && entry.businessDate != selectedDate) return@filter false
        true
    }.sortedByDescending { it.occurredAtMs }

    fun availableCategories(entries: List<LedgerEntryModel>, kindFilter: LedgerFilter = LedgerFilter.ALL): List<String> =
        entries.asSequence()
            .filterNot { it.deleted }
            .filter {
                when (kindFilter) {
                    LedgerFilter.ALL -> true
                    LedgerFilter.EXPENSE -> it.kind == LedgerKind.EXPENSE
                    LedgerFilter.INCOME -> it.kind == LedgerKind.INCOME
                }
            }
            .map { it.category }
            .filter { it.isNotBlank() }
            .distinct()
            .sorted()
            .toList()

    fun buildMonthCalendar(
        year: Int,
        month: Int,
        todayDate: String,
        entries: List<LedgerEntryModel>,
        kindFilter: LedgerFilter = LedgerFilter.ALL,
        categoryFilter: String? = null,
    ): List<LedgerCalendarDayCell> {
        val filtered = filterEntries(entries, kindFilter, categoryFilter, selectedDate = null)
        val byDay = filtered.groupBy { it.businessDate }
        val totalDays = CalendarMath.daysInMonth(year, month)
        val monthPrefix = "${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}"
        return (1..totalDays).map { day ->
            val date = "$monthPrefix-${day.toString().padStart(2, '0')}"
            val summary = summarizeEntries(byDay[date].orEmpty())
            val exp = if (kindFilter == LedgerFilter.INCOME) 0L else summary.expenseCents
            val inc = if (kindFilter == LedgerFilter.EXPENSE) 0L else summary.incomeCents
            val label = when {
                exp > 0L -> MoneyMath.compactCents(exp)
                inc > 0L -> "+${MoneyMath.compactCents(inc)}"
                else -> ""
            }
            LedgerCalendarDayCell(
                date = date,
                dayOfMonth = day,
                expenseCents = exp,
                incomeCents = inc,
                displayValue = label,
                isToday = date == todayDate,
                isFuture = date > todayDate,
            )
        }
    }

    fun buildAnnualGrid(
        year: Int,
        entries: List<LedgerEntryModel>,
    ): List<LedgerMonthAggregate> {
        val yearPrefix = "${year.toString().padStart(4, '0')}-"
        val inYear = entries.filter { !it.deleted && it.businessDate.startsWith(yearPrefix) }
        return (1..12).map { m ->
            val monthKey = "$yearPrefix${m.toString().padStart(2, '0')}"
            val rows = inYear.filter { it.businessDate.startsWith(monthKey) }
            var exp = 0L
            var inc = 0L
            var expCount = 0
            var incCount = 0
            for (r in rows) {
                if (r.kind == LedgerKind.EXPENSE) {
                    exp += r.amountCents
                    expCount++
                } else {
                    inc += r.amountCents
                    incCount++
                }
            }
            LedgerMonthAggregate(
                month = m,
                monthKey = monthKey,
                expenseCents = exp,
                incomeCents = inc,
                expenseCount = expCount,
                incomeCount = incCount,
            )
        }
    }

    /**
     * 完整期间总计优先使用服务端完整聚合值，避免分页列表只加载第一页时截断总计。
     */
    fun resolveFullPeriodTotals(
        serverSummary: LedgerPeriodSummary?,
        loadedEntries: List<LedgerEntryModel>,
        hasMorePages: Boolean,
    ): LedgerPeriodSummary = when {
        serverSummary != null && hasMorePages -> serverSummary
        serverSummary != null && loadedEntries.isEmpty() -> serverSummary
        else -> summarizeEntries(loadedEntries)
    }
}
