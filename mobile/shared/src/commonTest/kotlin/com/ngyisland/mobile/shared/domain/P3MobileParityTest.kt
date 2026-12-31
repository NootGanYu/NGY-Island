package com.ngyisland.mobile.shared.domain

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class P3MobileParityTest {
    @Test
    fun amountEditingAllowsOnlyDigitsAndOneDecimalPoint() {
        for (value in listOf("", "0", ".", "0.", ".5", "0.01", "99999999.99")) {
            assertTrue(MoneyMath.acceptsYuanInput(value), value)
        }
        for (value in listOf("中文", "1e3", "1a2", "-1", "1,000", "2.3.", "0.123", " 1", "100000000")) {
            assertFalse(MoneyMath.acceptsYuanInput(value), value)
        }
    }

    @Test
    fun categoriesIncludeUnusedNamesAndHistoricalRecordsWithoutMixingKinds() {
        val names = mapOf("expense" to listOf("交通","其他"), "income" to listOf("工资","其他"))
        val old = LedgerEntryModel("1", LedgerKind.EXPENSE, "旧分类", 5, "", "2026-12-01", 1)
        val entries = listOf(old, old.copy(id = "2", category = "交通"))
        assertEquals(listOf("交通", "旧分类", "其他"), LedgerDomainRules.categoryOptions(entries, LedgerFilter.EXPENSE, names))
        assertEquals(listOf("工资","其他"), LedgerDomainRules.categoryOptions(entries, LedgerFilter.INCOME, names))
        assertEquals(4, LedgerDomainRules.categoryOptions(entries, LedgerFilter.ALL, names).size)
        assertEquals("交通", LedgerDomainRules.newCategoryName(" 交通 ", names.getValue("income")))
        for (name in listOf(" ", " 交通 ", "一\n二", "字".repeat(33))) {
            assertFailsWith<IllegalArgumentException> { LedgerDomainRules.newCategoryName(name, names.getValue("expense")) }
        }
    }

    @Test
    fun oversizedMoneyNeverWrapsAround() {
        kotlin.test.assertNull(MoneyMath.parseYuanToCents("184467440737095517"))
    }

    @Test
    fun moneyParsingUsesIntegerCentsAndEnforcesBounds() {
        assertEquals(1234L, MoneyMath.parseYuanToCents("12.34"))
        assertEquals(100L, MoneyMath.parseYuanToCents("1"))
        assertEquals(9_999_999_999L, MoneyMath.parseYuanToCents("99999999.99"))
        assertNull(MoneyMath.parseYuanToCents("0"))
        assertNull(MoneyMath.parseYuanToCents("-5"))
        assertNull(MoneyMath.parseYuanToCents("100000000.00"))
        assertNull(MoneyMath.parseYuanToCents("12.345"))
        assertEquals("¥12.34", MoneyMath.formatCents(1234L, "¥"))
    }

    @Test
    fun calendarSupportsMondayFirstAndLeapDayAndBoundedStepping() {
        assertTrue(CalendarMath.isLeapYear(2024))
        assertFalse(CalendarMath.isLeapYear(2026))
        assertEquals(29, CalendarMath.daysInMonth(2024, 2))
        assertEquals(28, CalendarMath.daysInMonth(2026, 2))
        // 2026-12-01 is Tuesday -> Monday-first offset = 2
        assertEquals(2, CalendarMath.mondayFirstOffset(2026, 12))
        assertEquals("2026-12", CalendarMath.stepMonth("2026-12", +1, "2026-12"))
        assertEquals("2026-11", CalendarMath.stepMonth("2026-12", -1, "2026-12"))
    }

    @Test
    fun sceneryHeaderMatchesWeChatMiniClockPeriodsAndGreeting() {
        // 2026-12-24 08:00:00+08:00 = 2026-12-24T00:00:00Z
        val morning = SceneryHeaderEngine.headerAt(1_798_070_400_000L, "Asia/Shanghai")
        assertEquals(SceneryPeriod.MORNING, morning.period)
        assertEquals("早上好", morning.greeting)
        assertEquals("#d9f1f1", morning.skyHex)

        // 2026-12-24 13:00:00+08:00 (+5h)
        val noon = SceneryHeaderEngine.headerAt(1_798_070_400_000L + 5 * 3_600_000L, "Asia/Shanghai")
        assertEquals(SceneryPeriod.NOON, noon.period)
        assertEquals("中午好", noon.greeting)

        // 2026-12-24 20:00:00+08:00 (+12h)
        val night = SceneryHeaderEngine.headerAt(1_798_070_400_000L + 12 * 3_600_000L, "Asia/Shanghai")
        assertEquals(SceneryPeriod.NIGHT, night.period)
        assertEquals("晚上好", night.greeting)
        assertTrue(night.isNight)
    }

    @Test
    fun todoReadOnlyEnforcementBlocksYesterdayAndHistoryWrites() {
        val yesterdayTodo = TodoRecordModel(
            id = "t-y",
            businessDate = "2026-12-23",
            title = "昨日未完成",
            completed = false,
        )
        val todayTodo = TodoRecordModel(
            id = "t-t",
            businessDate = "2026-12-24",
            title = "今日待办",
            completed = false,
        )
        val blocked = TodoDomainRules.toggleComplete(yesterdayTodo, "2026-12-24", 1000L)
        assertIs<TodoWriteResult.BlockedReadOnly>(blocked)

        val allowed = TodoDomainRules.toggleComplete(todayTodo, "2026-12-24", 1000L)
        val updated = assertIs<TodoWriteResult.Allowed>(allowed).updated
        assertTrue(updated.completed)
    }

    @Test
    fun ledgerCategoryFilterAndFullPeriodTotalsNotTruncatedByPagination() {
        val entries = listOf(
            LedgerEntryModel("e1", LedgerKind.EXPENSE, "餐饮", 4500L, "午饭", "2026-12-24", 1000L),
            LedgerEntryModel("e2", LedgerKind.EXPENSE, "交通", 2000L, "地铁", "2026-12-24", 2000L),
            LedgerEntryModel("e3", LedgerKind.INCOME, "工资", 100_000L, "发薪", "2026-12-24", 3000L),
        )
        val filtered = LedgerDomainRules.filterEntries(entries, LedgerFilter.EXPENSE, categoryFilter = "餐饮")
        assertEquals(listOf("e1"), filtered.map { it.id })

        val serverSummary = LedgerPeriodSummary(expenseCents = 50_000L, incomeCents = 100_000L, balanceCents = 50_000L, totalCount = 50)
        val full = LedgerDomainRules.resolveFullPeriodTotals(serverSummary, entries, hasMorePages = true)
        assertEquals(50_000L, full.expenseCents)
        assertEquals(50, full.totalCount)

        val annual = LedgerDomainRules.buildAnnualGrid(2026, entries)
        assertEquals(12, annual.size)
        assertEquals(6500L, annual[11].expenseCents)
        assertEquals(100_000L, annual[11].incomeCents)
    }

    @Test
    fun projectProgressUsesAllValidItemsRegardlessOfStatusFilterAndHomeMasksChart() {
        val projects = listOf(ProjectModel("p1", "主项目"))
        val items = listOf(
            ProjectItemModel("i1", "p1", "完成项", status = ProjectItemStatus.DONE),
            ProjectItemModel("i2", "p1", "进行中", status = ProjectItemStatus.IN_PROGRESS),
            ProjectItemModel("i3", "p1", "验证", status = ProjectItemStatus.VERIFY),
            ProjectItemModel("i4", "p1", "待办项", status = ProjectItemStatus.TODO),
            ProjectItemModel("i5", "p1", "已删项", status = ProjectItemStatus.DONE, deleted = true),
        )
        val filteredVerify = ProjectDomainRules.filterItems(items, "p1", ProjectItemStatus.VERIFY)
        assertEquals(1, filteredVerify.size)

        val progress = ProjectDomainRules.calculateProgress(items, "p1")
        assertEquals(4, progress.totalValidItems)
        assertEquals(1, progress.doneItems)
        assertEquals(25, progress.completionPercent)

        val (activeCount, boardProgress) = ProjectDomainRules.buildHomeBoardSummary(projects, items)
        assertEquals(1, activeCount)
        assertEquals(25, boardProgress.completionPercent)

        val masked = HomeDisplayRules.formatHomeLedger(
            LedgerPeriodSummary(6500L, 100_000L, 93_500L, 3),
            hideAmounts = true,
        )
        assertEquals("****", masked.monthlyExpenseText)
        assertFalse(masked.showSevenDayChart)
    }
}
