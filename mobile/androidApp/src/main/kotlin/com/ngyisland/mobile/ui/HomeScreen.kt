package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.ui.theme.Sunny
import kotlinx.coroutines.launch

internal fun dashboardTasks(todos: List<TodoRecordModel>) = todos.asSequence()
    .filterNot { it.deleted }
    .sortedWith(compareBy<TodoRecordModel> { it.completed }.thenBy { it.remindAtMs ?: Long.MAX_VALUE })
    .take(4).toList()

@Composable
internal fun HomeDashboardScreen(
    todayDate: String, isActive: Boolean, hideAmounts: Boolean, onToggleHideAmounts: () -> Unit,
    monthSummary: LedgerPeriodSummary, monthCached: Boolean, haveDashboard: Boolean,
    sevenDayExpenseCents: List<Long>, todayTodos: List<TodoRecordModel>,
    activeProjectCount: Int, projectProgress: ProjectProgressSummary,
    needsSync: Boolean, hasAlerts: Boolean, onSync: () -> Unit, onOpenReminders: () -> Unit,
    onOpenLedger: () -> Unit, onOpenTodos: () -> Unit, onOpenProjects: () -> Unit,
    inspect: (String) -> Unit, complete: suspend (TodoRecordModel) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf(false) }
    val shown = remember(todayTodos) { dashboardTasks(todayTodos) }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // Make room for the third card on phones with a three-button navigation bar.
        val taskRowsHeight = 48.dp * shown.size.coerceAtLeast(1)
        val compact = maxHeight - taskRowsHeight < 532.dp
        val banner = if (compact) (maxHeight - taskRowsHeight - 286.dp).coerceIn(180.dp, 216.dp) else 216.dp
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy((-42).dp)) {
            SceneryHeaderBanner(todayDate, isActive, bannerHeight = banner) {
                ActionIcon(if (needsSync) Glyph.CircleAlert else Glyph.CloudCheck, "同步状态", LocalContentColor.current, onClick = onSync)
                ActionIcon(if (hasAlerts) Glyph.BellRing else Glyph.Bell, "待办提醒", LocalContentColor.current, onClick = onOpenReminders)
            }
            Column(Modifier.padding(horizontal = Sunny.Gutter),
                verticalArrangement = Arrangement.spacedBy(if (compact) 10.dp else 13.dp)) {
                Panel(Modifier.clickable(onClickLabel = "账单", onClick = onOpenLedger)) {
                    Column(Modifier.padding(horizontal = 17.dp).padding(top = if (compact) 0.dp else 4.dp, bottom = if (compact) 12.dp else 16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Heading("本月支出", size = 15)
                            ActionIcon(if (hideAmounts) Glyph.EyeOff else Glyph.Eye,
                                if (hideAmounts) "显示金额" else "隐藏金额", Sunny.Muted, size = 16.dp, onClick = onToggleHideAmounts)
                            Spacer(Modifier.weight(1f))
                            Hint("账单", color = Sunny.Teal)
                            Icon(Glyph.ChevronRight, null, Modifier.size(15.dp), tint = Sunny.Teal)
                        }
                        val display = HomeDisplayRules.formatHomeLedger(monthSummary, hideAmounts)
                        if (!monthCached) {
                            Hint("本月待联网同步，点此查看本机记录")
                        } else {
                            Row(Modifier.fillMaxWidth().heightIn(min = if (compact) 48.dp else 53.dp), verticalAlignment = Alignment.CenterVertically) {
                                BigAmount(monthSummary.expenseCents, display.masked, Modifier.weight(1f))
                                if (display.showSevenDayChart && monthSummary.expenseCents < 100_000_000) {
                                    WeekCurve(sevenDayExpenseCents, Modifier.fillMaxWidth(.29f))
                                }
                            }
                            HorizontalDivider(Modifier.padding(vertical = if (compact) 8.dp else 11.dp), color = Sunny.Line)
                            val today = sevenDayExpenseCents.lastOrNull() ?: 0
                            FigurePair("今日支出", today, "本月收入", monthSummary.incomeCents, display.masked)
                        }
                    }
                }
                Panel {
                    Row(Modifier.fillMaxWidth().clickable(onClick = onOpenTodos).padding(horizontal = 17.dp).heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Heading("今日待办", Modifier.weight(1f))
                        Hint("${todayTodos.count { it.completed }}/${todayTodos.size}",
                            Modifier.background(Sunny.Mint, CircleShape).padding(horizontal = 9.dp, vertical = 3.dp), Sunny.Teal)
                        Icon(Glyph.ChevronRight, null, Modifier.padding(start = 6.dp).size(16.dp), tint = Sunny.Muted)
                    }
                    if (shown.isEmpty()) {
                        Hint(if (haveDashboard) "今天还没有安排，去添加" else "待办待联网同步",
                            Modifier.fillMaxWidth().clickable(onClick = onOpenTodos).padding(horizontal = 17.dp, vertical = 12.dp))
                    }
                    for (task in shown) key(task.id) {
                        var saving by remember { mutableStateOf(false) }
                        Row(Modifier.fillMaxWidth().clickable { inspect(task.id) }.padding(start = 3.dp, end = 17.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            TaskMark(task.completed, if (task.completed) "撤销完成" else "标记完成") {
                                if (!saving) {
                                    saving = true
                                    scope.launch {
                                        error = runCatching { complete(task.copy(completed = !task.completed)) }.isFailure
                                        saving = false
                                    }
                                }
                            }
                            Text(task.title, Modifier.weight(1f).padding(end = 8.dp), fontSize = 14.sp,
                                color = if (task.completed) Sunny.Soft else Sunny.Ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                textDecoration = if (task.completed) TextDecoration.LineThrough else null)
                            Hint(task.reminderText() ?: "全天")
                        }
                    }
                    if (error) Hint("未能更新完成状态，请重试", Modifier.padding(horizontal = 17.dp), Sunny.Red)
                    Spacer(Modifier.height(if (compact) 4.dp else 8.dp))
                }
                Panel(Modifier.clickable(onClick = onOpenProjects)) {
                    Row(Modifier.padding(horizontal = 16.dp, vertical = if (compact) 12.dp else 16.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Badge(Glyph.FolderKanban, Sunny.Purple, Sunny.Lilac)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Heading("项目进度", size = 15)
                            Hint(if (!haveDashboard && activeProjectCount == 0) "项目待联网同步"
                                else "$activeProjectCount 个活跃项目 · ${projectProgress.doneItems}/${projectProgress.totalValidItems} 项已完成")
                        }
                        ProgressRing(projectProgress.completionPercent, 44.dp)
                        Icon(Glyph.ChevronRight, null, Modifier.size(15.dp), tint = Sunny.Muted)
                    }
                }
            }
        }
    }
}

@Composable
private fun WeekCurve(values: List<Long>, modifier: Modifier) {
    if (values.size != 7) return
    Column(modifier, horizontalAlignment = Alignment.End) {
        Canvas(Modifier.fillMaxWidth().height(36.dp).semantics { contentDescription = "近七日支出趋势" }) {
            val max = values.max().coerceAtLeast(1)
            val dx = (size.width - 6.dp.toPx()) / 6
            fun y(i: Int) = size.height * (.88f - .76f * values[i] / max)
            val start = 3.dp.toPx()
            val curve = Path().apply {
                moveTo(start, y(0))
                for (i in 1..6) {
                    val x = start + i * dx
                    cubicTo(x - dx / 2, y(i-1), x - dx / 2, y(i), x, y(i))
                }
            }
            drawPath(curve, Sunny.Teal, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round))
            drawCircle(Sunny.Teal, 2.5.dp.toPx(), androidx.compose.ui.geometry.Offset(start + dx * 6, y(6)))
            curve.lineTo(start + 6 * dx, size.height)
            curve.lineTo(start, size.height)
            curve.close()
            drawPath(curve, Sunny.Teal.copy(alpha = .09f))
        }
        Text("近 7 日支出", color = Sunny.Muted, fontSize = 11.sp, lineHeight = 16.sp)
    }
}
