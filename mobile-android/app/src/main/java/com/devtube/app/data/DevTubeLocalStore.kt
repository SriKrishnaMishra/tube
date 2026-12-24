package com.devtube.app.data

import android.content.Context
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class RealtimeEvent(
    val eventId: String,
    val type: String,
    val payloadJson: String,
    val timestampMs: Long = System.currentTimeMillis()
)

@Entity(tableName = "sync_events")
data class SyncEventEntity(
    @PrimaryKey val eventId: String,
    @ColumnInfo(name = "type") val type: String,
    @ColumnInfo(name = "payload_json") val payloadJson: String,
    @ColumnInfo(name = "timestamp_ms") val timestampMs: Long
)

@Entity(tableName = "videos")
data class VideoEntity(
    @PrimaryKey val videoId: String,
    val id: String,
    val title: String,
    val channel: String,
    val domain: String,
    val category: String,
    val subcategoryId: Int,
    val duration: Int,
    val thumbnailUrl: String,
    val viewCount: Long,
    val likes: Long,
    val timestamp: Long,
    val source: String,
    val tagsJson: String,
    val isLiked: Boolean = false,
    val isSaved: Boolean = false,
    val isCustom: Boolean = false
)

@Entity(tableName = "watch_progress")
data class WatchProgressEntity(
    @PrimaryKey val videoId: String,
    val title: String,
    val channel: String,
    val thumbnailUrl: String,
    val category: String,
    val domain: String,
    val durationSec: Int,
    val currentTimeSec: Int,
    val progressPercent: Int,
    val completed: Boolean,
    val lastWatchedAt: Long
)

@Entity(tableName = "flashcards")
data class FlashcardEntity(
    @PrimaryKey val id: String,
    val front: String,
    val back: String,
    val domain: String,
    val category: String,
    val videoId: String,
    val videoTitle: String,
    val timestampSec: Int,
    val status: String,
    val reviews: Int,
    val lastReviewedAt: Long,
    val nextReviewAt: Long,
    val createdAt: Long
)

@Entity(tableName = "roadmaps")
data class RoadmapEntity(
    @PrimaryKey val id: String,
    val title: String,
    val description: String,
    val domain: String,
    val targetRole: String,
    val stepsJson: String,
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "notifications")
data class NotificationEntity(
    @PrimaryKey val id: String,
    val title: String,
    val message: String,
    val type: String,
    val deepLinkUrl: String,
    val timestampMs: Long,
    val isRead: Boolean = false
)

@Entity(tableName = "video_notes")
data class VideoNoteEntity(
    @PrimaryKey val videoId: String,
    val videoTitle: String,
    val channel: String,
    val markdownContent: String,
    val bookmarksJson: String,
    val updatedAt: Long
)

@Entity(tableName = "video_comments")
data class VideoCommentEntity(
    @PrimaryKey val id: String,
    val videoId: String,
    val authorName: String,
    val authorHandle: String,
    val authorRole: String,
    val text: String,
    val timestampSeconds: Int?,
    val codeSnippet: String?,
    val upvotes: Int,
    val isUpvoted: Boolean,
    val createdAt: Long
)

@Entity(tableName = "community_posts")
data class CommunityPostEntity(
    @PrimaryKey val id: String,
    val type: String,
    val title: String,
    val body: String,
    val authorName: String,
    val authorHandle: String,
    val cityTag: String,
    val languageTag: String,
    val videoId: String?,
    val codeSnippet: String?,
    val upvotes: Int,
    val isUpvoted: Boolean,
    val createdAt: Long
)

@Entity(tableName = "block_rules")
data class BlockRuleEntity(
    @PrimaryKey val id: String,
    val type: String,
    val value: String,
    val createdAt: Long
)

@Entity(tableName = "study_queue")
data class StudyQueueEntity(
    @PrimaryKey val videoId: String,
    val sortOrder: Int,
    val title: String,
    val channel: String,
    val domain: String,
    val category: String,
    val duration: Int,
    val thumbnailUrl: String,
    val addedAt: Long
)

@Dao
interface SyncEventDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    fun upsert(entity: SyncEventEntity)

    @Query("SELECT eventId FROM sync_events ORDER BY timestamp_ms DESC LIMIT 1")
    fun latestEventId(): String?

    @Query("DELETE FROM sync_events WHERE timestamp_ms < :cutoffMs")
    fun pruneOlderThan(cutoffMs: Long)
}

@Dao
interface VideoDao {
    @Query("SELECT * FROM videos ORDER BY isCustom DESC, timestamp DESC")
    fun observeAll(): Flow<List<VideoEntity>>

    @Query("SELECT * FROM videos ORDER BY isCustom DESC, timestamp DESC")
    suspend fun getAll(): List<VideoEntity>

    @Query("SELECT * FROM videos WHERE videoId = :videoId LIMIT 1")
    suspend fun findById(videoId: String): VideoEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<VideoEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: VideoEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<VideoEntity>)

    @Query("UPDATE videos SET isSaved = :saved WHERE videoId = :videoId")
    suspend fun setSaved(videoId: String, saved: Boolean)

    @Query("UPDATE videos SET isLiked = :liked WHERE videoId = :videoId")
    suspend fun setLiked(videoId: String, liked: Boolean)
}

@Dao
interface WatchProgressDao {
    @Query("SELECT * FROM watch_progress ORDER BY lastWatchedAt DESC LIMIT 100")
    fun observeHistory(): Flow<List<WatchProgressEntity>>

    @Query("SELECT * FROM watch_progress ORDER BY lastWatchedAt DESC LIMIT 100")
    suspend fun getAll(): List<WatchProgressEntity>

    @Query("SELECT * FROM watch_progress WHERE videoId = :videoId LIMIT 1")
    suspend fun findById(videoId: String): WatchProgressEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: WatchProgressEntity)
}

@Dao
interface FlashcardDao {
    @Query("SELECT * FROM flashcards ORDER BY nextReviewAt ASC, createdAt DESC")
    fun observeAll(): Flow<List<FlashcardEntity>>

    @Query("SELECT * FROM flashcards ORDER BY nextReviewAt ASC")
    suspend fun getAll(): List<FlashcardEntity>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<FlashcardEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: FlashcardEntity)

    @Query("DELETE FROM flashcards WHERE id = :id")
    suspend fun deleteById(id: String)
}

@Dao
interface RoadmapDao {
    @Query("SELECT * FROM roadmaps ORDER BY updatedAt DESC")
    fun observeAll(): Flow<List<RoadmapEntity>>

    @Query("SELECT * FROM roadmaps ORDER BY updatedAt DESC")
    suspend fun getAll(): List<RoadmapEntity>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<RoadmapEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: RoadmapEntity)
}

@Dao
interface NotificationDao {
    @Query("SELECT * FROM notifications ORDER BY timestampMs DESC LIMIT 60")
    fun observeAll(): Flow<List<NotificationEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: NotificationEntity)

    @Query("UPDATE notifications SET isRead = 1")
    suspend fun markAllRead()

    @Query("DELETE FROM notifications")
    suspend fun clearAll()
}

@Dao
interface VideoNoteDao {
    @Query("SELECT * FROM video_notes WHERE videoId = :videoId LIMIT 1")
    fun observeByVideoId(videoId: String): Flow<VideoNoteEntity?>

    @Query("SELECT * FROM video_notes WHERE videoId = :videoId LIMIT 1")
    suspend fun findByVideoId(videoId: String): VideoNoteEntity?

    @Query("SELECT * FROM video_notes ORDER BY updatedAt DESC")
    suspend fun getAll(): List<VideoNoteEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: VideoNoteEntity)
}

@Dao
interface VideoCommentDao {
    @Query("SELECT * FROM video_comments WHERE videoId = :videoId ORDER BY upvotes DESC, createdAt DESC")
    fun observeByVideoId(videoId: String): Flow<List<VideoCommentEntity>>

    @Query("SELECT * FROM video_comments WHERE videoId = :videoId ORDER BY upvotes DESC, createdAt DESC")
    suspend fun getByVideoId(videoId: String): List<VideoCommentEntity>

    @Query("SELECT * FROM video_comments ORDER BY createdAt DESC LIMIT 200")
    suspend fun getAll(): List<VideoCommentEntity>

    @Query("SELECT * FROM video_comments WHERE id = :id LIMIT 1")
    suspend fun findById(id: String): VideoCommentEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<VideoCommentEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: VideoCommentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<VideoCommentEntity>)
}

@Dao
interface CommunityPostDao {
    @Query("SELECT * FROM community_posts ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<CommunityPostEntity>>

    @Query("SELECT * FROM community_posts ORDER BY createdAt DESC")
    suspend fun getAll(): List<CommunityPostEntity>

    @Query("SELECT * FROM community_posts WHERE id = :id LIMIT 1")
    suspend fun findById(id: String): CommunityPostEntity?

    @Query("SELECT COUNT(*) FROM community_posts")
    suspend fun count(): Int

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<CommunityPostEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: CommunityPostEntity)
}

@Dao
interface BlockRuleDao {
    @Query("SELECT * FROM block_rules ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<BlockRuleEntity>>

    @Query("SELECT * FROM block_rules ORDER BY createdAt DESC")
    suspend fun getAll(): List<BlockRuleEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: BlockRuleEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertMissing(items: List<BlockRuleEntity>)

    @Query("DELETE FROM block_rules WHERE id = :id")
    suspend fun deleteById(id: String)
}

@Dao
interface StudyQueueDao {
    @Query("SELECT * FROM study_queue ORDER BY sortOrder ASC, addedAt ASC")
    fun observeAll(): Flow<List<StudyQueueEntity>>

    @Query("SELECT * FROM study_queue ORDER BY sortOrder ASC, addedAt ASC")
    suspend fun getAll(): List<StudyQueueEntity>

    @Query("SELECT * FROM study_queue WHERE videoId = :videoId LIMIT 1")
    suspend fun findById(videoId: String): StudyQueueEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: StudyQueueEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<StudyQueueEntity>)

    @Query("DELETE FROM study_queue WHERE videoId = :videoId")
    suspend fun deleteById(videoId: String)

    @Query("DELETE FROM study_queue")
    suspend fun clearAll()
}

@Database(
    entities = [
        SyncEventEntity::class,
        VideoEntity::class,
        WatchProgressEntity::class,
        FlashcardEntity::class,
        RoadmapEntity::class,
        NotificationEntity::class,
        VideoNoteEntity::class,
        VideoCommentEntity::class,
        CommunityPostEntity::class,
        BlockRuleEntity::class,
        StudyQueueEntity::class
    ],
    version = 3,
    exportSchema = false
)
abstract class DevTubeDatabase : RoomDatabase() {
    abstract fun syncEventDao(): SyncEventDao
    abstract fun videoDao(): VideoDao
    abstract fun watchProgressDao(): WatchProgressDao
    abstract fun flashcardDao(): FlashcardDao
    abstract fun roadmapDao(): RoadmapDao
    abstract fun notificationDao(): NotificationDao
    abstract fun videoNoteDao(): VideoNoteDao
    abstract fun videoCommentDao(): VideoCommentDao
    abstract fun communityPostDao(): CommunityPostDao
    abstract fun blockRuleDao(): BlockRuleDao
    abstract fun studyQueueDao(): StudyQueueDao

    companion object {
        @Volatile
        private var INSTANCE: DevTubeDatabase? = null

        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `video_notes` (
                        `videoId` TEXT NOT NULL,
                        `videoTitle` TEXT NOT NULL,
                        `channel` TEXT NOT NULL,
                        `markdownContent` TEXT NOT NULL,
                        `bookmarksJson` TEXT NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`videoId`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `video_comments` (
                        `id` TEXT NOT NULL,
                        `videoId` TEXT NOT NULL,
                        `authorName` TEXT NOT NULL,
                        `authorHandle` TEXT NOT NULL,
                        `authorRole` TEXT NOT NULL,
                        `text` TEXT NOT NULL,
                        `timestampSeconds` INTEGER,
                        `codeSnippet` TEXT,
                        `upvotes` INTEGER NOT NULL,
                        `isUpvoted` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `community_posts` (
                        `id` TEXT NOT NULL,
                        `type` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `body` TEXT NOT NULL,
                        `authorName` TEXT NOT NULL,
                        `authorHandle` TEXT NOT NULL,
                        `cityTag` TEXT NOT NULL,
                        `languageTag` TEXT NOT NULL,
                        `videoId` TEXT,
                        `codeSnippet` TEXT,
                        `upvotes` INTEGER NOT NULL,
                        `isUpvoted` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `block_rules` (
                        `id` TEXT NOT NULL,
                        `type` TEXT NOT NULL,
                        `value` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `study_queue` (
                        `videoId` TEXT NOT NULL,
                        `sortOrder` INTEGER NOT NULL,
                        `title` TEXT NOT NULL,
                        `channel` TEXT NOT NULL,
                        `domain` TEXT NOT NULL,
                        `category` TEXT NOT NULL,
                        `duration` INTEGER NOT NULL,
                        `thumbnailUrl` TEXT NOT NULL,
                        `addedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`videoId`)
                    )
                    """.trimIndent()
                )
            }
        }

        fun getInstance(context: Context): DevTubeDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    DevTubeDatabase::class.java,
                    "devtube_sync.db"
                )
                    .addMigrations(MIGRATION_2_3)
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}

class DevTubeLocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("devtube_sync_prefs", Context.MODE_PRIVATE)
    val db: DevTubeDatabase = DevTubeDatabase.getInstance(context)
    private val syncDao = db.syncEventDao()

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        encodeDefaults = true
    }

    fun getLiveSiteUrl(): String {
        val raw = prefs.getString("live_site_url", DEFAULT_SITE_URL) ?: DEFAULT_SITE_URL
        return raw.trim().trimEnd('/').ifEmpty { DEFAULT_SITE_URL }
    }

    fun setLiveSiteUrl(url: String) {
        val clean = url.trim().trimEnd('/').ifEmpty { DEFAULT_SITE_URL }
        prefs.edit().putString("live_site_url", clean).apply()
    }

    fun getDeviceId(): String {
        val existing = prefs.getString("device_id", null)
        if (!existing.isNullOrBlank()) return existing
        val created = "android-${UUID.randomUUID().toString().take(8)}"
        prefs.edit().putString("device_id", created).apply()
        return created
    }

    fun getSyncCode(): String = prefs.getString("cloud_sync_code", "") ?: ""

    fun setSyncCode(code: String) {
        prefs.edit().putString("cloud_sync_code", code.trim().uppercase(Locale.US)).apply()
    }

    fun isDarkTheme(): Boolean = prefs.getBoolean("dark_theme", true)
    fun setDarkTheme(dark: Boolean) = prefs.edit().putBoolean("dark_theme", dark).apply()

    fun isBackgroundAudioEnabled(): Boolean = prefs.getBoolean("bg_audio_enabled", true)
    fun setBackgroundAudioEnabled(enabled: Boolean) =
        prefs.edit().putBoolean("bg_audio_enabled", enabled).apply()

    fun getLastEventId(): String = prefs.getString("last_event_id", "") ?: ""

    fun saveLastEventId(eventId: String) {
        prefs.edit().putString("last_event_id", eventId).apply()
    }

    fun getStudyStreak(): StudyStreakDto {
        return StudyStreakDto(
            streakDays = prefs.getInt("streak_days", 1),
            lastStudyDate = prefs.getString("streak_last_date", todayIso()) ?: todayIso(),
            totalReviews = prefs.getInt("streak_total_reviews", 0)
        )
    }

    fun incrementStudyReview(): StudyStreakDto {
        val today = todayIso()
        val prevDate = prefs.getString("streak_last_date", "") ?: ""
        var days = prefs.getInt("streak_days", 0)
        val total = prefs.getInt("streak_total_reviews", 0) + 1
        if (prevDate != today) {
            days = if (days <= 0) 1 else days + 1
        } else if (days <= 0) {
            days = 1
        }
        prefs.edit()
            .putInt("streak_days", days)
            .putString("streak_last_date", today)
            .putInt("streak_total_reviews", total)
            .apply()
        return StudyStreakDto(days, today, total)
    }

    // --- Social Profile & Followed Channels ---
    fun getSocialProfile(): SocialProfileDto {
        return SocialProfileDto(
            handle = prefs.getString("social_handle", "@dev_builder")?.takeIf { it.isNotBlank() } ?: "@dev_builder",
            displayName = prefs.getString("social_display_name", "DevTube Builder")?.takeIf { it.isNotBlank() } ?: "DevTube Builder",
            role = prefs.getString("social_role", "Full-Stack & AI Engineer")?.takeIf { it.isNotBlank() } ?: "Full-Stack & AI Engineer",
            cityOrCountry = prefs.getString("social_city", "India / Global")?.takeIf { it.isNotBlank() } ?: "India / Global"
        )
    }

    fun saveSocialProfile(profile: SocialProfileDto) {
        prefs.edit()
            .putString("social_handle", profile.handle.trim().ifBlank { "@dev_builder" })
            .putString("social_display_name", profile.displayName.trim().ifBlank { "DevTube Builder" })
            .putString("social_role", profile.role.trim().ifBlank { "Full-Stack & AI Engineer" })
            .putString("social_city", profile.cityOrCountry.trim().ifBlank { "India / Global" })
            .apply()
    }

    fun getFollowedChannelIds(): List<String> {
        val raw = prefs.getString("followed_channel_ids_json", null)
        if (raw.isNullOrBlank()) return listOf("krish-naik", "chai-aur-code", "crashcourse")
        return try {
            json.decodeFromString<List<String>>(raw)
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun setFollowedChannelIds(ids: List<String>) {
        prefs.edit().putString("followed_channel_ids_json", json.encodeToString(ids.distinct())).apply()
    }

    fun toggleFollowChannel(channelId: String): Boolean {
        val current = getFollowedChannelIds().toMutableList()
        val following = if (current.contains(channelId)) {
            current.remove(channelId)
            false
        } else {
            current.add(0, channelId)
            true
        }
        setFollowedChannelIds(current)
        return following
    }

    // --- Optional Supabase Config & Session ---
    fun getSupabaseUrl(): String = (prefs.getString("supabase_url", "") ?: "").trim().trimEnd('/')
    fun setSupabaseUrl(url: String) = prefs.edit().putString("supabase_url", url.trim().trimEnd('/')).apply()

    fun getSupabaseAnonKey(): String = (prefs.getString("supabase_anon_key", "") ?: "").trim()
    fun setSupabaseAnonKey(key: String) = prefs.edit().putString("supabase_anon_key", key.trim()).apply()

    fun getSupabaseAccessToken(): String = prefs.getString("supabase_access_token", "") ?: ""
    fun getSupabaseRefreshToken(): String = prefs.getString("supabase_refresh_token", "") ?: ""
    fun getSupabaseUserId(): String = prefs.getString("supabase_user_id", "") ?: ""
    fun getSupabaseUserEmail(): String = prefs.getString("supabase_user_email", "") ?: ""

    fun saveSupabaseSession(accessToken: String, refreshToken: String, userId: String, email: String) {
        prefs.edit()
            .putString("supabase_access_token", accessToken)
            .putString("supabase_refresh_token", refreshToken)
            .putString("supabase_user_id", userId)
            .putString("supabase_user_email", email)
            .apply()
    }

    fun clearSupabaseSession() {
        prefs.edit()
            .remove("supabase_access_token")
            .remove("supabase_refresh_token")
            .remove("supabase_user_id")
            .remove("supabase_user_email")
            .apply()
    }

    fun isSupabaseConfigured(): Boolean {
        val url = getSupabaseUrl()
        val key = getSupabaseAnonKey()
        if (isPlaceholderSupabaseValue(url) || isPlaceholderSupabaseValue(key)) return false
        return url.startsWith("https://", ignoreCase = true) || url.startsWith("http://", ignoreCase = true)
    }

    fun getSupabaseConfigStatus(): SupabaseConfigDto {
        val configured = isSupabaseConfigured()
        val token = getSupabaseAccessToken()
        val userId = getSupabaseUserId()
        return SupabaseConfigDto(
            url = getSupabaseUrl(),
            anonKey = getSupabaseAnonKey(),
            configured = configured,
            authenticated = configured && token.isNotBlank() && userId.isNotBlank(),
            userId = userId,
            email = getSupabaseUserEmail()
        )
    }

    private fun isPlaceholderSupabaseValue(value: String): Boolean {
        val lower = value.trim().lowercase(Locale.US)
        return lower.isEmpty() ||
            lower.contains("your_supabase") ||
            lower.contains("your-project") ||
            lower.contains("example.supabase.co")
    }

    fun applyDelta(event: RealtimeEvent) {
        try {
            syncDao.upsert(
                SyncEventEntity(
                    eventId = event.eventId,
                    type = event.type,
                    payloadJson = event.payloadJson,
                    timestampMs = event.timestampMs
                )
            )
            syncDao.pruneOlderThan(System.currentTimeMillis() - 7L * 24 * 3600 * 1000)
        } catch (_: Exception) {
        }
    }

    suspend fun upsertWatchProgressMonotonic(
        video: VideoItemDto,
        currentTimeSec: Int,
        durationSec: Int
    ) {
        val existing = db.watchProgressDao().findById(video.videoId)
        val safeDur = maxOf(durationSec, video.duration, existing?.durationSec ?: 0, 60)
        val safeTime = maxOf(currentTimeSec, 0)
        val bestPct = ((safeTime.toDouble() / safeDur.toDouble()) * 100.0).toInt().coerceIn(0, 100)
        val completed = (existing?.completed == true) || bestPct >= 90
        db.watchProgressDao().upsert(
            WatchProgressEntity(
                videoId = video.videoId,
                title = video.title,
                channel = video.channel,
                thumbnailUrl = video.thumbnailUrl.ifBlank {
                    "https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg"
                },
                category = video.category,
                domain = video.domain,
                durationSec = safeDur,
                currentTimeSec = safeTime,
                progressPercent = bestPct,
                completed = completed,
                lastWatchedAt = System.currentTimeMillis()
            )
        )
    }

    // --- Video Notes & Timestamped Bookmarks ---
    fun observeVideoNote(videoId: String): Flow<VideoNoteVaultDto?> =
        db.videoNoteDao().observeByVideoId(videoId).map { it?.toDto(json) }

    suspend fun getVideoNote(
        videoId: String,
        title: String = "Untitled",
        channel: String = "Unknown"
    ): VideoNoteVaultDto {
        return db.videoNoteDao().findByVideoId(videoId)?.toDto(json) ?: VideoNoteVaultDto(
            videoId = videoId,
            videoTitle = title,
            channel = channel,
            content = "",
            bookmarks = emptyList(),
            updatedAt = System.currentTimeMillis()
        )
    }

    suspend fun saveVideoNoteContent(
        videoId: String,
        videoTitle: String,
        channel: String,
        content: String
    ): VideoNoteVaultDto {
        val current = getVideoNote(videoId, videoTitle, channel)
        val updated = current.copy(
            videoTitle = videoTitle.ifBlank { current.videoTitle },
            channel = channel.ifBlank { current.channel },
            content = content,
            updatedAt = System.currentTimeMillis()
        )
        db.videoNoteDao().upsert(updated.toEntity(json))
        return updated
    }

    suspend fun addVideoTimestampBookmark(
        videoId: String,
        videoTitle: String,
        channel: String,
        timestampSec: Int,
        text: String,
        codeSnippet: String? = null
    ): VideoNoteBookmarkDto {
        val current = getVideoNote(videoId, videoTitle, channel)
        val safeSec = maxOf(0, timestampSec)
        val bm = VideoNoteBookmarkDto(
            id = "bm-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(6)}",
            timestamp = safeSec,
            formattedTime = CodeSnippetExtractor.formatTimestamp(safeSec),
            text = text.trim().ifBlank { "Key takeaway" },
            codeSnippet = codeSnippet?.trim()?.takeIf { it.isNotBlank() },
            createdAt = System.currentTimeMillis()
        )
        val merged = (current.bookmarks + bm).sortedBy { it.timestamp }
        val updated = current.copy(
            videoTitle = videoTitle.ifBlank { current.videoTitle },
            channel = channel.ifBlank { current.channel },
            bookmarks = merged,
            updatedAt = System.currentTimeMillis()
        )
        db.videoNoteDao().upsert(updated.toEntity(json))
        return bm
    }

    suspend fun deleteVideoTimestampBookmark(videoId: String, bookmarkId: String) {
        val current = db.videoNoteDao().findByVideoId(videoId)?.toDto(json) ?: return
        val updated = current.copy(
            bookmarks = current.bookmarks.filterNot { it.id == bookmarkId },
            updatedAt = System.currentTimeMillis()
        )
        db.videoNoteDao().upsert(updated.toEntity(json))
    }

    fun exportVideoNoteAsMarkdown(doc: VideoNoteVaultDto): String {
        val lines = mutableListOf(
            "# Developer Notes: ${doc.videoTitle}",
            "**Channel:** ${doc.channel}",
            "**Video ID:** ${doc.videoId}",
            "**Updated:** ${isoUtcString(doc.updatedAt)}",
            "",
            "## Timestamp Bookmarks"
        )
        if (doc.bookmarks.isEmpty()) {
            lines.add("_No timestamp bookmarks added yet._")
        } else {
            for (bm in doc.bookmarks) {
                lines.add("### [${bm.formattedTime}] ${bm.text}")
                if (!bm.codeSnippet.isNullOrBlank()) {
                    lines.add("```")
                    lines.add(bm.codeSnippet)
                    lines.add("```")
                }
                lines.add("")
            }
        }
        lines.add("")
        lines.add("## Markdown Notes")
        lines.add(doc.content.ifBlank { "_No additional notes written._" })
        return lines.joinToString("\n")
    }

    // --- Video Q&A Comments ---
    fun observeVideoComments(videoId: String): Flow<List<VideoDiscussionCommentDto>> =
        db.videoCommentDao().observeByVideoId(videoId).map { list -> list.map { it.toDto() } }

    suspend fun getVideoComments(videoId: String): List<VideoDiscussionCommentDto> =
        db.videoCommentDao().getByVideoId(videoId).map { it.toDto() }

    suspend fun upsertVideoComments(comments: List<VideoDiscussionCommentDto>) {
        if (comments.isEmpty()) return
        for (c in comments) {
            if (c.id.isBlank() || c.videoId.isBlank() || c.text.isBlank()) continue
            val existing = db.videoCommentDao().findById(c.id)
            if (existing == null) {
                db.videoCommentDao().upsert(c.toEntity())
            } else {
                db.videoCommentDao().upsert(
                    existing.copy(
                        upvotes = maxOf(existing.upvotes, c.upvotes),
                        codeSnippet = existing.codeSnippet ?: c.codeSnippet,
                        timestampSeconds = existing.timestampSeconds ?: c.timestampSeconds
                    )
                )
            }
        }
    }

    suspend fun addLocalVideoComment(
        videoId: String,
        text: String,
        timestampSeconds: Int? = null,
        codeSnippet: String? = null,
        isCommunityNote: Boolean = false
    ): VideoDiscussionCommentDto {
        val profile = getSocialProfile()
        val cleanText = text.trim()
        val resolvedTs = timestampSeconds ?: CodeSnippetExtractor.extractTimestampSeconds(cleanText)
        val comment = VideoDiscussionCommentDto(
            id = "cmt-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(6)}",
            videoId = videoId,
            authorName = profile.displayName,
            authorHandle = profile.handle,
            authorRole = profile.role,
            text = cleanText,
            timestampSeconds = resolvedTs,
            codeSnippet = codeSnippet?.trim()?.takeIf { it.isNotBlank() },
            isCommunityNote = isCommunityNote,
            upvotes = 1,
            isUpvoted = true,
            createdAt = System.currentTimeMillis()
        )
        db.videoCommentDao().upsert(comment.toEntity())
        return comment
    }

    suspend fun toggleUpvoteVideoComment(commentId: String): VideoDiscussionCommentDto? {
        val existing = db.videoCommentDao().findById(commentId) ?: return null
        val nextUpvoted = !existing.isUpvoted
        val nextCount = if (nextUpvoted) existing.upvotes + 1 else maxOf(0, existing.upvotes - 1)
        val updated = existing.copy(isUpvoted = nextUpvoted, upvotes = nextCount)
        db.videoCommentDao().upsert(updated)
        return updated.toDto()
    }

    // --- Community Feed Posts ---
    fun observeCommunityPosts(): Flow<List<CommunityPostDto>> =
        db.communityPostDao().observeAll().map { list -> list.map { it.toDto() } }

    suspend fun getCommunityPosts(): List<CommunityPostDto> =
        db.communityPostDao().getAll().map { it.toDto() }

    suspend fun createCommunityPost(
        type: String,
        title: String,
        body: String,
        videoId: String? = null,
        codeSnippet: String? = null,
        cityTag: String? = null,
        languageTag: String? = null
    ): CommunityPostDto {
        val profile = getSocialProfile()
        val cleanVid = videoId?.trim()?.takeIf { Regex("^[a-zA-Z0-9_-]{11}$").matches(it) }
        val post = CommunityPostDto(
            id = "post-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(6)}",
            type = type.trim().lowercase(Locale.US).ifBlank { "demo" },
            title = title.trim(),
            body = body.trim(),
            authorName = profile.displayName,
            authorHandle = profile.handle,
            cityTag = cityTag?.trim()?.ifBlank { profile.cityOrCountry } ?: profile.cityOrCountry,
            languageTag = languageTag?.trim()?.ifBlank { "English" } ?: "English",
            videoId = cleanVid,
            codeSnippet = codeSnippet?.trim()?.takeIf { it.isNotBlank() },
            upvotes = 1,
            isUpvoted = true,
            createdAt = System.currentTimeMillis()
        )
        db.communityPostDao().upsert(post.toEntity())
        return post
    }

    suspend fun toggleUpvoteCommunityPost(postId: String): CommunityPostDto? {
        val existing = db.communityPostDao().findById(postId) ?: return null
        val nextUpvoted = !existing.isUpvoted
        val nextCount = if (nextUpvoted) existing.upvotes + 1 else maxOf(0, existing.upvotes - 1)
        val updated = existing.copy(isUpvoted = nextUpvoted, upvotes = nextCount)
        db.communityPostDao().upsert(updated)
        return updated.toDto()
    }

    suspend fun ensureCommunitySeeds() {
        val now = System.currentTimeMillis()
        if (db.communityPostDao().count() == 0) {
            val seedPosts = listOf(
                CommunityPostEntity(
                    id = "seed-post-arch-1",
                    type = "architecture",
                    title = "System Design Note: Multi-Tenant SSE Fan-out with Bounded Backpressure",
                    body = "When scaling live developer notifications beyond 50k concurrent tabs in India/APAC, avoid per-request DB polling. Use an in-memory bounded ring buffer per topic + Redis Pub/Sub shard keys and replay from Last-Event-ID on mobile reconnects.",
                    authorName = "Rohan Kulkarni",
                    authorHandle = "@rohan_sys",
                    cityTag = "Bengaluru, IN",
                    languageTag = "English",
                    videoId = null,
                    codeSnippet = """
                        // Bounded SSE ring-buffer replay on Last-Event-ID
                        export function replaySince(events: SseEvent[], lastId?: string) {
                          if (!lastId) return events.slice(-15);
                          const idx = events.findIndex((e) => e.id === lastId);
                          return idx >= 0 ? events.slice(idx + 1) : events.slice(-15);
                        }
                    """.trimIndent(),
                    upvotes = 42,
                    isUpvoted = false,
                    createdAt = now - 3L * 3600 * 1000
                ),
                CommunityPostEntity(
                    id = "seed-post-demo-1",
                    type = "demo",
                    title = "Build-in-Public Demo: Visualising Transformer Self-Attention Heads & KV Cache",
                    body = "Walked through Chapter 5 (Transformers & LLMs) and built a lightweight TypeScript tensor shape inspector to verify Q·K^T scaling before softmax. Watch the deep-dive lecture right inside DevTube and compare notes!",
                    authorName = "Ananya Verma",
                    authorHandle = "@ananya_llm",
                    cityTag = "Hyderabad, IN",
                    languageTag = "English / Hinglish",
                    videoId = "wjZofJX0v4M",
                    codeSnippet = """
                        // Scaled dot-product attention score check
                        const scale = 1 / Math.sqrt(headDim);
                        const logits = matmul(Q, transpose(K)).map((row) => row.map((v) => v * scale));
                        const weights = logits.map(softmax);
                    """.trimIndent(),
                    upvotes = 58,
                    isUpvoted = false,
                    createdAt = now - 8L * 3600 * 1000
                ),
                CommunityPostEntity(
                    id = "seed-post-challenge-1",
                    type = "challenge",
                    title = "Weekly Blind 75 + LLM Engineering Challenge: Sliding Window Token Bucket",
                    body = "Week #9 Challenge: Implement an O(1) amortized sliding-window rate limiter for a Groq/LLM inference proxy (100 req/min per API key) AND pass the classic Blind 75 Longest Substring Without Repeating Characters test suite.",
                    authorName = "Vikramaditya Rao",
                    authorHandle = "@vikram_dsa",
                    cityTag = "Pune, IN",
                    languageTag = "English",
                    videoId = null,
                    codeSnippet = """
                        export function lengthOfLongestSubstring(s: string): number {
                          const lastSeen = new Map<string, number>();
                          let left = 0, best = 0;
                          for (let right = 0; right < s.length; right++) {
                            const prev = lastSeen.get(s[right]);
                            if (prev !== undefined && prev >= left) left = prev + 1;
                            lastSeen.set(s[right], right);
                            best = Math.max(best, right - left + 1);
                          }
                          return best;
                        }
                    """.trimIndent(),
                    upvotes = 37,
                    isUpvoted = false,
                    createdAt = now - 16L * 3600 * 1000
                ),
                CommunityPostEntity(
                    id = "seed-post-question-1",
                    type = "question",
                    title = "NLP Foundations: From N-gram Bag-of-Words to Subword BPE Tokenizers",
                    body = "Revisiting CrashCourse CS #36 on NLP before tuning multilingual Indic tokenizers (Hindi/Tamil/English code-mixed text). What vocabulary size gave your team the lowest fertility rate on Hinglish prompts?",
                    authorName = "Meera Krishnan",
                    authorHandle = "@meera_nlp",
                    cityTag = "Chennai, IN",
                    languageTag = "English / Tamil",
                    videoId = "fOvTtapxa9c",
                    codeSnippet = null,
                    upvotes = 29,
                    isUpvoted = false,
                    createdAt = now - 28L * 3600 * 1000
                )
            )
            db.communityPostDao().insertMissing(seedPosts)
        }

        val seedComments = listOf(
            VideoCommentEntity(
                id = "seed-c1",
                videoId = "fOvTtapxa9c",
                authorName = "Aarav Sharma",
                authorHandle = "@aarav_ml",
                authorRole = "NLP Engineer • Bengaluru",
                text = "Great breakdown around 02:15 on why bag-of-words & n-grams struggled before modern attention & embeddings.",
                timestampSeconds = 135,
                codeSnippet = null,
                upvotes = 24,
                isUpvoted = false,
                createdAt = now - 2L * 86_400_000L
            ),
            VideoCommentEntity(
                id = "seed-c2",
                videoId = "fOvTtapxa9c",
                authorName = "Priya Nair",
                authorHandle = "@priya_ai",
                authorRole = "ML Researcher",
                text = "Pair this lecture with CrashCourse AI #2 (Supervised Learning) in the Next Up carousel to see end-to-end training flow.",
                timestampSeconds = null,
                codeSnippet = null,
                upvotes = 17,
                isUpvoted = false,
                createdAt = now - 86_400_000L
            )
        )
        db.videoCommentDao().insertMissing(seedComments)
    }

    // --- Content Block Rules ---
    fun observeBlockRules(): Flow<List<BlockRuleDto>> =
        db.blockRuleDao().observeAll().map { list -> list.map { it.toDto() } }

    suspend fun getBlockRules(): List<BlockRuleDto> =
        db.blockRuleDao().getAll().map { it.toDto() }

    suspend fun addBlockRule(type: String, value: String): BlockRuleDto? {
        val cleanValue = value.trim()
        if (cleanValue.isEmpty()) return null
        val cleanType = when (type.trim().lowercase(Locale.US)) {
            "channel", "category" -> type.trim().lowercase(Locale.US)
            else -> "keyword"
        }
        val rule = BlockRuleDto(
            id = "rule-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(6)}",
            type = cleanType,
            value = cleanValue,
            createdAt = System.currentTimeMillis()
        )
        db.blockRuleDao().upsert(rule.toEntity())
        return rule
    }

    suspend fun deleteBlockRule(ruleId: String) {
        db.blockRuleDao().deleteById(ruleId)
    }

    // --- Study Queue ---
    fun observeStudyQueue(): Flow<List<StudyQueueItemDto>> =
        db.studyQueueDao().observeAll().map { list -> list.map { it.toDto() } }

    suspend fun getStudyQueue(): List<StudyQueueItemDto> =
        db.studyQueueDao().getAll().map { it.toDto() }

    suspend fun addToStudyQueue(
        video: VideoItemDto,
        playNext: Boolean = false,
        afterVideoId: String? = null
    ): Boolean {
        if (video.videoId.isBlank()) return false
        val current = db.studyQueueDao().getAll().toMutableList()
        if (current.any { it.videoId == video.videoId }) {
            return false
        }
        val newItem = StudyQueueEntity(
            videoId = video.videoId,
            sortOrder = current.size,
            title = video.title,
            channel = video.channel,
            domain = video.domain,
            category = video.category,
            duration = video.duration,
            thumbnailUrl = video.thumbnailUrl.ifBlank {
                "https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg"
            },
            addedAt = System.currentTimeMillis()
        )
        if (playNext && current.isNotEmpty()) {
            val anchorIdx = if (!afterVideoId.isNullOrBlank()) {
                current.indexOfFirst { it.videoId == afterVideoId }
            } else {
                0
            }
            val insertAt = if (anchorIdx >= 0) minOf(anchorIdx + 1, current.size) else 0
            current.add(insertAt, newItem)
        } else {
            current.add(newItem)
        }
        val reindexed = current.take(60).mapIndexed { idx, item -> item.copy(sortOrder = idx) }
        db.studyQueueDao().upsertAll(reindexed)
        return true
    }

    suspend fun removeFromStudyQueue(videoId: String) {
        db.studyQueueDao().deleteById(videoId)
        val remaining = db.studyQueueDao().getAll()
        if (remaining.isNotEmpty()) {
            db.studyQueueDao().upsertAll(remaining.mapIndexed { idx, item -> item.copy(sortOrder = idx) })
        }
    }

    suspend fun moveStudyQueueItem(videoId: String, moveUp: Boolean) {
        val list = db.studyQueueDao().getAll().toMutableList()
        val idx = list.indexOfFirst { it.videoId == videoId }
        if (idx == -1) return
        val targetIdx = if (moveUp) idx - 1 else idx + 1
        if (targetIdx !in list.indices) return
        val item = list.removeAt(idx)
        list.add(targetIdx, item)
        db.studyQueueDao().upsertAll(list.mapIndexed { i, it -> it.copy(sortOrder = i) })
    }

    suspend fun clearStudyQueue() {
        db.studyQueueDao().clearAll()
    }

    // --- Schema-v2 JSON Vault Backup (compatible with src/utils/vaultBackup.ts) ---
    suspend fun exportVaultJson(): String {
        val watchHistory = db.watchProgressDao().getAll().map { it.toDto() }
        val notesMap = db.videoNoteDao().getAll().associate { entity ->
            entity.videoId to entity.toDto(json)
        }
        val flashcards = db.flashcardDao().getAll().map { it.toDto() }
        val roadmaps = db.roadmapDao().getAll().map { it.toDto(json) }
        val customVideos = db.videoDao().getAll()
            .filter { it.isCustom || it.isSaved || it.isLiked }
            .map { it.toDto(json) }
        val blockRules = db.blockRuleDao().getAll().map { it.toDto() }
        val studyQueue = db.studyQueueDao().getAll().map { it.toDto() }

        val payload = DevTubeVaultBackupDto(
            schemaVersion = 2,
            exportedAt = isoUtcString(System.currentTimeMillis()),
            watchHistory = watchHistory,
            notes = notesMap,
            flashcards = flashcards,
            studyStreak = getStudyStreak(),
            roadmaps = roadmaps,
            customVideos = customVideos,
            theme = if (isDarkTheme()) "dark" else "light",
            blockRules = blockRules,
            studyQueue = studyQueue
        )
        return VaultJsonCodec.encodeVault(payload)
    }

    suspend fun importVaultJson(raw: String): VaultImportResult {
        val decoded = VaultJsonCodec.decodeVault(raw)
        if (decoded.isFailure) {
            return VaultImportResult(
                success = false,
                error = decoded.exceptionOrNull()?.message ?: "Invalid DevTube vault JSON file."
            )
        }
        val payload = decoded.getOrThrow()

        var notesCount = 0
        for ((keyVid, remoteNote) in payload.notes) {
            val vid = remoteNote.videoId.ifBlank { keyVid }.trim()
            if (vid.isEmpty()) continue
            val local = db.videoNoteDao().findByVideoId(vid)?.toDto(json)
            if (local == null) {
                db.videoNoteDao().upsert(remoteNote.copy(videoId = vid).toEntity(json))
                notesCount++
            } else {
                val mergedBookmarks = (local.bookmarks + remoteNote.bookmarks)
                    .distinctBy { it.id.ifBlank { "${it.timestamp}:${it.text}" } }
                    .sortedBy { it.timestamp }
                val useRemoteContent = remoteNote.updatedAt >= local.updatedAt && remoteNote.content.isNotBlank()
                val merged = local.copy(
                    videoTitle = remoteNote.videoTitle.takeIf { it.isNotBlank() && it != "Untitled" } ?: local.videoTitle,
                    channel = remoteNote.channel.takeIf { it.isNotBlank() && it != "Unknown" } ?: local.channel,
                    content = if (useRemoteContent) remoteNote.content else local.content.ifBlank { remoteNote.content },
                    bookmarks = mergedBookmarks,
                    updatedAt = maxOf(local.updatedAt, remoteNote.updatedAt)
                )
                db.videoNoteDao().upsert(merged.toEntity(json))
                notesCount++
            }
        }

        val snapshot = SyncSnapshotDto(
            version = payload.schemaVersion,
            deviceId = getDeviceId(),
            customVideos = payload.customVideos,
            watchHistory = payload.watchHistory,
            roadmaps = payload.roadmaps,
            flashcards = payload.flashcards,
            studyStreak = payload.studyStreak,
            theme = payload.theme
        )
        val (videosMerged, cardsMerged, roadmapsMerged) = applySyncSnapshot(snapshot)

        var blockRulesCount = 0
        if (payload.blockRules.isNotEmpty()) {
            val validRules = payload.blockRules
                .filter { it.value.isNotBlank() }
                .map {
                    it.copy(
                        id = it.id.ifBlank { "rule-${UUID.randomUUID().toString().take(8)}" },
                        type = it.type.ifBlank { "keyword" },
                        createdAt = if (it.createdAt > 0L) it.createdAt else System.currentTimeMillis()
                    ).toEntity()
                }
            if (validRules.isNotEmpty()) {
                db.blockRuleDao().insertMissing(validRules)
                blockRulesCount = validRules.size
            }
        }

        var studyQueueCount = 0
        if (payload.studyQueue.isNotEmpty()) {
            val existingIds = db.studyQueueDao().getAll().map { it.videoId }.toHashSet()
            var nextOrder = existingIds.size
            val toAdd = mutableListOf<StudyQueueEntity>()
            for (q in payload.studyQueue.sortedBy { it.sortOrder }) {
                if (q.videoId.isBlank() || existingIds.contains(q.videoId)) continue
                existingIds.add(q.videoId)
                toAdd.add(
                    q.copy(
                        sortOrder = nextOrder++,
                        addedAt = if (q.addedAt > 0L) q.addedAt else System.currentTimeMillis()
                    ).toEntity()
                )
            }
            if (toAdd.isNotEmpty()) {
                db.studyQueueDao().upsertAll(toAdd)
                studyQueueCount = toAdd.size
            }
        }

        if (payload.theme == "light" || payload.theme == "dark") {
            setDarkTheme(payload.theme == "dark")
        }

        return VaultImportResult(
            success = true,
            notesCount = notesCount,
            flashcardsCount = maxOf(cardsMerged, payload.flashcards.size),
            historyCount = payload.watchHistory.size,
            roadmapsCount = maxOf(roadmapsMerged, payload.roadmaps.size),
            videosCount = maxOf(videosMerged, payload.customVideos.size),
            blockRulesCount = blockRulesCount,
            studyQueueCount = studyQueueCount
        )
    }

    suspend fun buildSyncSnapshot(): SyncSnapshotDto {
        val customVideos = db.videoDao().getAll()
            .filter { it.isCustom || it.isSaved || it.isLiked }
            .take(60)
            .map { it.toDto(json) }
        val watchHistory = db.watchProgressDao().getAll().take(40).map { it.toDto() }
        val roadmaps = db.roadmapDao().getAll().map { it.toDto(json) }
        val flashcards = db.flashcardDao().getAll().map { it.toDto() }
        return SyncSnapshotDto(
            version = 2,
            deviceId = getDeviceId(),
            exportedAt = System.currentTimeMillis(),
            customVideos = customVideos,
            watchHistory = watchHistory,
            roadmaps = roadmaps,
            flashcards = flashcards,
            studyStreak = getStudyStreak(),
            theme = if (isDarkTheme()) "dark" else "light"
        )
    }

    suspend fun applySyncSnapshot(snapshot: SyncSnapshotDto): Triple<Int, Int, Int> {
        var videosMerged = 0
        var cardsMerged = 0
        var roadmapsMerged = 0

        if (snapshot.customVideos.isNotEmpty()) {
            val existingIds = db.videoDao().getAll().map { it.videoId }.toHashSet()
            val toInsert = snapshot.customVideos
                .filter { it.videoId.isNotBlank() && !existingIds.contains(it.videoId) }
                .map { it.toEntity(json, isCustom = true) }
            if (toInsert.isNotEmpty()) {
                db.videoDao().upsertAll(toInsert)
                videosMerged = toInsert.size
            }
        }

        // Monotonic conflict resolution for watch history
        for (remote in snapshot.watchHistory) {
            if (remote.videoId.isBlank()) continue
            val local = db.watchProgressDao().findById(remote.videoId)
            if (local == null) {
                db.watchProgressDao().upsert(remote.toEntity())
            } else {
                val bestTime = maxOf(local.currentTimeSec, remote.currentTime)
                val bestDur = maxOf(local.durationSec, remote.duration, 60)
                val bestPct = ((bestTime.toDouble() / bestDur.toDouble()) * 100.0).toInt().coerceIn(0, 100)
                val newer = remote.lastWatchedAt > local.lastWatchedAt
                db.watchProgressDao().upsert(
                    WatchProgressEntity(
                        videoId = remote.videoId,
                        title = if (newer && remote.title.isNotBlank()) remote.title else local.title,
                        channel = if (newer && remote.channel.isNotBlank()) remote.channel else local.channel,
                        thumbnailUrl = local.thumbnailUrl.ifBlank { remote.thumbnailUrl },
                        category = local.category.ifBlank { remote.category },
                        domain = local.domain.ifBlank { remote.domain },
                        durationSec = bestDur,
                        currentTimeSec = bestTime,
                        progressPercent = maxOf(bestPct, local.progressPercent, remote.progressPercent),
                        completed = local.completed || remote.completed || bestPct >= 90,
                        lastWatchedAt = maxOf(local.lastWatchedAt, remote.lastWatchedAt)
                    )
                )
            }
        }

        // Monotonic merge for flashcards
        if (snapshot.flashcards.isNotEmpty()) {
            val localMap = db.flashcardDao().getAll().associateBy { it.id }
            for (remoteFc in snapshot.flashcards) {
                if (remoteFc.id.isBlank()) continue
                val localFc = localMap[remoteFc.id]
                if (localFc == null) {
                    db.flashcardDao().upsert(remoteFc.toEntity())
                    cardsMerged++
                } else if (remoteFc.reviews > localFc.reviews || remoteFc.lastReviewedAt > localFc.lastReviewedAt) {
                    db.flashcardDao().upsert(
                        localFc.copy(
                            status = remoteFc.status,
                            reviews = maxOf(localFc.reviews, remoteFc.reviews),
                            lastReviewedAt = maxOf(localFc.lastReviewedAt, remoteFc.lastReviewedAt),
                            nextReviewAt = maxOf(localFc.nextReviewAt, remoteFc.nextReviewAt)
                        )
                    )
                }
            }
        }

        // Roadmaps merge
        val existingRoadmaps = db.roadmapDao().getAll().map { it.id }.toHashSet()
        for (rm in snapshot.roadmaps) {
            if (rm.id.isNotBlank() && !existingRoadmaps.contains(rm.id)) {
                db.roadmapDao().upsert(rm.toEntity(json))
                roadmapsMerged++
            }
        }

        val curStreak = getStudyStreak()
        if (snapshot.studyStreak.totalReviews > curStreak.totalReviews) {
            prefs.edit()
                .putInt("streak_days", snapshot.studyStreak.streakDays)
                .putString("streak_last_date", snapshot.studyStreak.lastStudyDate.ifBlank { todayIso() })
                .putInt("streak_total_reviews", snapshot.studyStreak.totalReviews)
                .apply()
        }

        return Triple(videosMerged, cardsMerged, roadmapsMerged)
    }

    private fun todayIso(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

    private fun isoUtcString(epochMs: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date(epochMs))
    }

    companion object {
        const val DEFAULT_SITE_URL = "https://tubec.netlify.app"
    }
}

fun VideoEntity.toDto(json: Json): VideoItemDto {
    val tags = try {
        json.decodeFromString<List<String>>(tagsJson)
    } catch (_: Exception) {
        emptyList()
    }
    return VideoItemDto(
        id = id,
        videoId = videoId,
        title = title,
        channel = channel,
        domain = domain,
        category = category,
        subcategoryId = subcategoryId,
        duration = duration,
        thumbnailUrl = thumbnailUrl,
        viewCount = viewCount,
        likes = likes,
        timestamp = timestamp,
        source = source,
        tags = tags,
        isLiked = isLiked,
        isSaved = isSaved
    )
}

fun VideoItemDto.toEntity(json: Json, isCustom: Boolean = false): VideoEntity {
    return VideoEntity(
        videoId = videoId,
        id = id.ifBlank { "vid-$videoId" },
        title = title,
        channel = channel,
        domain = domain,
        category = category,
        subcategoryId = subcategoryId,
        duration = duration,
        thumbnailUrl = thumbnailUrl.ifBlank { "https://i.ytimg.com/vi/$videoId/hqdefault.jpg" },
        viewCount = viewCount,
        likes = likes,
        timestamp = timestamp,
        source = source,
        tagsJson = json.encodeToString(tags),
        isLiked = isLiked,
        isSaved = isSaved,
        isCustom = isCustom
    )
}

fun WatchProgressEntity.toDto(): WatchProgressDto = WatchProgressDto(
    videoId = videoId,
    title = title,
    channel = channel,
    thumbnailUrl = thumbnailUrl,
    category = category,
    domain = domain,
    duration = durationSec,
    currentTime = currentTimeSec,
    progressPercent = progressPercent,
    completed = completed,
    lastWatchedAt = lastWatchedAt
)

fun WatchProgressDto.toEntity(): WatchProgressEntity = WatchProgressEntity(
    videoId = videoId,
    title = title,
    channel = channel,
    thumbnailUrl = thumbnailUrl.ifBlank { "https://i.ytimg.com/vi/$videoId/hqdefault.jpg" },
    category = category,
    domain = domain,
    durationSec = maxOf(duration, 60),
    currentTimeSec = maxOf(currentTime, 0),
    progressPercent = progressPercent.coerceIn(0, 100),
    completed = completed,
    lastWatchedAt = lastWatchedAt
)

fun FlashcardEntity.toDto(): FlashcardDto = FlashcardDto(
    id = id,
    front = front,
    back = back,
    domain = domain,
    category = category,
    videoId = videoId,
    videoTitle = videoTitle,
    timestamp = timestampSec,
    status = status,
    reviews = reviews,
    lastReviewedAt = lastReviewedAt,
    nextReviewAt = nextReviewAt,
    createdAt = createdAt
)

fun FlashcardDto.toEntity(): FlashcardEntity = FlashcardEntity(
    id = id,
    front = front,
    back = back,
    domain = domain,
    category = category,
    videoId = videoId,
    videoTitle = videoTitle,
    timestampSec = timestamp,
    status = status,
    reviews = reviews,
    lastReviewedAt = lastReviewedAt,
    nextReviewAt = nextReviewAt,
    createdAt = createdAt
)

fun RoadmapEntity.toDto(json: Json): RoadmapDto {
    val steps = try {
        json.decodeFromString<List<RoadmapStepDto>>(stepsJson)
    } catch (_: Exception) {
        emptyList()
    }
    return RoadmapDto(
        id = id,
        title = title,
        description = description,
        domain = domain,
        targetRole = targetRole,
        createdAt = createdAt,
        updatedAt = updatedAt,
        steps = steps
    )
}

fun RoadmapDto.toEntity(json: Json): RoadmapEntity = RoadmapEntity(
    id = id,
    title = title,
    description = description,
    domain = domain,
    targetRole = targetRole,
    stepsJson = json.encodeToString(steps),
    createdAt = createdAt,
    updatedAt = updatedAt
)

fun VideoNoteEntity.toDto(json: Json): VideoNoteVaultDto {
    val bms = try {
        json.decodeFromString<List<VideoNoteBookmarkDto>>(bookmarksJson)
    } catch (_: Exception) {
        emptyList()
    }
    return VideoNoteVaultDto(
        videoId = videoId,
        videoTitle = videoTitle,
        channel = channel,
        content = markdownContent,
        bookmarks = bms,
        updatedAt = updatedAt
    )
}

fun VideoNoteVaultDto.toEntity(json: Json): VideoNoteEntity = VideoNoteEntity(
    videoId = videoId,
    videoTitle = videoTitle,
    channel = channel,
    markdownContent = content,
    bookmarksJson = json.encodeToString(bookmarks),
    updatedAt = updatedAt
)

fun VideoCommentEntity.toDto(): VideoDiscussionCommentDto = VideoDiscussionCommentDto(
    id = id,
    videoId = videoId,
    authorName = authorName,
    authorHandle = authorHandle,
    authorRole = authorRole,
    text = text,
    timestampSeconds = timestampSeconds,
    codeSnippet = codeSnippet,
    upvotes = upvotes,
    isUpvoted = isUpvoted,
    createdAt = createdAt
)

fun VideoDiscussionCommentDto.toEntity(): VideoCommentEntity = VideoCommentEntity(
    id = id,
    videoId = videoId,
    authorName = authorName,
    authorHandle = authorHandle,
    authorRole = authorRole,
    text = text,
    timestampSeconds = timestampSeconds,
    codeSnippet = codeSnippet,
    upvotes = upvotes,
    isUpvoted = isUpvoted,
    createdAt = createdAt
)

fun CommunityPostEntity.toDto(): CommunityPostDto = CommunityPostDto(
    id = id,
    type = type,
    title = title,
    body = body,
    authorName = authorName,
    authorHandle = authorHandle,
    cityTag = cityTag,
    languageTag = languageTag,
    videoId = videoId,
    codeSnippet = codeSnippet,
    upvotes = upvotes,
    isUpvoted = isUpvoted,
    createdAt = createdAt
)

fun CommunityPostDto.toEntity(): CommunityPostEntity = CommunityPostEntity(
    id = id,
    type = type,
    title = title,
    body = body,
    authorName = authorName,
    authorHandle = authorHandle,
    cityTag = cityTag,
    languageTag = languageTag,
    videoId = videoId,
    codeSnippet = codeSnippet,
    upvotes = upvotes,
    isUpvoted = isUpvoted,
    createdAt = createdAt
)

fun BlockRuleEntity.toDto(): BlockRuleDto = BlockRuleDto(
    id = id,
    type = type,
    value = value,
    createdAt = createdAt
)

fun BlockRuleDto.toEntity(): BlockRuleEntity = BlockRuleEntity(
    id = id,
    type = type,
    value = value,
    createdAt = createdAt
)

fun StudyQueueEntity.toDto(): StudyQueueItemDto = StudyQueueItemDto(
    videoId = videoId,
    sortOrder = sortOrder,
    title = title,
    channel = channel,
    domain = domain,
    category = category,
    duration = duration,
    thumbnailUrl = thumbnailUrl,
    addedAt = addedAt
)

fun StudyQueueItemDto.toEntity(): StudyQueueEntity = StudyQueueEntity(
    videoId = videoId,
    sortOrder = sortOrder,
    title = title,
    channel = channel,
    domain = domain,
    category = category,
    duration = duration,
    thumbnailUrl = thumbnailUrl,
    addedAt = addedAt
)
