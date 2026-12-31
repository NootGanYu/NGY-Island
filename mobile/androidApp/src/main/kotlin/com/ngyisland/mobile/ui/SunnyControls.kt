package com.ngyisland.mobile.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngyisland.mobile.ui.theme.Sunny

@Composable
internal fun Panel(
    modifier: Modifier = Modifier,
    color: Color = Color.White,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(modifier.fillMaxWidth(), Sunny.Card, color, contentColor = Sunny.Ink, shadowElevation = 1.dp) {
        Column(content = content)
    }
}

@Composable
internal fun Heading(text: String, modifier: Modifier = Modifier, size: Int = 16) {
    Text(text, modifier, fontWeight = FontWeight.SemiBold, fontSize = size.sp, lineHeight = (size + 6).sp)
}

@Composable
internal fun Hint(text: String, modifier: Modifier = Modifier, color: Color = Sunny.Muted, lines: Int = Int.MAX_VALUE) {
    Text(text, modifier, color, fontSize = 12.sp, lineHeight = 17.sp, maxLines = lines, overflow = TextOverflow.Ellipsis)
}

@Composable
internal fun ActionIcon(
    icon: ImageVector, label: String, color: Color = Sunny.Ink, fill: Color = Color.Transparent,
    enabled: Boolean = true, size: Dp = 21.dp, onClick: () -> Unit,
) {
    IconButton(onClick, enabled = enabled) {
        Box(Modifier.size(40.dp).background(fill, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, label, Modifier.size(size), tint = if (enabled) color else Sunny.Soft.copy(alpha = .36f))
        }
    }
}

@Composable
internal fun Badge(
    icon: ImageVector, color: Color = Sunny.Teal, fill: Color = Sunny.Mint, description: String? = null,
) {
    Box(Modifier.size(40.dp).background(fill, Sunny.Control), contentAlignment = Alignment.Center) {
        Icon(icon, description, Modifier.size(20.dp), tint = color)
    }
}

@Composable
internal fun SectionTitle(name: String, back: () -> Unit, add: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(start = 5.dp, end = 12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        ActionIcon(Glyph.ArrowLeft, "返回", onClick = back)
        Heading(name, Modifier.weight(1f).padding(start = 6.dp), 21)
        ActionIcon(Glyph.Plus, if (name == "账单") "记一笔" else "新建$name", Color.White, Sunny.Teal, onClick = add)
    }
}

@Composable
internal fun Primary(
    label: String, modifier: Modifier = Modifier, enabled: Boolean = true, busy: Boolean = false,
    danger: Boolean = false, icon: ImageVector? = null, onClick: () -> Unit,
) {
    Button(onClick, modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = enabled && !busy,
        shape = Sunny.Control,
        colors = ButtonDefaults.buttonColors(containerColor = if (danger) Sunny.Red else Sunny.Teal),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)) {
        if (busy) CircularProgressIndicator(Modifier.size(19.dp), strokeWidth = 2.dp)
        else {
            icon?.let { Icon(it, null, Modifier.size(17.dp)); Spacer(Modifier.width(7.dp)) }
            Text(label, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
internal fun Minor(
    label: String, modifier: Modifier = Modifier, enabled: Boolean = true, icon: ImageVector? = null, onClick: () -> Unit,
) {
    FilledTonalButton(onClick, modifier, enabled = enabled, shape = Sunny.Control,
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
        icon?.let { Icon(it, null, Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)) }
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
internal fun <T> Choices(
    values: List<T>, current: T, label: (T) -> String, modifier: Modifier = Modifier,
    pick: (T) -> Unit,
) {
    Row(modifier.background(Sunny.Line, Sunny.Control).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (value in values) {
            val active = value == current
            Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                .background(if (active) Color.White else Color.Transparent)
                .semantics { selected = active }.clickable(role = Role.Tab) { pick(value) }
                .heightIn(min = 37.dp).padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
                Text(label(value), color = if (active) Sunny.Teal else Sunny.Muted, fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            }
        }
    }
}

@Composable
internal fun Chip(label: String, active: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(modifier.clip(CircleShape).background(if (active) Sunny.Mint else Color.White)
        .border(1.dp, if (active) Sunny.Mint else Sunny.Line, CircleShape)
        .semantics { selected = active }.clickable(onClick = onClick)
        .heightIn(min = 38.dp).padding(horizontal = 8.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center) {
        Text(label, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
            color = if (active) Sunny.Teal else Sunny.Muted, fontWeight = FontWeight.Medium)
    }
}

@Composable
internal fun EmptyState(message: String, icon: ImageVector, label: String? = null, onClick: () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Icon(icon, null, Modifier.size(32.dp), tint = Sunny.Soft)
        Text(message, color = Sunny.Muted, fontSize = 14.sp, textAlign = TextAlign.Center)
        if (label != null) Minor(label, onClick = onClick)
    }
}

@Composable
internal fun TaskMark(checked: Boolean, label: String, onToggle: (() -> Unit)? = null) {
    val shape = if (onToggle == null) RoundedCornerShape(6.dp) else CircleShape
    val ink = if (checked) Sunny.Teal else Sunny.Soft
    val target = if (onToggle == null) Modifier else Modifier.semantics { contentDescription = label }
        .toggleable(checked, role = Role.Checkbox) { onToggle() }
    Box(target.size(48.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(20.dp).border(1.5.dp, ink, shape)
            .background(if (checked) ink else Color.Transparent, shape), contentAlignment = Alignment.Center) {
            if (checked) Icon(Glyph.Check, null, Modifier.size(15.dp), tint = Color.White)
        }
    }
}

@Composable
internal fun ProgressRing(pct: Int, size: Dp = 48.dp, color: Color = Sunny.Purple) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(progress = { pct / 100f }, Modifier.fillMaxSize(), color = color,
            trackColor = Sunny.Line, strokeWidth = 4.dp)
        Text("$pct%", fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
internal fun Meter(ratio: Float, modifier: Modifier = Modifier, track: Color = Sunny.Line) {
    val fraction by animateFloatAsState(ratio.coerceIn(0f, 1f), tween(160), label = "progress")
    Box(modifier.clip(CircleShape).background(track).height(7.dp)) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(fraction).background(Sunny.Teal, CircleShape))
    }
}
