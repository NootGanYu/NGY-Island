package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.*
import java.util.UUID

@Composable
fun LedgerScreen(
    todayDate: String, timezone: String, entries: List<LedgerEntryModel>, categories: Map<String,List<String>>,
    cachedMonths: Set<String>, openMonth: (String) -> Unit, loadYear: suspend (Int) -> List<LedgerMonthAggregate>,
    save: suspend (LedgerEntryModel) -> Unit, addCategory: suspend (LedgerKind, String) -> Unit, back: () -> Unit,
    quickAdd: Boolean = false, consumed: () -> Unit = {},
) {
    val today = LocalDate.parse(todayDate)
    val zone = runCatching { ZoneId.of(timezone) }.getOrDefault(ZoneId.of("Asia/Shanghai"))
    var month by remember { mutableStateOf(YearMonth.from(today)) }
    var annual by remember { mutableStateOf(false) }
    var selected by remember(month) { mutableStateOf<String?>(null) }
    var reveal by remember { mutableStateOf<LedgerEntryModel?>(null) }
    var filter by remember { mutableStateOf(LedgerFilter.ALL) }
    var category by remember(month) { mutableStateOf<String?>(null) }
    var edit by remember { mutableStateOf<LedgerEntryModel?>(null) }
    var creatingCategory by remember { mutableStateOf(false) }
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
    val state = rememberLazyListState()
    var calendar by remember { mutableStateOf(true) }
    fun newEntry() {
        val day = selected ?: if (month == YearMonth.from(today)) todayDate else month.atDay(1).toString()
        val at = LocalDate.parse(day).atTime(LocalTime.now(zone).withNano(0)).atZone(zone).toInstant().toEpochMilli()
        val kind = if (filter == LedgerFilter.INCOME) LedgerKind.INCOME else LedgerKind.EXPENSE
        val name = category?.takeIf { it in categories[kind.name.lowercase()].orEmpty() }.orEmpty()
        edit = LedgerEntryModel(UUID.randomUUID().toString(), kind, name, 0L, "", day, at)
    }
    LaunchedEffect(quickAdd) { if (quickAdd) { newEntry(); consumed() } }
    LaunchedEffect(month, annual) {
        if (reveal == null || annual) state.scrollToItem(0)
    }
    LaunchedEffect(reveal, filtered, annual) {
        val target = reveal ?: return@LaunchedEffect
        if (annual || !target.businessDate.startsWith(month.toString())) {
            reveal = null
            return@LaunchedEffect
        }
        // Wait for Room to supply the saved row before resolving its position.
        val index = filtered.indexOf(target)
        if (index >= 0) {
            // Keep the filters visible for the newest record, and jump directly to older rows.
            if (index == 0) state.scrollToItem(1)
            if (state.layoutInfo.visibleItemsInfo.none { it.key == target.id && it.offset >= 0 &&
                    it.offset + it.size <= state.layoutInfo.viewportEndOffset }) {
                state.scrollToItem(index + 2) // period, filters/calendar, then receipts
            }
            reveal = null
        }
    }
    Column(Modifier.fillMaxSize()) {
        SectionTitle("账单", back, ::newEntry)
        LazyColumn(Modifier.weight(1f).padding(horizontal = Sunny.Gutter), state = state,
            contentPadding = PaddingValues(bottom = 28.dp)) {
            item {
                PeriodPanel(month, today, annual, hasRecords,
                    if (annual) yearRows.sumOf { it.expenseCents } else totals.expenseCents,
                    if (annual) yearRows.sumOf { it.incomeCents } else totals.incomeCents,
                    when {
                        !hasRecords -> "此期间尚未缓存，请联网后查看"
                        annual && yearSummary == null -> "仅显示已缓存的月份"
                        !annual && month.toString() !in cachedMonths -> "仅显示本机记录，联网后核对整月账单"
                        else -> null
                    }, { month = it }, { annual = !annual; selected = null })
                Spacer(Modifier.height(12.dp))
            }
            if (annual) {
                annualRows(yearRows, todayDate) { month = it; annual = false }
            } else {
                item {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Choices(kinds, filter, { listOf("全部", "支出", "收入")[it.ordinal] }, Modifier.weight(1f)) {
                            if (filter != it) category = null
                            filter = it
                        }
                        Spacer(Modifier.width(10.dp))
                        TextButton({ calendar = !calendar }) {
                            Icon(if (calendar) Glyph.List else Glyph.CalendarDays, null, Modifier.size(17.dp))
                            Text(if (calendar) " 收起月历" else " 展开月历", fontSize = 13.sp)
                        }
                    }
                    Spacer(Modifier.height(5.dp))
                    CategoryRow(LedgerDomainRules.categoryOptions(period, filter, categories), category,
                        { category = it }, { creatingCategory = true })
                    Spacer(Modifier.height(12.dp))
                    if (calendar && hasRecords) {
                        MonthCalendar(offset, cells, selected) { selected = it }
                        Spacer(Modifier.height(12.dp))
                    }
                    Row(Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                        .heightIn(min = 50.dp).padding(horizontal = 15.dp), verticalAlignment = Alignment.CenterVertically) {
                        Heading("${selected ?: "整月"}明细", size = 15)
                        Hint("  ·  ${filtered.size} 笔", Modifier.weight(1f))
                        if (selected != null || category != null || filter != LedgerFilter.ALL) {
                            TextButton({ selected = null; filter = LedgerFilter.ALL; category = null }) { Text("重置筛选", fontSize = 13.sp) }
                        } else Hint("按时间倒序")
                    }
                    if (filtered.isEmpty()) Box(Modifier.background(Color.White, RoundedCornerShape(bottomStart = 22.dp, bottomEnd = 22.dp))) {
                        EmptyState(if (hasRecords) "没有符合条件的记录" else "联网后可查看完整明细", Glyph.ReceiptText, "记一笔", ::newEntry)
                    }
                }
                receipts(filtered, today, zone) { edit = it }
            }
        }
    }
    if (creatingCategory) {
        NewCategoryDialog(
            if (filter == LedgerFilter.INCOME) LedgerKind.INCOME else LedgerKind.EXPENSE,
            categories, { creatingCategory = false },
        ) { kind, name ->
            addCategory(kind, name)
            filter = if (kind == LedgerKind.INCOME) LedgerFilter.INCOME else LedgerFilter.EXPENSE
            category = name
            selected = null
            creatingCategory = false
        }
    }
    val row = edit ?: return
    val original = row.amountCents > 0
    val draft = rememberFormDraft("ledger", row.id.takeIf { original })
    var kind by draft.field("kind",row.kind) { LedgerKind.valueOf(it) }
    var picked by draft.text("category",row.category)
    var amount by draft.field("amount", if (original) MoneyMath.formatCents(row.amountCents) else "") {
        it.takeIf(MoneyMath::acceptsYuanInput).orEmpty()
    }
    var note by draft.text("note",row.note)
    val whenLocal = Instant.ofEpochMilli(row.occurredAtMs).atZone(zone)
    var day by draft.field("day",whenLocal.toLocalDate()) { LocalDate.parse(it) }
    var time by draft.field("time",whenLocal.toLocalTime()) { LocalTime.parse(it) }
    val choices = categories[kind.name.lowercase()].orEmpty()
    var addInForm by remember(row.id) { mutableStateOf(false) }
    EditForm(draft, if (original) "编辑账单" else "记一笔",{ edit = null },{
        require(day <= today) { "不能记入未来日期" }
        val cents = requireNotNull(MoneyMath.parseYuanToCents(amount)) { "请输入有效金额，最多两位小数" }
        require(picked in choices || (original && picked == row.category && row.kind == kind)) { "请选择分类" }
        val at = if (day == whenLocal.toLocalDate() && time == whenLocal.toLocalTime()) row.occurredAtMs
            else day.atTime(time).atZone(zone).toInstant().toEpochMilli()
        val updated = row.copy(kind = kind, amountCents = cents, category = picked, note = note.trim(),
            businessDate = day.toString(), occurredAtMs = at)
        save(updated)
        annual = false
        month = YearMonth.from(day)
        reveal = updated
        if (selected != null) selected = day.toString()
        if (filter != LedgerFilter.ALL && filter.name != kind.name) filter = LedgerFilter.ALL
        if (category != picked) category = null
    }, if (original) suspend { save(row.copy(deleted = true)) } else null) {
        Choices(LedgerKind.entries, kind, { if (it == LedgerKind.EXPENSE) "支出" else "收入" }) {
            if (it != kind) picked = ""
            kind = it
        }
        AmountField(amount) { amount = it }
        CategoryGrid(choices, picked, { picked = it }, { addInForm = true })
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1.35f)) { DateButton(day, max = today) { day = it } }
            Box(Modifier.weight(1f)) { TimeButton(time) { time = it } }
        }
        IslandField("备注", note, { note = it }, single = true)
    }
    if (addInForm) {
        NewCategoryDialog(kind, categories, { addInForm = false }) { group, name ->
            addCategory(group, name)
            kind = group
            picked = name
            addInForm = false
        }
    }
}
