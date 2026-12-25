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
import androidx.compose.material3.Checkbox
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
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.TodoDomainRules
import com.ngyisland.mobile.shared.domain.TodoRecordModel
import com.ngyisland.mobile.shared.domain.TodoSection

/**
 * Ticket 17: 每日待办与历史（今日 / 已安排 / 昨日未完成[只读] / 历史[只读]）
 */
@Composable
fun TodoViewsScreen(
    todayDate: String,
    yesterdayDate: String,
    todos: List<TodoRecordModel>,
    onAddTodo: (title: String, date: String, remindOffsetMin: Int?) -> Unit,
    onToggleTodo: (TodoRecordModel) -> Unit,
    onClearReminder: (TodoRecordModel) -> Unit,
    onBack: () -> Unit,
) {
    var selectedSection by remember { mutableStateOf(TodoSection.TODAY) }
    var draftTitle by remember { mutableStateOf("") }
    var remindInMinutes by remember { mutableStateOf("") }

    val partitioned = remember(todos, todayDate, yesterdayDate) {
        TodoDomainRules.partitionTodos(todos, todayDate, yesterdayDate)
    }
    val visibleItems = partitioned[selectedSection].orEmpty()
    val readOnlySection = selectedSection == TodoSection.YESTERDAY_INCOMPLETE ||
        selectedSection == TodoSection.HISTORY_READONLY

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
            Text("待办", style = MaterialTheme.typography.titleLarge)
            OutlinedButton(onClick = onBack) { Text("返回首页") }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(
                TodoSection.TODAY to "今日",
                TodoSection.SCHEDULED to "已安排",
                TodoSection.YESTERDAY_INCOMPLETE to "昨日未完",
                TodoSection.HISTORY_READONLY to "历史",
            ).forEach { (section, label) ->
                FilterChip(
                    selected = selectedSection == section,
                    onClick = { selectedSection = section },
                    label = { Text(label) },
                )
            }
        }

        if (!readOnlySection) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = draftTitle,
                        onValueChange = { draftTitle = it },
                        label = { Text("待办标题") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = remindInMinutes,
                        onValueChange = { remindInMinutes = it },
                        label = { Text("提醒（几分钟后，可留空）") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            val title = draftTitle.trim()
                            if (title.isNotEmpty()) {
                                onAddTodo(title, todayDate, remindInMinutes.trim().toIntOrNull())
                                draftTitle = ""
                                remindInMinutes = ""
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("保存到本地并排队同步")
                    }
                }
            }
        } else {
            Text(
                text = "昨日未完成与历史记录均为只读视图，写路径已拦截。",
                style = MaterialTheme.typography.bodySmall,
            )
        }

        if (visibleItems.isEmpty()) {
            Text("当前分组暂无待办", style = MaterialTheme.typography.bodyMedium)
        } else {
            visibleItems.forEach { item ->
                val isReadOnly = TodoDomainRules.isReadOnlyDate(item.businessDate, todayDate)
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Checkbox(
                                checked = item.completed,
                                onCheckedChange = { if (!isReadOnly) onToggleTodo(item) },
                                enabled = !isReadOnly,
                            )
                            Column {
                                Text(item.title, style = MaterialTheme.typography.bodyLarge)
                                Text(
                                    text = "${item.businessDate}${if (item.remindAtMs != null) " · 已设提醒 v${item.reminderVersion}" else ""}",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                        if (!isReadOnly && item.remindAtMs != null) {
                            OutlinedButton(onClick = { onClearReminder(item) }) { Text("清除提醒") }
                        }
                    }
                }
            }
        }
    }
}
