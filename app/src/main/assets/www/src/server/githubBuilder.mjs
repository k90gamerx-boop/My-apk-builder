import { promises as fs } from 'node:fs';
import path from 'node:path';
import { extractZipSafe, listFilesRecursive } from './zipUtils.mjs';

async function ghFetch(endpoint, token, options = {}) {
  const url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Web2APK-Studio',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API ${res.status} (${endpoint}): ${text.slice(0, 300)}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res;
}

/**
 * Push a generated Android Gradle project directory to a GitHub repository
 * via the Git Data API and trigger the build-apk.yml workflow.
 */
export async function pushAndroidProjectAndTriggerBuild({
  androidDir,
  ownerRepo,
  branch = 'main',
  token,
  commitMessage = 'Build APK from Web2APK Studio',
}) {
  const [owner, repo] = String(ownerRepo || '').split('/').map((s) => s.trim());
  if (!owner || !repo) {
    throw new Error('Repository must be formatted as owner/repo');
  }
  if (!token) {
    throw new Error('GitHub Personal Access Token is required');
  }

  let baseSha = null;
  let refExists = true;
  try {
    const refData = await ghFetch(`/repos/${owner}/${repo}/git/ref/heads/${branch}`, token);
    baseSha = refData.object.sha;
  } catch {
    refExists = false;
    // If repository is completely empty, bootstrap README.md via Contents API so Git Data API works
    try {
      const branches = await ghFetch(`/repos/${owner}/${repo}/branches?per_page=1`, token);
      if (Array.isArray(branches) && branches.length === 0) {
        const initRes = await ghFetch(`/repos/${owner}/${repo}/contents/README.md`, token, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'Initialize repository',
            content: Buffer.from('# Web2APK Studio Builder\n').toString('base64'),
            branch,
          }),
        });
        baseSha = initRes.commit?.sha || null;
        refExists = Boolean(baseSha);
      }
    } catch {}
  }

  const files = await listFilesRecursive(androidDir);
  const treeItems = [];

  for (const file of files) {
    const buf = await fs.readFile(path.join(androidDir, file.path));
    const blob = await ghFetch(`/repos/${owner}/${repo}/git/blobs`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: buf.toString('base64'),
        encoding: 'base64',
      }),
    });
    treeItems.push({
      path: file.path,
      mode: '100644',
      type: 'blob',
      sha: blob.sha,
    });
  }

  const tree = await ghFetch(`/repos/${owner}/${repo}/git/trees`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tree: treeItems }),
  });

  const commit = await ghFetch(`/repos/${owner}/${repo}/git/commits`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: commitMessage,
      tree: tree.sha,
      parents: baseSha ? [baseSha] : [],
    }),
  });

  if (refExists) {
    await ghFetch(`/repos/${owner}/${repo}/git/refs/heads/${branch}`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sha: commit.sha, force: true }),
    });
  } else {
    await ghFetch(`/repos/${owner}/${repo}/git/refs`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let latestRun = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(1500);
    const runsData = await ghFetch(
      `/repos/${owner}/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=5`,
      token
    );
    latestRun = runsData.workflow_runs?.find((r) => r.head_sha === commit.sha) || null;
    if (latestRun) break;
    if (attempt === 1) {
      // Fallback dispatch if push branch didn't trigger automatically
      try {
        await ghFetch(`/repos/${owner}/${repo}/actions/workflows/build-apk.yml/dispatches`, token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: branch }),
        });
      } catch {}
    }
  }

  return {
    owner,
    repo,
    branch,
    commitSha: commit.sha,
    runId: latestRun?.id || null,
    htmlUrl: latestRun?.html_url || `https://github.com/${owner}/${repo}/actions`,
    status: latestRun?.status || 'queued',
  };
}

export async function getCloudBuildStatus({ ownerRepo, runId, token }) {
  const [owner, repo] = String(ownerRepo || '').split('/').map((s) => s.trim());
  const run = await ghFetch(`/repos/${owner}/${repo}/actions/runs/${runId}`, token);
  let artifact = null;
  let failedStep = null;

  if (run.status === 'completed' && run.conclusion === 'success') {
    const arts = await ghFetch(`/repos/${owner}/${repo}/actions/runs/${runId}/artifacts`, token);
    artifact = arts.artifacts?.find((a) => a.name.endsWith('-apk') || a.name.includes('apk')) || arts.artifacts?.[0] || null;
  } else if (run.status === 'completed' && run.conclusion === 'failure') {
    try {
      const jobsRes = await ghFetch(`/repos/${owner}/${repo}/actions/runs/${runId}/jobs`, token);
      for (const job of jobsRes.jobs || []) {
        const bad = (job.steps || []).find((s) => s.conclusion === 'failure');
        if (bad) {
          failedStep = bad.name;
          break;
        }
      }
    } catch {}
  }

  return {
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    htmlUrl: run.html_url,
    artifactId: artifact?.id || null,
    artifactName: artifact?.name || null,
    failedStep,
  };
}

export async function downloadCloudApkArtifact({ ownerRepo, artifactId, token, tempExtractDir }) {
  const [owner, repo] = String(ownerRepo || '').split('/').map((s) => s.trim());
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/artifacts/${artifactId}/zip`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Web2APK-Studio',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to download artifact ZIP: HTTP ${res.status}`);
  }
  const zipBuf = Buffer.from(await res.arrayBuffer());
  await fs.rm(tempExtractDir, { recursive: true, force: true });
  await extractZipSafe(zipBuf, tempExtractDir);

  const extracted = await listFilesRecursive(tempExtractDir);
  const apkEntry = extracted.find((f) => f.path.toLowerCase().endsWith('.apk'));
  if (!apkEntry) {
    throw new Error('No .apk file found inside GitHub Actions artifact');
  }
  const apkPath = path.join(tempExtractDir, apkEntry.path);
  return {
    fileName: path.basename(apkEntry.path),
    buffer: await fs.readFile(apkPath),
  };
}
