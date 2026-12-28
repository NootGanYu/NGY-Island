package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.*
import kotlinx.coroutines.launch
import java.time.*
import java.util.UUID

private fun statusLabel(status: ProjectItemStatus?) = when (status) {
    ProjectItemStatus.TODO -> "待办"
    ProjectItemStatus.IN_PROGRESS -> "进行中"
    ProjectItemStatus.VERIFY -> "验证"
    ProjectItemStatus.DONE -> "完成"
    null -> "全部"
}

@Composable
fun ProjectsScreen(
    projects: List<ProjectModel>, items: List<ProjectItemModel>, cached: Boolean,
    saveProject: suspend (ProjectModel) -> Unit, saveItem: suspend (ProjectItemModel) -> Unit,
    back: () -> Unit,
) {
    var selected by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<ProjectItemStatus?>(null) }
    var project by remember { mutableStateOf<ProjectModel?>(null) }
    var entry by remember { mutableStateOf<ProjectItemModel?>(null) }
    val active = projects.find { it.id == selected }
    val visible = ProjectDomainRules.filterItems(items,active?.id,status)
    val total = ProjectDomainRules.calculateProgress(items,active?.id)
    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 16.dp),verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            SectionTitle("项目",back) { project = ProjectModel(UUID.randomUUID().toString(),"") }
            Choices(listOf(null) + projects.map { it.id },selected,{ id -> projects.find { it.id == id }?.name ?: "全部项目" }) {
                selected = it
            }
            if (active != null) {
                TextButton({ project = active }) { Text("编辑项目 · ${active.name}") }
                if (active.description.isNotEmpty()) Text(active.description)
            }
            Text("进度  ${total.doneItems} / ${total.totalValidItems} · ${total.completionPercent}%")
            Choices(listOf(null) + ProjectItemStatus.entries,status,::statusLabel) { status = it }
            OutlinedButton({
                entry = ProjectItemModel(UUID.randomUUID().toString(),active?.id.orEmpty(),"")
            },enabled = projects.isNotEmpty()) { Text("添加事项") }
            if (visible.isEmpty()) Text(if (cached) "暂无事项" else "尚未缓存，请联网后查看")
        }
        items(visible,key = { it.id }) { item ->
            Card({ entry = item },Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text(item.title,style = MaterialTheme.typography.titleMedium)
                    Text("${projects.find { it.id == item.projectId }?.name.orEmpty()} · ${statusLabel(item.status)}")
                    if (item.detail.isNotEmpty()) Text(item.detail,style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    project?.let { row ->
        val draft = rememberFormDraft("project", row.id.takeIf { row.name.isNotBlank() })
        var name by draft.text("name", row.name)
        var description by draft.text("description", row.description)
        EditForm(draft, if (row.name.isBlank()) "新建项目" else "编辑项目",{ project = null },{
            require(name.isNotBlank()) { "请填写名称" }
            saveProject(row.copy(name = name,description = description.trim()))
            selected = row.id
        }) {
            OutlinedTextField(name,{ name = it },label = { Text("项目名称") })
            OutlinedTextField(description,{ description = it },label = { Text("描述") })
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
        },if (existing) suspend { saveItem(row.copy(deleted = true)) } else null) {
            if (!existing) Choices(projects.map { it.id },owner,{ id -> projects.first { it.id == id }.name }) { owner = it }
            OutlinedTextField(title,{ title = it },label = { Text("事项") })
            OutlinedTextField(detail,{ detail = it },label = { Text("备注") })
            Choices(ProjectItemStatus.entries,state,::statusLabel) { state = it }
        }
    }
}
