package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.MainUiState
import com.devtube.app.data.VideoItemDto
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.components.VideoStudioCard
import com.devtube.app.ui.theme.LocalStudioPalette

@Composable
fun SearchAndAiScreen(
    uiState: MainUiState,
    allVideos: List<VideoItemDto>,
    onSearch: (String) -> Unit,
    onPasteAndPlay: (String) -> Unit,
    onCurateAi: (String, String, String) -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit,
    onToggleSave: (VideoItemDto) -> Unit,
    onToggleLike: (VideoItemDto) -> Unit
) {
    val palette = LocalStudioPalette.current
    var mode by remember { mutableStateOf("search") } // "search" or "ai"
    var queryInput by remember { mutableStateOf(uiState.searchQuery) }
    var pasteUrlInput by remember { mutableStateOf("") }

    // AI Curator form state
    var roleInput by remember { mutableStateOf("AI & Agentic Systems Engineer") }
    var levelInput by remember { mutableStateOf("Intermediate") }
    var goalInput by remember { mutableStateOf("Master LangGraph, RAG, and production FastAPI microservices") }

    val videoById = remember(allVideos) { allVideos.associateBy { it.videoId } }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Segmented Toolbar: Live YouTube Search vs Groq AI Curator
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioPill(
                    label = "Live YouTube & URL",
                    selected = mode == "search",
                    onClick = { mode = "search" }
                )
                StudioPill(
                    label = "Groq AI Curator",
                    selected = mode == "ai",
                    onClick = { mode = "ai" }
                )
            }
        }

        if (mode == "search") {
            // Direct YouTube URL / 11-char ID Quick Stream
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
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Link,
                                contentDescription = null,
                                tint = palette.azure,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = "Universal YouTube Resolver (800M+ Videos)",
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            OutlinedTextField(
                                value = pasteUrlInput,
                                onValueChange = { pasteUrlInput = it },
                                placeholder = { Text("Paste youtube.com / youtu.be / shorts / ID", fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = palette.azure,
                                    unfocusedBorderColor = palette.hairline,
                                    focusedTextColor = palette.textPrimary,
                                    unfocusedTextColor = palette.textPrimary
                                )
                            )
                            Button(
                                onClick = {
                                    if (pasteUrlInput.isNotBlank()) {
                                        onPasteAndPlay(pasteUrlInput)
                                        pasteUrlInput = ""
                                    }
                                },
                                shape = RoundedCornerShape(6.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                            ) {
                                Icon(Icons.Outlined.PlayArrow, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Stream", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }

            // Live YouTube Search Bar
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = queryInput,
                        onValueChange = { queryInput = it },
                        placeholder = { Text("Search live YouTube (e.g., Kubernetes, Rust, LangGraph)", fontSize = 12.sp) },
                        leadingIcon = { Icon(Icons.Outlined.Search, null, tint = palette.textSecondary) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { onSearch(queryInput) }),
                        modifier = Modifier.weight(1f),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = palette.azure,
                            unfocusedBorderColor = palette.hairline,
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary
                        )
                    )
                    Button(
                        onClick = { onSearch(queryInput) },
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                    ) {
                        Text("Search", fontSize = 12.sp)
                    }
                }
            }

            // Quick Topic Search Chips
            item {
                val quickTopics = listOf("LangGraph Agents", "System Design", "Rust Async", "Kotlin Jetpack Compose", "Kubernetes SRE")
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(quickTopics) { topic ->
                        StudioPill(
                            label = topic,
                            selected = queryInput.equals(topic, ignoreCase = true),
                            onClick = {
                                queryInput = topic
                                onSearch(topic)
                            }
                        )
                    }
                }
            }

            if (uiState.isSearching) {
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            color = palette.azure,
                            strokeWidth = 2.dp
                        )
                        Spacer(Modifier.width(10.dp))
                        Text("Searching live YouTube catalog...", color = palette.textSecondary, fontSize = 13.sp)
                    }
                }
            }

            items(uiState.searchResults, key = { it.videoId }) { video ->
                VideoStudioCard(
                    video = video,
                    onPlay = { onPlayVideo(video) },
                    onToggleSave = { onToggleSave(video) },
                    onToggleLike = { onToggleLike(video) }
                )
            }
        } else {
            // Groq AI Career Curriculum Curation
            item {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, palette.hairline)
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(Icons.Outlined.AutoAwesome, null, tint = palette.azure, modifier = Modifier.size(18.dp))
                            Text(
                                text = "Groq AI Curriculum Engine (qwen3.8-27b)",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }

                        OutlinedTextField(
                            value = roleInput,
                            onValueChange = { roleInput = it },
                            label = { Text("Target Developer Role", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )

                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("Beginner", "Intermediate", "Senior").forEach { lvl ->
                                StudioPill(
                                    label = lvl,
                                    selected = levelInput == lvl,
                                    onClick = { levelInput = lvl }
                                )
                            }
                        }

                        OutlinedTextField(
                            value = goalInput,
                            onValueChange = { goalInput = it },
                            label = { Text("Learning Goal / Tech Stack", fontSize = 11.sp) },
                            maxLines = 2,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )

                        Button(
                            onClick = { onCurateAi(roleInput, levelInput, goalInput) },
                            enabled = !uiState.isCuratingAi,
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (uiState.isCuratingAi) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp
                                )
                                Spacer(Modifier.width(8.dp))
                            }
                            Text("Generate AI Curriculum", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            val groq = uiState.groqResult
            if (groq != null && groq.recommendations.isNotEmpty()) {
                item {
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = palette.elevated,
                        border = BorderStroke(1.dp, palette.hairline)
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = groq.personaSummary.ifBlank { "Curated Developer Curriculum" },
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "Engine: ${groq.engine} · Skills: ${groq.topRoleSkills.joinToString(", ")}",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                    }
                }

                items(groq.recommendations, key = { "${it.rank}_${it.videoId}" }) { rec ->
                    val vid = videoById[rec.videoId]
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = palette.surface,
                        border = BorderStroke(1.dp, palette.hairline)
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = rec.curriculumStep.ifBlank { "Step ${rec.rank}" },
                                    color = palette.azure,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "${rec.relevanceScore}% match · ${rec.badge}",
                                    color = palette.liveGreen,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                            Text(
                                text = vid?.title ?: "Tutorial (${rec.videoId})",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = rec.reason,
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                            Button(
                                onClick = {
                                    if (vid != null) onPlayVideo(vid) else onPasteAndPlay(rec.videoId)
                                },
                                shape = RoundedCornerShape(6.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                            ) {
                                Icon(Icons.Outlined.PlayArrow, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Play Step ${rec.rank}", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(modifier = Modifier.height(64.dp)) }
    }
}
