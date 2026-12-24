package com.devtube.app.ui.screens

import android.content.Intent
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.LibraryAdd
import androidx.compose.material.icons.outlined.PictureInPictureAlt
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.ThumbUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.MainUiState
import com.devtube.app.data.CodeSnippetExtractor
import com.devtube.app.data.PlayerEngineMode
import com.devtube.app.data.StudyQueueItemDto
import com.devtube.app.data.VideoDiscussionCommentDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.VideoNoteVaultDto
import com.devtube.app.player.DevTubePlayerController
import com.devtube.app.player.DevTubeVideoSurface
import com.devtube.app.player.PlayerUiState
import com.devtube.app.ui.components.CodeSnippetBox
import com.devtube.app.ui.components.StudioBadge
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.components.VideoStudioCard
import com.devtube.app.ui.components.formatDurationSeconds
import com.devtube.app.ui.components.formatRelativeAge
import com.devtube.app.ui.theme.LocalStudioPalette
import kotlinx.coroutines.delay

@Composable
fun WatchPlayerSheet(
    playerState: PlayerUiState,
    uiState: MainUiState,
    currentNote: VideoNoteVaultDto?,
    comments: List<VideoDiscussionCommentDto>,
    studyQueue: List<StudyQueueItemDto>,
    onEnterPip: () -> Unit,
    onMinimize: () -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit,
    onToggleSave: (VideoItemDto) -> Unit,
    onToggleLike: (VideoItemDto) -> Unit,
    onGenerateAiSummary: (VideoItemDto) -> Unit,
    onSaveVideoNote: (VideoItemDto, String) -> Unit,
    onAddTimestampBookmark: (VideoItemDto, Int, String, String?) -> Unit,
    onDeleteTimestampBookmark: (String, String) -> Unit,
    onExportVideoNoteMarkdown: (VideoNoteVaultDto) -> String,
    onPostComment: (String, String, Int?, String?, Boolean) -> Unit,
    onToggleUpvoteComment: (String) -> Unit,
    onAddToStudyQueue: (VideoItemDto, Boolean) -> Unit,
    onRemoveFromStudyQueue: (String) -> Unit,
    onMoveStudyQueueItem: (String, Boolean) -> Unit,
    onClearStudyQueue: () -> Unit,
    onPlayQueueItem: (StudyQueueItemDto) -> Unit
) {
    val video = playerState.activeVideo ?: return
    val palette = LocalStudioPalette.current
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current

    var subTab by remember { mutableStateOf("next") } // next, chapters, qa, notes, queue, ai

    // Q&A composer state
    var commentDraft by remember(video.videoId) { mutableStateOf("") }
    var commentCodeDraft by remember(video.videoId) { mutableStateOf("") }
    var commentAttachedTs by remember(video.videoId) { mutableStateOf<Int?>(null) }
    var showCommentCodeField by remember(video.videoId) { mutableStateOf(false) }

    // Notes & Code state (auto-saved per videoId)
    var noteDraft by remember(video.videoId) { mutableStateOf("") }
    var noteHydratedForVideo by remember(video.videoId) { mutableStateOf<String?>(null) }
    var bookmarkNoteDraft by remember(video.videoId) { mutableStateOf("") }
    var bookmarkCodeDraft by remember(video.videoId) { mutableStateOf("") }
    var copiedMarkdown by remember(video.videoId) { mutableStateOf(false) }

    LaunchedEffect(video.videoId, currentNote?.videoId, currentNote?.content) {
        if (noteHydratedForVideo != video.videoId && currentNote != null && currentNote.videoId == video.videoId) {
            noteDraft = currentNote.content
            noteHydratedForVideo = video.videoId
        }
    }

    LaunchedEffect(video.videoId, noteDraft) {
        val persisted = if (currentNote?.videoId == video.videoId) currentNote.content else ""
        if (noteHydratedForVideo == video.videoId && noteDraft != persisted) {
            delay(450)
            onSaveVideoNote(video, noteDraft)
        }
    }

    LaunchedEffect(copiedMarkdown) {
        if (copiedMarkdown) {
            delay(1800)
            copiedMarkdown = false
        }
    }

    val extractedNoteSnippets = remember(noteDraft, currentNote?.bookmarks) {
        val fromMarkdown = CodeSnippetExtractor.extractSnippets(noteDraft)
        val fromBookmarks = currentNote?.bookmarks?.mapNotNull { it.codeSnippet?.takeIf { s -> s.isNotBlank() } }.orEmpty()
        (fromMarkdown + fromBookmarks).distinct()
    }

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
                            text = "${video.channel} · ${video.category} · ${CodeSnippetExtractor.formatTimestamp(playerState.currentTimeSec.toInt())}",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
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
                        IconButton(onClick = { onAddToStudyQueue(video, false) }, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = Icons.Outlined.LibraryAdd,
                                contentDescription = "Add to Study Queue",
                                tint = palette.azure,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        IconButton(onClick = onEnterPip, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = Icons.Outlined.PictureInPictureAlt,
                                contentDescription = "Picture-in-Picture",
                                tint = palette.azure,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                        IconButton(onClick = onMinimize, modifier = Modifier.size(32.dp)) {
                            Icon(
                                imageVector = Icons.Outlined.KeyboardArrowDown,
                                contentDescription = "Minimize",
                                tint = palette.textSecondary,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                }

                // Engine Mode + Speed Strip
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

                // Scrollable Sub-Tab Strip
                val subTabs = listOf(
                    "next" to "Up Next",
                    "chapters" to "Chapters",
                    "qa" to "Q&A (${comments.size})",
                    "notes" to "Notes & Code",
                    "queue" to "Queue (${studyQueue.size})",
                    "ai" to "AI Notes"
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(subTabs) { (id, label) ->
                        StudioPill(
                            label = label,
                            selected = subTab == id,
                            onClick = { subTab = id }
                        )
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
                    items(uiState.relatedVideos.distinctBy { it.videoId }, key = { it.videoId }) { rel ->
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

                "qa" -> {
                    // Comment Composer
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
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Developer Q&A & Timestamp Notes",
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    if (uiState.isLoadingComments) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(14.dp),
                                            color = palette.azure,
                                            strokeWidth = 2.dp
                                        )
                                    }
                                }

                                OutlinedTextField(
                                    value = commentDraft,
                                    onValueChange = { commentDraft = it },
                                    placeholder = { Text("Ask a question or share insight (include 02:15 to link timestamp)...", fontSize = 12.sp) },
                                    minLines = 2,
                                    maxLines = 4,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = palette.azure,
                                        unfocusedBorderColor = palette.hairline,
                                        focusedTextColor = palette.textPrimary,
                                        unfocusedTextColor = palette.textPrimary
                                    )
                                )

                                if (showCommentCodeField) {
                                    OutlinedTextField(
                                        value = commentCodeDraft,
                                        onValueChange = { commentCodeDraft = it },
                                        placeholder = { Text("Optional code snippet...", fontSize = 11.sp) },
                                        minLines = 2,
                                        maxLines = 4,
                                        modifier = Modifier.fillMaxWidth(),
                                        colors = OutlinedTextFieldDefaults.colors(
                                            focusedBorderColor = palette.azure,
                                            unfocusedBorderColor = palette.hairline,
                                            focusedTextColor = palette.textPrimary,
                                            unfocusedTextColor = palette.textPrimary
                                        )
                                    )
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        val nowSec = playerState.currentTimeSec.toInt().coerceAtLeast(0)
                                        val formattedNow = CodeSnippetExtractor.formatTimestamp(nowSec)
                                        OutlinedButton(
                                            onClick = {
                                                commentAttachedTs = nowSec
                                                if (!commentDraft.contains(formattedNow)) {
                                                    commentDraft = if (commentDraft.isBlank()) {
                                                        "[$formattedNow] "
                                                    } else {
                                                        "$commentDraft [$formattedNow]"
                                                    }
                                                }
                                            },
                                            shape = RoundedCornerShape(6.dp),
                                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                            modifier = Modifier.height(32.dp)
                                        ) {
                                            Icon(Icons.Outlined.Schedule, null, modifier = Modifier.size(13.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("Insert [$formattedNow]", fontSize = 11.sp)
                                        }
                                        OutlinedButton(
                                            onClick = { showCommentCodeField = !showCommentCodeField },
                                            shape = RoundedCornerShape(6.dp),
                                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                            modifier = Modifier.height(32.dp)
                                        ) {
                                            Text(if (showCommentCodeField) "Hide Code" else "+ Code", fontSize = 11.sp)
                                        }
                                    }

                                    Button(
                                        onClick = {
                                            val clean = commentDraft.trim()
                                            if (clean.isNotEmpty()) {
                                                val ts = commentAttachedTs ?: CodeSnippetExtractor.extractTimestampSeconds(clean)
                                                onPostComment(
                                                    video.videoId,
                                                    clean,
                                                    ts,
                                                    commentCodeDraft.takeIf { it.isNotBlank() },
                                                    false
                                                )
                                                commentDraft = ""
                                                commentCodeDraft = ""
                                                commentAttachedTs = null
                                                showCommentCodeField = false
                                            }
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = palette.azure,
                                            contentColor = Color.White
                                        ),
                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                        modifier = Modifier.height(32.dp)
                                    ) {
                                        Text("Post", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }

                    if (comments.isEmpty()) {
                        item {
                            Text(
                                text = "No comments yet. Drop the first timestamped question or engineering note!",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    } else {
                        items(comments.distinctBy { it.id }, key = { it.id }) { comment ->
                            val resolvedTs = comment.timestampSeconds
                                ?: CodeSnippetExtractor.extractTimestampSeconds(comment.text)
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "${comment.authorName} (${comment.authorHandle})",
                                                color = palette.textPrimary,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                            if (comment.authorRole.isNotBlank()) {
                                                Text(
                                                    text = comment.authorRole,
                                                    color = palette.azure,
                                                    fontSize = 10.sp
                                                )
                                            }
                                        }
                                        Text(
                                            text = formatRelativeAge(comment.createdAt),
                                            color = palette.textSecondary,
                                            fontSize = 10.sp
                                        )
                                    }

                                    Text(
                                        text = comment.text,
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        lineHeight = 18.sp
                                    )

                                    if (!comment.codeSnippet.isNullOrBlank()) {
                                        CodeSnippetBox(
                                            code = comment.codeSnippet,
                                            label = "Q&A Code"
                                        )
                                    }

                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (resolvedTs != null) {
                                            val tsText = CodeSnippetExtractor.formatTimestamp(resolvedTs)
                                            Surface(
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(4.dp))
                                                    .clickable { DevTubePlayerController.seekTo(resolvedTs.toDouble()) },
                                                shape = RoundedCornerShape(4.dp),
                                                color = palette.azure.copy(alpha = 0.12f),
                                                border = BorderStroke(1.dp, palette.azure.copy(alpha = 0.35f))
                                            ) {
                                                Text(
                                                    text = "Seek [$tsText]",
                                                    color = palette.azure,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    fontFamily = FontFamily.Monospace,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                )
                                            }
                                        } else {
                                            Spacer(Modifier.width(1.dp))
                                        }

                                        Surface(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .clickable { onToggleUpvoteComment(comment.id) },
                                            shape = RoundedCornerShape(6.dp),
                                            color = if (comment.isUpvoted) palette.azure.copy(alpha = 0.14f) else palette.elevated,
                                            border = BorderStroke(
                                                1.dp,
                                                if (comment.isUpvoted) palette.azure else palette.hairline
                                            )
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                                            ) {
                                                Icon(
                                                    imageVector = if (comment.isUpvoted) Icons.Filled.ThumbUp else Icons.Outlined.ThumbUp,
                                                    contentDescription = "Upvote",
                                                    tint = if (comment.isUpvoted) palette.azure else palette.textSecondary,
                                                    modifier = Modifier.size(13.dp)
                                                )
                                                Text(
                                                    text = "${comment.upvotes}",
                                                    color = if (comment.isUpvoted) palette.azure else palette.textPrimary,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                "notes" -> {
                    // Markdown Scratchpad (Auto-saved)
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
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Markdown Notes (Auto-Saved)",
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    StudioBadge(label = "Local Vault", color = palette.liveGreen)
                                }

                                OutlinedTextField(
                                    value = noteDraft,
                                    onValueChange = {
                                        noteHydratedForVideo = video.videoId
                                        noteDraft = it
                                    },
                                    placeholder = {
                                        Text(
                                            "Write Markdown notes & ```code``` blocks. Auto-saved per video...",
                                            fontSize = 12.sp
                                        )
                                    },
                                    minLines = 5,
                                    maxLines = 10,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = palette.azure,
                                        unfocusedBorderColor = palette.hairline,
                                        focusedTextColor = palette.textPrimary,
                                        unfocusedTextColor = palette.textPrimary
                                    )
                                )

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    val docForExport = (currentNote ?: VideoNoteVaultDto(
                                        videoId = video.videoId,
                                        videoTitle = video.title,
                                        channel = video.channel,
                                        updatedAt = System.currentTimeMillis()
                                    )).copy(content = noteDraft)
                                    val md = onExportVideoNoteMarkdown(docForExport)

                                    OutlinedButton(
                                        onClick = {
                                            clipboard.setText(AnnotatedString(md))
                                            copiedMarkdown = true
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Icon(
                                            imageVector = if (copiedMarkdown) Icons.Outlined.Check else Icons.Outlined.ContentCopy,
                                            contentDescription = null,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Spacer(Modifier.width(5.dp))
                                        Text(
                                            text = if (copiedMarkdown) "Copied .md" else "Copy .md",
                                            fontSize = 12.sp
                                        )
                                    }

                                    Button(
                                        onClick = {
                                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_SUBJECT, "DevTube Notes: ${video.title}")
                                                putExtra(Intent.EXTRA_TEXT, md)
                                            }
                                            runCatching {
                                                context.startActivity(
                                                    Intent.createChooser(shareIntent, "Export Markdown Notes")
                                                )
                                            }
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = palette.azure,
                                            contentColor = Color.White
                                        ),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Icon(Icons.Outlined.Share, null, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text("Export .md", fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }

                    // Timestamped Bookmark Capture
                    item {
                        val nowSec = playerState.currentTimeSec.toInt().coerceAtLeast(0)
                        val formattedNow = CodeSnippetExtractor.formatTimestamp(nowSec)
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
                                    text = "Capture Timestamp Bookmark [$formattedNow]",
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                OutlinedTextField(
                                    value = bookmarkNoteDraft,
                                    onValueChange = { bookmarkNoteDraft = it },
                                    placeholder = { Text("Takeaway at $formattedNow...", fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = palette.azure,
                                        unfocusedBorderColor = palette.hairline,
                                        focusedTextColor = palette.textPrimary,
                                        unfocusedTextColor = palette.textPrimary
                                    )
                                )
                                OutlinedTextField(
                                    value = bookmarkCodeDraft,
                                    onValueChange = { bookmarkCodeDraft = it },
                                    placeholder = { Text("Optional code snippet at $formattedNow...", fontSize = 11.sp) },
                                    minLines = 2,
                                    maxLines = 4,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = palette.azure,
                                        unfocusedBorderColor = palette.hairline,
                                        focusedTextColor = palette.textPrimary,
                                        unfocusedTextColor = palette.textPrimary
                                    )
                                )
                                Button(
                                    onClick = {
                                        onAddTimestampBookmark(
                                            video,
                                            nowSec,
                                            bookmarkNoteDraft.ifBlank { "Bookmark at $formattedNow" },
                                            bookmarkCodeDraft.takeIf { it.isNotBlank() }
                                        )
                                        bookmarkNoteDraft = ""
                                        bookmarkCodeDraft = ""
                                    },
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = palette.azure,
                                        contentColor = Color.White
                                    ),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(Icons.Outlined.Add, null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text("Bookmark Current Time ($formattedNow)", fontSize = 12.sp)
                                }
                            }
                        }
                    }

                    // Saved Bookmarks List
                    val bookmarks = currentNote?.bookmarks.orEmpty()
                    if (bookmarks.isNotEmpty()) {
                        item {
                            Text(
                                text = "Timestamp Bookmarks (${bookmarks.size})",
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        items(bookmarks.distinctBy { it.id }, key = { it.id }) { bm ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Surface(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(4.dp))
                                                .clickable { DevTubePlayerController.seekTo(bm.timestamp.toDouble()) },
                                            shape = RoundedCornerShape(4.dp),
                                            color = palette.azure.copy(alpha = 0.14f),
                                            border = BorderStroke(1.dp, palette.azure.copy(alpha = 0.35f))
                                        ) {
                                            Text(
                                                text = "[${bm.formattedTime}]",
                                                color = palette.azure,
                                                fontSize = 11.sp,
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                                            )
                                        }
                                        IconButton(
                                            onClick = { onDeleteTimestampBookmark(video.videoId, bm.id) },
                                            modifier = Modifier.size(28.dp)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.DeleteOutline,
                                                contentDescription = "Delete bookmark",
                                                tint = palette.textSecondary,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    }
                                    Text(
                                        text = bm.text,
                                        color = palette.textPrimary,
                                        fontSize = 13.sp
                                    )
                                    if (!bm.codeSnippet.isNullOrBlank()) {
                                        CodeSnippetBox(
                                            code = bm.codeSnippet,
                                            label = "Bookmark Code [${bm.formattedTime}]"
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Extracted Code Snippets Section
                    if (extractedNoteSnippets.isNotEmpty()) {
                        item {
                            Text(
                                text = "Extracted Code Snippets (${extractedNoteSnippets.size})",
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        itemsIndexed(extractedNoteSnippets) { idx, snippet ->
                            CodeSnippetBox(
                                code = snippet,
                                label = "Extracted Snippet #${idx + 1}"
                            )
                        }
                    }
                }

                "queue" -> {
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
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Study Queue (${studyQueue.size})",
                                        color = palette.textPrimary,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    if (studyQueue.isNotEmpty()) {
                                        TextButton(onClick = onClearStudyQueue) {
                                            Text("Clear Queue", color = palette.errorRed, fontSize = 11.sp)
                                        }
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(
                                        onClick = { onAddToStudyQueue(video, false) },
                                        shape = RoundedCornerShape(6.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = palette.azure,
                                            contentColor = Color.White
                                        ),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text("Add Current", fontSize = 12.sp)
                                    }
                                    OutlinedButton(
                                        onClick = { onAddToStudyQueue(video, true) },
                                        shape = RoundedCornerShape(6.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text("Play Next", fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }

                    if (studyQueue.isEmpty()) {
                        item {
                            Text(
                                text = "Your Study Queue is empty. Add lectures to build an uninterrupted study playlist.",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    } else {
                        val distinctQueue = studyQueue.distinctBy { it.videoId }
                        itemsIndexed(distinctQueue, key = { _, item -> item.videoId }) { idx, item ->
                            val isCurrent = item.videoId == video.videoId
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(
                                    1.dp,
                                    if (isCurrent) palette.azure else palette.hairline
                                )
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = "${idx + 1}.",
                                        color = if (isCurrent) palette.azure else palette.textSecondary,
                                        fontSize = 12.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.title,
                                            color = palette.textPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${item.channel} · ${formatDurationSeconds(item.duration)}",
                                            color = palette.textSecondary,
                                            fontSize = 11.sp,
                                            maxLines = 1
                                        )
                                    }
                                    IconButton(
                                        onClick = { onMoveStudyQueueItem(item.videoId, true) },
                                        enabled = idx > 0,
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.ArrowUpward,
                                            contentDescription = "Move up",
                                            tint = if (idx > 0) palette.textPrimary else palette.textSecondary.copy(alpha = 0.35f),
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                    IconButton(
                                        onClick = { onMoveStudyQueueItem(item.videoId, false) },
                                        enabled = idx < distinctQueue.lastIndex,
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.ArrowDownward,
                                            contentDescription = "Move down",
                                            tint = if (idx < distinctQueue.lastIndex) palette.textPrimary else palette.textSecondary.copy(alpha = 0.35f),
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                    IconButton(
                                        onClick = { onPlayQueueItem(item) },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.PlayArrow,
                                            contentDescription = "Play in App",
                                            tint = palette.azure,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    IconButton(
                                        onClick = { onRemoveFromStudyQueue(item.videoId) },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.DeleteOutline,
                                            contentDescription = "Remove from Queue",
                                            tint = palette.errorRed,
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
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

                        val aiSnippets = (sum.codeSnippets +
                            CodeSnippetExtractor.extractSnippets(
                                sum.overview + "\n" + sum.keyTakeaways.joinToString("\n")
                            )).filter { it.isNotBlank() }.distinct()
                        if (aiSnippets.isNotEmpty()) {
                            item {
                                Text(
                                    text = "Extracted AI Code Snippets (${aiSnippets.size})",
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            itemsIndexed(aiSnippets) { idx, snippet ->
                                CodeSnippetBox(
                                    code = snippet,
                                    label = "AI Code #${idx + 1}"
                                )
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(32.dp)) }
        }
    }
}
