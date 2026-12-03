import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { listFilesRecursive } from './zipUtils.mjs';

const execFileAsync = promisify(execFile);

async function hasBinary(name) {
  try {
    const { stdout } = await execFileAsync('which', [name]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function hasLocalEsbuild(projectRoot) {
  try {
    await import('esbuild');
    return true;
  } catch {
    try {
      const candidate = path.join(projectRoot, 'node_modules', 'esbuild');
      await fs.access(candidate);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Inspect host environment tools for preview & APK compilation.
 */
export async function detectEnvironmentCapabilities(studioRoot) {
  const [phpPath, javaPath, gradlePath, aapt2Path, apksignerPath, zipPath, unzipPath, esbuildAvailable] =
    await Promise.all([
      hasBinary('php'),
      hasBinary('java'),
      hasBinary('gradle'),
      hasBinary('aapt2'),
      hasBinary('apksigner'),
      hasBinary('zip'),
      hasBinary('unzip'),
      hasLocalEsbuild(studioRoot),
    ]);

  return {
    node: process.version,
    php: { available: Boolean(phpPath), path: phpPath },
    esbuild: { available: esbuildAvailable },
    androidLocalTools: {
      java: Boolean(javaPath),
      gradle: Boolean(gradlePath),
      aapt2: Boolean(aapt2Path),
      apksigner: Boolean(apksignerPath),
      ready: Boolean(javaPath && (gradlePath || (aapt2Path && apksignerPath))),
    },
    archiveTools: {
      zip: Boolean(zipPath),
      unzip: Boolean(unzipPath),
    },
  };
}

function findBestEntry(paths, candidates) {
  const lowerMap = new Map(paths.map((p) => [p.toLowerCase(), p]));
  for (const candidate of candidates) {
    if (lowerMap.has(candidate.toLowerCase())) {
      return lowerMap.get(candidate.toLowerCase());
    }
  }
  return null;
}

/**
 * Automatically inspect an uploaded project directory and return detected
 * stack, entry file, technologies, recommended offline/online mode, and build notes.
 */
export async function analyzeProject(projectDir, capabilities = null) {
  const files = await listFilesRecursive(projectDir);
  const paths = files.map((f) => f.path);
  const extCounts = new Map();

  for (const rel of paths) {
    const ext = path.extname(rel).toLowerCase() || '(none)';
    extCounts.set(ext, (extCounts.get(ext) || 0) + 1);
  }

  const hasExt = (...exts) => exts.some((e) => extCounts.has(e));
  const hasFile = (name) => paths.some((p) => path.basename(p).toLowerCase() === name.toLowerCase());

  const technologies = [];
  if (hasExt('.html', '.htm')) technologies.push('HTML5');
  if (hasExt('.css', '.scss')) technologies.push('CSS3');
  if (hasExt('.js', '.mjs')) technologies.push('JavaScript');
  if (hasExt('.ts')) technologies.push('TypeScript');
  if (hasExt('.tsx', '.jsx')) technologies.push('React TSX/JSX');
  if (hasExt('.php')) technologies.push('PHP');
  if (hasExt('.java')) technologies.push('Java');
  if (hasExt('.kt', '.kts')) technologies.push('Kotlin');
  if (hasExt('.py')) technologies.push('Python');
  if (hasFile('package.json')) technologies.push('Node/NPM');
  if (hasFile('androidmanifest.xml') || hasFile('build.gradle') || hasFile('build.gradle.kts')) {
    technologies.push('Android Gradle');
  }

  let stack = 'static-web';
  let label = 'HTML5 / Web Project';
  let entryFile = null;
  let recommendedAppMode = 'offline';
  let buildStrategy = 'webview-offline-bundle';
  let previewSupport = 'live-full';
  const notes = [];

  const isNativeAndroid =
    (hasFile('androidmanifest.xml') || hasFile('build.gradle') || hasFile('build.gradle.kts')) &&
    hasExt('.java', '.kt');

  if (isNativeAndroid) {
    stack = 'android-native';
    label = 'Native Android (Java / Kotlin)';
    entryFile = findBestEntry(paths, [
      'app/src/main/java/MainActivity.kt',
      'app/src/main/AndroidManifest.xml',
      'AndroidManifest.xml',
    ]) || paths.find((p) => p.endsWith('.kt') || p.endsWith('.java')) || paths[0] || null;
    recommendedAppMode = 'offline';
    buildStrategy = 'native-gradle-cloud';
    previewSupport = 'source-only';
    notes.push('Native Java/Kotlin Android project detected: compiled directly via Gradle Cloud Build (no browser iframe preview).');
  } else if (hasExt('.php')) {
    const hasHtml = hasExt('.html', '.htm');
    stack = hasHtml ? 'php-hybrid' : 'php-web';
    label = hasHtml ? 'PHP + HTML Hybrid Web App' : 'PHP Dynamic Web App';
    entryFile =
      findBestEntry(paths, ['index.php', 'public/index.php', 'index.html', 'index.htm']) ||
      paths.find((p) => p.toLowerCase().endsWith('.php')) ||
      null;
    recommendedAppMode = 'online';
    buildStrategy = 'webview-hybrid-server';
    previewSupport = capabilities?.php?.available ? 'live-php-native' : 'live-php-basic';
    if (capabilities?.php?.available) {
      notes.push('System PHP binary detected: automatic local PHP preview server will execute your PHP files.');
    } else {
      notes.push('PHP detected: using built-in basic PHP preview evaluator (install Termux "php" package for full PHP 8 runtime).');
    }
    notes.push('Online Server Mode is recommended for PHP apps; download the auto-generated PHP Server Bundle or link your live server URL.');
  } else if (hasExt('.tsx', '.jsx')) {
    stack = 'react-tsx';
    label = 'React / TSX TypeScript App';
    entryFile =
      findBestEntry(paths, [
        'index.html',
        'src/App.tsx',
        'App.tsx',
        'src/main.tsx',
        'src/index.tsx',
        'index.tsx',
        'src/App.jsx',
        'App.jsx',
      ]) ||
      paths.find((p) => /\.(tsx|jsx)$/i.test(p)) ||
      null;
    recommendedAppMode = 'offline';
    buildStrategy = 'webview-offline-bundle';
    previewSupport = capabilities?.esbuild?.available ? 'live-esbuild' : 'live-transpiled';
    notes.push('TSX/JSX project detected: studio auto-transpiles TypeScript & JSX and compiles an offline-ready WebView bundle for APK.');
  } else if (hasExt('.html', '.htm')) {
    stack = 'static-web';
    label = 'HTML5 / CSS / JS Project';
    entryFile =
      findBestEntry(paths, ['index.html', 'index.htm', 'public/index.html', 'src/index.html']) ||
      paths.find((p) => /\.html?$/i.test(p)) ||
      null;
    recommendedAppMode = 'offline';
    buildStrategy = 'webview-offline-bundle';
    previewSupport = 'live-full';
    notes.push('Static HTML5 web project detected: 100% live preview with relative assets and offline-bundled APK export.');
  } else if (hasExt('.ts', '.js', '.mjs')) {
    stack = 'js-module';
    label = 'JavaScript / TypeScript Module';
    entryFile = findBestEntry(paths, ['index.ts', 'index.js', 'main.ts', 'main.js', 'app.js']) || paths[0] || null;
    recommendedAppMode = 'offline';
    buildStrategy = 'webview-offline-bundle';
    previewSupport = 'live-transpiled';
    notes.push('Script entry detected without index.html: preview harness auto-wraps it inside a runnable HTML5 shell.');
  } else if (hasExt('.py')) {
    stack = 'python-web';
    label = 'Python Web Project';
    entryFile = findBestEntry(paths, ['app.py', 'main.py', 'server.py']) || paths[0] || null;
    recommendedAppMode = 'online';
    buildStrategy = 'webview-hybrid-server';
    previewSupport = 'source-only';
    notes.push('Python project detected: deploy backend server and connect via Online Server Mode inside the APK.');
  } else {
    stack = 'unknown';
    label = 'Generic Project Files';
    entryFile = paths[0] || null;
    notes.push('No standard web entry file found. Add an index.html, index.php, or App.tsx file.');
  }

  return {
    stack,
    label,
    entryFile,
    technologies,
    recommendedAppMode,
    buildStrategy,
    previewSupport,
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.size, 0),
    files,
    notes,
  };
}
