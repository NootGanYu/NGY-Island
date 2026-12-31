package com.ngyisland.mobile.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

internal object Sunny {
    val Background = Color(0xFFF1F6F5)
    val Ink = Color(0xFF122F32)
    val Muted = Color(0xFF5B7275)
    val Soft = Color(0xFF71868A)
    val Line = Color(0xFFE2ECEB)
    val Field = Color(0xFFEEF4F4)
    val Teal = Color(0xFF027D73)
    val Mint = Color(0xFFDDF4EF)
    val Red = Color(0xFFBB3735)
    val Coral = Color(0xFFFFECEA)
    val Amber = Color(0xFFA25310)
    val Sand = Color(0xFFFFF2D9)
    val Purple = Color(0xFF7453B0)
    val Lilac = Color(0xFFF1EBFF)
    val Blue = Color(0xFF3967B3)
    val Sky = Color(0xFFE9F2FF)
    val Green = Color(0xFF087D65)
    val Leaf = Color(0xFFDFF5E8)
    val Card = RoundedCornerShape(22.dp)
    val Control = RoundedCornerShape(14.dp)
    val Gutter = 16.dp
}

private val colors = with(Sunny) {
    lightColorScheme(
        primary = Teal, onPrimary = Color.White, primaryContainer = Mint, onPrimaryContainer = Teal,
        secondary = Teal, onSecondary = Color.White, secondaryContainer = Mint, onSecondaryContainer = Teal,
        tertiary = Purple, tertiaryContainer = Lilac, onTertiaryContainer = Purple,
        background = Background, onBackground = Ink, surface = Color.White, onSurface = Ink,
        surfaceVariant = Field, onSurfaceVariant = Muted, surfaceContainer = Field,
        surfaceContainerHigh = Color.White, surfaceContainerHighest = Field, surfaceTint = Color.Transparent,
        outline = Soft, outlineVariant = Line, error = Red, errorContainer = Coral, onErrorContainer = Red,
    )
}

@Composable
fun NgyIslandTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = colors,
        shapes = Shapes(medium = Sunny.Control, large = Sunny.Card, extraLarge = RoundedCornerShape(26.dp)),
        content = content,
    )
}
