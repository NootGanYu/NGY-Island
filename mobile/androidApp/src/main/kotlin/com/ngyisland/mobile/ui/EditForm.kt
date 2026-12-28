package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import java.time.*

@Composable
internal fun EditForm(
    draft: FormDraft, heading: String, close: () -> Unit, save: suspend () -> Unit,
    delete: (suspend () -> Unit)? = null, fields: @Composable ColumnScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var deleting by remember { mutableStateOf(false) }
    fun dismiss() {
        draft.discard()
        close()
    }
    fun submit(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                action()
                dismiss()
            } catch (e: Exception) {
                error = (e as? IllegalArgumentException)?.message ?: "未保存，请重试"
                deleting = false
            } finally { busy = false }
        }
    }
    AlertDialog(
        onDismissRequest = { if (!busy) dismiss() },
        title = { Text(if (deleting) "确认删除？" else heading) },
        text = {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (deleting) Text("删除后将同步到其他设备。")
                else {
                    if (draft.restored) Text("已恢复未保存的草稿，请核对后保存")
                    fields()
                    if (delete != null) TextButton({ deleting = true }, enabled = !busy) {
                        Text("删除", color = MaterialTheme.colorScheme.error)
                    }
                }
                if (error.isNotEmpty()) Text(error,color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            Button({ submit(if (deleting && delete != null) delete else save) }, enabled = !busy) {
                Text(if (deleting) "确认删除" else "保存")
            }
        },
        dismissButton = { TextButton({ if (deleting) deleting = false else dismiss() },enabled = !busy) { Text("取消") } },
    )
}

@Composable
internal fun <T> Choices(values: List<T>, current: T, label: (T) -> String, pick: (T) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (value in values) FilterChip(value == current, { pick(value) }, { Text(label(value)) })
    }
}

@Composable
internal fun DateButton(date: LocalDate, min: LocalDate? = null, max: LocalDate? = null, change: (LocalDate) -> Unit) {
    val context = LocalContext.current
    TextButton({
        android.app.DatePickerDialog(context, { _, y, m, d -> change(LocalDate.of(y,m+1,d)) },
            date.year,date.monthValue-1,date.dayOfMonth).apply {
            if (min != null) datePicker.minDate = min.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            if (max != null) datePicker.maxDate = max.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.show()
    }) { Text(date.toString()) }
}

@Composable
internal fun TimeButton(time: LocalTime?, change: (LocalTime) -> Unit) {
    val context = LocalContext.current
    TextButton({
        val at = time ?: LocalTime.now().plusMinutes(10)
        android.app.TimePickerDialog(context, { _, h, m -> change(LocalTime.of(h,m)) },at.hour,at.minute,true).show()
    }) { Text(time?.toString()?.take(5) ?: "添加提醒") }
}

@Composable
internal fun SectionTitle(name: String, back: () -> Unit, add: () -> Unit) {
    Row(Modifier.fillMaxWidth(),horizontalArrangement = Arrangement.SpaceBetween,verticalAlignment = Alignment.CenterVertically) {
        TextButton(back) { Text("返回") }
        Text(name,style = MaterialTheme.typography.titleLarge)
        FilledTonalButton(add) { Text("＋ 新建") }
    }
}
