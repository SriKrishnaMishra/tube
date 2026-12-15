package com.devtube.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class DevTubeMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        SyncRepository.registerFcmToken(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val eventType = message.data["type"] ?: return
        val eventId = message.data["eventId"] ?: return

        when (eventType) {
            "COWATCH_INVITE" -> {
                NotificationHelper.showRoomInvite(
                    context = this,
                    roomId = message.data["roomId"].orEmpty(),
                    title = message.data["title"] ?: "Co-Watch Study Room Live",
                    host = message.data["host"] ?: "DevTube Community"
                )
            }
            "CATALOG_DELTA" -> {
                val syncWork = OneTimeWorkRequestBuilder<CatalogDeltaWorker>()
                    .setInputData(workDataOf("eventId" to eventId))
                    .build()
                WorkManager.getInstance(this).enqueueUniqueWork(
                    "catalog_delta_sync",
                    ExistingWorkPolicy.KEEP,
                    syncWork
                )
            }
        }
    }
}

class CatalogDeltaWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val eventId = inputData.getString("eventId") ?: return Result.success()
        val store = DevTubeLocalStore(applicationContext)
        store.applyDelta(RealtimeEvent(eventId = eventId, type = "CATALOG_DELTA", payloadJson = "{}"))
        store.saveLastEventId(eventId)
        return Result.success()
    }
}

object SyncRepository {
    private const val DEFAULT_BASE_URL = "https://tubec.netlify.app"

    fun registerFcmToken(context: Context, token: String) {
        Thread {
            try {
                val prefs = context.getSharedPreferences("devtube_sync_prefs", Context.MODE_PRIVATE)
                val baseUrl = prefs.getString("live_site_url", DEFAULT_BASE_URL) ?: DEFAULT_BASE_URL
                val conn = (URL("${baseUrl.trimEnd('/')}/api/push/register-token").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                    connectTimeout = 5_000
                }
                val payload = JSONObject().apply {
                    put("token", token)
                    put("platform", "android")
                }
                conn.outputStream.use { it.write(payload.toString().toByteArray()) }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {
            }
        }.start()
    }
}

object NotificationHelper {
    private const val CHANNEL_ID = "devtube_cowatch_channel"

    fun showRoomInvite(context: Context, roomId: String, title: String, host: String) {
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            mgr.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "DevTube Co-Watch & Study Alerts", NotificationManager.IMPORTANCE_HIGH)
            )
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("devtube://room/$roomId")).apply {
            setPackage(context.packageName)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            roomId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText("Host $host invited you to join the live study room.")
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        mgr.notify(roomId.hashCode(), notif)
    }
}
