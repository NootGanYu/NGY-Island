package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

internal fun yuan(cents: Long, masked: Boolean = false): String {
    if (masked) return HomeDisplayRules.MASKED_AMOUNT
    val amount = MoneyMath.formatCents(cents).removePrefix("-")
    val integer = amount.substringBefore('.').reversed().chunked(3).joinToString(",").reversed()
    return (if (cents < 0) "−" else "") + "¥$integer." + amount.substringAfter('.')
}

@Composable
internal fun BigAmount(cents: Long, masked: Boolean, modifier: Modifier = Modifier) {
    val value = yuan(cents, masked)
    val size = when {
        value.length > 13 -> 22
        value.length > 10 -> 26
        value.length > 9 -> 29
        else -> 33
    }
    Text(buildAnnotatedString {
        if (masked) append(value)
        else {
            withStyle(SpanStyle(fontSize = (size * .67).sp)) { append(value.substringBefore('¥') + "¥ ") }
            append(value.substringAfter('¥'))
        }
    }, modifier, fontWeight = FontWeight.Bold, fontSize = size.sp, letterSpacing = (-.75).sp)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FigurePair(left: String, first: Long, right: String, second: Long, masked: Boolean = false) {
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for ((label, amount) in listOf(left to first, right to second)) {
            Text(buildAnnotatedString {
                append("$label  ")
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, fontSize = 13.sp,
                    color = if (label == "收入") Sunny.Green else Sunny.Ink)) { append(yuan(amount, masked)) }
            }, color = Sunny.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
internal fun PeriodPanel(
    month: YearMonth, today: LocalDate, annual: Boolean, available: Boolean,
    expense: Long, income: Long, note: String?, jump: (YearMonth) -> Unit, switch: () -> Unit,
) {
    val current = YearMonth.from(today)
    Panel {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 17.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically) {
                ActionIcon(Glyph.ChevronLeft, "上期") { jump(if (annual) month.minusYears(1) else month.minusMonths(1)) }
                TextButton(switch) {
                    Heading(if (annual) "${month.year} 年" else "${month.year} 年 ${month.monthValue} 月")
                    Icon(Glyph.ChevronDown, null, Modifier.padding(start = 6.dp).size(16.dp))
                }
                ActionIcon(Glyph.ChevronRight, "下期", enabled = if (annual) month.year < today.year else month < current) {
                    jump((if (annual) month.plusYears(1) else month.plusMonths(1)).coerceAtMost(current))
                }
            }
            if (available) {
                Hint(if (annual) "全年支出" else "本月支出", Modifier.align(Alignment.CenterHorizontally))
                BigAmount(expense, false, Modifier.align(Alignment.CenterHorizontally).padding(top = 4.dp, bottom = 12.dp))
                FigurePair("收入", income, "结余", income - expense)
            }
            if (note != null) Hint(note, Modifier.padding(top = 8.dp), Sunny.Amber)
        }
    }
}

@Composable
internal fun MonthCalendar(offset: Int, cells: List<LedgerCalendarDayCell>, selected: String?, pick: (String?) -> Unit) {
    Panel {
        Column(Modifier.padding(horizontal = 5.dp, vertical = 9.dp)) {
            Row(Modifier.fillMaxWidth()) {
                for (d in "一二三四五六日") Text(d.toString(), Modifier.weight(1f).padding(bottom = 6.dp),
                    color = Sunny.Muted, fontSize = 12.sp, lineHeight = 18.sp, textAlign = TextAlign.Center)
            }
            repeat((offset + cells.size + 6) / 7) { week ->
                Row(Modifier.fillMaxWidth()) {
                    repeat(7) { n ->
                        val cell = cells.getOrNull(week * 7 + n - offset)
                        if (cell == null) Spacer(Modifier.weight(1f))
                        else {
                            val active = selected == cell.date
                            val fill = when { active -> Sunny.Teal; cell.isToday -> Sunny.Mint; else -> Color.Transparent }
                            val ink = when { active -> Color.White; cell.isToday -> Sunny.Teal
                                cell.isFuture -> Sunny.Soft.copy(alpha = .6f); else -> Sunny.Ink }
                            Column(Modifier.weight(1f).clip(Sunny.Control).background(fill)
                                .clickable(!cell.isFuture, onClickLabel = cell.date) { pick(if (active) null else cell.date) }
                                .heightIn(min = 45.dp).padding(vertical = 3.dp),
                                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                Text(if (cell.isToday) "今" else cell.dayOfMonth.toString(), color = ink,
                                    fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold)
                                Text(cell.displayValue, fontSize = if (cell.displayValue.length > 6) 9.sp else 10.sp,
                                    color = when { active -> Color.White; cell.displayValue.startsWith("+") -> Sunny.Green
                                        else -> Sunny.Muted }, lineHeight = 15.sp, maxLines = 1, letterSpacing = (-.3).sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun LazyListScope.annualRows(yearRows: List<LedgerMonthAggregate>, todayDate: String, pick: (YearMonth) -> Unit) {
    val max = yearRows.maxOfOrNull { it.expenseCents }?.coerceAtLeast(1) ?: 1
    items(yearRows.filter { it.monthKey <= todayDate.take(7) }.sortedByDescending { it.month }, key = { it.monthKey }) { row ->
        Panel(Modifier.padding(bottom = 8.dp).clickable { pick(YearMonth.parse(row.monthKey)) }) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Heading("${row.month} 月", size = 15)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Meter(row.expenseCents.toFloat() / max, Modifier.fillMaxWidth())
                    FigurePair("支出", row.expenseCents, "收入", row.incomeCents)
                }
                Icon(Glyph.ChevronRight, null, Modifier.size(16.dp), tint = Sunny.Muted)
            }
        }
    }
}

internal fun categoryGlyph(name: String): ImageVector = when (name) {
    "餐饮", "美食" -> Glyph.Utensils
    "交通" -> Glyph.TrainFront
    "出行", "汽车" -> Glyph.Car
    "咖啡" -> Glyph.Coffee
    "购物" -> Glyph.ShoppingBag
    "居家", "居住", "住房" -> Glyph.House
    "娱乐" -> Glyph.Film
    "医疗" -> Glyph.HeartPulse
    "运动" -> Glyph.Dumbbell
    "学习", "教育" -> Glyph.BookOpen
    "工资" -> Glyph.BriefcaseBusiness
    "理财" -> Glyph.ChartSpline
    "兼职", "AI" -> Glyph.Laptop
    "奖金", "红包" -> Glyph.Gift
    "旅行", "旅游" -> Glyph.Plane
    "其他" -> Glyph.ReceiptText
    else -> Glyph.Tag
}

@Composable
private fun CategoryBadge(row: LedgerEntryModel) {
    val (color, fill) = when {
        row.kind == LedgerKind.INCOME -> Sunny.Green to Sunny.Leaf
        row.category in listOf("咖啡", "居住", "居家") -> Sunny.Amber to Sunny.Sand
        row.category in listOf("交通", "出行", "汽车", "旅行") -> Sunny.Blue to Sunny.Sky
        row.category in listOf("购物", "娱乐") -> Sunny.Purple to Sunny.Lilac
        row.category in listOf("餐饮", "医疗") -> Sunny.Red to Sunny.Coral
        else -> Sunny.Teal to Sunny.Mint
    }
    Badge(categoryGlyph(row.category), color, fill)
}

internal fun LazyListScope.receipts(
    rows: List<LedgerEntryModel>, today: LocalDate, zone: ZoneId, open: (LedgerEntryModel) -> Unit,
) {
    items(rows.size, key = { rows[it].id }) { index ->
        val row = rows[index]
        val income = row.kind == LedgerKind.INCOME
        val day = when (row.businessDate) {
            today.toString() -> "今天"
            today.minusDays(1).toString() -> "昨天"
            else -> row.businessDate
        }
        val time = Instant.ofEpochMilli(row.occurredAtMs).atZone(zone).toLocalTime().toString().take(5)
        val last = index == rows.lastIndex
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = if (last) 22.dp else 0.dp,
            bottomEnd = if (last) 22.dp else 0.dp)).background(Color.White).clickable { open(row) }
            .padding(horizontal = 15.dp)) {
            if (index > 0) HorizontalDivider(color = Sunny.Line)
            Row(Modifier.heightIn(min = 68.dp).padding(vertical = 9.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                CategoryBadge(row)
                Column(Modifier.weight(1f)) {
                    Text(row.note.ifBlank { row.category }, fontSize = 14.sp, maxLines = 1,
                        overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.SemiBold)
                    Hint("${row.category} · $day $time", lines = 2)
                }
                Text((if (income) "+" else "−") + yuan(row.amountCents), fontWeight = FontWeight.Bold,
                    fontSize = if (row.amountCents >= 100_000_000) 13.sp else 15.sp,
                    color = if (income) Sunny.Green else Sunny.Ink)
            }
        }
    }
}
