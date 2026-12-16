package com.devtube.app.network

import android.util.Base64
import com.devtube.app.data.CoWatchRoomDto
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.GroqCurateResponseDto
import com.devtube.app.data.GroqRecommendationItemDto
import com.devtube.app.data.SyncSnapshotDto
import com.devtube.app.data.TranscriptResponseDto
import com.devtube.app.data.VideoChapterDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.VideoSummaryResponseDto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class DevTubeApiClient(
    private val localStore: DevTubeLocalStore
) {
    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        encodeDefaults = true
    }

    private fun baseUrl(): String = localStore.getLiveSiteUrl()

    fun extractYouTubeVideoId(input: String): String? {
        val trimmed = input.trim()
        if (VALID_ID_REGEX.matches(trimmed)) return trimmed
        val patterns = listOf(
            Regex("""(?:youtube\.com/watch\?.*?v=|youtu\.be/|youtube\.com/embed/|youtube\.com/shorts/|youtube\.com/live/)([a-zA-Z0-9_-]{11})"""),
            Regex("""[?&]v=([a-zA-Z0-9_-]{11})""")
        )
        for (p in patterns) {
            val m = p.find(trimmed)
            if (m != null) return m.groupValues[1]
        }
        return null
    }

    suspend fun resolveVideoMetadata(rawInput: String): VideoItemDto? = withContext(Dispatchers.IO) {
        val videoId = extractYouTubeVideoId(rawInput) ?: return@withContext null

        // 1. Try DevTube backend resolver
        try {
            val req = Request.Builder()
                .url("${baseUrl()}/api/youtube/resolve?v=$videoId")
                .get()
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val body = res.body?.string().orEmpty()
                    val obj = JSONObject(body)
                    val videoObj = obj.optJSONObject("video") ?: obj
                    val title = videoObj.optString("title", "")
                    if (title.isNotBlank()) {
                        return@withContext VideoItemDto(
                            id = "custom-$videoId",
                            videoId = videoId,
                            title = title,
                            channel = videoObj.optString("channel", "YouTube Creator"),
                            domain = videoObj.optString("domain", inferDomain(title)),
                            category = videoObj.optString("category", "Developer Masterclass"),
                            duration = videoObj.optInt("duration", 600),
                            thumbnailUrl = videoObj.optString(
                                "thumbnailUrl",
                                "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
                            ),
                            viewCount = videoObj.optLong("viewCount", 10000),
                            source = "search",
                            isSaved = true
                        )
                    }
                }
            }
        } catch (_: Exception) {
        }

        // 2. Direct YouTube oEmbed fallback (works 100% standalone offline from local server)
        try {
            val encoded = URLEncoder.encode("https://www.youtube.com/watch?v=$videoId", "UTF-8")
            val req = Request.Builder()
                .url("https://www.youtube.com/oembed?url=$encoded&format=json")
                .get()
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val title = obj.optString("title", "Developer Tutorial ($videoId)")
                    val author = obj.optString("author_name", "YouTube Creator")
                    return@withContext VideoItemDto(
                        id = "custom-$videoId",
                        videoId = videoId,
                        title = title,
                        channel = author,
                        domain = inferDomain(title),
                        category = "Direct Stream",
                        duration = 900,
                        thumbnailUrl = obj.optString(
                            "thumbnail_url",
                            "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"
                        ),
                        source = "search",
                        isSaved = true
                    )
                }
            }
        } catch (_: Exception) {
        }

        VideoItemDto(
            id = "custom-$videoId",
            videoId = videoId,
            title = "YouTube Video ($videoId)",
            channel = "Direct Stream",
            domain = "Software Engineering Practice",
            category = "Direct Stream",
            duration = 600,
            thumbnailUrl = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg",
            source = "search",
            isSaved = true
        )
    }

    suspend fun searchLiveYouTube(query: String, limit: Int = 20): List<VideoItemDto> =
        withContext(Dispatchers.IO) {
            val clean = query.trim()
            if (clean.isEmpty()) return@withContext emptyList()
            val encoded = URLEncoder.encode(clean, "UTF-8")

            // 1. Primary: DevTube Cloud API (/api/search)
            try {
                val req = Request.Builder()
                    .url("${baseUrl()}/api/search?q=$encoded&limit=$limit")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        val arr = obj.optJSONArray("results")
                            ?: obj.optJSONArray("videos")
                            ?: obj.optJSONArray("items")
                        val parsed = parseVideoArray(arr, defaultSource = "search")
                        if (parsed.isNotEmpty()) return@withContext parsed.take(limit)
                    }
                }
            } catch (_: Exception) {
            }

            // 2. Direct standalone YouTube search scraping fallback on Android
            try {
                val req = Request.Builder()
                    .url("https://www.youtube.com/results?search_query=$encoded")
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
                    )
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val html = res.body?.string().orEmpty()
                        val direct = extractVideosFromYtInitialData(html, limit)
                        if (direct.isNotEmpty()) return@withContext direct
                    }
                }
            } catch (_: Exception) {
            }

            emptyList()
        }

    suspend fun fetchLiveUploads(handles: String = "", limit: Int = 24): List<VideoItemDto> =
        withContext(Dispatchers.IO) {
            try {
                val hParam = if (handles.isNotBlank()) "&handles=${URLEncoder.encode(handles, "UTF-8")}" else ""
                val req = Request.Builder()
                    .url("${baseUrl()}/api/feeds/live-uploads?limit=$limit$hParam")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        val arr = obj.optJSONArray("uploads") ?: obj.optJSONArray("videos")
                        return@withContext parseVideoArray(arr, defaultSource = "trending")
                    }
                }
            } catch (_: Exception) {
            }
            emptyList()
        }

    suspend fun fetchChannelUploads(handleOrName: String): List<VideoItemDto> =
        withContext(Dispatchers.IO) {
            try {
                val q = URLEncoder.encode(handleOrName.trim(), "UTF-8")
                val req = Request.Builder()
                    .url("${baseUrl()}/api/channel/resolve?handle=$q")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        return@withContext parseVideoArray(obj.optJSONArray("videos"), defaultSource = "search")
                    }
                }
            } catch (_: Exception) {
            }
            emptyList()
        }

    suspend fun fetchRelatedVideos(videoId: String): List<VideoItemDto> =
        withContext(Dispatchers.IO) {
            try {
                val req = Request.Builder()
                    .url("${baseUrl()}/api/youtube/related?v=$videoId")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        val arr = obj.optJSONArray("videos") ?: obj.optJSONArray("related")
                        return@withContext parseVideoArray(arr, defaultSource = "search")
                    }
                }
            } catch (_: Exception) {
            }
            emptyList()
        }

    suspend fun fetchTranscriptAndChapters(videoId: String): TranscriptResponseDto =
        withContext(Dispatchers.IO) {
            try {
                val req = Request.Builder()
                    .url("${baseUrl()}/api/youtube/transcript?v=$videoId")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val body = res.body?.string().orEmpty()
                        return@withContext json.decodeFromString<TranscriptResponseDto>(body)
                    }
                }
            } catch (_: Exception) {
            }
            TranscriptResponseDto(success = false, videoId = videoId)
        }

    suspend fun curateWithGroq(
        role: String,
        level: String,
        goal: String,
        candidates: List<VideoItemDto>,
        likedIds: List<String>,
        limit: Int = 6
    ): GroqCurateResponseDto = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("role", role)
                put("level", level)
                put("goal", goal)
                put("limit", limit)
                put("likedVideoIds", JSONArray(likedIds))
                val arr = JSONArray()
                candidates.take(28).forEach { v ->
                    arr.put(
                        JSONObject().apply {
                            put("videoId", v.videoId)
                            put("title", v.title)
                            put("channel", v.channel)
                            put("category", v.category)
                            put("domain", v.domain)
                            put("duration", v.duration)
                            put("tags", JSONArray(v.tags.take(5)))
                        }
                    )
                }
                put("videos", arr)
            }
            val req = Request.Builder()
                .url("${baseUrl()}/api/recommendations/groq-curate")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val body = res.body?.string().orEmpty()
                    return@withContext json.decodeFromString<GroqCurateResponseDto>(body)
                }
            }
        } catch (_: Exception) {
        }

        // Local deterministic fallback if offline
        val terms = "$role $goal".lowercase().split(Regex("[^a-z0-9+#]+")).filter { it.length > 1 }
        val ranked = candidates.map { v ->
            val hay = "${v.title} ${v.category} ${v.domain} ${v.tags.joinToString(" ")}".lowercase()
            var score = 50
            terms.forEach { t -> if (hay.contains(t)) score += 14 }
            if (likedIds.contains(v.videoId)) score += 10
            v to score.coerceAtMost(98)
        }.sortedByDescending { it.second }.take(limit)

        GroqCurateResponseDto(
            success = ranked.isNotEmpty(),
            engine = "android-offline-ranker",
            personaSummary = "Offline curriculum tailored for $role ($level).",
            topRoleSkills = ranked.map { it.first.category }.distinct().take(4),
            recommendations = ranked.mapIndexed { idx, (v, sc) ->
                GroqRecommendationItemDto(
                    videoId = v.videoId,
                    rank = idx + 1,
                    relevanceScore = sc,
                    badge = if (idx == 0) "Top Pick" else "Topic Match",
                    reason = "Matches $role focus in ${v.category}.",
                    curriculumStep = "Step ${idx + 1}: ${v.category}"
                )
            }
        )
    }

    suspend fun summarizeVideo(
        video: VideoItemDto,
        chapters: List<VideoChapterDto>,
        transcriptExcerpt: String
    ): VideoSummaryResponseDto = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("videoId", video.videoId)
                put("title", video.title)
                put("channel", video.channel)
                put("category", video.category)
                put("domain", video.domain)
                put("transcript", transcriptExcerpt.take(3500))
                val chArr = JSONArray()
                chapters.take(20).forEach { c ->
                    chArr.put(JSONObject().apply {
                        put("time", c.time)
                        put("label", c.label)
                    })
                }
                put("chapters", chArr)
            }
            val req = Request.Builder()
                .url("${baseUrl()}/api/video/summarize")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (res.isSuccessful) {
                    val body = res.body?.string().orEmpty()
                    return@withContext json.decodeFromString<VideoSummaryResponseDto>(body)
                }
            }
        } catch (_: Exception) {
        }
        VideoSummaryResponseDto(
            success = true,
            engine = "android-local-summary",
            videoId = video.videoId,
            overview = "${video.title} by ${video.channel} covering ${video.category}.",
            prerequisites = listOf("Familiarity with ${video.domain}"),
            keyTakeaways = chapters.take(4).map { "Section: ${it.label}" }
                .ifEmpty { listOf("Core architectural concepts in ${video.category}") },
            difficulty = "Intermediate"
        )
    }

    suspend fun pushSyncSnapshot(code: String, snapshot: SyncSnapshotDto): Boolean =
        withContext(Dispatchers.IO) {
            try {
                val cleanCode = code.trim().uppercase()
                val snapshotJson = json.encodeToString(snapshot)
                val bodyObj = JSONObject().apply {
                    put("code", cleanCode)
                    put("snapshot", JSONObject(snapshotJson))
                }
                val req = Request.Builder()
                    .url("${baseUrl()}/api/sync/push")
                    .post(bodyObj.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { it.isSuccessful }
            } catch (_: Exception) {
                false
            }
        }

    suspend fun pullSyncSnapshot(code: String): SyncSnapshotDto? = withContext(Dispatchers.IO) {
        try {
            val cleanCode = URLEncoder.encode(code.trim().uppercase(), "UTF-8")
            val req = Request.Builder()
                .url("${baseUrl()}/api/sync/pull?code=$cleanCode")
                .get()
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext null
                val obj = JSONObject(res.body?.string().orEmpty())
                val snap = obj.optJSONObject("snapshot") ?: return@withContext null
                json.decodeFromString<SyncSnapshotDto>(snap.toString())
            }
        } catch (_: Exception) {
            null
        }
    }

    fun encodePortableSyncToken(snapshot: SyncSnapshotDto): String {
        val raw = json.encodeToString(snapshot).toByteArray(Charsets.UTF_8)
        return Base64.encodeToString(raw, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    fun decodePortableSyncToken(tokenOrUrl: String): SyncSnapshotDto? {
        return try {
            val rawToken = if (tokenOrUrl.contains("profileSync=")) {
                tokenOrUrl.substringAfter("profileSync=").substringBefore("&")
            } else {
                tokenOrUrl.trim()
            }
            val decoded = Base64.decode(rawToken, Base64.URL_SAFE or Base64.NO_WRAP)
            json.decodeFromString<SyncSnapshotDto>(String(decoded, Charsets.UTF_8))
        } catch (_: Exception) {
            null
        }
    }

    suspend fun fetchCoWatchRoom(roomId: String): CoWatchRoomDto? = withContext(Dispatchers.IO) {
        try {
            val clean = URLEncoder.encode(roomId.trim(), "UTF-8")
            val req = Request.Builder()
                .url("${baseUrl()}/api/rooms/sync?roomId=$clean")
                .get()
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext null
                val obj = JSONObject(res.body?.string().orEmpty())
                val room = obj.optJSONObject("room") ?: return@withContext null
                json.decodeFromString<CoWatchRoomDto>(room.toString())
            }
        } catch (_: Exception) {
            null
        }
    }

    suspend fun postCoWatchRoomState(
        roomId: String,
        videoId: String,
        hostId: String,
        playbackState: String,
        anchorPositionSec: Double,
        playbackRate: Double,
        sequence: Long
    ): CoWatchRoomDto? = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("roomId", roomId.trim())
                put("videoId", videoId)
                put("hostId", hostId)
                put("playbackState", playbackState)
                put("anchorPositionSec", anchorPositionSec)
                put("playbackRate", playbackRate)
                put("sequence", sequence)
            }
            val req = Request.Builder()
                .url("${baseUrl()}/api/rooms/sync")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext null
                val obj = JSONObject(res.body?.string().orEmpty())
                val room = obj.optJSONObject("room") ?: return@withContext null
                json.decodeFromString<CoWatchRoomDto>(room.toString())
            }
        } catch (_: Exception) {
            null
        }
    }

    suspend fun registerFcmToken(token: String) = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("token", token)
                put("deviceId", localStore.getDeviceId())
                put("platform", "android")
            }
            val req = Request.Builder()
                .url("${baseUrl()}/api/push/register-token")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .build()
            httpClient.newCall(req).execute().close()
        } catch (_: Exception) {
        }
    }

    private fun parseVideoArray(arr: JSONArray?, defaultSource: String): List<VideoItemDto> {
        if (arr == null) return emptyList()
        val list = ArrayList<VideoItemDto>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val vid = obj.optString("videoId", "").ifBlank { obj.optString("id", "") }
            if (!VALID_ID_REGEX.matches(vid)) continue
            val title = obj.optString("title", "").trim()
            if (title.isEmpty()) continue
            val tagsArr = obj.optJSONArray("tags")
            val tags = ArrayList<String>()
            if (tagsArr != null) {
                for (t in 0 until tagsArr.length()) {
                    tagsArr.optString(t)?.takeIf { it.isNotBlank() }?.let { tags.add(it) }
                }
            }
            list.add(
                VideoItemDto(
                    id = obj.optString("id", "vid-$vid"),
                    videoId = vid,
                    title = title,
                    channel = obj.optString("channel", "YouTube Creator"),
                    domain = obj.optString("domain", "").ifBlank { inferDomain(title) },
                    category = obj.optString("category", "Live Engineering"),
                    subcategoryId = obj.optInt("subcategoryId", 0),
                    duration = obj.optInt("duration", 600),
                    thumbnailUrl = obj.optString(
                        "thumbnailUrl",
                        "https://i.ytimg.com/vi/$vid/hqdefault.jpg"
                    ),
                    viewCount = obj.optLong("viewCount", 50000),
                    likes = obj.optLong("likes", 0),
                    timestamp = obj.optLong("timestamp", System.currentTimeMillis()),
                    source = obj.optString("source", defaultSource),
                    tags = tags
                )
            )
        }
        return list
    }

    private fun extractVideosFromYtInitialData(html: String, limit: Int): List<VideoItemDto> {
        val marker = "ytInitialData = "
        val start = html.indexOf(marker)
        if (start == -1) return emptyList()
        val jsonStart = start + marker.length
        val end = html.indexOf(";</script>", jsonStart)
        if (end == -1) return emptyList()
        val results = ArrayList<VideoItemDto>()
        val seen = HashSet<String>()
        try {
            val root = json.parseToJsonElement(html.substring(jsonStart, end))
            fun walk(node: kotlinx.serialization.json.JsonElement) {
                if (results.size >= limit) return
                when (node) {
                    is JsonArray -> node.forEach { walk(it) }
                    is JsonObject -> {
                        val vr = node["videoRenderer"]?.jsonObject
                        if (vr != null) {
                            val vid = vr["videoId"]?.jsonPrimitive?.content.orEmpty()
                            if (VALID_ID_REGEX.matches(vid) && seen.add(vid)) {
                                val title = vr["title"]?.jsonObject?.get("runs")?.jsonArray
                                    ?.joinToString("") { it.jsonObject["text"]?.jsonPrimitive?.content.orEmpty() }
                                    .orEmpty()
                                val channel = vr["ownerText"]?.jsonObject?.get("runs")?.jsonArray
                                    ?.firstOrNull()?.jsonObject?.get("text")?.jsonPrimitive?.content
                                    ?: "YouTube Creator"
                                if (title.isNotBlank()) {
                                    results.add(
                                        VideoItemDto(
                                            id = "yt-$vid",
                                            videoId = vid,
                                            title = title,
                                            channel = channel,
                                            domain = inferDomain(title),
                                            category = "Live YouTube Search",
                                            duration = 600,
                                            thumbnailUrl = "https://i.ytimg.com/vi/$vid/hqdefault.jpg",
                                            source = "search"
                                        )
                                    )
                                }
                            }
                        }
                        node.values.forEach { walk(it) }
                    }
                    else -> Unit
                }
            }
            walk(root)
        } catch (_: Exception) {
        }
        return results
    }

    private fun inferDomain(title: String): String {
        val l = title.lowercase()
        return when {
            Regex("""\b(ai|llm|rag|langchain|pytorch|deep learning|machine learning|transformer|gpt|mlops)\b""").containsMatchIn(l) ->
                "AI & Machine Learning"
            Regex("""\b(kotlin|android|swift|ios|flutter|react native|jetpack compose)\b""").containsMatchIn(l) ->
                "Mobile Development"
            Regex("""\b(docker|kubernetes|k8s|aws|terraform|devops|ci/cd|linux|cloud)\b""").containsMatchIn(l) ->
                "Cloud & DevOps"
            Regex("""\b(sql|postgres|redis|security|auth|oauth|kafka|vector|cybersecurity)\b""").containsMatchIn(l) ->
                "Security & Data"
            Regex("""\b(react|next\.?js|typescript|frontend|backend|fastapi|node|graphql|css|tailwind)\b""").containsMatchIn(l) ->
                "Web Development"
            Regex("""\b(python|rust|golang|java|c\+\+|javascript)\b""").containsMatchIn(l) ->
                "Programming Languages"
            else -> "Software Engineering Practice"
        }
    }

    companion object {
        val VALID_ID_REGEX = Regex("^[a-zA-Z0-9_-]{11}$")
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
