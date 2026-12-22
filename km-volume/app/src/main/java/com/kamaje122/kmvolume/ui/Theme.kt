package com.kamaje122.kmvolume.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Light = lightColorScheme(
    primary = Color(0xFF14566B), onPrimary = Color.White,
    primaryContainer = Color(0xFFCDE7EE), onPrimaryContainer = Color(0xFF0B3341),
    secondaryContainer = Color(0xFFCDE7EE), onSecondaryContainer = Color(0xFF0B3341),
    background = Color(0xFFEFF3F4), onBackground = Color(0xFF191919),
    surface = Color(0xFFEFF3F4), onSurface = Color(0xFF191919),
    surfaceVariant = Color(0xFFDDE5E8), onSurfaceVariant = Color(0xFF545E62),
    surfaceContainer = Color.White, surfaceContainerHighest = Color(0xFFDDE5E8),
    outline = Color(0xFF7B878C), error = Color(0xFFB3261E),
)
private val Dark = darkColorScheme(
    primary = Color(0xFF86CFE3), onPrimary = Color(0xFF06303D),
    primaryContainer = Color(0xFF17485A), onPrimaryContainer = Color(0xFFCDE7EE),
    secondaryContainer = Color(0xFF17485A), onSecondaryContainer = Color(0xFFCDE7EE),
    background = Color(0xFF0E1214), onBackground = Color(0xFFEFEFEF),
    surface = Color(0xFF0E1214), onSurface = Color(0xFFEFEFEF),
    surfaceVariant = Color(0xFF2B3336), onSurfaceVariant = Color(0xFFA9B3B7),
    surfaceContainer = Color(0xFF191919), surfaceContainerHighest = Color(0xFF2B3336),
    outline = Color(0xFF7B878C), error = Color(0xFFFFB4AB),
)

/** 圖表兩個系列的固定顏色：橘＝原本、藍＝統一後。 */
data class SeriesColors(val source: Color, val output: Color)

@Composable
fun seriesColors() = if (isSystemInDarkTheme()) {
    SeriesColors(Color(0xFFE76624), Color(0xFF338CED))
} else {
    SeriesColors(Color(0xFFF47230), Color(0xFF257DE0))
}

@Composable
fun KmTheme(content: @Composable () -> Unit) =
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
