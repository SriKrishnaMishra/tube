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
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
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

@Database(
    entities = [
        SyncEventEntity::class,
        VideoEntity::class,
        WatchProgressEntity::class,
        FlashcardEntity::class,
        RoadmapEntity::class,
        NotificationEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class DevTubeDatabase : RoomDatabase() {
    abstract fun syncEventDao(): SyncEventDao
    abstract fun videoDao(): VideoDao
    abstract fun watchProgressDao(): WatchProgressDao
    abstract fun flashcardDao(): FlashcardDao
    abstract fun roadmapDao(): RoadmapDao
    abstract fun notificationDao(): NotificationDao

    companion object {
        @Volatile
        private var INSTANCE: DevTubeDatabase? = null

        fun getInstance(context: Context): DevTubeDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    DevTubeDatabase::class.java,
                    "devtube_sync.db"
                )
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
        for (remoteFc in snapshot.flashcards) {
            if (remoteFc.id.isBlank()) continue
            val localMap = db.flashcardDao().getAll().associateBy { it.id }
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
