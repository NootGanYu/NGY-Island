package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.*
import kotlinx.coroutines.launch
import java.time.*
import java.util.UUID

private fun localTime(ms: Long) = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault())

@Composable
fun TodoViewsScreen(
    todayDate: String, yesterdayDate: String, todos: List<TodoRecordModel>, overdue: Set<String>,
    historyCached: Boolean, inspect: String?, consumed: () -> Unit, history: () -> Unit,
    save: suspend (TodoRecordModel) -> Unit, delete: suspend (List<TodoRecordModel>) -> Unit, back: () -> Unit,
) {
    val sections = TodoDomainRules.partitionTodos(todos,todayDate,yesterdayDate)
    val scope = rememberCoroutineScope()
    var section by remember { mutableStateOf(TodoSection.TODAY) }
    var edit by remember { mutableStateOf<TodoRecordModel?>(null) }
    var error by remember { mutableStateOf("") }
    var selecting by remember(section, todayDate) { mutableStateOf(false) }
    var selected by remember(selecting) { mutableStateOf(emptySet<String>()) }
    var confirm by remember(selecting) { mutableStateOf<List<TodoRecordModel>?>(null) }
    var deleting by remember { mutableStateOf(false) }
    BackHandler(selecting) { if (!deleting) selecting = false }
    LaunchedEffect(inspect,todos) {
        if (inspect != null) {
            val found = todos.find { it.id == inspect }
            if (found == null) error = "正在等待同步待办详情"
            else {
                error = ""
                selecting = false
                edit = found
                consumed()
            }
        }
    }
    val today = LocalDate.parse(todayDate)
    val yesterday = sections.getValue(TodoSection.YESTERDAY_INCOMPLETE)
    val current = sections.getValue(section)
    val chosen = if (selecting) current.filter { it.id in selected } else emptyList()
    fun toggle(id: String) {
        selected = if (id in selected) selected - id else selected + id
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        if (selecting) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically) {
                TextButton({ selecting = false }) { Text("取消") }
                val all = chosen.size == current.size && current.isNotEmpty()
                TextButton({
                    selected = if (all) emptySet() else current.map { it.id }.toSet()
                }, enabled = current.isNotEmpty()) { Text(if (all) "取消全选" else "全选") }
                Button(
                    { confirm = chosen }, enabled = chosen.isNotEmpty() && !deleting,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                ) { Text("删除 (${chosen.size})") }
            }
        } else {
            SectionTitle("待办", back) {
                edit = TodoRecordModel(UUID.randomUUID().toString(),if (section == TodoSection.SCHEDULED)
                    today.plusDays(1).toString() else todayDate, "")
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    Choices(listOf(TodoSection.TODAY,TodoSection.SCHEDULED,TodoSection.HISTORY_READONLY),section,{
                        when (it) { TodoSection.TODAY -> "今日"; TodoSection.SCHEDULED -> "已安排"; else -> "历史" }
                    }) { section = it; error = ""; if (it == TodoSection.HISTORY_READONLY) history() }
                }
                if (section != TodoSection.HISTORY_READONLY && current.isNotEmpty()) {
                    TextButton({ error = ""; selecting = true }) { Text("批量删除") }
                }
            }
        }
        if (selecting) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween) {
                Text(if (section == TodoSection.TODAY) "选择今日待办" else "选择已安排待办")
                if (current.any { it.completed }) {
                    TextButton({ selected = current.filter { it.completed }.map { it.id }.toSet() }) { Text("选择已完成") }
                }
            }
        } else if (section == TodoSection.TODAY) Text("今日进度  ${current.count { it.completed }} / ${current.size}")
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        if (section == TodoSection.HISTORY_READONLY && !historyCached)
            Text("历史尚未完整缓存，请联网后查看", Modifier.padding(vertical = 24.dp))
        else if (current.isEmpty()) Text("暂无待办",Modifier.padding(vertical = 24.dp))
        LazyColumn(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(current.sortedBy { if (section == TodoSection.HISTORY_READONLY) "" else it.businessDate },key = { it.id }) { row ->
                val checked = row.id in selected
                Card({ if (selecting) toggle(row.id) else edit = row }, Modifier.fillMaxWidth(),
                    colors = if (selecting && checked) CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)
                        else CardDefaults.cardColors()) {
                    Row(Modifier.padding(12.dp),verticalAlignment = Alignment.CenterVertically) {
                        if (selecting) {
                            Checkbox(checked, { toggle(row.id) },
                                Modifier.semantics { contentDescription = "选择待办 ${row.title}" })
                        } else if (row.businessDate == todayDate) Checkbox(row.completed, { done ->
                            scope.launch {
                                runCatching { save(row.copy(completed = done)) }.onFailure { error = "未能更新完成状态，请重试" }
                            }
                        })
                        Column {
                            Text(row.title,style = MaterialTheme.typography.titleMedium)
                            val time = row.remindAtMs?.let { ms ->
                                com.ngyisland.mobile.shared.reminder.ReminderDisplayFormatter.formatForDeviceZone(ms,ZoneId.systemDefault().id,row.businessDate)
                            }
                            Text(listOfNotNull(row.businessDate,time,if (row.id in overdue) "已逾期" else null,
                                if (row.completed) "已完成" else null).joinToString(" · "),style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            if (!selecting && section == TodoSection.TODAY && yesterday.isNotEmpty()) {
                item { Text("昨日未完成 · 只读",style = MaterialTheme.typography.titleMedium) }
                items(yesterday) { row -> TextButton({ edit = row }) { Text(row.title) } }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
    confirm?.let { rows ->
        AlertDialog(
            onDismissRequest = { if (!deleting) confirm = null },
            title = { Text("删除选中的 ${rows.size} 条待办？") },
            text = { Text("相关提醒将取消，删除会同步到其他设备。") },
            confirmButton = {
                TextButton(enabled = !deleting, onClick = {
                    if (deleting) return@TextButton
                    deleting = true
                    scope.launch {
                        try {
                            delete(rows)
                            selecting = false
                            error = ""
                        } catch (e: Exception) {
                            error = (e as? IllegalArgumentException)?.message ?: "未能删除，请重试"
                        } finally {
                            confirm = null
                            deleting = false
                        }
                    }
                }) { Text("确认删除", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton({ confirm = null }, enabled = !deleting) { Text("取消") } },
        )
    }
    val row = edit ?: return
    if (row.businessDate < todayDate) {
        AlertDialog({ edit = null },title = { Text(row.businessDate) },text = { Text(row.title) },
            confirmButton = { TextButton({ edit = null }) { Text("关闭") } })
        return
    }
    val original = todos.any { it.id == row.id }
    val draft = rememberFormDraft("todo", row.id.takeIf { original })
    var title by draft.text("title", row.title)
    var date by draft.field("date", LocalDate.parse(row.businessDate)) { LocalDate.parse(it) }
    var remind by draft.field("remind", row.remindAtMs) { it.toLongOrNull() }
    EditForm(draft, if (original) "待办详情" else "新建待办",{ edit = null },{
        require(title.isNotBlank()) { "请填写待办" }
        save(row.copy(title = title.trim(),businessDate = date.toString(),remindAtMs = remind))
    }, if (original) suspend { save(row.copy(deleted = true)) } else null) {
        OutlinedTextField(title,{ title = it },label = { Text("待办") })
        DateButton(date,min = today) { newDate ->
            remind = remind?.let { localTime(it).plusDays(newDate.toEpochDay() - date.toEpochDay()).toInstant().toEpochMilli() }
            date = newDate
        }
        Text("提醒时间 · 本机时区")
        val at = remind?.let(::localTime)
        if (at != null && at.toLocalDate() != date) Text(at.toLocalDate().toString())
        Row {
            TimeButton(at?.toLocalTime()) { time ->
                remind = (at?.toLocalDate() ?: date).atTime(time).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }
            if (remind != null) TextButton({ remind = null }) { Text("清除提醒") }
        }
    }
}
