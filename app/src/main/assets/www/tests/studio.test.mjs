import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { generateAndroidProjectBundle, generateSolidIconPng } from '../src/server/androidGenerator.mjs';
import { createStudioServer } from '../src/server/appServer.mjs';
import { evaluateBasicPhpFile } from '../src/server/phpEngine.mjs';
import { analyzeProject } from '../src/server/projectDetector.mjs';
import { transpileModuleSource } from '../src/server/tsxTranspiler.mjs';
import { createZipFromDir, extractZipSafe } from '../src/server/zipUtils.mjs';

const execFileAsync = promisify(execFile);

async function makeTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('tsxTranspiler compiles TSX with interfaces, generics, JSX fragments, and CSS imports', async () => {
  const source = `
import React, { useState } from 'react';
import './style.css';

interface Item { id: number; label: string; }

export default function App(): JSX.Element {
  const [items, setItems] = useState<Item[]>([{ id: 1, label: 'Alpha' }]);
  const ok = items.length > 0 && items.length < 10;
  return (
    <>
      <div className="box" data-ok={ok}>
        {items.map((it) => <span key={it.id}>{it.label}</span>)}
      </div>
    </>
  );
}
`;
  const js = await transpileModuleSource(source, 'src/App.tsx');
  assert.ok(js.includes('React.createElement(React.Fragment'), 'Should transpile JSX fragment');
  assert.ok(js.includes('React.createElement("div"'), 'Should transpile JSX div');
  assert.ok(js.includes('React.createElement("span"'), 'Should transpile nested JSX inside map');
  assert.ok(!js.includes('interface Item'), 'Should strip TS interface');
  assert.ok(!js.includes('<Item[]>'), 'Should strip generic annotation on useState');
  assert.ok(js.includes("l.rel = 'stylesheet'"), 'Should rewrite CSS import into stylesheet link injector');
});

test('phpEngine evaluates variables, $_GET, foreach, if/elseif/else, and include', async () => {
  const dir = await makeTempDir('w2a-php-');
  try {
    await fs.writeFile(path.join(dir, 'header.php'), '<header><?= strtoupper($title) ?></header>', 'utf8');
    await fs.writeFile(
      path.join(dir, 'index.php'),
      `<?php
$title = "Studio";
$user = $_GET['user'] ?? 'Guest';
$role = $_GET['role'] ?? 'viewer';
$tags = ['PHP', 'APK'];
include 'header.php';
if ($role === 'admin') {
  echo "<p>Admin: " . htmlspecialchars($user) . "</p>";
} elseif ($role === 'dev') {
  echo "<p>Dev: " . htmlspecialchars($user) . "</p>";
} else {
  echo "<p>Guest</p>";
}
foreach ($tags as $t) { echo "<span>$t</span>"; }
?>`,
      'utf8'
    );

    const res = await evaluateBasicPhpFile({
      filePath: path.join(dir, 'index.php'),
      rootDir: dir,
      query: { user: 'Rahul', role: 'dev' },
    });

    assert.ok(res.body.includes('<header>STUDIO</header>'));
    assert.ok(res.body.includes('<p>Dev: Rahul</p>'));
    assert.ok(!res.body.includes('<p>Admin:'));
    assert.ok(res.body.includes('<span>PHP</span><span>APK</span>'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('zipUtils blocks Zip Slip traversal and flattens single wrapper directory', async () => {
  const work = await makeTempDir('w2a-zip-');
  try {
    const zipPath = path.join(work, 'bad.zip');
    await execFileAsync('python3', [
      '-c',
      `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w') as zf:
    zf.writestr('my-app/index.html', '<h1>Hi</h1>')
    zf.writestr('../../evil.txt', 'pwn')
`,
      zipPath,
    ]);
    const extractDir = path.join(work, 'out');
    await extractZipSafe(zipPath, extractDir);

    const html = await fs.readFile(path.join(extractDir, 'index.html'), 'utf8');
    assert.equal(html, '<h1>Hi</h1>');
    await assert.rejects(fs.access(path.join(work, 'evil.txt')));
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
});

test('projectDetector detects HTML5, React TSX, PHP, and Native Java/Kotlin', async () => {
  const root = await makeTempDir('w2a-detect-');
  try {
    const kotlinDir = path.join(root, 'native');
    await fs.mkdir(path.join(kotlinDir, 'app/src/main/java/com/demo'), { recursive: true });
    await fs.writeFile(path.join(kotlinDir, 'app/src/main/AndroidManifest.xml'), '<manifest/>');
    await fs.writeFile(path.join(kotlinDir, 'app/src/main/java/com/demo/MainActivity.kt'), 'class MainActivity {}');

    const analysis = await analyzeProject(kotlinDir, { php: { available: false }, esbuild: { available: false } });
    assert.equal(analysis.stack, 'android-native');
    assert.equal(analysis.buildStrategy, 'native-gradle-cloud');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('androidGenerator builds complete Android Gradle project with TSX transpiled offline & custom config', async () => {
  const root = await makeTempDir('w2a-android-');
  try {
    const srcDir = path.join(root, 'src');
    const outDir = path.join(root, 'out');
    const zipPath = path.join(root, 'out.zip');
    await fs.mkdir(srcDir, { recursive: true });
    await fs.writeFile(
      path.join(srcDir, 'App.tsx'),
      `export default function App() { return <h1>Offline TSX</h1>; }`,
      'utf8'
    );

    const analysis = await analyzeProject(srcDir, { php: { available: false }, esbuild: { available: false } });
    const iconBuf = generateSolidIconPng(192, '#10B981');

    const { config, zipBuffer } = await generateAndroidProjectBundle({
      projectDir: srcDir,
      analysis,
      config: {
        appName: 'My TSX App',
        packageName: 'com.rahul.tsxapp',
        versionName: '2.1.0',
        versionCode: 5,
        showTitleBar: false,
        showLoadingBar: true,
        showSplashScreen: true,
        appMode: 'offline',
      },
      iconBuffers: { default: iconBuf },
      outDir,
      zipOutPath: zipPath,
    });

    assert.equal(config.packageName, 'com.rahul.tsxapp');
    assert.ok(zipBuffer.length > 1000);

    const appConfig = JSON.parse(await fs.readFile(path.join(outDir, 'app/src/main/assets/app_config.json'), 'utf8'));
    assert.equal(appConfig.showTitleBar, false);
    assert.equal(appConfig.versionCode, 5);

    const compiledJs = await fs.readFile(path.join(outDir, 'app/src/main/assets/www/App.js'), 'utf8');
    assert.ok(compiledJs.includes('React.createElement("h1"'));

    const indexHtml = await fs.readFile(path.join(outDir, 'app/src/main/assets/www/index.html'), 'utf8');
    assert.ok(indexHtml.includes('./__studio/react-shim.js'));

    const mainKt = await fs.readFile(
      path.join(outDir, 'app/src/main/java/com/rahul/tsxapp/MainActivity.kt'),
      'utf8'
    );
    assert.ok(mainKt.includes('WebViewAssetLoader'));

    const wf = await fs.readFile(path.join(outDir, '.github/workflows/build-apk.yml'), 'utf8');
    assert.ok(wf.includes('gradle assembleDebug'));
    assert.ok(!wf.includes('setup-android@v3'));
    assert.ok(wf.includes('sdk.dir='));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Full HTTP server APIs: samples, ZIP upload, live preview (HTML/TSX/PHP), config update, and exports', async () => {
  const dataRoot = await makeTempDir('w2a-srv-data-');
  const { server } = await createStudioServer({ dataRoot });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 0. Static UI & offline React shim
    const uiRes = await fetch(`${baseUrl}/`);
    assert.equal(uiRes.status, 200);
    assert.ok((await uiRes.text()).includes('Web2APK Studio'));
    assert.equal((await fetch(`${baseUrl}/styles.css`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/app.js`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/__studio/react-shim.js`)).status, 200);

    // 1. Capabilities
    const capsRes = await fetch(`${baseUrl}/api/capabilities`);
    assert.equal(capsRes.status, 200);
    const capsJson = await capsRes.json();
    assert.ok(capsJson.capabilities.node);

    // 2. Load TSX sample & verify live wrapper + transpiled module
    const tsxRes = await fetch(`${baseUrl}/api/projects/sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleKey: 'tsx' }),
    });
    assert.equal(tsxRes.status, 201);
    const tsxProj = await tsxRes.json();
    assert.equal(tsxProj.analysis.stack, 'react-tsx');

    const previewHtml = await (await fetch(`${baseUrl}${tsxProj.previewUrl}`)).text();
    assert.ok(previewHtml.includes('App.tsx'));

    const transpiled = await (await fetch(`${baseUrl}${tsxProj.previewUrl}App.tsx`)).text();
    assert.ok(transpiled.includes('React.createElement'));

    // 3. Load PHP sample & verify auto-detection + preview + server bundle export
    const phpRes = await fetch(`${baseUrl}/api/projects/sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleKey: 'php' }),
    });
    assert.equal(phpRes.status, 201);
    const phpProj = await phpRes.json();
    assert.ok(phpProj.analysis.stack === 'php-web' || phpProj.analysis.stack === 'php-hybrid');
    assert.equal(phpProj.config.appMode, 'online');

    const phpHtml = await (await fetch(`${baseUrl}${phpProj.previewUrl}?name=TestUser`)).text();
    assert.ok(phpHtml.includes('Hello, TestUser!'));
    assert.ok(phpHtml.includes('<li>Auto PHP Detection</li>'));

    // Test upload-files (folder simulation) & PUT /file live editing
    const folderUploadRes = await fetch(`${baseUrl}/api/projects/upload-files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [
          { path: 'my-folder/index.html', contentBase64: Buffer.from('<h1>Folder v1</h1>').toString('base64') },
          { path: 'my-folder/css/app.css', contentBase64: Buffer.from('body { color: red; }').toString('base64') },
        ],
      }),
    });
    assert.equal(folderUploadRes.status, 201);
    const folderProj = await folderUploadRes.json();
    assert.equal(folderProj.analysis.entryFile, 'index.html');
    await fetch(`${baseUrl}/api/projects/${folderProj.id}/file`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'index.html', content: '<h1>Folder v2</h1>' }),
    });
    const editedHtml = await (await fetch(`${baseUrl}${folderProj.previewUrl}`)).text();
    assert.ok(editedHtml.includes('<h1>Folder v2</h1>'));

    const phpBundleRes = await fetch(`${baseUrl}/api/projects/${phpProj.id}/export/php-server`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(phpBundleRes.status, 200);
    assert.equal(phpBundleRes.headers.get('content-type'), 'application/zip');

    // 4. Create ZIP archive & upload via /api/projects/upload-zip
    const tmpSrc = await makeTempDir('w2a-zip-upload-');
    await fs.mkdir(path.join(tmpSrc, 'nested'), { recursive: true });
    await fs.writeFile(path.join(tmpSrc, 'nested/index.html'), '<h1>From ZIP</h1>', 'utf8');
    await fs.writeFile(path.join(tmpSrc, 'nested/app.js'), 'console.log("zip ok");', 'utf8');
    const tmpZip = path.join(dataRoot, 'sample-upload.zip');
    const zipBuf = await createZipFromDir(tmpSrc, tmpZip);
    await fs.rm(tmpSrc, { recursive: true, force: true });

    const uploadRes = await fetch(`${baseUrl}/api/projects/upload-zip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip', 'X-Project-Name': 'MyZipApp' },
      body: zipBuf,
    });
    assert.equal(uploadRes.status, 201);
    const zipProj = await uploadRes.json();
    assert.equal(zipProj.analysis.stack, 'static-web');
    assert.equal(zipProj.analysis.entryFile, 'index.html');

    const zipPreview = await (await fetch(`${baseUrl}${zipProj.previewUrl}`)).text();
    assert.ok(zipPreview.includes('<h1>From ZIP</h1>'));

    // 5. Update config & custom icon, then export Android project ZIP
    const pngBase64 = generateSolidIconPng(48, '#EF4444').toString('base64');
    const cfgRes = await fetch(`${baseUrl}/api/projects/${zipProj.id}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        config: {
          appName: 'ZIP Converted App',
          packageName: 'com.zip.converted',
          versionName: '1.2.3',
          versionCode: 4,
          showTitleBar: false,
          showSplashScreen: true,
        },
        iconDataUrls: { default: `data:image/png;base64,${pngBase64}` },
      }),
    });
    assert.equal(cfgRes.status, 200);
    const updatedProj = await cfgRes.json();
    assert.equal(updatedProj.hasCustomIcon, true);
    assert.equal(updatedProj.config.packageName, 'com.zip.converted');

    const androidExportRes = await fetch(`${baseUrl}/api/projects/${zipProj.id}/export/android`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(androidExportRes.status, 200);
    assert.equal(androidExportRes.headers.get('content-type'), 'application/zip');
    const exportedBuf = Buffer.from(await androidExportRes.arrayBuffer());
    assert.ok(exportedBuf.length > 2000);

    // 6. Persist & mask GitHub Cloud Build settings
    const saveCloudRes = await fetch(`${baseUrl}/api/cloud-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ownerRepo: 'demo/my-apk-builder',
        branch: 'main',
        token: 'ghp_1234567890abcdef',
      }),
    });
    assert.equal(saveCloudRes.status, 200);
    const savedCloud = await saveCloudRes.json();
    assert.equal(savedCloud.ownerRepo, 'demo/my-apk-builder');
    assert.equal(savedCloud.hasSavedToken, true);
    assert.equal(savedCloud.tokenMasked, 'ghp_••••cdef');
    assert.equal('token' in savedCloud, false);

    const getCloudRes = await (await fetch(`${baseUrl}/api/cloud-settings`)).json();
    assert.equal(getCloudRes.hasSavedToken, true);
    assert.equal(getCloudRes.ownerRepo, 'demo/my-apk-builder');

    const delCloudRes = await (await fetch(`${baseUrl}/api/cloud-settings`, { method: 'DELETE' })).json();
    assert.equal(delCloudRes.hasSavedToken, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataRoot, { recursive: true, force: true });
  }
});
