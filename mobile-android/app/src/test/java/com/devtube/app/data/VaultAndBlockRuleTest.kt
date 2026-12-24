package com.devtube.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VaultAndBlockRuleTest {

    @Test
    fun `VaultJsonCodec round-trips schema v2 web-compatible vault payload`() {
        val original = DevTubeVaultBackupDto(
            schemaVersion = 2,
            exportedAt = "2026-12-20T18:00:00.000Z",
            watchHistory = listOf(
                WatchProgressDto(
                    videoId = "fOvTtapxa9c",
                    title = "Natural Language Processing",
                    channel = "CrashCourse",
                    duration = 720,
                    currentTime = 360,
                    progressPercent = 50,
                    completed = false,
                    lastWatchedAt = 1796754000000L
                )
            ),
            notes = mapOf(
                "fOvTtapxa9c" to VideoNoteVaultDto(
                    videoId = "fOvTtapxa9c",
                    videoTitle = "Natural Language Processing",
                    channel = "CrashCourse",
                    content = "# Key Concepts\n```python\ntokens = text.split()\n```",
                    bookmarks = listOf(
                        VideoNoteBookmarkDto(
                            id = "bm-1",
                            timestamp = 135,
                            formattedTime = "02:15",
                            text = "Bag-of-words intro",
                            codeSnippet = "from sklearn.feature_extraction.text import CountVectorizer",
                            createdAt = 1796754000000L
                        )
                    ),
                    updatedAt = 1796754000000L
                )
            ),
            flashcards = listOf(
                FlashcardDto(
                    id = "fc-1",
                    front = "What is BPE?",
                    back = "Byte Pair Encoding subword tokenization",
                    domain = "AI & Machine Learning",
                    status = "learning",
                    reviews = 2
                )
            ),
            studyStreak = StudyStreakDto(streakDays = 5, lastStudyDate = "2026-12-20", totalReviews = 18),
            roadmaps = listOf(
                RoadmapDto(
                    id = "rm-1",
                    title = "LLM Engineering",
                    description = "From Transformers to RAG",
                    domain = "AI & Machine Learning",
                    targetRole = "AI Engineer"
                )
            ),
            customVideos = listOf(
                VideoItemDto(
                    id = "custom-wjZofJX0v4M",
                    videoId = "wjZofJX0v4M",
                    title = "Transformers Explained",
                    channel = "3Blue1Brown"
                )
            ),
            theme = "dark",
            blockRules = listOf(
                BlockRuleDto(id = "r-1", type = "keyword", value = "crypto", createdAt = 1796754000000L)
            ),
            studyQueue = listOf(
                StudyQueueItemDto(
                    videoId = "fOvTtapxa9c",
                    sortOrder = 0,
                    title = "Natural Language Processing",
                    channel = "CrashCourse"
                )
            )
        )

        val encoded = VaultJsonCodec.encodeVault(original)
        assertTrue(encoded.contains("\"schemaVersion\": 2"))
        assertTrue(encoded.contains("\"content\":"))

        val decoded = VaultJsonCodec.decodeVault(encoded)
        assertTrue(decoded.isSuccess)
        val restored = decoded.getOrThrow()
        assertEquals(2, restored.schemaVersion)
        assertEquals("2026-12-20T18:00:00.000Z", restored.exportedAt)
        assertEquals(1, restored.notes.size)
        assertEquals("# Key Concepts\n```python\ntokens = text.split()\n```", restored.notes["fOvTtapxa9c"]?.content)
        assertEquals(1, restored.notes["fOvTtapxa9c"]?.bookmarks?.size)
        assertEquals(5, restored.studyStreak.streakDays)
        assertEquals(1, restored.blockRules.size)
        assertEquals(1, restored.studyQueue.size)
    }

    @Test
    fun `VaultJsonCodec decodes minimal web vault with empty studyStreak and unknown fields`() {
        val webPayload = """
            {
              "schemaVersion": 2,
              "exportedAt": "2026-12-20T18:05:00Z",
              "watchHistory": [
                {
                  "videoId": "zjkBMFhNj_g",
                  "title": "Intro to LLMs",
                  "channel": "Andrej Karpathy"
                }
              ],
              "notes": {
                "zjkBMFhNj_g": {
                  "videoId": "zjkBMFhNj_g",
                  "videoTitle": "Intro to LLMs",
                  "channel": "Andrej Karpathy",
                  "content": "LLM OS architecture notes",
                  "bookmarks": [],
                  "updatedAt": 1796754000000
                }
              },
              "studyStreak": {},
              "habitTracker": { "dailyGoal": 2 },
              "watchLaterIds": ["zjkBMFhNj_g"],
              "theme": "light"
            }
        """.trimIndent()

        val decoded = VaultJsonCodec.decodeVault(webPayload)
        assertTrue(decoded.isSuccess)
        val vault = decoded.getOrThrow()
        assertEquals("light", vault.theme)
        assertEquals(0, vault.studyStreak.streakDays)
        assertEquals(600, vault.watchHistory.first().duration)
        assertEquals("LLM OS architecture notes", vault.notes["zjkBMFhNj_g"]?.content)
        assertTrue(vault.blockRules.isEmpty())
        assertTrue(vault.studyQueue.isEmpty())
    }

    @Test
    fun `VaultJsonCodec decodes float watchHistory seconds and rounds cleanly to Int`() {
        val webPayload = """
            {
              "schemaVersion": 2,
              "exportedAt": "2026-12-20T18:10:00Z",
              "watchHistory": [
                {
                  "videoId": "fOvTtapxa9c",
                  "title": "NLP CrashCourse",
                  "channel": "CrashCourse",
                  "duration": 600.2,
                  "currentTime": 123.6,
                  "progressPercent": 20.6,
                  "completed": false,
                  "lastWatchedAt": 1796754000000
                }
              ],
              "studyStreak": {}
            }
        """.trimIndent()

        val decoded = VaultJsonCodec.decodeVault(webPayload)
        assertTrue(decoded.isSuccess)
        val item = decoded.getOrThrow().watchHistory.single()
        assertEquals(600, item.duration)
        assertEquals(124, item.currentTime)
        assertEquals(21, item.progressPercent)
    }

    @Test
    fun `VaultJsonCodec rejects malformed or empty vault JSON gracefully`() {
        assertTrue(VaultJsonCodec.decodeVault("").isFailure)
        assertTrue(VaultJsonCodec.decodeVault("[]").isFailure)
        assertTrue(VaultJsonCodec.decodeVault("{broken-json").isFailure)
    }

    @Test
    fun `CodeSnippetExtractor extracts fenced blocks and inline multi-line code`() {
        val markdown = """
            Watch this section on FastAPI SSE streaming:

            ```python
            async def event_stream():
                yield "data: hello\n\n"
            ```

            Then run the container locally:

            docker build -t devtube-api .
            docker run -p 8000:8000 devtube-api

            Plain prose paragraph that should not be extracted as code.
        """.trimIndent()

        val snippets = CodeSnippetExtractor.extractSnippets(markdown)
        assertEquals(2, snippets.size)
        assertTrue(snippets[0].contains("async def event_stream()"))
        assertTrue(snippets[1].contains("docker build -t devtube-api ."))
    }

    @Test
    fun `CodeSnippetExtractor parses and formats timestamps`() {
        assertEquals(135, CodeSnippetExtractor.extractTimestampSeconds("Check around 02:15 for BPE!"))
        assertEquals(3665, CodeSnippetExtractor.extractTimestampSeconds("Deep dive at 1:01:05"))
        assertEquals("02:15", CodeSnippetExtractor.formatTimestamp(135))
        assertEquals("1:01:05", CodeSnippetExtractor.formatTimestamp(3665))
    }

    @Test
    fun `BlockRuleMatcher filters keyword, channel case-insensitively, and category`() {
        val videos = listOf(
            VideoItemDto(
                id = "v1",
                videoId = "aaaaaaaaaaa",
                title = "Crypto Trading Bot in Python",
                channel = "HypeChannel",
                domain = "Programming Languages",
                category = "Python"
            ),
            VideoItemDto(
                id = "v2",
                videoId = "bbbbbbbbbbb",
                title = "Kubernetes Ingress Deep Dive",
                channel = "TechWorld with Nana",
                domain = "Cloud & DevOps",
                category = "Kubernetes"
            ),
            VideoItemDto(
                id = "v3",
                videoId = "ccccccccccc",
                title = "Rust Async Tokio Internals",
                channel = "Jon Gjengset",
                domain = "Programming Languages",
                category = "Rust"
            )
        )

        val rules = listOf(
            BlockRuleDto(id = "r1", type = "keyword", value = "crypto"),
            BlockRuleDto(id = "r2", type = "channel", value = "techworld with nana"),
            BlockRuleDto(id = "r3", type = "category", value = "Rust")
        )

        val filtered = BlockRuleMatcher.filterVideos(videos, rules)
        assertTrue(filtered.isEmpty())

        val onlyKeyword = BlockRuleMatcher.filterVideos(videos, listOf(rules[0]))
        assertEquals(2, onlyKeyword.size)
        assertFalse(onlyKeyword.any { it.videoId == "aaaaaaaaaaa" })

        val noRules = BlockRuleMatcher.filterVideos(videos, emptyList())
        assertEquals(3, noRules.size)
    }
}
