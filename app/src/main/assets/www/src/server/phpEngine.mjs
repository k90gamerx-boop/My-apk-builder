import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForPort(port, timeoutMs = 4000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const sock = net.connect(port, '127.0.0.1');
      sock.once('connect', () => {
        sock.destroy();
        resolve();
      });
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for PHP server on port ${port}`));
        } else {
          setTimeout(attempt, 80);
        }
      });
    };
    attempt();
  });
}

/**
 * Manages live PHP preview servers (native `php -S` when available,
 * or a transparent basic evaluator fallback when `php` is not installed).
 */
export class PhpPreviewManager {
  constructor() {
    this.servers = new Map();
  }

  async ensureNativeServer(projectId, projectDir) {
    const existing = this.servers.get(projectId);
    if (existing && existing.projectDir === projectDir && !existing.proc.killed) {
      return existing.port;
    }
    this.stopServer(projectId);

    const port = await getFreePort();
    const proc = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', projectDir], {
      stdio: 'ignore',
      detached: false,
    });

    proc.on('exit', () => {
      const cur = this.servers.get(projectId);
      if (cur && cur.proc === proc) {
        this.servers.delete(projectId);
      }
    });

    this.servers.set(projectId, { port, proc, projectDir });
    await waitForPort(port);
    return port;
  }

  stopServer(projectId) {
    const existing = this.servers.get(projectId);
    if (existing) {
      try {
        existing.proc.kill('SIGTERM');
      } catch {}
      this.servers.delete(projectId);
    }
  }

  stopAll() {
    for (const id of this.servers.keys()) {
      this.stopServer(id);
    }
  }

  async proxyNativePhp(projectId, projectDir, relUrl, req, res, rawBody) {
    const port = await this.ensureNativeServer(projectId, projectDir);
    return new Promise((resolve, reject) => {
      const headers = { ...req.headers, host: `127.0.0.1:${port}` };
      if (rawBody) {
        headers['content-length'] = String(rawBody.length);
      }
      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: relUrl,
          method: req.method,
          headers,
        },
        (proxyRes) => {
          const outHeaders = { ...proxyRes.headers, 'x-php-engine': 'native-php-cli' };
          res.writeHead(proxyRes.statusCode || 200, outHeaders);
          proxyRes.pipe(res);
          proxyRes.on('end', resolve);
        }
      );
      proxyReq.on('error', reject);
      if (rawBody && rawBody.length > 0) proxyReq.write(rawBody);
      proxyReq.end();
    });
  }
}

function splitPhpArgs(argText) {
  const args = [];
  let cur = '';
  let depth = 0;
  let quote = null;

  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    if (quote) {
      cur += ch;
      if (ch === '\\') {
        cur += argText[++i] || '';
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      cur += ch;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      if (cur.trim()) args.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function parsePhpLiteralArray(inner, env) {
  const items = splitPhpArgs(inner);
  let isAssoc = false;
  for (const item of items) {
    if (item.includes('=>')) {
      isAssoc = true;
      break;
    }
  }
  if (!isAssoc) {
    return items.map((item) => evalPhpExpr(item, env));
  }
  const obj = {};
  let autoIdx = 0;
  for (const item of items) {
    const arrowIdx = item.indexOf('=>');
    if (arrowIdx !== -1) {
      const k = evalPhpExpr(item.slice(0, arrowIdx).trim(), env);
      const v = evalPhpExpr(item.slice(arrowIdx + 2).trim(), env);
      obj[String(k)] = v;
    } else {
      obj[String(autoIdx++)] = evalPhpExpr(item, env);
    }
  }
  return obj;
}

function resolvePhpVar(expr, env) {
  const m = expr.match(/^\$([A-Za-z_]\w*)((?:\[[^\]]+\])*)$/);
  if (!m) return { found: false, value: undefined };
  let val = env.vars[m[1]];
  if (m[2]) {
    const keys = [...m[2].matchAll(/\[([^\]]+)\]/g)].map((k) => evalPhpExpr(k[1], env));
    for (const key of keys) {
      if (val == null || typeof val !== 'object') {
        return { found: true, value: undefined };
      }
      val = val[key];
    }
  }
  return { found: true, value: val };
}

function assignPhpVar(target, value, env) {
  const m = target.trim().match(/^\$([A-Za-z_]\w*)((?:\[[^\]]*\])*)$/);
  if (!m) return;
  const baseName = m[1];
  if (!m[2]) {
    env.vars[baseName] = value;
    return;
  }
  const brackets = [...m[2].matchAll(/\[([^\]]*)\]/g)].map((k) => k[1].trim());
  if (!env.vars[baseName] || typeof env.vars[baseName] !== 'object') {
    env.vars[baseName] = brackets[0] === '' ? [] : {};
  }
  let cur = env.vars[baseName];
  for (let i = 0; i < brackets.length - 1; i++) {
    const key = evalPhpExpr(brackets[i], env);
    if (!cur[key] || typeof cur[key] !== 'object') cur[key] = {};
    cur = cur[key];
  }
  const last = brackets[brackets.length - 1];
  if (last === '' && Array.isArray(cur)) {
    cur.push(value);
  } else {
    cur[evalPhpExpr(last, env)] = value;
  }
}

function interpolatePhpString(str, env) {
  return str.replace(/\$([A-Za-z_]\w*)(?:\[['"]?([^'"\]]+)['"]?\])?/g, (_, name, key) => {
    const base = env.vars[name];
    const resolved = key !== undefined && base && typeof base === 'object' ? base[key] : base;
    return resolved === undefined || resolved === null ? '' : String(resolved);
  });
}

function isSingleQuotedSpan(expr, quoteChar) {
  if (!expr.startsWith(quoteChar) || !expr.endsWith(quoteChar) || expr.length < 2) return false;
  for (let i = 1; i < expr.length; i++) {
    if (expr[i] === '\\') {
      i++;
      continue;
    }
    if (expr[i] === quoteChar) {
      return i === expr.length - 1;
    }
  }
  return false;
}

function wrapsBalanced(expr, openCh, closeCh) {
  if (!expr.startsWith(openCh) || !expr.endsWith(closeCh)) return false;
  let depth = 0;
  let quote = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) return i === expr.length - 1;
    }
  }
  return false;
}

function evalPhpExpr(rawExpr, env) {
  const expr = rawExpr.trim();
  if (!expr) return '';
  if (expr === 'true' || expr === 'TRUE') return true;
  if (expr === 'false' || expr === 'FALSE') return false;
  if (expr === 'null' || expr === 'NULL') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(expr)) return Number(expr);

  // Parenthesized expression
  if (wrapsBalanced(expr, '(', ')')) {
    return evalPhpExpr(expr.slice(1, -1), env);
  }

  // Single-quoted string
  if (isSingleQuotedSpan(expr, "'")) {
    return expr.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
  // Double-quoted string
  if (isSingleQuotedSpan(expr, '"')) {
    const unescaped = expr
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    return interpolatePhpString(unescaped, env);
  }

  // Short array [...]
  if (wrapsBalanced(expr, '[', ']')) {
    return parsePhpLiteralArray(expr.slice(1, -1), env);
  }

  // array(...)
  const arrMatch = expr.match(/^array\s*(\([\s\S]*\))$/i);
  if (arrMatch && wrapsBalanced(arrMatch[1], '(', ')')) {
    return parsePhpLiteralArray(arrMatch[1].slice(1, -1), env);
  }

  // Null coalescing ??
  const nullCoal = splitTopLevelOps(expr, ['??']);
  if (nullCoal) {
    const left = evalPhpExpr(nullCoal.left, env);
    return left !== undefined && left !== null ? left : evalPhpExpr(nullCoal.right, env);
  }

  // Ternary a ? b : c
  const tern = splitTopLevelTernary(expr);
  if (tern) {
    return evalPhpExpr(tern[0], env) ? evalPhpExpr(tern[1], env) : evalPhpExpr(tern[2], env);
  }

  // Logical & Comparison & Arithmetic / Concatenation tiers (lowest precedence first)
  const opTiers = [
    ['||'],
    ['&&'],
    ['===', '!==', '==', '!='],
    ['>=', '<=', '>', '<'],
    ['.', '+', '-'],
    ['*', '/'],
  ];

  for (const tier of opTiers) {
    const found = splitTopLevelOps(expr, tier);
    if (found) {
      const { op, left, right } = found;
      if (op === '||') return Boolean(evalPhpExpr(left, env) || evalPhpExpr(right, env));
      if (op === '&&') return Boolean(evalPhpExpr(left, env) && evalPhpExpr(right, env));
      const a = evalPhpExpr(left, env);
      const b = evalPhpExpr(right, env);
      switch (op) {
        case '===': return a === b;
        case '!==': return a !== b;
        case '==': return a == b; // eslint-disable-line eqeqeq
        case '!=': return a != b; // eslint-disable-line eqeqeq
        case '>=': return Number(a) >= Number(b);
        case '<=': return Number(a) <= Number(b);
        case '>': return Number(a) > Number(b);
        case '<': return Number(a) < Number(b);
        case '.': return String(a ?? '') + String(b ?? '');
        case '+': return Number(a || 0) + Number(b || 0);
        case '-': return Number(a || 0) - Number(b || 0);
        case '*': return Number(a || 0) * Number(b || 0);
        case '/': return Number(b) === 0 ? 0 : Number(a || 0) / Number(b);
      }
    }
  }

  if (expr.startsWith('!')) {
    return !evalPhpExpr(expr.slice(1), env);
  }

  // Variable
  const varRes = resolvePhpVar(expr, env);
  if (varRes.found) return varRes.value;

  // Function call
  const fnMatch = expr.match(/^([A-Za-z_]\w*)\s*(\([\s\S]*\))$/);
  if (fnMatch && wrapsBalanced(fnMatch[2], '(', ')')) {
    const fnName = fnMatch[1].toLowerCase();
    const rawArgs = splitPhpArgs(fnMatch[2].slice(1, -1));
    if (fnName === 'isset') {
      return rawArgs.every((arg) => {
        const v = resolvePhpVar(arg.trim(), env);
        return v.found && v.value !== undefined && v.value !== null;
      });
    }
    if (fnName === 'empty') {
      const val = evalPhpExpr(rawArgs[0] || '', env);
      return !val || (Array.isArray(val) && val.length === 0) || (typeof val === 'object' && Object.keys(val).length === 0);
    }
    const args = rawArgs.map((a) => evalPhpExpr(a, env));
    return callBuiltinPhpFn(fnName, args, env);
  }

  return expr;
}

function splitTopLevelOps(expr, ops) {
  const sortedOps = [...ops].sort((a, b) => b.length - a.length);
  let depth = 0;
  let quote = null;
  let lastMatch = null;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0) continue;

    for (const op of sortedOps) {
      if (!expr.startsWith(op, i)) continue;
      if (op === '.' && /\d/.test(expr[i - 1] || '') && /\d/.test(expr[i + 1] || '')) continue;
      if ((op === '>' || op === '<') && (expr[i + 1] === '=' || expr[i - 1] === '=')) continue;
      if ((op === '-' || op === '+') && i === 0) continue;

      const left = expr.slice(0, i).trim();
      const right = expr.slice(i + op.length).trim();
      if (left && right) {
        lastMatch = { op, left, right };
        i += op.length - 1;
        break;
      }
    }
  }
  return lastMatch;
}

function splitTopLevelTernary(expr) {
  let depth = 0;
  let quote = null;
  let qIdx = -1;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && ch === '?' && expr[i + 1] !== '?' && expr[i - 1] !== '?') {
      qIdx = i;
      break;
    }
  }
  if (qIdx === -1) return null;
  depth = 0;
  quote = null;
  for (let i = qIdx + 1; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && ch === ':') {
      return [expr.slice(0, qIdx).trim(), expr.slice(qIdx + 1, i).trim(), expr.slice(i + 1).trim()];
    }
  }
  return null;
}

function callBuiltinPhpFn(name, args) {
  switch (name) {
    case 'date': {
      const fmt = String(args[0] || 'Y-m-d H:i:s');
      const d = args[1] ? new Date(Number(args[1]) * 1000) : new Date();
      const pad = (n) => String(n).padStart(2, '0');
      return fmt
        .replace(/Y/g, String(d.getFullYear()))
        .replace(/m/g, pad(d.getMonth() + 1))
        .replace(/d/g, pad(d.getDate()))
        .replace(/H/g, pad(d.getHours()))
        .replace(/i/g, pad(d.getMinutes()))
        .replace(/s/g, pad(d.getSeconds()));
    }
    case 'htmlspecialchars':
      return String(args[0] ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    case 'strlen': return String(args[0] ?? '').length;
    case 'strtoupper': return String(args[0] ?? '').toUpperCase();
    case 'strtolower': return String(args[0] ?? '').toLowerCase();
    case 'trim': return String(args[0] ?? '').trim();
    case 'count':
      return Array.isArray(args[0]) ? args[0].length : args[0] && typeof args[0] === 'object' ? Object.keys(args[0]).length : 0;
    case 'explode': return String(args[1] ?? '').split(String(args[0] ?? ','));
    case 'implode': return Array.isArray(args[1]) ? args[1].join(String(args[0] ?? '')) : '';
    case 'json_encode': return JSON.stringify(args[0] ?? null);
    case 'json_decode':
      try { return JSON.parse(String(args[0] ?? 'null')); } catch { return null; }
    case 'intval': return parseInt(args[0] ?? 0, 10) || 0;
    case 'floatval': return parseFloat(args[0] ?? 0) || 0;
    case 'number_format': return Number(args[0] || 0).toFixed(Number(args[1] || 0));
    case 'phpversion': return '8.x-studio-fallback';
    case 'time': return Math.floor(Date.now() / 1000);
    case 'str_replace': return String(args[2] ?? '').split(String(args[0] ?? '')).join(String(args[1] ?? ''));
    default: return '';
  }
}

function splitPhpStatements(code) {
  const stmts = [];
  let i = 0;
  let start = 0;
  let quote = null;
  let parenDepth = 0;
  let braceDepth = 0;

  while (i < code.length) {
    const ch = code[i];
    if (quote) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }
    if (ch === '#') {
      const nl = code.indexOf('\n', i + 1);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i++;
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      if (braceDepth === 0 && parenDepth === 0) {
        const chunk = code.slice(start, i + 1).trim();
        if (chunk) stmts.push(chunk);
        start = i + 1;
      }
    } else if (ch === ';' && braceDepth === 0 && parenDepth === 0) {
      const chunk = code.slice(start, i).trim();
      if (chunk) stmts.push(chunk);
      start = i + 1;
    }
    i++;
  }
  const tail = code.slice(start).trim();
  if (tail) stmts.push(tail);
  return stmts;
}

function stripLeadingComments(stmt) {
  let s = stmt.trim();
  while (true) {
    if (s.startsWith('//') || s.startsWith('#')) {
      const nl = s.indexOf('\n');
      s = nl === -1 ? '' : s.slice(nl + 1).trim();
    } else if (s.startsWith('/*')) {
      const end = s.indexOf('*/');
      s = end === -1 ? '' : s.slice(end + 2).trim();
    } else {
      break;
    }
  }
  return s;
}

async function execPhpCode(code, env) {
  const stmts = splitPhpStatements(code);
  for (let idx = 0; idx < stmts.length; idx++) {
    const stmt = stripLeadingComments(stmts[idx]);
    if (!stmt) continue;

    if (/^__ECHO_RAW__\((\d+)\)$/i.test(stmt)) {
      const m = stmt.match(/^__ECHO_RAW__\((\d+)\)$/i);
      env.output.push(env.rawChunks[Number(m[1])] ?? '');
      continue;
    }
    if (/^echo\s+/i.test(stmt)) {
      const parts = splitPhpArgs(stmt.replace(/^echo\s+/i, ''));
      for (const p of parts) env.output.push(String(evalPhpExpr(p, env) ?? ''));
      continue;
    }
    if (/^print\s+/i.test(stmt)) {
      env.output.push(String(evalPhpExpr(stmt.replace(/^print\s+/i, ''), env) ?? ''));
      continue;
    }
    if (/^header\s*\(/i.test(stmt)) {
      const m = stmt.match(/^header\s*\(([\s\S]*)\)$/i);
      if (m) {
        const hdr = String(evalPhpExpr(m[1], env) ?? '');
        const colon = hdr.indexOf(':');
        if (colon !== -1) {
          env.headers[hdr.slice(0, colon).trim().toLowerCase()] = hdr.slice(colon + 1).trim();
        }
      }
      continue;
    }
    if (/^(?:include|require)(?:_once)?\b/i.test(stmt)) {
      const m = stmt.match(/^(?:include|require)(?:_once)?\s*\(?\s*([\s\S]+?)\s*\)?$/i);
      if (m) {
        const targetRel = String(evalPhpExpr(m[1], env) ?? '');
        const resolved = path.resolve(env.currentDir, targetRel);
        if (resolved.startsWith(env.rootDir)) {
          try {
            const subSrc = await fs.readFile(resolved, 'utf8');
            await renderPhpString(subSrc, { ...env, currentDir: path.dirname(resolved) });
          } catch {}
        }
      }
      continue;
    }
    if (/^if\s*\(/i.test(stmt)) {
      const condMatch = stmt.match(/^if\s*\(([\s\S]+?)\)\s*\{([\s\S]*)\}$/i);
      if (condMatch) {
        let matched = Boolean(evalPhpExpr(condMatch[1], env));
        if (matched) {
          await execPhpCode(condMatch[2], env);
        }
        while (idx + 1 < stmts.length) {
          const nextStmt = stripLeadingComments(stmts[idx + 1]);
          const elseIfMatch = nextStmt.match(/^elseif\s*\(([\s\S]+?)\)\s*\{([\s\S]*)\}$/i);
          const elseMatch = nextStmt.match(/^else\s*\{([\s\S]*)\}$/i);
          if (elseIfMatch) {
            idx++;
            if (!matched && evalPhpExpr(elseIfMatch[1], env)) {
              matched = true;
              await execPhpCode(elseIfMatch[2], env);
            }
          } else if (elseMatch) {
            idx++;
            if (!matched) {
              await execPhpCode(elseMatch[1], env);
            }
            break;
          } else {
            break;
          }
        }
      }
      continue;
    }
    if (/^foreach\s*\(/i.test(stmt)) {
      const m = stmt.match(
        /^foreach\s*\(([\s\S]+?)\s+as\s+\$([A-Za-z_]\w*)(?:\s*=>\s*\$([A-Za-z_]\w*))?\)\s*\{([\s\S]*)\}$/i
      );
      if (m) {
        const iterable = evalPhpExpr(m[1], env);
        const keyVar = m[3] ? m[2] : null;
        const valVar = m[3] || m[2];
        const body = m[4];
        if (Array.isArray(iterable)) {
          for (let k = 0; k < iterable.length; k++) {
            if (keyVar) env.vars[keyVar] = k;
            env.vars[valVar] = iterable[k];
            await execPhpCode(body, env);
          }
        } else if (iterable && typeof iterable === 'object') {
          for (const [k, v] of Object.entries(iterable)) {
            if (keyVar) env.vars[keyVar] = k;
            env.vars[valVar] = v;
            await execPhpCode(body, env);
          }
        }
      }
      continue;
    }
    // Assignment: $x = expr or $x .= expr
    const concatAssign = stmt.match(/^(\$[A-Za-z_]\w*(?:\[[^\]]*\])*)\s*\.=\s*([\s\S]+)$/);
    if (concatAssign) {
      const cur = evalPhpExpr(concatAssign[1], env);
      assignPhpVar(concatAssign[1], String(cur ?? '') + String(evalPhpExpr(concatAssign[2], env) ?? ''), env);
      continue;
    }
    const assignMatch = stmt.match(/^(\$[A-Za-z_]\w*(?:\[[^\]]*\])*)\s*=\s*([\s\S]+)$/);
    if (assignMatch) {
      assignPhpVar(assignMatch[1], evalPhpExpr(assignMatch[2], env), env);
    }
  }
}

async function renderPhpString(source, env) {
  let cursor = 0;
  const compiledParts = [];
  const pushRaw = (chunk) => {
    if (!chunk) return;
    const id = env.rawChunks.length;
    env.rawChunks.push(chunk);
    compiledParts.push(`__ECHO_RAW__(${id});`);
  };

  while (cursor < source.length) {
    const openShort = source.indexOf('<?=', cursor);
    const openFull = source.indexOf('<?php', cursor);
    let nextOpen = -1;
    let isShort = false;

    if (openShort !== -1 && (openFull === -1 || openShort < openFull)) {
      nextOpen = openShort;
      isShort = true;
    } else if (openFull !== -1) {
      nextOpen = openFull;
    }

    if (nextOpen === -1) {
      pushRaw(source.slice(cursor));
      break;
    }

    if (nextOpen > cursor) {
      pushRaw(source.slice(cursor, nextOpen));
    }

    const codeStart = nextOpen + (isShort ? 3 : 5);
    const closeTag = source.indexOf('?>', codeStart);
    const code = closeTag === -1 ? source.slice(codeStart) : source.slice(codeStart, closeTag);
    cursor = closeTag === -1 ? source.length : closeTag + 2;

    if (isShort) {
      const cleanExpr = code.trim().replace(/;$/, '');
      compiledParts.push(`echo (${cleanExpr});`);
    } else {
      compiledParts.push(code);
    }
  }

  await execPhpCode(compiledParts.join('\n'), env);
}

/**
 * Evaluate a PHP file using the lightweight fallback interpreter when
 * native `php` CLI is not installed.
 */
export async function evaluateBasicPhpFile({ filePath, rootDir, query = {}, post = {}, method = 'GET', requestPath = '/' }) {
  const source = await fs.readFile(filePath, 'utf8');
  const env = {
    rootDir: path.resolve(rootDir),
    currentDir: path.dirname(path.resolve(filePath)),
    output: [],
    rawChunks: [],
    headers: { 'content-type': 'text/html; charset=utf-8' },
    vars: {
      _GET: query,
      _POST: post,
      _REQUEST: { ...query, ...post },
      _SERVER: {
        REQUEST_METHOD: method,
        PHP_SELF: requestPath,
        REQUEST_URI: requestPath,
      },
    },
  };

  await renderPhpString(source, env);
  return {
    body: env.output.join(''),
    headers: env.headers,
  };
}
