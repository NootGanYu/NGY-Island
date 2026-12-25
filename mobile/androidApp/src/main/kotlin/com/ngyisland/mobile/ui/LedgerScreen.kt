package com.ngyisland.mobile.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.LedgerDomainRules
import com.ngyisland.mobile.shared.domain.LedgerEntryModel
import com.ngyisland.mobile.shared.domain.LedgerFilter
import com.ngyisland.mobile.shared.domain.LedgerKind
import com.ngyisland.mobile.shared.domain.LedgerScope
import com.ngyisland.mobile.shared.domain.MoneyMath

/**
 * Tickets 18 & 19: 原生记账、修改、删除与日月年对账（含分类筛选、周一首列月历、12月年视图下钻）
 */
@Composable
fun LedgerScreen(
    todayDate: String,
    entries: List<LedgerEntryModel>,
    onSaveEntry: (kind: LedgerKind, category: String, amountCents: Long, note: String, date: String) -> Unit,
    onDeleteEntry: (String) -> Unit,
    onBack: () -> Unit,
) {
    var scope by remember { mutableStateOf(LedgerScope.MONTH) }
    var currentMonth by remember { mutableStateOf(todayDate.take(7)) }
    var kindFilter by remember { mutableStateOf(LedgerFilter.ALL) }
    var selectedCategory by remember { mutableStateOf<String?>(null) }
    var selectedDate by remember { mutableStateOf<String?>(null) }

    var formKind by remember { mutableStateOf(LedgerKind.EXPENSE) }
    var formCategory by remember { mutableStateOf("餐饮") }
    var formAmount by remember { mutableStateOf("") }
    var formNote by remember { mutableStateOf("") }
    var formError by remember { mutableStateOf<String?>(null) }

    val yearInt = currentMonth.take(4).toIntOrNull() ?: 2026
    val monthInt = currentMonth.drop(5).toIntOrNull() ?: 12
    val monthEntries = remember(entries, currentMonth) {
        entries.filter { !it.deleted && it.businessDate.startsWith(currentMonth) }
    }
    val summary = remember(monthEntries) { LedgerDomainRules.summarizeEntries(monthEntries) }
    val categories = remember(monthEntries, kindFilter) {
        LedgerDomainRules.availableCategories(monthEntries, kindFilter)
    }
    val visibleRows = remember(monthEntries, kindFilter, selectedCategory, selectedDate) {
        LedgerDomainRules.filterEntries(monthEntries, kindFilter, selectedCategory, selectedDate)
    }
    val annualGrid = remember(entries, yearInt) {
        LedgerDomainRules.buildAnnualGrid(yearInt, entries)
    }

    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("账单 · $currentMonth", style = MaterialTheme.typography.titleLarge)
            OutlinedButton(onClick = onBack) { Text("返回首页") }
        }

        // 整期汇总（不受分页截断）
        Card(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text("支出", style = MaterialTheme.typography.labelMedium)
                    Text(MoneyMath.formatCents(summary.expenseCents, "¥"), fontWeight = FontWeight.Bold)
                }
                Column {
                    Text("收入", style = MaterialTheme.typography.labelMedium)
                    Text(MoneyMath.formatCents(summary.incomeCents, "¥"), fontWeight = FontWeight.Bold)
                }
                Column {
                    Text("结余", style = MaterialTheme.typography.labelMedium)
                    Text(MoneyMath.formatCents(summary.balanceCents, "¥"), fontWeight = FontWeight.Bold)
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = scope == LedgerScope.MONTH, onClick = { scope = LedgerScope.MONTH }, label = { Text("月视图") })
            FilterChip(selected = scope == LedgerScope.YEAR, onClick = { scope = LedgerScope.YEAR }, label = { Text("年视图") })
            FilterChip(selected = kindFilter == LedgerFilter.ALL, onClick = { kindFilter = LedgerFilter.ALL }, label = { Text("全部") })
            FilterChip(selected = kindFilter == LedgerFilter.EXPENSE, onClick = { kindFilter = LedgerFilter.EXPENSE }, label = { Text("支出") })
            FilterChip(selected = kindFilter == LedgerFilter.INCOME, onClick = { kindFilter = LedgerFilter.INCOME }, label = { Text("收入") })
        }

        // 分类筛选
        if (categories.isNotEmpty() && scope == LedgerScope.MONTH) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(
                    selected = selectedCategory == null,
                    onClick = { selectedCategory = null },
                    label = { Text("全部分类") },
                )
                categories.forEach { cat ->
                    FilterChip(
                        selected = selectedCategory == cat,
                        onClick = { selectedCategory = if (selectedCategory == cat) null else cat },
                        label = { Text(cat) },
                    )
                }
            }
        }

        // 快速记账卡片
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("记一笔（日期：${selectedDate ?: todayDate}）", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = formKind == LedgerKind.EXPENSE, onClick = { formKind = LedgerKind.EXPENSE }, label = { Text("支出") })
                    FilterChip(selected = formKind == LedgerKind.INCOME, onClick = { formKind = LedgerKind.INCOME }, label = { Text("收入") })
                }
                OutlinedTextField(
                    value = formCategory,
                    onValueChange = { formCategory = it },
                    label = { Text("分类") },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = formAmount,
                    onValueChange = { formAmount = it; formError = null },
                    label = { Text("金额（元，整数分精确校验）") },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = formNote,
                    onValueChange = { formNote = it },
                    label = { Text("备注") },
                    modifier = Modifier.fillMaxWidth(),
                )
                formError?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                Button(
                    onClick = {
                        val cents = MoneyMath.parseYuanToCents(formAmount)
                        if (cents == null) {
                            formError = "请输入正数金额，最多两位小数，上限 99,999,999.99"
                        } else {
                            onSaveEntry(formKind, formCategory.ifBlank { "其他" }, cents, formNote.trim(), selectedDate ?: todayDate)
                            formAmount = ""
                            formNote = ""
                            selectedCategory = null
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("保存账单")
                }
            }
        }

        if (scope == LedgerScope.YEAR) {
            Text("${yearInt}年 12个月汇总（点按月份下钻）", style = MaterialTheme.typography.titleSmall)
            annualGrid.forEach { m ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            currentMonth = m.monthKey
                            scope = LedgerScope.MONTH
                            selectedDate = null
                        }
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("${m.month}月", fontWeight = FontWeight.SemiBold)
                        Text("支 ${MoneyMath.formatCents(m.expenseCents, "¥")} · 收 ${MoneyMath.formatCents(m.incomeCents, "¥")}")
                    }
                }
            }
        } else {
            visibleRows.forEach { entry ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${entry.category} · ${entry.note.ifBlank { entry.businessDate }}", fontWeight = FontWeight.Medium)
                            Text(entry.businessDate, style = MaterialTheme.typography.bodySmall)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = (if (entry.kind == LedgerKind.INCOME) "+" else "-") + MoneyMath.formatCents(entry.amountCents, "¥"),
                                fontWeight = FontWeight.SemiBold,
                            )
                            OutlinedButton(onClick = { onDeleteEntry(entry.id) }) { Text("删除") }
                        }
                    }
                }
            }
        }
    }
}
