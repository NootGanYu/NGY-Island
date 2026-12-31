package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.shared.domain.*
import com.ngyisland.mobile.ui.theme.Sunny
import kotlinx.coroutines.launch

@Composable
internal fun CategoryRow(
    options: List<String>, selected: String?, pick: (String?) -> Unit, create: () -> Unit,
) {
    var expanded by remember(options) { mutableStateOf(false) }
    val choices = listOf(null) + options
    val visible = if (expanded || options.size <= 2) choices
        else listOf(null, options.first(), selected?.takeIf { it != options.first() } ?: options[1])
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f).padding(top = 5.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (line in visible.chunked(3)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    for (name in line) {
                        Chip(name ?: "全部分类", selected == name, Modifier.weight(if (name == null) 1.25f else 1f)) {
                            pick(name)
                            expanded = false
                        }
                    }
                    repeat(3 - line.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
        if (options.size > 2) ActionIcon(if (expanded) Glyph.ChevronUp else Glyph.ChevronDown,
            if (expanded) "收起分类" else "展开全部分类", size = 18.dp) { expanded = !expanded }
        ActionIcon(Glyph.Plus, "新建分类", Sunny.Teal, Sunny.Mint, onClick = create)
    }
}

@Composable
internal fun CategoryGrid(names: List<String>, picked: String, pick: (String) -> Unit, create: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Heading("分类", Modifier.weight(1f), 15)
        ActionIcon(Glyph.Plus, "新建分类", Sunny.Teal, Sunny.Mint, onClick = create)
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (line in names.chunked(4)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (name in line) {
                    val active = picked == name
                    val ink = if (active) Sunny.Teal else Sunny.Muted
                    Column(Modifier.weight(1f).clip(Sunny.Control)
                        .background(if (active) Sunny.Mint else Sunny.Field)
                        .border(1.dp, if (active) Sunny.Teal else Color.Transparent, Sunny.Control)
                        .semantics { selected = active }.clickable { pick(name) }.padding(horizontal = 4.dp, vertical = 9.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Icon(categoryGlyph(name), null, Modifier.size(19.dp), tint = ink)
                        Text(name, fontSize = 13.sp, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                repeat(4 - line.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
    if (picked.isNotEmpty()) Hint("已选 · $picked")
}

internal fun amountInput(value: String): String? {
    if (!MoneyMath.acceptsYuanInput(value)) return null
    return if (value.startsWith('.')) "0$value" else value
}

@Composable
internal fun AmountField(amount: String, set: (String) -> Unit) {
    val style = TextStyle(color = Sunny.Ink, fontSize = if (amount.length > 9) 24.sp else 31.sp,
        fontWeight = FontWeight.Bold)
    BasicTextField(
        value = amount,
        onValueChange = { value -> amountInput(value)?.let(set) },
        modifier = Modifier.fillMaxWidth().semantics { contentDescription = "金额（元）" },
        textStyle = style, singleLine = true, cursorBrush = SolidColor(Sunny.Teal),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
        decorationBox = { input ->
            Column(Modifier.fillMaxWidth().background(Sunny.Field, Sunny.Control).padding(14.dp)) {
                Hint("金额（元）")
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("¥ ", color = Sunny.Teal, fontWeight = FontWeight.Bold, fontSize = 22.sp)
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (amount.isEmpty()) Text("0.00", style = style.copy(color = Sunny.Soft))
                        input()
                    }
                }
            }
        },
    )
}

@Composable
internal fun NewCategoryDialog(
    initial: LedgerKind,
    categories: Map<String, List<String>>,
    close: () -> Unit,
    create: suspend (LedgerKind, String) -> Unit,
) {
    var kind by remember { mutableStateOf(initial) }
    var name by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    IslandSheet("新建分类", close, busy, error, footer = {
        Primary("创建并选中", busy = busy) {
            if (busy) return@Primary
            busy = true
            scope.launch {
                try {
                    val value = LedgerDomainRules.newCategoryName(name, categories[kind.name.lowercase()].orEmpty())
                    create(kind, value)
                } catch (e: IllegalArgumentException) {
                    error = e.message
                } catch (e: Exception) {
                    error = "未能创建分类，请重试"
                } finally {
                    busy = false
                }
            }
        }
    }) {
        Choices(LedgerKind.entries, kind, { if (it == LedgerKind.EXPENSE) "支出" else "收入" }) {
            if (!busy) { kind = it; error = null }
        }
        IslandField("分类名称", name, { name = it; error = null }, single = true, enabled = !busy)
        Hint("最多 32 个字符，保存后将自动选中。")
    }
}
