import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateAndroidProjectBundle, generatePhpServerBundle } from './androidGenerator.mjs';
import {
  downloadCloudApkArtifact,
  getCloudBuildStatus,
  pushAndroidProjectAndTriggerBuild,
} from './githubBuilder.mjs';
import { evaluateBasicPhpFile, PhpPreviewManager } from './phpEngine.mjs';
import { analyzeProject, detectEnvironmentCapabilities } from './projectDetector.mjs';
import { REACT_SHIM_SOURCE } from './reactShim.mjs';
import { SAMPLE_TEMPLATES } from './samples.mjs';
import { buildModuleWrapperHtml, transpileModuleSource } from './tsxTranspiler.mjs';
import { extractZipSafe, listFilesRecursive } from './zipUtils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STUDIO_ROOT = path.resolve(__dirname, '../..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const CONSOLE_BRIDGE_SCRIPT = `<script>(function(){if(window.__studioBridge)return;window.__studioBridge=true;const send=(level,args)=>{try{window.parent&&window.parent.postMessage({__studioConsole:true,level,text:args.map(a=>typeof a==='object'?JSON.stringify(a):String(a)).join(' ')},'*');}catch{}};['log','warn','error'].forEach(lvl=>{const orig=console[lvl];console[lvl]=function(...args){send(lvl,args);return orig.apply(console,args);};});window.addEventListener('error',e=>send('error',[e.message||String(e.error||'Script error')]));window.addEventListener('unhandledrejection',e=>send('error',['Unhandled promise rejection: '+(e.reason&&e.reason.message?e.reason.message:String(e.reason))]));})();</script>`;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

async function readRequestBody(req, maxBytes = 80 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload exceeds maximum allowed size');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const raw = await readRequestBody(req);
  if (!raw.length) return {};
  return JSON.parse(raw.toString('utf8'));
}

function safeResolve(rootDir, relPath) {
  const rootReal = path.resolve(rootDir);
  const cleaned = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  const resolved = path.resolve(rootReal, cleaned);
  if (resolved !== rootReal && !resolved.startsWith(rootReal + path.sep)) {
    return null;
  }
  return resolved;
}

function defaultConfigFromAnalysis(name, analysis) {
  const cleanName = (name || 'Web2APK App').replace(/\.zip$/i, '').trim() || 'Web2APK App';
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 18) || 'myapp';

  return {
    appName: cleanName,
    packageName: `com.appforge.${slug}`,
    versionName: '1.0.0',
    versionCode: 1,
    showTitleBar: true,
    titleBarColor: '#0F172A',
    showLoadingBar: true,
    showSplashScreen: true,
    splashDurationMs: 1600,
    splashColor: '#090D16',
    appMode: analysis?.recommendedAppMode === 'online' ? 'online' : 'offline',
    onlineUrl: '',
    runtimeMode: 'auto',
  };
}

function injectHtmlEnhancements(html, { injectImportMap = false, runtimeMode = 'auto' } = {}) {
  let out = html;
  if (injectImportMap && !/<script[^>]+type=["']importmap["']/i.test(out)) {
    const map =
      runtimeMode === 'offline'
        ? {
            imports: {
              react: '/__studio/react-shim.js',
              'react-dom': '/__studio/react-shim.js',
              'react-dom/client': '/__studio/react-shim.js',
            },
          }
        : {
            imports: {
              react: 'https://esm.sh/react@18.3.1',
              'react-dom': 'https://esm.sh/react-dom@18.3.1',
              'react-dom/client': 'https://esm.sh/react-dom@18.3.1/client',
              'lucide-react': 'https://esm.sh/lucide-react@0.469.0?deps=react@18.3.1',
            },
          };
    const importMapTag = `<script type="importmap">${JSON.stringify(map)}</script>`;
    out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (m) => `${m}\n  ${importMapTag}`) : `${importMapTag}\n${out}`;
  }

  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}\n  ${CONSOLE_BRIDGE_SCRIPT}`);
  } else {
    out = `${CONSOLE_BRIDGE_SCRIPT}\n${out}`;
  }
  return out;
}

/**
 * Create the Web2APK Studio HTTP server instance.
 */
export async function createStudioServer(options = {}) {
  const studioRoot = options.studioRoot || DEFAULT_STUDIO_ROOT;
  const publicDir = path.join(studioRoot, 'public');
  const dataRoot = options.dataRoot || path.join(studioRoot, '.studio_data');
  const projectsRoot = path.join(dataRoot, 'projects');
  const buildsRoot = path.join(dataRoot, 'builds');
  const cloudSettingsFile = path.join(dataRoot, 'cloud_settings.json');

  await Promise.all([
    fs.mkdir(projectsRoot, { recursive: true }),
    fs.mkdir(buildsRoot, { recursive: true }),
  ]);

  const phpManager = new PhpPreviewManager();
  let capabilities = await detectEnvironmentCapabilities(studioRoot);

  function maskToken(token) {
    const t = String(token || '').trim();
    if (!t) return '';
    if (t.length <= 8) return '••••••••';
    return `${t.slice(0, 4)}••••${t.slice(-4)}`;
  }

  async function readCloudSettings() {
    try {
      const parsed = JSON.parse(await fs.readFile(cloudSettingsFile, 'utf8'));
      return {
        ownerRepo: String(parsed.ownerRepo || '').trim(),
        branch: String(parsed.branch || 'main').trim() || 'main',
        token: String(parsed.token || '').trim(),
      };
    } catch {
      return { ownerRepo: '', branch: 'main', token: '' };
    }
  }

  async function saveCloudSettings({ ownerRepo, branch, token }) {
    const current = await readCloudSettings();
    const next = {
      ownerRepo: ownerRepo !== undefined ? String(ownerRepo).trim() : current.ownerRepo,
      branch: branch !== undefined ? String(branch).trim() || 'main' : current.branch,
      token: token !== undefined && String(token).trim() ? String(token).trim() : current.token,
    };
    await fs.writeFile(cloudSettingsFile, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
    try { await fs.chmod(cloudSettingsFile, 0o600); } catch {}
    return next;
  }

  function publicCloudSettings(settings) {
    return {
      ownerRepo: settings.ownerRepo,
      branch: settings.branch,
      hasSavedToken: Boolean(settings.token),
      tokenMasked: maskToken(settings.token),
    };
  }

  const getProjectDirs = (id) => {
    const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return null;
    const base = path.join(projectsRoot, safeId);
    return {
      id: safeId,
      base,
      source: path.join(base, 'source'),
      icons: path.join(base, 'icons'),
      configFile: path.join(base, 'config.json'),
    };
  };

  async function loadProjectState(id) {
    const dirs = getProjectDirs(id);
    if (!dirs) return null;
    try {
      await fs.access(dirs.source);
    } catch {
      return null;
    }

    const analysis = await analyzeProject(dirs.source, capabilities);
    let config;
    try {
      config = JSON.parse(await fs.readFile(dirs.configFile, 'utf8'));
    } catch {
      config = defaultConfigFromAnalysis(id, analysis);
      await fs.writeFile(dirs.configFile, JSON.stringify(config, null, 2), 'utf8');
    }

    let hasCustomIcon = false;
    let iconPreviewDataUrl = null;
    try {
      const iconMetaPath = path.join(dirs.icons, 'preview.txt');
      iconPreviewDataUrl = await fs.readFile(iconMetaPath, 'utf8');
      hasCustomIcon = true;
    } catch {}

    return {
      id: dirs.id,
      analysis,
      config,
      hasCustomIcon,
      iconPreviewDataUrl,
      previewUrl: `/preview/${dirs.id}/`,
    };
  }

  async function createNewProject(name) {
    const id = `proj_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
    const dirs = getProjectDirs(id);
    await Promise.all([
      fs.mkdir(dirs.source, { recursive: true }),
      fs.mkdir(dirs.icons, { recursive: true }),
    ]);
    return { dirs, name };
  }

  async function loadIconBuffers(dirs) {
    const sizes = [48, 72, 96, 144, 192];
    const result = {};
    let anyFound = false;
    for (const s of sizes) {
      try {
        result[s] = await fs.readFile(path.join(dirs.icons, `ic_${s}.png`));
        anyFound = true;
      } catch {}
    }
    try {
      result.default = await fs.readFile(path.join(dirs.icons, 'ic_default.png'));
      anyFound = true;
    } catch {}
    return anyFound ? result : null;
  }

  async function handlePreview(req, res, urlObj) {
    const match = urlObj.pathname.match(/^\/preview\/([a-zA-Z0-9_-]+)(\/.*)?$/);
    if (!match) return sendError(res, 404, 'Preview project not found');

    const projectId = match[1];
    const subPath = match[2];
    if (!subPath) {
      res.writeHead(302, { Location: `/preview/${projectId}/${urlObj.search}` });
      res.end();
      return;
    }

    const state = await loadProjectState(projectId);
    if (!state) return sendError(res, 404, 'Project does not exist');
    const dirs = getProjectDirs(projectId);

    let relPath = decodeURIComponent(subPath.replace(/^\/+/, ''));
    if (!relPath) {
      // Root URL of project preview
      if (state.analysis.files.some((f) => f.path.toLowerCase() === 'index.html')) {
        relPath = state.analysis.files.find((f) => f.path.toLowerCase() === 'index.html').path;
      } else if (state.analysis.entryFile && /\.(php|html?)$/i.test(state.analysis.entryFile)) {
        relPath = state.analysis.entryFile;
      } else if (state.analysis.entryFile && /\.(tsx|jsx|ts|js|mjs)$/i.test(state.analysis.entryFile)) {
        const runtimeMode = urlObj.searchParams.get('runtime') || state.config.runtimeMode || 'auto';
        const wrapperHtml = injectHtmlEnhancements(
          buildModuleWrapperHtml({
            entryUrl: `./${state.analysis.entryFile}`,
            title: state.config.appName,
            runtimeMode,
          })
        );
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(wrapperHtml);
        return;
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          `<!DOCTYPE html><html><body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;"><h2>${state.analysis.label}</h2><p>${state.analysis.notes.join('<br/>')}</p></body></html>`
        );
        return;
      }
    }

    let resolved = safeResolve(dirs.source, relPath);
    if (!resolved) return sendError(res, 403, 'Forbidden path');

    // Extensionless module resolution (.tsx / .ts / .jsx / .js)
    let exists = true;
    try {
      const stat = await fs.stat(resolved);
      if (stat.isDirectory()) {
        for (const indexCand of ['index.php', 'index.html', 'index.htm']) {
          const cand = path.join(resolved, indexCand);
          try {
            await fs.access(cand);
            resolved = cand;
            relPath = path.posix.join(relPath, indexCand);
            break;
          } catch {}
        }
      }
    } catch {
      exists = false;
      if (!path.extname(relPath)) {
        for (const ext of ['.tsx', '.ts', '.jsx', '.js', '.mjs']) {
          const cand = safeResolve(dirs.source, relPath + ext);
          if (cand) {
            try {
              await fs.access(cand);
              resolved = cand;
              relPath = relPath + ext;
              exists = true;
              break;
            } catch {}
          }
        }
      }
    }

    if (!exists) {
      return sendError(res, 404, `Asset not found: ${relPath}`);
    }

    const ext = path.extname(resolved).toLowerCase();

    // PHP Execution
    if (ext === '.php') {
      const rawBody = req.method === 'POST' || req.method === 'PUT' ? await readRequestBody(req) : Buffer.alloc(0);
      if (capabilities.php.available) {
        const phpRelUrl = '/' + relPath + urlObj.search;
        await phpManager.proxyNativePhp(projectId, dirs.source, phpRelUrl, req, res, rawBody);
        return;
      }
      const query = Object.fromEntries(urlObj.searchParams.entries());
      let post = {};
      if (rawBody.length > 0) {
        const ctype = req.headers['content-type'] || '';
        if (ctype.includes('application/x-www-form-urlencoded')) {
          post = Object.fromEntries(new URLSearchParams(rawBody.toString('utf8')).entries());
        } else if (ctype.includes('application/json')) {
          try { post = JSON.parse(rawBody.toString('utf8')); } catch {}
        }
      }
      const result = await evaluateBasicPhpFile({
        filePath: resolved,
        rootDir: dirs.source,
        query,
        post,
        method: req.method,
        requestPath: '/' + relPath,
      });
      const contentType = result.headers['content-type'] || 'text/html; charset=utf-8';
      const bodyOut = contentType.includes('text/html') ? injectHtmlEnhancements(result.body) : result.body;
      res.writeHead(200, {
        ...result.headers,
        'Content-Type': contentType,
        'X-PHP-Engine': 'basic-fallback',
        'Cache-Control': 'no-store',
      });
      res.end(bodyOut);
      return;
    }

    // TSX / JSX / TS Live Transpilation
    if (ext === '.tsx' || ext === '.jsx' || ext === '.ts') {
      const rawCode = await fs.readFile(resolved, 'utf8');
      const fileSet = new Set(state.analysis.files.map((f) => f.path));
      const jsOut = await transpileModuleSource(rawCode, relPath, {
        availableFilesSet: fileSet,
        rewriteExtToJs: false,
      });
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(jsOut);
      return;
    }

    // HTML files
    if (ext === '.html' || ext === '.htm') {
      const html = await fs.readFile(resolved, 'utf8');
      const runtimeMode = urlObj.searchParams.get('runtime') || state.config.runtimeMode || 'auto';
      const enhanced = injectHtmlEnhancements(html, {
        injectImportMap: state.analysis.stack === 'react-tsx' || state.analysis.stack === 'js-module',
        runtimeMode,
      });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(enhanced);
      return;
    }

    const buf = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;

      // Built-in React shim for offline TSX previews
      if (pathname === '/__studio/react-shim.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(REACT_SHIM_SOURCE);
        return;
      }

      // Live preview server route
      if (pathname.startsWith('/preview/')) {
        await handlePreview(req, res, urlObj);
        return;
      }

      // Capabilities endpoint
      if (req.method === 'GET' && pathname === '/api/capabilities') {
        capabilities = await detectEnvironmentCapabilities(studioRoot);
        return sendJson(res, 200, { capabilities });
      }

      // Saved GitHub Cloud Build settings (stored locally on server; never returns raw token)
      if (pathname === '/api/cloud-settings') {
        if (req.method === 'GET') {
          const saved = await readCloudSettings();
          return sendJson(res, 200, publicCloudSettings(saved));
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const saved = await saveCloudSettings({
            ownerRepo: body.ownerRepo,
            branch: body.branch,
            token: body.token,
          });
          return sendJson(res, 200, publicCloudSettings(saved));
        }
        if (req.method === 'DELETE') {
          await fs.rm(cloudSettingsFile, { force: true });
          return sendJson(res, 200, { ownerRepo: '', branch: 'main', hasSavedToken: false, tokenMasked: '' });
        }
      }

      // List all projects
      if (req.method === 'GET' && pathname === '/api/projects') {
        const entries = await fs.readdir(projectsRoot, { withFileTypes: true });
        const projects = [];
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const st = await loadProjectState(entry.name);
            if (st) projects.push(st);
          }
        }
        projects.sort((a, b) => b.id.localeCompare(a.id));
        return sendJson(res, 200, { projects });
      }

      // Load built-in sample template
      if (req.method === 'POST' && pathname === '/api/projects/sample') {
        const body = await readJsonBody(req);
        const tpl = SAMPLE_TEMPLATES[body.sampleKey];
        if (!tpl) return sendError(res, 400, 'Unknown sample template key');

        const { dirs } = await createNewProject(tpl.name);
        for (const [rel, content] of Object.entries(tpl.files)) {
          const dst = safeResolve(dirs.source, rel);
          await fs.mkdir(path.dirname(dst), { recursive: true });
          await fs.writeFile(dst, content, 'utf8');
        }
        const analysis = await analyzeProject(dirs.source, capabilities);
        const config = defaultConfigFromAnalysis(tpl.name, analysis);
        await fs.writeFile(dirs.configFile, JSON.stringify(config, null, 2), 'utf8');
        return sendJson(res, 201, await loadProjectState(dirs.id));
      }

      // Upload files / folder (JSON array of { path, contentBase64 })
      if (req.method === 'POST' && pathname === '/api/projects/upload-files') {
        const body = await readJsonBody(req);
        const files = Array.isArray(body.files) ? body.files : [];
        if (files.length === 0) return sendError(res, 400, 'No files provided');

        // Strip common single top-level folder (e.g. from webkitdirectory)
        const normalizedPaths = files.map((f) => String(f.path || '').replace(/\\/g, '/').replace(/^\/+/, ''));
        const firstSegments = new Set(normalizedPaths.map((p) => p.split('/')[0]).filter(Boolean));
        const hasSingleWrapperDir =
          firstSegments.size === 1 && normalizedPaths.every((p) => p.includes('/'));
        const stripPrefix = hasSingleWrapperDir ? [...firstSegments][0] + '/' : '';

        const inferredName =
          body.projectName || (hasSingleWrapperDir ? [...firstSegments][0] : 'Uploaded Project');
        const { dirs } = await createNewProject(inferredName);

        for (let i = 0; i < files.length; i++) {
          let rel = normalizedPaths[i];
          if (stripPrefix && rel.startsWith(stripPrefix)) {
            rel = rel.slice(stripPrefix.length);
          }
          if (!rel || rel.includes('..')) continue;
          const dst = safeResolve(dirs.source, rel);
          if (!dst) continue;
          await fs.mkdir(path.dirname(dst), { recursive: true });
          const buf = Buffer.from(files[i].contentBase64 || '', 'base64');
          await fs.writeFile(dst, buf);
        }

        const analysis = await analyzeProject(dirs.source, capabilities);
        const config = defaultConfigFromAnalysis(inferredName, analysis);
        await fs.writeFile(dirs.configFile, JSON.stringify(config, null, 2), 'utf8');
        return sendJson(res, 201, await loadProjectState(dirs.id));
      }

      // Upload raw ZIP archive (raw binary or JSON { projectName, zipBase64 })
      if (req.method === 'POST' && pathname === '/api/projects/upload-zip') {
        const contentType = req.headers['content-type'] || '';
        let zipBuf;
        let projectName;
        if (contentType.includes('application/json')) {
          const body = await readJsonBody(req);
          if (!body.zipBase64) return sendError(res, 400, 'zipBase64 is required');
          zipBuf = Buffer.from(body.zipBase64, 'base64');
          projectName = body.projectName || 'ZIP Project';
        } else {
          zipBuf = await readRequestBody(req);
          projectName = decodeURIComponent(req.headers['x-project-name'] || 'ZIP Project');
        }

        if (!zipBuf.length) return sendError(res, 400, 'Empty ZIP payload');

        const { dirs } = await createNewProject(projectName);
        await extractZipSafe(zipBuf, dirs.source);
        const analysis = await analyzeProject(dirs.source, capabilities);
        if (analysis.fileCount === 0) {
          await fs.rm(dirs.base, { recursive: true, force: true });
          return sendError(res, 400, 'ZIP archive contained no extractable files');
        }
        const config = defaultConfigFromAnalysis(projectName, analysis);
        await fs.writeFile(dirs.configFile, JSON.stringify(config, null, 2), 'utf8');
        return sendJson(res, 201, await loadProjectState(dirs.id));
      }

      // Project-specific routes: /api/projects/:id/...
      const projMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)(\/.*)?$/);
      if (projMatch) {
        const projectId = projMatch[1];
        const sub = projMatch[2] || '';
        const dirs = getProjectDirs(projectId);
        const state = await loadProjectState(projectId);
        if (!state || !dirs) return sendError(res, 404, 'Project not found');

        if (req.method === 'GET' && sub === '') {
          return sendJson(res, 200, state);
        }

        if (req.method === 'DELETE' && sub === '') {
          phpManager.stopServer(projectId);
          await fs.rm(dirs.base, { recursive: true, force: true });
          return sendJson(res, 200, { deleted: true });
        }

        // Read single file content
        if (req.method === 'GET' && sub === '/file') {
          const rel = urlObj.searchParams.get('path') || '';
          const target = safeResolve(dirs.source, rel);
          if (!target) return sendError(res, 403, 'Invalid file path');
          const buf = await fs.readFile(target);
          const isText = /\.(html?|css|js|mjs|ts|tsx|jsx|php|json|svg|xml|txt|md|java|kt|kts|gradle|py|yml|yaml)$/i.test(
            rel
          );
          return sendJson(res, 200, {
            path: rel,
            isText,
            content: isText ? buf.toString('utf8') : null,
            size: buf.length,
          });
        }

        // Save / update file content
        if (req.method === 'PUT' && sub === '/file') {
          const body = await readJsonBody(req);
          const target = safeResolve(dirs.source, body.path);
          if (!target) return sendError(res, 403, 'Invalid file path');
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.writeFile(target, String(body.content ?? ''), 'utf8');
          return sendJson(res, 200, await loadProjectState(projectId));
        }

        // Update app configuration & uploaded icons
        if (req.method === 'PUT' && sub === '/config') {
          const body = await readJsonBody(req);
          const merged = {
            ...state.config,
            ...(body.config || body),
          };
          delete merged.iconDataUrls;
          await fs.writeFile(dirs.configFile, JSON.stringify(merged, null, 2), 'utf8');

          const iconDataUrls = body.iconDataUrls || body.config?.iconDataUrls;
          if (iconDataUrls && typeof iconDataUrls === 'object') {
            await fs.mkdir(dirs.icons, { recursive: true });
            for (const [key, dataUrl] of Object.entries(iconDataUrls)) {
              const b64 = String(dataUrl || '').replace(/^data:[^;]+;base64,/, '');
              if (!b64) continue;
              const buf = Buffer.from(b64, 'base64');
              if (key === 'default') {
                await fs.writeFile(path.join(dirs.icons, 'ic_default.png'), buf);
                await fs.writeFile(path.join(dirs.icons, 'preview.txt'), String(dataUrl), 'utf8');
              } else if (/^\d+$/.test(key)) {
                await fs.writeFile(path.join(dirs.icons, `ic_${key}.png`), buf);
              }
            }
          }
          return sendJson(res, 200, await loadProjectState(projectId));
        }

        // Export Android Gradle + Workflow ZIP
        if (req.method === 'POST' && sub === '/export/android') {
          const body = await readJsonBody(req);
          const mergedConfig = { ...state.config, ...(body.config || {}) };
          const iconBuffers = await loadIconBuffers(dirs);
          const outDir = path.join(buildsRoot, `${projectId}-android`);
          const zipOutPath = path.join(buildsRoot, `${projectId}-android.zip`);

          const { zipBuffer, config } = await generateAndroidProjectBundle({
            projectDir: dirs.source,
            analysis: state.analysis,
            config: mergedConfig,
            iconBuffers,
            outDir,
            zipOutPath,
          });

          const slug = config.appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${slug}-android-project.zip"`,
            'Content-Length': zipBuffer.length,
          });
          res.end(zipBuffer);
          return;
        }

        // Export Deployable PHP Server Bundle ZIP
        if (req.method === 'POST' && sub === '/export/php-server') {
          const outDir = path.join(buildsRoot, `${projectId}-php-server`);
          const zipOutPath = path.join(buildsRoot, `${projectId}-php-server.zip`);
          const { zipBuffer } = await generatePhpServerBundle({
            projectDir: dirs.source,
            outDir,
            zipOutPath,
            appName: state.config.appName,
          });
          const slug = state.config.appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'php-app';
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${slug}-php-server.zip"`,
            'Content-Length': zipBuffer.length,
          });
          res.end(zipBuffer);
          return;
        }

        // Cloud Build: Push to GitHub & Trigger APK Build
        if (req.method === 'POST' && sub === '/cloud-build/start') {
          const body = await readJsonBody(req);
          const saved = await saveCloudSettings({
            ownerRepo: body.ownerRepo || undefined,
            branch: body.branch || undefined,
            token: body.token || undefined,
          });
          const mergedConfig = { ...state.config, ...(body.config || {}) };
          const iconBuffers = await loadIconBuffers(dirs);
          const outDir = path.join(buildsRoot, `${projectId}-android`);
          const zipOutPath = path.join(buildsRoot, `${projectId}-android.zip`);

          await generateAndroidProjectBundle({
            projectDir: dirs.source,
            analysis: state.analysis,
            config: mergedConfig,
            iconBuffers,
            outDir,
            zipOutPath,
          });

          const result = await pushAndroidProjectAndTriggerBuild({
            androidDir: outDir,
            ownerRepo: saved.ownerRepo,
            branch: saved.branch || 'main',
            token: saved.token,
          });
          return sendJson(res, 200, result);
        }

        if (req.method === 'POST' && sub === '/cloud-build/status') {
          const body = await readJsonBody(req);
          const saved = await readCloudSettings();
          const status = await getCloudBuildStatus({
            ownerRepo: body.ownerRepo || saved.ownerRepo,
            runId: body.runId,
            token: body.token || saved.token,
          });
          return sendJson(res, 200, status);
        }

        if (req.method === 'POST' && sub === '/cloud-build/download') {
          const body = await readJsonBody(req);
          const saved = await readCloudSettings();
          const tempExtractDir = path.join(buildsRoot, `${projectId}-apk-artifact`);
          const apk = await downloadCloudApkArtifact({
            ownerRepo: body.ownerRepo || saved.ownerRepo,
            artifactId: body.artifactId,
            token: body.token || saved.token,
            tempExtractDir,
          });
          res.writeHead(200, {
            'Content-Type': 'application/vnd.android.package-archive',
            'Content-Disposition': `attachment; filename="${apk.fileName}"`,
            'Content-Length': apk.buffer.length,
          });
          res.end(apk.buffer);
          return;
        }
      }

      // Static UI Assets from public/
      const cleanUiPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const uiTarget = safeResolve(publicDir, cleanUiPath);
      if (uiTarget) {
        try {
          const stat = await fs.stat(uiTarget);
          if (stat.isFile()) {
            const ext = path.extname(uiTarget).toLowerCase();
            const buf = await fs.readFile(uiTarget);
            res.writeHead(200, {
              'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
              'Content-Length': buf.length,
              'Cache-Control': 'no-store',
            });
            res.end(buf);
            return;
          }
        } catch {}
      }

      sendError(res, 404, 'Not found');
    } catch (err) {
      sendError(res, 500, err.message || 'Internal server error');
    }
  });

  const originalClose = server.close.bind(server);
  server.close = (cb) => {
    phpManager.stopAll();
    return originalClose(cb);
  };

  return {
    server,
    studioRoot,
    dataRoot,
    getCapabilities: () => capabilities,
  };
}
