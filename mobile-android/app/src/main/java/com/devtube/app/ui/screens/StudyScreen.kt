package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.data.FlashcardDto
import com.devtube.app.data.RoadmapDto
import com.devtube.app.data.StudyStreakDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.theme.LocalStudioPalette

@Composable
fun StudyScreen(
    roadmaps: List<RoadmapDto>,
    flashcards: List<FlashcardDto>,
    studyStreak: StudyStreakDto,
    onToggleRoadmapStep: (RoadmapDto, String) -> Unit,
    onReviewFlashcard: (FlashcardDto, String) -> Unit,
    onPlayVideo: (VideoItemDto) -> Unit
) {
    val palette = LocalStudioPalette.current
    var studyTab by remember { mutableStateOf("roadmaps") } // "roadmaps" or "flashcards"
    var revealedCardId by remember { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioPill(
                        label = "Roadmaps (${roadmaps.size})",
                        selected = studyTab == "roadmaps",
                        onClick = { studyTab = "roadmaps" }
                    )
                    StudioPill(
                        label = "Flashcards (${flashcards.size})",
                        selected = studyTab == "flashcards",
                        onClick = { studyTab = "flashcards" }
                    )
                }
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, palette.hairline)
                ) {
                    Text(
                        text = "${studyStreak.streakDays}d streak · ${studyStreak.totalReviews} reviews",
                        color = palette.streakAmber,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)
                    )
                }
            }
        }

        if (studyTab == "roadmaps") {
            items(roadmaps, key = { it.id }) { rm ->
                val doneCount = rm.steps.count { it.completed }
                val total = rm.steps.size.coerceAtLeast(1)
                val pct = doneCount.toFloat() / total.toFloat()

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, palette.hairline)
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = rm.title,
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "${rm.targetRole} · $doneCount/${rm.steps.size} steps completed",
                                color = palette.azure,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium
                            )
                            LinearProgressIndicator(
                                progress = { pct },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp),
                                color = palette.azure,
                                trackColor = palette.elevated
                            )
                        }

                        rm.steps.forEach { step ->
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = palette.elevated,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    IconButton(
                                        onClick = { onToggleRoadmapStep(rm, step.id) },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (step.completed) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                                            contentDescription = "Toggle step",
                                            tint = if (step.completed) palette.liveGreen else palette.textSecondary,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = step.title,
                                            color = palette.textPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Medium
                                        )
                                        Text(
                                            text = "${step.channel} · ${step.category}",
                                            color = palette.textSecondary,
                                            fontSize = 11.sp
                                        )
                                    }
                                    IconButton(
                                        onClick = {
                                            onPlayVideo(
                                                VideoItemDto(
                                                    id = "rm-${step.videoId}",
                                                    videoId = step.videoId,
                                                    title = step.title,
                                                    channel = step.channel,
                                                    domain = rm.domain,
                                                    category = step.category,
                                                    duration = step.duration,
                                                    thumbnailUrl = step.thumbnailUrl
                                                )
                                            )
                                        },
                                        modifier = Modifier.size(30.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.PlayArrow,
                                            contentDescription = "Play step",
                                            tint = palette.azure
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            val now = System.currentTimeMillis()
            val dueCards = flashcards.filter { it.nextReviewAt <= now }.ifEmpty { flashcards }
            item {
                Text(
                    text = "${dueCards.size} cards ready for review (tap card to reveal answer)",
                    color = palette.textSecondary,
                    fontSize = 12.sp
                )
            }

            items(dueCards, key = { it.id }) { card ->
                val revealed = revealedCardId == card.id
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { revealedCardId = if (revealed) null else card.id },
                    shape = RoundedCornerShape(8.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, if (revealed) palette.azure else palette.hairline)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = card.category,
                                color = palette.azure,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "${card.status.uppercase()} · ${card.reviews}x",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }

                        Text(
                            text = card.front,
                            color = palette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold
                        )

                        if (revealed) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = palette.elevated,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Text(
                                    text = card.back,
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        revealedCardId = null
                                        onReviewFlashcard(card, "again")
                                    },
                                    shape = RoundedCornerShape(6.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Again", fontSize = 12.sp, color = palette.errorRed)
                                }
                                Button(
                                    onClick = {
                                        revealedCardId = null
                                        onReviewFlashcard(card, "good")
                                    },
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Good", fontSize = 12.sp, color = Color.White)
                                }
                                Button(
                                    onClick = {
                                        revealedCardId = null
                                        onReviewFlashcard(card, "mastered")
                                    },
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = palette.liveGreen),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Mastered", fontSize = 12.sp, color = Color.White)
                                }
                            }
                        } else {
                            Text(
                                text = "Tap to flip answer",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(64.dp)) }
    }
}
