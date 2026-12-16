package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.PictureInPictureAlt
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.MainUiState
import com.devtube.app.data.PlayerEngineMode
import com.devtube.app.data.VideoItemDto
import com.devtube.app.player.DevTubePlayerController
import com.devtube.app.player.DevTubeVideoSurface
import com.devtube.app.player.PlayerUiState
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.components.VideoStudioCard
import com.devtube.app.ui.components.formatDurationSeconds
import com.devtube.app.ui.theme.LocalStudioPalette

@Composable
fun WatchPlayerSheet(
    playerState: PlayerUiState,
    uiState: MainUiState,
    onEnterPip: () -> Unit,
    onMinimize: () -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit,
    onToggleSave: (VideoItemDto) -> Unit,
    onToggleLike: (VideoItemDto) -> Unit,
    onGenerateAiSummary: (VideoItemDto) -> Unit
) {
    val video = playerState.activeVideo ?: return
    val palette = LocalStudioPalette.current
    var subTab by remember { mutableStateOf("next") } // "next", "chapters", "ai"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(if (playerState.isInPipMode) Color.Black else palette.canvas)
    ) {
        // Single-site 16:9 Native In-App Video Frame (zero reload when toggling PiP)
        DevTubeVideoSurface(
            videoId = video.videoId,
            startSeconds = playerState.currentTimeSec.toInt(),
            engineMode = playerState.engineMode,
            modifier = if (playerState.isInPipMode) {
                Modifier.fillMaxSize()
            } else {
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
            }
        )

        if (playerState.isInPipMode) {
            return@Column
        }

        // Studio Action Header
        Surface(
            color = palette.chrome,
            border = BorderStroke(1.dp, palette.hairline)
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = video.title,
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${video.channel} · ${video.category}",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                    Row {
                        IconButton(onClick = onEnterPip, modifier = Modifier.size(34.dp)) {
                            Icon(
                                imageVector = Icons.Outlined.PictureInPictureAlt,
                                contentDescription = "Picture-in-Picture",
                                tint = palette.azure
                            )
                        }
                        IconButton(onClick = onMinimize, modifier = Modifier.size(34.dp)) {
                            Icon(
                                imageVector = Icons.Outlined.KeyboardArrowDown,
                                contentDescription = "Minimize",
                                tint = palette.textSecondary
                            )
                        }
                    }
                }

                // Engine Mode + Speed + Save/Like Strip
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(PlayerEngineMode.entries) { mode ->
                        StudioPill(
                            label = mode.label,
                            selected = playerState.engineMode == mode,
                            onClick = { DevTubePlayerController.setEngineMode(mode) }
                        )
                    }
                    items(listOf(1.0, 1.25, 1.5, 2.0)) { spd ->
                        StudioPill(
                            label = "${spd}x",
                            selected = playerState.playbackRate == spd,
                            onClick = { DevTubePlayerController.setPlaybackRate(spd) }
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioPill(
                            label = "Up Next",
                            selected = subTab == "next",
                            onClick = { subTab = "next" }
                        )
                        StudioPill(
                            label = "Chapters",
                            selected = subTab == "chapters",
                            onClick = { subTab = "chapters" }
                        )
                        StudioPill(
                            label = "AI Notes",
                            selected = subTab == "ai",
                            onClick = { subTab = "ai" }
                        )
                    }

                    Row {
                        IconButton(onClick = { onToggleLike(video) }, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = if (video.isLiked) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                                contentDescription = "Like",
                                tint = if (video.isLiked) palette.errorRed else palette.textSecondary,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        IconButton(onClick = { onToggleSave(video) }, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = if (video.isSaved) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder,
                                contentDescription = "Save",
                                tint = if (video.isSaved) palette.azure else palette.textSecondary,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
            }
        }

        // Scrollable Sub-Content
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            when (subTab) {
                "next" -> {
                    if (uiState.relatedVideos.isEmpty()) {
                        item {
                            Text(
                                text = "Loading related developer masterclasses...",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }
                    items(uiState.relatedVideos, key = { it.videoId }) { rel ->
                        VideoStudioCard(
                            video = rel,
                            onPlay = { onPlayVideo(rel) },
                            onToggleSave = { onToggleSave(rel) },
                            onToggleLike = { onToggleLike(rel) }
                        )
                    }
                }

                "chapters" -> {
                    val tx = uiState.activeTranscript
                    if (tx == null || (tx.chapters.isEmpty() && tx.segments.isEmpty())) {
                        item {
                            Text(
                                text = "No timestamped chapters or captions available for this video.",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    } else {
                        if (tx.chapters.isNotEmpty()) {
                            item {
                                Text(
                                    text = "Chapters (Tap to Seek)",
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            items(tx.chapters) { ch ->
                                Surface(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { DevTubePlayerController.seekTo(ch.time.toDouble()) },
                                    shape = RoundedCornerShape(6.dp),
                                    color = palette.surface,
                                    border = BorderStroke(1.dp, palette.hairline)
                                ) {
                                    Row(
                                        modifier = Modifier.padding(10.dp),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = formatDurationSeconds(ch.time),
                                            color = palette.azure,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        Text(
                                            text = ch.label,
                                            color = palette.textPrimary,
                                            fontSize = 13.sp
                                        )
                                    }
                                }
                            }
                        }

                        if (tx.segments.isNotEmpty()) {
                            item {
                                Text(
                                    text = "Interactive Transcript",
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            items(tx.segments.take(80)) { seg ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { DevTubePlayerController.seekTo(seg.start.toDouble()) }
                                        .padding(vertical = 4.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = formatDurationSeconds(seg.start),
                                        color = palette.azure,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium
                                    )
                                    Text(
                                        text = seg.text,
                                        color = palette.textSecondary,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }

                "ai" -> {
                    item {
                        Button(
                            onClick = { onGenerateAiSummary(video) },
                            enabled = !uiState.isLoadingSummary,
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (uiState.isLoadingSummary) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp
                                )
                                Spacer(Modifier.width(8.dp))
                            } else {
                                Icon(Icons.Outlined.AutoAwesome, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                            }
                            Text("Summarize & Generate Study Flashcards", fontSize = 13.sp)
                        }
                    }

                    val sum = uiState.activeSummary
                    if (sum != null) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = "AI Overview (${sum.difficulty})",
                                        color = palette.azure,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Text(text = sum.overview, color = palette.textPrimary, fontSize = 13.sp)
                                    if (sum.keyTakeaways.isNotEmpty()) {
                                        Text(
                                            text = "Key Takeaways",
                                            color = palette.textPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        sum.keyTakeaways.forEach { t ->
                                            Text(text = "• $t", color = palette.textSecondary, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(32.dp)) }
        }
    }
}
