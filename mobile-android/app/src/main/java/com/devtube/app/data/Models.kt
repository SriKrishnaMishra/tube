package com.devtube.app.data

import kotlinx.serialization.Serializable

@Serializable
data class DomainDto(
    val id: String,
    val name: String,
    val color: String = "blue",
    val description: String = ""
)

@Serializable
data class SubCategoryDto(
    val id: Int,
    val slug: String,
    val name: String,
    val domainId: String,
    val domainName: String,
    val description: String = "",
    val keywords: List<String> = emptyList(),
    val affinityCategoryIds: List<Int> = emptyList()
)

@Serializable
data class CreatorChannelDto(
    val id: String,
    val name: String,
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
    val id: String,
    val title: String,
    val url: String,
    val category: String = "",
    val description: String = ""
)

@Serializable
data class VideoItemDto(
    val id: String,
    val videoId: String,
    val title: String,
    val channel: String,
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
    val id: String,
    val videoId: String,
    val title: String,
    val channel: String,
    val thumbnailUrl: String = "",
    val category: String = "Core Engineering",
    val duration: Int = 0,
    val completed: Boolean = false,
    val notes: String = "",
    val addedAt: Long = System.currentTimeMillis()
)

@Serializable
data class RoadmapDto(
    val id: String,
    val title: String,
    val description: String,
    val domain: String,
    val targetRole: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val steps: List<RoadmapStepDto> = emptyList()
)

@Serializable
data class FlashcardDto(
    val id: String,
    val front: String,
    val back: String,
    val domain: String,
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
    val videoId: String,
    val title: String,
    val channel: String,
    val thumbnailUrl: String = "",
    val category: String = "",
    val domain: String = "",
    val duration: Int = 600,
    val currentTime: Int = 0,
    val progressPercent: Int = 0,
    val completed: Boolean = false,
    val lastWatchedAt: Long = System.currentTimeMillis()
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
