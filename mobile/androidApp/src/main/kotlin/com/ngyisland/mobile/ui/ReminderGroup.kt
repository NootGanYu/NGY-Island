package com.ngyisland.mobile.ui

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.launch

@Composable
internal fun ReminderGroup(
    app: com.ngyisland.mobile.NgyIslandApp,
    key: String,
    ids: List<String>,
    dismiss: () -> Unit,
    inspect: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var pending by remember(ids) { mutableStateOf(ids.toSet()) }
    var notice by remember { mutableStateOf("") }
    var rows by remember(ids) { mutableStateOf(emptyList<com.ngyisland.mobile.shared.db.ReminderPlanEntity>()) }
    LaunchedEffect(key,pending) {
        rows = app.database.reminderPlanDao().listAllForAccount(key).filter {
            it.todoId in pending && it.lastFiredVersion == it.reminderVersion && !it.deleted && !it.completed
        }
    }
    AlertDialog(dismiss, title = { Text("待办提醒 · ${rows.size}") }, text = {
        LazyColumn {
            items(rows, key = { it.todoId }) { row ->
                TextButton({ inspect(row.todoId) }) { Text(row.title.ifBlank { "待办详情待同步" }) }
                Row {
                    for (complete in listOf(true,false)) {
                        TextButton({
                            scope.launch {
                                runCatching {
                                    check(app.account.matches(key))
                                    if (complete) app.account.complete(row.todoId,row.reminderVersion)
                                    else check(app.reminderEngine.snoozeFromNotification(key,row.todoId,row.reminderVersion,true) ==
                                        com.ngyisland.mobile.shared.reminder.NotificationActionResult.APPLIED)
                                }.onSuccess { pending = pending - row.todoId }
                                    .onFailure { notice = "操作未完成，请打开待办核对" }
                            }
                        }) { Text(if (complete) "完成" else "稍后 10 分钟") }
                    }
                }
                HorizontalDivider()
            }
            if (notice.isNotEmpty()) item { Text(notice) }
        }
    }, confirmButton = { TextButton(dismiss) { Text("返回") } })
}
