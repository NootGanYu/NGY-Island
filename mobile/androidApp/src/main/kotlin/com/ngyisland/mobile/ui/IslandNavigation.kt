package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.sync.SyncConflictRecord
import com.ngyisland.mobile.ui.theme.Sunny

internal enum class Creation { BILL, TODO, PROJECT, ITEM }

@Composable
internal fun IslandDock(tab: Int, select: (Int) -> Unit, create: () -> Unit) {
    Surface(color = Color.White, shadowElevation = 2.dp) {
        Row(Modifier.fillMaxWidth().navigationBarsPadding().height(68.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceEvenly) {
            for (index in 0..1) {
                val active = tab == index
                IconButton({ select(index) }, Modifier.width(64.dp).semantics { selected = active }) {
                    Icon(if (index == 0) Glyph.House else Glyph.UserRound, if (index == 0) "首页" else "我的",
                        Modifier.size(24.dp), tint = if (active) Sunny.Teal else Sunny.Soft)
                }
                if (index == 0) Surface(onClick = create, Modifier.size(50.dp),
                    shape = RoundedCornerShape(17.dp), color = Sunny.Teal, contentColor = Color.White,
                    shadowElevation = 6.dp) {
                    Box(contentAlignment = Alignment.Center) { Icon(Glyph.Plus, "快速新建", Modifier.size(27.dp)) }
                }
            }
        }
    }
}

@Composable
internal fun NavigationLine(
    label: String, icon: ImageVector, detail: String = "", color: Color = Sunny.Teal,
    fill: Color = Sunny.Mint, click: () -> Unit,
) {
    Row(Modifier.fillMaxWidth().clip(Sunny.Control).clickable(role = Role.Button, onClick = click)
        .heightIn(min = 64.dp).padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Badge(icon, color, fill)
        Column(Modifier.weight(1f)) {
            Heading(label, size = 15)
            if (detail.isNotEmpty()) Hint(detail)
        }
        Icon(Glyph.ChevronRight, null, Modifier.size(17.dp), tint = Sunny.Muted)
    }
}

@Composable
internal fun CreateSheet(hasProjects: Boolean, close: () -> Unit, pick: (Creation) -> Unit) {
    IslandSheet("快速新建", close) {
        Column {
            NavigationLine("记一笔", Glyph.Wallet, "支出或收入") { pick(Creation.BILL) }
            HorizontalDivider(color = Sunny.Line)
            NavigationLine("新建待办", Glyph.ListPlus, "设置日期与本机提醒", Sunny.Amber, Sunny.Sand) { pick(Creation.TODO) }
            HorizontalDivider(color = Sunny.Line)
            NavigationLine("新建项目", Glyph.Folder, color = Sunny.Purple, fill = Sunny.Lilac) { pick(Creation.PROJECT) }
            if (hasProjects) {
                HorizontalDivider(color = Sunny.Line)
                NavigationLine("添加事项", Glyph.ClipboardCheck, color = Sunny.Blue, fill = Sunny.Sky) { pick(Creation.ITEM) }
            }
        }
    }
}

@Composable
internal fun SyncSheet(
    status: String, pending: Int, conflicts: List<SyncConflictRecord>, close: () -> Unit, retry: () -> Unit,
    mine: () -> Unit, resolve: (String, Boolean) -> Unit,
) {
    var choice by remember { mutableStateOf<Pair<SyncConflictRecord, Boolean>?>(null) }
    IslandSheet("同步状态", close, footer = {
        Primary("立即同步", icon = Glyph.RefreshCw) { retry(); close() }
    }) {
        Column(Modifier.fillMaxWidth().background(Sunny.Field, Sunny.Control).padding(14.dp)) {
            Heading(status.ifEmpty { "正在读取同步状态" }, size = 15)
            Hint("$pending 条待上传 · 账单、待办和项目")
        }
        if (conflicts.isEmpty()) {
            Hint("当前无未解决冲突。离线可继续编辑，重连后自动上传。")
        } else {
            Heading("需要处理 ${conflicts.size} 处冲突")
            for (conflict in conflicts) {
                Column {
                    Hint("${conflict.entity} / ${conflict.field} · 版本 ${conflict.serverRevision}")
                    NavigationLine("保留本地", Glyph.House, conflict.localValue?.toString() ?: "已删除") {
                        choice = conflict to true
                    }
                    NavigationLine("采用云端", Glyph.CloudCheck, conflict.serverValue?.toString() ?: "已删除",
                        Sunny.Blue, Sunny.Sky) { choice = conflict to false }
                    HorizontalDivider(color = Sunny.Line)
                }
            }
        }
        TextButton(mine, Modifier.fillMaxWidth()) { Text("账号与提醒设置") }
    }
    choice?.let { (record, local) ->
        ConfirmSheet(if (local) "确认保留本地？" else "确认采用云端？",
            "所选版本将覆盖另一端的内容。", "确认同步", { choice = null }, danger = false) {
            choice = null
            if (conflicts.contains(record)) resolve(record.conflictId, local)
            else retry()
        }
    }
}
