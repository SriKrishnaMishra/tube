package com.devtube.app.data

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encodeToString
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.roundToInt

object LenientIntSerializer : KSerializer<Int> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("LenientInt", PrimitiveKind.INT)

    override fun serialize(encoder: Encoder, value: Int) {
        encoder.encodeInt(value)
    }

    override fun deserialize(decoder: Decoder): Int {
        return if (decoder is JsonDecoder) {
            val prim = decoder.decodeJsonElement().jsonPrimitive
            prim.intOrNull ?: prim.doubleOrNull?.roundToInt() ?: 0
        } else {
            decoder.decodeInt()
        }
    }
}

@Serializable
data class DomainDto(
    val id: String = "",
    val name: String = "",
    val color: String = "blue",
    val description: String = ""
)

@Serializable
data class SubCategoryDto(
    val id: Int = 0,
    val slug: String = "",
    val name: String = "",
    val domainId: String = "",
    val domainName: String = "",
    val description: String = "",
    val keywords: List<String> = emptyList(),
    val affinityCategoryIds: List<Int> = emptyList()
)

@Serializable
data class CreatorChannelDto(
    val id: String = "",
    val name: String = "",
    val handle: String = "",
    val channelUrl: String = "",
    val youtubeChannelId: String = "",
    val section: String = "",
    val playlistUrl: String = "",
    val avatarUrl: String = "",
    val domain: String = "Software Engineering Practice",
    val category: String = "Core Engineering",
    val subcategoryId: Int = 0,
    val subscriberCount: String = "",
    val description: String = "",
    val videoCount: Int = 0,
    val tags: List<String> = emptyList()
)

@Serializable
data class AwesomeWebsiteDto(
    val id: String = "",
    val title: String = "",
    val url: String = "",
    val category: String = "",
    val description: String = ""
)

@Serializable
data class VideoItemDto(
    val id: String = "",
    val videoId: String = "",
    val title: String = "",
    val channel: String = "YouTube Creator",
    val domain: String = "Software Engineering Practice",
    val category: String = "Core Engineering",
    val subcategoryId: Int = 0,
    val duration: Int = 0,
    val thumbnailUrl: String = "",
    val viewCount: Long = 0,
    val likes: Long = 0,
    val timestamp: Long = System.currentTimeMillis(),
    val source: String = "home",
    val tags: List<String> = emptyList(),
    val isLiked: Boolean = false,
    val isSaved: Boolean = false
)

@Serializable
data class RoadmapStepDto(
    val id: String = "",
    val videoId: String = "",
    val title: String = "",
    val channel: String = "YouTube Creator",
    val thumbnailUrl: String = "",
    val category: String = "Core Engineering",
    val duration: Int = 0,
    val completed: Boolean = false,
    val notes: String = "",
    val addedAt: Long = System.currentTimeMillis()
)

@Serializable
data class RoadmapDto(
    val id: String = "",
    val title: String = "",
    val description: String = "",
    val domain: String = "Software Engineering Practice",
    val targetRole: String = "Software Engineer",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val steps: List<RoadmapStepDto> = emptyList()
)

@Serializable
data class FlashcardDto(
    val id: String = "",
    val front: String = "",
    val back: String = "",
    val domain: String = "Software Engineering Practice",
    val category: String = "Core Engineering",
    val videoId: String = "",
    val videoTitle: String = "",
    val timestamp: Int = 0,
    val status: String = "new",
    val reviews: Int = 0,
    val lastReviewedAt: Long = 0,
    val nextReviewAt: Long = System.currentTimeMillis(),
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class CatalogSeedPayload(
    val version: Int = 2,
    val generatedAt: Long = 0,
    val domains: List<DomainDto> = emptyList(),
    val categories: List<SubCategoryDto> = emptyList(),
    val channels: List<CreatorChannelDto> = emptyList(),
    val websites: List<AwesomeWebsiteDto> = emptyList(),
    val videos: List<VideoItemDto> = emptyList(),
    val roadmaps: List<RoadmapDto> = emptyList(),
    val flashcards: List<FlashcardDto> = emptyList()
)

@Serializable
data class WatchProgressDto(
    val videoId: String = "",
    val title: String = "",
    val channel: String = "YouTube Creator",
    val thumbnailUrl: String = "",
    val category: String = "",
    val domain: String = "",
    @Serializable(with = LenientIntSerializer::class)
    val duration: Int = 600,
    @Serializable(with = LenientIntSerializer::class)
    val currentTime: Int = 0,
    @Serializable(with = LenientIntSerializer::class)
    val progressPercent: Int = 0,
    val completed: Boolean = false,
    val lastWatchedAt: Long = 0L
)

@Serializable
data class StudyStreakDto(
    val streakDays: Int = 0,
    val lastStudyDate: String = "",
    val totalReviews: Int = 0
)

@Serializable
data class SyncSnapshotDto(
    val version: Int = 2,
    val deviceId: String = "",
    val exportedAt: Long = System.currentTimeMillis(),
    val customVideos: List<VideoItemDto> = emptyList(),
    val watchHistory: List<WatchProgressDto> = emptyList(),
    val roadmaps: List<RoadmapDto> = emptyList(),
    val flashcards: List<FlashcardDto> = emptyList(),
    val studyStreak: StudyStreakDto = StudyStreakDto(),
    val theme: String = "dark"
)

@Serializable
data class VideoNoteBookmarkDto(
    val id: String = "",
    val timestamp: Int = 0,
    val formattedTime: String = "00:00",
    val text: String = "",
    val codeSnippet: String? = null,
    val createdAt: Long = 0L
)

@Serializable
data class VideoNoteVaultDto(
    val videoId: String = "",
    val videoTitle: String = "Untitled",
    val channel: String = "Unknown",
    val content: String = "",
    val bookmarks: List<VideoNoteBookmarkDto> = emptyList(),
    val updatedAt: Long = 0L
)

@Serializable
data class VideoDiscussionCommentDto(
    val id: String = "",
    val videoId: String = "",
    val authorName: String = "DevTube Builder",
    val authorHandle: String = "@dev_builder",
    val authorRole: String = "",
    val text: String = "",
    val timestampSeconds: Int? = null,
    val codeSnippet: String? = null,
    val isCommunityNote: Boolean = false,
    val upvotes: Int = 1,
    val isUpvoted: Boolean = false,
    val createdAt: Long = 0L
)

@Serializable
data class CommunityPostDto(
    val id: String = "",
    val type: String = "demo",
    val title: String = "",
    val body: String = "",
    val authorName: String = "DevTube Builder",
    val authorHandle: String = "@dev_builder",
    val cityTag: String = "India / Global",
    val languageTag: String = "English",
    val videoId: String? = null,
    val codeSnippet: String? = null,
    val upvotes: Int = 1,
    val isUpvoted: Boolean = false,
    val createdAt: Long = 0L
)

@Serializable
data class BlockRuleDto(
    val id: String = "",
    val type: String = "keyword",
    val value: String = "",
    val createdAt: Long = 0L
)

@Serializable
data class StudyQueueItemDto(
    val videoId: String = "",
    val sortOrder: Int = 0,
    val title: String = "",
    val channel: String = "YouTube Creator",
    val domain: String = "Software Engineering Practice",
    val category: String = "Core Engineering",
    val duration: Int = 0,
    val thumbnailUrl: String = "",
    val addedAt: Long = 0L
)

@Serializable
data class DevTubeVaultBackupDto(
    val schemaVersion: Int = 2,
    val exportedAt: String = "",
    val watchHistory: List<WatchProgressDto> = emptyList(),
    val notes: Map<String, VideoNoteVaultDto> = emptyMap(),
    val flashcards: List<FlashcardDto> = emptyList(),
    val studyStreak: StudyStreakDto = StudyStreakDto(),
    val roadmaps: List<RoadmapDto> = emptyList(),
    val customVideos: List<VideoItemDto> = emptyList(),
    val theme: String = "dark",
    val blockRules: List<BlockRuleDto> = emptyList(),
    val studyQueue: List<StudyQueueItemDto> = emptyList()
)

data class VaultImportResult(
    val success: Boolean,
    val notesCount: Int = 0,
    val flashcardsCount: Int = 0,
    val historyCount: Int = 0,
    val roadmapsCount: Int = 0,
    val videosCount: Int = 0,
    val blockRulesCount: Int = 0,
    val studyQueueCount: Int = 0,
    val error: String? = null
)

@Serializable
data class SocialProfileDto(
    val handle: String = "@dev_builder",
    val displayName: String = "DevTube Builder",
    val role: String = "Full-Stack & AI Engineer",
    val cityOrCountry: String = "India / Global"
)

data class SupabaseConfigDto(
    val url: String = "",
    val anonKey: String = "",
    val configured: Boolean = false,
    val authenticated: Boolean = false,
    val userId: String = "",
    val email: String = ""
)

data class SupabaseAuthResult(
    val ok: Boolean,
    val configured: Boolean,
    val authenticated: Boolean = false,
    val userId: String = "",
    val email: String = "",
    val message: String = "",
    val error: String? = null
)

data class SupabaseSyncResult(
    val ok: Boolean,
    val configured: Boolean,
    val authenticated: Boolean,
    val source: String = "local",
    val syncedRecords: Int = 0,
    val pulledRecords: Int = 0,
    val message: String = "",
    val error: String? = null
)

@Serializable
data class TranscriptSegmentDto(
    val start: Int = 0,
    val duration: Int = 4,
    val text: String = ""
)

@Serializable
data class VideoChapterDto(
    val time: Int = 0,
    val label: String = ""
)

@Serializable
data class TranscriptResponseDto(
    val success: Boolean = false,
    val videoId: String = "",
    val language: String = "en",
    val segments: List<TranscriptSegmentDto> = emptyList(),
    val chapters: List<VideoChapterDto> = emptyList()
)

@Serializable
data class AiFlashcardSeedDto(
    val front: String = "",
    val back: String = "",
    val timestamp: Int = 0
)

@Serializable
data class VideoSummaryResponseDto(
    val success: Boolean = false,
    val engine: String = "",
    val videoId: String = "",
    val overview: String = "",
    val prerequisites: List<String> = emptyList(),
    val keyTakeaways: List<String> = emptyList(),
    val codeSnippets: List<String> = emptyList(),
    val flashcards: List<AiFlashcardSeedDto> = emptyList(),
    val difficulty: String = "Intermediate"
)

@Serializable
data class GroqRecommendationItemDto(
    val videoId: String = "",
    val rank: Int = 1,
    val relevanceScore: Int = 80,
    val badge: String = "Recommended",
    val reason: String = "",
    val curriculumStep: String = ""
)

@Serializable
data class GroqCurateResponseDto(
    val success: Boolean = false,
    val engine: String = "",
    val personaSummary: String = "",
    val topRoleSkills: List<String> = emptyList(),
    val recommendations: List<GroqRecommendationItemDto> = emptyList()
)

@Serializable
data class CoWatchRoomDto(
    val roomId: String = "",
    val videoId: String = "",
    val hostId: String = "",
    val playbackState: String = "PAUSED",
    val anchorPositionSec: Double = 0.0,
    val anchorServerTimestampMs: Long = System.currentTimeMillis(),
    val playbackRate: Double = 1.0,
    val activeParticipants: Int = 1,
    val sequence: Long = 1L
)

enum class PlayerEngineMode(val label: String) {
    AD_FREE_NOCOOKIE("Ad-Free HD"),
    STANDARD_EMBED("Standard"),
    PIPED_PROXY("Piped Proxy")
}

enum class RoleTrackFilter(val id: String, val label: String) {
    ALL("all", "All Roles"),
    SOFTWARE("software", "Software Dev"),
    BACKEND("backend", "Backend"),
    FRONTEND("frontend", "Frontend"),
    AGENTS("agents", "AI & Agents")
}

object CodeSnippetExtractor {
    private val FENCED_CODE_REGEX = Regex("""```(?:[a-zA-Z0-9_+#.-]*[ \t]*\r?\n)?([\s\S]*?)```""")
    private val TIMESTAMP_REGEX = Regex("""(?:^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s|$|[,.!?])""")
    private val CODE_LINE_PREFIX_REGEX = Regex(
        """^\s*(?:val |var |fun |const |let |function |export |import |def |class |return |if\s*\(|for\s*\(|while\s*\(|curl |npm |npx |pnpm |yarn |pip |python |docker |kubectl |git |gradle |SELECT |INSERT |UPDATE |DELETE |CREATE |\$ )"""
    )
    private val CODE_LINE_SYNTAX_REGEX = Regex("""(?:=>|\{\s*$|\}\s*$|;\s*$|\(\)\s*\{|::|</?[A-Za-z][^>]*>)""")

    fun extractSnippets(text: String): List<String> {
        if (text.isBlank()) return emptyList()
        val seen = LinkedHashSet<String>()

        // 1. Extract fenced markdown ```...``` blocks
        val withoutFenced = buildString {
            var lastIdx = 0
            for (match in FENCED_CODE_REGEX.findAll(text)) {
                append(text.substring(lastIdx, match.range.first))
                append('\n')
                val body = match.groupValues[1].trim()
                if (body.isNotBlank()) {
                    seen.add(body)
                }
                lastIdx = match.range.last + 1
            }
            if (lastIdx < text.length) {
                append(text.substring(lastIdx))
            }
        }

        // 2. Extract inline multi-line code blocks (2+ consecutive code/indented lines)
        val lines = withoutFenced.lines()
        val currentBlock = mutableListOf<String>()
        fun flushBlock() {
            if (currentBlock.size >= 2) {
                val joined = currentBlock.joinToString("\n").trim()
                if (joined.isNotBlank()) {
                    seen.add(joined)
                }
            }
            currentBlock.clear()
        }

        for (line in lines) {
            val trimmed = line.trim()
            if (trimmed.isEmpty()) {
                if (currentBlock.isNotEmpty()) flushBlock()
                continue
            }
            val isIndentedCode = line.startsWith("    ") || line.startsWith("\t")
            val isSyntaxCode = CODE_LINE_PREFIX_REGEX.containsMatchIn(line) ||
                CODE_LINE_SYNTAX_REGEX.containsMatchIn(trimmed)
            if (isIndentedCode || isSyntaxCode) {
                currentBlock.add(line.trimEnd())
            } else {
                flushBlock()
            }
        }
        flushBlock()

        return seen.toList()
    }

    fun extractTimestampSeconds(text: String): Int? {
        val m = TIMESTAMP_REGEX.find(text) ?: return null
        val p1 = m.groupValues[1].toIntOrNull() ?: return null
        val p2 = m.groupValues[2].toIntOrNull() ?: return null
        val p3 = m.groupValues[3].toIntOrNull()
        return if (p3 != null) {
            p1 * 3600 + p2 * 60 + p3
        } else {
            p1 * 60 + p2
        }
    }

    fun formatTimestamp(seconds: Int): String {
        val safe = maxOf(0, seconds)
        val hrs = safe / 3600
        val mins = (safe % 3600) / 60
        val secs = safe % 60
        return if (hrs > 0) {
            String.format(java.util.Locale.US, "%d:%02d:%02d", hrs, mins, secs)
        } else {
            String.format(java.util.Locale.US, "%02d:%02d", mins, secs)
        }
    }
}

object BlockRuleMatcher {
    fun isBlocked(video: VideoItemDto, rules: List<BlockRuleDto>): Boolean {
        if (rules.isEmpty()) return false
        for (rule in rules) {
            val needle = rule.value.trim()
            if (needle.isEmpty()) continue
            when (rule.type.trim().lowercase()) {
                "keyword" -> {
                    val needleLower = needle.lowercase()
                    val matched = video.title.lowercase().contains(needleLower) ||
                        video.category.lowercase().contains(needleLower) ||
                        video.domain.lowercase().contains(needleLower) ||
                        video.channel.lowercase().contains(needleLower) ||
                        video.tags.any { it.lowercase().contains(needleLower) }
                    if (matched) return true
                }
                "channel" -> {
                    val cleanChannel = video.channel.trim()
                    val normalizedNeedle = needle.removePrefix("@").trim()
                    if (cleanChannel.equals(needle, ignoreCase = true) ||
                        cleanChannel.equals(normalizedNeedle, ignoreCase = true) ||
                        video.tags.any { it.removePrefix("@").equals(normalizedNeedle, ignoreCase = true) }
                    ) {
                        return true
                    }
                }
                "category" -> {
                    if (video.category.trim().equals(needle, ignoreCase = true) ||
                        video.domain.trim().equals(needle, ignoreCase = true)
                    ) {
                        return true
                    }
                }
            }
        }
        return false
    }

    fun filterVideos(videos: List<VideoItemDto>, rules: List<BlockRuleDto>): List<VideoItemDto> {
        if (rules.isEmpty()) return videos
        return videos.filterNot { isBlocked(it, rules) }
    }
}

object VaultJsonCodec {
    val json: Json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        encodeDefaults = true
        prettyPrint = true
    }

    fun encodeVault(payload: DevTubeVaultBackupDto): String {
        return json.encodeToString(payload)
    }

    fun decodeVault(raw: String): Result<DevTubeVaultBackupDto> {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("Vault JSON is empty."))
        }
        return try {
            val element = json.parseToJsonElement(trimmed)
            if (element !is JsonObject) {
                return Result.failure(IllegalArgumentException("Invalid DevTube vault JSON object."))
            }
            val dto = json.decodeFromString<DevTubeVaultBackupDto>(trimmed)
            Result.success(dto)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
