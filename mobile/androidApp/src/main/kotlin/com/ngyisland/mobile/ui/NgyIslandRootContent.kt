package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.currentStateAsState
import com.ngyisland.mobile.*
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.shared.sync.*
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.time.LocalDate

private enum class AppSubRoute { NONE, LEDGER, TODOS, PROJECTS }

@Composable
fun NgyIslandRootContent(
    app: NgyIslandApp,
    session: MobileAccountSession,
    notificationTodo: String?,
    group: List<String>,
    consumed: () -> Unit,
    onOpenReminderSettings: () -> Unit,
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
    var overdue by remember { mutableStateOf(emptySet<String>()) }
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
        overdue = database.reminderPlanDao().listAllForAccount(accountKey).filter { it.overdueFlag }.map { it.todoId }.toSet()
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
    if (group.isNotEmpty()) {
        ReminderGroup(app, accountKey, group, consumed) { id ->
            inspect = id
            subRoute = AppSubRoute.TODOS
            consumed()
        }
    }
    if (confirmLogout) AlertDialog(
        onDismissRequest = { confirmLogout = false },
        title = { Text("退出当前设备？") },
        text = { Text("本机会清除缓存和 $pendingOpsCount 条待上传操作，其他设备保持登录。离线退出时需在电脑核对授权。") },
        confirmButton = { TextButton(onClick = { confirmLogout = false; scope.launch { account.logout() } }) { Text("清除并退出") } },
        dismissButton = { TextButton(onClick = { confirmLogout = false }) { Text("取消") } },
    )
    if (alert.isNotEmpty()) AlertDialog(onDismissRequest = { alert = "" }, text = { Text(alert) },
        confirmButton = { TextButton(onClick = { alert = "" }) { Text("知道了") } })
    val back = {
        inspect = null
        account.history = false
        account.requestedMonth = null
        subRoute = AppSubRoute.NONE
        account.request()
    }
    BackHandler(enabled = subRoute != AppSubRoute.NONE || selectedTab != 0) {
        if (subRoute != AppSubRoute.NONE) {
            back()
        } else {
            selectedTab = 0
        }
    }

    MaterialTheme {
        Scaffold(
            bottomBar = {
                if (subRoute == AppSubRoute.NONE) {
                    val colors = MaterialTheme.colorScheme
                    NavigationBar(containerColor = colors.surface, tonalElevation = 0.dp) {
                        for (index in 0..1) {
                            val selected = selectedTab == index
                            val icon = if (index == 0) {
                                if (selected) Icons.Filled.Home else Icons.Outlined.Home
                            } else {
                                if (selected) Icons.Filled.Person else Icons.Outlined.Person
                            }
                            NavigationBarItem(
                                selected = selected,
                                onClick = { selectedTab = index },
                                icon = { Icon(icon, if (index == 0) "首页" else "我的", Modifier.size(28.dp)) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = colors.primary,
                                    indicatorColor = colors.primaryContainer,
                                    unselectedIconColor = colors.onSurfaceVariant,
                                ),
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when {
                    subRoute == AppSubRoute.LEDGER -> LedgerScreen(
                        todayDate, session.timezone, ledgerEntries, categories, months,
                        { month -> account.requestedMonth = month; account.request() },
                        { year -> app.syncApiClient.readAnnual(session,requireNotNull(app.sessionStore.loadToken()),year) },
                        { entry -> save { app.changes.ledger(accountKey, entry) } },
                        { kind, name -> account.addCategory(accountKey, kind, name) }, back,
                    )
                    subRoute == AppSubRoute.TODOS -> TodoViewsScreen(
                        todayDate, yesterdayDate, todos, overdue, historyAsOf == todayDate, inspect, { inspect = null },
                        { account.history = true; account.request() },
                        { row -> save { app.changes.todo(session,row) } },
                        { rows -> save { app.changes.deleteTodos(session, rows) } }, back,
                    )
                    subRoute == AppSubRoute.PROJECTS -> ProjectsScreen(
                        projects, projectItems, months.isNotEmpty(), { project -> save { app.changes.project(accountKey, project) } },
                        { item -> save { app.changes.item(accountKey, item) } }, back,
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
                            syncBadgeText = syncStatusText,
                            onOpenLedger = { subRoute = AppSubRoute.LEDGER },
                            onOpenTodos = { subRoute = AppSubRoute.TODOS },
                            onOpenProjects = { subRoute = AppSubRoute.PROJECTS },
                            onOpenReminders = { selectedTab = 1 },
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
                            onResolveConflict = { id, local -> scope.launch {
                                runCatching { save { app.changes.choose(accountKey,id,local) } }
                                    .onFailure { alert = "冲突已变化，请刷新" }
                            } },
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
