package com.ngyisland.mobile.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.HomeDisplayRules
import com.ngyisland.mobile.shared.domain.LedgerPeriodSummary
import com.ngyisland.mobile.shared.domain.ProjectProgressSummary
import com.ngyisland.mobile.shared.domain.TodoRecordModel

/**
 * Ticket 22: 原生首页（与小程序顺序严格对齐）
 * 1. 分时风景顶栏 + 问候与日期（无昵称/头像）
 * 2. 快捷入口：账单 / 待办 / 项目
 * 3. 本月支出（账单摘要在前；隐藏金额同步遮罩金额与七日柱图，不触发写入）
 * 4. 今日待办（点击进入待办页，不在首页直接改任务）
 * 5. 项目推进
 */
@Composable
fun HomeDashboardScreen(
    todayDate: String,
    isActive: Boolean,
    hideAmounts: Boolean,
    onToggleHideAmounts: () -> Unit,
    monthSummary: LedgerPeriodSummary,
    monthCached: Boolean,
    haveDashboard: Boolean,
    sevenDayExpenseCents: List<Long>,
    todayTodos: List<TodoRecordModel>,
    activeProjectCount: Int,
    projectProgress: ProjectProgressSummary,
    syncBadgeText: String,
    onOpenLedger: () -> Unit,
    onOpenTodos: () -> Unit,
    onOpenProjects: () -> Unit,
    onOpenReminders: () -> Unit,
) {
    val ledgerDisplay = HomeDisplayRules.formatHomeLedger(monthSummary, hideAmounts)

    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SceneryHeaderBanner(todayDate = todayDate, isActive = isActive)

        // 快捷入口
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Button(onClick = onOpenLedger, modifier = Modifier.weight(1f)) { Text("账单") }
            Button(onClick = onOpenTodos, modifier = Modifier.weight(1f)) { Text("待办") }
            Button(onClick = onOpenProjects, modifier = Modifier.weight(1f)) { Text("项目") }
        }

        // 本月支出（账单摘要在前）
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpenLedger),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("本月支出", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    TextButton(onClick = onToggleHideAmounts) {
                        Text(if (hideAmounts) "显示金额" else "隐藏金额")
                    }
                }
                Text(
                    text = if (monthCached) ledgerDisplay.monthlyExpenseText else "本月账单待联网同步",
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
                if (monthCached) Text(
                    text = "本月收入 ${ledgerDisplay.monthlyIncomeText}",
                    style = MaterialTheme.typography.bodySmall,
                )
                if (monthCached && ledgerDisplay.showSevenDayChart) {
                    val today = sevenDayExpenseCents.lastOrNull() ?: 0L
                    Text("今日支出 ¥" + com.ngyisland.mobile.shared.domain.MoneyMath.formatCents(today),
                        style = MaterialTheme.typography.bodySmall)
                    val maxCents = (sevenDayExpenseCents.maxOrNull() ?: 1L).coerceAtLeast(1L)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        sevenDayExpenseCents.forEach { cents ->
                            val ratio = (cents.toFloat() / maxCents.toFloat()).coerceIn(0.08f, 1f)
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height((38 * ratio).dp)
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.75f), RoundedCornerShape(4.dp))
                            )
                        }
                    }
                } else if (monthCached) {
                    Text(
                        text = "七日趋势已隐藏",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.Gray,
                    )
                }
            }
        }

        // 今日待办（点击进入待办页，不在首页改任务）
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpenTodos),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("今日待办", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Text("${todayTodos.count { it.completed }}/${todayTodos.size}", style = MaterialTheme.typography.labelLarge)
                }
                if (todayTodos.isEmpty()) {
                    Text(if (haveDashboard) "今日暂无待办，点此进入待办页新增" else "待办待联网同步", style = MaterialTheme.typography.bodyMedium)
                } else {
                    todayTodos.take(4).forEach { item ->
                        Text(
                            text = "${if (item.completed) "✓" else "○"} ${item.title}",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
        }

        // 项目推进
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpenProjects),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("项目推进", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text(
                    text = if (!haveDashboard && activeProjectCount == 0) "项目待联网同步" else "活跃项目 $activeProjectCount 个 · 完成率 ${projectProgress.completionPercent}%（${projectProgress.doneItems}/${projectProgress.totalValidItems}）",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }

        OutlinedButton(onClick = onOpenReminders, modifier = Modifier.fillMaxWidth()) {
            Text("提醒与同步状态 · $syncBadgeText")
        }
    }
}
