package com.devtube.app.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat.MediaStyle
import com.devtube.app.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * Foreground MediaSession service enabling lock-screen transport controls,
 * notification playback actions (-10s / Play-Pause / +10s), and background audio.
 */
class DevTubeMediaService : Service() {

    private lateinit var mediaSession: MediaSessionCompat
    private val serviceScope = CoroutineScope(Dispatchers.Main + Job())

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()

        mediaSession = MediaSessionCompat(this, "DevTubeMediaSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() = DevTubePlayerController.play()
                override fun onPause() = DevTubePlayerController.pause()
                override fun onFastForward() = DevTubePlayerController.seekRelative(10.0)
                override fun onRewind() = DevTubePlayerController.seekRelative(-10.0)
                override fun onSeekTo(pos: Long) = DevTubePlayerController.seekTo(pos / 1000.0)
                override fun onStop() {
                    DevTubePlayerController.closePlayer()
                    stopSelf()
                }
            })
            isActive = true
        }

        serviceScope.launch {
            DevTubePlayerController.state.collectLatest { st ->
                val video = st.activeVideo
                if (video == null) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                } else {
                    updateSessionAndNotification(st)
                }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_TOGGLE_PLAY -> DevTubePlayerController.togglePlayPause()
            ACTION_REWIND -> DevTubePlayerController.seekRelative(-10.0)
            ACTION_FORWARD -> DevTubePlayerController.seekRelative(10.0)
            ACTION_STOP -> {
                DevTubePlayerController.closePlayer()
                stopSelf()
                return START_NOT_STICKY
            }
        }
        val st = DevTubePlayerController.state.value
        if (st.activeVideo != null) {
            startForeground(NOTIFICATION_ID, buildNotification(st))
        }
        return START_STICKY
    }

    private fun updateSessionAndNotification(st: PlayerUiState) {
        val video = st.activeVideo ?: return
        val metadata = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, video.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, video.channel)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, video.category)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, (st.durationSec * 1000).toLong())
            .build()
        mediaSession.setMetadata(metadata)

        val stateCode = if (st.isPlaying) {
            PlaybackStateCompat.STATE_PLAYING
        } else {
            PlaybackStateCompat.STATE_PAUSED
        }
        val playbackState = PlaybackStateCompat.Builder()
            .setActions(
                PlaybackStateCompat.ACTION_PLAY or
                    PlaybackStateCompat.ACTION_PAUSE or
                    PlaybackStateCompat.ACTION_PLAY_PAUSE or
                    PlaybackStateCompat.ACTION_FAST_FORWARD or
                    PlaybackStateCompat.ACTION_REWIND or
                    PlaybackStateCompat.ACTION_SEEK_TO or
                    PlaybackStateCompat.ACTION_STOP
            )
            .setState(
                stateCode,
                (st.currentTimeSec * 1000).toLong(),
                st.playbackRate.toFloat()
            )
            .build()
        mediaSession.setPlaybackState(playbackState)

        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(NOTIFICATION_ID, buildNotification(st))
    }

    private fun buildNotification(st: PlayerUiState): Notification {
        val video = st.activeVideo
        val contentIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val playPauseAction = NotificationCompat.Action(
            if (st.isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
            if (st.isPlaying) "Pause" else "Play",
            servicePendingIntent(ACTION_TOGGLE_PLAY, 1)
        )
        val rewindAction = NotificationCompat.Action(
            android.R.drawable.ic_media_rew,
            "-10s",
            servicePendingIntent(ACTION_REWIND, 2)
        )
        val forwardAction = NotificationCompat.Action(
            android.R.drawable.ic_media_ff,
            "+10s",
            servicePendingIntent(ACTION_FORWARD, 3)
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(video?.title ?: "DevTube Studio")
            .setContentText(video?.channel ?: "Ad-Free Developer Stream")
            .setContentIntent(contentIntent)
            .setOngoing(st.isPlaying)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(rewindAction)
            .addAction(playPauseAction)
            .addAction(forwardAction)
            .setStyle(
                MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()
    }

    private fun servicePendingIntent(action: String, reqCode: Int): PendingIntent {
        val intent = Intent(this, DevTubeMediaService::class.java).apply { this.action = action }
        return PendingIntent.getService(
            this,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            mgr.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "DevTube Background Audio & Player",
                    NotificationManager.IMPORTANCE_LOW
                )
            )
        }
    }

    override fun onDestroy() {
        mediaSession.isActive = false
        mediaSession.release()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "devtube_media_playback"
        private const val NOTIFICATION_ID = 4092

        const val ACTION_TOGGLE_PLAY = "com.devtube.app.ACTION_TOGGLE_PLAY"
        const val ACTION_REWIND = "com.devtube.app.ACTION_REWIND"
        const val ACTION_FORWARD = "com.devtube.app.ACTION_FORWARD"
        const val ACTION_STOP = "com.devtube.app.ACTION_STOP"

        fun ensureStarted(context: Context) {
            val intent = Intent(context, DevTubeMediaService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
