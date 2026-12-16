package com.devtube.app.player

import android.annotation.SuppressLint
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.devtube.app.data.PlayerEngineMode

/**
 * Hardened in-app YouTube player surface:
 * - Zero external YouTube redirections (blocks outbound youtube.com links & routes video IDs in-app).
 * - Supports Ad-Free NoCookie HD, Standard Embed, and Piped Proxy modes.
 * - Exposes bidirectional JS bridge for timestamps, speed, PiP, MediaSession, and Co-Watch sync.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun DevTubeVideoSurface(
    videoId: String,
    startSeconds: Int,
    engineMode: PlayerEngineMode,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val webView = remember {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(android.graphics.Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            webChromeClient = WebChromeClient()
            addJavascriptInterface(DevTubePlayerController.PlayerJsBridge(), "DevTubeBridge")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val urlStr = request?.url?.toString().orEmpty()
                    if (urlStr.startsWith("https://www.youtube.com/embed/") ||
                        urlStr.startsWith("https://www.youtube-nocookie.com/embed/") ||
                        urlStr.startsWith("https://piped.video/embed/")
                    ) {
                        return false
                    }
                    val match = Regex("""(?:v=|youtu\.be/|shorts/)([a-zA-Z0-9_-]{11})""").find(urlStr)
                    if (match != null) {
                        DevTubePlayerController.onExternalVideoIntercepted?.invoke(match.groupValues[1])
                    }
                    // Strictly block leaving DevTube to external YouTube app/browser
                    return true
                }
            }
        }
    }

    DisposableEffect(webView) {
        DevTubePlayerController.attachWebView(webView)
        onDispose {
            DevTubePlayerController.attachWebView(null)
            webView.destroy()
        }
    }

    LaunchedEffect(videoId, engineMode) {
        if (DevTubePlayerController.shouldLoadNewFrame(videoId, engineMode)) {
            when (engineMode) {
                PlayerEngineMode.PIPED_PROXY -> {
                    webView.loadUrl("https://piped.video/embed/$videoId?autoplay=1&t=$startSeconds")
                }
                PlayerEngineMode.AD_FREE_NOCOOKIE, PlayerEngineMode.STANDARD_EMBED -> {
                    val host = if (engineMode == PlayerEngineMode.AD_FREE_NOCOOKIE) {
                        "https://www.youtube-nocookie.com"
                    } else {
                        "https://www.youtube.com"
                    }
                    val html = buildIFrameHtml(videoId, startSeconds, host)
                    webView.loadDataWithBaseURL(
                        host,
                        html,
                        "text/html",
                        "UTF-8",
                        null
                    )
                }
            }
        }
    }

    Box(modifier = modifier.background(Color.Black)) {
        AndroidView(
            factory = { webView },
            modifier = Modifier.fillMaxSize()
        )
    }
}

private fun buildIFrameHtml(videoId: String, startSeconds: Int, host: String): String {
    return """
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            html, body, #player { width: 100%; height: 100%; background: #000; overflow: hidden; }
          </style>
        </head>
        <body>
          <div id="player"></div>
          <script src="https://www.youtube.com/iframe_api"></script>
          <script>
            var __dtPlayer = null;
            var __dtTick = null;
            function onYouTubeIframeAPIReady() {
              __dtPlayer = new YT.Player('player', {
                videoId: '$videoId',
                host: '$host',
                playerVars: {
                  autoplay: 1,
                  playsinline: 1,
                  rel: 0,
                  modestbranding: 1,
                  enablejsapi: 1,
                  start: $startSeconds,
                  origin: '$host'
                },
                events: {
                  onReady: function(e) {
                    try { e.target.playVideo(); } catch(_) {}
                    window.__dtPlayer = __dtPlayer;
                    if (__dtTick) clearInterval(__dtTick);
                    __dtTick = setInterval(function() {
                      try {
                        if (__dtPlayer && __dtPlayer.getCurrentTime) {
                          window.DevTubeBridge.onTimeTick(__dtPlayer.getCurrentTime() || 0, __dtPlayer.getDuration() || 0);
                        }
                      } catch(_) {}
                    }, 1000);
                  },
                  onStateChange: function(e) {
                    try {
                      window.DevTubeBridge.onPlayerState(e.data, __dtPlayer.getCurrentTime() || 0, __dtPlayer.getDuration() || 0);
                    } catch(_) {}
                  }
                }
              });
              window.__dtPlayer = __dtPlayer;
            }
          </script>
        </body>
        </html>
    """.trimIndent()
}
