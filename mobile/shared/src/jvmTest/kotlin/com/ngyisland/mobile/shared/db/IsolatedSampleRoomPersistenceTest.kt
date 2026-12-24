package com.ngyisland.mobile.shared.db

import com.ngyisland.mobile.shared.sample.IsolatedSampleRepository
import com.ngyisland.mobile.shared.sample.SampleClock
import com.ngyisland.mobile.shared.sample.SampleDraft
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class IsolatedSampleRoomPersistenceTest {
    @Test
    fun sqliteRecordSurvivesDatabaseReopen() = runTest {
        val tempDir = File(System.getProperty("java.io.tmpdir"), "ngy-island-p0-${System.nanoTime()}")
        val dbPath = File(tempDir, "isolated_sample.db").absolutePath
        val clock = object : SampleClock {
            override fun nowMs(): Long = 1_766_560_123_000L
        }

        try {
            val db1 = createJvmDatabase(dbPath)
            val repo1 = IsolatedSampleRepository(db1.isolatedSampleDao(), clock)
            val saved = repo1.save(
                SampleDraft(title = "小米14离线重开样例", note = "Room+SQLite持久化"),
                id = "p0-reopen-1",
            )
            assertTrue(saved.isSuccess)
            db1.close()

            val db2 = createJvmDatabase(dbPath)
            val repo2 = IsolatedSampleRepository(db2.isolatedSampleDao(), clock)
            val restored = repo2.latestRecord.first()
            assertNotNull(restored)
            assertEquals("p0-reopen-1", restored.id)
            assertEquals("小米14离线重开样例", restored.title)
            assertEquals("Room+SQLite持久化", restored.note)
            db2.close()
        } finally {
            tempDir.deleteRecursively()
        }
    }
}
