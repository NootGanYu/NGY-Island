package com.ngyisland.mobile.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ngyisland.mobile.shared.domain.SceneryHeaderEngine
import com.ngyisland.mobile.shared.domain.SceneryHeaderState
import kotlinx.coroutines.delay
import androidx.compose.runtime.produceState
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.layout.heightIn
import com.caverock.androidsvg.SVG
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.TimeZone

/**
 * Ticket 22: 分时风景顶栏（与微信小程序 services/header.ts 对齐）
 * - 首页与我的共享同一时钟帧；退到后台时 Compose 离开生命周期自动停止轮播，恢复后按系统时钟续播。
 * - 不展示昵称与头像。
 */
@Composable
fun SceneryHeaderBanner(
    todayDate: String,
    isActive: Boolean,
    modifier: Modifier = Modifier,
) {
    val deviceTz = TimeZone.getDefault().id
    var header by remember {
        mutableStateOf(SceneryHeaderEngine.headerAt(System.currentTimeMillis(), deviceTz))
    }

    LaunchedEffect(isActive,deviceTz) {
        if (!isActive) return@LaunchedEffect
        while (true) {
            val now = System.currentTimeMillis()
            val next = SceneryHeaderEngine.headerAt(now, deviceTz)
            header = next
            delay(next.nextTickDelayMs)
        }
    }

    val bgColor = when (header.skyHex) {
        "#d9f1f1" -> Color(0xFFD9F1F1)
        "#cbecfb" -> Color(0xFFCBECFB)
        else -> Color(0xFF172846)
    }
    val fgColor = if (header.isNight) Color.White else Color(0xFF11262B)
    val assets = LocalContext.current.assets
    val scene by produceState<android.graphics.Picture?>(null,header.pictureName) {
        val name = header.pictureName
        value = withContext(Dispatchers.Default) {
            runCatching { SVG.getFromAsset(assets,"$name.svg").renderToPicture() }.getOrNull()
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 156.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(bgColor)
            .drawBehind {
                scene?.let { picture ->
                    drawIntoCanvas { it.nativeCanvas.drawPicture(picture,android.graphics.RectF(0f,0f,size.width,size.height)) }
                }
            }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "ngy-island",
                style = MaterialTheme.typography.labelLarge,
                color = fgColor.copy(alpha = 0.8f),
            )

        }
        Text(
            text = header.greeting,
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.SemiBold,
            color = fgColor,
        )
        Text(
            text = todayDate,
            style = MaterialTheme.typography.bodyMedium,
            color = fgColor.copy(alpha = 0.85f),
        )
    }
}
