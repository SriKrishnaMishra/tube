package com.devtube.app.network

import android.util.Base64
import com.devtube.app.data.CoWatchRoomDto
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.FlashcardDto
import com.devtube.app.data.GroqCurateResponseDto
import com.devtube.app.data.GroqRecommendationItemDto
import com.devtube.app.data.SocialProfileDto
import com.devtube.app.data.SupabaseAuthResult
import com.devtube.app.data.SupabaseSyncResult
import com.devtube.app.data.SyncSnapshotDto
import com.devtube.app.data.TranscriptResponseDto
import com.devtube.app.data.VideoChapterDto
import com.devtube.app.data.VideoDiscussionCommentDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.VideoSummaryResponseDto
import com.devtube.app.data.WatchProgressDto
import com.devtube.app.data.toDto
import com.devtube.app.data.toEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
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
            val hParam = if (handles.isNotBlank()) "&handles=${URLEncoder.encode(handles, "UTF-8")}" else ""
            val endpoints = listOf(
                "${baseUrl()}/api/feeds/live-uploads?limit=$limit$hParam",
                "${baseUrl()}/api/live-feeds?limit=$limit$hParam"
            )
            for (endpoint in endpoints) {
                try {
                    val req = Request.Builder()
                        .url(endpoint)
                        .get()
                        .build()
                    httpClient.newCall(req).execute().use { res ->
                        if (res.isSuccessful) {
                            val obj = JSONObject(res.body?.string().orEmpty())
                            val arr = obj.optJSONArray("uploads") ?: obj.optJSONArray("videos")
                            val parsed = parseVideoArray(arr, defaultSource = "trending")
                            if (parsed.isNotEmpty()) return@withContext parsed
                        }
                    }
                } catch (_: Exception) {
                }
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
                            .distinctBy { it.videoId }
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

    // --- Video Q&A Comments (/api/social/comments) ---
    suspend fun fetchVideoComments(videoId: String): List<VideoDiscussionCommentDto> =
        withContext(Dispatchers.IO) {
            val cleanId = videoId.trim()
            if (cleanId.isEmpty()) return@withContext emptyList()
            val local = localStore.getVideoComments(cleanId)
            try {
                val encoded = URLEncoder.encode(cleanId, "UTF-8")
                val req = Request.Builder()
                    .url("${baseUrl()}/api/social/comments?v=$encoded")
                    .get()
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        val arr = obj.optJSONArray("comments")
                        val remote = parseCommentArray(arr, cleanId)
                        if (remote.isNotEmpty()) {
                            localStore.upsertVideoComments(remote)
                            return@withContext localStore.getVideoComments(cleanId)
                        }
                    }
                }
            } catch (_: Exception) {
            }
            local
        }

    suspend fun postVideoComment(comment: VideoDiscussionCommentDto): List<VideoDiscussionCommentDto> =
        withContext(Dispatchers.IO) {
            if (comment.videoId.isBlank() || comment.text.isBlank()) {
                return@withContext localStore.getVideoComments(comment.videoId)
            }
            localStore.upsertVideoComments(listOf(comment))
            try {
                val bodyObj = JSONObject().apply {
                    put("id", comment.id)
                    put("videoId", comment.videoId)
                    put("authorName", comment.authorName)
                    put("authorHandle", comment.authorHandle)
                    put("authorRole", comment.authorRole)
                    put("text", comment.text)
                    if (comment.timestampSeconds != null) {
                        put("timestampSeconds", comment.timestampSeconds)
                    }
                    if (!comment.codeSnippet.isNullOrBlank()) {
                        put("codeSnippet", comment.codeSnippet)
                    }
                    put("isCommunityNote", comment.isCommunityNote)
                    put("upvotes", comment.upvotes)
                    put("createdAt", comment.createdAt)
                }
                val req = Request.Builder()
                    .url("${baseUrl()}/api/social/comments")
                    .post(bodyObj.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) {
                        val obj = JSONObject(res.body?.string().orEmpty())
                        val remote = parseCommentArray(obj.optJSONArray("comments"), comment.videoId)
                        if (remote.isNotEmpty()) {
                            localStore.upsertVideoComments(remote)
                        }
                    }
                }
            } catch (_: Exception) {
            }
            localStore.getVideoComments(comment.videoId)
        }

    private fun parseCommentArray(arr: JSONArray?, fallbackVideoId: String): List<VideoDiscussionCommentDto> {
        if (arr == null) return emptyList()
        val list = ArrayList<VideoDiscussionCommentDto>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val text = obj.optString("text", "").trim()
            if (text.isEmpty()) continue
            val vid = obj.optString("videoId", fallbackVideoId).trim().ifBlank { fallbackVideoId }
            val ts = if (!obj.isNull("timestampSeconds") && obj.has("timestampSeconds")) {
                obj.optInt("timestampSeconds", -1).takeIf { it >= 0 }
            } else {
                null
            }
            val snippet = if (!obj.isNull("codeSnippet")) {
                obj.optString("codeSnippet", "").trim().takeIf { it.isNotBlank() }
            } else {
                null
            }
            list.add(
                VideoDiscussionCommentDto(
                    id = obj.optString("id", "cmt_${System.currentTimeMillis()}_$i"),
                    videoId = vid,
                    authorName = obj.optString("authorName", "DevTube Builder").ifBlank { "DevTube Builder" },
                    authorHandle = obj.optString("authorHandle", "@dev_builder").ifBlank { "@dev_builder" },
                    authorRole = if (obj.isNull("authorRole")) "" else obj.optString("authorRole", ""),
                    text = text,
                    timestampSeconds = ts,
                    codeSnippet = snippet,
                    isCommunityNote = obj.optBoolean("isCommunityNote", false),
                    upvotes = maxOf(0, obj.optInt("upvotes", 1)),
                    isUpvoted = false,
                    createdAt = obj.optLong("createdAt", System.currentTimeMillis())
                )
            )
        }
        return list
    }

    // --- Optional Supabase Auth & PostgREST Cloud Sync ---
    fun isSupabaseConfigured(): Boolean = localStore.isSupabaseConfigured()

    suspend fun signInSupabaseWithPassword(email: String, password: String): SupabaseAuthResult =
        withContext(Dispatchers.IO) {
            if (!localStore.isSupabaseConfigured()) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = false,
                    error = "Supabase URL and anon key are not configured. Continuing in local-only mode."
                )
            }
            val cleanEmail = email.trim()
            if (cleanEmail.isEmpty() || password.isEmpty()) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = "Email and password are required."
                )
            }
            try {
                val payload = JSONObject().apply {
                    put("email", cleanEmail)
                    put("password", password)
                }
                val req = Request.Builder()
                    .url("${localStore.getSupabaseUrl()}/auth/v1/token?grant_type=password")
                    .header("apikey", localStore.getSupabaseAnonKey())
                    .header("Content-Type", "application/json")
                    .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    val body = res.body?.string().orEmpty()
                    val obj = safeJsonObject(body)
                    if (!res.isSuccessful) {
                        val err = obj.optString("error_description", "")
                            .ifBlank { obj.optString("msg", "") }
                            .ifBlank { obj.optString("error", "Sign-in failed (${res.code})") }
                        return@withContext SupabaseAuthResult(ok = false, configured = true, error = err)
                    }
                    val access = obj.optString("access_token", "")
                    val refresh = obj.optString("refresh_token", "")
                    val userObj = obj.optJSONObject("user")
                    val uid = userObj?.optString("id", "") ?: ""
                    val uEmail = userObj?.optString("email", cleanEmail) ?: cleanEmail
                    if (access.isBlank() || uid.isBlank()) {
                        return@withContext SupabaseAuthResult(
                            ok = false,
                            configured = true,
                            error = "Invalid auth response from Supabase."
                        )
                    }
                    localStore.saveSupabaseSession(access, refresh, uid, uEmail)
                    SupabaseAuthResult(
                        ok = true,
                        configured = true,
                        authenticated = true,
                        userId = uid,
                        email = uEmail,
                        message = "Signed in as $uEmail"
                    )
                }
            } catch (e: Exception) {
                SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = e.message ?: "Supabase sign-in failed."
                )
            }
        }

    suspend fun signUpSupabaseWithPassword(email: String, password: String): SupabaseAuthResult =
        withContext(Dispatchers.IO) {
            if (!localStore.isSupabaseConfigured()) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = false,
                    error = "Supabase URL and anon key are not configured."
                )
            }
            val cleanEmail = email.trim()
            if (cleanEmail.isEmpty() || password.length < 6) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = "Enter a valid email and password (6+ chars)."
                )
            }
            try {
                val payload = JSONObject().apply {
                    put("email", cleanEmail)
                    put("password", password)
                }
                val req = Request.Builder()
                    .url("${localStore.getSupabaseUrl()}/auth/v1/signup")
                    .header("apikey", localStore.getSupabaseAnonKey())
                    .header("Content-Type", "application/json")
                    .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    val body = res.body?.string().orEmpty()
                    val obj = safeJsonObject(body)
                    if (!res.isSuccessful) {
                        val err = obj.optString("error_description", "")
                            .ifBlank { obj.optString("msg", "Sign-up failed (${res.code})") }
                        return@withContext SupabaseAuthResult(ok = false, configured = true, error = err)
                    }
                    val access = obj.optString("access_token", "")
                    val refresh = obj.optString("refresh_token", "")
                    val userObj = obj.optJSONObject("user") ?: obj
                    val uid = userObj.optString("id", "")
                    val uEmail = userObj.optString("email", cleanEmail)
                    if (access.isNotBlank() && uid.isNotBlank()) {
                        localStore.saveSupabaseSession(access, refresh, uid, uEmail)
                        return@withContext SupabaseAuthResult(
                            ok = true,
                            configured = true,
                            authenticated = true,
                            userId = uid,
                            email = uEmail,
                            message = "Account created and signed in as $uEmail"
                        )
                    }
                    SupabaseAuthResult(
                        ok = true,
                        configured = true,
                        authenticated = false,
                        userId = uid,
                        email = uEmail,
                        message = "Confirmation email sent to $uEmail."
                    )
                }
            } catch (e: Exception) {
                SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = e.message ?: "Supabase sign-up failed."
                )
            }
        }

    suspend fun sendSupabaseMagicLink(email: String): SupabaseAuthResult =
        withContext(Dispatchers.IO) {
            if (!localStore.isSupabaseConfigured()) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = false,
                    error = "Supabase is not configured. Continuing in local-only mode."
                )
            }
            val cleanEmail = email.trim()
            if (!cleanEmail.contains("@")) {
                return@withContext SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = "Please enter a valid email address."
                )
            }
            try {
                val payload = JSONObject().apply {
                    put("email", cleanEmail)
                    put("create_user", true)
                }
                val req = Request.Builder()
                    .url("${localStore.getSupabaseUrl()}/auth/v1/otp")
                    .header("apikey", localStore.getSupabaseAnonKey())
                    .header("Content-Type", "application/json")
                    .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) {
                        val obj = safeJsonObject(res.body?.string().orEmpty())
                        val err = obj.optString("msg", obj.optString("error_description", "OTP request failed (${res.code})"))
                        return@withContext SupabaseAuthResult(ok = false, configured = true, error = err)
                    }
                    SupabaseAuthResult(
                        ok = true,
                        configured = true,
                        authenticated = false,
                        email = cleanEmail,
                        message = "Magic link / OTP sent to $cleanEmail."
                    )
                }
            } catch (e: Exception) {
                SupabaseAuthResult(
                    ok = false,
                    configured = true,
                    error = e.message ?: "Failed to send magic link."
                )
            }
        }

    suspend fun signOutSupabase(): SupabaseAuthResult = withContext(Dispatchers.IO) {
        if (!localStore.isSupabaseConfigured()) {
            localStore.clearSupabaseSession()
            return@withContext SupabaseAuthResult(
                ok = true,
                configured = false,
                authenticated = false,
                message = "Signed out (local-only mode)."
            )
        }
        val token = localStore.getSupabaseAccessToken()
        if (token.isNotBlank()) {
            try {
                val req = Request.Builder()
                    .url("${localStore.getSupabaseUrl()}/auth/v1/logout")
                    .header("apikey", localStore.getSupabaseAnonKey())
                    .header("Authorization", "Bearer $token")
                    .post("{}".toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().close()
            } catch (_: Exception) {
            }
        }
        localStore.clearSupabaseSession()
        SupabaseAuthResult(
            ok = true,
            configured = true,
            authenticated = false,
            message = "Signed out of Supabase Cloud."
        )
    }

    suspend fun refreshSupabaseSession(): Boolean = withContext(Dispatchers.IO) {
        if (!localStore.isSupabaseConfigured()) return@withContext false
        val refreshToken = localStore.getSupabaseRefreshToken()
        if (refreshToken.isBlank()) return@withContext false
        try {
            val payload = JSONObject().apply {
                put("refresh_token", refreshToken)
            }
            val req = Request.Builder()
                .url("${localStore.getSupabaseUrl()}/auth/v1/token?grant_type=refresh_token")
                .header("apikey", localStore.getSupabaseAnonKey())
                .header("Content-Type", "application/json")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return@withContext false
                val obj = safeJsonObject(res.body?.string().orEmpty())
                val newAccess = obj.optString("access_token", "")
                val newRefresh = obj.optString("refresh_token", refreshToken)
                val userObj = obj.optJSONObject("user")
                val uid = userObj?.optString("id", localStore.getSupabaseUserId()) ?: localStore.getSupabaseUserId()
                val email = userObj?.optString("email", localStore.getSupabaseUserEmail()) ?: localStore.getSupabaseUserEmail()
                if (newAccess.isBlank() || uid.isBlank()) return@withContext false
                localStore.saveSupabaseSession(newAccess, newRefresh, uid, email)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private suspend fun executeSupabaseAuthedRequest(
        method: String,
        pathAndQuery: String,
        jsonBody: String? = null,
        extraHeaders: Map<String, String> = emptyMap()
    ): Pair<Int, String> {
        val base = localStore.getSupabaseUrl()
        val anonKey = localStore.getSupabaseAnonKey()
        fun runCall(accessToken: String): Pair<Int, String> {
            val builder = Request.Builder()
                .url("$base$pathAndQuery")
                .header("apikey", anonKey)
                .header("Authorization", "Bearer $accessToken")
                .header("Content-Type", "application/json")
            for ((k, v) in extraHeaders) {
                builder.header(k, v)
            }
            when (method.uppercase(Locale.US)) {
                "GET" -> builder.get()
                "DELETE" -> builder.delete()
                else -> builder.method(
                    method.uppercase(Locale.US),
                    (jsonBody ?: "{}").toRequestBody(JSON_MEDIA_TYPE)
                )
            }
            return httpClient.newCall(builder.build()).execute().use { res ->
                res.code to (res.body?.string().orEmpty())
            }
        }

        val firstToken = localStore.getSupabaseAccessToken()
        val first = runCall(firstToken)
        if (first.first == 401 && refreshSupabaseSession()) {
            return runCall(localStore.getSupabaseAccessToken())
        }
        return first
    }

    suspend fun pushSupabaseCloudSync(): SupabaseSyncResult = withContext(Dispatchers.IO) {
        if (!localStore.isSupabaseConfigured()) {
            return@withContext SupabaseSyncResult(
                ok = false,
                configured = false,
                authenticated = false,
                source = "local",
                message = "Supabase is not configured. Continuing with local storage & 6-char sync codes."
            )
        }
        val userId = localStore.getSupabaseUserId()
        val token = localStore.getSupabaseAccessToken()
        if (userId.isBlank() || token.isBlank()) {
            return@withContext SupabaseSyncResult(
                ok = false,
                configured = true,
                authenticated = false,
                source = "local",
                message = "Sign in to Supabase to push cloud progress."
            )
        }

        try {
            var synced = 0
            val tableErrors = mutableListOf<String>()
            val mergePrefer = mapOf("Prefer" to "resolution=merge-duplicates,return=minimal")
            val profile = localStore.getSocialProfile()

            // 1. profiles (on_conflict=id)
            val profileBody = JSONObject().apply {
                put("id", userId)
                put("handle", profile.handle)
                put("display_name", profile.displayName)
                put("role", profile.role)
                put("city_or_country", profile.cityOrCountry)
                put("preferred_theme", if (localStore.isDarkTheme()) "dark" else "light")
            }.toString()
            val (pCode, pResp) = executeSupabaseAuthedRequest(
                "POST",
                "/rest/v1/profiles?on_conflict=id",
                profileBody,
                mergePrefer
            )
            if (pCode in 200..299) {
                synced++
            } else if (pCode == 401) {
                return@withContext SupabaseSyncResult(false, true, false, "local", error = "Session expired: $pResp")
            } else {
                tableErrors.add("profiles ($pCode): ${pResp.take(160)}")
            }

            // 2. watch_progress (on_conflict=user_id,video_id, duration_seconds > 0, progress_percent 0..100)
            val watchItems = localStore.db.watchProgressDao().getAll().take(60)
            if (watchItems.isNotEmpty()) {
                val arr = JSONArray()
                for (w in watchItems) {
                    if (w.videoId.isBlank()) continue
                    arr.put(
                        JSONObject().apply {
                            put("user_id", userId)
                            put("video_id", w.videoId)
                            put("title", w.title.ifBlank { "DevTube Video" })
                            put("channel", w.channel.ifBlank { "DevTube" })
                            put("thumbnail_url", w.thumbnailUrl)
                            put("category", w.category)
                            put("domain", w.domain)
                            put("duration_seconds", maxOf(w.durationSec, 1))
                            put("current_time_seconds", maxOf(w.currentTimeSec, 0))
                            put("progress_percent", w.progressPercent.coerceIn(0, 100))
                            put("completed", w.completed)
                            put("last_watched_at", formatIsoUtc(w.lastWatchedAt))
                        }
                    )
                }
                if (arr.length() > 0) {
                    val (wCode, wResp) = executeSupabaseAuthedRequest(
                        "POST",
                        "/rest/v1/watch_progress?on_conflict=user_id,video_id",
                        arr.toString(),
                        mergePrefer
                    )
                    if (wCode in 200..299) {
                        synced += arr.length()
                    } else if (wCode == 401) {
                        return@withContext SupabaseSyncResult(false, true, false, "local", error = "Session expired: $wResp")
                    } else {
                        tableErrors.add("watch_progress ($wCode): ${wResp.take(160)}")
                    }
                }
            }

            // 3. flashcards (on_conflict=id, status in new|learning|mastered, homogeneous keys for PGRST102)
            val flashcards = localStore.db.flashcardDao().getAll().take(200)
            if (flashcards.isNotEmpty()) {
                val arr = JSONArray()
                for (fc in flashcards) {
                    if (fc.id.isBlank()) continue
                    val validStatus = when (fc.status.lowercase(Locale.US)) {
                        "learning", "mastered" -> fc.status.lowercase(Locale.US)
                        else -> "new"
                    }
                    arr.put(
                        JSONObject().apply {
                            put("id", fc.id)
                            put("user_id", userId)
                            put("front", fc.front.ifBlank { "Question" })
                            put("back", fc.back.ifBlank { "Answer" })
                            put("domain", fc.domain.ifBlank { "Software Engineering Practice" })
                            put("category", fc.category.ifBlank { "Core Engineering" })
                            put("video_id", if (fc.videoId.isBlank()) JSONObject.NULL else fc.videoId)
                            put("video_title", if (fc.videoTitle.isBlank()) JSONObject.NULL else fc.videoTitle)
                            put("status", validStatus)
                            put("reviews", maxOf(fc.reviews, 0))
                            put(
                                "last_reviewed_at",
                                if (fc.lastReviewedAt <= 0L) JSONObject.NULL else formatIsoUtc(fc.lastReviewedAt)
                            )
                            put("next_review_at", formatIsoUtc(fc.nextReviewAt))
                        }
                    )
                }
                if (arr.length() > 0) {
                    val (fCode, fResp) = executeSupabaseAuthedRequest(
                        "POST",
                        "/rest/v1/flashcards?on_conflict=id",
                        arr.toString(),
                        mergePrefer
                    )
                    if (fCode in 200..299) {
                        synced += arr.length()
                    } else if (fCode == 401) {
                        return@withContext SupabaseSyncResult(false, true, false, "local", error = "Session expired: $fResp")
                    } else {
                        tableErrors.add("flashcards ($fCode): ${fResp.take(160)}")
                    }
                }
            }

            // 4. video_comments (on_conflict=id, homogeneous keys for PGRST102)
            val comments = localStore.db.videoCommentDao().getAll().take(100)
            if (comments.isNotEmpty()) {
                val arr = JSONArray()
                for (c in comments) {
                    val bodyText = c.text.trim()
                    if (c.id.isBlank() || c.videoId.isBlank() || bodyText.isEmpty()) continue
                    arr.put(
                        JSONObject().apply {
                            put("id", c.id)
                            put("user_id", userId)
                            put("video_id", c.videoId)
                            put("author_name", c.authorName.ifBlank { profile.displayName })
                            put("author_handle", c.authorHandle.ifBlank { profile.handle })
                            put("author_role", if (c.authorRole.isBlank()) JSONObject.NULL else c.authorRole)
                            put("body", bodyText.take(4000))
                            put(
                                "timestamp_seconds",
                                if (c.timestampSeconds == null || c.timestampSeconds < 0) JSONObject.NULL else c.timestampSeconds
                            )
                            put("code_snippet", if (c.codeSnippet.isNullOrBlank()) JSONObject.NULL else c.codeSnippet)
                            put("upvotes", maxOf(c.upvotes, 0))
                            put("created_at", formatIsoUtc(c.createdAt))
                        }
                    )
                }
                if (arr.length() > 0) {
                    val (cCode, cResp) = executeSupabaseAuthedRequest(
                        "POST",
                        "/rest/v1/video_comments?on_conflict=id",
                        arr.toString(),
                        mergePrefer
                    )
                    if (cCode in 200..299) {
                        synced += arr.length()
                    } else if (cCode == 401) {
                        return@withContext SupabaseSyncResult(false, true, false, "local", error = "Session expired: $cResp")
                    } else {
                        tableErrors.add("video_comments ($cCode): ${cResp.take(160)}")
                    }
                }
            }

            // 5. channel_follows (on_conflict=user_id,channel_id)
            val follows = localStore.getFollowedChannelIds()
            if (follows.isNotEmpty()) {
                val arr = JSONArray()
                for (cid in follows) {
                    if (cid.isBlank()) continue
                    arr.put(
                        JSONObject().apply {
                            put("user_id", userId)
                            put("channel_id", cid)
                        }
                    )
                }
                if (arr.length() > 0) {
                    val (flCode, flResp) = executeSupabaseAuthedRequest(
                        "POST",
                        "/rest/v1/channel_follows?on_conflict=user_id,channel_id",
                        arr.toString(),
                        mergePrefer
                    )
                    if (flCode in 200..299) {
                        synced += arr.length()
                    } else if (flCode == 401) {
                        return@withContext SupabaseSyncResult(false, true, false, "local", error = "Session expired: $flResp")
                    } else {
                        tableErrors.add("channel_follows ($flCode): ${flResp.take(160)}")
                    }
                }
            }

            if (tableErrors.isNotEmpty()) {
                val summary = tableErrors.joinToString("; ")
                return@withContext SupabaseSyncResult(
                    ok = false,
                    configured = true,
                    authenticated = true,
                    source = "supabase",
                    syncedRecords = synced,
                    error = "Partial sync errors: $summary",
                    message = "Synced $synced items with errors: $summary"
                )
            }

            SupabaseSyncResult(
                ok = true,
                configured = true,
                authenticated = true,
                source = "supabase",
                syncedRecords = synced,
                message = "Synced $synced items to Supabase Cloud."
            )
        } catch (e: Exception) {
            SupabaseSyncResult(
                ok = false,
                configured = true,
                authenticated = true,
                source = "local",
                error = e.message ?: "Supabase cloud push failed."
            )
        }
    }

    suspend fun pullSupabaseCloudSync(): SupabaseSyncResult = withContext(Dispatchers.IO) {
        if (!localStore.isSupabaseConfigured()) {
            return@withContext SupabaseSyncResult(
                ok = false,
                configured = false,
                authenticated = false,
                source = "local",
                message = "Supabase is not configured. Using local storage & 6-char sync codes."
            )
        }
        val userId = localStore.getSupabaseUserId()
        val token = localStore.getSupabaseAccessToken()
        if (userId.isBlank() || token.isBlank()) {
            return@withContext SupabaseSyncResult(
                ok = false,
                configured = true,
                authenticated = false,
                source = "local",
                message = "Sign in to Supabase to pull cloud progress."
            )
        }

        try {
            var pulled = 0
            val encUserId = URLEncoder.encode(userId, "UTF-8")

            // 1. profiles
            val (pCode, pBody) = executeSupabaseAuthedRequest(
                "GET",
                "/rest/v1/profiles?id=eq.$encUserId&select=*"
            )
            if (pCode in 200..299) {
                val pArr = safeJsonArray(pBody)
                val row = pArr.optJSONObject(0)
                if (row != null) {
                    val cur = localStore.getSocialProfile()
                    localStore.saveSocialProfile(
                        SocialProfileDto(
                            handle = row.optString("handle", cur.handle),
                            displayName = row.optString("display_name", cur.displayName),
                            role = row.optString("role", cur.role),
                            cityOrCountry = row.optString("city_or_country", cur.cityOrCountry)
                        )
                    )
                    pulled++
                }
            }

            // 2. channel_follows
            val (flCode, flBody) = executeSupabaseAuthedRequest(
                "GET",
                "/rest/v1/channel_follows?user_id=eq.$encUserId&select=channel_id"
            )
            if (flCode in 200..299) {
                val arr = safeJsonArray(flBody)
                val remoteIds = mutableListOf<String>()
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.optString("channel_id", "")?.takeIf { it.isNotBlank() }?.let {
                        remoteIds.add(it)
                    }
                }
                if (remoteIds.isNotEmpty()) {
                    val merged = (remoteIds + localStore.getFollowedChannelIds()).distinct()
                    localStore.setFollowedChannelIds(merged)
                    pulled += remoteIds.size
                }
            }

            // 3. watch_progress
            val (wCode, wBody) = executeSupabaseAuthedRequest(
                "GET",
                "/rest/v1/watch_progress?user_id=eq.$encUserId&order=last_watched_at.desc&limit=60"
            )
            val remoteWatch = mutableListOf<WatchProgressDto>()
            if (wCode in 200..299) {
                val arr = safeJsonArray(wBody)
                for (i in 0 until arr.length()) {
                    val row = arr.optJSONObject(i) ?: continue
                    val vid = row.optString("video_id", "")
                    if (vid.isBlank()) continue
                    remoteWatch.add(
                        WatchProgressDto(
                            videoId = vid,
                            title = row.optString("title", "Untitled Video"),
                            channel = row.optString("channel", "DevTube"),
                            thumbnailUrl = row.optString("thumbnail_url", ""),
                            category = row.optString("category", ""),
                            domain = row.optString("domain", ""),
                            duration = maxOf(row.optInt("duration_seconds", 600), 1),
                            currentTime = maxOf(row.optInt("current_time_seconds", 0), 0),
                            progressPercent = row.optInt("progress_percent", 0).coerceIn(0, 100),
                            completed = row.optBoolean("completed", false),
                            lastWatchedAt = parseIsoUtc(row.optString("last_watched_at", ""))
                        )
                    )
                }
                pulled += remoteWatch.size
            }

            // 4. flashcards
            val (fCode, fBody) = executeSupabaseAuthedRequest(
                "GET",
                "/rest/v1/flashcards?user_id=eq.$encUserId&order=created_at.desc&limit=200"
            )
            val remoteCards = mutableListOf<FlashcardDto>()
            if (fCode in 200..299) {
                val arr = safeJsonArray(fBody)
                for (i in 0 until arr.length()) {
                    val row = arr.optJSONObject(i) ?: continue
                    val cid = row.optString("id", "")
                    if (cid.isBlank()) continue
                    val status = when (row.optString("status", "new").lowercase(Locale.US)) {
                        "learning", "mastered" -> row.optString("status").lowercase(Locale.US)
                        else -> "new"
                    }
                    remoteCards.add(
                        FlashcardDto(
                            id = cid,
                            front = row.optString("front", ""),
                            back = row.optString("back", ""),
                            domain = row.optString("domain", "Software Engineering Practice"),
                            category = row.optString("category", "Core Engineering"),
                            videoId = if (row.isNull("video_id")) "" else row.optString("video_id", ""),
                            videoTitle = if (row.isNull("video_title")) "" else row.optString("video_title", ""),
                            status = status,
                            reviews = maxOf(row.optInt("reviews", 0), 0),
                            lastReviewedAt = if (row.isNull("last_reviewed_at")) 0L else parseIsoUtc(row.optString("last_reviewed_at", "")),
                            nextReviewAt = parseIsoUtc(row.optString("next_review_at", "")),
                            createdAt = parseIsoUtc(row.optString("created_at", ""))
                        )
                    )
                }
                pulled += remoteCards.size
            }

            if (remoteWatch.isNotEmpty() || remoteCards.isNotEmpty()) {
                localStore.applySyncSnapshot(
                    SyncSnapshotDto(
                        watchHistory = remoteWatch,
                        flashcards = remoteCards
                    )
                )
            }

            // 5. video_comments
            val (cCode, cBody) = executeSupabaseAuthedRequest(
                "GET",
                "/rest/v1/video_comments?user_id=eq.$encUserId&order=created_at.desc&limit=100"
            )
            if (cCode in 200..299) {
                val arr = safeJsonArray(cBody)
                val remoteComments = mutableListOf<VideoDiscussionCommentDto>()
                for (i in 0 until arr.length()) {
                    val row = arr.optJSONObject(i) ?: continue
                    val cid = row.optString("id", "")
                    val vid = row.optString("video_id", "")
                    val bodyText = row.optString("body", "")
                    if (cid.isBlank() || vid.isBlank() || bodyText.isBlank()) continue
                    val ts = if (!row.isNull("timestamp_seconds") && row.has("timestamp_seconds")) {
                        row.optInt("timestamp_seconds", -1).takeIf { it >= 0 }
                    } else {
                        null
                    }
                    remoteComments.add(
                        VideoDiscussionCommentDto(
                            id = cid,
                            videoId = vid,
                            authorName = row.optString("author_name", "DevTube Builder"),
                            authorHandle = row.optString("author_handle", "@dev_builder"),
                            authorRole = if (row.isNull("author_role")) "" else row.optString("author_role", ""),
                            text = bodyText,
                            timestampSeconds = ts,
                            codeSnippet = if (row.isNull("code_snippet")) null else row.optString("code_snippet", "").takeIf { it.isNotBlank() },
                            upvotes = maxOf(row.optInt("upvotes", 1), 0),
                            createdAt = parseIsoUtc(row.optString("created_at", ""))
                        )
                    )
                }
                if (remoteComments.isNotEmpty()) {
                    localStore.upsertVideoComments(remoteComments)
                    pulled += remoteComments.size
                }
            }

            SupabaseSyncResult(
                ok = true,
                configured = true,
                authenticated = true,
                source = "supabase",
                pulledRecords = pulled,
                message = "Pulled $pulled cloud records from Supabase."
            )
        } catch (e: Exception) {
            SupabaseSyncResult(
                ok = false,
                configured = true,
                authenticated = true,
                source = "local",
                error = e.message ?: "Supabase cloud pull failed."
            )
        }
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

    private fun safeJsonObject(raw: String): JSONObject = try {
        JSONObject(raw)
    } catch (_: Exception) {
        JSONObject()
    }

    private fun safeJsonArray(raw: String): JSONArray = try {
        JSONArray(raw)
    } catch (_: Exception) {
        JSONArray()
    }

    private fun formatIsoUtc(epochMs: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date(epochMs))
    }

    private fun parseIsoUtc(iso: String): Long {
        if (iso.isBlank()) return System.currentTimeMillis()
        val normalized = iso.trim()
            .replace(Regex("""\.\d+(?=Z|[+-]\d{2}:?\d{2})"""), "")
            .replace(Regex("""([+-]\d{2}):(\d{2})$"""), "$1$2")
        val patterns = listOf(
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ssZ",
            "yyyy-MM-dd HH:mm:ss"
        )
        for (p in patterns) {
            try {
                val fmt = SimpleDateFormat(p, Locale.US)
                fmt.timeZone = TimeZone.getTimeZone("UTC")
                val d = fmt.parse(normalized)
                if (d != null) return d.time
            } catch (_: Exception) {
            }
        }
        return System.currentTimeMillis()
    }

    companion object {
        val VALID_ID_REGEX = Regex("^[a-zA-Z0-9_-]{11}$")
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
