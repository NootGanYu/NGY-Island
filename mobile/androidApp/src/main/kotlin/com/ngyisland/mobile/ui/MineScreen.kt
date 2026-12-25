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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.sync.SyncConflictRecord

/**
 * Ticket 23: 我的与同步详情
 * - 账号邮箱仅在「我的」页展示（首页不显示昵称/头像/邮箱）
 * - 查看同步状态、待上传队列计数、冲突列表并可逐条解决或重试
 * - 提供提醒权限诊断、发送测试通知、版本与实例标识入口
 */
@Composable
fun MineAccountScreen(
    todayDate: String,
    isActive: Boolean,
    accountEmail: String?,
    installId: String,
    syncStatusText: String,
    pendingOpsCount: Int,
    conflicts: List<SyncConflictRecord>,
    permissionSummary: String,
    appVersionName: String,
    onRetrySync: () -> Unit,
    onResolveConflict: (conflictId: String, keepLocal: Boolean) -> Unit,
    onSendTestNotification: () -> Unit,
    onOpenReminderSettings: () -> Unit,
    enabled: Boolean,
    sound: Boolean,
    vibrate: Boolean,
    onChange: (Boolean, Boolean, Boolean) -> Unit,
    onLogout: () -> Unit,
) {
    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SceneryHeaderBanner(todayDate = todayDate, isActive = isActive)

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("账号与同步", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(accountEmail.orEmpty())
                Text("已登录 · 账单、待办和项目")
                Text("实例 ID：${installId.take(12)}")
                Text("同步状态：$syncStatusText · 待上传 $pendingOpsCount 条")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = onRetrySync, modifier = Modifier.weight(1f)) { Text("立即同步/重试") }
                    if (accountEmail != null) {
                        OutlinedButton(onClick = onLogout, modifier = Modifier.weight(1f)) { Text("安全退出") }
                    }
                }
            }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("并发冲突（${conflicts.size}）", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                if (conflicts.isEmpty()) {
                    Text("当前无未解决冲突", style = MaterialTheme.typography.bodyMedium)
                } else {
                    conflicts.forEach { conflict ->
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${conflict.entity} / ${conflict.field}（版本 ${conflict.serverRevision}）", fontWeight = FontWeight.Medium)
                            Text("本地：${conflict.localValue} · 云端：${conflict.serverValue}", style = MaterialTheme.typography.bodySmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { onResolveConflict(conflict.conflictId, true) }) { Text("保留本地") }
                                OutlinedButton(onClick = { onResolveConflict(conflict.conflictId, false) }) { Text("采用云端") }
                            }
                        }
                    }
                }
            }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("本机提醒", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                ReminderOption("开启提醒", enabled) { onChange(it, sound, vibrate) }
                ReminderOption("声音", sound) { onChange(enabled, it, vibrate) }
                ReminderOption("振动", vibrate) { onChange(enabled, sound, it) }
                Text(permissionSummary, style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = onSendTestNotification, modifier = Modifier.weight(1f)) { Text("发送测试通知") }
                    OutlinedButton(onClick = onOpenReminderSettings, modifier = Modifier.weight(1f)) { Text("系统设置指引") }
                }
            }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("关于 ngy-island", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("版本：$appVersionName", style = MaterialTheme.typography.bodySmall)
                Text("本机登记后由系统通知，无需保持应用常驻。", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun ReminderOption(name: String, value: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        Text(name)
        androidx.compose.material3.Switch(value, onChange)
    }
}
