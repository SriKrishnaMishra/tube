package com.devtube.app

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.random.Random

class WebViewJsBridge(private val webViewProvider: () -> WebView?) {
    fun dispatchDeltaBatch(events: List<RealtimeEvent>) {
        val wv = webViewProvider() ?: return
        val arr = JSONArray()
        events.forEach { ev ->
            val obj = JSONObject()
            obj.put("eventId", ev.eventId)
            obj.put("type", ev.type)
            obj.put("payload", ev.payloadJson)
            obj.put("timestamp", ev.timestampMs)
            arr.put(obj)
        }
        val script = "window.dispatchEvent(new CustomEvent('devtube-native-delta',{detail:{type:'CATALOG_DELTA',events:${arr}}}));"
        Handler(Looper.getMainLooper()).post {
            wv.evaluateJavascript(script, null)
        }
    }
}

/**
 * Lifecycle-bound foreground SSE/stream manager: opens stream in onStart() and closes in onStop()
 * so backgrounded devices rely solely on FCM data messages without tight reconnect storms.
 */
class RealtimeSyncManager(
    private val baseUrl: String,
    private val localStore: DevTubeLocalStore,
    private val webViewBridge: WebViewJsBridge
) : DefaultLifecycleObserver {

    private val handler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val seenEventIds = LinkedHashSet<String>()
    private val pendingBatch = ArrayList<RealtimeEvent>()

    @Volatile private var activeConnection: HttpURLConnection? = null
    @Volatile private var isForeground = false
    private var reconnectAttempt = 0
    private val maxBackoffMs = 30_000L
    private var coalesceScheduled = false

    override fun onStart(owner: LifecycleOwner) {
        isForeground = true
        reconnectAttempt = 0
        connectForegroundStream(localStore.getLastEventId())
    }

    override fun onStop(owner: LifecycleOwner) {
        isForeground = false
        disconnectForegroundStream()
    }

    private fun disconnectForegroundStream() {
        handler.removeCallbacksAndMessages(null)
        try {
            activeConnection?.disconnect()
        } catch (_: Exception) {
        } finally {
            activeConnection = null
        }
    }

    private fun connectForegroundStream(lastEventId: String) {
        if (!isForeground) return
        ioExecutor.execute {
            try {
                val cleanBase = baseUrl.trimEnd('/')
                val query = if (lastEventId.isNotEmpty()) "?lastEventId=$lastEventId" else ""
                val conn = (URL("$cleanBase/api/live-sync/stream$query").openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    setRequestProperty("Accept", "text/event-stream")
                    if (lastEventId.isNotEmpty()) {
                        setRequestProperty("Last-Event-ID", lastEventId)
                    }
                    connectTimeout = 8_000
                    readTimeout = 35_000
                }
                activeConnection = conn
                if (conn.responseCode in 200..299) {
                    reconnectAttempt = 0
                    BufferedReader(InputStreamReader(conn.inputStream)).use { reader ->
                        var currentEvent = "message"
                        var currentId = ""
                        while (isForeground) {
                            val line = reader.readLine() ?: break
                            when {
                                line.startsWith("id:") -> currentId = line.removePrefix("id:").trim()
                                line.startsWith("event:") -> currentEvent = line.removePrefix("event:").trim()
                                line.startsWith("data:") -> {
                                    val data = line.removePrefix("data:").trim()
                                    if (currentEvent != "ping" && data.isNotEmpty()) {
                                        val evId = currentId.ifEmpty { "${currentEvent}_${System.currentTimeMillis()}" }
                                        onIncomingEvent(RealtimeEvent(evId, currentEvent, data))
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                activeConnection = null
                if (isForeground) {
                    scheduleReconnectWithJitter()
                }
            }
        }
    }

    private fun scheduleReconnectWithJitter() {
        if (!isForeground) return
        val baseDelay = minOf(1000L * (1L shl minOf(reconnectAttempt, 5)), maxBackoffMs)
        val jitter = Random.nextLong(0L, 500L)
        reconnectAttempt++
        handler.postDelayed(
            { if (isForeground) connectForegroundStream(localStore.getLastEventId()) },
            baseDelay + jitter
        )
    }

    @Synchronized
    fun onIncomingEvent(event: RealtimeEvent) {
        // 1. Idempotency gate: drop duplicate events replayed on reconnect
        if (seenEventIds.contains(event.eventId)) return
        seenEventIds.add(event.eventId)
        if (seenEventIds.size > 500) {
            val iter = seenEventIds.iterator()
            if (iter.hasNext()) {
                iter.next()
                iter.remove()
            }
        }

        // 2. Local-first persistence + cursor update on IO thread
        ioExecutor.execute {
            localStore.applyDelta(event)
            localStore.saveLastEventId(event.eventId)
        }

        // 3. Coalesce rapid events over 150ms before dispatching into the WebView
        pendingBatch.add(event)
        if (!coalesceScheduled) {
            coalesceScheduled = true
            handler.postDelayed({ flushCoalescedBatch() }, 150L)
        }
    }

    @Synchronized
    private fun flushCoalescedBatch() {
        coalesceScheduled = false
        if (pendingBatch.isEmpty()) return
        val snapshot = pendingBatch.toList()
        pendingBatch.clear()
        webViewBridge.dispatchDeltaBatch(snapshot)
    }
}
