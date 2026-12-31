package com.ngyisland.mobile.sync

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.domain.LedgerKind
import com.ngyisland.mobile.shared.domain.TodoRecordModel
import com.ngyisland.mobile.shared.sync.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class AccountController(private val app: NgyIslandApp) {
    private val store get() = app.sessionStore
    private val prefs = app.getSharedPreferences("ngy_sync_state", Context.MODE_PRIVATE)
    private val gate = Mutex()
    private val actions = Mutex()
    private val jobs = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val coordinator by lazy {
        AccountSync(app.database, app.reminderEngine, app.syncApiClient, app.reminderPermissions::currentState, System::currentTimeMillis)
    }
    val current = MutableStateFlow<MobileAccountSession?>(null)
    val ready = MutableStateFlow(false)
    val status = MutableStateFlow("")
    val refresh = MutableStateFlow(0L)
    val cachedMonths = MutableStateFlow<Set<String>>(emptySet())
    val historyAsOf = MutableStateFlow<String?>(null)
    val categories = MutableStateFlow<Map<String,List<String>>>(emptyMap())
    private val requests = kotlinx.coroutines.channels.Channel<Unit>(kotlinx.coroutines.channels.Channel.CONFLATED)
    private val forceRequested = java.util.concurrent.atomic.AtomicBoolean(false)
    @Volatile var requestedMonth: String? = null
    @Volatile var history = false

    fun permitsReminder(key: String?) = key != null && store.loadSession()?.accountKey == key

    fun matches(key: String?) = key != null && store.loadSession()?.let {
        it.accountKey == key && it.expiresAtMs > System.currentTimeMillis()
    } == true && store.lifecycleState() == SessionLifecycleState.ACTIVE

    suspend fun restore(rebuildAlarms: Boolean = false) = withContext(Dispatchers.IO) {
        gate.withLock { restoreStoredSession(rebuildAlarms) }
    }

    private suspend fun restoreStoredSession(rebuildAlarms: Boolean) {
        val session = store.loadSession()
        app.reminderNotifier.ensureChannels()
        if (session != null && session.expiresAtMs <= System.currentTimeMillis()) store.markExpiredLocked()
        current.value = session?.takeIf { store.lifecycleState() == SessionLifecycleState.ACTIVE }
        val last = prefs.getLong("last",0L)
        if (last > 0) status.value = "上次同步 " + java.text.DateFormat.getDateTimeInstance().format(java.util.Date(last))
        if (current.value == null && session != null) status.value = "会话到期，请重新登录原账号，待上传内容已保留"
        cachedMonths.value = prefs.getStringSet("cached_months", null).orEmpty()
        historyAsOf.value = prefs.getString("history_day", null)
        val cached = listOf("expense","income").associateWith { prefs.getStringSet(it, null)?.toList().orEmpty() }
        categories.value = if (session == null) emptyMap() else app.changes.withPendingCategories(session.accountKey, cached)
        ready.value = true
        configureWorker()
        if (session != null) {
            app.reminderEngine.reconcileAll(session.accountKey, restoreAlarms = rebuildAlarms)
        }
    }

    fun configureWorker() {
        if (current.value != null && app.reminderPermissions.localRemindersEnabled) ReminderSyncWorker.schedule(app)
        else ReminderSyncWorker.cancel(app)
    }

    suspend fun login(url: String, email: String, password: String) = withContext(Dispatchers.IO) {
        gate.withLock {
            val prior = store.loadSession()
            if (prior != null) require(prior.email.equals(email.trim(), true) && prior.serverUrl == url.trim().trimEnd('/')) {
                "请使用原服务和邮箱恢复未同步数据"
            }
            val reply = app.syncApiClient.login(url,email,password,store.getOrCreateInstallId(),Build.MODEL).getOrThrow()
            require(prior == null || prior.accountKey == reply.session.accountKey) { "账号不匹配" }
            store.saveSession(reply.token,reply.session)
            prefs.edit().remove("cursor").remove("revision").apply()
            status.value = "正在同步"
            current.value = reply.session
            configureWorker()
        }
        request()
    }

    init {
        jobs.launch {
            for (request in requests) sync(force = forceRequested.getAndSet(false))
        }
    }

    fun request(force: Boolean = false) {
        if (force) forceRequested.set(true)
        requests.trySend(Unit)
    }

    suspend fun sync(background: Boolean = false, force: Boolean = false): Boolean = withContext(Dispatchers.IO) {
        gate.withLock {
            val session = store.loadSession() ?: return@withLock true
            val token = store.loadToken() ?: return@withLock true
            val now = System.currentTimeMillis()
            try {
                if (session.expiresAtMs <= now) throw SyncApiError.SessionExpired
                val today = OfflineSyncRules.accountBusinessDate(now, session.timezone)
                val month = requestedMonth ?: today.take(7)
                val includeHistory = history
                val scope = "$month:$today:$includeHistory"
                val rev = if (force || scope != prefs.getString("scope", null)) -1L else prefs.getLong("revision",-1L)
                val permission = app.reminderPermissions.currentState().restrictionReason.name
                val needsCheck = permission != prefs.getString("permission", null)
                val result = coordinator.synchronize(session,token,if (force || needsCheck) 0 else prefs.getLong("cursor",0L),
                    rev, if (background) null else month, includeHistory) { store.loadToken() == token }
                val edit = prefs.edit().putString("permission",permission).putLong("cursor",result.cursor).putLong("last",now)
                if (!background) edit.putLong("revision",result.revision).putString("scope",scope)
                val cats = result.categories
                if (cats != null) {
                    cachedMonths.value = cachedMonths.value + result.loadedMonths
                    edit.putStringSet("cached_months", cachedMonths.value)
                    if (includeHistory) {
                        historyAsOf.value = today
                        edit.putString("history_day", today)
                    }
                    actions.withLock {
                        val merged = app.changes.withPendingCategories(session.accountKey, cats)
                        merged.forEach { (key, values) -> edit.putStringSet(key, values.toSet()) }
                        edit.apply()
                        categories.value = merged
                    }
                } else edit.apply()
                status.value = result.blockingReason ?: if (result.pending > 0) "待处理 ${result.pending} 条"
                    else "已同步 · " + java.text.DateFormat.getTimeInstance().format(java.util.Date(now))
                result.pending == 0
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                when (e) {
                    SyncApiError.SessionRevoked -> clear(session, true)
                    SyncApiError.SessionExpired -> {
                        store.markExpiredLocked()
                        current.value = null
                        configureWorker()
                        status.value = SyncApiError.SessionExpired.message
                    }
                    else -> status.value = if (e is SyncApiError) e.message else "同步未完成，已保留本地数据"
                }
                false
            } finally {
                refresh.update { it + 1 }
            }
        }
    }

    suspend fun save(key: String, block: suspend () -> Unit) = withContext(Dispatchers.IO) {
        actions.withLock {
            require(matches(key)) { "登录已失效" }
            block()
            refresh.update { it + 1 }
        }
        request()
    }

    suspend fun addCategory(key: String, kind: LedgerKind, raw: String) = save(key) {
        val group = kind.name.lowercase()
        val existing = categories.value[group].orEmpty()
        val name = app.changes.addCategory(key, kind, raw, existing)
        val names = existing + name
        prefs.edit().putStringSet(group, names.toSet()).apply()
        categories.value = categories.value + (group to names)
    }

    suspend fun complete(id: String, version: Long) {
        val session = store.loadSession() ?: return
        val plan = app.database.reminderPlanDao().findPlan(session.accountKey,id) ?: return
        save(session.accountKey) {
            app.changes.todo(session,TodoRecordModel(id,plan.businessDate,plan.title,true,plan.remindAtMs),version)
        }
        app.reminderNotifier.cancelNotification(session.accountKey,id)
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        gate.withLock {
            val session = store.loadSession() ?: return@withLock
            val confirmed = store.loadToken()?.let { app.syncApiClient.logout(session.serverUrl,it).isSuccess } == true
            clear(session,false)
            status.value = if (confirmed) "已安全退出" else "已清理本机，云端注销尚未确认，请在电脑核对设备授权"
        }
    }

    private suspend fun clear(session: MobileAccountSession, revoked: Boolean) = actions.withLock {
        val key = session.accountKey
        val dao = app.database.reminderPlanDao()
        for (plan in dao.listAllForAccount(key)) app.alarmScheduler.cancelAlarm(key,plan.todoId)
        for (snooze in dao.listActiveSnoozes(key)) app.alarmScheduler.cancelLocalSnooze(snooze.snoozeId)
        app.changes.purge(key)
        app.getSystemService(NotificationManager::class.java).cancelAll()
        store.clearSessionOnRevokeOrLogout(if (revoked) SessionLifecycleState.REVOKED else SessionLifecycleState.SIGNED_OUT)
        prefs.edit().clear().apply()
        categories.value = emptyMap()
        cachedMonths.value = emptySet()
        historyAsOf.value = null
        current.value = null
        history = false
        requestedMonth = null
        status.value = if (revoked) "此设备授权已撤销，本机缓存已清理" else "已退出"
        configureWorker()
    }
}
