package com.devtube.app.network

import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.NotificationEntity
import com.devtube.app.data.RealtimeEvent
import com.devtube.app.data.VideoItemDto
import com.devtube.app.data.toEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.random.Random

enum class RealtimeConnectionState {
    OFFLINE,
    CONNECTING,
    CONNECTED
}

data class LiveSyncNotificationSignal(
    val id: String,
    val title: String,
    val message: String,
    val type: String,
    val deepLinkUrl: String = ""
)

/**
 * Lifecycle-bound foreground real-time sync manager:
 * - Probes `/api/health` (4s timeout) to choose between live `SSE_STREAM` (Cloudflare DO/SSE)
 *   and `ADAPTIVE_POLLING` (Netlify/Vercel snapshot-only serverless or offline fallback).
 * - Automatically degrades to `ADAPTIVE_POLLING` if a snapshot SSE stream closes within 4.5s
 *   or reports `mode: "lightweight-sse"` / `"snapshot"`, avoiding infinite reconnect loops.
 * - Tears down all active jobs and sockets cleanly in `onStop()`.
 */
class RealtimeSyncManager(
    private val localStore: DevTubeLocalStore
) : DefaultLifecycleObserver {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val handler = Handler(Looper.getMainLooper())
    private val json = Json { ignoreUnknownKeys = true; coerceInputValues = true; encodeDefaults = true }

    private val healthClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(4, TimeUnit.SECONDS)
        .callTimeout(4, TimeUnit.SECONDS)
        .build()

    private val pollClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .callTimeout(12, TimeUnit.SECONDS)
        .build()

    private val sseClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val seenLock = Any()
    private val seenEventIds = LinkedHashSet<String>()

    private val sseGeneration = AtomicLong(0L)
    @Volatile private var activeEventSource: EventSource? = null
    private var probeJob: Job? = null
    private var pollJob: Job? = null

    @Volatile private var isForeground = false
    @Volatile private var reconnectAttempt = 0
    @Volatile private var consecutivePollFailures = 0
    @Volatile private var lastPollServerTimeMs = 0L
    @Volatile private var lastKnownBuildId: String? = null
    @Volatile private var versionSeeded = false
    @Volatile private var sseOpenedAtMs = -1L
    @Volatile private var sseConnectedMode: String? = null

    private val _connectionState = MutableStateFlow(RealtimeConnectionState.OFFLINE)
    val connectionState: StateFlow<RealtimeConnectionState> = _connectionState.asStateFlow()

    private val _transportMode = MutableStateFlow(RealtimeTransportMode.IDLE)
    val transportMode: StateFlow<RealtimeTransportMode> = _transportMode.asStateFlow()

    private val _eventsFlow = MutableSharedFlow<RealtimeEvent>(extraBufferCapacity = 32)
    val eventsFlow: SharedFlow<RealtimeEvent> = _eventsFlow.asSharedFlow()

    private val _notificationFlow = MutableSharedFlow<LiveSyncNotificationSignal>(extraBufferCapacity = 16)
    val notificationFlow: SharedFlow<LiveSyncNotificationSignal> = _notificationFlow.asSharedFlow()

    override fun onStart(owner: LifecycleOwner) {
        isForeground = true
        reconnectAttempt = 0
        consecutivePollFailures = 0
        probeAndStartSync()
    }

    override fun onStop(owner: LifecycleOwner) {
        isForeground = false
        stopAllTransports()
    }

    fun reconnectNow() {
        stopAllTransports()
        lastKnownBuildId = null
        versionSeeded = false
        lastPollServerTimeMs = 0L
        consecutivePollFailures = 0
        reconnectAttempt = 0
        sseConnectedMode = null
        sseOpenedAtMs = -1L
        if (isForeground) {
            probeAndStartSync()
        }
    }

    private fun stopAllTransports() {
        sseGeneration.incrementAndGet()
        handler.removeCallbacksAndMessages(null)
        probeJob?.cancel()
        probeJob = null
        pollJob?.cancel()
        pollJob = null
        val prev = activeEventSource
        activeEventSource = null
        prev?.cancel()
        _connectionState.value = RealtimeConnectionState.OFFLINE
        _transportMode.value = RealtimeTransportMode.IDLE
    }

    private fun probeAndStartSync() {
        if (!isForeground) return
        sseGeneration.incrementAndGet()
        probeJob?.cancel()
        pollJob?.cancel()
        val prev = activeEventSource
        activeEventSource = null
        prev?.cancel()

        _connectionState.value = RealtimeConnectionState.CONNECTING
        val baseUrl = localStore.getLiveSiteUrl().trimEnd('/')

        probeJob = scope.launch {
            val probeResult = fetchHealthProbe(baseUrl)
            if (!isActive || !isForeground) return@launch

            if (probeResult != null && probeResult.recommendedTransport == RealtimeTransportMode.SSE_STREAM) {
                connectSseStream(baseUrl)
            } else {
                // Probe returned sseSupported=false OR failed/timed out -> enter adaptive polling cleanly
                val initialBackoffFailure = probeResult == null
                if (initialBackoffFailure) {
                    consecutivePollFailures = 1
                } else {
                    consecutivePollFailures = 0
                }
                startAdaptivePolling(baseUrl, initialFailure = initialBackoffFailure)
            }
        }
    }

    private fun fetchHealthProbe(baseUrl: String): HealthProbeResult? {
        return try {
            val req = Request.Builder()
                .url("$baseUrl/api/health")
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .get()
                .build()
            healthClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return null
                val body = res.body?.string().orEmpty()
                if (body.isBlank()) return null
                RealtimeSyncStrategy.decideTransportFromHealth(body)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun connectSseStream(baseUrl: String) {
        if (!isForeground) return
        val generation = sseGeneration.incrementAndGet()
        pollJob?.cancel()
        pollJob = null
        val prev = activeEventSource
        activeEventSource = null
        prev?.cancel()

        _connectionState.value = RealtimeConnectionState.CONNECTING
        _transportMode.value = RealtimeTransportMode.SSE_STREAM
        sseConnectedMode = null
        sseOpenedAtMs = -1L

        val lastId = localStore.getLastEventId()
        val query = if (lastId.isNotEmpty()) "?lastEventId=$lastId" else ""
        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/live-sync/stream$query")
            .header("Accept", "text/event-stream")
        if (lastId.isNotEmpty()) {
            reqBuilder.header("Last-Event-ID", lastId)
        }

        val createdEs = EventSources.createFactory(sseClient).newEventSource(
            reqBuilder.build(),
            object : EventSourceListener() {
                override fun onOpen(eventSource: EventSource, response: Response) {
                    if (generation != sseGeneration.get() || eventSource !== activeEventSource) return
                    reconnectAttempt = 0
                    sseOpenedAtMs = System.currentTimeMillis()
                    _connectionState.value = RealtimeConnectionState.CONNECTED
                    _transportMode.value = RealtimeTransportMode.SSE_STREAM
                }

                override fun onEvent(
                    eventSource: EventSource,
                    id: String?,
                    type: String?,
                    data: String
                ) {
                    if (generation != sseGeneration.get() || eventSource !== activeEventSource) return
                    val evType = type ?: "message"
                    if (evType == "connected") {
                        val mode = RealtimeSyncStrategy.parseConnectedMode(data)
                        sseConnectedMode = mode
                        if (RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(mode, 0L)) {
                            switchFromSseToAdaptivePolling(baseUrl)
                        }
                        return
                    }
                    if (evType == "ping" || data.isBlank()) return

                    val evId = id?.takeIf { it.isNotBlank() }
                        ?: "${evType}_${System.currentTimeMillis()}"
                    handleIncomingEvent(RealtimeEvent(evId, evType, data))
                }

                override fun onClosed(eventSource: EventSource) {
                    if (generation != sseGeneration.get() || eventSource !== activeEventSource) return
                    if (!isForeground) {
                        _connectionState.value = RealtimeConnectionState.OFFLINE
                        _transportMode.value = RealtimeTransportMode.IDLE
                        return
                    }
                    val openDuration = if (sseOpenedAtMs > 0L) {
                        System.currentTimeMillis() - sseOpenedAtMs
                    } else {
                        0L
                    }
                    if (RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(sseConnectedMode, openDuration)) {
                        switchFromSseToAdaptivePolling(baseUrl)
                    } else {
                        _connectionState.value = RealtimeConnectionState.OFFLINE
                        scheduleSseReconnectWithJitter(baseUrl, generation)
                    }
                }

                override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                    if (generation != sseGeneration.get() || eventSource !== activeEventSource) return
                    if (!isForeground) {
                        _connectionState.value = RealtimeConnectionState.OFFLINE
                        _transportMode.value = RealtimeTransportMode.IDLE
                        return
                    }
                    val openDuration = if (sseOpenedAtMs >= 0L) {
                        System.currentTimeMillis() - sseOpenedAtMs
                    } else {
                        -1L
                    }
                    val closedTooQuickly = openDuration >= 0L &&
                        RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(sseConnectedMode, openDuration)
                    if (closedTooQuickly || reconnectAttempt >= 2) {
                        switchFromSseToAdaptivePolling(baseUrl)
                    } else {
                        _connectionState.value = RealtimeConnectionState.OFFLINE
                        scheduleSseReconnectWithJitter(baseUrl, generation)
                    }
                }
            }
        )
        activeEventSource = createdEs
        if (generation != sseGeneration.get() || !isForeground) {
            if (activeEventSource === createdEs) {
                activeEventSource = null
            }
            createdEs.cancel()
            return
        }
    }

    private fun switchFromSseToAdaptivePolling(baseUrl: String) {
        sseGeneration.incrementAndGet()
        handler.removeCallbacksAndMessages(null)
        val prev = activeEventSource
        activeEventSource = null
        prev?.cancel()
        if (!isForeground) return
        consecutivePollFailures = 0
        startAdaptivePolling(baseUrl, initialFailure = false)
    }

    private fun scheduleSseReconnectWithJitter(baseUrl: String, generation: Long) {
        if (!isForeground || generation != sseGeneration.get() || _transportMode.value != RealtimeTransportMode.SSE_STREAM) {
            return
        }
        val baseDelay = minOf(1500L * (1L shl minOf(reconnectAttempt, 4)), 30_000L)
        val jitter = Random.nextLong(0L, 600L)
        reconnectAttempt++
        handler.postDelayed({
            if (!isForeground || generation != sseGeneration.get() || _transportMode.value != RealtimeTransportMode.SSE_STREAM) {
                return@postDelayed
            }
            connectSseStream(baseUrl)
        }, baseDelay + jitter)
    }

    private fun startAdaptivePolling(baseUrl: String, initialFailure: Boolean = false) {
        if (!isForeground) return
        sseGeneration.incrementAndGet()
        pollJob?.cancel()
        val prev = activeEventSource
        activeEventSource = null
        prev?.cancel()

        _transportMode.value = RealtimeTransportMode.ADAPTIVE_POLLING
        if (initialFailure) {
            _connectionState.value = RealtimeConnectionState.OFFLINE
        }

        pollJob = scope.launch {
            var cycle = 0
            if (initialFailure) {
                delay(RealtimeSyncStrategy.nextPollBackoffMs(consecutivePollFailures))
            }

            while (isActive && isForeground && _transportMode.value == RealtimeTransportMode.ADAPTIVE_POLLING) {
                var cycleSucceeded = false

                // 1. Poll recent events & notifications
                val recentOk = pollRecentEvents(baseUrl)
                if (recentOk) cycleSucceeded = true

                // 2. Poll /version.json for build transitions (silent cold-start seed)
                val versionOk = pollVersionJson(baseUrl)
                if (versionOk) cycleSucceeded = true

                // 3. Every 3rd cycle, refresh /api/live-feeds?limit=15
                if (cycle % 3 == 0) {
                    pollLiveFeeds(baseUrl)
                }
                cycle++

                if (cycleSucceeded) {
                    consecutivePollFailures = 0
                    _connectionState.value = RealtimeConnectionState.CONNECTED
                    delay(RealtimeSyncStrategy.DEFAULT_POLL_INTERVAL_MS)
                } else {
                    consecutivePollFailures++
                    if (consecutivePollFailures >= 1) {
                        _connectionState.value = RealtimeConnectionState.OFFLINE
                    }
                    delay(RealtimeSyncStrategy.nextPollBackoffMs(consecutivePollFailures))
                }
            }
        }
    }

    private suspend fun pollRecentEvents(baseUrl: String): Boolean {
        return try {
            val since = lastPollServerTimeMs
            val req = Request.Builder()
                .url("$baseUrl/api/events/recent?limit=20&since=$since")
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .get()
                .build()
            pollClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return false
                val body = res.body?.string().orEmpty()
                if (body.isBlank()) return false

                val delta = synchronized(seenLock) {
                    RealtimeSyncStrategy.parseRecentPollResponse(body, seenEventIds)
                }
                if (delta.serverTimeMs > lastPollServerTimeMs) {
                    lastPollServerTimeMs = delta.serverTimeMs
                }

                for (ev in delta.events) {
                    persistAndEmitEvent(ev)
                }

                for (notif in delta.notifications) {
                    localStore.db.notificationDao().upsert(
                        NotificationEntity(
                            id = notif.id,
                            title = notif.title,
                            message = notif.message,
                            type = notif.type,
                            deepLinkUrl = notif.url,
                            timestampMs = notif.timestampMs.takeIf { it > 0L } ?: System.currentTimeMillis()
                        )
                    )
                    _notificationFlow.tryEmit(notif.toSignal())
                }
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun pollVersionJson(baseUrl: String): Boolean {
        return try {
            val req = Request.Builder()
                .url("$baseUrl/version.json?t=${System.currentTimeMillis()}")
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .get()
                .build()
            pollClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return false
                val body = res.body?.string().orEmpty()
                if (body.isBlank()) return false
                val obj = JSONObject(body)
                val buildId = obj.optString("buildId", "").trim()
                if (buildId.isNotBlank()) {
                    if (!versionSeeded) {
                        // Cold-start silent seed — do NOT emit spurious reload
                        lastKnownBuildId = buildId
                        versionSeeded = true
                    } else if (lastKnownBuildId != null && buildId != lastKnownBuildId) {
                        lastKnownBuildId = buildId
                        val reloadEv = RealtimeEvent(
                            eventId = "reload_$buildId",
                            type = "reload",
                            payloadJson = body,
                            timestampMs = System.currentTimeMillis()
                        )
                        if (markSeenIfNew(reloadEv.eventId)) {
                            scope.launch { persistAndEmitEvent(reloadEv) }
                        }
                    }
                } else {
                    versionSeeded = true
                }
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private suspend fun pollLiveFeeds(baseUrl: String) {
        try {
            val req = Request.Builder()
                .url("$baseUrl/api/live-feeds?limit=15")
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .get()
                .build()
            pollClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) return
                val body = res.body?.string().orEmpty()
                if (body.isBlank()) return
                val obj = JSONObject(body)
                val arr = obj.optJSONArray("uploads") ?: obj.optJSONArray("videos") ?: return
                val existingIds = localStore.db.videoDao().getAll().map { it.videoId }.toHashSet()
                val newItems = mutableListOf<VideoItemDto>()
                for (i in 0 until arr.length()) {
                    val vObj = arr.optJSONObject(i) ?: continue
                    val vid = vObj.optString("videoId", "").ifBlank { vObj.optString("id", "") }
                    if (!DevTubeApiClient.VALID_ID_REGEX.matches(vid) || existingIds.contains(vid)) continue
                    val title = vObj.optString("title", "").trim()
                    if (title.isBlank()) continue
                    newItems.add(
                        VideoItemDto(
                            id = vObj.optString("id", "vid-$vid"),
                            videoId = vid,
                            title = title,
                            channel = vObj.optString("channel", "YouTube Creator"),
                            domain = vObj.optString("domain", "Software Engineering Practice"),
                            category = vObj.optString("category", "Live Engineering"),
                            duration = vObj.optInt("duration", 600),
                            thumbnailUrl = vObj.optString(
                                "thumbnailUrl",
                                "https://i.ytimg.com/vi/$vid/hqdefault.jpg"
                            ),
                            viewCount = vObj.optLong("viewCount", 0L),
                            timestamp = vObj.optLong("timestamp", System.currentTimeMillis()),
                            source = vObj.optString("source", "trending")
                        )
                    )
                }
                if (newItems.isNotEmpty()) {
                    localStore.db.videoDao().insertMissing(newItems.map { it.toEntity(json, isCustom = false) })
                    val ev = RealtimeEvent(
                        eventId = "live_feeds_${newItems.first().videoId}_${System.currentTimeMillis()}",
                        type = "CATALOG_DELTA",
                        payloadJson = """{"added":${newItems.size}}""",
                        timestampMs = System.currentTimeMillis()
                    )
                    if (markSeenIfNew(ev.eventId)) {
                        persistAndEmitEvent(ev)
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun markSeenIfNew(eventId: String): Boolean {
        synchronized(seenLock) {
            if (!seenEventIds.add(eventId)) return false
            while (seenEventIds.size > RealtimeSyncStrategy.MAX_SEEN_IDS) {
                val it = seenEventIds.iterator()
                if (!it.hasNext()) break
                it.next()
                it.remove()
            }
            return true
        }
    }

    private fun handleIncomingEvent(event: RealtimeEvent) {
        if (!markSeenIfNew(event.eventId)) return
        scope.launch {
            persistAndEmitEvent(event)
            if (event.type == "notification" || event.type == "api_event") {
                try {
                    val obj = JSONObject(event.payloadJson)
                    val title = obj.optString("title", "").ifBlank {
                        if (event.type == "api_event") "Live Sync Update" else "DevTube Update"
                    }
                    val msg = obj.optString("message", "").ifBlank {
                        obj.optString("summary", "")
                    }
                    if (msg.isNotBlank()) {
                        val notifId = obj.optString("id", event.eventId)
                        val nType = obj.optString("type", "info")
                        val url = if (obj.isNull("url")) "" else obj.optString("url", "")
                        localStore.db.notificationDao().upsert(
                            NotificationEntity(
                                id = notifId,
                                title = title,
                                message = msg,
                                type = nType,
                                deepLinkUrl = url,
                                timestampMs = System.currentTimeMillis()
                            )
                        )
                        _notificationFlow.tryEmit(
                            LiveSyncNotificationSignal(notifId, title, msg, nType, url)
                        )
                    }
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun persistAndEmitEvent(event: RealtimeEvent) {
        localStore.applyDelta(event)
        localStore.saveLastEventId(event.eventId)
        _eventsFlow.tryEmit(event)
    }
}
