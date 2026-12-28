package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.*
import kotlinx.coroutines.launch
import java.time.*
import java.util.UUID

@Composable
fun LedgerScreen(
    todayDate: String, timezone: String, entries: List<LedgerEntryModel>, categories: Map<String,List<String>>,
    cachedMonths: Set<String>, openMonth: (String) -> Unit, loadYear: suspend (Int) -> List<LedgerMonthAggregate>,
    save: suspend (LedgerEntryModel) -> Unit, back: () -> Unit,
) {
    val today = LocalDate.parse(todayDate)
    val zone = runCatching { ZoneId.of(timezone) }.getOrDefault(ZoneId.of("Asia/Shanghai"))
    var month by remember { mutableStateOf(YearMonth.from(today)) }
    var annual by remember { mutableStateOf(false) }
    var selected by remember(month) { mutableStateOf<String?>(null) }
    var filter by remember { mutableStateOf(LedgerFilter.ALL) }
    var category by remember(month,filter) { mutableStateOf<String?>(null) }
    var edit by remember { mutableStateOf<LedgerEntryModel?>(null) }
    var yearSummary by remember(month.year) { mutableStateOf<List<LedgerMonthAggregate>?>(null) }
    val period = entries.filter { it.businessDate.startsWith(month.toString()) }
    val kinds = listOf(LedgerFilter.ALL,LedgerFilter.EXPENSE,LedgerFilter.INCOME)
    val totals = LedgerDomainRules.summarizeEntries(period)
    val filtered = LedgerDomainRules.filterEntries(period,filter,category,selected)
    val cells = LedgerDomainRules.buildMonthCalendar(month.year,month.monthValue,todayDate,period,filter,category)
    val offset = month.atDay(1).dayOfWeek.value - 1
    val yearRows = yearSummary ?: LedgerDomainRules.buildAnnualGrid(month.year,entries).filter {
        it.monthKey in cachedMonths || entries.any { row -> row.businessDate.startsWith(it.monthKey) }
    }
    val hasRecords = if (annual) yearRows.isNotEmpty() else month.toString() in cachedMonths || period.isNotEmpty()
    LaunchedEffect(month,annual,entries) {
        if (annual) yearSummary = runCatching { loadYear(month.year) }.getOrNull()
        else openMonth(month.toString())
    }
    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 16.dp),verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            SectionTitle("账单",back) {
                val day = selected ?: if (month == YearMonth.from(today)) todayDate else month.atDay(1).toString()
                val at = LocalDate.parse(day).atTime(LocalTime.now(zone).withNano(0)).atZone(zone).toInstant().toEpochMilli()
                edit = LedgerEntryModel(UUID.randomUUID().toString(),LedgerKind.EXPENSE,"",0L,"",day,at)
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement = Arrangement.SpaceBetween,verticalAlignment = Alignment.CenterVertically) {
                TextButton({ month = if (annual) month.minusYears(1) else month.minusMonths(1) }) { Text("‹ 上期") }
                TextButton({ annual = !annual }) { Text(if (annual) "${month.year} 年 ▾" else "$month ▾") }
                TextButton({
                    month = (if (annual) month.plusYears(1) else month.plusMonths(1)).coerceAtMost(YearMonth.from(today))
                }, enabled = if (annual) month.year < today.year else month < YearMonth.from(today)) { Text("下期 ›") }
            }
            val expense = if (annual) yearRows.sumOf { it.expenseCents } else totals.expenseCents
            val income = if (annual) yearRows.sumOf { it.incomeCents } else totals.incomeCents
            if (!hasRecords) Text("此期间尚未缓存，请联网后查看")
            else Text("支出  ¥${MoneyMath.formatCents(expense)}",style = MaterialTheme.typography.titleLarge)
            if (hasRecords) Text("收入  ${MoneyMath.formatCents(income)}    结余  ${MoneyMath.formatCents(income - expense)}")
            if (hasRecords && annual && yearSummary == null) Text("仅显示已缓存的月份")
            if (hasRecords && !annual && month.toString() !in cachedMonths) Text("仅显示本机记录，联网后核对整月账单")
        }
        if (annual) {
            items(yearRows) { row ->
                OutlinedButton({
                    month = YearMonth.parse(row.monthKey)
                    annual = false
                },Modifier.fillMaxWidth(),enabled = row.monthKey <= todayDate.take(7)) {
                    Text("${row.month} 月    支出 ${MoneyMath.formatCents(row.expenseCents)}    收入 ${MoneyMath.formatCents(row.incomeCents)}")
                }
            }
        } else if (hasRecords) {
            item {
                Choices(kinds,filter,{ listOf("全部","支出","收入")[it.ordinal] }) { filter = it }
                val options = LedgerDomainRules.availableCategories(period,filter)
                Choices(listOf(null) + options,category,{ it ?: "全部分类" }) { category = it }
                Row(Modifier.fillMaxWidth()) {
                    for (d in "一二三四五六日") Box(Modifier.weight(1f),contentAlignment = Alignment.Center) { Text(d.toString()) }
                }
                repeat((offset + cells.size + 6) / 7) { week ->
                    Row(Modifier.fillMaxWidth()) {
                        repeat(7) { n ->
                            val cell = cells.getOrNull(week*7 + n - offset)
                            if (cell == null) Spacer(Modifier.weight(1f))
                            else Column(Modifier.weight(1f).background(if (selected == cell.date)
                                MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface)
                                .clickable(!cell.isFuture) { selected = if (selected == cell.date) null else cell.date }
                                .padding(vertical = 6.dp),horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(if (cell.isToday) "今" else cell.dayOfMonth.toString())
                                Text(cell.displayValue, style = MaterialTheme.typography.labelSmall, maxLines = 1)
                            }
                        }
                    }
                }
                Text("${selected ?: "整月"} · ${filtered.size} 笔")
            }
            items(filtered,key = { it.id }) { row ->
                Card({ edit = row },Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        val sign = if (row.kind == LedgerKind.EXPENSE) "−" else "+"
                        Text("${row.category}    $sign¥${MoneyMath.formatCents(row.amountCents)}")
                        Text("${row.businessDate}  ${row.note}",style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
    val row = edit ?: return
    val original = row.amountCents > 0
    val draft = rememberFormDraft("ledger", row.id.takeIf { original })
    var kind by draft.field("kind",row.kind) { LedgerKind.valueOf(it) }
    var picked by draft.text("category",row.category)
    var amount by draft.text("amount",if (original) MoneyMath.formatCents(row.amountCents) else "")
    var note by draft.text("note",row.note)
    val whenLocal = Instant.ofEpochMilli(row.occurredAtMs).atZone(zone)
    var day by draft.field("day",whenLocal.toLocalDate()) { LocalDate.parse(it) }
    var time by draft.field("time",whenLocal.toLocalTime()) { LocalTime.parse(it) }
    val choices = categories[kind.name.lowercase()].orEmpty()
    EditForm(draft, if (original) "编辑账单" else "记一笔",{ edit = null },{
        require(day <= today) { "不能记入未来日期" }
        val cents = requireNotNull(MoneyMath.parseYuanToCents(amount)) { "请输入有效金额，最多两位小数" }
        require(picked in choices || (original && picked == row.category && row.kind == kind)) { "请选择分类" }
        val at = if (day == whenLocal.toLocalDate() && time == whenLocal.toLocalTime()) row.occurredAtMs
            else day.atTime(time).atZone(zone).toInstant().toEpochMilli()
        save(row.copy(kind = kind,amountCents = cents,category = picked,note = note.trim(),businessDate = day.toString(),occurredAtMs = at))
    },if (original) suspend { save(row.copy(deleted = true)) } else null) {
        Choices(LedgerKind.entries,kind,{ if (it == LedgerKind.EXPENSE) "支出" else "收入" }) {
            if (it != kind) picked = ""
            kind = it
        }
        OutlinedTextField(amount,{ amount = it }, label = { Text("金额（元）") },singleLine = true)
        if (choices.isEmpty()) Text("当前无可用分类，请先在电脑设置。")
        else Choices(choices,picked,{ it }) { picked = it }
        Row {
            DateButton(day,max = today) { day = it }
            TimeButton(time) { time = it }
        }
        OutlinedTextField(note,{ note = it },label = { Text("备注") })
    }
}
