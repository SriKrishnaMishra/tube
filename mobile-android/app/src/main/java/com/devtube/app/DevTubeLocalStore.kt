package com.devtube.app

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

@Dao
interface SyncEventDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    fun upsert(entity: SyncEventEntity)

    @Query("SELECT eventId FROM sync_events ORDER BY timestamp_ms DESC LIMIT 1")
    fun latestEventId(): String?

    @Query("DELETE FROM sync_events WHERE timestamp_ms < :cutoffMs")
    fun pruneOlderThan(cutoffMs: Long)
}

@Database(entities = [SyncEventEntity::class], version = 1, exportSchema = false)
abstract class DevTubeDatabase : RoomDatabase() {
    abstract fun syncEventDao(): SyncEventDao

    companion object {
        @Volatile
        private var INSTANCE: DevTubeDatabase? = null

        fun getInstance(context: Context): DevTubeDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    DevTubeDatabase::class.java,
                    "devtube_sync.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}

class DevTubeLocalStore(context: Context) {
    private val prefs = context.getSharedPreferences("devtube_sync_prefs", Context.MODE_PRIVATE)
    private val dao = DevTubeDatabase.getInstance(context).syncEventDao()

    fun getLastEventId(): String {
        return prefs.getString("last_event_id", "") ?: ""
    }

    fun saveLastEventId(eventId: String) {
        prefs.edit().putString("last_event_id", eventId).apply()
    }

    fun applyDelta(event: RealtimeEvent) {
        try {
            dao.upsert(
                SyncEventEntity(
                    eventId = event.eventId,
                    type = event.type,
                    payloadJson = event.payloadJson,
                    timestampMs = event.timestampMs
                )
            )
            dao.pruneOlderThan(System.currentTimeMillis() - 7L * 24 * 3600 * 1000)
        } catch (_: Exception) {
        }
    }
}
