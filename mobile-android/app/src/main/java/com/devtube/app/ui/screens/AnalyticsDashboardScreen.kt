package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.WorkspacePremium
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.devtube.app.AnalyticsSummary
import com.devtube.app.data.VideoItemDto
import com.devtube.app.ui.components.StudioBadge
import com.devtube.app.ui.theme.LocalStudioPalette
import kotlinx.coroutines.delay

@Composable
fun AnalyticsDashboardScreen(
    summary: AnalyticsSummary,
    onPlayVideo: (VideoItemDto) -> Unit
) {
    val palette = LocalStudioPalette.current
    val clipboard = LocalClipboardManager.current
    var copiedSnippet by remember { mutableStateOf(false) }

    LaunchedEffect(copiedSnippet) {
        if (copiedSnippet) {
            delay(2000)
            copiedSnippet = false
        }
    }

    val chartColors = remember {
        listOf(
            Color(0xFF0D99FF),
            Color(0xFF10B981),
            Color(0xFFF59E0B),
            Color(0xFF3B82F6),
            Color(0xFF06B6D4),
            Color(0xFF22C55E),
            Color(0xFFA1A1AA),
            Color(0xFFEF4444)
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Developer Command Center",
                            color = palette.textPrimary,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "Local-first study telemetry, domain coverage & Proof-of-Work readiness",
                            color = palette.textSecondary,
                            fontSize = 11.sp
                        )
                    }
                    StudioBadge(label = "Live Studio", color = palette.liveGreen)
                }
            }
        }

        // KPI Strip (2x2 Grid)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    AnalyticsKpiCard(
                        icon = Icons.Outlined.PlayArrow,
                        label = "Videos Studied",
                        value = "${summary.videosStudied}",
                        subtext = "Tracked watch sessions",
                        accentColor = palette.azure,
                        modifier = Modifier.weight(1f)
                    )
                    AnalyticsKpiCard(
                        icon = Icons.Outlined.LocalFireDepartment,
                        label = "Study Streak",
                        value = "${summary.streakDays}d",
                        subtext = "${summary.totalReviews} card reviews",
                        accentColor = palette.streakAmber,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    AnalyticsKpiCard(
                        icon = Icons.Outlined.School,
                        label = "Flashcards Mastered",
                        value = "${summary.masteredCards} / ${summary.totalCards}",
                        subtext = "${summary.completedSteps}/${summary.totalSteps} roadmap steps",
                        accentColor = palette.azure,
                        modifier = Modifier.weight(1f)
                    )
                    AnalyticsKpiCard(
                        icon = Icons.AutoMirrored.Outlined.TrendingUp,
                        label = "Readiness Score",
                        value = "${summary.readinessPct}%",
                        subtext = "Proof-of-Work index",
                        accentColor = palette.liveGreen,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Continue Watching Row
        if (summary.continueWatching.isNotEmpty()) {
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
                                text = "Continue Watching",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "${summary.continueWatching.size} sessions",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(summary.continueWatching, key = { it.videoId }) { wp ->
                                Surface(
                                    modifier = Modifier
                                        .width(200.dp)
                                        .clickable {
                                            onPlayVideo(
                                                VideoItemDto(
                                                    id = "analytics-${wp.videoId}",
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
                                    shape = RoundedCornerShape(6.dp),
                                    color = palette.elevated,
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
                                                model = wp.thumbnailUrl.ifBlank {
                                                    "https://i.ytimg.com/vi/${wp.videoId}/hqdefault.jpg"
                                                },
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
                                                text = "${wp.progressPercent}% · ${wp.channel}",
                                                color = palette.textSecondary,
                                                fontSize = 10.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Native Compose Canvas: Domain Breakdown Horizontal Bar Chart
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
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = "Domain Coverage Breakdown",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Catalog depth & watched activity across tech domains",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                        StudioBadge(label = "${summary.domainBreakdown.size} Domains", color = palette.azure)
                    }

                    if (summary.domainBreakdown.isEmpty()) {
                        Text(
                            text = "No domain metrics available yet.",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                    } else {
                        val maxDomainTotal = maxOf(1, summary.domainBreakdown.maxOf { it.count })
                        val trackColor = palette.elevated
                        summary.domainBreakdown.forEachIndexed { idx, item ->
                            val barColor = chartColors[idx % chartColors.size]
                            val ratio = (item.count.toFloat() / maxDomainTotal.toFloat()).coerceIn(0.04f, 1f)
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(
                                        text = item.domain,
                                        color = palette.textPrimary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Text(
                                        text = "${item.count} videos (${item.watchedCount} studied)",
                                        color = palette.textSecondary,
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace
                                    )
                                }
                                Canvas(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(8.dp)
                                ) {
                                    val corner = CornerRadius(4.dp.toPx(), 4.dp.toPx())
                                    drawRoundRect(
                                        color = trackColor,
                                        topLeft = Offset.Zero,
                                        size = size,
                                        cornerRadius = corner
                                    )
                                    drawRoundRect(
                                        color = barColor,
                                        topLeft = Offset.Zero,
                                        size = Size(width = size.width * ratio, height = size.height),
                                        cornerRadius = corner
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Native Compose Canvas: 7-Day Study Activity Bar Chart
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
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = "7-Day Study Velocity",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Sessions recorded per day over the past week",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                        val weeklyTotal = summary.weeklyActivity.sumOf { it.count }
                        StudioBadge(label = "$weeklyTotal sessions", color = palette.liveGreen)
                    }

                    val points = summary.weeklyActivity
                    val maxDayCount = maxOf(1, points.maxOfOrNull { it.count } ?: 1)
                    val barFill = palette.liveGreen
                    val emptyBarFill = palette.elevated

                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(110.dp)
                            .padding(top = 8.dp)
                    ) {
                        val slotCount = points.size.coerceAtLeast(1)
                        val slotWidth = size.width / slotCount
                        val barWidth = (slotWidth * 0.48f).coerceAtLeast(12f)
                        val maxHeight = size.height

                        points.forEachIndexed { idx, pt ->
                            val left = idx * slotWidth + (slotWidth - barWidth) / 2f
                            val corner = CornerRadius(4.dp.toPx(), 4.dp.toPx())
                            drawRoundRect(
                                color = emptyBarFill,
                                topLeft = Offset(left, 0f),
                                size = Size(barWidth, maxHeight),
                                cornerRadius = corner
                            )
                            val frac = if (pt.count > 0) {
                                (pt.count.toFloat() / maxDayCount.toFloat()).coerceIn(0.12f, 1f)
                            } else {
                                0.05f
                            }
                            val h = maxHeight * frac
                            drawRoundRect(
                                color = if (pt.count > 0) barFill else barFill.copy(alpha = 0.2f),
                                topLeft = Offset(left, maxHeight - h),
                                size = Size(barWidth, h),
                                cornerRadius = corner
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        points.forEach { pt ->
                            Column(
                                modifier = Modifier.weight(1f),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text(
                                    text = "${pt.count}",
                                    color = palette.textPrimary,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = pt.label,
                                    color = palette.textSecondary,
                                    fontSize = 10.sp
                                )
                            }
                        }
                    }
                }
            }
        }

        // Top Creators Breakdown
        if (summary.topCreators.isNotEmpty()) {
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
                            text = "Top Creator Studios",
                            color = palette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        val maxCreator = maxOf(1, summary.topCreators.first().count)
                        summary.topCreators.forEachIndexed { idx, creator ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text(
                                    text = "${idx + 1}.",
                                    color = palette.textSecondary,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    modifier = Modifier.width(18.dp)
                                )
                                Text(
                                    text = creator.channel,
                                    color = palette.textPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                LinearProgressIndicator(
                                    progress = { (creator.count.toFloat() / maxCreator.toFloat()).coerceIn(0.05f, 1f) },
                                    modifier = Modifier
                                        .width(72.dp)
                                        .height(6.dp)
                                        .clip(RoundedCornerShape(3.dp)),
                                    color = palette.azure,
                                    trackColor = palette.elevated
                                )
                                Text(
                                    text = "${creator.count}",
                                    color = palette.textSecondary,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    modifier = Modifier.width(28.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        // Proof-of-Work Readiness & Markdown Export Card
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
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.WorkspacePremium,
                            contentDescription = null,
                            tint = palette.azure,
                            modifier = Modifier.size(18.dp)
                        )
                        Column {
                            Text(
                                text = "Shareable Proof-of-Work Readiness",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Copy verified Markdown badges for your GitHub README",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = Color(0xFF0D0D0F),
                        border = BorderStroke(1.dp, palette.hairline)
                    ) {
                        Text(
                            text = summary.readinessMarkdown,
                            color = Color(0xFFE4E4E7),
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            lineHeight = 16.sp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(10.dp)
                        )
                    }

                    Button(
                        onClick = {
                            clipboard.setText(AnnotatedString(summary.readinessMarkdown))
                            copiedSnippet = true
                        },
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (copiedSnippet) palette.liveGreen else palette.azure,
                            contentColor = Color.White
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(
                            imageVector = if (copiedSnippet) Icons.Outlined.Check else Icons.Outlined.ContentCopy,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (copiedSnippet) "Copied Readiness Markdown" else "Copy Markdown Readiness Snippet",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        item { Spacer(Modifier.height(64.dp)) }
    }
}

@Composable
private fun AnalyticsKpiCard(
    icon: ImageVector,
    label: String,
    value: String,
    subtext: String,
    accentColor: Color,
    modifier: Modifier = Modifier
) {
    val palette = LocalStudioPalette.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(8.dp),
        color = palette.surface,
        border = BorderStroke(1.dp, palette.hairline)
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(15.dp)
                )
                Text(
                    text = label,
                    color = palette.textSecondary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Text(
                text = value,
                color = palette.textPrimary,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = subtext,
                color = palette.textSecondary,
                fontSize = 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
