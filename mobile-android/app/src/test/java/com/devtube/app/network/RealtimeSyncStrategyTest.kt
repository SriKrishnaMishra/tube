package com.devtube.app.network

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RealtimeSyncStrategyTest {

    @Test
    fun `decideTransportFromHealth selects ADAPTIVE_POLLING for Netlify snapshot health`() {
        val netlifyJson = """
            {
              "status": "online",
              "platform": "netlify",
              "sseSupported": false,
              "lightweightSse": true,
              "sseMode": "snapshot",
              "buildId": "build-123",
              "serverTime": 1796754000000
            }
        """.trimIndent()

        val result = RealtimeSyncStrategy.decideTransportFromHealth(netlifyJson)
        assertTrue(result.ok)
        assertFalse(result.sseSupported)
        assertEquals("netlify", result.platform)
        assertEquals("snapshot", result.sseMode)
        assertEquals("build-123", result.buildId)
        assertEquals(RealtimeTransportMode.ADAPTIVE_POLLING, result.recommendedTransport)
    }

    @Test
    fun `decideTransportFromHealth selects ADAPTIVE_POLLING for Vercel and malformed payloads`() {
        val vercelJson = """
            {
              "status": "online",
              "platform": "vercel",
              "sseSupported": false,
              "sseMode": "snapshot"
            }
        """.trimIndent()
        assertEquals(
            RealtimeTransportMode.ADAPTIVE_POLLING,
            RealtimeSyncStrategy.decideTransportFromHealth(vercelJson).recommendedTransport
        )

        val malformed = RealtimeSyncStrategy.decideTransportFromHealth("{not-json")
        assertFalse(malformed.ok)
        assertEquals(RealtimeTransportMode.ADAPTIVE_POLLING, malformed.recommendedTransport)
    }

    @Test
    fun `decideTransportFromHealth selects SSE_STREAM for Cloudflare live stream`() {
        val cloudflareJson = """
            {
              "status": "online",
              "platform": "cloudflare",
              "sseSupported": true,
              "lightweightSse": false,
              "sseMode": "stream",
              "buildId": "cf-999"
            }
        """.trimIndent()

        val result = RealtimeSyncStrategy.decideTransportFromHealth(cloudflareJson)
        assertTrue(result.ok)
        assertTrue(result.sseSupported)
        assertEquals("cloudflare", result.platform)
        assertEquals(RealtimeTransportMode.SSE_STREAM, result.recommendedTransport)
    }

    @Test
    fun `shouldSwitchToPollingOnSseClose detects snapshot modes and rapid closes`() {
        assertTrue(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose("lightweight-sse", 200L))
        assertTrue(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose("snapshot", 8000L))
        assertTrue(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(null, 120L))
        assertTrue(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose("stream", 4499L))
        assertFalse(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose("stream", 15_000L))
        assertFalse(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(null, 30_000L))
        assertFalse(RealtimeSyncStrategy.shouldSwitchToPollingOnSseClose(null, -1L))
    }

    @Test
    fun `parseConnectedMode extracts mode field safely`() {
        assertEquals("lightweight-sse", RealtimeSyncStrategy.parseConnectedMode("""{"mode":"lightweight-sse"}"""))
        assertEquals("stream", RealtimeSyncStrategy.parseConnectedMode("""{"sseMode":"stream"}"""))
        assertNull(RealtimeSyncStrategy.parseConnectedMode("not-json"))
        assertNull(RealtimeSyncStrategy.parseConnectedMode(""))
    }

    @Test
    fun `parseRecentPollResponse parses events and notifications and dedupes across polls`() {
        val payload = """
            {
              "total": 2,
              "buildId": "b-2026",
              "liveSig": "sig-1",
              "serverTime": 1796754100000,
              "events": [
                {
                  "id": "evt_1",
                  "method": "POST",
                  "path": "/api/custom-videos",
                  "status": 200,
                  "summary": "Added RAG video",
                  "timestamp": 1796754090000
                }
              ],
              "notifications": [
                {
                  "id": "notif_1",
                  "title": "New Live Masterclass",
                  "message": "Transformer KV Cache breakdown is live",
                  "type": "video",
                  "url": "devtube://watch?v=wjZofJX0v4M",
                  "timestamp": 1796754095000
                }
              ]
            }
        """.trimIndent()

        val seen = LinkedHashSet<String>()
        val first = RealtimeSyncStrategy.parseRecentPollResponse(payload, seen)
        assertEquals("b-2026", first.buildId)
        assertEquals("sig-1", first.liveSig)
        assertEquals(1796754100000L, first.serverTimeMs)
        assertEquals(1, first.events.size)
        assertEquals("evt_1", first.events.first().eventId)
        assertEquals(1, first.notifications.size)
        assertEquals("notif_1", first.notifications.first().id)
        assertEquals("New Live Masterclass", first.notifications.first().title)
        assertEquals("devtube://watch?v=wjZofJX0v4M", first.notifications.first().url)

        // Second poll with the same payload must dedupe both events and notifications
        val second = RealtimeSyncStrategy.parseRecentPollResponse(payload, seen)
        assertTrue(second.events.isEmpty())
        assertTrue(second.notifications.isEmpty())
    }

    @Test
    fun `nextPollBackoffMs follows 8s to 16s to 30s backoff and resets on success`() {
        assertEquals(10_000L, RealtimeSyncStrategy.nextPollBackoffMs(0))
        assertEquals(8_000L, RealtimeSyncStrategy.nextPollBackoffMs(1))
        assertEquals(16_000L, RealtimeSyncStrategy.nextPollBackoffMs(2))
        assertEquals(30_000L, RealtimeSyncStrategy.nextPollBackoffMs(3))
        assertEquals(30_000L, RealtimeSyncStrategy.nextPollBackoffMs(6))
    }

    @Test
    fun `MockWebServer end-to-end health probe and recent poll parsing`() {
        val server = MockWebServer()
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"status":"online","platform":"netlify","sseSupported":false,"sseMode":"snapshot","buildId":"b1"}""")
        )
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "buildId": "b1",
                      "serverTime": 1796754200000,
                      "events": [],
                      "notifications": [
                        {"id":"n_mock_1","title":"Live Alert","message":"Broadcast works","type":"info","timestamp":1796754199000}
                      ]
                    }
                    """.trimIndent()
                )
        )
        server.start()
        try {
            val client = OkHttpClient()
            val healthBody = client.newCall(
                Request.Builder().url(server.url("/api/health")).get().build()
            ).execute().use { it.body?.string().orEmpty() }
            val probe = RealtimeSyncStrategy.decideTransportFromHealth(healthBody)
            assertEquals(RealtimeTransportMode.ADAPTIVE_POLLING, probe.recommendedTransport)

            val recentBody = client.newCall(
                Request.Builder().url(server.url("/api/events/recent?limit=20&since=0")).get().build()
            ).execute().use { it.body?.string().orEmpty() }
            val seen = LinkedHashSet<String>()
            val delta = RealtimeSyncStrategy.parseRecentPollResponse(recentBody, seen)
            assertEquals(1, delta.notifications.size)
            assertEquals("Broadcast works", delta.notifications.first().message)
        } finally {
            server.shutdown()
        }
    }
}
