package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.devtube.app.MainUiState
import com.devtube.app.data.BlockRuleDto
import com.devtube.app.data.BlockRuleMatcher
import com.devtube.app.data.RoleTrackFilter
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.WatchProgressDto
import com.devtube.app.ui.components.StudioBadge
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.components.VideoStudioCard
import com.devtube.app.ui.components.formatDurationSeconds
import com.devtube.app.ui.theme.LocalStudioPalette

@Composable
fun ExploreScreen(
    uiState: MainUiState,
    videos: List<VideoItemDto>,
    watchHistory: List<WatchProgressDto>,
    blockRules: List<BlockRuleDto> = emptyList(),
    onSelectDomain: (String) -> Unit,
    onSelectCategory: (Int?) -> Unit,
    onSelectRoleTrack: (RoleTrackFilter) -> Unit,
    onRefreshLiveUploads: () -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit,
    onToggleSave: (VideoItemDto) -> Unit,
    onToggleLike: (VideoItemDto) -> Unit
) {
    val palette = LocalStudioPalette.current
    val progressByVid = remember(watchHistory) {
        watchHistory.associate { it.videoId to it.progressPercent }
    }

    val unblockedVideos = remember(videos, blockRules) {
        BlockRuleMatcher.filterVideos(videos, blockRules)
    }

    val unblockedLiveUploads = remember(uiState.liveUploads, blockRules) {
        BlockRuleMatcher.filterVideos(uiState.liveUploads, blockRules)
    }

    val hiddenCount = (videos.size - unblockedVideos.size) + (uiState.liveUploads.size - unblockedLiveUploads.size)

    val categoriesForDomain = remember(uiState.categories, uiState.selectedDomainName) {
        if (uiState.selectedDomainName == "All") {
            uiState.categories.take(18)
        } else {
            uiState.categories.filter { it.domainName.equals(uiState.selectedDomainName, ignoreCase = true) }
        }
    }

    val filteredVideos = remember(
        unblockedVideos,
        uiState.selectedDomainName,
        uiState.selectedCategoryId,
        uiState.selectedRoleTrack
    ) {
        unblockedVideos.filter { v ->
            val domainOk = uiState.selectedDomainName == "All" ||
                v.domain.equals(uiState.selectedDomainName, ignoreCase = true)
            val catOk = uiState.selectedCategoryId == null ||
                v.subcategoryId == uiState.selectedCategoryId
            val roleOk = when (uiState.selectedRoleTrack) {
                RoleTrackFilter.ALL -> true
                RoleTrackFilter.SOFTWARE -> v.domain in setOf(
                    "Programming Languages", "Software Engineering Practice", "Security & Data"
                )
                RoleTrackFilter.BACKEND -> v.domain in setOf(
                    "Cloud & DevOps", "Security & Data", "Web Development"
                )
                RoleTrackFilter.FRONTEND -> v.domain in setOf(
                    "Web Development", "UX & Practice", "Mobile Development"
                )
                RoleTrackFilter.AGENTS -> v.domain == "AI & Machine Learning" ||
                    v.title.contains("agent", ignoreCase = true) ||
                    v.title.contains("llm", ignoreCase = true)
            }
            domainOk && catOk && roleOk
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Role Track Pills
        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(RoleTrackFilter.entries) { track ->
                    StudioPill(
                        label = track.label,
                        selected = uiState.selectedRoleTrack == track,
                        onClick = { onSelectRoleTrack(track) }
                    )
                }
            }
        }

        // 8 Tech Domains Filter Bar
        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Tech Domains (8 Domains · 57 Categories)",
                        color = palette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                    if (hiddenCount > 0) {
                        StudioBadge(label = "$hiddenCount filtered", color = palette.streakAmber)
                    }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item {
                        StudioPill(
                            label = "All Domains",
                            selected = uiState.selectedDomainName == "All",
                            onClick = { onSelectDomain("All") }
                        )
                    }
                    items(uiState.domains, key = { it.id }) { dom ->
                        StudioPill(
                            label = dom.name,
                            selected = uiState.selectedDomainName == dom.name,
                            onClick = { onSelectDomain(dom.name) }
                        )
                    }
                }
            }
        }

        // Category Drilldown Chips
        if (categoriesForDomain.isNotEmpty()) {
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    item {
                        StudioPill(
                            label = "All Topics",
                            selected = uiState.selectedCategoryId == null,
                            onClick = { onSelectCategory(null) }
                        )
                    }
                    items(categoriesForDomain, key = { it.id }) { cat ->
                        StudioPill(
                            label = cat.name,
                            selected = uiState.selectedCategoryId == cat.id,
                            onClick = {
                                onSelectCategory(
                                    if (uiState.selectedCategoryId == cat.id) null else cat.id
                                )
                            }
                        )
                    }
                }
            }
        }

        // Continue Watching Strip
        val inProgress = watchHistory.filter { !it.completed && it.progressPercent in 3..95 }.take(8)
        if (inProgress.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Continue Watching",
                        color = palette.textPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(inProgress, key = { it.videoId }) { wp ->
                            Surface(
                                modifier = Modifier
                                    .width(210.dp)
                                    .clickable {
                                        onPlayVideo(
                                            VideoItemDto(
                                                id = "hist-${wp.videoId}",
                                                videoId = wp.videoId,
                                                title = wp.title,
                                                channel = wp.channel,
                                                domain = wp.domain,
                                                category = wp.category,
                                                duration = wp.duration,
                                                thumbnailUrl = wp.thumbnailUrl
                                            )
                                        )
                                    },
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Column {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .aspectRatio(16f / 9f)
                                            .background(Color.Black)
                                    ) {
                                        AsyncImage(
                                            model = wp.thumbnailUrl,
                                            contentDescription = wp.title,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                        LinearProgressIndicator(
                                            progress = { (wp.progressPercent / 100f).coerceIn(0f, 1f) },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(3.dp)
                                                .align(Alignment.BottomCenter),
                                            color = palette.azure,
                                            trackColor = Color(0x55000000)
                                        )
                                    }
                                    Column(modifier = Modifier.padding(8.dp)) {
                                        Text(
                                            text = wp.title,
                                            color = palette.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${wp.progressPercent}% watched · ${wp.channel}",
                                            color = palette.textSecondary,
                                            fontSize = 11.sp,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Live Real-Time Creator Uploads Strip
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(palette.liveGreen)
                    )
                    Text(
                        text = "Live Creator Uploads (${unblockedLiveUploads.size})",
                        color = palette.textPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                IconButton(
                    onClick = onRefreshLiveUploads,
                    modifier = Modifier.size(30.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Refresh,
                        contentDescription = "Refresh live uploads",
                        tint = palette.textSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
        }

        if (unblockedLiveUploads.isNotEmpty()) {
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(unblockedLiveUploads.take(12), key = { it.videoId }) { up ->
                        Surface(
                            modifier = Modifier
                                .width(220.dp)
                                .clickable { onPlayVideo(up) },
                            shape = RoundedCornerShape(8.dp),
                            color = palette.surface,
                            border = BorderStroke(1.dp, palette.hairline)
                        ) {
                            Column {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .aspectRatio(16f / 9f)
                                        .background(Color.Black)
                                ) {
                                    AsyncImage(
                                        model = up.thumbnailUrl,
                                        contentDescription = up.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopStart)
                                            .padding(6.dp)
                                            .clip(RoundedCornerShape(4.dp))
                                            .background(Color(0xCC0D0D0F))
                                            .padding(horizontal = 6.dp, vertical = 2.dp)
                                    ) {
                                        Text(
                                            text = "LIVE FEED",
                                            color = palette.liveGreen,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(6.dp)
                                            .clip(RoundedCornerShape(4.dp))
                                            .background(Color(0xCC0D0D0F))
                                            .padding(horizontal = 5.dp, vertical = 2.dp)
                                    ) {
                                        Text(
                                            text = formatDurationSeconds(up.duration),
                                            color = Color.White,
                                            fontSize = 10.sp
                                        )
                                    }
                                }
                                Column(modifier = Modifier.padding(8.dp)) {
                                    Text(
                                        text = up.title,
                                        color = palette.textPrimary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = up.channel,
                                        color = palette.textSecondary,
                                        fontSize = 11.sp,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Main Curated + Synced Catalog Header
        item {
            Text(
                text = "Developer Catalog (${filteredVideos.size} videos)",
                color = palette.textPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold
            )
        }

        items(filteredVideos.take(80), key = { it.videoId }) { video ->
            VideoStudioCard(
                video = video,
                progressPercent = progressByVid[video.videoId] ?: 0,
                onPlay = { onPlayVideo(video) },
                onToggleSave = { onToggleSave(video) },
                onToggleLike = { onToggleLike(video) }
            )
        }

        item { Spacer(modifier = Modifier.height(64.dp)) }
    }
}
