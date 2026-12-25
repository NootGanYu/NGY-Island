package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.ngyisland.mobile.shared.db.LedgerEntryEntity
import com.ngyisland.mobile.shared.db.NgyIslandDatabase
import com.ngyisland.mobile.shared.db.ProjectEntity
import com.ngyisland.mobile.shared.db.ProjectItemEntity
import com.ngyisland.mobile.shared.db.TodoItemEntity
import com.ngyisland.mobile.shared.domain.LedgerDomainRules
import com.ngyisland.mobile.shared.domain.LedgerEntryModel
import com.ngyisland.mobile.shared.domain.LedgerKind
import com.ngyisland.mobile.shared.domain.ProjectDomainRules
import com.ngyisland.mobile.shared.domain.ProjectItemModel
import com.ngyisland.mobile.shared.domain.ProjectItemStatus
import com.ngyisland.mobile.shared.domain.ProjectModel
import com.ngyisland.mobile.shared.domain.TodoDomainRules
import com.ngyisland.mobile.shared.domain.TodoRecordModel
import com.ngyisland.mobile.shared.domain.TodoWriteResult
import com.ngyisland.mobile.shared.sync.OfflineSyncRules
import com.ngyisland.mobile.shared.sync.SyncConflictRecord
import kotlinx.coroutines.launch
import java.util.UUID

private val NgyLightColorScheme = lightColorScheme(
    primary = Color(0xFF087D71),
    secondary = Color(0xFFD97706),
    tertiary = Color(0xFF4F46E5),
    background = Color(0xFFF3F6F7),
    surface = Color.White,
)

private enum class AppSubRoute {
    NONE,
    LEDGER,
    TODOS,
    PROJECTS,
}

@Composable
fun NgyIslandRootContent(
    database: NgyIslandDatabase,
    installId: String = "local-install",
    accountKey: String = "local#isolated",
    accountEmail: String? = null,
    appVersionName: String = "0.1.0-rc1",
    onSendTestNotification: () -> Unit = {},
    onOpenReminderSettings: () -> Unit = {},
) {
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
    var syncStatusText by remember { mutableStateOf("已就绪（离线优先）") }

    val nowMs = System.currentTimeMillis()
    val todayDate = remember(nowMs) { OfflineSyncRules.accountBusinessDate(nowMs) }
    val yesterdayDate = remember(nowMs) { OfflineSyncRules.accountBusinessDate(nowMs - 86_400_000L) }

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
                serverRevision = it.serverRevision,
                createdAtMs = it.createdAtMs,
            )
        }
    }

    LaunchedEffect(accountKey, subRoute, selectedTab) {
        reloadAll()
    }

    BackHandler(enabled = subRoute != AppSubRoute.NONE || selectedTab != 0) {
        if (subRoute != AppSubRoute.NONE) {
            subRoute = AppSubRoute.NONE
        } else {
            selectedTab = 0
        }
    }

    MaterialTheme(colorScheme = NgyLightColorScheme) {
        Scaffold(
            bottomBar = {
                if (subRoute == AppSubRoute.NONE) {
                    NavigationBar {
                        NavigationBarItem(
                            selected = selectedTab == 0,
                            onClick = { selectedTab = 0 },
                            icon = { Text("首") },
                            label = { Text("首页") },
                        )
                        NavigationBarItem(
                            selected = selectedTab == 1,
                            onClick = { selectedTab = 1 },
                            icon = { Text("我") },
                            label = { Text("我的") },
                        )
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
                    subRoute == AppSubRoute.LEDGER -> {
                        LedgerScreen(
                            todayDate = todayDate,
                            entries = ledgerEntries,
                            onSaveEntry = { kind, category, amountCents, note, date ->
                                scope.launch {
                                    dao.upsertLedger(
                                        LedgerEntryEntity(
                                            id = "led_${UUID.randomUUID()}",
                                            accountKey = accountKey,
                                            kind = kind.name,
                                            category = category,
                                            amountCents = amountCents,
                                            note = note,
                                            businessDate = date,
                                            occurredAtMs = System.currentTimeMillis(),
                                            deleted = false,
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onDeleteEntry = { id ->
                                scope.launch {
                                    val target = ledgerEntries.find { it.id == id } ?: return@launch
                                    dao.upsertLedger(
                                        LedgerEntryEntity(
                                            id = target.id,
                                            accountKey = accountKey,
                                            kind = target.kind.name,
                                            category = target.category,
                                            amountCents = target.amountCents,
                                            note = target.note,
                                            businessDate = target.businessDate,
                                            occurredAtMs = target.occurredAtMs,
                                            deleted = true,
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onBack = { subRoute = AppSubRoute.NONE },
                        )
                    }
                    subRoute == AppSubRoute.TODOS -> {
                        TodoViewsScreen(
                            todayDate = todayDate,
                            yesterdayDate = yesterdayDate,
                            todos = todos,
                            onAddTodo = { title, date, remindMin ->
                                scope.launch {
                                    val now = System.currentTimeMillis()
                                    val remindAt = remindMin?.takeIf { it > 0 }?.let { now + it * 60_000L }
                                    dao.upsertTodo(
                                        TodoItemEntity(
                                            id = "todo_${UUID.randomUUID()}",
                                            accountKey = accountKey,
                                            businessDate = date,
                                            title = title,
                                            completed = false,
                                            remindAtMs = remindAt,
                                            reminderVersion = 1L,
                                            deleted = false,
                                            updatedAtMs = now,
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onToggleTodo = { item ->
                                scope.launch {
                                    val res = TodoDomainRules.toggleComplete(item, todayDate, System.currentTimeMillis())
                                    if (res is TodoWriteResult.Allowed) {
                                        val u = res.updated
                                        dao.upsertTodo(
                                            TodoItemEntity(
                                                id = u.id,
                                                accountKey = accountKey,
                                                businessDate = u.businessDate,
                                                title = u.title,
                                                completed = u.completed,
                                                remindAtMs = u.remindAtMs,
                                                reminderVersion = u.reminderVersion,
                                                deleted = u.deleted,
                                                updatedAtMs = u.updatedAtMs,
                                            )
                                        )
                                        reloadAll()
                                    }
                                }
                            },
                            onClearReminder = { item ->
                                scope.launch {
                                    val res = TodoDomainRules.updateReminder(item, todayDate, null, System.currentTimeMillis())
                                    if (res is TodoWriteResult.Allowed) {
                                        val u = res.updated
                                        dao.upsertTodo(
                                            TodoItemEntity(
                                                id = u.id,
                                                accountKey = accountKey,
                                                businessDate = u.businessDate,
                                                title = u.title,
                                                completed = u.completed,
                                                remindAtMs = u.remindAtMs,
                                                reminderVersion = u.reminderVersion,
                                                deleted = u.deleted,
                                                updatedAtMs = u.updatedAtMs,
                                            )
                                        )
                                        reloadAll()
                                    }
                                }
                            },
                            onBack = { subRoute = AppSubRoute.NONE },
                        )
                    }
                    subRoute == AppSubRoute.PROJECTS -> {
                        ProjectsScreen(
                            projects = projects,
                            items = projectItems,
                            onCreateProject = { name, desc ->
                                scope.launch {
                                    dao.upsertProject(
                                        ProjectEntity(
                                            id = "proj_${UUID.randomUUID()}",
                                            accountKey = accountKey,
                                            name = name,
                                            description = desc,
                                            archived = false,
                                            deleted = false,
                                            updatedAtMs = System.currentTimeMillis(),
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onCreateItem = { projId, title ->
                                scope.launch {
                                    dao.upsertProjectItem(
                                        ProjectItemEntity(
                                            id = "pitem_${UUID.randomUUID()}",
                                            accountKey = accountKey,
                                            projectId = projId,
                                            title = title,
                                            detail = "",
                                            status = ProjectItemStatus.TODO.name,
                                            deleted = false,
                                            updatedAtMs = System.currentTimeMillis(),
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onUpdateItemStatus = { itemId, newStatus ->
                                scope.launch {
                                    val existing = projectItems.find { it.id == itemId } ?: return@launch
                                    dao.upsertProjectItem(
                                        ProjectItemEntity(
                                            id = existing.id,
                                            accountKey = accountKey,
                                            projectId = existing.projectId,
                                            title = existing.title,
                                            detail = existing.detail,
                                            status = newStatus.name,
                                            deleted = existing.deleted,
                                            updatedAtMs = System.currentTimeMillis(),
                                        )
                                    )
                                    reloadAll()
                                }
                            },
                            onBack = { subRoute = AppSubRoute.NONE },
                        )
                    }
                    selectedTab == 0 -> {
                        val monthPrefix = todayDate.take(7)
                        val monthSummary = LedgerDomainRules.summarizeEntries(
                            ledgerEntries.filter { it.businessDate.startsWith(monthPrefix) }
                        )
                        val sevenDays = (6 downTo 0).map { offset ->
                            val dayStr = OfflineSyncRules.accountBusinessDate(nowMs - offset * 86_400_000L)
                            ledgerEntries
                                .filter { !it.deleted && it.kind == LedgerKind.EXPENSE && it.businessDate == dayStr }
                                .sumOf { it.amountCents }
                        }
                        val todayTodos = todos.filter { !it.deleted && it.businessDate == todayDate }
                        val (activeProjects, boardProgress) = ProjectDomainRules.buildHomeBoardSummary(projects, projectItems)

                        HomeDashboardScreen(
                            todayDate = todayDate,
                            isActive = true,
                            hideAmounts = hideAmounts,
                            onToggleHideAmounts = { hideAmounts = !hideAmounts },
                            monthSummary = monthSummary,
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
                            isActive = true,
                            accountEmail = accountEmail,
                            installId = installId,
                            syncStatusText = syncStatusText,
                            pendingOpsCount = pendingOpsCount,
                            conflicts = conflicts,
                            permissionSummary = "请确认已开启通知、精确闹钟与电池无限制权限",
                            appVersionName = appVersionName,
                            onRetrySync = { syncStatusText = "已触发队列重试" },
                            onResolveConflict = { conflictId, _ ->
                                scope.launch {
                                    dao.deleteConflict(conflictId)
                                    reloadAll()
                                }
                            },
                            onSendTestNotification = onSendTestNotification,
                            onOpenReminderSettings = onOpenReminderSettings,
                            onLogout = { syncStatusText = "已保护未传队列并退出" },
                        )
                    }
                }
            }
        }
    }
}
