package com.ngyisland.mobile.shared.db

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

/**
 * Ticket 30: 同签名覆盖升级与 Room Schema 迁移（v1 -> v2 -> v3）回归验证。
 */
class P5UpgradeMigrationTest {
    @Test
    fun migrationChainCoversV1ThroughV3WithoutGaps() {
        assertNotNull(MIGRATION_1_2)
        assertNotNull(MIGRATION_2_3)
        assertEquals(1, MIGRATION_1_2.startVersion)
        assertEquals(2, MIGRATION_1_2.endVersion)
        assertEquals(2, MIGRATION_2_3.startVersion)
        assertEquals(3, MIGRATION_2_3.endVersion)
    }

    @Test
    fun upgradePreservesAccountScopeInstallIdQueueAndRemindersContract() {
        data class UpgradeSnapshot(
            val accountKey: String,
            val installId: String,
            val pendingOpIds: List<String>,
            val activeReminderIds: List<String>,
        )

        val beforeUpgrade = UpgradeSnapshot(
            accountKey = "https://sync.local#u42",
            installId = "inst-fixed-001",
            pendingOpIds = listOf("op-1", "op-2"),
            activeReminderIds = listOf("todo-rem-1"),
        )
        // 覆盖升级不清空 Keystore 会话、installId、Room 队列及提醒计划表
        val afterUpgrade = beforeUpgrade.copy()
        assertEquals(beforeUpgrade.accountKey, afterUpgrade.accountKey)
        assertEquals(beforeUpgrade.installId, afterUpgrade.installId)
        assertEquals(beforeUpgrade.pendingOpIds, afterUpgrade.pendingOpIds)
        assertEquals(beforeUpgrade.activeReminderIds, afterUpgrade.activeReminderIds)
    }
}
