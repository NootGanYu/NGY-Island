package com.ngyisland.mobile.shared.sync

import kotlin.test.Test
import kotlin.test.assertEquals

class LedgerCoverageTest {
    @Test
    fun sevenDayChartReadsThePreviousMonthOnlyWhenNeeded() {
        assertEquals(setOf("2026-12"), ledgerMonthsFor("2026-12","2026-12-07"))
        assertEquals(setOf("2026-12", "2027-01"), ledgerMonthsFor("2027-01","2027-01-01"))
        assertEquals(setOf("2024-02", "2024-03"), ledgerMonthsFor("2024-03","2024-03-06"))
        assertEquals(setOf("2026-03"), ledgerMonthsFor("2026-03","2026-12-04"))
    }
}
