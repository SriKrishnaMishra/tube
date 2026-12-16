package com.devtube.app.network

import android.os.Handler
import android.os.Looper
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.NotificationEntity
import com.devtube.app.data.RealtimeEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.util.concurrent.TimeUnit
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
 * Lifecycle-bound foreground SSE stream manager using OkHttp SSE:
 * Connects in onStart() and cleanly tears down in onStop() so backgrounded
 * devices rely on FCM + WorkManager without battery-draining reconnect loops.
 */
class RealtimeSyncManager(
    private val localStore: DevTubeLocalStore
) : DefaultLifecycleObserver {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val handler = Handler(Looper.getMainLooper())
    private val sseClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val seenEventIds = LinkedHashSet<String>()
    private var activeEventSource: EventSource? = null
    @Volatile private var isForeground = false
    private var reconnectAttempt = 0

    private val _connectionState = MutableStateFlow(RealtimeConnectionState.OFFLINE)
    val connectionState: StateFlow<RealtimeConnectionState> = _connectionState.asStateFlow()

    private val _eventsFlow = MutableSharedFlow<RealtimeEvent>(extraBufferCapacity = 32)
    val eventsFlow: SharedFlow<RealtimeEvent> = _eventsFlow.asSharedFlow()

    private val _notificationFlow = MutableSharedFlow<LiveSyncNotificationSignal>(extraBufferCapacity = 16)
    val notificationFlow: SharedFlow<LiveSyncNotificationSignal> = _notificationFlow.asSharedFlow()

    override fun onStart(owner: LifecycleOwner) {
        isForeground = true
        reconnectAttempt = 0
        connectStream()
    }

    override fun onStop(owner: LifecycleOwner) {
        isForeground = false
        disconnectStream()
    }

    fun reconnectNow() {
        disconnectStream()
        if (isForeground) {
            reconnectAttempt = 0
            connectStream()
        }
    }

    private fun disconnectStream() {
        handler.removeCallbacksAndMessages(null)
        activeEventSource?.cancel()
        activeEventSource = null
        _connectionState.value = RealtimeConnectionState.OFFLINE
    }

    private fun connectStream() {
        if (!isForeground) return
        _connectionState.value = RealtimeConnectionState.CONNECTING
        val baseUrl = localStore.getLiveSiteUrl().trimEnd('/')
        val lastId = localStore.getLastEventId()
        val query = if (lastId.isNotEmpty()) "?lastEventId=$lastId" else ""
        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/live-sync/stream$query")
            .header("Accept", "text/event-stream")
        if (lastId.isNotEmpty()) {
            reqBuilder.header("Last-Event-ID", lastId)
        }

        activeEventSource = EventSources.createFactory(sseClient).newEventSource(
            reqBuilder.build(),
            object : EventSourceListener() {
                override fun onOpen(eventSource: EventSource, response: Response) {
                    reconnectAttempt = 0
                    _connectionState.value = RealtimeConnectionState.CONNECTED
                }

                override fun onEvent(
                    eventSource: EventSource,
                    id: String?,
                    type: String?,
                    data: String
                ) {
                    val evType = type ?: "message"
                    if (evType == "ping" || data.isBlank()) return
                    val evId = id?.takeIf { it.isNotBlank() }
                        ?: "${evType}_${System.currentTimeMillis()}"
                    handleIncomingEvent(RealtimeEvent(evId, evType, data))
                }

                override fun onClosed(eventSource: EventSource) {
                    _connectionState.value = RealtimeConnectionState.OFFLINE
                    scheduleReconnectWithJitter()
                }

                override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                    _connectionState.value = RealtimeConnectionState.OFFLINE
                    scheduleReconnectWithJitter()
                }
            }
        )
    }

    private fun scheduleReconnectWithJitter() {
        if (!isForeground) return
        val baseDelay = minOf(1500L * (1L shl minOf(reconnectAttempt, 4)), 30_000L)
        val jitter = Random.nextLong(0L, 600L)
        reconnectAttempt++
        handler.postDelayed({ if (isForeground) connectStream() }, baseDelay + jitter)
    }

    @Synchronized
    private fun handleIncomingEvent(event: RealtimeEvent) {
        if (!seenEventIds.add(event.eventId)) return
        if (seenEventIds.size > 400) {
            val it = seenEventIds.iterator()
            if (it.hasNext()) {
                it.next()
                it.remove()
            }
        }

        scope.launch {
            localStore.applyDelta(event)
            localStore.saveLastEventId(event.eventId)
            _eventsFlow.tryEmit(event)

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
                        localStore.db.notificationDao().upsert(
                            NotificationEntity(
                                id = notifId,
                                title = title,
                                message = msg,
                                type = nType,
                                deepLinkUrl = obj.optString("url", ""),
                                timestampMs = System.currentTimeMillis()
                            )
                        )
                        _notificationFlow.tryEmit(
                            LiveSyncNotificationSignal(notifId, title, msg, nType)
                        )
                    }
                } catch (_: Exception) {
                }
            }
        }
    }
}
