package com.ngyisland.mobile.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.caverock.androidsvg.SVG
import com.ngyisland.mobile.shared.domain.SceneryHeaderEngine
import com.ngyisland.mobile.ui.theme.Sunny
import java.time.LocalDate
import java.util.TimeZone
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

private fun sceneDate(value: String): String {
    val date = LocalDate.parse(value)
    return "${date.monthValue} 月 ${date.dayOfMonth} 日 · 星期${"一二三四五六日"[date.dayOfWeek.value - 1]}"
}

@Composable
private fun rememberScene(name: String): android.graphics.Picture? {
    val assets = LocalContext.current.assets
    val picture by produceState<android.graphics.Picture?>(null, name) {
        value = withContext(Dispatchers.Default) {
            try {
                SVG.getFromAsset(assets, "$name.svg").renderToPicture()
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                android.util.Log.w("IslandScene", "Unable to render $name", e)
                null
            }
        }
    }
    return picture
}

@Composable
internal fun SceneryHeaderBanner(
    todayDate: String,
    isActive: Boolean,
    compact: Boolean = false,
    login: Boolean = false,
    bannerHeight: Dp = 216.dp,
    tools: @Composable RowScope.() -> Unit = {},
) {
    val deviceTz = TimeZone.getDefault().id
    var header by remember { mutableStateOf(SceneryHeaderEngine.headerAt(System.currentTimeMillis(), deviceTz)) }
    // Start with the lighthouse. Subsequent frames follow the shared local-time scenery clock.
    var lighthouse by remember { mutableStateOf(true) }
    LaunchedEffect(isActive, deviceTz, login) {
        if (!isActive || login) return@LaunchedEffect
        lighthouse = true
        header = SceneryHeaderEngine.headerAt(System.currentTimeMillis(), deviceTz)
        delay(SceneryHeaderEngine.SLIDE_DURATION_MS)
        while (true) {
            val now = System.currentTimeMillis()
            header = SceneryHeaderEngine.headerAt(now, deviceTz)
            lighthouse = false
            delay(header.nextTickDelayMs)
        }
    }

    val picture = rememberScene(if (lighthouse) "sunny-coast" else header.pictureName)
    val night = header.isNight && !lighthouse
    val fg = if (night) Color.White else Color(0xFF153F47)
    val wash = if (night) Color(0xFF112444) else Color(0xFFEFFAF5)
    val height = when {
        compact -> 78.dp
        login -> 184.dp
        else -> bannerHeight
    }
    Column(
        Modifier.fillMaxWidth().heightIn(min = height).clipToBounds()
            .background(if (night) Color(0xFF304C72) else Color(0xFFB4E1E8))
            .drawBehind {
                picture?.let { p ->
                    val h = if (compact) size.width / 2f else size.height
                    val top = (size.height - h) * .48f
                    drawIntoCanvas {
                        it.nativeCanvas.drawPicture(p, android.graphics.RectF(0f, top, size.width, top + h))
                    }
                }
                drawRect(Brush.horizontalGradient(listOf(
                    wash.copy(alpha = if (compact) .94f else if (night) .5f else .46f),
                    Color.Transparent,
                ), endX = size.width * .78f))
                if (!compact && !login) {
                    drawRect(Brush.verticalGradient(listOf(Color.Transparent, Sunny.Background),
                        startY = size.height * .80f))
                }
            }.padding(horizontal = if (compact) 16.dp else 20.dp, vertical = if (compact) 12.dp else 6.dp),
        verticalArrangement = if (compact || login) Arrangement.Center else Arrangement.Top,
    ) {
        if (!compact) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("ngy-island", Modifier.weight(1f), fg, if (login) 28.sp else 15.sp, fontWeight = FontWeight.Bold)
                CompositionLocalProvider(LocalContentColor provides fg) { tools() }
            }
        }
        if (!login) {
            Text(header.greeting, color = fg, fontWeight = FontWeight.Bold, fontSize = if (compact) 18.sp else 30.sp)
            Text(sceneDate(todayDate), Modifier.padding(top = 3.dp), fg, if (compact) 12.sp else 13.sp,
                fontWeight = FontWeight.Medium)
        }
    }
}
