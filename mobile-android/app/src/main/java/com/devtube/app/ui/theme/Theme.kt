package com.devtube.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * Stitch + Figma Studio UI tokens matching `.agents/skills/stitch-figma-ui/SKILL.md`:
 * - Zero gradients, zero neon drop shadows, crisp 1px hairline borders, Figma Azure (#0D99FF).
 */
@Immutable
data class StudioPalette(
    val canvas: Color,
    val chrome: Color,
    val surface: Color,
    val elevated: Color,
    val hairline: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val azure: Color = Color(0xFF0D99FF),
    val azureHover: Color = Color(0xFF0B87E0),
    val liveGreen: Color = Color(0xFF10B981),
    val streakAmber: Color = Color(0xFFF59E0B),
    val errorRed: Color = Color(0xFFEF4444)
)

val DarkStudioPalette = StudioPalette(
    canvas = Color(0xFF0D0D0F),
    chrome = Color(0xFF141417),
    surface = Color(0xFF18181C),
    elevated = Color(0xFF202026),
    hairline = Color(0x14FFFFFF),
    textPrimary = Color(0xFFF4F4F5),
    textSecondary = Color(0xFFA1A1AA)
)

val LightStudioPalette = StudioPalette(
    canvas = Color(0xFFF5F5F7),
    chrome = Color(0xFFFFFFFF),
    surface = Color(0xFFFFFFFF),
    elevated = Color(0xFFF4F4F5),
    hairline = Color(0xFFE4E4E7),
    textPrimary = Color(0xFF18181B),
    textSecondary = Color(0xFF71717A)
)

val LocalStudioPalette = staticCompositionLocalOf { DarkStudioPalette }

@Composable
fun DevTubeStudioTheme(
    darkTheme: Boolean,
    content: @Composable () -> Unit
) {
    val palette = if (darkTheme) DarkStudioPalette else LightStudioPalette
    val colorScheme = if (darkTheme) {
        darkColorScheme(
            primary = palette.azure,
            onPrimary = Color.White,
            background = palette.canvas,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.elevated,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.hairline,
            error = palette.errorRed
        )
    } else {
        lightColorScheme(
            primary = palette.azure,
            onPrimary = Color.White,
            background = palette.canvas,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.elevated,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.hairline,
            error = palette.errorRed
        )
    }

    CompositionLocalProvider(LocalStudioPalette provides palette) {
        MaterialTheme(
            colorScheme = colorScheme,
            content = content
        )
    }
}
