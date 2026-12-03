import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';

let cachedEsbuild = undefined;

async function getEsbuild() {
  if (cachedEsbuild !== undefined) return cachedEsbuild;
  try {
    const mod = await import('esbuild');
    cachedEsbuild = mod.default || mod;
  } catch {
    cachedEsbuild = null;
  }
  return cachedEsbuild;
}

const EXPR_PREFIX_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'yield',
  'await',
  'default',
  'else',
  'do',
]);

function isIdentStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

function skipWs(src, idx) {
  while (idx < src.length && /\s/.test(src[idx])) idx++;
  return idx;
}

function skipString(src, idx) {
  const quote = src[idx];
  idx++;
  while (idx < src.length) {
    if (src[idx] === '\\') {
      idx += 2;
      continue;
    }
    if (src[idx] === quote) return idx + 1;
    idx++;
  }
  return idx;
}

function skipTemplateLiteral(src, idx, onExpr) {
  idx++; // skip `
  let out = '`';
  while (idx < src.length) {
    if (src[idx] === '\\') {
      out += src.slice(idx, idx + 2);
      idx += 2;
      continue;
    }
    if (src[idx] === '`') {
      out += '`';
      return { end: idx + 1, text: out };
    }
    if (src[idx] === '$' && src[idx + 1] === '{') {
      const exprRes = transformRange(src, idx + 2, '}');
      out += '${' + exprRes.code + '}';
      idx = exprRes.end + 1;
      continue;
    }
    out += src[idx];
    idx++;
  }
  return { end: idx, text: out };
}

function looksLikeJsxStart(src, ltIdx, prevToken) {
  const canStartExpr =
    prevToken === '' ||
    prevToken === '(' ||
    prevToken === '[' ||
    prevToken === '{' ||
    prevToken === ',' ||
    prevToken === ':' ||
    prevToken === ';' ||
    prevToken === '?' ||
    prevToken === '=' ||
    prevToken === '=>' ||
    prevToken === '!' ||
    prevToken === '&&' ||
    prevToken === '||' ||
    prevToken === '??' ||
    prevToken === '...' ||
    EXPR_PREFIX_KEYWORDS.has(prevToken);

  if (!canStartExpr) return false;

  const next = src[ltIdx + 1];
  if (!next) return false;
  if (next === '>') return true; // Fragment <>
  if (!isIdentStart(next)) return false;

  // Reject TypeScript generic arrow params like `<T,>` or `<T extends Foo>`
  let p = ltIdx + 1;
  while (p < src.length && /[A-Za-z0-9_$.]/.test(src[p])) p++;
  const afterIdent = skipWs(src, p);
  if (src[afterIdent] === ',') return false;
  if (src.slice(afterIdent, afterIdent + 7) === 'extends' && /\s/.test(src[afterIdent + 7] || '')) {
    return false;
  }
  return true;
}

function cleanJsxText(raw) {
  if (!raw) return null;
  if (!raw.includes('\n')) {
    return raw;
  }
  const lines = raw.split('\n');
  const cleaned = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (i > 0) line = line.replace(/^\s+/, '');
    if (i < lines.length - 1) line = line.replace(/\s+$/, '');
    if (line.length > 0) cleaned.push(line);
  }
  if (cleaned.length === 0) return null;
  return cleaned.join(' ');
}

function parseTagName(src, idx) {
  let end = idx;
  while (end < src.length && /[A-Za-z0-9_$.-]/.test(src[end])) end++;
  return { name: src.slice(idx, end), end };
}

function buildPropsExpr(props) {
  if (props.length === 0) return 'null';
  const hasSpread = props.some((p) => p.spread);
  if (!hasSpread) {
    const entries = props.map((p) => `${JSON.stringify(p.key)}: ${p.value}`);
    return `{ ${entries.join(', ')} }`;
  }
  const parts = [];
  let batch = [];
  const flushBatch = () => {
    if (batch.length > 0) {
      parts.push(`{ ${batch.map((p) => `${JSON.stringify(p.key)}: ${p.value}`).join(', ')} }`);
      batch = [];
    }
  };
  for (const prop of props) {
    if (prop.spread) {
      flushBatch();
      parts.push(prop.value);
    } else {
      batch.push(prop);
    }
  }
  flushBatch();
  return `Object.assign({}, ${parts.join(', ')})`;
}

function parseJsxElement(src, ltIdx) {
  let idx = ltIdx + 1;
  let isFragment = false;
  let tagName = '';

  if (src[idx] === '>') {
    isFragment = true;
    idx++;
  } else {
    const parsed = parseTagName(src, idx);
    tagName = parsed.name;
    idx = parsed.end;
  }

  const props = [];
  let selfClosing = false;

  if (!isFragment) {
    while (idx < src.length) {
      idx = skipWs(src, idx);
      if (src[idx] === '/' && src[idx + 1] === '>') {
        selfClosing = true;
        idx += 2;
        break;
      }
      if (src[idx] === '>') {
        idx++;
        break;
      }
      if (src[idx] === '{') {
        const expr = transformRange(src, idx + 1, '}');
        const trimmed = expr.code.trim();
        if (trimmed.startsWith('...')) {
          props.push({ spread: true, value: trimmed.slice(3).trim() });
        }
        idx = expr.end + 1;
        continue;
      }
      let keyEnd = idx;
      while (keyEnd < src.length && /[A-Za-z0-9_$-]/.test(src[keyEnd])) keyEnd++;
      if (keyEnd === idx) {
        throw new Error(`Invalid JSX attribute near index ${idx}`);
      }
      const key = src.slice(idx, keyEnd);
      idx = skipWs(src, keyEnd);

      if (src[idx] !== '=') {
        props.push({ key, value: 'true' });
        continue;
      }

      idx = skipWs(src, idx + 1);
      if (src[idx] === '"' || src[idx] === "'") {
        const strEnd = skipString(src, idx);
        const rawStr = src.slice(idx + 1, strEnd - 1);
        props.push({ key, value: JSON.stringify(rawStr) });
        idx = strEnd;
      } else if (src[idx] === '{') {
        const expr = transformRange(src, idx + 1, '}');
        props.push({ key, value: expr.code.trim() || 'undefined' });
        idx = expr.end + 1;
      } else {
        throw new Error(`Expected JSX attribute value for "${key}" near index ${idx}`);
      }
    }
  }

  const children = [];
  if (!selfClosing) {
    let textStart = idx;
    const flushText = (endIdx) => {
      if (endIdx > textStart) {
        const cleaned = cleanJsxText(src.slice(textStart, endIdx));
        if (cleaned !== null) {
          children.push(JSON.stringify(cleaned));
        }
      }
    };

    while (idx < src.length) {
      if (src[idx] === '<' && src[idx + 1] === '/') {
        flushText(idx);
        idx += 2;
        if (isFragment) {
          idx = skipWs(src, idx);
          if (src[idx] !== '>') throw new Error('Unclosed JSX fragment </>');
          idx++;
        } else {
          const closeParsed = parseTagName(src, idx);
          idx = skipWs(src, closeParsed.end);
          if (src[idx] !== '>') throw new Error(`Expected '>' in closing tag </${closeParsed.name}>`);
          idx++;
        }
        break;
      }

      if (src[idx] === '<') {
        flushText(idx);
        const childEl = parseJsxElement(src, idx);
        children.push(childEl.code);
        idx = childEl.end;
        textStart = idx;
        continue;
      }

      if (src[idx] === '{') {
        flushText(idx);
        const expr = transformRange(src, idx + 1, '}');
        const trimmed = expr.code.trim();
        // Ignore JSX comments {/* ... */}
        if (trimmed && !/^\/\*[\s\S]*\*\/$/.test(trimmed)) {
          children.push(trimmed);
        }
        idx = expr.end + 1;
        textStart = idx;
        continue;
      }

      idx++;
    }
  }

  let tagExpr;
  if (isFragment) {
    tagExpr = 'React.Fragment';
  } else if (/^[a-z]/.test(tagName) && !tagName.includes('.')) {
    tagExpr = JSON.stringify(tagName);
  } else {
    tagExpr = tagName;
  }

  const propsExpr = buildPropsExpr(props);
  const args = [tagExpr, propsExpr, ...children];
  return {
    code: `React.createElement(${args.join(', ')})`,
    end: idx,
  };
}

function transformRange(src, startIdx, stopChar = null) {
  let out = '';
  let idx = startIdx;
  let braceDepth = 0;
  let prevToken = '';
  let usedJsx = false;

  while (idx < src.length) {
    const ch = src[idx];

    if (stopChar && braceDepth === 0 && ch === stopChar) {
      return { code: out, end: idx, usedJsx };
    }

    // Whitespace
    if (/\s/.test(ch)) {
      out += ch;
      idx++;
      continue;
    }

    // Comments
    if (ch === '/' && src[idx + 1] === '/') {
      const nl = src.indexOf('\n', idx + 2);
      const end = nl === -1 ? src.length : nl;
      out += src.slice(idx, end);
      idx = end;
      continue;
    }
    if (ch === '/' && src[idx + 1] === '*') {
      const endComment = src.indexOf('*/', idx + 2);
      const end = endComment === -1 ? src.length : endComment + 2;
      out += src.slice(idx, end);
      idx = end;
      continue;
    }

    // Strings & Templates
    if (ch === '"' || ch === "'") {
      const end = skipString(src, idx);
      out += src.slice(idx, end);
      idx = end;
      prevToken = 'literal';
      continue;
    }
    if (ch === '`') {
      const res = skipTemplateLiteral(src, idx);
      out += res.text;
      idx = res.end;
      prevToken = 'literal';
      continue;
    }

    // Regex literal heuristic
    const canBeRegex =
      prevToken === '' ||
      prevToken === '(' ||
      prevToken === '[' ||
      prevToken === '{' ||
      prevToken === ',' ||
      prevToken === ':' ||
      prevToken === ';' ||
      prevToken === '?' ||
      prevToken === '=' ||
      prevToken === '=>' ||
      prevToken === '!' ||
      prevToken === '&&' ||
      prevToken === '||' ||
      EXPR_PREFIX_KEYWORDS.has(prevToken);

    if (ch === '/' && canBeRegex && src[idx + 1] !== '/' && src[idx + 1] !== '*') {
      let r = idx + 1;
      let inClass = false;
      while (r < src.length) {
        if (src[r] === '\\') {
          r += 2;
          continue;
        }
        if (src[r] === '[') inClass = true;
        else if (src[r] === ']') inClass = false;
        else if (src[r] === '/' && !inClass) {
          r++;
          while (r < src.length && /[a-z]/i.test(src[r])) r++;
          break;
        } else if (src[r] === '\n') {
          break;
        }
        r++;
      }
      out += src.slice(idx, r);
      idx = r;
      prevToken = 'regex';
      continue;
    }

    // Potential JSX
    if (ch === '<' && looksLikeJsxStart(src, idx, prevToken)) {
      const parsed = parseJsxElement(src, idx);
      out += parsed.code;
      idx = parsed.end;
      prevToken = ')';
      usedJsx = true;
      continue;
    }

    // Identifiers / keywords
    if (isIdentStart(ch)) {
      let end = idx + 1;
      while (end < src.length && isIdentPart(src[end])) end++;
      const ident = src.slice(idx, end);
      out += ident;
      idx = end;
      prevToken = ident;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let end = idx + 1;
      while (end < src.length && /[0-9a-fA-FxXoObB_.]/.test(src[end])) end++;
      out += src.slice(idx, end);
      idx = end;
      prevToken = 'number';
      continue;
    }

    // Multi-char operators
    const three = src.slice(idx, idx + 3);
    const two = src.slice(idx, idx + 2);
    if (three === '...' || three === '===' || three === '!==' || three === '>>>') {
      out += three;
      idx += 3;
      prevToken = three;
      continue;
    }
    if (two === '=>' || two === '&&' || two === '||' || two === '??' || two === '==' || two === '!=') {
      out += two;
      idx += 2;
      prevToken = two;
      continue;
    }

    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);

    out += ch;
    idx++;
    prevToken = ch;
  }

  return { code: out, end: idx, usedJsx };
}

function rewriteCssAndScriptImports(jsCode, availableFilesSet, currentRelPath, rewriteExtToJs = false) {
  const currentDir = path.posix.dirname(currentRelPath);

  return jsCode.replace(
    /import\s+(?:([^'"\n;]+?)\s+from\s+)?(['"])([^'"]+)\2\s*;?/g,
    (full, bindings, quote, specifier) => {
      if (specifier.endsWith('.css')) {
        return `(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(${JSON.stringify(specifier)}, import.meta.url).href; document.head.appendChild(l); })();`;
      }
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        const resolved = path.posix.normalize(path.posix.join(currentDir, specifier));
        let targetSpec = specifier;
        if (!path.posix.extname(resolved) && availableFilesSet) {
          for (const ext of ['.tsx', '.ts', '.jsx', '.js', '.mjs']) {
            if (availableFilesSet.has(resolved + ext)) {
              targetSpec = specifier + (rewriteExtToJs ? '.js' : ext);
              break;
            }
          }
        } else if (rewriteExtToJs && /\.(tsx|ts|jsx)$/i.test(specifier)) {
          targetSpec = specifier.replace(/\.(tsx|ts|jsx)$/i, '.js');
        }
        return bindings
          ? `import ${bindings} from ${quote}${targetSpec}${quote};`
          : `import ${quote}${targetSpec}${quote};`;
      }
      return full;
    }
  );
}

/**
 * Transpile TSX/JSX/TS source code into browser-ready ESM JavaScript.
 * Uses esbuild if installed, otherwise uses built-in JSX + Node 26 TS stripping.
 */
export async function transpileModuleSource(source, filePath, options = {}) {
  const { availableFilesSet = null, rewriteExtToJs = false } = options;
  const ext = path.extname(filePath).toLowerCase();
  const esbuild = await getEsbuild();

  let jsCode;
  if (esbuild) {
    const loader = ext === '.tsx' ? 'tsx' : ext === '.jsx' ? 'jsx' : ext === '.ts' ? 'ts' : 'js';
    const result = await esbuild.transform(source, {
      loader,
      jsx: 'transform',
      format: 'esm',
      target: 'es2022',
    });
    jsCode = result.code;
  } else {
    let working = source;
    let usedJsx = false;

    if (ext === '.tsx' || ext === '.jsx') {
      const jsxResult = transformRange(working, 0, null);
      working = jsxResult.code;
      usedJsx = jsxResult.usedJsx;
    }

    if (ext === '.ts' || ext === '.tsx') {
      working = stripTypeScriptTypes(working, { mode: 'strip' });
    }

    if (usedJsx && !/\bimport\s+(?:\*\s+as\s+)?React\b/.test(working)) {
      working = `import React from 'react';\n${working}`;
    }
    jsCode = working;
  }

  return rewriteCssAndScriptImports(jsCode, availableFilesSet, filePath.split(path.sep).join('/'), rewriteExtToJs);
}

/**
 * Generate an HTML5 shell that loads a TSX/JSX/TS/JS entry file in the browser,
 * supporting online esm.sh React (default when online) or local offline React shim.
 */
export function buildModuleWrapperHtml({ entryUrl, title = 'App Preview', runtimeMode = 'auto', shimUrl = '/__studio/react-shim.js' }) {
  const importMap =
    runtimeMode === 'offline'
      ? {
          imports: {
            react: shimUrl,
            'react-dom': shimUrl,
            'react-dom/client': shimUrl,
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

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <script type="importmap">${JSON.stringify(importMap)}</script>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; }
    #__studio-error { display: none; padding: 16px; background: #2b1114; color: #ffb4b4; font-family: monospace; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="app"></div>
  <pre id="__studio-error"></pre>
  <script type="module">
    const errBox = document.getElementById('__studio-error');
    const showErr = (err) => {
      errBox.style.display = 'block';
      errBox.textContent = (err && err.stack) ? err.stack : String(err);
    };
    window.addEventListener('error', (e) => showErr(e.error || e.message));
    window.addEventListener('unhandledrejection', (e) => showErr(e.reason));

    try {
      const React = await import('react');
      const ReactDOM = await import('react-dom/client');
      const mod = await import(${JSON.stringify(entryUrl)});
      const rootEl = document.getElementById('root');
      if (rootEl && rootEl.childElementCount === 0 && mod) {
        const Component = mod.default || mod.App || Object.values(mod).find((v) => typeof v === 'function');
        if (Component) {
          ReactDOM.createRoot(rootEl).render(React.createElement(Component, null));
        }
      }
    } catch (err) {
      if (${JSON.stringify(runtimeMode)} === 'auto' && !location.search.includes('runtime=offline')) {
        const url = new URL(location.href);
        url.searchParams.set('runtime', 'offline');
        location.replace(url.toString());
      } else {
        showErr(err);
      }
    }
  </script>
</body>
</html>`;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
