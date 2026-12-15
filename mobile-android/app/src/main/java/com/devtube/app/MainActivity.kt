package com.devtube.app

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var localStore: DevTubeLocalStore
    private lateinit var syncManager: RealtimeSyncManager

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            webViewClient = WebViewClient()
        }
        setContentView(webView)

        val baseUrl = getSharedPreferences("devtube_sync_prefs", MODE_PRIVATE)
            .getString("live_site_url", "https://tubec.netlify.app") ?: "https://tubec.netlify.app"

        localStore = DevTubeLocalStore(this)
        val bridge = WebViewJsBridge { if (::webView.isInitialized) webView else null }
        syncManager = RealtimeSyncManager(baseUrl, localStore, bridge)
        lifecycle.addObserver(syncManager)

        val startUrl = resolveIntentUrl(intent, baseUrl)
        webView.loadUrl(startUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        forwardDeepLinkToWebView(intent)
    }

    private fun resolveIntentUrl(intent: Intent?, baseUrl: String): String {
        val data: Uri = intent?.data ?: return baseUrl
        if (data.scheme == "devtube") {
            val host = data.host ?: ""
            if (host == "room") {
                val roomId = data.pathSegments.firstOrNull().orEmpty()
                return if (roomId.isNotEmpty()) "${baseUrl.trimEnd('/')}/?room=$roomId" else baseUrl
            }
            if (host == "watch") {
                val v = data.getQueryParameter("v").orEmpty()
                val t = data.getQueryParameter("t").orEmpty()
                if (v.isNotEmpty()) {
                    val tSuffix = if (t.isNotEmpty()) "&t=$t" else ""
                    return "${baseUrl.trimEnd('/')}/?v=$v$tSuffix"
                }
            }
        }
        return data.toString()
    }

    private fun forwardDeepLinkToWebView(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        val detail = JSONObject().apply {
            put("url", data.toString())
            if (data.scheme == "devtube" && data.host == "room") {
                put("roomId", data.pathSegments.firstOrNull().orEmpty())
            } else if (data.scheme == "devtube" && data.host == "watch") {
                put("videoId", data.getQueryParameter("v").orEmpty())
                put("t", data.getQueryParameter("t")?.toIntOrNull() ?: 0)
            }
        }
        val script = "window.dispatchEvent(new CustomEvent('devtube-native-deeplink',{detail:$detail}));"
        webView.evaluateJavascript(script, null)
    }
}
