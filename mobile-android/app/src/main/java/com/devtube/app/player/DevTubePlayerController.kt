package com.devtube.app.player

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.devtube.app.data.PlayerEngineMode
import com.devtube.app.data.VideoItemDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class PlayerUiState(
    val activeVideo: VideoItemDto? = null,
    val isPlaying: Boolean = false,
    val currentTimeSec: Double = 0.0,
    val durationSec: Double = 0.0,
    val playbackRate: Double = 1.0,
    val engineMode: PlayerEngineMode = PlayerEngineMode.AD_FREE_NOCOOKIE,
    val isInPipMode: Boolean = false,
    val backgroundAudioEnabled: Boolean = true,
    val isPlayerExpanded: Boolean = false
)

/**
 * Process-wide reactive player controller shared between Compose UI, WebView IFrame bridge,
 * Picture-in-Picture RemoteActions, and DevTubeMediaService lock-screen controls.
 */
object DevTubePlayerController {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val _state = MutableStateFlow(PlayerUiState())
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    @Volatile
    private var attachedWebView: WebView? = null
    private var lastLoadedVideoKey: String = ""

    var onProgressPersist: ((VideoItemDto, Int, Int) -> Unit)? = null
    var onExternalVideoIntercepted: ((String) -> Unit)? = null
    private var lastPersistTimestampMs = 0L

    fun attachWebView(webView: WebView?) {
        attachedWebView = webView
    }

    fun openVideo(video: VideoItemDto, startSec: Int = 0, expand: Boolean = true) {
        _state.update {
            it.copy(
                activeVideo = video,
                isPlaying = true,
                currentTimeSec = startSec.toDouble(),
                durationSec = maxOf(video.duration, 60).toDouble(),
                isPlayerExpanded = expand
            )
        }
    }

    fun minimizePlayer() {
        _state.update { it.copy(isPlayerExpanded = false) }
    }

    fun expandPlayer() {
        _state.update { it.copy(isPlayerExpanded = true) }
    }

    fun closePlayer() {
        pause()
        lastLoadedVideoKey = ""
        _state.update {
            it.copy(
                activeVideo = null,
                isPlaying = false,
                isPlayerExpanded = false,
                currentTimeSec = 0.0
            )
        }
    }

    fun setEngineMode(mode: PlayerEngineMode) {
        lastLoadedVideoKey = ""
        _state.update { it.copy(engineMode = mode) }
    }

    fun setBackgroundAudioEnabled(enabled: Boolean) {
        _state.update { it.copy(backgroundAudioEnabled = enabled) }
    }

    fun setInPipMode(inPip: Boolean) {
        _state.update { it.copy(isInPipMode = inPip) }
    }

    fun shouldLoadNewFrame(videoId: String, mode: PlayerEngineMode): Boolean {
        val key = "$videoId:${mode.name}"
        if (lastLoadedVideoKey == key) return false
        lastLoadedVideoKey = key
        return true
    }

    fun play() {
        evalJs("if(window.__dtPlayer && window.__dtPlayer.playVideo) window.__dtPlayer.playVideo();")
        _state.update { it.copy(isPlaying = true) }
    }

    fun pause() {
        evalJs("if(window.__dtPlayer && window.__dtPlayer.pauseVideo) window.__dtPlayer.pauseVideo();")
        _state.update { it.copy(isPlaying = false) }
    }

    fun togglePlayPause() {
        if (_state.value.isPlaying) pause() else play()
    }

    fun seekTo(seconds: Double) {
        val target = maxOf(0.0, seconds)
        evalJs("if(window.__dtPlayer && window.__dtPlayer.seekTo) window.__dtPlayer.seekTo($target, true);")
        _state.update { it.copy(currentTimeSec = target) }
    }

    fun seekRelative(deltaSec: Double) {
        seekTo(_state.value.currentTimeSec + deltaSec)
    }

    fun setPlaybackRate(rate: Double) {
        val clamped = rate.coerceIn(0.5, 2.0)
        evalJs("if(window.__dtPlayer && window.__dtPlayer.setPlaybackRate) window.__dtPlayer.setPlaybackRate($clamped);")
        _state.update { it.copy(playbackRate = clamped) }
    }

    private fun evalJs(script: String) {
        val wv = attachedWebView ?: return
        mainHandler.post {
            wv.evaluateJavascript(script, null)
        }
    }

    class PlayerJsBridge {
        @JavascriptInterface
        fun onPlayerState(stateCode: Int, currentTime: Double, duration: Double) {
            // YouTube IFrame API: 1 = PLAYING, 2 = PAUSED, 0 = ENDED
            val playing = stateCode == 1
            val safeDuration = if (duration > 1.0) duration else _state.value.durationSec
            val effectiveTime = if (stateCode == 0 && safeDuration > 1.0) safeDuration else currentTime
            _state.update { cur ->
                cur.copy(
                    isPlaying = playing,
                    currentTimeSec = if (effectiveTime >= 0.0) effectiveTime else cur.currentTimeSec,
                    durationSec = if (duration > 1.0) duration else cur.durationSec
                )
            }
            val now = System.currentTimeMillis()
            val vid = _state.value.activeVideo
            if (vid != null && (now - lastPersistTimestampMs > 4000L || stateCode == 2 || stateCode == 0)) {
                lastPersistTimestampMs = now
                val d = if (duration > 1.0) duration.toInt() else maxOf(vid.duration, 60)
                val persistedSec = if (stateCode == 0) d else effectiveTime.toInt().coerceAtLeast(0)
                onProgressPersist?.invoke(vid, persistedSec, d)
            }
        }

        @JavascriptInterface
        fun onTimeTick(currentTime: Double, duration: Double) {
            _state.update { cur ->
                cur.copy(
                    currentTimeSec = if (currentTime >= 0.0) currentTime else cur.currentTimeSec,
                    durationSec = if (duration > 1.0) duration else cur.durationSec
                )
            }
            val now = System.currentTimeMillis()
            val vid = _state.value.activeVideo
            if (vid != null && now - lastPersistTimestampMs > 6000L) {
                lastPersistTimestampMs = now
                val d = if (duration > 1.0) duration.toInt() else maxOf(vid.duration, 60)
                onProgressPersist?.invoke(vid, currentTime.toInt().coerceAtLeast(0), d)
            }
        }
    }
}
