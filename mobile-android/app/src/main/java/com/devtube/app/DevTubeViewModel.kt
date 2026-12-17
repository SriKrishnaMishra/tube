package com.devtube.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.devtube.app.data.AwesomeWebsiteDto
import com.devtube.app.data.CatalogSeedLoader
import com.devtube.app.data.CoWatchRoomDto
import com.devtube.app.data.CreatorChannelDto
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.DomainDto
import com.devtube.app.data.FlashcardDto
import com.devtube.app.data.GroqCurateResponseDto
import com.devtube.app.data.NotificationEntity
import com.devtube.app.data.RoadmapDto
import com.devtube.app.data.RoleTrackFilter
import com.devtube.app.data.StudyStreakDto
import com.devtube.app.data.SubCategoryDto
import com.devtube.app.data.TranscriptResponseDto
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.VideoSummaryResponseDto
import com.devtube.app.data.WatchProgressDto
import com.devtube.app.data.toDto
import com.devtube.app.data.toEntity
import com.devtube.app.network.CatalogDeltaWorker
import com.devtube.app.network.DevTubeApiClient
import com.devtube.app.network.RealtimeConnectionState
import com.devtube.app.network.RealtimeSyncManager
import com.devtube.app.player.DevTubeMediaService
import com.devtube.app.player.DevTubePlayerController
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.util.UUID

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
    val coWatchRoom: CoWatchRoomDto? = null,
    val isCoWatchHost: Boolean = false,
    val studyStreak: StudyStreakDto = StudyStreakDto(),
    val statusBanner: String? = null,
    val showNotificationsSheet: Boolean = false
)

class DevTubeViewModel(application: Application) : AndroidViewModel(application) {
    val localStore = DevTubeLocalStore(application)
    val apiClient = DevTubeApiClient(localStore)
    val syncManager = RealtimeSyncManager(localStore)

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val _uiState = MutableStateFlow(
        MainUiState(
            isDarkTheme = localStore.isDarkTheme(),
            backgroundAudioEnabled = localStore.isBackgroundAudioEnabled(),
            liveSiteUrl = localStore.getLiveSiteUrl(),
            syncCode = localStore.getSyncCode(),
            studyStreak = localStore.getStudyStreak()
        )
    )
    val uiState: StateFlow<MainUiState> = _uiState.asStateFlow()

    val connectionState: StateFlow<RealtimeConnectionState> = syncManager.connectionState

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
            _uiState.update {
                it.copy(
                    isInitialized = true,
                    domains = seed.domains,
                    categories = seed.categories,
                    channels = seed.channels,
                    websites = seed.websites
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

            // Load chapters, transcript & related videos in parallel
            _uiState.update {
                it.copy(
                    activeTranscript = null,
                    activeSummary = null,
                    relatedVideos = emptyList()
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
        // If user pasted a direct YouTube URL/ID into search, play immediately!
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

    // --- Cross-Device Cloud Sync ---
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
                        "Cloud push failed — use Portable Sync Token below."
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
