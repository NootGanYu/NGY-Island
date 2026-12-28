package com.ngyisland.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val SeaGreen = Color(0xFF087D71)
val SeaGreenContainer = Color(0xFFE0F2F1)
val AmberTodo = Color(0xFFD97706)
val IndigoProject = Color(0xFF4F46E5)
val SurfaceBackground = Color(0xFFF3F6F7)
val CardSurface = Color(0xFFFFFFFF)
val MutedText = Color(0xFF64777E)
val InkText = Color(0xFF152227)

private val NgyLightColors = lightColorScheme(
    primary = SeaGreen,
    onPrimary = Color.White,
    primaryContainer = SeaGreenContainer,
    onPrimaryContainer = Color(0xFF044A43),
    secondary = AmberTodo,
    tertiary = IndigoProject,
    background = SurfaceBackground,
    onBackground = InkText,
    surface = CardSurface,
    onSurface = InkText,
    onSurfaceVariant = MutedText,
)

@Composable
fun NgyIslandTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NgyLightColors,
        content = content,
    )
}
