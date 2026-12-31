package com.ngyisland.mobile.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.shared.reminder.ReminderDisplayFormatter
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.*
import java.util.UUID
import kotlinx.coroutines.launch

internal fun TodoRecordModel.reminderText() = remindAtMs?.let {
    ReminderDisplayFormatter.formatForDeviceZone(it, ZoneId.systemDefault().id, businessDate)
}

private fun localTime(ms: Long) = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault())

@Composable
fun TodoViewsScreen(
    todayDate: String, yesterdayDate: String, todos: List<TodoRecordModel>, overdue: Set<String>,
    historyCached: Boolean, inspect: String?, consumed: () -> Unit, history: () -> Unit,
    save: suspend (TodoRecordModel) -> Unit, delete: suspend (List<TodoRecordModel>) -> Unit, back: () -> Unit,
    quickAdd: Boolean = false, onCreated: () -> Unit = {}, remindersReady: Boolean = true,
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
    fun newTask() {
        val date = if (section == TodoSection.SCHEDULED) today.plusDays(1).toString() else todayDate
        edit = TodoRecordModel(UUID.randomUUID().toString(), date, "")
    }
    LaunchedEffect(quickAdd) { if (quickAdd) { newTask(); onCreated() } }
    val listState = rememberLazyListState()
    LaunchedEffect(section, selecting) { listState.scrollToItem(0) }
    val isToday = section == TodoSection.TODAY
    val past = section == TodoSection.HISTORY_READONLY
    val done = current.count { it.completed }
    Column(Modifier.fillMaxSize()) {
        if (selecting) {
            Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                TextButton({ selecting = false }, enabled = !deleting) { Text("取消") }
                Heading("已选 ${chosen.size} 项")
                TextButton({ confirm = chosen }, enabled = chosen.isNotEmpty() && !deleting,
                    shape = Sunny.Control, colors = ButtonDefaults.textButtonColors(
                        contentColor = Sunny.Red, containerColor = Sunny.Coral)) { Text("删除") }
            }
        } else SectionTitle("待办", back, ::newTask)
        Row(Modifier.fillMaxWidth().padding(horizontal = Sunny.Gutter), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween) {
            if (selecting) {
                val all = chosen.size == current.size && current.isNotEmpty()
                Minor(if (all) "取消全选" else "全选", enabled = current.isNotEmpty()) {
                    selected = if (all) emptySet() else current.map { it.id }.toSet()
                }
                if (done > 0) Minor("选择已完成") {
                    selected = current.filter { it.completed }.map { it.id }.toSet()
                }
            } else {
                Choices(listOf(TodoSection.TODAY, TodoSection.SCHEDULED, TodoSection.HISTORY_READONLY), section, {
                    when (it) {
                        TodoSection.TODAY -> "今日"
                        TodoSection.SCHEDULED -> "已安排"
                        else -> "历史"
                    }
                }, Modifier.weight(1f).widthIn(max = 224.dp)) {
                    section = it
                    error = ""
                    if (it == TodoSection.HISTORY_READONLY) history()
                }
                if (!past && current.isNotEmpty()) {
                    TextButton({ error = ""; selecting = true }) { Text("批量删除") }
                }
            }
        }
        if (error.isNotEmpty()) Hint(error, Modifier.padding(16.dp), Sunny.Red)
        LazyColumn(Modifier.weight(1f).padding(horizontal = Sunny.Gutter), state = listState,
            contentPadding = PaddingValues(bottom = 24.dp)) {
            if (isToday && !selecting) item {
                Row(Modifier.fillMaxWidth().padding(top = 14.dp).background(Sunny.Mint, Sunny.Card)
                    .padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Hint("今日进度")
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("$done / ${current.size}", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Sunny.Teal)
                            Hint("  已完成")
                        }
                    }
                    Meter(done.toFloat() / current.size.coerceAtLeast(1), Modifier.fillMaxWidth(.42f), Color.White)
                }
            }
            if (past) item {
                Hint(if (historyCached) "历史记录只读" else "历史尚未完整缓存，请联网后查看",
                    Modifier.padding(top = 14.dp))
            }
            if (current.isEmpty() && (!past || historyCached)) item {
                EmptyState(if (past) "暂无历史记录" else "暂无待办", Glyph.CalendarDays,
                    if (past) null else "添加待办", ::newTask)
            }
            val groups = if (isToday && !selecting) {
                listOf("待完成" to current.filterNot { it.completed }, "已完成" to current.filter { it.completed },
                    "昨日未完成 · 只读" to yesterday)
            } else {
                current.groupBy { it.businessDate }.toList().sortedBy { it.first }.let { if (past) it.reversed() else it }
            }
            for ((name, tasks) in groups) {
                if (tasks.isEmpty()) continue
                taskSection(name, tasks.sortedBy { it.remindAtMs ?: Long.MAX_VALUE }, todayDate,
                    overdue, if (selecting) selected else null, ::toggle, { edit = it }) { task ->
                    scope.launch {
                        runCatching { save(task.copy(completed = !task.completed)) }
                            .onSuccess { error = "" }.onFailure { error = "未能更新完成状态，请重试" }
                    }
                }
            }
        }
    }
    confirm?.let { rows ->
        ConfirmSheet("删除选中的 ${rows.size} 条待办？", "相关提醒将取消，删除会同步到其他设备。",
            "确认删除", { confirm = null }, deleting) {
            if (!deleting) {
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
            }
        }
    }
    val row = edit ?: return
    if (row.businessDate < todayDate) {
        IslandSheet("历史待办", { edit = null }) {
            Hint("${row.businessDate} · 只读 · " + if (row.completed) "已完成" else "未完成")
            Text(row.title)
        }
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
        section = if (date.toString() == todayDate) TodoSection.TODAY else TodoSection.SCHEDULED
    }, if (original) suspend { save(row.copy(deleted = true)) } else null) {
        IslandField("待办", title, { title = it })
        val at = remind?.let(::localTime)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1.35f)) {
                DateButton(date, min = today) { newDate ->
                    remind = remind?.let { localTime(it).plusDays(newDate.toEpochDay() - date.toEpochDay()).toInstant().toEpochMilli() }
                    date = newDate
                }
            }
            Box(Modifier.weight(1f)) {
                TimeButton(at?.toLocalTime(), "提醒时间") { time ->
                    remind = (at?.toLocalDate() ?: date).atTime(time).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hint(if (at != null && at.toLocalDate() != date) "本机日期 · ${at.toLocalDate()}" else "按本机时区提醒",
                Modifier.weight(1f))
            TextButton({ remind = null }, enabled = remind != null) { Text("清除提醒") }
        }
        if (!remindersReady) Hint("本机提醒受限，保存后可在「我的」检查。", color = Sunny.Amber)
    }
}

private fun LazyListScope.taskSection(
    title: String, tasks: List<TodoRecordModel>, today: String, overdue: Set<String>, selection: Set<String>?,
    toggle: (String) -> Unit, inspect: (TodoRecordModel) -> Unit, complete: (TodoRecordModel) -> Unit,
) {
    item {
        Row(Modifier.fillMaxWidth().padding(top = 14.dp)
            .background(Color.White, RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
            .padding(start = 16.dp, end = 16.dp, top = 15.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Heading(title, Modifier.weight(1f))
            Hint("${tasks.size} 项")
        }
    }
    itemsIndexed(tasks, key = { _, t -> t.id }) { index, task ->
        val checked = selection?.contains(task.id) == true
        val radius = if (index == tasks.lastIndex) 22.dp else 0.dp
        val touch = if (selection != null) Modifier.toggleable(checked, role = Role.Checkbox) { toggle(task.id) }
            else Modifier.clickable { inspect(task) }
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = radius, bottomEnd = radius))
            .background(if (checked) Sunny.Mint else Color.White).then(touch)) {
            if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = Sunny.Line)
            Row(Modifier.fillMaxWidth().heightIn(min = 70.dp).padding(start = 2.dp, end = 14.dp, top = 7.dp, bottom = 7.dp),
                verticalAlignment = Alignment.CenterVertically) {
                when {
                    selection != null -> TaskMark(checked, task.title)
                    task.businessDate == today -> TaskMark(task.completed,
                        if (task.completed) "撤销完成" else "标记完成") { complete(task) }
                    else -> Icon(Glyph.CalendarDays, null, Modifier.size(48.dp).padding(14.dp), tint = Sunny.Soft)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    val strike = task.completed && selection == null
                    Text(task.title, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 2,
                        overflow = TextOverflow.Ellipsis, color = if (strike) Sunny.Soft else Sunny.Ink,
                        textDecoration = if (strike) TextDecoration.LineThrough else null)
                    val time = task.reminderText()
                    val late = !task.completed && task.id in overdue
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        if (time != null) Icon(Glyph.Bell, null, Modifier.size(13.dp), tint = Sunny.Muted)
                        Hint(listOfNotNull(time, when {
                            task.completed -> "已完成"
                            late -> "已逾期"
                            task.businessDate < today -> "未完成"
                            time == null -> "无提醒"
                            else -> "提醒"
                        }).joinToString("  "), color = if (late) Sunny.Red else Sunny.Muted)
                    }
                }
                if (selection == null) Icon(Glyph.ChevronRight, null, Modifier.size(16.dp), tint = Sunny.Soft)
            }
        }
    }
}
