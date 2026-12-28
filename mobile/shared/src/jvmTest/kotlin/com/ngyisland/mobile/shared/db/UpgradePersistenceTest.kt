package com.ngyisland.mobile.shared.db

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import kotlinx.coroutines.runBlocking
import java.io.File
import kotlin.test.*

class UpgradePersistenceTest {
    @Test
    fun openRealV1AndV2FilesAndKeepRowsAcrossSecondOpen() = runBlocking {
        for (version in 1..2) {
            val path = File.createTempFile("ngy-room-v$version-", ".db")
            val conn = BundledSQLiteDriver().open(path.absolutePath)
            try {
                conn.execSQL("""CREATE TABLE isolated_sample_records (
                    id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL,note TEXT NOT NULL,
                    createdAtMs INTEGER NOT NULL,updatedAtMs INTEGER NOT NULL)""")
                conn.execSQL("INSERT INTO isolated_sample_records VALUES ('sample','offline','note',10,11)")
                if (version == 2) {
                    MIGRATION_1_2.migrate(conn)
                    conn.execSQL("""INSERT INTO reminder_plans VALUES (
                        'k::a','k','a','offline','2030-12-01',1900000000000,2,0,0,
                        'REGISTERED',2,10,1,8,0,10)""")
                    conn.execSQL("INSERT INTO local_snoozes VALUES ('z','k','a',2,1900000000100,1,NULL)")
                }
                conn.execSQL("PRAGMA user_version=$version")
            } finally { conn.close() }
            repeat(2) { pass ->
                val db = createJvmDatabase(path.absolutePath)
                try {
                    assertEquals("offline",db.isolatedSampleDao().findById("sample")?.title)
                    if (version == 2) {
                        assertEquals(2L,db.reminderPlanDao().findPlan("k","a")?.registeredVersion)
                        assertEquals("z",db.reminderPlanDao().listActiveSnoozes("k").single().snoozeId)
                    }
                    val dao = db.domainDataDao()
                    if (pass == 0) dao.upsertPendingOp(PendingOperationEntity("op","k","todo","update","a","{}",11,0,null))
                    assertEquals("op",dao.listPendingOps("k").single().operationId)
                } finally { db.close() }
            }
            path.delete()
        }
    }
}
