package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.shared.db.LocalSnoozeEntity
import com.ngyisland.mobile.shared.db.ReminderPlanEntity
import com.ngyisland.mobile.shared.reminder.NotificationActionResult
import com.ngyisland.mobile.shared.reminder.ReminderDisplayFormatter
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.ZoneId
import kotlinx.coroutines.launch

internal fun dueReminders(
    plans: List<ReminderPlanEntity>, snoozes: List<LocalSnoozeEntity>,
): List<ReminderPlanEntity> {
    // Snoozing leaves the original notification version intact.
    val paused = snoozes.filter { it.active }.map { it.todoId to it.parentReminderVersion }.toSet()
    return plans.filter { !it.deleted && !it.completed && it.lastFiredVersion == it.reminderVersion &&
        (it.todoId to it.reminderVersion) !in paused }.sortedByDescending { it.lastFiredAtMs }
}

@Composable
internal fun ReminderGroup(
    app: NgyIslandApp, key: String, ids: List<String>, due: List<ReminderPlanEntity>, dismiss: () -> Unit,
    inspect: (String) -> Unit, all: () -> Unit, settings: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var handled by remember(ids) { mutableStateOf(emptySet<String>()) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    val rows = due.filter { (ids.isEmpty() || it.todoId in ids) && it.todoId !in handled }
    fun apply(row: ReminderPlanEntity, complete: Boolean) {
        if (busy) return
        busy = true
        scope.launch {
            runCatching {
                check(app.account.matches(key))
                if (complete) app.account.complete(row.todoId, row.reminderVersion)
                else check(app.reminderEngine.snoozeFromNotification(key, row.todoId, row.reminderVersion, true) ==
                    NotificationActionResult.APPLIED)
            }.onSuccess {
                handled = handled + row.todoId
                notice = if (complete) "已完成待办" else "本机将在 10 分钟后再次提醒"
            }.onFailure { notice = "操作未完成，请打开待办核对" }
            busy = false
        }
    }
    IslandSheet("待办提醒", dismiss, busy, footer = {
        Primary("查看全部待办", enabled = !busy, onClick = all)
    }) {
        if (notice.isNotEmpty()) Hint(notice)
        if (rows.isEmpty()) EmptyState("没有到期提醒", Glyph.AlarmClock)
        for (row in rows) {
            Column(Modifier.fillMaxWidth().background(Sunny.Field, Sunny.Control).padding(12.dp)) {
                Row(Modifier.fillMaxWidth().clickable(!busy) { inspect(row.todoId) }.heightIn(min = 42.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Heading(row.title.ifBlank { "待办详情待同步" }, Modifier.weight(1f), 15)
                    Icon(Glyph.ChevronRight, null, Modifier.size(16.dp))
                }
                val clock = row.remindAtMs?.let {
                    ReminderDisplayFormatter.formatForDeviceZone(it, ZoneId.systemDefault().id, row.businessDate)
                }.orEmpty()
                Hint("${row.businessDate}  $clock")
                Row(Modifier.padding(top = 9.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Minor("稍后 10 分钟", Modifier.weight(1.2f), !busy) { apply(row, false) }
                    Primary("完成", Modifier.weight(1f), !busy) { apply(row, true) }
                }
            }
        }
        TextButton(settings, Modifier.fillMaxWidth(), enabled = !busy) { Text("本机提醒设置") }
    }
}
