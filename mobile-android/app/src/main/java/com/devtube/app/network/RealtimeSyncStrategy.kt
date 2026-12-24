package com.devtube.app.network

import com.devtube.app.data.RealtimeEvent
import org.json.JSONObject

enum class RealtimeTransportMode {
    IDLE,
    SSE_STREAM,
    ADAPTIVE_POLLING
}

data class HealthProbeResult(
    val ok: Boolean,
    val sseSupported: Boolean,
    val sseMode: String,
    val platform: String,
    val buildId: String,
    val liveSig: String = "",
    val serverTimeMs: Long = 0L,
    val recommendedTransport: RealtimeTransportMode
)

data class PolledNotificationItem(
    val id: String,
    val title: String,
    val message: String,
    val type: String,
    val url: String = "",
    val timestampMs: Long = 0L
) {
    fun toSignal(): LiveSyncNotificationSignal = LiveSyncNotificationSignal(
        id = id,
        title = title,
        message = message,
        type = type,
        deepLinkUrl = url
    )
}

data class PollDeltaResult(
    val events: List<RealtimeEvent>,
    val notifications: List<PolledNotificationItem>,
    val buildId: String,
    val liveSig: String,
    val serverTimeMs: Long
)

/**
 * Pure JVM-testable adaptive realtime transport strategy for DevTube Android.
 * Avoids any Android Looper/Context dependencies so it can be unit-tested on JVM.
 */
object RealtimeSyncStrategy {
    const val DEFAULT_SNAPSHOT_CLOSE_THRESHOLD_MS = 4500L
    const val DEFAULT_POLL_INTERVAL_MS = 10_000L
    const val MAX_SEEN_IDS = 400

    private val SNAPSHOT_MODES = setOf("lightweight-sse", "snapshot")
    private val SERVERLESS_PLATFORMS = setOf("netlify", "vercel")

    fun decideTransportFromHealth(jsonString: String): HealthProbeResult {
        return try {
            val obj = JSONObject(jsonString)
            val status = obj.optString("status", "").lowercase()
            val sseSupported = obj.optBoolean("sseSupported", false)
            val lightweightSse = obj.optBoolean("lightweightSse", false)
            val sseMode = obj.optString("sseMode", "").trim().lowercase()
            val platform = obj.optString("platform", "").trim().lowercase()
            val buildId = obj.optString("buildId", "").trim()
            val liveSig = obj.optString("liveSig", "").trim()
            val serverTimeMs = obj.optLong("serverTime", obj.optLong("timestamp", 0L))

            val shouldPoll = !sseSupported ||
                sseMode == "snapshot" ||
                (lightweightSse && !sseSupported) ||
                (platform in SERVERLESS_PLATFORMS && !sseSupported)

            HealthProbeResult(
                ok = status == "online" || status == "ok" || obj.has("sseSupported"),
                sseSupported = sseSupported,
                sseMode = sseMode,
                platform = platform,
                buildId = buildId,
                liveSig = liveSig,
                serverTimeMs = serverTimeMs,
                recommendedTransport = if (shouldPoll) {
                    RealtimeTransportMode.ADAPTIVE_POLLING
                } else {
                    RealtimeTransportMode.SSE_STREAM
                }
            )
        } catch (_: Exception) {
            HealthProbeResult(
                ok = false,
                sseSupported = false,
                sseMode = "",
                platform = "",
                buildId = "",
                recommendedTransport = RealtimeTransportMode.ADAPTIVE_POLLING
            )
        }
    }

    fun shouldSwitchToPollingOnSseClose(
        connectedMode: String?,
        openDurationMs: Long,
        snapshotCloseThresholdMs: Long = DEFAULT_SNAPSHOT_CLOSE_THRESHOLD_MS
    ): Boolean {
        val normalizedMode = connectedMode?.trim()?.lowercase().orEmpty()
        if (normalizedMode in SNAPSHOT_MODES) {
            return true
        }
        return openDurationMs in 0L until snapshotCloseThresholdMs
    }

    fun parseConnectedMode(data: String): String? {
        if (data.isBlank()) return null
        return try {
            val obj = JSONObject(data)
            obj.optString("mode", "")
                .ifBlank { obj.optString("sseMode", "") }
                .trim()
                .takeIf { it.isNotBlank() }
        } catch (_: Exception) {
            null
        }
    }

    fun parseRecentPollResponse(
        jsonString: String,
        seenIds: MutableSet<String>
    ): PollDeltaResult {
        if (jsonString.isBlank()) {
            return PollDeltaResult(emptyList(), emptyList(), "", "", 0L)
        }
        return try {
            val obj = JSONObject(jsonString)
            val buildId = obj.optString("buildId", "").trim()
            val liveSig = obj.optString("liveSig", "").trim()
            val serverTimeMs = obj.optLong("serverTime", 0L)

            val parsedEvents = mutableListOf<RealtimeEvent>()
            val eventsArr = obj.optJSONArray("events")
            if (eventsArr != null) {
                for (i in 0 until eventsArr.length()) {
                    val evObj = eventsArr.optJSONObject(i) ?: continue
                    val ts = evObj.optLong("timestamp", serverTimeMs.takeIf { it > 0L } ?: System.currentTimeMillis())
                    val evId = evObj.optString("id", "").trim().ifBlank {
                        "evt_${ts}_$i"
                    }
                    if (!markSeen(seenIds, evId)) continue
                    val evType = evObj.optString("type", "").trim().ifBlank { "api_event" }
                    parsedEvents.add(
                        RealtimeEvent(
                            eventId = evId,
                            type = evType,
                            payloadJson = evObj.toString(),
                            timestampMs = ts
                        )
                    )
                }
            }

            val parsedNotifications = mutableListOf<PolledNotificationItem>()
            val notifArr = obj.optJSONArray("notifications")
            if (notifArr != null) {
                for (i in 0 until notifArr.length()) {
                    val nObj = notifArr.optJSONObject(i) ?: continue
                    val ts = nObj.optLong("timestamp", serverTimeMs.takeIf { it > 0L } ?: System.currentTimeMillis())
                    val title = nObj.optString("title", "DevTube Update").trim().ifBlank { "DevTube Update" }
                    val message = nObj.optString("message", nObj.optString("body", "")).trim()
                    if (message.isBlank()) continue
                    val nId = nObj.optString("id", "").trim().ifBlank {
                        "notif_${ts}_$i"
                    }
                    if (!markSeen(seenIds, nId)) continue
                    val nType = nObj.optString("type", "info").trim().ifBlank { "info" }
                    val url = if (nObj.isNull("url")) "" else nObj.optString("url", "").trim()
                    parsedNotifications.add(
                        PolledNotificationItem(
                            id = nId,
                            title = title,
                            message = message,
                            type = nType,
                            url = url,
                            timestampMs = ts
                        )
                    )
                }
            }

            PollDeltaResult(
                events = parsedEvents,
                notifications = parsedNotifications,
                buildId = buildId,
                liveSig = liveSig,
                serverTimeMs = serverTimeMs
            )
        } catch (_: Exception) {
            PollDeltaResult(emptyList(), emptyList(), "", "", 0L)
        }
    }

    fun nextPollBackoffMs(
        consecutiveFailures: Int,
        baseIntervalMs: Long = DEFAULT_POLL_INTERVAL_MS
    ): Long {
        return when {
            consecutiveFailures <= 0 -> baseIntervalMs
            consecutiveFailures == 1 -> 8_000L
            consecutiveFailures == 2 -> 16_000L
            else -> 30_000L
        }
    }

    private fun markSeen(seenIds: MutableSet<String>, id: String): Boolean {
        if (!seenIds.add(id)) return false
        while (seenIds.size > MAX_SEEN_IDS) {
            val it = seenIds.iterator()
            if (!it.hasNext()) break
            it.next()
            it.remove()
        }
        return true
    }
}
