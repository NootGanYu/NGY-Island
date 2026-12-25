package com.ngyisland.mobile.shared.db

import kotlin.test.*

class P5UpgradeMigrationTest {
    @Test
    fun eachHistoricSchemaHasAContinuousUpgradePath() {
        assertEquals(listOf(1 to 2,2 to 3),
            listOf(MIGRATION_1_2,MIGRATION_2_3).map { it.startVersion to it.endVersion })
    }
}
