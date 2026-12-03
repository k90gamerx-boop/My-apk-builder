package com.appforge.audioforgenetlifyf

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.Toolbar
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var loadingOverlay: LinearLayout
    private lateinit var splashOverlay: LinearLayout
    private lateinit var toolbar: Toolbar

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        toolbar = findViewById(R.id.toolbar)
        progressBar = findViewById(R.id.progressBar)
        loadingOverlay = findViewById(R.id.loadingOverlay)
        splashOverlay = findViewById(R.id.splashOverlay)
        webView = findViewById(R.id.webView)

        val config = loadConfig()
        val appName = config.optString("appName", getString(R.string.app_name))
        val showTitleBar = config.optBoolean("showTitleBar", true)
        val titleBarColor = parseColorSafe(config.optString("titleBarColor", "#0F172A"), Color.parseColor("#0F172A"))
        val showLoadingBar = config.optBoolean("showLoadingBar", true)
        val showSplashScreen = config.optBoolean("showSplashScreen", true)
        val splashDurationMs = config.optLong("splashDurationMs", 1600L).coerceIn(300L, 6000L)
        val splashColor = parseColorSafe(config.optString("splashColor", "#0B1120"), Color.parseColor("#0B1120"))
        val appMode = config.optString("appMode", "offline")
        val onlineUrl = config.optString("onlineUrl", "").trim()

        if (showTitleBar) {
            toolbar.visibility = View.VISIBLE
            toolbar.title = appName
            toolbar.setBackgroundColor(titleBarColor)
            setSupportActionBar(toolbar)
        } else {
            toolbar.visibility = View.GONE
        }

        if (showSplashScreen) {
            splashOverlay.visibility = View.VISIBLE
            splashOverlay.setBackgroundColor(splashColor)
            findViewById<TextView>(R.id.splashTitle).text = appName
            Handler(Looper.getMainLooper()).postDelayed({
                splashOverlay.visibility = View.GONE
            }, splashDurationMs)
        } else {
            splashOverlay.visibility = View.GONE
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (showLoadingBar) {
                    progressBar.progress = newProgress
                    if (newProgress >= 100) {
                        progressBar.visibility = View.GONE
                        loadingOverlay.visibility = View.GONE
                    } else {
                        progressBar.visibility = View.VISIBLE
                    }
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                progressBar.visibility = View.GONE
                loadingOverlay.visibility = View.GONE
                super.onPageFinished(view, url)
            }

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (request.isForMainFrame && appMode == "online") {
                    view.loadUrl("https://appassets.androidplatform.net/assets/offline_fallback.html")
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        if (showLoadingBar) {
            loadingOverlay.visibility = View.VISIBLE
            progressBar.visibility = View.VISIBLE
        } else {
            loadingOverlay.visibility = View.GONE
            progressBar.visibility = View.GONE
        }

        val targetUrl = if (appMode == "online" && onlineUrl.isNotEmpty()) {
            onlineUrl
        } else {
            "https://appassets.androidplatform.net/assets/www/index.html"
        }
        webView.loadUrl(targetUrl)
    }

    private fun loadConfig(): JSONObject {
        return try {
            val text = assets.open("app_config.json").bufferedReader().use { it.readText() }
            JSONObject(text)
        } catch (_: Exception) {
            JSONObject()
        }
    }

    private fun parseColorSafe(hex: String, fallback: Int): Int {
        return try {
            Color.parseColor(hex)
        } catch (_: Exception) {
            fallback
        }
    }
}
