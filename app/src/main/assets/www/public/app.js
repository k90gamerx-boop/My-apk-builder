const state = {
  projects: [],
  activeProject: null,
  activeFilePath: null,
  capabilities: null,
  saveTimer: null,
  splashTimer: null,
  cloudPollTimer: null,
};

const $ = (id) => document.getElementById(id);

function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function appendConsole(level, text) {
  const box = $('consoleLog');
  const line = document.createElement('div');
  line.className = `log-line log-${level}`;
  line.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function generateAndroidIconSizes(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = dataUrl;
  });

  const sizes = [48, 72, 96, 144, 192];
  const out = {};
  for (const size of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    out[String(size)] = canvas.toDataURL('image/png');
  }
  out.default = out['192'];
  return out;
}

function renderCapabilities(caps) {
  state.capabilities = caps;
  const wrap = $('capabilityBadges');
  wrap.innerHTML = '';

  const items = [
    {
      label: caps.php?.available ? 'PHP 8 CLI: Ready' : 'PHP: Basic Fallback',
      ok: Boolean(caps.php?.available),
    },
    {
      label: caps.esbuild?.available ? 'TSX: esbuild' : 'TSX: Built-in Engine',
      ok: true,
    },
    {
      label: caps.androidLocalTools?.ready ? 'Local APK SDK: Ready' : 'APK Build: Cloud / Gradle ZIP',
      ok: Boolean(caps.androidLocalTools?.ready),
    },
  ];

  for (const item of items) {
    const span = document.createElement('span');
    span.className = `cap-badge ${item.ok ? 'ok' : 'warn'}`;
    span.textContent = item.label;
    wrap.appendChild(span);
  }
}

function renderProjectSelector() {
  const sel = $('projectSelect');
  sel.innerHTML = '';
  if (state.projects.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No projects yet';
    sel.appendChild(opt);
    return;
  }
  for (const proj of state.projects) {
    const opt = document.createElement('option');
    opt.value = proj.id;
    opt.textContent = proj.config?.appName || proj.id;
    if (state.activeProject && state.activeProject.id === proj.id) {
      opt.selected = true;
    }
    sel.appendChild(opt);
  }
}

function applySimulatorAppearance() {
  const cfg = getFormConfig();
  const titleBar = $('androidTitleBar');
  const titleText = $('simTitleText');
  const loadingBar = $('androidLoadingBar');

  titleBar.classList.toggle('hidden', !cfg.showTitleBar);
  titleBar.style.backgroundColor = cfg.titleBarColor;
  titleText.textContent = cfg.appName || 'My Web App';
  loadingBar.classList.toggle('hidden', !cfg.showLoadingBar);

  $('simSplashOverlay').style.backgroundColor = cfg.splashColor;
  $('simSplashTitle').textContent = cfg.appName || 'My Web App';
  $('onlineUrlGroup').classList.toggle('hidden', cfg.appMode !== 'online');

  const pkgOk = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.packageName);
  $('pkgValidation').textContent = pkgOk ? 'Valid Android package ID' : 'Use lowercase segments like com.company.app';
  $('pkgValidation').style.color = pkgOk ? '#6ee7b7' : '#fcd34d';
}

function getFormConfig() {
  return {
    appName: $('cfgAppName').value.trim() || 'Web2APK App',
    packageName: $('cfgPackageName').value.trim() || 'com.appforge.webapp',
    versionName: $('cfgVersionName').value.trim() || '1.0.0',
    versionCode: Math.max(1, parseInt($('cfgVersionCode').value || '1', 10) || 1),
    showTitleBar: $('cfgShowTitleBar').checked,
    titleBarColor: $('cfgTitleBarColor').value || '#0F172A',
    showLoadingBar: $('cfgShowLoadingBar').checked,
    showSplashScreen: $('cfgShowSplashScreen').checked,
    splashDurationMs: Math.max(300, parseInt($('cfgSplashDuration').value || '1600', 10) || 1600),
    splashColor: $('cfgSplashColor').value || '#090D16',
    appMode: $('cfgAppMode').value,
    onlineUrl: $('cfgOnlineUrl').value.trim(),
    runtimeMode: $('cfgRuntimeMode').value,
  };
}

function fillConfigForm(project) {
  const cfg = project.config || {};
  $('cfgAppName').value = cfg.appName || '';
  $('cfgPackageName').value = cfg.packageName || '';
  $('cfgVersionName').value = cfg.versionName || '1.0.0';
  $('cfgVersionCode').value = cfg.versionCode || 1;
  $('cfgShowTitleBar').checked = cfg.showTitleBar !== false;
  $('cfgTitleBarColor').value = cfg.titleBarColor || '#0F172A';
  $('cfgShowLoadingBar').checked = cfg.showLoadingBar !== false;
  $('cfgShowSplashScreen').checked = cfg.showSplashScreen !== false;
  $('cfgSplashDuration').value = cfg.splashDurationMs || 1600;
  $('cfgSplashColor').value = cfg.splashColor || '#090D16';
  $('cfgAppMode').value = cfg.appMode === 'online' ? 'online' : 'offline';
  $('cfgOnlineUrl').value = cfg.onlineUrl || '';
  $('cfgRuntimeMode').value = cfg.runtimeMode || 'auto';

  const iconImg = $('iconPreviewImg');
  const splashIcon = $('simSplashIcon');
  const fallback = $('iconFallbackGlyph');
  if (project.iconPreviewDataUrl) {
    iconImg.src = project.iconPreviewDataUrl;
    iconImg.classList.add('has-img');
    splashIcon.src = project.iconPreviewDataUrl;
    splashIcon.classList.remove('hidden');
    fallback.classList.add('hidden');
  } else {
    iconImg.classList.remove('has-img');
    iconImg.removeAttribute('src');
    splashIcon.classList.add('hidden');
    fallback.classList.remove('hidden');
  }

  const isPhp = project.analysis?.stack === 'php-web' || project.analysis?.stack === 'php-hybrid';
  $('btnExportPhpServer').classList.toggle('hidden', !isPhp);
  $('modeHint').textContent = isPhp
    ? 'PHP detected: Online Server Mode recommended (or export the PHP Server Bundle below).'
    : 'Static/TSX detected: Offline Bundled runs without internet inside your APK.';

  applySimulatorAppearance();
}

function renderActiveProject(project, reloadPreview = true) {
  state.activeProject = project;
  renderProjectSelector();

  if (!project) {
    $('detectionCard').classList.add('hidden');
    $('btnDeleteProject').classList.add('hidden');
    $('fileCount').textContent = '0';
    $('fileList').innerHTML = '<div class="empty-hint">Upload a project or pick a sample above to begin.</div>';
    $('editorSection').classList.add('hidden');
    $('previewEmpty').classList.remove('hidden');
    $('previewIframe').src = 'about:blank';
    $('linkOpenPreview').removeAttribute('href');
    return;
  }

  const { analysis } = project;
  $('detectionCard').classList.remove('hidden');
  $('btnDeleteProject').classList.remove('hidden');
  $('detectedStackLabel').textContent = analysis.label;
  $('detectedEntry').textContent = analysis.entryFile ? `Entry: ${analysis.entryFile}` : 'No entry file';

  const techBox = $('detectedTechs');
  techBox.innerHTML = '';
  for (const tech of analysis.technologies) {
    const chip = document.createElement('span');
    chip.className = 'tech-chip';
    chip.textContent = tech;
    techBox.appendChild(chip);
  }

  const notesBox = $('detectionNotes');
  notesBox.innerHTML = '';
  for (const note of analysis.notes) {
    const li = document.createElement('li');
    li.textContent = note;
    notesBox.appendChild(li);
  }

  $('fileCount').textContent = String(analysis.fileCount);
  const fileList = $('fileList');
  fileList.innerHTML = '';
  for (const file of analysis.files) {
    const row = document.createElement('div');
    row.className = `file-item${state.activeFilePath === file.path ? ' active' : ''}`;
    const nameSpan = document.createElement('span');
    nameSpan.textContent = file.path;
    const sizeSpan = document.createElement('span');
    sizeSpan.className = 'file-size';
    sizeSpan.textContent = file.size < 1024 ? `${file.size} B` : `${(file.size / 1024).toFixed(1)} KB`;
    row.append(nameSpan, sizeSpan);
    row.onclick = () => openFileInEditor(file.path);
    fileList.appendChild(row);
  }

  fillConfigForm(project);

  if (reloadPreview) {
    loadPreviewIframe();
  }
}

function loadPreviewIframe(withLaunchSim = false) {
  const project = state.activeProject;
  if (!project) return;
  const cfg = getFormConfig();
  const url = `${project.previewUrl}?runtime=${encodeURIComponent(cfg.runtimeMode)}&t=${Date.now()}`;

  $('previewEmpty').classList.add('hidden');
  $('linkOpenPreview').href = project.previewUrl;

  const loadingBar = $('androidLoadingBar');
  const loadingOverlay = $('simLoadingOverlay');
  if (cfg.showLoadingBar) {
    loadingBar.classList.add('active');
    loadingOverlay.classList.remove('hidden');
  }

  if (withLaunchSim && cfg.showSplashScreen) {
    clearTimeout(state.splashTimer);
    $('simSplashOverlay').classList.remove('hidden');
    state.splashTimer = setTimeout(() => {
      $('simSplashOverlay').classList.add('hidden');
    }, cfg.splashDurationMs);
  } else {
    $('simSplashOverlay').classList.add('hidden');
  }

  const iframe = $('previewIframe');
  iframe.onload = () => {
    loadingBar.classList.remove('active');
    loadingOverlay.classList.add('hidden');
  };
  iframe.src = url;
}

async function openFileInEditor(filePath) {
  if (!state.activeProject) return;
  try {
    const data = await apiJson(
      `/api/projects/${state.activeProject.id}/file?path=${encodeURIComponent(filePath)}`
    );
    state.activeFilePath = filePath;
    for (const row of $('fileList').querySelectorAll('.file-item')) {
      row.classList.toggle('active', row.firstChild.textContent === filePath);
    }
    if (!data.isText) {
      $('editorSection').classList.add('hidden');
      showToast(`Binary asset (${data.size} bytes): ${filePath}`);
      return;
    }
    $('editorFilePath').textContent = filePath;
    $('codeEditor').value = data.content || '';
    $('editorSection').classList.remove('hidden');
  } catch (err) {
    showToast(err.message);
  }
}

async function saveCurrentFile() {
  if (!state.activeProject || !state.activeFilePath) return;
  try {
    const updated = await apiJson(`/api/projects/${state.activeProject.id}/file`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: state.activeFilePath,
        content: $('codeEditor').value,
      }),
    });
    const idx = state.projects.findIndex((p) => p.id === updated.id);
    if (idx !== -1) state.projects[idx] = updated;
    renderActiveProject(updated, true);
    showToast(`Saved ${state.activeFilePath}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function persistConfig(iconDataUrls = null) {
  if (!state.activeProject) return;
  $('saveConfigBadge').textContent = 'Saving...';
  try {
    const payload = { config: getFormConfig() };
    if (iconDataUrls) payload.iconDataUrls = iconDataUrls;
    const updated = await apiJson(`/api/projects/${state.activeProject.id}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const idx = state.projects.findIndex((p) => p.id === updated.id);
    if (idx !== -1) state.projects[idx] = updated;
    state.activeProject = updated;
    if (iconDataUrls) fillConfigForm(updated);
    $('saveConfigBadge').textContent = 'Saved';
  } catch (err) {
    $('saveConfigBadge').textContent = 'Error';
    showToast(err.message);
  }
}

function scheduleConfigSave() {
  applySimulatorAppearance();
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => persistConfig(), 350);
}

async function refreshProjects(selectId = null) {
  const data = await apiJson('/api/projects');
  state.projects = data.projects || [];
  const chosen =
    (selectId && state.projects.find((p) => p.id === selectId)) ||
    state.projects[0] ||
    null;
  state.activeFilePath = null;
  renderActiveProject(chosen, Boolean(chosen));
  if (chosen && chosen.analysis?.entryFile) {
    openFileInEditor(chosen.analysis.entryFile);
  }
}

async function handleSample(sampleKey) {
  try {
    const project = await apiJson('/api/projects/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleKey }),
    });
    state.projects.unshift(project);
    state.activeFilePath = null;
    renderActiveProject(project, true);
    if (project.analysis?.entryFile) openFileInEditor(project.analysis.entryFile);
    showToast(`Loaded ${project.config.appName}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function uploadZipFile(file) {
  const buf = await file.arrayBuffer();
  const project = await apiJson('/api/projects/upload-zip', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/zip',
      'X-Project-Name': encodeURIComponent(file.name.replace(/\.zip$/i, '')),
    },
    body: buf,
  });
  state.projects.unshift(project);
  state.activeFilePath = null;
  renderActiveProject(project, true);
  if (project.analysis?.entryFile) openFileInEditor(project.analysis.entryFile);
  showToast(`ZIP uploaded & auto-detected: ${project.analysis.label}`);
}

async function uploadFileList(fileEntries, defaultName = 'Uploaded Project') {
  const files = [];
  for (const item of fileEntries) {
    const file = item.file || item;
    const relPath = item.path || file.webkitRelativePath || file.name;
    const contentBase64 = await fileToBase64(file);
    files.push({ path: relPath, contentBase64 });
  }
  if (files.length === 0) return;

  const project = await apiJson('/api/projects/upload-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectName: defaultName, files }),
  });
  state.projects.unshift(project);
  state.activeFilePath = null;
  renderActiveProject(project, true);
  if (project.analysis?.entryFile) openFileInEditor(project.analysis.entryFile);
  showToast(`Uploaded ${files.length} file(s) — ${project.analysis.label}`);
}

async function readDroppedEntry(entry, prefix = '') {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    return [{ path: prefix + file.name, file }];
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const entries = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    const all = [];
    for (const sub of entries) {
      const nested = await readDroppedEntry(sub, `${prefix}${entry.name}/`);
      all.push(...nested);
    }
    return all;
  }
  return [];
}

async function downloadBinaryPost(url, bodyObj, fallbackFilename) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyObj || {}),
  });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson.error) msg = errJson.error;
    } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/i);
  const filename = match ? match[1] : fallbackFilename;

  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

function applyCloudSettingsUi(saved) {
  state.cloudSaved = saved || { ownerRepo: '', branch: 'main', hasSavedToken: false, tokenMasked: '' };
  if (saved?.ownerRepo && !$('ghRepo').value.trim()) {
    $('ghRepo').value = saved.ownerRepo;
  }
  if (saved?.branch) {
    $('ghBranch').value = saved.branch;
  }
  const banner = $('ghSavedBanner');
  if (saved?.hasSavedToken && saved?.ownerRepo) {
    banner.textContent = `Saved: ${saved.ownerRepo} (${saved.branch}) • Token ${saved.tokenMasked}`;
    banner.style.color = '#6ee7b7';
    banner.classList.remove('hidden');
    $('ghToken').placeholder = `Saved (${saved.tokenMasked}) — leave blank to reuse`;
  } else {
    banner.classList.add('hidden');
    $('ghToken').placeholder = 'GitHub Token (repo + workflow scope)';
  }
}

async function loadCloudSettings() {
  try {
    const saved = await apiJson('/api/cloud-settings');
    applyCloudSettingsUi(saved);
  } catch {}
}

async function saveCloudCreds(silent = false) {
  const ownerRepo = $('ghRepo').value.trim();
  const branch = $('ghBranch').value.trim() || 'main';
  const token = $('ghToken').value.trim();
  if (!ownerRepo) {
    if (!silent) showToast('Enter GitHub owner/repo first');
    return null;
  }
  if (!token && !state.cloudSaved?.hasSavedToken) {
    if (!silent) showToast('Paste your GitHub Personal Access Token first');
    return null;
  }
  const saved = await apiJson('/api/cloud-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerRepo, branch, token: token || undefined }),
  });
  $('ghToken').value = '';
  applyCloudSettingsUi(saved);
  if (!silent) showToast('GitHub setup saved — no need to re-enter next time!');
  return saved;
}

async function clearCloudCreds() {
  const cleared = await apiJson('/api/cloud-settings', { method: 'DELETE' });
  $('ghRepo').value = '';
  $('ghBranch').value = 'main';
  $('ghToken').value = '';
  localStorage.removeItem('w2a_gh_repo');
  localStorage.removeItem('w2a_gh_branch');
  applyCloudSettingsUi(cleared);
  showToast('Saved GitHub setup cleared');
}

async function startCloudApkBuild() {
  if (!state.activeProject) return showToast('Load a project first');
  const ownerRepo = $('ghRepo').value.trim() || state.cloudSaved?.ownerRepo || '';
  const branch = $('ghBranch').value.trim() || state.cloudSaved?.branch || 'main';
  const token = $('ghToken').value.trim();
  if (!ownerRepo || (!token && !state.cloudSaved?.hasSavedToken)) {
    return showToast('Enter GitHub owner/repo and Personal Access Token');
  }
  localStorage.setItem('w2a_gh_repo', ownerRepo);
  localStorage.setItem('w2a_gh_branch', branch);

  const statusBox = $('cloudStatusBox');
  statusBox.classList.remove('hidden');
  statusBox.textContent = 'Saving setup, pushing Android project & starting APK build...';

  try {
    const started = await apiJson(`/api/projects/${state.activeProject.id}/cloud-build/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerRepo, branch, token, config: getFormConfig() }),
    });
    if (token) {
      $('ghToken').value = '';
    }
    await loadCloudSettings();

    if (!started.runId) {
      statusBox.innerHTML = `Triggered build! <a href="${started.htmlUrl}" target="_blank" style="color:#93c5fd">View GitHub Actions</a>`;
      return;
    }

    statusBox.innerHTML = `Build queued (#${started.runId}). <a href="${started.htmlUrl}" target="_blank" style="color:#93c5fd">Open Run</a>`;
    clearInterval(state.cloudPollTimer);
    state.cloudPollTimer = setInterval(async () => {
      try {
        const st = await apiJson(`/api/projects/${state.activeProject.id}/cloud-build/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ownerRepo, runId: started.runId, token }),
        });
        const stepNote = st.failedStep ? ` (failed at: ${st.failedStep})` : '';
        statusBox.innerHTML = `Status: <strong>${st.status}</strong>${st.conclusion ? ` (${st.conclusion}${stepNote})` : ''} — <a href="${st.htmlUrl}" target="_blank" style="color:#93c5fd">Logs</a>`;

        if (st.status === 'completed') {
          clearInterval(state.cloudPollTimer);
          if (st.conclusion === 'success' && st.artifactId) {
            const apkFileName = `${state.activeProject.config.appName || 'app'}.apk`;
            const triggerApkDownload = () =>
              downloadBinaryPost(
                `/api/projects/${state.activeProject.id}/cloud-build/download`,
                { ownerRepo, artifactId: st.artifactId, token },
                apkFileName
              );

            statusBox.innerHTML = '';
            const msg = document.createElement('div');
            msg.textContent = 'APK ready! Downloading directly from Web2APK Studio...';
            const dlBtn = document.createElement('button');
            dlBtn.type = 'button';
            dlBtn.className = 'btn btn-accent btn-block';
            dlBtn.style.marginTop = '8px';
            dlBtn.textContent = `Download ${apkFileName}`;
            dlBtn.onclick = () => triggerApkDownload().catch((err) => showToast(err.message));
            statusBox.append(msg, dlBtn);

            await triggerApkDownload();
            msg.textContent = 'Signed .APK ready & downloaded directly!';
            showToast('Cloud APK downloaded!');
          } else {
            showToast(`Cloud build finished: ${st.conclusion}${stepNote}`);
          }
        }
      } catch (err) {
        clearInterval(state.cloudPollTimer);
        statusBox.textContent = `Polling error: ${err.message}`;
      }
    }, 6000);
  } catch (err) {
    statusBox.textContent = `Error: ${err.message}`;
    showToast(err.message);
  }
}

function bindEvents() {
  // Sample buttons
  for (const btn of document.querySelectorAll('[data-sample]')) {
    btn.addEventListener('click', () => handleSample(btn.dataset.sample));
  }

  // Project dropdown
  $('projectSelect').addEventListener('change', (e) => {
    const chosen = state.projects.find((p) => p.id === e.target.value);
    if (chosen) {
      state.activeFilePath = null;
      renderActiveProject(chosen, true);
      if (chosen.analysis?.entryFile) openFileInEditor(chosen.analysis.entryFile);
    }
  });

  // Upload triggers
  $('btnUploadZip').onclick = () => $('inputZip').click();
  $('btnUploadFolder').onclick = () => $('inputFolder').click();
  $('btnUploadFiles').onclick = () => $('inputFiles').click();

  $('inputZip').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (file) await uploadZipFile(file).catch((err) => showToast(err.message));
    e.target.value = '';
  };

  $('inputFolder').onchange = async (e) => {
    const list = [...(e.target.files || [])];
    if (list.length) {
      const rootName = list[0].webkitRelativePath?.split('/')[0] || 'Folder Project';
      await uploadFileList(list, rootName).catch((err) => showToast(err.message));
    }
    e.target.value = '';
  };

  $('inputFiles').onchange = async (e) => {
    const list = [...(e.target.files || [])];
    if (list.length === 1 && list[0].name.toLowerCase().endsWith('.zip')) {
      await uploadZipFile(list[0]).catch((err) => showToast(err.message));
    } else if (list.length) {
      await uploadFileList(list, list[0].name.replace(/\.[^.]+$/, '')).catch((err) => showToast(err.message));
    }
    e.target.value = '';
  };

  // Drag & drop
  const dz = $('dropZone');
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', async (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');

    const dtFiles = [...(e.dataTransfer.files || [])];
    if (dtFiles.length === 1 && dtFiles[0].name.toLowerCase().endsWith('.zip')) {
      return uploadZipFile(dtFiles[0]).catch((err) => showToast(err.message));
    }

    const items = [...(e.dataTransfer.items || [])];
    const entries = items.map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
    if (entries.length > 0) {
      const collected = [];
      for (const entry of entries) {
        collected.push(...(await readDroppedEntry(entry)));
      }
      const name = entries[0]?.name?.replace(/\.[^.]+$/, '') || 'Dropped Project';
      return uploadFileList(collected, name).catch((err) => showToast(err.message));
    }

    if (dtFiles.length > 0) {
      return uploadFileList(dtFiles, 'Dropped Files').catch((err) => showToast(err.message));
    }
  });

  // Delete project
  $('btnDeleteProject').onclick = async () => {
    if (!state.activeProject) return;
    await apiJson(`/api/projects/${state.activeProject.id}`, { method: 'DELETE' });
    showToast('Project deleted');
    await refreshProjects();
  };

  // File editor
  $('btnSaveFile').onclick = saveCurrentFile;
  $('codeEditor').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentFile();
    }
  });

  // Device tabs
  for (const tab of document.querySelectorAll('.tab-btn')) {
    tab.addEventListener('click', () => {
      for (const t of document.querySelectorAll('.tab-btn')) t.classList.remove('active');
      tab.classList.add('active');
      const frame = $('deviceFrame');
      frame.className = `device-frame device-${tab.dataset.device}`;
    });
  }

  $('btnReloadPreview').onclick = () => loadPreviewIframe(false);
  $('btnSimulateLaunch').onclick = () => loadPreviewIframe(true);
  $('btnClearConsole').onclick = () => { $('consoleLog').innerHTML = ''; };

  // Console bridge from preview iframe
  window.addEventListener('message', (e) => {
    if (e.data && e.data.__studioConsole) {
      appendConsole(e.data.level || 'log', e.data.text || '');
    }
  });

  // Config inputs
  for (const el of $('configForm').querySelectorAll('input, select')) {
    if (el.id === 'inputIcon' || el.id === 'ghRepo' || el.id === 'ghBranch' || el.id === 'ghToken') continue;
    el.addEventListener('input', scheduleConfigSave);
    el.addEventListener('change', () => {
      scheduleConfigSave();
      if (el.id === 'cfgRuntimeMode') loadPreviewIframe(false);
    });
  }

  // App Icon Picker
  $('btnPickIcon').onclick = () => $('inputIcon').click();
  $('inputIcon').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!state.activeProject) {
      showToast('Load or upload a project first');
      return;
    }
    try {
      const iconDataUrls = await generateAndroidIconSizes(file);
      await persistConfig(iconDataUrls);
      showToast('App icon updated across all Android densities');
    } catch (err) {
      showToast(err.message);
    }
    e.target.value = '';
  };

  // Exports
  $('btnExportAndroidZip').onclick = async () => {
    if (!state.activeProject) return showToast('Load a project first');
    try {
      await persistConfig();
      await downloadBinaryPost(
        `/api/projects/${state.activeProject.id}/export/android`,
        { config: getFormConfig() },
        'android-project.zip'
      );
      showToast('Downloaded complete Android Gradle + Workflow (.zip)');
    } catch (err) {
      showToast(err.message);
    }
  };

  $('btnExportPhpServer').onclick = async () => {
    if (!state.activeProject) return showToast('Load a PHP project first');
    try {
      await downloadBinaryPost(
        `/api/projects/${state.activeProject.id}/export/php-server`,
        {},
        'php-server-bundle.zip'
      );
      showToast('Downloaded PHP Server Bundle (.zip)');
    } catch (err) {
      showToast(err.message);
    }
  };

  $('btnSaveCloudCreds').onclick = () => saveCloudCreds(false).catch((err) => showToast(err.message));
  $('btnClearCloudCreds').onclick = () => clearCloudCreds().catch((err) => showToast(err.message));
  $('btnCloudBuildApk').onclick = startCloudApkBuild;

  // Restore saved non-secret repo/branch fields
  $('ghRepo').value = localStorage.getItem('w2a_gh_repo') || '';
  $('ghBranch').value = localStorage.getItem('w2a_gh_branch') || 'main';
}

async function init() {
  bindEvents();
  try {
    const capRes = await apiJson('/api/capabilities');
    renderCapabilities(capRes.capabilities);
    await Promise.all([refreshProjects(), loadCloudSettings()]);
  } catch (err) {
    showToast(err.message);
  }
}

init();
