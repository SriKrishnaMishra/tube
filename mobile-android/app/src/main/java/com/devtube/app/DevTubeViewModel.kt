package com.devtube.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.devtube.app.data.AwesomeWebsiteDto
import com.devtube.app.data.BlockRuleDto
import com.devtube.app.data.BlockRuleMatcher
import com.devtube.app.data.CatalogSeedLoader
import com.devtube.app.data.CoWatchRoomDto
import com.devtube.app.data.CommunityPostDto
import com.devtube.app.data.CreatorChannelDto
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.DomainDto
import com.devtube.app.data.FlashcardDto
import com.devtube.app.data.GroqCurateResponseDto
import com.devtube.app.data.NotificationEntity
import com.devtube.app.data.RoadmapDto
import com.devtube.app.data.RoleTrackFilter
import com.devtube.app.data.SocialProfileDto
import com.devtube.app.data.StudyQueueItemDto
import com.devtube.app.data.StudyStreakDto
import com.devtube.app.data.SubCategoryDto
import com.devtube.app.data.SupabaseConfigDto
import com.devtube.app.data.TranscriptResponseDto
import com.devtube.app.data.VaultImportResult
import com.devtube.app.data.VideoDiscussionCommentDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.VideoNoteVaultDto
import com.devtube.app.data.VideoSummaryResponseDto
import com.devtube.app.data.WatchProgressDto
import com.devtube.app.data.toDto
import com.devtube.app.data.toEntity
import com.devtube.app.network.CatalogDeltaWorker
import com.devtube.app.network.DevTubeApiClient
import com.devtube.app.network.RealtimeConnectionState
import com.devtube.app.network.RealtimeSyncManager
import com.devtube.app.network.RealtimeTransportMode
import com.devtube.app.player.DevTubeMediaService
import com.devtube.app.player.DevTubePlayerController
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.roundToInt

data class DomainMetricItem(
    val domain: String,
    val count: Int,
    val watchedCount: Int
)

data class DailyActivityPoint(
    val label: String,
    val isoDate: String,
    val count: Int
)

data class CreatorMetricItem(
    val channel: String,
    val count: Int
)

data class AnalyticsSummary(
    val videosStudied: Int,
    val streakDays: Int,
    val totalReviews: Int,
    val masteredCards: Int,
    val totalCards: Int,
    val completedSteps: Int,
    val totalSteps: Int,
    val readinessPct: Int,
    val domainBreakdown: List<DomainMetricItem>,
    val weeklyActivity: List<DailyActivityPoint>,
    val topCreators: List<CreatorMetricItem>,
    val continueWatching: List<WatchProgressDto>,
    val readinessMarkdown: String
)

data class MainUiState(
    val isInitialized: Boolean = false,
    val isDarkTheme: Boolean = true,
    val backgroundAudioEnabled: Boolean = true,
    val liveSiteUrl: String = DevTubeLocalStore.DEFAULT_SITE_URL,
    val syncCode: String = "",
    val selectedDomainName: String = "All",
    val selectedCategoryId: Int? = null,
    val selectedRoleTrack: RoleTrackFilter = RoleTrackFilter.ALL,
    val domains: List<DomainDto> = emptyList(),
    val categories: List<SubCategoryDto> = emptyList(),
    val channels: List<CreatorChannelDto> = emptyList(),
    val websites: List<AwesomeWebsiteDto> = emptyList(),
    val liveUploads: List<VideoItemDto> = emptyList(),
    val isLoadingLiveUploads: Boolean = false,
    val searchQuery: String = "",
    val searchResults: List<VideoItemDto> = emptyList(),
    val isSearching: Boolean = false,
    val selectedChannel: CreatorChannelDto? = null,
    val channelVideos: List<VideoItemDto> = emptyList(),
    val isLoadingChannel: Boolean = false,
    val groqResult: GroqCurateResponseDto? = null,
    val isCuratingAi: Boolean = false,
    val activeTranscript: TranscriptResponseDto? = null,
    val activeSummary: VideoSummaryResponseDto? = null,
    val isLoadingSummary: Boolean = false,
    val relatedVideos: List<VideoItemDto> = emptyList(),
    val isLoadingComments: Boolean = false,
    val coWatchRoom: CoWatchRoomDto? = null,
    val isCoWatchHost: Boolean = false,
    val studyStreak: StudyStreakDto = StudyStreakDto(),
    val socialProfile: SocialProfileDto = SocialProfileDto(),
    val supabaseConfig: SupabaseConfigDto = SupabaseConfigDto(),
    val isSupabaseBusy: Boolean = false,
    val supabaseStatusMessage: String? = null,
    val statusBanner: String? = null,
    val showNotificationsSheet: Boolean = false
)

@OptIn(ExperimentalCoroutinesApi::class)
class DevTubeViewModel(application: Application) : AndroidViewModel(application) {
    val localStore = DevTubeLocalStore(application)
    val apiClient = DevTubeApiClient(localStore)
    val syncManager = RealtimeSyncManager(localStore)

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        encodeDefaults = true
    }

    private val _uiState = MutableStateFlow(
        MainUiState(
            isDarkTheme = localStore.isDarkTheme(),
            backgroundAudioEnabled = localStore.isBackgroundAudioEnabled(),
            liveSiteUrl = localStore.getLiveSiteUrl(),
            syncCode = localStore.getSyncCode(),
            studyStreak = localStore.getStudyStreak(),
            socialProfile = localStore.getSocialProfile(),
            supabaseConfig = localStore.getSupabaseConfigStatus()
        )
    )
    val uiState: StateFlow<MainUiState> = _uiState.asStateFlow()

    val connectionState: StateFlow<RealtimeConnectionState> = syncManager.connectionState
    val transportMode: StateFlow<RealtimeTransportMode> = syncManager.transportMode

    val videosFlow: StateFlow<List<VideoItemDto>> = localStore.db.videoDao().observeAll()
        .map { list -> list.map { it.toDto(json) } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val watchHistoryFlow: StateFlow<List<WatchProgressDto>> = localStore.db.watchProgressDao().observeHistory()
        .map { list -> list.map { it.toDto() } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val flashcardsFlow: StateFlow<List<FlashcardDto>> = localStore.db.flashcardDao().observeAll()
        .map { list -> list.map { it.toDto() } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val roadmapsFlow: StateFlow<List<RoadmapDto>> = localStore.db.roadmapDao().observeAll()
        .map { list -> list.map { it.toDto(json) } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val notificationsFlow: StateFlow<List<NotificationEntity>> = localStore.db.notificationDao().observeAll()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val communityPostsFlow: StateFlow<List<CommunityPostDto>> = localStore.observeCommunityPosts()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val blockRulesFlow: StateFlow<List<BlockRuleDto>> = localStore.observeBlockRules()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val studyQueueFlow: StateFlow<List<StudyQueueItemDto>> = localStore.observeStudyQueue()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val activeVideoIdFlow = DevTubePlayerController.state
        .map { it.activeVideo?.videoId.orEmpty() }
        .distinctUntilChanged()

    val currentVideoNoteFlow: StateFlow<VideoNoteVaultDto?> = activeVideoIdFlow
        .flatMapLatest { vid ->
            if (vid.isBlank()) flowOf(null) else localStore.observeVideoNote(vid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val currentVideoCommentsFlow: StateFlow<List<VideoDiscussionCommentDto>> = activeVideoIdFlow
        .flatMapLatest { vid ->
            if (vid.isBlank()) flowOf(emptyList()) else localStore.observeVideoComments(vid)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private var coWatchPollingJob: Job? = null

    init {
        DevTubePlayerController.setBackgroundAudioEnabled(localStore.isBackgroundAudioEnabled())

        DevTubePlayerController.onProgressPersist = { video, currentSec, durationSec ->
            viewModelScope.launch {
                localStore.upsertWatchProgressMonotonic(video, currentSec, durationSec)
            }
        }

        DevTubePlayerController.onExternalVideoIntercepted = { vid ->
            playVideoByUrlOrId(vid)
        }

        viewModelScope.launch {
            val seed = CatalogSeedLoader.loadAndSeedDatabase(getApplication(), localStore)
            localStore.ensureCommunitySeeds()
            _uiState.update {
                it.copy(
                    isInitialized = true,
                    domains = seed.domains,
                    categories = seed.categories,
                    channels = seed.channels,
                    websites = seed.websites,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    socialProfile = localStore.getSocialProfile()
                )
            }
            CatalogDeltaWorker.schedulePeriodicSync(getApplication())
            refreshLiveUploads()
        }

        viewModelScope.launch {
            syncManager.eventsFlow.collect { ev ->
                if (ev.type == "reload" || ev.type == "CATALOG_DELTA") {
                    refreshLiveUploads()
                }
            }
        }
    }

    fun clearStatusBanner() {
        _uiState.update { it.copy(statusBanner = null) }
    }

    fun setShowNotificationsSheet(show: Boolean) {
        _uiState.update { it.copy(showNotificationsSheet = show) }
        if (show) {
            viewModelScope.launch { localStore.db.notificationDao().markAllRead() }
        }
    }

    fun clearAllNotifications() {
        viewModelScope.launch { localStore.db.notificationDao().clearAll() }
    }

    fun toggleTheme() {
        val next = !_uiState.value.isDarkTheme
        localStore.setDarkTheme(next)
        _uiState.update { it.copy(isDarkTheme = next) }
    }

    fun toggleBackgroundAudio() {
        val next = !_uiState.value.backgroundAudioEnabled
        localStore.setBackgroundAudioEnabled(next)
        DevTubePlayerController.setBackgroundAudioEnabled(next)
        _uiState.update { it.copy(backgroundAudioEnabled = next) }
    }

    fun updateLiveSiteUrl(url: String) {
        localStore.setLiveSiteUrl(url)
        val clean = localStore.getLiveSiteUrl()
        _uiState.update { it.copy(liveSiteUrl = clean, statusBanner = "Live Sync URL updated to $clean") }
        syncManager.reconnectNow()
        refreshLiveUploads()
    }

    fun selectDomain(domainName: String) {
        _uiState.update { it.copy(selectedDomainName = domainName, selectedCategoryId = null) }
    }

    fun selectCategory(categoryId: Int?) {
        _uiState.update { it.copy(selectedCategoryId = categoryId) }
    }

    fun selectRoleTrack(track: RoleTrackFilter) {
        _uiState.update { it.copy(selectedRoleTrack = track) }
    }

    fun refreshLiveUploads() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingLiveUploads = true) }
            val uploads = apiClient.fetchLiveUploads(limit = 20)
            if (uploads.isNotEmpty()) {
                localStore.db.videoDao().insertMissing(uploads.map { it.toEntity(json, isCustom = false) })
            }
            _uiState.update { it.copy(liveUploads = uploads, isLoadingLiveUploads = false) }
        }
    }

    fun playVideo(video: VideoItemDto, startSec: Int = 0) {
        viewModelScope.launch {
            val savedProgress = localStore.db.watchProgressDao().findById(video.videoId)
            val resumeSec = if (startSec > 0) {
                startSec
            } else if (savedProgress != null && !savedProgress.completed && savedProgress.currentTimeSec > 10) {
                savedProgress.currentTimeSec
            } else {
                0
            }
            DevTubePlayerController.openVideo(video, resumeSec, expand = true)
            DevTubeMediaService.ensureStarted(getApplication())

            // Load chapters, transcript, related videos & Q&A comments in parallel
            _uiState.update {
                it.copy(
                    activeTranscript = null,
                    activeSummary = null,
                    relatedVideos = emptyList(),
                    isLoadingComments = true
                )
            }
            launch {
                val tx = apiClient.fetchTranscriptAndChapters(video.videoId)
                _uiState.update { it.copy(activeTranscript = tx) }
            }
            launch {
                val rel = apiClient.fetchRelatedVideos(video.videoId)
                _uiState.update { it.copy(relatedVideos = rel) }
            }
            launch {
                apiClient.fetchVideoComments(video.videoId)
                _uiState.update { it.copy(isLoadingComments = false) }
            }
            if (_uiState.value.isCoWatchHost && _uiState.value.coWatchRoom != null) {
                publishHostCoWatchState("PLAYING", resumeSec.toDouble(), video.videoId)
            }
        }
    }

    fun playVideoByUrlOrId(rawInput: String, startSec: Int = 0) {
        viewModelScope.launch {
            _uiState.update { it.copy(statusBanner = "Resolving YouTube stream...") }
            val resolved = apiClient.resolveVideoMetadata(rawInput)
            if (resolved == null) {
                _uiState.update { it.copy(statusBanner = "Could not extract a valid 11-char YouTube ID.") }
                return@launch
            }
            localStore.db.videoDao().upsert(resolved.toEntity(json, isCustom = true))
            _uiState.update { it.copy(statusBanner = null) }
            playVideo(resolved, startSec)
        }
    }

    fun toggleBookmark(video: VideoItemDto) {
        viewModelScope.launch {
            val next = !video.isSaved
            localStore.db.videoDao().setSaved(video.videoId, next)
            _uiState.update {
                it.copy(statusBanner = if (next) "Saved to Library" else "Removed from Library")
            }
        }
    }

    fun toggleLike(video: VideoItemDto) {
        viewModelScope.launch {
            localStore.db.videoDao().setLiked(video.videoId, !video.isLiked)
        }
    }

    fun searchYouTube(query: String) {
        val clean = query.trim()
        if (clean.isEmpty()) return
        if (apiClient.extractYouTubeVideoId(clean) != null) {
            playVideoByUrlOrId(clean)
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(searchQuery = clean, isSearching = true) }
            val results = apiClient.searchLiveYouTube(clean, limit = 24)
            _uiState.update { it.copy(searchResults = results, isSearching = false) }
        }
    }

    fun openChannelHub(channel: CreatorChannelDto) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(selectedChannel = channel, isLoadingChannel = true, channelVideos = emptyList())
            }
            val handle = channel.youtubeChannelId.ifBlank {
                channel.channelUrl.ifBlank {
                    channel.handle.ifBlank { channel.name }
                }
            }
            val live = apiClient.fetchChannelUploads(handle)
            val normHandle = channel.handle.trim().removePrefix("@").lowercase()
            val localMatches = videosFlow.value.filter {
                it.channel.equals(channel.name, ignoreCase = true) ||
                    (normHandle.isNotBlank() && it.tags.any { t -> t.equals(normHandle, ignoreCase = true) })
            }
            val combined = (live + localMatches).distinctBy { it.videoId }
            _uiState.update { it.copy(channelVideos = combined, isLoadingChannel = false) }
        }
    }

    fun closeChannelHub() {
        _uiState.update { it.copy(selectedChannel = null, channelVideos = emptyList()) }
    }

    fun curateWithGroq(role: String, level: String, goal: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isCuratingAi = true) }
            val candidates = videosFlow.value
            val likedIds = candidates.filter { it.isLiked }.map { it.videoId }
            val res = apiClient.curateWithGroq(role, level, goal, candidates, likedIds, limit = 6)
            _uiState.update { it.copy(groqResult = res, isCuratingAi = false) }
        }
    }

    fun generateAiVideoSummaryAndFlashcards(video: VideoItemDto) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingSummary = true) }
            val tx = _uiState.value.activeTranscript
            val chapters = tx?.chapters ?: emptyList()
            val excerpt = tx?.segments?.take(45)?.joinToString(" ") { it.text }.orEmpty()
            val summary = apiClient.summarizeVideo(video, chapters, excerpt)
            _uiState.update { it.copy(activeSummary = summary, isLoadingSummary = false) }

            if (summary.flashcards.isNotEmpty()) {
                val created = summary.flashcards.mapIndexed { idx, fc ->
                    FlashcardDto(
                        id = "ai-${video.videoId}-${System.currentTimeMillis()}-$idx",
                        front = fc.front,
                        back = fc.back,
                        domain = video.domain,
                        category = video.category,
                        videoId = video.videoId,
                        videoTitle = video.title,
                        timestamp = fc.timestamp,
                        status = "new",
                        reviews = 0,
                        nextReviewAt = System.currentTimeMillis(),
                        createdAt = System.currentTimeMillis()
                    )
                }
                created.forEach { localStore.db.flashcardDao().upsert(it.toEntity()) }
                _uiState.update {
                    it.copy(statusBanner = "Generated ${created.size} AI flashcards saved to Study deck.")
                }
            }
        }
    }

    fun reviewFlashcard(card: FlashcardDto, rating: String) {
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            val dayMs = 86_400_000L
            val (nextStatus, delayMs) = when (rating) {
                "again" -> "learning" to 600_000L
                "good" -> (if (card.reviews >= 1) "mastered" else "learning") to (dayMs * (card.reviews + 1))
                else -> "mastered" to (dayMs * 5)
            }
            val updated = card.copy(
                status = nextStatus,
                reviews = card.reviews + 1,
                lastReviewedAt = now,
                nextReviewAt = now + delayMs
            )
            localStore.db.flashcardDao().upsert(updated.toEntity())
            val streak = localStore.incrementStudyReview()
            _uiState.update { it.copy(studyStreak = streak) }
        }
    }

    fun toggleRoadmapStep(roadmap: RoadmapDto, stepId: String) {
        viewModelScope.launch {
            val updatedSteps = roadmap.steps.map {
                if (it.id == stepId) it.copy(completed = !it.completed) else it
            }
            val updated = roadmap.copy(steps = updatedSteps, updatedAt = System.currentTimeMillis())
            localStore.db.roadmapDao().upsert(updated.toEntity(json))
        }
    }

    // --- Video Notes & Timestamp Bookmarks ---
    fun saveVideoNote(video: VideoItemDto, content: String) {
        viewModelScope.launch {
            localStore.saveVideoNoteContent(
                videoId = video.videoId,
                videoTitle = video.title,
                channel = video.channel,
                content = content
            )
        }
    }

    fun addTimestampBookmark(
        video: VideoItemDto,
        timestampSec: Int,
        text: String,
        codeSnippet: String? = null
    ) {
        viewModelScope.launch {
            localStore.addVideoTimestampBookmark(
                videoId = video.videoId,
                videoTitle = video.title,
                channel = video.channel,
                timestampSec = timestampSec,
                text = text,
                codeSnippet = codeSnippet
            )
            _uiState.update { it.copy(statusBanner = "Saved timestamp bookmark.") }
        }
    }

    fun deleteTimestampBookmark(videoId: String, bookmarkId: String) {
        viewModelScope.launch {
            localStore.deleteVideoTimestampBookmark(videoId, bookmarkId)
        }
    }

    fun exportVideoNoteMarkdown(doc: VideoNoteVaultDto): String =
        localStore.exportVideoNoteAsMarkdown(doc)

    // --- Video Q&A Comments ---
    fun loadVideoComments(videoId: String) {
        if (videoId.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingComments = true) }
            apiClient.fetchVideoComments(videoId)
            _uiState.update { it.copy(isLoadingComments = false) }
        }
    }

    fun postVideoComment(
        videoId: String,
        text: String,
        timestampSeconds: Int? = null,
        codeSnippet: String? = null,
        isCommunityNote: Boolean = false
    ) {
        val cleanText = text.trim()
        if (videoId.isBlank() || cleanText.isEmpty()) return
        viewModelScope.launch {
            val localComment = localStore.addLocalVideoComment(
                videoId = videoId,
                text = cleanText,
                timestampSeconds = timestampSeconds,
                codeSnippet = codeSnippet,
                isCommunityNote = isCommunityNote
            )
            apiClient.postVideoComment(localComment)
            _uiState.update { it.copy(statusBanner = "Posted comment to video Q&A.") }
        }
    }

    fun toggleUpvoteVideoComment(commentId: String) {
        viewModelScope.launch {
            localStore.toggleUpvoteVideoComment(commentId)
        }
    }

    // --- Community Feed ---
    fun ensureCommunitySeeds() {
        viewModelScope.launch {
            localStore.ensureCommunitySeeds()
        }
    }

    fun createCommunityPost(
        type: String,
        title: String,
        body: String,
        videoIdOrUrl: String? = null,
        codeSnippet: String? = null,
        cityTag: String? = null,
        languageTag: String? = null
    ) {
        val cleanTitle = title.trim()
        val cleanBody = body.trim()
        if (cleanTitle.isEmpty() || cleanBody.isEmpty()) {
            _uiState.update { it.copy(statusBanner = "Title and description are required.") }
            return
        }
        val extractedVid = videoIdOrUrl?.trim()?.takeIf { it.isNotEmpty() }?.let {
            apiClient.extractYouTubeVideoId(it)
        }
        viewModelScope.launch {
            localStore.createCommunityPost(
                type = type,
                title = cleanTitle,
                body = cleanBody,
                videoId = extractedVid,
                codeSnippet = codeSnippet,
                cityTag = cityTag,
                languageTag = languageTag
            )
            _uiState.update { it.copy(statusBanner = "Published to Community Feed.") }
        }
    }

    fun toggleUpvoteCommunityPost(postId: String) {
        viewModelScope.launch {
            localStore.toggleUpvoteCommunityPost(postId)
        }
    }

    // --- Content Blocking Rules ---
    fun addBlockRule(type: String, value: String) {
        val clean = value.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val added = localStore.addBlockRule(type, clean)
            if (added != null) {
                _uiState.update { it.copy(statusBanner = "Blocked ${added.type}: ${added.value}") }
            }
        }
    }

    fun deleteBlockRule(ruleId: String) {
        viewModelScope.launch {
            localStore.deleteBlockRule(ruleId)
        }
    }

    fun filterBlockedVideos(videos: List<VideoItemDto>, rules: List<BlockRuleDto>): List<VideoItemDto> =
        BlockRuleMatcher.filterVideos(videos, rules)

    // --- Study Queue ---
    fun addToStudyQueue(video: VideoItemDto, playNext: Boolean = false) {
        val activeVid = DevTubePlayerController.state.value.activeVideo?.videoId
        viewModelScope.launch {
            val added = localStore.addToStudyQueue(video, playNext = playNext, afterVideoId = activeVid)
            _uiState.update {
                it.copy(
                    statusBanner = if (added) {
                        if (playNext) "Queued to play next: ${video.title}" else "Added to Study Queue"
                    } else {
                        "Already in Study Queue"
                    }
                )
            }
        }
    }

    fun removeFromStudyQueue(videoId: String) {
        viewModelScope.launch {
            localStore.removeFromStudyQueue(videoId)
        }
    }

    fun moveStudyQueueItem(videoId: String, moveUp: Boolean) {
        viewModelScope.launch {
            localStore.moveStudyQueueItem(videoId, moveUp)
        }
    }

    fun clearStudyQueue() {
        viewModelScope.launch {
            localStore.clearStudyQueue()
            _uiState.update { it.copy(statusBanner = "Cleared Study Queue.") }
        }
    }

    fun playQueueItem(item: StudyQueueItemDto) {
        playVideo(
            VideoItemDto(
                id = "queue-${item.videoId}",
                videoId = item.videoId,
                title = item.title,
                channel = item.channel,
                domain = item.domain,
                category = item.category,
                duration = item.duration,
                thumbnailUrl = item.thumbnailUrl
            )
        )
    }

    // --- JSON Vault Backup ---
    suspend fun exportVaultJson(): String = localStore.exportVaultJson()

    fun importVaultJson(raw: String, onDone: ((VaultImportResult) -> Unit)? = null) {
        viewModelScope.launch {
            val res = localStore.importVaultJson(raw)
            _uiState.update {
                it.copy(
                    isDarkTheme = localStore.isDarkTheme(),
                    studyStreak = localStore.getStudyStreak(),
                    statusBanner = if (res.success) {
                        "Vault restored: ${res.notesCount} notes, ${res.flashcardsCount} cards, ${res.historyCount} watched, ${res.blockRulesCount} rules."
                    } else {
                        res.error ?: "Invalid DevTube vault JSON."
                    }
                )
            }
            onDone?.invoke(res)
        }
    }

    // --- Social Profile & Optional Supabase Cloud Auth/Sync ---
    fun saveSocialProfile(profile: SocialProfileDto) {
        localStore.saveSocialProfile(profile)
        val saved = localStore.getSocialProfile()
        _uiState.update {
            it.copy(socialProfile = saved, statusBanner = "Saved builder profile (${saved.handle}).")
        }
    }

    fun saveSupabaseSettings(url: String, anonKey: String) {
        localStore.setSupabaseUrl(url)
        localStore.setSupabaseAnonKey(anonKey)
        val cfg = localStore.getSupabaseConfigStatus()
        _uiState.update {
            it.copy(
                supabaseConfig = cfg,
                supabaseStatusMessage = if (cfg.configured) {
                    "Supabase endpoint saved. Sign in or send magic link."
                } else {
                    "Local-only mode: enter valid https:// URL and anon key to enable cloud sync."
                }
            )
        }
    }

    fun signInSupabaseWithPassword(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true, supabaseStatusMessage = null) }
            val res = apiClient.signInSupabaseWithPassword(email, password)
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    supabaseStatusMessage = if (res.ok) res.message else (res.error ?: "Sign-in failed."),
                    statusBanner = if (res.ok) res.message else res.error
                )
            }
        }
    }

    fun signUpSupabaseWithPassword(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true, supabaseStatusMessage = null) }
            val res = apiClient.signUpSupabaseWithPassword(email, password)
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    supabaseStatusMessage = if (res.ok) res.message else (res.error ?: "Sign-up failed."),
                    statusBanner = if (res.ok) res.message else res.error
                )
            }
        }
    }

    fun sendSupabaseMagicLink(email: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true, supabaseStatusMessage = null) }
            val res = apiClient.sendSupabaseMagicLink(email)
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    supabaseStatusMessage = if (res.ok) res.message else (res.error ?: "Magic link failed."),
                    statusBanner = if (res.ok) res.message else res.error
                )
            }
        }
    }

    fun signOutSupabase() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true) }
            val res = apiClient.signOutSupabase()
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    supabaseStatusMessage = res.message,
                    statusBanner = res.message
                )
            }
        }
    }

    fun pushSupabaseCloudSync() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true, supabaseStatusMessage = null) }
            val res = apiClient.pushSupabaseCloudSync()
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    supabaseStatusMessage = if (res.ok) res.message else (res.error ?: res.message),
                    statusBanner = if (res.ok) res.message else (res.error ?: res.message)
                )
            }
        }
    }

    fun pullSupabaseCloudSync() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSupabaseBusy = true, supabaseStatusMessage = null) }
            val res = apiClient.pullSupabaseCloudSync()
            _uiState.update {
                it.copy(
                    isSupabaseBusy = false,
                    supabaseConfig = localStore.getSupabaseConfigStatus(),
                    socialProfile = localStore.getSocialProfile(),
                    supabaseStatusMessage = if (res.ok) res.message else (res.error ?: res.message),
                    statusBanner = if (res.ok) res.message else (res.error ?: res.message)
                )
            }
        }
    }

    // --- Analytics Computation (matches Dashboard.tsx) ---
    fun buildAnalyticsSummary(
        videos: List<VideoItemDto>,
        watchHistory: List<WatchProgressDto>,
        flashcards: List<FlashcardDto>,
        roadmaps: List<RoadmapDto>,
        studyStreak: StudyStreakDto
    ): AnalyticsSummary {
        val masteredCards = flashcards.count { it.status.equals("mastered", ignoreCase = true) }
        val completedSteps = roadmaps.sumOf { rm -> rm.steps.count { it.completed } }
        val totalSteps = roadmaps.sumOf { it.steps.size }
        val readinessPct = minOf(
            100,
            (
                ((masteredCards.toDouble() / maxOf(1, flashcards.size).toDouble()) * 0.5 +
                    (completedSteps.toDouble() / maxOf(1, totalSteps).toDouble()) * 0.5) *
                    100.0
                ).roundToInt()
        )

        val watchedIds = watchHistory.map { it.videoId }.toHashSet()
        val domainCounts = LinkedHashMap<String, Pair<Int, Int>>()
        for (v in videos) {
            val dom = v.domain.ifBlank { "Software Engineering Practice" }
            val prev = domainCounts[dom] ?: (0 to 0)
            val watchedAdd = if (watchedIds.contains(v.videoId)) 1 else 0
            domainCounts[dom] = (prev.first + 1) to (prev.second + watchedAdd)
        }
        for (wp in watchHistory) {
            val dom = wp.domain.ifBlank { "Software Engineering Practice" }
            if (!domainCounts.containsKey(dom)) {
                domainCounts[dom] = 1 to 1
            }
        }
        val domainBreakdown = domainCounts.entries
            .map { DomainMetricItem(it.key, it.value.first, it.value.second) }
            .sortedByDescending { it.watchedCount * 10 + it.count }
            .take(8)

        val isoFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val labelFmt = SimpleDateFormat("EEE", Locale.US)
        val cal = Calendar.getInstance()
        val dayBuckets = LinkedHashMap<String, DailyActivityPoint>()
        val dayKeys = mutableListOf<String>()
        for (offset in 6 downTo 0) {
            val c = cal.clone() as Calendar
            c.add(Calendar.DAY_OF_YEAR, -offset)
            val iso = isoFmt.format(c.time)
            val label = labelFmt.format(c.time)
            dayKeys.add(iso)
            dayBuckets[iso] = DailyActivityPoint(label = label, isoDate = iso, count = 0)
        }
        for (wp in watchHistory) {
            if (wp.lastWatchedAt <= 0L) continue
            val iso = isoFmt.format(Date(wp.lastWatchedAt))
            val existing = dayBuckets[iso]
            if (existing != null) {
                dayBuckets[iso] = existing.copy(count = existing.count + 1)
            }
        }
        val weeklyActivity = dayKeys.mapNotNull { dayBuckets[it] }

        val creatorCounts = LinkedHashMap<String, Int>()
        for (wp in watchHistory) {
            val ch = wp.channel.ifBlank { "YouTube Creator" }
            creatorCounts[ch] = (creatorCounts[ch] ?: 0) + 2
        }
        for (v in videos.take(120)) {
            val ch = v.channel.ifBlank { "YouTube Creator" }
            creatorCounts[ch] = (creatorCounts[ch] ?: 0) + 1
        }
        val topCreators = creatorCounts.entries
            .map { CreatorMetricItem(it.key, it.value) }
            .sortedByDescending { it.count }
            .take(6)

        val continueWatching = watchHistory
            .filter { !it.completed && it.progressPercent in 3..95 }
            .ifEmpty { watchHistory }
            .take(10)

        val readinessMarkdown = buildString {
            appendLine("### DevTube Engineering Readiness")
            appendLine("![DevTube Streak](https://img.shields.io/badge/DevTube_Streak-${studyStreak.streakDays}_days-0D99FF?style=flat-square) ![Readiness](https://img.shields.io/badge/Readiness-${readinessPct}%25-10B981?style=flat-square)")
            appendLine("- **Videos Studied:** ${watchHistory.size} | **Total Reviews:** ${studyStreak.totalReviews}")
            append("- **Flashcards Mastered:** $masteredCards/${flashcards.size} | **Roadmap Steps Completed:** $completedSteps/$totalSteps")
        }

        return AnalyticsSummary(
            videosStudied = watchHistory.size,
            streakDays = studyStreak.streakDays,
            totalReviews = studyStreak.totalReviews,
            masteredCards = masteredCards,
            totalCards = flashcards.size,
            completedSteps = completedSteps,
            totalSteps = totalSteps,
            readinessPct = readinessPct,
            domainBreakdown = domainBreakdown,
            weeklyActivity = weeklyActivity,
            topCreators = topCreators,
            continueWatching = continueWatching,
            readinessMarkdown = readinessMarkdown
        )
    }

    // --- Co-Watch Study Rooms ---
    fun createCoWatchRoom() {
        val activeVid = DevTubePlayerController.state.value.activeVideo ?: videosFlow.value.firstOrNull()
        val roomId = "DEV-${UUID.randomUUID().toString().take(6).uppercase()}"
        viewModelScope.launch {
            val state = apiClient.postCoWatchRoomState(
                roomId = roomId,
                videoId = activeVid?.videoId ?: "zjkBMFhNj_g",
                hostId = localStore.getDeviceId(),
                playbackState = if (DevTubePlayerController.state.value.isPlaying) "PLAYING" else "PAUSED",
                anchorPositionSec = DevTubePlayerController.state.value.currentTimeSec,
                playbackRate = DevTubePlayerController.state.value.playbackRate,
                sequence = 1L
            ) ?: CoWatchRoomDto(
                roomId = roomId,
                videoId = activeVid?.videoId ?: "zjkBMFhNj_g",
                hostId = localStore.getDeviceId(),
                playbackState = "PAUSED",
                anchorPositionSec = 0.0,
                sequence = 1L
            )
            _uiState.update {
                it.copy(
                    coWatchRoom = state,
                    isCoWatchHost = true,
                    statusBanner = "Co-Watch Room $roomId created."
                )
            }
            if (activeVid == null) {
                playVideoByUrlOrId(state.videoId)
            }
            startCoWatchSyncLoop(isHost = true, roomId = roomId)
        }
    }

    fun joinCoWatchRoom(roomIdInput: String) {
        val clean = roomIdInput.trim().substringAfterLast("/").trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val remote = apiClient.fetchCoWatchRoom(clean)
            if (remote == null) {
                _uiState.update { it.copy(statusBanner = "Room '$clean' not found or offline.") }
                return@launch
            }
            _uiState.update {
                it.copy(
                    coWatchRoom = remote,
                    isCoWatchHost = false,
                    statusBanner = "Joined Co-Watch Room ${remote.roomId}"
                )
            }
            if (remote.videoId.isNotBlank()) {
                val startSec = computeAnchoredRoomPosition(remote).toInt()
                playVideoByUrlOrId(remote.videoId, startSec)
            }
            startCoWatchSyncLoop(isHost = false, roomId = remote.roomId)
        }
    }

    fun leaveCoWatchRoom() {
        coWatchPollingJob?.cancel()
        coWatchPollingJob = null
        _uiState.update { it.copy(coWatchRoom = null, isCoWatchHost = false) }
    }

    private fun publishHostCoWatchState(playbackState: String, anchorSec: Double, videoId: String) {
        val cur = _uiState.value.coWatchRoom ?: return
        viewModelScope.launch {
            val updated = apiClient.postCoWatchRoomState(
                roomId = cur.roomId,
                videoId = videoId,
                hostId = localStore.getDeviceId(),
                playbackState = playbackState,
                anchorPositionSec = anchorSec,
                playbackRate = DevTubePlayerController.state.value.playbackRate,
                sequence = cur.sequence + 1
            )
            if (updated != null) {
                _uiState.update { it.copy(coWatchRoom = updated) }
            }
        }
    }

    private fun startCoWatchSyncLoop(isHost: Boolean, roomId: String) {
        coWatchPollingJob?.cancel()
        coWatchPollingJob = viewModelScope.launch {
            while (isActive) {
                delay(2500L)
                val playerState = DevTubePlayerController.state.value
                if (isHost) {
                    val vid = playerState.activeVideo?.videoId ?: continue
                    val nextSeq = (_uiState.value.coWatchRoom?.sequence ?: 0L) + 1L
                    val updated = apiClient.postCoWatchRoomState(
                        roomId = roomId,
                        videoId = vid,
                        hostId = localStore.getDeviceId(),
                        playbackState = if (playerState.isPlaying) "PLAYING" else "PAUSED",
                        anchorPositionSec = playerState.currentTimeSec,
                        playbackRate = playerState.playbackRate,
                        sequence = nextSeq
                    )
                    if (updated != null) {
                        _uiState.update { it.copy(coWatchRoom = updated) }
                    }
                } else {
                    val remote = apiClient.fetchCoWatchRoom(roomId) ?: continue
                    _uiState.update { it.copy(coWatchRoom = remote) }
                    val curVid = playerState.activeVideo?.videoId
                    if (remote.videoId.isNotBlank() && curVid != remote.videoId) {
                        playVideoByUrlOrId(remote.videoId, computeAnchoredRoomPosition(remote).toInt())
                    } else {
                        val expectedPos = computeAnchoredRoomPosition(remote)
                        if (kotlin.math.abs(playerState.currentTimeSec - expectedPos) > 2.5) {
                            DevTubePlayerController.seekTo(expectedPos)
                        }
                        if (remote.playbackState == "PLAYING" && !playerState.isPlaying) {
                            DevTubePlayerController.play()
                        } else if (remote.playbackState == "PAUSED" && playerState.isPlaying) {
                            DevTubePlayerController.pause()
                        }
                    }
                }
            }
        }
    }

    private fun computeAnchoredRoomPosition(room: CoWatchRoomDto): Double {
        if (room.playbackState != "PLAYING") return room.anchorPositionSec
        val elapsedSec = maxOf(0.0, (System.currentTimeMillis() - room.anchorServerTimestampMs) / 1000.0)
        return room.anchorPositionSec + (elapsedSec * room.playbackRate)
    }

    // --- Cross-Device Cloud Sync (6-char codes + Portable Sync Token) ---
    fun pushCloudSync(codeInput: String) {
        val code = codeInput.trim().uppercase().ifBlank {
            "DT-${UUID.randomUUID().toString().take(4).uppercase()}"
        }
        viewModelScope.launch {
            localStore.setSyncCode(code)
            _uiState.update { it.copy(syncCode = code) }
            val snap = localStore.buildSyncSnapshot()
            val ok = apiClient.pushSyncSnapshot(code, snap)
            _uiState.update {
                it.copy(
                    statusBanner = if (ok) {
                        "Synced profile to cloud under code $code"
                    } else {
                        "Cloud push failed — use Portable Sync Token or JSON Vault below."
                    }
                )
            }
        }
    }

    fun pullCloudSync(codeInput: String) {
        val code = codeInput.trim().uppercase()
        if (code.isBlank()) return
        viewModelScope.launch {
            localStore.setSyncCode(code)
            _uiState.update { it.copy(syncCode = code) }
            val snap = apiClient.pullSyncSnapshot(code)
            if (snap == null) {
                _uiState.update { it.copy(statusBanner = "Sync code $code not found on server.") }
                return@launch
            }
            val (v, c, r) = localStore.applySyncSnapshot(snap)
            _uiState.update {
                it.copy(statusBanner = "Merged $v videos, $c flashcards, $r roadmaps from $code.")
            }
        }
    }

    suspend fun exportPortableToken(): String {
        val snap = localStore.buildSyncSnapshot()
        return apiClient.encodePortableSyncToken(snap)
    }

    fun importPortableToken(token: String) {
        viewModelScope.launch {
            val snap = apiClient.decodePortableSyncToken(token)
            if (snap == null) {
                _uiState.update { it.copy(statusBanner = "Invalid portable sync token.") }
                return@launch
            }
            val (v, c, r) = localStore.applySyncSnapshot(snap)
            _uiState.update {
                it.copy(statusBanner = "Imported $v videos, $c flashcards, $r roadmaps.")
            }
        }
    }

    override fun onCleared() {
        coWatchPollingJob?.cancel()
        super.onCleared()
    }
}
