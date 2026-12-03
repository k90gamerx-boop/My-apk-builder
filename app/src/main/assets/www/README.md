# Web2APK Studio

Web-based project preview studio & Android APK packager supporting **ZIP archives**, **folders**, and **individual files** across **HTML5, CSS3, JavaScript, TypeScript, React (TSX/JSX), PHP, and native Android (Java/Kotlin)**.

## Features

- **Drag & Drop Upload**: Drop a `.zip`, full folder, or multiple source/asset files.
- **Automatic Stack Detection**: Automatically detects HTML5, React/TSX, PHP, PHP+HTML hybrid, or native Java/Kotlin projects and chooses the optimal preview & offline/online runtime mode.
- **Live Preview Server**: Serves every uploaded project on its own HTTP preview path (`/preview/<id>/`) with working relative assets, live TSX/JSX transpilation, and PHP preview (native `php -S` when installed, or built-in basic evaluator fallback).
- **Interactive App Simulator**: Test Phone/Tablet/Desktop viewports, Splash Screen launch animation, Loading Bar/Overlay, and Title Bar colors in real time.
- **APK Customization & Export**:
  - App Name, Package Name, Version Name, Version Code
  - App Icon uploader (auto-resized to `mdpi` through `xxxhdpi`)
  - Title Bar, Loading Interface, Splash Screen toggles & colors
  - **Offline Bundled** (using `WebViewAssetLoader` + compiled TSX/JS assets) vs **Online Server Mode**
  - **1-Click Cloud Build Signed `.APK`** via GitHub Actions (`owner/repo` + token)
  - **Complete Android Gradle + Workflow `.zip`** & **Deployable PHP Server Bundle `.zip`** exports

## Running

```bash
pnpm start
```

Open `http://127.0.0.1:4173` in your browser.

## Running Tests

```bash
pnpm test
```

## Optional Enhancements (with your approval)

- **Full PHP 8 Live Preview**: Install PHP (`pkg install php` on Termux) — Web2APK Studio automatically detects it and uses `php -S` instead of the basic evaluator fallback.
- **Faster TSX/NPM Bundling**: Install `esbuild` (`pnpm add esbuild`) — automatically detected when present.
- **Real Signed `.APK` Builds**: Connect any GitHub repository in the **Cloud Build Signed .APK** panel to compile and download real signed `.apk` builds via `.github/workflows/build-apk.yml`.
