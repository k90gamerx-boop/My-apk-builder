import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const EXTRACT_PY = `
import os, sys, zipfile, shutil

zip_path, dest_dir = sys.argv[1], sys.argv[2]
os.makedirs(dest_dir, exist_ok=True)
dest_real = os.path.realpath(dest_dir)

with zipfile.ZipFile(zip_path, 'r') as zf:
    members = zf.infolist()
    for info in members:
        name = info.filename.replace('\\\\', '/')
        if not name or name.startswith('/') or '..' in name.split('/'):
            continue
        if name.startswith('__MACOSX/'):
            continue
        target = os.path.realpath(os.path.join(dest_real, name))
        if target != dest_real and not target.startswith(dest_real + os.sep):
            continue
        if info.is_dir():
            os.makedirs(target, exist_ok=True)
        else:
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with zf.open(info, 'r') as src, open(target, 'wb') as out:
                shutil.copyfileobj(src, out)

entries = [e for e in os.listdir(dest_real) if e != '__MACOSX']
if len(entries) == 1:
    single = os.path.join(dest_real, entries[0])
    if os.path.isdir(single):
        for item in os.listdir(single):
            shutil.move(os.path.join(single, item), os.path.join(dest_real, item))
        os.rmdir(single)
`;

const CREATE_PY = `
import os, sys, zipfile

src_dir, zip_path = sys.argv[1], sys.argv[2]
os.makedirs(os.path.dirname(os.path.abspath(zip_path)), exist_ok=True)

with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs.sort()
        files.sort()
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src_dir)
            zf.write(full, rel)
`;

/**
 * Safely extract a ZIP archive into destDir, guarding against path traversal
 * and flattening a single top-level wrapper folder when present.
 */
export async function extractZipSafe(zipBufferOrPath, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  let tempZip = null;
  let zipPath = zipBufferOrPath;

  if (Buffer.isBuffer(zipBufferOrPath)) {
    tempZip = path.join(path.dirname(destDir), `.upload-${Date.now()}-${Math.random().toString(16).slice(2)}.zip`);
    await fs.writeFile(tempZip, zipBufferOrPath);
    zipPath = tempZip;
  }

  try {
    await execFileAsync('python3', ['-c', EXTRACT_PY, zipPath, destDir], {
      maxBuffer: 20 * 1024 * 1024,
    });
  } finally {
    if (tempZip) {
      await fs.rm(tempZip, { force: true });
    }
  }
}

/**
 * Create a ZIP archive from sourceDir at destZipPath and return its Buffer.
 */
export async function createZipFromDir(sourceDir, destZipPath) {
  await execFileAsync('python3', ['-c', CREATE_PY, sourceDir, destZipPath], {
    maxBuffer: 20 * 1024 * 1024,
  });
  return fs.readFile(destZipPath);
}

/**
 * Recursively list relative file paths inside a directory.
 */
export async function listFilesRecursive(rootDir, currentDir = rootDir) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '__MACOSX') {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await listFilesRecursive(rootDir, fullPath);
      results.push(...nested);
    } else if (entry.isFile()) {
      const stat = await fs.stat(fullPath);
      results.push({
        path: path.relative(rootDir, fullPath).split(path.sep).join('/'),
        size: stat.size,
      });
    }
  }

  results.sort((a, b) => a.path.localeCompare(b.path));
  return results;
}
