import { promises as fs } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { REACT_SHIM_SOURCE } from './reactShim.mjs';
import { transpileModuleSource } from './tsxTranspiler.mjs';
import { createZipFromDir, listFilesRecursive } from './zipUtils.mjs';

function sanitizePackageName(raw) {
  const cleaned = String(raw || 'com.appforge.webapp')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .split('.')
    .filter(Boolean)
    .map((seg) => (/^[a-z]/.test(seg) ? seg : `app${seg}`));
  while (cleaned.length < 2) cleaned.push('app');
  if (cleaned.length === 2) cleaned.unshift('com');
  return cleaned.join('.');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHexColor(raw, fallback = '#0F172A') {
  const s = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return (
      '#' +
      s[1] +
      s[1] +
      s[2] +
      s[2] +
      s[3] +
      s[3]
    ).toUpperCase();
  }
  return fallback;
}

// Pure-Node minimal PNG encoder for default generated launcher icons
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function generateSolidIconPng(size, hexColor = '#2563EB') {
  const hex = normalizeHexColor(hexColor, '#2563EB').slice(1);
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);

  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);
  const center = (size - 1) / 2;
  const radius = size * 0.42;

  for (let y = 0; y < size; y++) {
    const rowOff = y * rowStride;
    raw[rowOff] = 0;
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - center);
      const dy = Math.abs(y - center);
      const dist = Math.hypot(dx, dy);
      const px = rowOff + 1 + x * 4;
      if (dist <= radius * 0.55) {
        // White inner glyph square/diamond accent
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        raw[px] = r;
        raw[px + 1] = g;
        raw[px + 2] = b;
        raw[px + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function injectOfflineImportMap(html, depthPrefix) {
  if (/<script[^>]+type=["']importmap["']/i.test(html)) {
    return html;
  }
  const shimPath = `${depthPrefix}__studio/react-shim.js`;
  const tag = `<script type="importmap">${JSON.stringify({
    imports: {
      react: shimPath,
      'react-dom': shimPath,
      'react-dom/client': shimPath,
    },
  })}</script>`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n  ${tag}`);
  }
  return `${tag}\n${html}`;
}

/**
 * Prepare project web files for offline Android assets/www/ bundling,
 * transpiling .tsx/.ts/.jsx files to .js and generating index.html if needed.
 */
async function stageOfflineWebAssets(sourceDir, targetWwwDir, analysis, config) {
  await fs.mkdir(targetWwwDir, { recursive: true });
  const files = await listFilesRecursive(sourceDir);
  const fileSet = new Set(files.map((f) => f.path));
  let hasReactModules = false;

  for (const file of files) {
    const srcPath = path.join(sourceDir, file.path);
    const ext = path.extname(file.path).toLowerCase();

    if (ext === '.tsx' || ext === '.jsx' || ext === '.ts') {
      hasReactModules = hasReactModules || ext === '.tsx' || ext === '.jsx';
      const raw = await fs.readFile(srcPath, 'utf8');
      const compiled = await transpileModuleSource(raw, file.path, {
        availableFilesSet: fileSet,
        rewriteExtToJs: true,
      });
      const outRel = file.path.replace(/\.(tsx|jsx|ts)$/i, '.js');
      const outPath = path.join(targetWwwDir, outRel);
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.writeFile(outPath, compiled, 'utf8');
      continue;
    }

    if (ext === '.html' || ext === '.htm') {
      let html = await fs.readFile(srcPath, 'utf8');
      html = html.replace(/(src=["'][^"']+)\.(tsx|jsx|ts)(["'])/gi, '$1.js$3');
      if (analysis.stack === 'react-tsx' || analysis.stack === 'js-module') {
        const depth = file.path.split('/').length - 1;
        const prefix = depth > 0 ? '../'.repeat(depth) : './';
        html = injectOfflineImportMap(html, prefix);
      }
      const outPath = path.join(targetWwwDir, file.path);
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.writeFile(outPath, html, 'utf8');
      continue;
    }

    const outPath = path.join(targetWwwDir, file.path);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.copyFile(srcPath, outPath);
  }

  // Always bundle local offline React shim if React/TSX is used
  if (hasReactModules || analysis.stack === 'react-tsx') {
    const shimDir = path.join(targetWwwDir, '__studio');
    await fs.mkdir(shimDir, { recursive: true });
    await fs.writeFile(path.join(shimDir, 'react-shim.js'), REACT_SHIM_SOURCE, 'utf8');
  }

  // Ensure index.html exists if project only uploaded App.tsx / index.js / etc.
  const indexTarget = path.join(targetWwwDir, 'index.html');
  let hasIndexHtml = true;
  try {
    await fs.access(indexTarget);
  } catch {
    hasIndexHtml = false;
  }

  if (!hasIndexHtml) {
    const entry = analysis.entryFile || 'index.html';
    if (/\.(tsx|jsx|ts|js|mjs)$/i.test(entry)) {
      const compiledEntry = './' + entry.replace(/\.(tsx|jsx|ts)$/i, '.js');
      const wrapper = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXml(config.appName)}</title>
  <script type="importmap">${JSON.stringify({
    imports: {
      react: './__studio/react-shim.js',
      'react-dom': './__studio/react-shim.js',
      'react-dom/client': './__studio/react-shim.js',
    },
  })}</script>
  <style>body { margin: 0; font-family: system-ui, -apple-system, sans-serif; }</style>
</head>
<body>
  <div id="root"></div>
  <div id="app"></div>
  <script type="module">
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import * as mod from ${JSON.stringify(compiledEntry)};
    const rootEl = document.getElementById('root');
    const Comp = mod.default || mod.App || Object.values(mod).find((v) => typeof v === 'function');
    if (rootEl && Comp) createRoot(rootEl).render(React.createElement(Comp, null));
  </script>
</body>
</html>`;
      await fs.writeFile(indexTarget, wrapper, 'utf8');
    } else if (/\.html?$/i.test(entry)) {
      await fs.copyFile(path.join(targetWwwDir, entry), indexTarget);
    } else {
      await fs.writeFile(
        indexTarget,
        `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;"><h2>${escapeXml(config.appName)}</h2><p>Entry file: ${escapeXml(entry)}</p></body></html>`,
        'utf8'
      );
    }
  }
}

function buildWorkflowYaml(appName) {
  return `name: Build Android APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Project
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v5
        with:
          distribution: 'temurin'
          java-version: '17'

      - name: Prepare Android SDK & Licenses
        run: |
          mkdir -p "$HOME/.android" "$HOME/.config/.android"
          chmod -R 755 "$HOME/.android" "$HOME/.config/.android"
          SDK_DIR="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          echo "ANDROID_HOME=$SDK_DIR" >> "$GITHUB_ENV"
          echo "ANDROID_SDK_ROOT=$SDK_DIR" >> "$GITHUB_ENV"
          echo "sdk.dir=$SDK_DIR" > local.properties
          SDKMGR="$(command -v sdkmanager || ls "$SDK_DIR"/cmdline-tools/*/bin/sdkmanager 2>/dev/null | head -n 1 || true)"
          if [ -n "$SDKMGR" ]; then
            { yes || true; } | "$SDKMGR" --licenses > /dev/null 2>&1 || true
          fi

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.10.2'

      - name: Build Debug Signed APK
        run: gradle assembleDebug --no-daemon

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app'}-apk
          path: app/build/outputs/apk/debug/*.apk
          if-no-files-found: error
`;
}

function buildMainActivityKt(pkgName) {
  return `package ${pkgName}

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
`;
}

/**
 * Build a complete Gradle Android project + GitHub Actions APK workflow inside outDir
 * and return its packaged .zip Buffer.
 */
export async function generateAndroidProjectBundle({
  projectDir,
  analysis,
  config,
  iconBuffers = null,
  outDir,
  zipOutPath,
}) {
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  const normalizedConfig = {
    appName: String(config.appName || 'Web2APK App').trim() || 'Web2APK App',
    packageName: sanitizePackageName(config.packageName),
    versionName: String(config.versionName || '1.0.0').trim() || '1.0.0',
    versionCode: Math.max(1, parseInt(config.versionCode ?? 1, 10) || 1),
    showTitleBar: config.showTitleBar !== false,
    titleBarColor: normalizeHexColor(config.titleBarColor, '#0F172A'),
    showLoadingBar: config.showLoadingBar !== false,
    showSplashScreen: config.showSplashScreen !== false,
    splashDurationMs: Math.max(300, parseInt(config.splashDurationMs ?? 1600, 10) || 1600),
    splashColor: normalizeHexColor(config.splashColor, '#0B1120'),
    appMode: config.appMode === 'online' ? 'online' : 'offline',
    onlineUrl: String(config.onlineUrl || '').trim(),
  };

  // If the uploaded project is already a native Java/Kotlin Android repo, preserve it + add workflow
  if (analysis.stack === 'android-native') {
    const files = await listFilesRecursive(projectDir);
    for (const file of files) {
      const src = path.join(projectDir, file.path);
      const dst = path.join(outDir, file.path);
      await fs.mkdir(path.dirname(dst), { recursive: true });
      await fs.copyFile(src, dst);
    }
    const wfDir = path.join(outDir, '.github', 'workflows');
    await fs.mkdir(wfDir, { recursive: true });
    await fs.writeFile(path.join(wfDir, 'build-apk.yml'), buildWorkflowYaml(normalizedConfig.appName), 'utf8');
    const zipBuffer = await createZipFromDir(outDir, zipOutPath);
    return { config: normalizedConfig, outDir, zipBuffer };
  }

  const pkgPath = normalizedConfig.packageName.replace(/\./g, '/');
  const appDir = path.join(outDir, 'app');
  const mainDir = path.join(appDir, 'src', 'main');
  const javaDir = path.join(mainDir, 'java', pkgPath);
  const resDir = path.join(mainDir, 'res');
  const assetsDir = path.join(mainDir, 'assets');
  const wwwDir = path.join(assetsDir, 'www');
  const wfDir = path.join(outDir, '.github', 'workflows');

  await Promise.all([
    fs.mkdir(javaDir, { recursive: true }),
    fs.mkdir(path.join(resDir, 'layout'), { recursive: true }),
    fs.mkdir(path.join(resDir, 'values'), { recursive: true }),
    fs.mkdir(wwwDir, { recursive: true }),
    fs.mkdir(wfDir, { recursive: true }),
  ]);

  // Root Gradle files
  await fs.writeFile(
    path.join(outDir, 'settings.gradle.kts'),
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "Web2ApkApp"
include(":app")
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(outDir, 'build.gradle.kts'),
    `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(outDir, 'gradle.properties'),
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(appDir, 'build.gradle.kts'),
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${normalizedConfig.packageName}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${normalizedConfig.packageName}"
        minSdk = 24
        targetSdk = 35
        versionCode = ${normalizedConfig.versionCode}
        versionName = "${escapeXml(normalizedConfig.versionName)}"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
`,
    'utf8'
  );

  // AndroidManifest.xml
  await fs.writeFile(
    path.join(mainDir, 'AndroidManifest.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:usesCleartextTraffic="true"
        android:theme="@style/Theme.Web2Apk">
        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    'utf8'
  );

  // Resources
  await fs.writeFile(
    path.join(resDir, 'values', 'strings.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(normalizedConfig.appName)}</string>
</resources>
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(resDir, 'values', 'themes.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Web2Apk" parent="Theme.Material3.DayNight.NoActionBar">
        <item name="colorPrimary">${normalizedConfig.titleBarColor}</item>
        <item name="android:statusBarColor">${normalizedConfig.titleBarColor}</item>
    </style>
</resources>
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(resDir, 'layout', 'activity_main.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical">

        <androidx.appcompat.widget.Toolbar
            android:id="@+id/toolbar"
            android:layout_width="match_parent"
            android:layout_height="?attr/actionBarSize"
            android:background="${normalizedConfig.titleBarColor}"
            app:titleTextColor="#FFFFFF" />

        <ProgressBar
            android:id="@+id/progressBar"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="4dp"
            android:max="100"
            android:visibility="gone" />

        <WebView
            android:id="@+id/webView"
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/loadingOverlay"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="#800F172A"
        android:gravity="center"
        android:orientation="vertical"
        android:visibility="gone">

        <ProgressBar
            android:layout_width="48dp"
            android:layout_height="48dp" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/splashOverlay"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="${normalizedConfig.splashColor}"
        android:gravity="center"
        android:orientation="vertical"
        android:padding="24dp"
        android:visibility="gone">

        <ImageView
            android:layout_width="96dp"
            android:layout_height="96dp"
            android:src="@mipmap/ic_launcher" />

        <TextView
            android:id="@+id/splashTitle"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginTop="16dp"
            android:textColor="#FFFFFF"
            android:textSize="22sp"
            android:textStyle="bold" />
    </LinearLayout>
</FrameLayout>
`,
    'utf8'
  );

  // Icons across mipmap densities
  const densities = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
  ];

  for (const [folder, size] of densities) {
    const dir = path.join(resDir, folder);
    await fs.mkdir(dir, { recursive: true });
    const pngBuf =
      iconBuffers?.[size] ||
      iconBuffers?.default ||
      generateSolidIconPng(size, normalizedConfig.titleBarColor);
    await fs.writeFile(path.join(dir, 'ic_launcher.png'), pngBuf);
    await fs.writeFile(path.join(dir, 'ic_launcher_round.png'), pngBuf);
  }

  // MainActivity.kt
  await fs.writeFile(path.join(javaDir, 'MainActivity.kt'), buildMainActivityKt(normalizedConfig.packageName), 'utf8');

  // Assets: config JSON + offline fallback + staged project files
  await fs.writeFile(path.join(assetsDir, 'app_config.json'), JSON.stringify(normalizedConfig, null, 2), 'utf8');
  await fs.writeFile(
    path.join(assetsDir, 'offline_fallback.html'),
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offline</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; text-align: center; padding: 24px; }
    .card { max-width: 360px; background: #1e293b; border-radius: 16px; padding: 24px; border: 1px solid #334155; }
    button { margin-top: 16px; background: #3b82f6; color: white; border: 0; padding: 10px 18px; border-radius: 8px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h2>Server Unreachable</h2>
    <p>Could not reach ${escapeXml(normalizedConfig.onlineUrl || 'configured server URL')}. Check your internet connection.</p>
    <button onclick="location.href=${JSON.stringify(normalizedConfig.onlineUrl || 'https://appassets.androidplatform.net/assets/www/index.html')}">Retry</button>
  </div>
</body>
</html>`,
    'utf8'
  );

  await stageOfflineWebAssets(projectDir, wwwDir, analysis, normalizedConfig);

  // GitHub Actions APK Workflow
  await fs.writeFile(path.join(wfDir, 'build-apk.yml'), buildWorkflowYaml(normalizedConfig.appName), 'utf8');

  const zipBuffer = await createZipFromDir(outDir, zipOutPath);
  return { config: normalizedConfig, outDir, zipBuffer };
}

/**
 * Package a deployable PHP server bundle (project files + Dockerfile + router.php)
 * so PHP/Hybrid apps can be deployed cleanly for Online Mode.
 */
export async function generatePhpServerBundle({ projectDir, outDir, zipOutPath, appName }) {
  await fs.rm(outDir, { recursive: true, force: true });
  const appRoot = path.join(outDir, 'public');
  await fs.mkdir(appRoot, { recursive: true });

  const files = await listFilesRecursive(projectDir);
  for (const file of files) {
    const src = path.join(projectDir, file.path);
    const dst = path.join(appRoot, file.path);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
  }

  await fs.writeFile(
    path.join(outDir, 'router.php'),
    `<?php
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
$full = __DIR__ . '/public' . $uri;
if ($uri !== '/' && file_exists($full) && !is_dir($full)) {
    return false;
}
if (file_exists(__DIR__ . '/public/index.php')) {
    require __DIR__ . '/public/index.php';
} elseif (file_exists(__DIR__ . '/public/index.html')) {
    readfile(__DIR__ . '/public/index.html');
} else {
    http_response_code(404);
    echo 'No index.php or index.html found.';
}
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(outDir, 'Dockerfile'),
    `FROM php:8.3-cli
WORKDIR /srv
COPY . /srv
EXPOSE 8080
CMD ["sh", "-c", "php -S 0.0.0.0:\${PORT:-8080} -t /srv/public /srv/router.php"]
`,
    'utf8'
  );

  await fs.writeFile(
    path.join(outDir, 'README_SERVER.txt'),
    `${appName || 'PHP Web App'} - Auto-generated Deployable PHP Server Bundle

Local Test:
  php -S 0.0.0.0:8080 -t public router.php

Docker / Cloud Deploy (Render, Railway, Fly.io):
  docker build -t php-app .
  docker run -p 8080:8080 php-app
`,
    'utf8'
  );

  const zipBuffer = await createZipFromDir(outDir, zipOutPath);
  return { outDir, zipBuffer };
}
