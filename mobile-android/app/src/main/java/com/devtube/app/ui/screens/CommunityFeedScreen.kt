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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.ThumbUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import com.devtube.app.data.CommunityPostDto
import com.devtube.app.data.SocialProfileDto
import com.devtube.app.ui.components.CodeSnippetBox
import com.devtube.app.ui.components.StudioBadge
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.components.formatRelativeAge
import com.devtube.app.ui.theme.LocalStudioPalette

private val INDIA_CITY_HINTS = listOf(
    "bengaluru", "bangalore", "hyderabad", "pune", "mumbai",
    "chennai", "delhi", "noida", "gurugram", "kolkata", "india", ", in"
)

private fun isIndiaCityTag(cityTag: String): Boolean {
    val lower = cityTag.lowercase()
    return INDIA_CITY_HINTS.any { lower.contains(it) }
}

private fun postTypeLabel(type: String): String = when (type.lowercase()) {
    "demo" -> "Demo"
    "architecture" -> "Architecture"
    "challenge" -> "Challenge"
    "question" -> "Question"
    else -> "Demo"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CommunityFeedScreen(
    posts: List<CommunityPostDto>,
    socialProfile: SocialProfileDto,
    onCreatePost: (
        type: String,
        title: String,
        body: String,
        videoIdOrUrl: String?,
        codeSnippet: String?,
        cityTag: String?,
        languageTag: String?
    ) -> Unit,
    onToggleUpvote: (String) -> Unit,
    onPlayVideoById: (String) -> Unit,
    onOpenCoWatchRooms: () -> Unit
) {
    val palette = LocalStudioPalette.current
    var typeFilter by remember { mutableStateOf("all") } // all, demo, architecture, challenge, question
    var regionFilter by remember { mutableStateOf("all") } // all, india, global
    var searchQuery by remember { mutableStateOf("") }
    var showComposer by remember { mutableStateOf(false) }

    // Composer fields
    var draftType by remember { mutableStateOf("demo") }
    var draftTitle by remember { mutableStateOf("") }
    var draftBody by remember { mutableStateOf("") }
    var draftCity by remember(socialProfile.cityOrCountry) {
        mutableStateOf(socialProfile.cityOrCountry.ifBlank { "Bengaluru, IN" })
    }
    var draftLang by remember { mutableStateOf("English") }
    var draftVideoInput by remember { mutableStateOf("") }
    var draftCode by remember { mutableStateOf("") }
    var draftError by remember { mutableStateOf<String?>(null) }

    val filteredPosts = remember(posts, typeFilter, regionFilter, searchQuery) {
        val q = searchQuery.trim().lowercase()
        posts.filter { post ->
            val typeOk = typeFilter == "all" || post.type.equals(typeFilter, ignoreCase = true)
            val regionOk = when (regionFilter) {
                "india" -> isIndiaCityTag(post.cityTag)
                "global" -> !isIndiaCityTag(post.cityTag)
                else -> true
            }
            val queryOk = q.isEmpty() ||
                post.title.lowercase().contains(q) ||
                post.body.lowercase().contains(q) ||
                post.authorName.lowercase().contains(q) ||
                post.authorHandle.lowercase().contains(q) ||
                post.cityTag.lowercase().contains(q) ||
                post.languageTag.lowercase().contains(q)
            typeOk && regionOk && queryOk
        }
    }

    val totalUpvotes = remember(posts) { posts.sumOf { it.upvotes } }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Overview Header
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
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Public,
                                contentDescription = null,
                                tint = palette.azure,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = "India & Global Developer Community",
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        StudioBadge(label = "${posts.size} posts · $totalUpvotes ↑", color = palette.liveGreen)
                    }

                    Text(
                        text = "Build-in-public demos, system design notes, Blind 75 + LLM challenges, and Q&A. Attached lectures stream directly inside DevTube.",
                        color = palette.textSecondary,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = { showComposer = true },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = palette.azure,
                                contentColor = Color.White
                            ),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Outlined.Add, null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("New Post", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(6.dp))
                                .clickable(onClick = onOpenCoWatchRooms),
                            shape = RoundedCornerShape(6.dp),
                            color = palette.elevated,
                            border = BorderStroke(1.dp, palette.hairline)
                        ) {
                            Row(
                                modifier = Modifier.padding(vertical = 9.dp, horizontal = 10.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(palette.liveGreen)
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = "Co-Watch Rooms",
                                    color = palette.textPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                        }
                    }
                }
            }
        }

        // Search Bar
        item {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text("Search demos, system design, Bengaluru, Hinglish...", fontSize = 12.sp) },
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

        // Type Filter Pills
        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val typeOptions = listOf(
                    "all" to "All",
                    "demo" to "Demo",
                    "architecture" to "Architecture",
                    "challenge" to "Challenge",
                    "question" to "Question"
                )
                items(typeOptions) { (id, label) ->
                    StudioPill(
                        label = label,
                        selected = typeFilter == id,
                        onClick = { typeFilter = id }
                    )
                }
            }
        }

        // Region Toggle
        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val regions = listOf(
                    "all" to "All Regions",
                    "india" to "India Builders",
                    "global" to "Global"
                )
                items(regions) { (id, label) ->
                    StudioPill(
                        label = label,
                        selected = regionFilter == id,
                        onClick = { regionFilter = id },
                        leadingDotColor = if (id == "india") palette.streakAmber else null
                    )
                }
            }
        }

        if (filteredPosts.isEmpty()) {
            item {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = palette.surface,
                    border = BorderStroke(1.dp, palette.hairline)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = "No matching community posts",
                            color = palette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "Try clearing the search query or share your own build-in-public demo.",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                }
            }
        } else {
            items(filteredPosts, key = { it.id }) { post ->
                val badgeColor = when (post.type.lowercase()) {
                    "architecture" -> palette.liveGreen
                    "challenge" -> palette.streakAmber
                    "question" -> palette.textSecondary
                    else -> palette.azure
                }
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
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                StudioBadge(label = postTypeLabel(post.type), color = badgeColor)
                                Text(
                                    text = post.cityTag,
                                    color = palette.textSecondary,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Text(
                                text = formatRelativeAge(post.createdAt),
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }

                        Text(
                            text = post.title,
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            lineHeight = 20.sp
                        )

                        Text(
                            text = "${post.authorName} (${post.authorHandle}) · ${post.languageTag}",
                            color = palette.azure,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )

                        Text(
                            text = post.body,
                            color = palette.textSecondary,
                            fontSize = 13.sp,
                            lineHeight = 19.sp
                        )

                        if (!post.codeSnippet.isNullOrBlank()) {
                            CodeSnippetBox(
                                code = post.codeSnippet,
                                label = "Shared Snippet"
                            )
                        }

                        if (!post.videoId.isNullOrBlank()) {
                            val vid = post.videoId
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onPlayVideoById(vid) },
                                shape = RoundedCornerShape(6.dp),
                                color = palette.elevated,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Row(
                                    modifier = Modifier.padding(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    AsyncImage(
                                        model = "https://i.ytimg.com/vi/$vid/hqdefault.jpg",
                                        contentDescription = post.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .width(96.dp)
                                            .aspectRatio(16f / 9f)
                                            .clip(RoundedCornerShape(4.dp))
                                            .background(Color.Black)
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "Attached Lecture ($vid)",
                                            color = palette.textPrimary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                        Text(
                                            text = "Ad-free in-app DevTube player",
                                            color = palette.textSecondary,
                                            fontSize = 11.sp
                                        )
                                    }
                                    Button(
                                        onClick = { onPlayVideoById(vid) },
                                        shape = RoundedCornerShape(6.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = palette.azure,
                                            contentColor = Color.White
                                        ),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                        modifier = Modifier.height(32.dp)
                                    ) {
                                        Icon(Icons.Outlined.PlayArrow, null, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(3.dp))
                                        Text("Play in App", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable { onToggleUpvote(post.id) },
                                shape = RoundedCornerShape(6.dp),
                                color = if (post.isUpvoted) palette.azure.copy(alpha = 0.14f) else palette.elevated,
                                border = BorderStroke(1.dp, if (post.isUpvoted) palette.azure else palette.hairline)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    Icon(
                                        imageVector = if (post.isUpvoted) Icons.Filled.ThumbUp else Icons.Outlined.ThumbUp,
                                        contentDescription = "Upvote",
                                        tint = if (post.isUpvoted) palette.azure else palette.textSecondary,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text(
                                        text = "${post.upvotes}",
                                        color = if (post.isUpvoted) palette.azure else palette.textPrimary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(64.dp)) }
    }

    if (showComposer) {
        ModalBottomSheet(
            onDismissRequest = { showComposer = false },
            containerColor = palette.chrome
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Publish to Developer Feed",
                        color = palette.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    TextButton(onClick = { showComposer = false }) {
                        Text("Close", color = palette.textSecondary, fontSize = 12.sp)
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val types = listOf("demo", "architecture", "challenge", "question")
                    items(types) { t ->
                        StudioPill(
                            label = postTypeLabel(t),
                            selected = draftType == t,
                            onClick = { draftType = t }
                        )
                    }
                }

                OutlinedTextField(
                    value = draftTitle,
                    onValueChange = { draftTitle = it; draftError = null },
                    label = { Text("Post Title", fontSize = 11.sp) },
                    placeholder = { Text("e.g., Built an SSE fan-out gateway in FastAPI", fontSize = 12.sp) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.azure,
                        unfocusedBorderColor = palette.hairline,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    )
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = draftCity,
                        onValueChange = { draftCity = it },
                        label = { Text("City / Hub", fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = palette.azure,
                            unfocusedBorderColor = palette.hairline,
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary
                        )
                    )
                    OutlinedTextField(
                        value = draftLang,
                        onValueChange = { draftLang = it },
                        label = { Text("Language", fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = palette.azure,
                            unfocusedBorderColor = palette.hairline,
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary
                        )
                    )
                }

                OutlinedTextField(
                    value = draftBody,
                    onValueChange = { draftBody = it; draftError = null },
                    label = { Text("Technical Summary", fontSize = 11.sp) },
                    placeholder = { Text("Share architecture notes, benchmarks, or takeaways...", fontSize = 12.sp) },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.azure,
                        unfocusedBorderColor = palette.hairline,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    )
                )

                OutlinedTextField(
                    value = draftVideoInput,
                    onValueChange = { draftVideoInput = it },
                    label = { Text("Optional Video ID or YouTube URL", fontSize = 11.sp) },
                    placeholder = { Text("e.g., wjZofJX0v4M or https://youtu.be/...", fontSize = 12.sp) },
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
                    value = draftCode,
                    onValueChange = { draftCode = it },
                    label = { Text("Optional Code Snippet", fontSize = 11.sp) },
                    placeholder = { Text("const cache = new Map<string, number>();", fontSize = 12.sp) },
                    minLines = 2,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.azure,
                        unfocusedBorderColor = palette.hairline,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    )
                )

                if (draftError != null) {
                    Text(
                        text = draftError!!,
                        color = palette.errorRed,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                }

                Button(
                    onClick = {
                        if (draftTitle.isBlank() || draftBody.isBlank()) {
                            draftError = "Title and technical summary are required."
                            return@Button
                        }
                        onCreatePost(
                            draftType,
                            draftTitle,
                            draftBody,
                            draftVideoInput.takeIf { it.isNotBlank() },
                            draftCode.takeIf { it.isNotBlank() },
                            draftCity,
                            draftLang
                        )
                        draftTitle = ""
                        draftBody = ""
                        draftVideoInput = ""
                        draftCode = ""
                        draftError = null
                        showComposer = false
                    },
                    shape = RoundedCornerShape(6.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = palette.azure,
                        contentColor = Color.White
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Publish Post", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }

                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
