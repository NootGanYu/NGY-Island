package com.ngyisland.mobile.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.ProjectDomainRules
import com.ngyisland.mobile.shared.domain.ProjectItemModel
import com.ngyisland.mobile.shared.domain.ProjectItemStatus
import com.ngyisland.mobile.shared.domain.ProjectModel

/**
 * Tickets 20 & 21: 项目管理、全部/单项目切换、四态筛选与全量进度统计
 */
@Composable
fun ProjectsScreen(
    projects: List<ProjectModel>,
    items: List<ProjectItemModel>,
    onCreateProject: (name: String, description: String) -> Unit,
    onCreateItem: (projectId: String, title: String) -> Unit,
    onUpdateItemStatus: (itemId: String, status: ProjectItemStatus) -> Unit,
    onBack: () -> Unit,
) {
    var selectedProjectId by remember { mutableStateOf<String?>(null) }
    var statusFilter by remember { mutableStateOf<ProjectItemStatus?>(null) }
    var newProjectName by remember { mutableStateOf("") }
    var newItemTitle by remember { mutableStateOf("") }

    val progress = remember(items, selectedProjectId) {
        ProjectDomainRules.calculateProgress(items, selectedProjectId)
    }
    val visibleItems = remember(items, selectedProjectId, statusFilter) {
        ProjectDomainRules.filterItems(items, selectedProjectId, statusFilter)
    }

    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("项目推进", style = MaterialTheme.typography.titleLarge)
            OutlinedButton(onClick = onBack) { Text("返回首页") }
        }

        // 范围切换：全部项目 / 单项目
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilterChip(
                selected = selectedProjectId == null,
                onClick = { selectedProjectId = null },
                label = { Text("全部项目") },
            )
            projects.filterNot { it.deleted }.forEach { proj ->
                FilterChip(
                    selected = selectedProjectId == proj.id,
                    onClick = { selectedProjectId = proj.id },
                    label = { Text(proj.name) },
                )
            }
        }

        // 进度条摘要（按范围下全部有效事项计算，不受筛选态影响）
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "整体进度：${progress.completionPercent}%（已完成 ${progress.doneItems}/${progress.totalValidItems}）",
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = "待办 ${progress.todoItems} · 进行中 ${progress.inProgressItems} · 阻塞 ${progress.blockedItems}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }

        // 四态筛选
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilterChip(selected = statusFilter == null, onClick = { statusFilter = null }, label = { Text("全部") })
            FilterChip(selected = statusFilter == ProjectItemStatus.TODO, onClick = { statusFilter = ProjectItemStatus.TODO }, label = { Text("待办") })
            FilterChip(selected = statusFilter == ProjectItemStatus.IN_PROGRESS, onClick = { statusFilter = ProjectItemStatus.IN_PROGRESS }, label = { Text("进行中") })
            FilterChip(selected = statusFilter == ProjectItemStatus.BLOCKED, onClick = { statusFilter = ProjectItemStatus.BLOCKED }, label = { Text("阻塞") })
            FilterChip(selected = statusFilter == ProjectItemStatus.DONE, onClick = { statusFilter = ProjectItemStatus.DONE }, label = { Text("已完成") })
        }

        // 创建项目与新增事项
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = newProjectName,
                    onValueChange = { newProjectName = it },
                    label = { Text("新建项目名称") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        val name = newProjectName.trim()
                        if (name.isNotEmpty()) {
                            onCreateProject(name, "")
                            newProjectName = ""
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("创建项目")
                }

                val targetProjectId = selectedProjectId ?: projects.firstOrNull { !it.deleted }?.id
                if (targetProjectId != null) {
                    OutlinedTextField(
                        value = newItemTitle,
                        onValueChange = { newItemTitle = it },
                        label = { Text("新增项目事项（离线可用）") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            val title = newItemTitle.trim()
                            if (title.isNotEmpty()) {
                                onCreateItem(targetProjectId, title)
                                newItemTitle = ""
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("添加事项")
                    }
                }
            }
        }

        visibleItems.forEach { item ->
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(item.title, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ProjectItemStatus.entries.forEach { st ->
                            FilterChip(
                                selected = item.status == st,
                                onClick = { onUpdateItemStatus(item.id, st) },
                                label = { Text(st.name) },
                            )
                        }
                    }
                }
            }
        }
    }
}
