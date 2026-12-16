package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.devtube.app.MainUiState
import com.devtube.app.data.CreatorChannelDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.ui.components.VideoStudioCard
import com.devtube.app.ui.theme.LocalStudioPalette

@Composable
fun CreatorsScreen(
    uiState: MainUiState,
    onOpenChannel: (CreatorChannelDto) -> Unit,
    onCloseChannel: () -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit,
    onToggleSave: (VideoItemDto) -> Unit,
    onToggleLike: (VideoItemDto) -> Unit
) {
    val palette = LocalStudioPalette.current
    var filterQuery by remember { mutableStateOf("") }

    val selectedChannel = uiState.selectedChannel
    if (selectedChannel != null) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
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
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            IconButton(
                                onClick = onCloseChannel,
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                    contentDescription = "Back",
                                    tint = palette.textPrimary
                                )
                            }
                            AsyncImage(
                                model = selectedChannel.avatarUrl,
                                contentDescription = selectedChannel.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(CircleShape)
                                    .background(palette.elevated)
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = selectedChannel.name,
                                    color = palette.textPrimary,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "${selectedChannel.handle} · ${selectedChannel.subscriberCount}",
                                    color = palette.textSecondary,
                                    fontSize = 12.sp
                                )
                            }
                        }
                        if (selectedChannel.description.isNotBlank()) {
                            Text(
                                text = selectedChannel.description,
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            if (uiState.isLoadingChannel) {
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), color = palette.azure, strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("Fetching latest uploads...", color = palette.textSecondary, fontSize = 12.sp)
                    }
                }
            }

            items(uiState.channelVideos, key = { it.videoId }) { video ->
                VideoStudioCard(
                    video = video,
                    onPlay = { onPlayVideo(video) },
                    onToggleSave = { onToggleSave(video) },
                    onToggleLike = { onToggleLike(video) }
                )
            }

            item { Spacer(Modifier.height(64.dp)) }
        }
        return
    }

    val filtered = remember(uiState.channels, filterQuery) {
        val q = filterQuery.trim().lowercase()
        if (q.isEmpty()) uiState.channels
        else uiState.channels.filter {
            it.name.lowercase().contains(q) ||
                it.domain.lowercase().contains(q) ||
                it.category.lowercase().contains(q) ||
                it.tags.any { t -> t.lowercase().contains(q) }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            OutlinedTextField(
                value = filterQuery,
                onValueChange = { filterQuery = it },
                placeholder = { Text("Filter ${uiState.channels.size} developer creators...", fontSize = 12.sp) },
                leadingIcon = { Icon(Icons.Outlined.Search, null, tint = palette.textSecondary) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = palette.azure,
                    unfocusedBorderColor = palette.hairline,
                    focusedTextColor = palette.textPrimary,
                    unfocusedTextColor = palette.textPrimary
                )
            )
        }

        items(filtered, key = { it.id }) { ch ->
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenChannel(ch) },
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    AsyncImage(
                        model = ch.avatarUrl,
                        contentDescription = ch.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(46.dp)
                            .clip(CircleShape)
                            .background(palette.elevated)
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = ch.name,
                            color = palette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${ch.domain} · ${ch.subscriberCount.ifBlank { ch.handle }}",
                            color = palette.azure,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (ch.description.isNotBlank()) {
                            Text(
                                text = ch.description,
                                color = palette.textSecondary,
                                fontSize = 12.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(64.dp)) }
    }
}
