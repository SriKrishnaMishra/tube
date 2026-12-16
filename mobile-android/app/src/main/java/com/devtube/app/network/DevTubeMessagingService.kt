package com.devtube.app.network

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.devtube.app.data.DevTubeLocalStore
import com.devtube.app.data.NotificationEntity
import com.devtube.app.data.RealtimeEvent
import com.devtube.app.data.toEntity
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.util.concurrent.TimeUnit

class DevTubeMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        val store = DevTubeLocalStore(applicationContext)
        val client = DevTubeApiClient(store)
        CoroutineScope(Dispatchers.IO).launch {
            client.registerFcmToken(token)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val eventType = message.data["type"] ?: "CATALOG_DELTA"
        val eventId = message.data["eventId"] ?: "fcm_${System.currentTimeMillis()}"
        val title = message.data["title"] ?: message.notification?.title ?: "DevTube Update"
        val body = message.data["message"] ?: message.notification?.body ?: ""

        when (eventType) {
            "COWATCH_INVITE" -> {
                val roomId = message.data["roomId"].orEmpty()
                val host = message.data["host"] ?: "DevTube Community"
                NotificationHelper.showDeepLinkNotification(
                    context = this,
                    title = title,
                    message = "Host $host invited you to Co-Watch room $roomId.",
                    deepLink = "devtube://room/$roomId",
                    notifId = roomId.hashCode()
                )
            }
            "NEW_UPLOAD" -> {
                val videoId = message.data["videoId"].orEmpty()
                val deepLink = if (videoId.isNotBlank()) "devtube://watch?v=$videoId" else "devtube://watch"
                NotificationHelper.showDeepLinkNotification(
                    context = this,
                    title = title,
                    message = body.ifBlank { "New developer masterclass available." },
                    deepLink = deepLink,
                    notifId = eventId.hashCode()
                )
                enqueueDeltaSync(eventId)
            }
            else -> enqueueDeltaSync(eventId)
        }
    }

    private fun enqueueDeltaSync(eventId: String) {
        val syncWork = OneTimeWorkRequestBuilder<CatalogDeltaWorker>()
            .setInputData(workDataOf("eventId" to eventId))
            .build()
        WorkManager.getInstance(this).enqueueUniqueWork(
            "catalog_delta_sync",
            ExistingWorkPolicy.REPLACE,
            syncWork
        )
    }
}

class CatalogDeltaWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    override suspend fun doWork(): Result {
        val store = DevTubeLocalStore(applicationContext)
        val api = DevTubeApiClient(store)
        val eventId = inputData.getString("eventId") ?: "bg_${System.currentTimeMillis()}"

        return try {
            val uploads = api.fetchLiveUploads(limit = 16)
            if (uploads.isNotEmpty()) {
                val existingIds = store.db.videoDao().getAll().map { it.videoId }.toHashSet()
                val newOnes = uploads.filter { !existingIds.contains(it.videoId) }
                if (newOnes.isNotEmpty()) {
                    store.db.videoDao().upsertAll(newOnes.map { it.toEntity(json, isCustom = false) })
                    val first = newOnes.first()
                    store.db.notificationDao().upsert(
                        NotificationEntity(
                            id = "upload_${first.videoId}",
                            title = "New from ${first.channel}",
                            message = first.title,
                            type = "video",
                            deepLinkUrl = "devtube://watch?v=${first.videoId}",
                            timestampMs = System.currentTimeMillis()
                        )
                    )
                    NotificationHelper.showDeepLinkNotification(
                        context = applicationContext,
                        title = "New from ${first.channel}",
                        message = first.title,
                        deepLink = "devtube://watch?v=${first.videoId}",
                        notifId = first.videoId.hashCode()
                    )
                }
            }

            // Also sync profile snapshot if user configured a sync code
            val syncCode = store.getSyncCode()
            if (syncCode.isNotBlank()) {
                val snapshot = store.buildSyncSnapshot()
                api.pushSyncSnapshot(syncCode, snapshot)
            }

            store.applyDelta(RealtimeEvent(eventId = eventId, type = "CATALOG_DELTA", payloadJson = "{}"))
            store.saveLastEventId(eventId)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        fun schedulePeriodicSync(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val work = PeriodicWorkRequestBuilder<CatalogDeltaWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "devtube_periodic_live_sync",
                ExistingPeriodicWorkPolicy.KEEP,
                work
            )
        }
    }
}

object NotificationHelper {
    private const val CHANNEL_ID = "devtube_realtime_channel"

    fun showDeepLinkNotification(
        context: Context,
        title: String,
        message: String,
        deepLink: String,
        notifId: Int
    ) {
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            mgr.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "DevTube Live Uploads & Co-Watch",
                    NotificationManager.IMPORTANCE_HIGH
                )
            )
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).apply {
            setPackage(context.packageName)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            notifId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(message)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        mgr.notify(notifId, notif)
    }
}
