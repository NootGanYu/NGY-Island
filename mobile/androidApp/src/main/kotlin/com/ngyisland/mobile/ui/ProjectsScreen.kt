package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.ui.theme.Sunny
import java.util.UUID
import kotlinx.coroutines.launch

private fun statusLabel(status: ProjectItemStatus?) = when (status) {
    ProjectItemStatus.TODO -> "待办"
    ProjectItemStatus.IN_PROGRESS -> "进行中"
    ProjectItemStatus.VERIFY -> "验证"
    ProjectItemStatus.DONE -> "完成"
    null -> "全部"
}

@Composable
internal fun ProjectsScreen(
    projects: List<ProjectModel>, items: List<ProjectItemModel>, cached: Boolean,
    saveProject: suspend (ProjectModel) -> Unit, saveItem: suspend (ProjectItemModel) -> Unit,
    back: () -> Unit, creation: Creation? = null, consumed: () -> Unit = {},
) {
    var selected by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<ProjectItemStatus?>(null) }
    var project by remember { mutableStateOf<ProjectModel?>(null) }
    var entry by remember { mutableStateOf<ProjectItemModel?>(null) }
    val active = projects.find { it.id == selected }
    val visible = ProjectDomainRules.filterItems(items,active?.id,status)
    val total = ProjectDomainRules.calculateProgress(items,active?.id)
    var statusItem by remember { mutableStateOf<String?>(null) }
    val listState = rememberLazyListState()
    fun createProject() { project = ProjectModel(UUID.randomUUID().toString(), "") }
    fun createItem() {
        entry = ProjectItemModel(UUID.randomUUID().toString(), active?.id.orEmpty(), "",
            status = status ?: ProjectItemStatus.TODO)
    }
    fun select(id: String?) { selected = id; status = null }
    fun navigateBack() { if (active == null) back() else select(null) }
    BackHandler(active != null) { navigateBack() }
    LaunchedEffect(creation) {
        when (creation) {
            Creation.PROJECT -> createProject()
            Creation.ITEM -> if (projects.isEmpty()) createProject() else createItem()
            else -> return@LaunchedEffect
        }
        consumed()
    }
    LaunchedEffect(selected, status) { listState.scrollToItem(0) }
    val names = remember(projects) { projects.associate { it.id to it.name } }
    Column(Modifier.fillMaxSize()) {
        SectionTitle("项目", ::navigateBack, ::createProject)
        if (projects.isEmpty()) {
            EmptyState(if (cached) "创建第一个项目" else "尚未缓存，请联网后查看", Glyph.Folder, "新建项目", ::createProject)
        } else LazyColumn(Modifier.weight(1f).padding(horizontal = Sunny.Gutter), state = listState,
            contentPadding = PaddingValues(bottom = 24.dp)) {
            item {
                ProjectPicker(projects, selected, true, ::select)
                Spacer(Modifier.height(12.dp))
                Panel {
                    Column(Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Column(Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(active?.name ?: "全部项目", Modifier.weight(1f), fontSize = 18.sp,
                                        fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    if (active != null) ActionIcon(Glyph.PenLine, "编辑项目", size = 18.dp) { project = active }
                                }
                                if (active == null) Hint("${projects.size} 个项目")
                                else if (active.description.isNotEmpty()) Hint(active.description, lines = 3)
                            }
                            ProgressRing(total.completionPercent, 58.dp, Sunny.Teal)
                        }
                        if (active == null) {
                            val perProject = remember(items) { items.filterNot { it.deleted }.groupBy { it.projectId } }
                            for (p in projects) {
                                val stats = ProjectDomainRules.calculateProgress(perProject[p.id].orEmpty())
                                Row(Modifier.fillMaxWidth().clickable { select(p.id) }.heightIn(min = 40.dp),
                                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Text(p.name, Modifier.weight(1.2f), maxLines = 1, overflow = TextOverflow.Ellipsis,
                                        fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    Meter(stats.completionPercent / 100f, Modifier.weight(1f))
                                    Hint("${stats.doneItems}/${stats.totalValidItems}")
                                }
                            }
                        }
                        Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Hint("已完成 ${total.doneItems} / ${total.totalValidItems} 项", Modifier.weight(1f))
                            Minor("添加事项", icon = Glyph.Plus, onClick = ::createItem)
                        }
                    }
                }
                Row(Modifier.padding(vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (value in listOf(null) + ProjectItemStatus.entries) {
                        Chip(statusLabel(value), value == status, Modifier.weight(if (value == ProjectItemStatus.IN_PROGRESS) 1.28f else 1f)) {
                            status = value
                        }
                    }
                }
                if (visible.isEmpty()) EmptyState(if (cached) "暂无事项" else "尚未缓存，请联网后查看",
                    Glyph.ClipboardCheck, "添加事项", ::createItem)
                else Row(Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                    .padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Heading("事项清单", Modifier.weight(1f))
                    Hint("${visible.size} 项")
                }
            }
            itemsIndexed(visible, key = { _, item -> item.id }) { index, item ->
                val radius = if (index == visible.lastIndex) 22.dp else 0.dp
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = radius, bottomEnd = radius))
                    .background(Color.White).clickable { entry = item }.padding(horizontal = 10.dp)) {
                    if (index > 0) HorizontalDivider(color = Sunny.Line)
                    Row(Modifier.heightIn(min = 68.dp).padding(vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconButton({ statusItem = item.id }) { StateBadge(item.status) }
                        Column(Modifier.weight(1f)) {
                            Text(item.title, fontSize = 15.sp, fontWeight = FontWeight.Medium,
                                maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Hint(listOfNotNull(if (active == null) names[item.projectId] else null, statusLabel(item.status),
                                item.detail.takeIf(String::isNotEmpty)).joinToString(" · "), lines = 2)
                        }
                        Icon(Glyph.ChevronRight, null, Modifier.size(16.dp), tint = Sunny.Muted)
                    }
                }
            }
        }
    }
    val current = items.find { it.id == statusItem && !it.deleted }
    if (current != null) StatusSheet(current, { statusItem = null }, saveItem)
    project?.let { row ->
        val draft = rememberFormDraft("project", row.id.takeIf { row.name.isNotBlank() })
        var name by draft.text("name", row.name)
        var description by draft.text("description", row.description)
        EditForm(draft, if (row.name.isBlank()) "新建项目" else "编辑项目",{ project = null },{
            require(name.isNotBlank()) { "请填写名称" }
            saveProject(row.copy(name = name,description = description.trim()))
            select(row.id)
        }) {
            IslandField("项目名称", name, { name = it }, single = true)
            IslandField("描述", description, { description = it })
        }
    }
    entry?.let { row ->
        val existing = items.any { it.id == row.id }
        val draft = rememberFormDraft("item", row.id.takeIf { existing })
        var owner by draft.text("project",row.projectId)
        var title by draft.text("title",row.title)
        var detail by draft.text("detail",row.detail)
        var state by draft.field("status",row.status) { ProjectItemStatus.valueOf(it) }
        EditForm(draft, if (existing) "编辑事项" else "新建事项",{ entry = null },{
            require(projects.any { it.id == owner }) { "请选择项目" }
            require(title.isNotBlank()) { "请填写事项" }
            saveItem(row.copy(projectId = owner,title = title,detail = detail.trim(),status = state))
            select(owner)
        }, if (existing) suspend { saveItem(row.copy(deleted = true)) } else null) {
            if (!existing) {
                Hint("所属项目")
                ProjectPicker(projects, owner, false) { owner = it.orEmpty() }
            } else Hint("所属项目 · ${names[owner].orEmpty()}")
            IslandField("事项", title, { title = it })
            IslandField("备注", detail, { detail = it })
            Choices(ProjectItemStatus.entries, state, ::statusLabel) { state = it }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProjectPicker(projects: List<ProjectModel>, selected: String?, all: Boolean, pick: (String?) -> Unit) {
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (all) Chip("全部项目", selected == null) { pick(null) }
        for (p in projects) Chip(p.name, selected == p.id) { pick(p.id) }
    }
}

@Composable
private fun StateBadge(status: ProjectItemStatus) {
    val (icon, ink, fill) = when (status) {
        ProjectItemStatus.TODO -> Triple(Glyph.CircleDashed, Sunny.Teal, Sunny.Mint)
        ProjectItemStatus.IN_PROGRESS -> Triple(Glyph.CircleDot, Sunny.Blue, Sunny.Sky)
        ProjectItemStatus.VERIFY -> Triple(Glyph.ClipboardCheck, Sunny.Amber, Sunny.Sand)
        ProjectItemStatus.DONE -> Triple(Glyph.CircleCheckBig, Sunny.Green, Sunny.Leaf)
    }
    Badge(icon, ink, fill, "变更状态 · ${statusLabel(status)}")
}

@Composable
private fun StatusSheet(item: ProjectItemModel, close: () -> Unit, save: suspend (ProjectItemModel) -> Unit) {
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    IslandSheet("变更事项状态", close, busy, error) {
        Text(item.title, color = Sunny.Muted)
        for (state in ProjectItemStatus.entries) {
            Row(Modifier.fillMaxWidth().clickable(!busy) {
                if (state == item.status) close()
                else {
                    busy = true
                    scope.launch {
                        runCatching { save(item.copy(status = state)) }.onSuccess { close() }
                            .onFailure { error = "未能更新事项，请重试" }
                        busy = false
                    }
                }
            }.heightIn(min = 52.dp), horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically) {
                StateBadge(state)
                Heading(statusLabel(state), Modifier.weight(1f), 15)
                if (item.status == state) Icon(Glyph.Check, null, tint = Sunny.Teal)
            }
        }
    }
}
