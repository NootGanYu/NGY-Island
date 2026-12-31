package com.ngyisland.mobile.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.LedgerDomainRules
import com.ngyisland.mobile.shared.domain.LedgerKind
import kotlinx.coroutines.launch

@Composable
internal fun CategoryRow(
    names: List<String?>, selected: String?, pick: (String?) -> Unit, create: () -> Unit,
) {
    val scroll = rememberLazyListState()
    LaunchedEffect(selected, names) {
        val index = names.indexOf(selected)
        if (index >= 0 && scroll.layoutInfo.visibleItemsInfo.none {
                it.index == index && it.offset >= 0 && it.offset + it.size <= scroll.layoutInfo.viewportEndOffset
            }) scroll.scrollToItem(index)
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        LazyRow(Modifier.weight(1f), state = scroll, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(names) { name ->
                FilterChip(selected == name, { pick(name) }, {
                    Text(name ?: "全部分类", Modifier.widthIn(max = 156.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                })
            }
        }
        if (names.isEmpty() || names.first() == null) {
            TextButton(create) { Text("＋ 新建分类") }
        } else {
            FilledTonalIconButton(onClick = create) { Icon(Icons.Filled.Add, "新建分类") }
        }
    }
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
    AlertDialog(
        onDismissRequest = { if (!busy) close() },
        title = { Text("新建分类") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Choices(LedgerKind.entries, kind, { if (it == LedgerKind.EXPENSE) "支出" else "收入" }) {
                    if (!busy) { kind = it; error = null }
                }
                OutlinedTextField(
                    name, { name = it; error = null }, enabled = !busy, singleLine = true,
                    label = { Text("分类名称") }, isError = error != null,
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            Button(enabled = !busy, onClick = {
                if (busy) return@Button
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
            }) { Text("创建") }
        },
        dismissButton = { TextButton(close, enabled = !busy) { Text("取消") } },
    )
}
