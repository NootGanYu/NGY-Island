package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun IslandSheet(
    title: String,
    close: () -> Unit,
    busy: Boolean = false,
    error: String? = null,
    footer: @Composable RowScope.() -> Unit = {},
    body: @Composable ColumnScope.() -> Unit,
) {
    fun dismiss() { if (!busy) close() }
    val dismissRequest by rememberUpdatedState(::dismiss)
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { next ->
        // The editor may ask to keep a draft. Let its owner decide when to remove the sheet.
        if (next == SheetValue.Hidden) dismissRequest()
        next != SheetValue.Hidden
    })
    ModalBottomSheet(
        onDismissRequest = ::dismiss,
        sheetState = state,
        modifier = Modifier.statusBarsPadding(),
        shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
        dragHandle = null,
        containerColor = Color.White,
        contentColor = Sunny.Ink,
        contentWindowInsets = { WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal) },
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(top = 9.dp, bottom = 12.dp)) {
            Spacer(Modifier.align(Alignment.CenterHorizontally).size(38.dp, 5.dp).background(Sunny.Line, CircleShape))
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp), verticalAlignment = Alignment.CenterVertically) {
                Heading(title, Modifier.weight(1f), 21)
                ActionIcon(Glyph.X, "关闭", Sunny.Muted, Sunny.Field, !busy, 19.dp, ::dismiss)
            }
            Column(Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = body)
            if (!error.isNullOrBlank()) Hint(error, Modifier.padding(bottom = 10.dp), Sunny.Red)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically, content = footer)
        }
    }
}

@Composable
internal fun ConfirmSheet(
    title: String, message: String, label: String, close: () -> Unit, busy: Boolean = false,
    danger: Boolean = true, confirm: () -> Unit,
) {
    IslandSheet(title, close, busy, footer = {
        TextButton(close, Modifier.weight(1f), enabled = !busy) { Text("取消") }
        Primary(label, Modifier.weight(1f), busy = busy, danger = danger, onClick = confirm)
    }) {
        Text(message, color = Sunny.Muted, fontSize = 15.sp, lineHeight = 23.sp)
    }
}

@Composable
internal fun EditForm(
    draft: FormDraft, heading: String, close: () -> Unit, save: suspend () -> Unit,
    delete: (suspend () -> Unit)? = null, fields: @Composable ColumnScope.() -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var deleting by remember { mutableStateOf(false) }
    var leaving by remember { mutableStateOf(false) }
    fun discard() {
        draft.discard()
        close()
    }
    fun submit(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try {
                action()
                android.widget.Toast.makeText(context, if (deleting) "已删除" else "已保存", android.widget.Toast.LENGTH_SHORT).show()
                discard()
            } catch (e: Exception) {
                error = (e as? IllegalArgumentException)?.message ?: "未保存，请重试"
                deleting = false
            } finally { busy = false }
        }
    }
    IslandSheet(heading, { if (draft.hasChanges) leaving = true else discard() }, busy, error, footer = {
        if (delete != null) ActionIcon(Glyph.Trash2, "删除", Sunny.Red, enabled = !busy) { deleting = true }
        Primary("保存", Modifier.weight(1f), busy = busy) { submit(save) }
    }) {
        if (draft.restored) Hint("已恢复未保存的草稿，请核对后保存", color = Sunny.Teal)
        fields()
    }
    if (deleting && delete != null) {
        ConfirmSheet("确认删除？", "删除后将同步到其他设备，无法撤销。", "确认删除", { deleting = false }, busy) {
            submit(delete)
        }
    }
    if (leaving) IslandSheet("有未保存的修改", { leaving = false }, footer = {
        TextButton({ leaving = false }, Modifier.weight(1f)) { Text("继续编辑") }
        TextButton(::discard, Modifier.weight(1f)) { Text("放弃修改", color = Sunny.Red) }
    }) {
        Text("保留草稿后，再次打开此表单可继续编辑。", color = Sunny.Muted)
        Primary("保留草稿", onClick = close)
    }
}

@Composable
internal fun IslandField(
    label: String, value: String, change: (String) -> Unit, single: Boolean = false,
    enabled: Boolean = true, keyboard: KeyboardOptions = KeyboardOptions.Default,
    secret: Boolean = false,
) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Hint(label)
        TextField(
            value, change, Modifier.fillMaxWidth(), enabled = enabled, singleLine = single,
            maxLines = if (single) 1 else 5, minLines = if (single) 1 else 2, keyboardOptions = keyboard,
            visualTransformation = if (secret) androidx.compose.ui.text.input.PasswordVisualTransformation()
                else androidx.compose.ui.text.input.VisualTransformation.None,
            shape = Sunny.Control, placeholder = { Text(label, color = Sunny.Soft) },
            colors = TextFieldDefaults.colors(
                focusedContainerColor = Sunny.Field, unfocusedContainerColor = Sunny.Field,
                focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
                disabledIndicatorColor = Color.Transparent,
            ),
        )
    }
}

@Composable
internal fun DateButton(date: LocalDate, min: LocalDate? = null, max: LocalDate? = null, change: (LocalDate) -> Unit) {
    val context = LocalContext.current
    PickerButton("日期", date.toString(), Glyph.CalendarDays) {
        android.app.DatePickerDialog(context, { _, y, m, d -> change(LocalDate.of(y,m+1,d)) },
            date.year,date.monthValue-1,date.dayOfMonth).apply {
            if (min != null) datePicker.minDate = min.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            if (max != null) datePicker.maxDate = max.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.show()
    }
}

@Composable
internal fun TimeButton(time: LocalTime?, label: String = "时间", change: (LocalTime) -> Unit) {
    val context = LocalContext.current
    PickerButton(label, time?.toString()?.take(5) ?: "添加提醒", Glyph.Clock3) {
        val at = time ?: LocalTime.now().plusMinutes(10)
        android.app.TimePickerDialog(context, { _, h, m -> change(LocalTime.of(h,m)) },at.hour,at.minute,true).show()
    }
}

@Composable
private fun PickerButton(label: String, value: String, icon: androidx.compose.ui.graphics.vector.ImageVector, click: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Hint(label)
        Row(Modifier.fillMaxWidth().clip(Sunny.Control).background(Sunny.Field).clickable(onClick = click)
            .heightIn(min = 48.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(value, Modifier.weight(1f), fontSize = 14.sp)
            Icon(icon, null, Modifier.size(17.dp), tint = Sunny.Muted)
        }
    }
}
