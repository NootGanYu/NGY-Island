package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.currentStateAsState
import com.ngyisland.mobile.*
import com.ngyisland.mobile.shared.db.ReminderPlanEntity
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.shared.sync.*
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.LocalDate
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

private enum class AppSubRoute { NONE, LEDGER, TODOS, PROJECTS }

@Composable
fun NgyIslandRootContent(
    app: NgyIslandApp,
    session: MobileAccountSession,
    notificationTodo: String?,
    group: List<String>,
    consumed: () -> Unit,
    onOpenReminderSettings: () -> Unit,
    offline: Boolean,
) {
    val account = app.account
    val accountKey = session.accountKey
    val database = app.database
    val syncStatusText by account.status.collectAsState()
    val generation by account.refresh.collectAsState()
    val months by account.cachedMonths.collectAsState()
    val historyAsOf by account.historyAsOf.collectAsState()
    val categories by account.categories.collectAsState()
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val visible = lifecycle.isAtLeast(Lifecycle.State.STARTED)
    var confirmLogout by remember { mutableStateOf(false) }
    var showQuick by remember { mutableStateOf(false) }
    var creation by remember { mutableStateOf<Creation?>(null) }
    var syncDetails by remember { mutableStateOf(false) }
    var reminders by remember { mutableStateOf(false) }
    var inspect by remember { mutableStateOf<String?>(null) }
    var alert by remember { mutableStateOf("") }
    val permissions = app.reminderPermissions
    var settingsVersion by remember { mutableIntStateOf(0) }
    val diagnostic = remember(settingsVersion, generation, visible) { permissions.currentState() }
    val nowMs = remember(generation, visible) { System.currentTimeMillis() }
    val todayDate = OfflineSyncRules.accountBusinessDate(nowMs,session.timezone)
    val yesterdayDate = LocalDate.parse(todayDate).minusDays(1).toString()
    val scope = rememberCoroutineScope()
    val dao = remember(database) { database.domainDataDao() }

    var selectedTab by remember { mutableIntStateOf(0) } // 0 = 首页, 1 = 我的
    var subRoute by remember { mutableStateOf(AppSubRoute.NONE) }
    var hideAmounts by remember { mutableStateOf(false) }

    var todos by remember { mutableStateOf<List<TodoRecordModel>>(emptyList()) }
    var ledgerEntries by remember { mutableStateOf<List<LedgerEntryModel>>(emptyList()) }
    var projects by remember { mutableStateOf<List<ProjectModel>>(emptyList()) }
    var projectItems by remember { mutableStateOf<List<ProjectItemModel>>(emptyList()) }
    var pendingOpsCount by remember { mutableIntStateOf(0) }
    var conflicts by remember { mutableStateOf<List<SyncConflictRecord>>(emptyList()) }
    val reminderDao = remember(database) { database.reminderPlanDao() }
    val plans by remember(reminderDao, accountKey) {
        reminderDao.observeActivePlans(accountKey)
    }.collectAsStateWithLifecycle(initialValue = emptyList())
    val overdue = remember(plans) { plans.filter { it.overdueFlag }.map { it.todoId }.toSet() }
    val due by produceState(initialValue = emptyList<ReminderPlanEntity>(),
        plans, group, reminders) {
        val snoozed = if (plans.isEmpty()) emptyList() else reminderDao.listActiveSnoozes(accountKey)
        value = dueReminders(plans, snoozed)
    }
    var loaded by remember { mutableStateOf(false) }
    var savedAt by remember { mutableLongStateOf(0L) }
    suspend fun save(block: suspend () -> Unit) {
        val start = android.os.SystemClock.elapsedRealtime()
        account.save(accountKey,block)
        savedAt = start
    }

    suspend fun reloadAll() {
        todos = dao.listTodos(accountKey).map {
            TodoRecordModel(
                id = it.id,
                businessDate = it.businessDate,
                title = it.title,
                completed = it.completed,
                remindAtMs = it.remindAtMs,
                reminderVersion = it.reminderVersion,
                deleted = it.deleted,
                updatedAtMs = it.updatedAtMs,
            )
        }
        ledgerEntries = dao.listLedger(accountKey).map {
            LedgerEntryModel(
                id = it.id,
                kind = if (it.kind == "INCOME") LedgerKind.INCOME else LedgerKind.EXPENSE,
                category = it.category,
                amountCents = it.amountCents,
                note = it.note,
                businessDate = it.businessDate,
                occurredAtMs = it.occurredAtMs,
                deleted = it.deleted,
            )
        }
        projects = dao.listProjects(accountKey).map {
            ProjectModel(
                id = it.id,
                name = it.name,
                description = it.description,
                archived = it.archived,
                deleted = it.deleted,
                updatedAtMs = it.updatedAtMs,
            )
        }
        projectItems = dao.listProjectItems(accountKey).map {
            ProjectItemModel(
                id = it.id,
                projectId = it.projectId,
                title = it.title,
                detail = it.detail,
                status = runCatching { ProjectItemStatus.valueOf(it.status) }.getOrDefault(ProjectItemStatus.TODO),
                deleted = it.deleted,
                updatedAtMs = it.updatedAtMs,
            )
        }
        pendingOpsCount = dao.listPendingOps(accountKey).size
        conflicts = dao.listConflicts(accountKey).map {
            SyncConflictRecord(
                conflictId = it.conflictId,
                accountKey = it.accountKey,
                entity = it.entity,
                targetId = it.targetId,
                field = it.field,
                localValue = it.localValueJson?.let { value -> Json.parseToJsonElement(value) },
                serverValue = it.serverValueJson?.let { value -> Json.parseToJsonElement(value) },
                serverRevision = it.serverRevision,
                createdAtMs = it.createdAtMs,
            )
        }
        loaded = true
    }

    LaunchedEffect(accountKey, generation, subRoute, savedAt) {
        reloadAll()
        if (savedAt > 0) {
            withFrameNanos { }
            android.util.Log.i("NgyPerformance", "local_save_ms=" + (android.os.SystemClock.elapsedRealtime() - savedAt))
            savedAt = 0
        }
    }
    LaunchedEffect(notificationTodo) {
        if (notificationTodo != null) {
            inspect = notificationTodo
            subRoute = AppSubRoute.TODOS
            consumed()
        }
    }
    LaunchedEffect(loaded, visible, subRoute, selectedTab) {
        if (loaded && visible && subRoute == AppSubRoute.NONE && selectedTab == 0) {
            withFrameNanos { }
            android.util.Log.i("NgyPerformance", "home_ready_ms=" + android.os.SystemClock.elapsedRealtime())
        }
    }
    val back = {
        inspect = null
        creation = null
        account.history = false
        account.requestedMonth = null
        subRoute = AppSubRoute.NONE
        account.request()
    }
    fun inspectTodo(id: String) {
        inspect = id
        subRoute = AppSubRoute.TODOS
    }
    if (showQuick) CreateSheet(projects.isNotEmpty(), { showQuick = false }) { type ->
        showQuick = false
        creation = type
        subRoute = when (type) {
            Creation.BILL -> AppSubRoute.LEDGER
            Creation.TODO -> AppSubRoute.TODOS
            Creation.PROJECT, Creation.ITEM -> AppSubRoute.PROJECTS
        }
    }
    if (group.isNotEmpty() || reminders) {
        fun closeGroup() {
            reminders = false
            if (group.isNotEmpty()) consumed()
        }
        ReminderGroup(app, accountKey, group, due, ::closeGroup, { id ->
            closeGroup()
            inspectTodo(id)
        }, {
            closeGroup()
            subRoute = AppSubRoute.TODOS
        }, {
            closeGroup()
            back()
            selectedTab = 1
        })
    }
    if (syncDetails) SyncSheet(syncStatusText, pendingOpsCount, conflicts, { syncDetails = false },
        { account.request(force = true) }, { syncDetails = false; back(); selectedTab = 1 }) { id, local ->
        scope.launch {
            runCatching { save { app.changes.choose(accountKey, id, local) } }
                .onSuccess { alert = "已处理同步冲突" }
                .onFailure { alert = "冲突已变化，请刷新" }
        }
    }
    if (confirmLogout) {
        val drafts by produceState<Int?>(null, session.installId) {
            value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                app.sessionStore.draftCount(session.installId)
            }
        }
        IslandSheet("退出当前设备？", { confirmLogout = false }, footer = {
            TextButton({ confirmLogout = false }, Modifier.weight(1f)) { Text("取消") }
            Primary("清除并退出", Modifier.weight(1f), enabled = drafts != null, danger = true) {
                confirmLogout = false
                scope.launch { account.logout() }
            }
        }) {
            if (drafts == null) Hint("正在核对本机草稿…")
            else Text("退出会清除本机缓存、$pendingOpsCount 条待上传操作与 $drafts 份草稿。其他设备保持登录。离线退出时请在电脑核对授权。")
            if (pendingOpsCount > 0) Primary("先同步") {
                confirmLogout = false
                account.request(force = true)
            }
        }
    }
    if (alert.isNotEmpty()) IslandSheet("同步提示", { alert = "" }, footer = {
        Primary("知道了") { alert = "" }
    }) { Text(alert) }
    BackHandler(enabled = subRoute != AppSubRoute.NONE || selectedTab != 0) {
        if (subRoute != AppSubRoute.NONE) {
            back()
        } else {
            selectedTab = 0
        }
    }

    Scaffold(
        bottomBar = {
            if (subRoute == AppSubRoute.NONE) IslandDock(selectedTab, { selectedTab = it }, { showQuick = true })
        },
    ) { innerPadding ->
        Column(Modifier.fillMaxSize().padding(innerPadding)) {
            if (offline || (pendingOpsCount > 0 && subRoute == AppSubRoute.NONE)) {
                Hint(if (offline) "当前离线 · $pendingOpsCount 条待上传，联网后自动同步"
                    else "已保存至本机 · $pendingOpsCount 条待上传",
                    Modifier.fillMaxWidth().background(Sunny.Sand).clickable { syncDetails = true }
                        .padding(horizontal = 16.dp, vertical = 8.dp), Sunny.Amber)
            }
            Box(Modifier.fillMaxWidth().weight(1f)) {
                if (!loaded) {
                    LoadingScreen()
                    return@Box
                }
                when {
                    subRoute == AppSubRoute.LEDGER -> LedgerScreen(
                        todayDate, session.timezone, ledgerEntries, categories, months,
                        { month -> account.requestedMonth = month; account.request() },
                        { year -> app.syncApiClient.readAnnual(session,requireNotNull(app.sessionStore.loadToken()),year) },
                        { entry -> save { app.changes.ledger(accountKey, entry) } },
                        { kind, name -> account.addCategory(accountKey, kind, name) }, back,
                        quickAdd = creation == Creation.BILL, consumed = { creation = null },
                    )
                    subRoute == AppSubRoute.TODOS -> TodoViewsScreen(
                        todayDate, yesterdayDate, todos, overdue, historyAsOf == todayDate, inspect, { inspect = null },
                        { account.history = true; account.request() },
                        { row -> save { app.changes.todo(session,row) } },
                        { rows -> save { app.changes.deleteTodos(session, rows) } }, back,
                        quickAdd = creation == Creation.TODO, onCreated = { creation = null },
                        remindersReady = permissions.localRemindersEnabled && diagnostic.canScheduleExactReminders,
                    )
                    subRoute == AppSubRoute.PROJECTS -> ProjectsScreen(
                        projects, projectItems, months.isNotEmpty(), { project -> save { app.changes.project(accountKey, project) } },
                        { item -> save { app.changes.item(accountKey, item) } }, back,
                        creation = creation, consumed = { creation = null },
                    )
                    selectedTab == 0 -> {
                        val monthPrefix = todayDate.take(7)
                        val monthSummary = LedgerDomainRules.summarizeEntries(
                            ledgerEntries.filter { it.businessDate.startsWith(monthPrefix) }
                        )
                        val sevenDays = (6 downTo 0).map { offset ->
                            val dayStr = LocalDate.parse(todayDate).minusDays(offset.toLong()).toString()
                            ledgerEntries
                                .filter { !it.deleted && it.kind == LedgerKind.EXPENSE && it.businessDate == dayStr }
                                .sumOf { it.amountCents }
                        }
                        val todayTodos = todos.filter { !it.deleted && it.businessDate == todayDate }
                        val (activeProjects, boardProgress) = ProjectDomainRules.buildHomeBoardSummary(projects, projectItems)

                        HomeDashboardScreen(
                            todayDate = todayDate,
                            isActive = visible,
                            hideAmounts = hideAmounts,
                            onToggleHideAmounts = { hideAmounts = !hideAmounts },
                            monthSummary = monthSummary,
                            monthCached = monthPrefix in months,
                            haveDashboard = months.isNotEmpty(),
                            sevenDayExpenseCents = sevenDays,
                            todayTodos = todayTodos,
                            activeProjectCount = activeProjects,
                            projectProgress = boardProgress,
                            needsSync = offline || pendingOpsCount > 0 || conflicts.isNotEmpty(),
                            hasAlerts = due.isNotEmpty(),
                            onSync = { syncDetails = true },
                            inspect = ::inspectTodo,
                            complete = { row -> save { app.changes.todo(session, row) } },
                            onOpenLedger = { subRoute = AppSubRoute.LEDGER },
                            onOpenTodos = { subRoute = AppSubRoute.TODOS },
                            onOpenProjects = { subRoute = AppSubRoute.PROJECTS },
                            onOpenReminders = { reminders = true },
                        )
                    }
                    else -> {
                        MineAccountScreen(
                            todayDate = todayDate,
                            isActive = visible,
                            accountEmail = session.email,
                            installId = session.installId,
                            syncStatusText = syncStatusText,
                            pendingOpsCount = pendingOpsCount,
                            conflicts = conflicts,
                            permissionSummary = listOf(
                                "系统通知" to diagnostic.notificationsGranted,
                                "通知渠道" to diagnostic.channelEnabled,
                                "精确闹钟" to diagnostic.exactAlarmAllowed,
                            ).joinToString(" · ") { (label, allowed) -> label + if (allowed) "已开启" else "受限" },
                            appVersionName = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
                            onRetrySync = { account.request(force = true) },
                            onOpenSync = { syncDetails = true },
                            onReminders = { reminders = true },
                            permissionsReady = diagnostic.canScheduleExactReminders,
                            onSendTestNotification = {
                                if (diagnostic.notificationsGranted && diagnostic.channelEnabled) app.reminderNotifier.showTestNotification()
                                else onOpenReminderSettings()
                            },
                            onOpenReminderSettings = onOpenReminderSettings,
                            enabled = permissions.localRemindersEnabled,
                            sound = permissions.soundEnabled,
                            vibrate = permissions.vibrationEnabled,
                            onChange = { enabled, sound, vibrate ->
                                permissions.localRemindersEnabled = enabled
                                permissions.soundEnabled = sound
                                permissions.vibrationEnabled = vibrate
                                app.reminderNotifier.ensureChannels()
                                settingsVersion++
                                account.configureWorker()
                                scope.launch { app.reminderEngine.reconcileAll(accountKey,restoreAlarms = true) }
                                account.request(force = true)
                                if (enabled && !permissions.currentState().canScheduleExactReminders) onOpenReminderSettings()
                            },
                            onLogout = { confirmLogout = true },
                        )
                    }
                }
            }
        }
    }
}
