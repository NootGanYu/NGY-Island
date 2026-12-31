package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.sync.SyncConflictRecord
import com.ngyisland.mobile.ui.theme.Sunny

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
    onOpenSync: () -> Unit,
    onReminders: () -> Unit,
    permissionsReady: Boolean,
    onSendTestNotification: () -> Unit,
    onOpenReminderSettings: () -> Unit,
    enabled: Boolean,
    sound: Boolean,
    vibrate: Boolean,
    onChange: (Boolean, Boolean, Boolean) -> Unit,
    onLogout: () -> Unit,
) {
    var guidance by remember { mutableStateOf(false) }
    var sent by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = Sunny.Gutter),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically) {
            Heading("我的", Modifier.weight(1f), 21)
            ActionIcon(Glyph.Bell, "待办提醒", onClick = onReminders)
        }
        Panel {
            SceneryHeaderBanner(todayDate, isActive, compact = true)
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Badge(Glyph.UserRoundCheck)
                    Column(Modifier.weight(1f)) {
                        Heading(accountEmail.orEmpty(), size = 15)
                        Hint("已登录 · 设备 ${installId.take(12)}")
                    }
                }
                HorizontalDivider(color = Sunny.Line)
                NavigationLine(
                    if (conflicts.isNotEmpty()) "需处理 ${conflicts.size} 处冲突" else syncStatusText.ifBlank { "同步状态" },
                    if (conflicts.isEmpty()) Glyph.CloudCheck else Glyph.CircleAlert,
                    "$pendingOpsCount 条待上传 · 账单、待办和项目", click = onOpenSync,
                )
                if (conflicts.isEmpty()) Primary("立即同步", icon = Glyph.RefreshCw, onClick = onRetrySync)
                else Primary("查看冲突", onClick = onOpenSync)
            }
        }
        Panel {
            Column(Modifier.padding(16.dp)) {
                Heading("本机提醒", size = 18)
                ReminderOption("开启提醒", Glyph.BellRing, enabled) { onChange(it, sound, vibrate) }
                HorizontalDivider(color = Sunny.Line)
                ReminderOption("声音", Glyph.Volume2, sound, enabled) { onChange(enabled, it, vibrate) }
                HorizontalDivider(color = Sunny.Line)
                ReminderOption("振动", Glyph.Vibrate, vibrate, enabled) { onChange(enabled, sound, it) }
                HorizontalDivider(color = Sunny.Line)
                NavigationLine("系统设置指引", if (permissionsReady) Glyph.ShieldCheck else Glyph.ShieldAlert, permissionSummary) {
                    guidance = true
                }
                Minor("发送测试通知", Modifier.fillMaxWidth(), enabled, Glyph.Send) {
                    onSendTestNotification()
                    sent = true
                }
                if (sent) Hint("请检查系统通知栏及通知权限。", Modifier.padding(top = 6.dp))
            }
        }
        Panel {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Heading("关于 ngy-island", Modifier.weight(1f), 15)
                    Hint("v$appVersionName")
                }
                Hint("提醒由本机系统发送，无需保持应用常驻。")
            }
        }
        TextButton(onLogout, Modifier.fillMaxWidth().padding(bottom = 14.dp)) {
            Icon(Glyph.LogOut, null, Modifier.size(17.dp), tint = Sunny.Red)
            Text("  安全退出", color = Sunny.Red)
        }
    }
    if (guidance) IslandSheet("系统设置指引", { guidance = false }, footer = {
        Primary("前往系统设置") { guidance = false; onOpenReminderSettings() }
    }) {
        Text(permissionSummary, color = if (permissionsReady) Sunny.Teal else Sunny.Amber)
        Text("允许应用通知，检查待办通知渠道和精确闹钟权限。返回后可发送测试通知。")
    }
}

@Composable
private fun ReminderOption(
    name: String, icon: ImageVector, value: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit,
) {
    Row(Modifier.fillMaxWidth().heightIn(min = 55.dp).toggleable(value, enabled, Role.Switch, onChange),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(20.dp), tint = if (enabled) Sunny.Teal else Sunny.Soft)
        Text(name, Modifier.weight(1f).padding(start = 12.dp), fontSize = 15.sp,
            color = if (enabled) Sunny.Ink else Sunny.Muted)
        Switch(value, null, enabled = enabled)
    }
}
