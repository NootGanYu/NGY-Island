package com.ngyisland.mobile.shared.sync

import com.ngyisland.mobile.shared.db.*
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.shared.reminder.*
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assume.assumeTrue
import java.io.File
import java.net.*
import java.nio.file.Files
import java.util.UUID
import kotlin.test.*

/** Uses a fresh SQLite file and a loopback-only child process. No installed or configured account is read. */
class LoopbackSyncTest {
    private val now = System.currentTimeMillis()
    private val permissions = ReminderPermissionState(true,true,true,true)
    private val alarms = mutableMapOf<String,Long>()
    private val platform = object : SystemAlarmScheduler, ReminderNotificationGateway {
        override fun scheduleExactAlarm(accountScope:String,todoId:String,reminderVersion:Long,triggerAtMs:Long): Result<Unit> {
            alarms[todoId] = triggerAtMs
            return Result.success(Unit)
        }
        override fun cancelAlarm(accountScope: String,todoId:String) { alarms.remove(todoId) }
        override fun scheduleLocalSnooze(snoozeId:String,accountScope:String,todoId:String,parentReminderVersion:Long,triggerAtMs:Long) = Result.success(Unit)
        override fun cancelLocalSnooze(snoozeId:String) {}
        override fun showBatch(batch:ReminderNotificationBatch) { error("must not notify early") }
        override fun cancelNotification(accountScope:String,todoId:String) {}
        override fun showTestNotification() {}
    }

    @Test
    fun localEditAndQueueCommitTogetherEvenIfOperationCreationFails() = runBlocking {
        val path = File.createTempFile("ngy-rollback-", ".db")
        val db = createJvmDatabase(path.absolutePath)
        try {
            val engine = ReminderEngine(db.reminderPlanDao(),platform,platform,{ permissions })
            val local = LocalChanges(db,engine,{ error("no ID") },{ now })
            assertFails { local.project("k", ProjectModel("id","project")) }
            assertTrue(db.domainDataDao().listProjects("k").isEmpty())
            assertTrue(db.domainDataDao().listPendingOps("k").isEmpty())
        } finally { db.close(); path.delete() }
        Unit
    }

    @Test
    fun batchDeleteRejectsStaleOrHistoricalSelectionsAndRollsBackTheWholeBatch() = runBlocking {
        val file = File.createTempFile("ngy-batch-", ".db")
        val db = createJvmDatabase(file.absolutePath)
        try {
            val session = MobileAccountSession("http://localhost","id","test@example.com",installId = "t",expiresAtMs = now + 60000)
            val key = session.accountKey
            val date = OfflineSyncRules.accountBusinessDate(now, session.timezone)
            val dao = db.domainDataDao()
            val engine = ReminderEngine(db.reminderPlanDao(), platform, platform, { permissions })
            val local = LocalChanges(db, engine, { UUID.randomUUID().toString() }, { now })
            val first = TodoRecordModel("one", date, "same", remindAtMs = now + 600000)
            val second = TodoRecordModel("two", date, "same")
            val past = second.copy(id = "past", businessDate = "2001-01-01")
            local.todo(session, first)
            local.todo(session, second)
            dao.upsertTodo(TodoItemEntity(past.id,key,past.businessDate,past.title,false,null,0,false,now))
            val original = dao.listTodos(key)
            val pending = dao.listPendingOps(key)
            for (bad in listOf(first, past, second.copy(id = "missing"), second.copy(title = "changed"))) {
                assertFailsWith<IllegalArgumentException> { local.deleteTodos(session, listOf(first, bad)) }
                assertEquals(original, dao.listTodos(key))
                assertEquals(pending, dao.listPendingOps(key))
                assertFalse(db.reminderPlanDao().findPlan(key, first.id)!!.deleted)
                assertEquals(first.remindAtMs, alarms[first.id])
            }
        } finally { db.close(); file.delete() }
        Unit
    }

    @Test
    fun oldServiceKeepsCategoryAndRelatedRecordPendingButOtherKindStillSyncs() = runBlocking {
        val file = File.createTempFile("ngy-category-", ".db")
        val db = createJvmDatabase(file.absolutePath)
        val writes = mutableListOf<String>()
        val client = HttpClient(MockEngine { request ->
            when (request.url.encodedPath.substringAfterLast('/')) {
                "operations" -> {
                    val operation = Json.parseToJsonElement(request.body.toByteArray().decodeToString()).jsonObject
                    writes += operation.getValue("id").jsonPrimitive.content
                    if (writes.size == 1) respond("""{"error":"bad_request"}""", HttpStatusCode.BadRequest)
                    else respond("""{"operationId":${operation.getValue("operationId")}}""")
                }
                "delta" -> respond("""{"revision":1,"serverTime":1}""")
                else -> error("unexpected request")
            }
        })
        try {
            val session = MobileAccountSession("https://example.invalid","id","test@example.com",installId = "t",expiresAtMs = now + 60000)
            val key = session.accountKey
            val engine = ReminderEngine(db.reminderPlanDao(), platform, platform, { permissions })
            val local = LocalChanges(db, engine, { UUID.randomUUID().toString() }, { now })
            local.addCategory(key, LedgerKind.EXPENSE, "其他", emptyList())
            val row = LedgerEntryModel("expense", LedgerKind.EXPENSE, "其他", 25, "", "2026-12-31", now)
            local.ledger(key, row)
            local.ledger(key, row.copy(id = "income", kind = LedgerKind.INCOME))
            val sync = AccountSync(db, engine, MobileSyncApiClient(client), { permissions }, { now })
            val result = sync.synchronize(session,"token",1,1,null,false)
            assertEquals(2, result.pending)
            assertTrue(result.blockingReason.orEmpty().contains("升级"))
            val pending = db.domainDataDao().listPendingOps(key)
            val categoryId = pending.single { it.entity == "ledgerCategory" }.targetId
            assertEquals(listOf(categoryId, "income"), writes)
            assertEquals("expense", pending.single { it.entity == "ledgerRecord" }.targetId)
            assertEquals(listOf("其他"), local.withPendingCategories(key, emptyMap())["expense"])
            assertEquals(0, sync.synchronize(session,"token",1,1,null,false).pending)
            assertEquals(listOf(categoryId, "income", categoryId, "expense"), writes)
        } finally { client.close(); db.close(); file.delete() }
        Unit
    }

    @Test
    fun actualServerAndRoomReopenRescheduleConflictAndRevoke() = runBlocking {
        val exe = System.getenv("NGY_SYNC_TEST_BIN")
        assumeTrue("Set NGY_SYNC_TEST_BIN to the local sync-server executable", !exe.isNullOrBlank())
        val root = Files.createTempDirectory("ngy-loopback-").toFile()
        val port = ServerSocket(0,1,InetAddress.getByName("127.0.0.1")).use { it.localPort }
        val host = "127.0.0.1:$port"
        val base = "http://$host"
        val proc = ProcessBuilder(exe).apply {
            environment().apply {
                put("NGY_SYNC_BIND",host)
                put("NGY_SYNC_DB",File(root,"server.db").absolutePath)
                put("NGY_SYNC_MOBILE_ENABLED","true")
                put("NGY_SYNC_MOBILE_ALLOWED_EMAILS","loop@example.com")
                put("NGY_SYNC_REGISTRATION_CODE","temporary")
            }
            redirectErrorStream(true)
            redirectOutput(File(root,"server.log"))
        }.start()
        val client = HttpClient(OkHttp) { engine { config { proxy(Proxy.NO_PROXY) } } }
        val file = File(root,"client.db")
        var db = createJvmDatabase(file.absolutePath)
        try {
            var connected = false
            for (i in 0..60) {
                if (runCatching { Socket("127.0.0.1",port).use { } }.isSuccess) { connected = true; break }
                Thread.sleep(100)
            }
            assertTrue(connected)
            var desktop = ""
            fun request(method:String,path:String,data:String?=null): JsonObject {
                val conn = URI("$base/api/v1/$path").toURL().openConnection(Proxy.NO_PROXY) as HttpURLConnection
                conn.requestMethod = method
                conn.readTimeout = 5000
                conn.setRequestProperty("x-sync-capabilities","field-conflict-v1,shared-reminders-v1")
                if (desktop.isNotEmpty()) conn.setRequestProperty("Authorization","Bearer $desktop")
                if (data != null) {
                    conn.setRequestProperty("Content-Type","application/json")
                    conn.doOutput = true
                    conn.outputStream.use { it.write(data.toByteArray()) }
                }
                check(conn.responseCode in 200..299) { "$method $path: ${conn.responseCode}" }
                return Json.parseToJsonElement(conn.inputStream.bufferedReader().use { it.readText() }.ifEmpty { "{}" }).jsonObject
            }
            desktop = request("POST","auth/register","""{"email":"loop@example.com","password":"isolated-password","inviteCode":"temporary"}""")
                .getValue("token").jsonPrimitive.content
            request("PUT","sync","""{"baseRevision":0,"data":{"v":2,"days":{},"scheduledTodos":[],
                "removed":{"days":{},"scheduled":[]},"plugins":{"projects":[],"items":[],"removed":{"records":[],"items":[],"projects":[]},
                "bookkeeping":{"records":[],"categories":{"expense":["food"],"income":["salary"]}}}}}""")
            val api = MobileSyncApiClient(client)
            val login = api.login(base,"loop@example.com","isolated-password","phone-1","fixture").getOrThrow()
            val session = login.session
            val key = session.accountKey
            val date = OfflineSyncRules.accountBusinessDate(now,session.timezone)
            val month = date.take(7)
            fun engine() = ReminderEngine(db.reminderPlanDao(),platform,platform,{permissions})
            fun edits() = LocalChanges(db,engine(),{UUID.randomUUID().toString()},{now})
            suspend fun sync() = AccountSync(db,engine(),api,{ permissions },{ now })
                .synchronize(session,login.token,0,-1,month,true)
            val item = TodoRecordModel("task",date,"original",remindAtMs = now + 600000)
            edits().todo(session,item)
            edits().addCategory(key, LedgerKind.EXPENSE, " 车费 ", listOf("food"))
            edits().ledger(key, LedgerEntryModel("entry",LedgerKind.EXPENSE,"车费",83,"note",date,now))
            edits().project(key, ProjectModel("project","work","text"))
            edits().item(key, ProjectItemModel("child","project","verify",status = ProjectItemStatus.VERIFY))
            assertEquals(item.remindAtMs,alarms["task"])
            db.close()
            db = createJvmDatabase(file.absolutePath)
            val dao = db.domainDataDao()
            assertEquals(5,dao.listPendingOps(key).size)
            val cached = mapOf("expense" to listOf("food"))
            assertEquals(listOf("food", "车费"), edits().withPendingCategories(key, cached)["expense"])
            val firstSync = sync()
            assertEquals(0,firstSync.pending)
            assertEquals(listOf("food", "车费"), firstSync.categories?.get("expense"))
            assertEquals(cached, edits().withPendingCategories(key, cached))
            assertEquals("车费",dao.listLedger(key).single().category)
            assertEquals("VERIFY",dao.listProjectItems(key).single().status)
            assertEquals(83L,dao.listLedger(key).single().amountCents)
            assertEquals("registered",request("GET","mobile/devices")["receipts"]!!.jsonArray.single().jsonObject["status"]!!.jsonPrimitive.content)
            val snapshot = request("GET","sync")
            val modified = snapshot["data"].toString().replace("original","remote")
                .replace((now + 600000).toString(), (now + 700000).toString())
            request("PUT","sync","""{"baseRevision":${snapshot["revision"]},"data":$modified}""")
            edits().todo(session,item.copy(title = "local"))
            assertEquals(1,sync().pending)
            assertEquals(now + 700000,alarms["task"])
            val conflict = dao.listConflicts(key).single()
            assertEquals("title",conflict.field)
            edits().choose(key,conflict.conflictId,true)
            assertEquals(0,sync().pending)
            assertEquals("local",dao.listTodos(key).single().title)
            edits().todo(session,item.copy(title = "local",completed = true,remindAtMs = now + 700000),2)
            assertNull(alarms["task"])
            assertEquals(0,sync().pending)
            assertTrue(dao.listTodos(key).single().completed)
            val second = TodoRecordModel("two", date, "local", remindAtMs = now + 600000)
            val keep = TodoRecordModel("keep", date, "local")
            val future = TodoRecordModel("later", "2099-01-01", "scheduled")
            for (row in listOf(second, keep, future)) edits().todo(session, row)
            assertEquals(0, sync().pending)
            val completed = item.copy(title = "local", completed = true, remindAtMs = now + 700000)
            edits().deleteTodos(session, listOf(completed, second))
            assertNull(alarms[second.id])
            assertEquals(setOf("keep","later"), dao.listTodos(key).map { it.id }.toSet())
            edits().deleteTodos(session, listOf(future))
            assertEquals(listOf("todo","todo","scheduledTodo"), dao.listPendingOps(key).map { it.entity })
            assertEquals(0, sync().pending)
            assertEquals(keep.id, dao.listTodos(key).single().id)
            val data = request("GET","sync").getValue("data").jsonObject
            assertTrue(data.getValue("scheduledTodos").jsonArray.isEmpty())
            assertEquals(setOf("task", "two"), data.getValue("removed").jsonObject.getValue("days").jsonObject
                .getValue(date).jsonArray.map { it.jsonPrimitive.content }.toSet())
            request("DELETE","mobile/devices/phone-1")
            assertFailsWith<SyncApiError.SessionRevoked> { sync() }
            edits().purge(key)
            assertTrue(dao.listTodos(key).isEmpty() && dao.listLedger(key).isEmpty() && dao.listProjects(key).isEmpty())
        } finally {
            db.close()
            client.close()
            proc.destroy()
            proc.waitFor()
            root.listFiles()?.forEach { it.delete() }
            root.delete()
        }
        Unit
    }
}
