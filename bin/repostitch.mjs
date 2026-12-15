#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const CONFIG_PATH = path.join(os.homedir(), '.config', 'repostitch', 'config.json');

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch {
    // ignore malformed config
  }
  return {};
}

export function writeConfig(next, configPath = CONFIG_PATH) {
  fs.mkdirSync(path.dirname(configPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(configPath, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    fs.chmodSync(configPath, 0o600);
  }
}

function parseFlags(argv) {
  const positionals = [];
  const flags = { repo: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (key === 'json' || key === 'help') {
      flags[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      flags[key] = true;
      continue;
    }
    i += 1;
    if (key === 'repo') {
      flags.repo.push(next);
    } else {
      flags[key] = next;
    }
  }
  return { positionals, flags };
}

function exitWithCode(err, json) {
  const status = err.status || 1;
  const code = status === 401 ? 3 : status === 403 ? 4 : status === 422 ? 2 : 1;
  if (json) {
    console.error(JSON.stringify({ error: err.message, status }));
  } else {
    console.error(`Error: ${err.message}`);
  }
  process.exit(code);
}

const DEFAULT_CLI_HTTP_TIMEOUT_MS = 15_000;
const DEFAULT_CLI_MAX_RETRIES = 2;
const DEFAULT_CLI_BASE_DELAY_MS = 200;
const DEFAULT_CLI_MAX_DELAY_MS = 5_000;
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;

export const DEFAULT_MAX_ARCHIVE_FILES = 500;
export const DEFAULT_MAX_ARCHIVE_BYTES = 50 * 1024 * 1024; // 50 MiB

function parsePositiveInt(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

function parseAllowedOrigins(explicit) {
  const rawList = [];
  if (Array.isArray(explicit) || explicit instanceof Set) {
    for (const item of explicit) {
      if (typeof item === 'string' && item.trim()) rawList.push(item.trim());
    }
  } else if (typeof explicit === 'string' && explicit.trim()) {
    rawList.push(...explicit.split(',').map((s) => s.trim()).filter(Boolean));
  } else if (process.env.REPOSTITCH_ALLOWED_ORIGINS) {
    rawList.push(
      ...process.env.REPOSTITCH_ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }
  if (rawList.length === 0) return null;
  const origins = new Set();
  for (const item of rawList) {
    try {
      origins.add(new URL(item).origin);
    } catch {
      origins.add(item);
    }
  }
  return origins;
}

export function validateApiUrl(apiUrl, options = {}) {
  if (typeof apiUrl !== 'string' || !apiUrl.trim()) {
    throw new Error('Invalid apiUrl: expected a non-empty URL string.');
  }
  let parsed;
  try {
    parsed = new URL(apiUrl.trim());
  } catch {
    throw new Error(`Invalid apiUrl: ${apiUrl}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Refusing apiUrl with embedded credentials.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol === 'https:') {
    // Allowed
  } else if (parsed.protocol === 'http:') {
    if (!LOOPBACK_HOSTS.has(hostname)) {
      throw new Error(
        `Refusing insecure HTTP apiUrl "${parsed.origin}": http: is only allowed for loopback hosts (127.0.0.1, localhost, ::1).`
      );
    }
  } else {
    throw new Error(
      `Unsupported apiUrl scheme "${parsed.protocol}": only https: and loopback http: are allowed.`
    );
  }

  const allowedOrigins = parseAllowedOrigins(options.allowedOrigins);
  if (allowedOrigins && !allowedOrigins.has(parsed.origin)) {
    throw new Error(`apiUrl origin "${parsed.origin}" is not in the allowed origins list.`);
  }
  return parsed;
}

function stripAuthorizationHeader(headers) {
  const next = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'authorization') continue;
    next[key] = value;
  }
  return next;
}

function stripContentTypeHeader(headers) {
  const next = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'content-type') continue;
    next[key] = value;
  }
  return next;
}

function resolveCliTimeoutMs(explicit) {
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return Math.floor(explicit);
  }
  const envVal = process.env.REPOSTITCH_HTTP_TIMEOUT_MS;
  if (envVal) {
    const parsed = Number(envVal);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_CLI_HTTP_TIMEOUT_MS;
}

function parseRetryAfterMs(headerValue, maxDelayMs) {
  if (!headerValue) return null;
  const trimmed = String(headerValue).trim();
  if (!trimmed) return null;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), maxDelayMs);
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.min(Math.max(0, parsedDate - Date.now()), maxDelayMs);
  }
  return null;
}

function combineSignals(callerSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

function sleepWithSignal(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchWithResilience(url, init = {}, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = resolveCliTimeoutMs(options.timeoutMs);
  const method = (init.method || 'GET').toUpperCase();
  const canRetry = options.retryNonIdempotent === true || IDEMPOTENT_METHODS.has(method);
  const maxRetries = canRetry ? Math.max(0, options.maxRetries ?? DEFAULT_CLI_MAX_RETRIES) : 0;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_CLI_BASE_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_CLI_MAX_DELAY_MS;
  const sleepFn = options.sleep ?? sleepWithSignal;
  const randomFn = options.random ?? Math.random;

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (init.signal?.aborted) {
      throw init.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const signal = combineSignals(init.signal, timeoutMs);
    try {
      const res = await fetchImpl(url, { ...init, signal });
      const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 0;
      const isTransient = status === 429 || (status >= 500 && status <= 599);
      if (attempt < maxRetries && isTransient) {
        const retryAfter = parseRetryAfterMs(res.headers?.get?.('retry-after'), maxDelayMs);
        void res.body?.cancel?.().catch(() => {});
        const delayMs =
          retryAfter !== null
            ? retryAfter
            : Math.floor(randomFn() * Math.min(maxDelayMs, baseDelayMs * 2 ** attempt));
        await sleepFn(delayMs, init.signal);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      const isAbort = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
      if (init.signal?.aborted || isAbort || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = Math.floor(randomFn() * Math.min(maxDelayMs, baseDelayMs * 2 ** attempt));
      await sleepFn(delayMs, init.signal);
    }
  }
  throw lastError;
}

export async function apiRequest(apiUrl, token, reqPath, options = {}) {
  const validatedBase = validateApiUrl(apiUrl, { allowedOrigins: options.allowedOrigins });
  const initialOrigin = validatedBase.origin;
  const normalizedBase = validatedBase.toString().replace(/\/+$/, '');
  const normalizedPath = typeof reqPath === 'string' && reqPath.startsWith('/') ? reqPath : `/${reqPath ?? ''}`;
  let currentUrl = `${normalizedBase}${normalizedPath}`;
  if (new URL(currentUrl).origin !== initialOrigin) {
    throw new Error(`Request path "${reqPath}" escapes apiUrl origin "${initialOrigin}".`);
  }

  let currentMethod = (options.method || 'GET').toUpperCase();
  let currentHeaders = { ...(options.headers || {}) };
  if (token) currentHeaders.Authorization = `Bearer ${token}`;
  let currentBody = options.body ? JSON.stringify(options.body) : undefined;
  if (currentBody && !Object.keys(currentHeaders).some((k) => k.toLowerCase() === 'content-type')) {
    currentHeaders['Content-Type'] = 'application/json';
  }

  const resilienceOpts = {
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries,
    baseDelayMs: options.baseDelayMs,
    maxDelayMs: options.maxDelayMs,
    fetchImpl: options.fetchImpl,
    sleep: options.sleep,
    random: options.random,
  };

  let res;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    res = await fetchWithResilience(
      currentUrl,
      {
        method: currentMethod,
        headers: currentHeaders,
        body: currentBody,
        redirect: 'manual',
        signal: options.signal,
      },
      resilienceOpts
    );

    if (!REDIRECT_STATUSES.has(res.status)) {
      break;
    }

    if (redirectCount >= MAX_REDIRECTS) {
      void res.body?.cancel?.().catch(() => {});
      throw new Error(`Too many redirects (max ${MAX_REDIRECTS}).`);
    }

    const location = res.headers?.get?.('location');
    void res.body?.cancel?.().catch(() => {});
    if (!location) {
      const err = new Error(`HTTP ${res.status} redirect missing Location header`);
      err.status = res.status;
      throw err;
    }

    let redirectTarget;
    try {
      redirectTarget = new URL(location, currentUrl);
    } catch {
      throw new Error(`Invalid redirect Location: ${location}`);
    }

    // Validate scheme and loopback rules for the redirect target.
    validateApiUrl(redirectTarget.toString());

    // Never forward Authorization headers to a different origin.
    if (redirectTarget.origin !== initialOrigin) {
      currentHeaders = stripAuthorizationHeader(currentHeaders);
    }

    if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === 'POST')) {
      currentMethod = 'GET';
      currentBody = undefined;
      currentHeaders = stripContentTypeHeader(currentHeaders);
    }

    currentUrl = redirectTarget.toString();
  }

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const msg = payload?.error?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  if (options.binary) {
    return Buffer.from(await res.arrayBuffer());
  }
  return res.json();
}

function isPathWithinRoot(rootPath, candidatePath) {
  const rel = path.relative(rootPath, candidatePath);
  return (
    rel === '' ||
    (!rel.startsWith(`..${path.sep}`) &&
      rel !== '..' &&
      !rel.startsWith('../') &&
      !rel.startsWith('..\\') &&
      !path.isAbsolute(rel))
  );
}

function canonicalizePath(targetPath) {
  const tailSegments = [];
  let current = targetPath;
  while (true) {
    try {
      const realExisting = fs.realpathSync(current);
      return tailSegments.length > 0 ? path.join(realExisting, ...tailSegments) : realExisting;
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        throw err;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return targetPath;
      }
      tailSegments.unshift(path.basename(current));
      current = parent;
    }
  }
}

function assertNoSymlinksFromRoot(rootPath, targetPath, { targetMustBeDir = false } = {}) {
  const rel = path.relative(rootPath, targetPath);
  if (rel === '') {
    let stat;
    try {
      stat = fs.lstatSync(rootPath);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return;
      }
      throw err;
    }
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to write through symbolic link: ${rootPath}`);
    }
    if (targetMustBeDir && !stat.isDirectory()) {
      throw new Error(`Output path exists and is not a directory: ${rootPath}`);
    }
    return;
  }

  const segments = rel.split(path.sep).filter(Boolean);
  let current = rootPath;
  for (let i = 0; i < segments.length; i += 1) {
    current = path.join(current, segments[i]);
    const isLast = i === segments.length - 1;
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return;
      }
      throw err;
    }
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to write through symbolic link: ${current}`);
    }
    if (!isLast && !stat.isDirectory()) {
      throw new Error(`Path component is not a directory: ${current}`);
    }
    if (isLast && targetMustBeDir && !stat.isDirectory()) {
      throw new Error(`Output path exists and is not a directory: ${current}`);
    }
  }
}

export function resolveContainedOutDir(outDir, options = {}) {
  if (typeof outDir !== 'string' || !outDir.trim() || outDir.includes('\0')) {
    throw new Error(`Unsafe output directory path: ${String(outDir)}`);
  }

  const rawWorkspaceRoot =
    options.workspaceRoot || process.env.REPOSTITCH_WORKSPACE_ROOT || process.cwd();
  const resolvedWorkspaceRoot = path.resolve(rawWorkspaceRoot);
  const realWorkspaceRoot = fs.realpathSync(resolvedWorkspaceRoot);

  let candidateTarget = path.isAbsolute(outDir)
    ? path.resolve(outDir)
    : path.resolve(realWorkspaceRoot, outDir);

  if (
    resolvedWorkspaceRoot !== realWorkspaceRoot &&
    isPathWithinRoot(resolvedWorkspaceRoot, candidateTarget)
  ) {
    const relFromRaw = path.relative(resolvedWorkspaceRoot, candidateTarget);
    candidateTarget = relFromRaw ? path.join(realWorkspaceRoot, relFromRaw) : realWorkspaceRoot;
  }

  if (!isPathWithinRoot(realWorkspaceRoot, candidateTarget)) {
    throw new Error(
      `Output directory "${outDir}" escapes workspace root "${realWorkspaceRoot}".`
    );
  }

  // Reject any pre-existing symlinks along the target path inside the workspace root.
  assertNoSymlinksFromRoot(realWorkspaceRoot, candidateTarget, { targetMustBeDir: true });

  // Double-check realpath containment after symlink verification.
  const canonicalTarget = canonicalizePath(candidateTarget);
  if (!isPathWithinRoot(realWorkspaceRoot, canonicalTarget)) {
    throw new Error(
      `Output directory "${outDir}" escapes workspace root "${realWorkspaceRoot}".`
    );
  }

  return {
    workspaceRoot: realWorkspaceRoot,
    outDir: canonicalTarget,
    relativeOutDir: path.relative(realWorkspaceRoot, canonicalTarget) || '.',
  };
}

export async function extractZipBuffer(buffer, outDir, options = {}) {
  const { workspaceRoot, outDir: resolvedRoot } = resolveContainedOutDir(outDir, {
    workspaceRoot: options.workspaceRoot,
  });

  const maxFiles = parsePositiveInt(
    options.maxFiles ?? process.env.REPOSTITCH_MAX_ARCHIVE_FILES,
    DEFAULT_MAX_ARCHIVE_FILES
  );
  const maxBytes = parsePositiveInt(
    options.maxBytes ?? process.env.REPOSTITCH_MAX_ARCHIVE_BYTES,
    DEFAULT_MAX_ARCHIVE_BYTES
  );
  const allowOverwrite = Boolean(options.allowOverwrite);

  const zip = await JSZip.loadAsync(buffer);
  const filesToWrite = [];
  const conflicts = [];
  let fileCount = 0;
  let totalBytes = 0;

  for (const [relPath, entry] of Object.entries(zip.files)) {
    if (relPath.includes('\0')) {
      throw new Error(`Unsafe archive entry path: ${relPath}`);
    }
    if (
      path.isAbsolute(relPath) ||
      relPath.startsWith('/') ||
      relPath.startsWith('\\') ||
      /^[a-zA-Z]:/.test(relPath)
    ) {
      throw new Error(`Archive entry escapes output directory: ${relPath}`);
    }
    if (typeof entry.unixPermissions === 'number' && (entry.unixPermissions & 0o170000) === 0o120000) {
      throw new Error(`Archive contains symbolic link entry: ${relPath}`);
    }

    const normalizedRelPath = relPath.replace(/\\/g, '/');
    const dest = path.resolve(resolvedRoot, normalizedRelPath);
    const relative = path.relative(resolvedRoot, dest);
    if (
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      relative.startsWith('../') ||
      relative.startsWith('..\\') ||
      path.isAbsolute(relative) ||
      relative.includes('\0')
    ) {
      throw new Error(`Archive entry escapes output directory: ${relPath}`);
    }

    if (entry.dir) {
      if (relative !== '') {
        assertNoSymlinksFromRoot(resolvedRoot, dest, { targetMustBeDir: true });
      }
      continue;
    }

    if (relative === '') {
      throw new Error(`Unsafe archive entry path: ${relPath}`);
    }

    fileCount += 1;
    if (fileCount > maxFiles) {
      throw new Error(`Archive exceeds maximum file count limit (${maxFiles} files).`);
    }

    // Check every existing intermediate directory and the target file itself for symlinks or overwrites.
    assertNoSymlinksFromRoot(resolvedRoot, path.dirname(dest), { targetMustBeDir: true });

    let destStat = null;
    try {
      destStat = fs.lstatSync(dest);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        throw err;
      }
    }

    const relativePosix = relative.split(path.sep).join('/');
    if (destStat) {
      if (destStat.isSymbolicLink()) {
        throw new Error(`Refusing to overwrite symbolic link: ${dest}`);
      }
      if (destStat.isDirectory()) {
        throw new Error(`Cannot overwrite existing directory with file: ${dest}`);
      }
      if (!allowOverwrite) {
        conflicts.push(relativePosix);
        continue;
      }
    }

    const content = await entry.async('nodebuffer');
    totalBytes += content.length;
    if (totalBytes > maxBytes) {
      throw new Error(`Archive exceeds maximum uncompressed size limit (${maxBytes} bytes).`);
    }

    filesToWrite.push({ dest, relativePath: relativePosix, content });
  }

  if (conflicts.length > 0) {
    throw new Error(
      `Refusing to overwrite ${conflicts.length} existing file(s) in "${resolvedRoot}" (first conflict: ${conflicts[0]}). Set allowOverwrite: true to replace existing files.`
    );
  }

  fs.mkdirSync(resolvedRoot, { recursive: true });
  const verifiedRealOutDir = fs.realpathSync(resolvedRoot);
  if (!isPathWithinRoot(workspaceRoot, verifiedRealOutDir)) {
    throw new Error(
      `Output directory "${outDir}" escapes workspace root "${workspaceRoot}".`
    );
  }

  for (const { dest, content } of filesToWrite) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }

  return {
    outDir: verifiedRealOutDir,
    fileCount: filesToWrite.length,
    totalBytes,
    files: filesToWrite.map((f) => f.relativePath).sort(),
  };
}

function printHelp() {
  console.log(`RepoStitch CLI (MIT)

Usage:
  repostitch whoami [--json]
  repostitch login --token <token> [--api-url <url>]
  repostitch logout
  repostitch projects list [--json]
  repostitch projects create --name <name> [--repo <slug>] [--preset <id>] [--json]
  repostitch projects delete <id> [--json]
  repostitch stitch --repo <slug> [--preset <id>] [--name <name>] [--out <dir>] [--json]
  repostitch export (--project <id> | --build <id>) [--output <dir>] [--json]
  repostitch mcp
`);
}

async function main() {
  const { positionals, flags } = parseFlags(process.argv.slice(2));
  const [cmd, sub, arg3] = positionals;
  const config = readConfig();
  const apiUrl =
    flags['api-url'] || process.env.REPOSTITCH_API_URL || config.api_url || 'http://127.0.0.1:8787';
  const token = flags.token || process.env.REPOSTITCH_TOKEN || config.token || '';
  const asJson = Boolean(flags.json);

  if (!cmd || flags.help || cmd === 'help') {
    printHelp();
    process.exit(0);
  }

  if (cmd === 'mcp') {
    const { startMcpStdioServer } = await import('./repostitch-mcp.mjs');
    await startMcpStdioServer({
      defaults: { apiUrl, token, config },
    });
    return;
  }

  if (cmd === 'login') {
    if (!token) {
      console.error('Provide --token <token> or set REPOSTITCH_TOKEN.');
      process.exit(2);
    }
    writeConfig({ ...config, api_url: apiUrl, token });
    console.log(`Saved token for ${apiUrl} in ${CONFIG_PATH}`);
    return;
  }

  if (cmd === 'logout') {
    const next = { ...config };
    delete next.token;
    writeConfig(next);
    console.log('Cleared stored CLI token.');
    return;
  }

  try {
    if (cmd === 'whoami') {
      const data = await apiRequest(apiUrl, token, '/api/v1/auth/me');
      if (asJson) console.log(JSON.stringify(data, null, 2));
      else console.log(`${data.user?.email || 'token'} (${data.kind})`);
      return;
    }

    if (cmd === 'projects') {
      if (sub === 'list') {
        const res = await apiRequest(apiUrl, token, '/api/v1/projects');
        if (asJson) console.log(JSON.stringify(res, null, 2));
        else {
          for (const p of res.data) {
            console.log(`${p.id}  ${p.name}  (${(p.repoSlugs || []).join(', ')})`);
          }
        }
        return;
      }
      if (sub === 'create') {
        const res = await apiRequest(apiUrl, token, '/api/v1/projects', {
          method: 'POST',
          body: {
            name: flags.name || 'CLI Stitch',
            repos: flags.repo,
            preset: flags.preset || config.default_preset || 'framer',
            description: flags.prompt || '',
          },
        });
        if (asJson) console.log(JSON.stringify(res, null, 2));
        else console.log(`Created ${res.data.id} (${res.data.slug})`);
        return;
      }
      if (sub === 'delete' && arg3) {
        const res = await apiRequest(apiUrl, token, `/api/v1/projects/${encodeURIComponent(arg3)}`, {
          method: 'DELETE',
        });
        if (asJson) console.log(JSON.stringify(res, null, 2));
        else console.log(`Deleted ${arg3}`);
        return;
      }
      console.error('Unknown projects subcommand.');
      process.exit(2);
    }

    if (cmd === 'stitch') {
      const created = await apiRequest(apiUrl, token, '/api/v1/projects', {
        method: 'POST',
        body: {
          name: flags.name || 'CLI Stitch',
          repos: flags.repo.length ? flags.repo : ['shadcn/ui', 'open-webui'],
          preset: flags.preset || config.default_preset || 'framer',
          description: flags.prompt || '',
        },
      });
      const build = await apiRequest(
        apiUrl,
        token,
        `/api/v1/projects/${encodeURIComponent(created.data.id)}/stitch`,
        {
          method: 'POST',
          body: {
            repos: created.data.repoSlugs,
            preset: created.data.presetId,
          },
        }
      );
      const outDir = flags.out || flags.output || config.output_dir || './repostitch-out';
      const zipBuf = await apiRequest(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
        { binary: true }
      );
      const allowOverwrite = Boolean(flags['allow-overwrite'] || flags.force);
      const manifest = await extractZipBuffer(zipBuf, outDir, { allowOverwrite });
      if (asJson) {
        console.log(JSON.stringify({ project: created.data, build, outDir: manifest.outDir, manifest }, null, 2));
      } else {
        console.log(`Stitched ${created.data.id} -> ${manifest.outDir}`);
      }
      return;
    }

    if (cmd === 'export') {
      let buildId = flags.build;
      if (!buildId && flags.project) {
        const build = await apiRequest(
          apiUrl,
          token,
          `/api/v1/projects/${encodeURIComponent(flags.project)}/stitch`,
          { method: 'POST', body: {} }
        );
        buildId = build.id;
      }
      if (!buildId) {
        console.error('Provide --project <id> or --build <id>.');
        process.exit(2);
      }
      const outDir = flags.output || flags.out || config.output_dir || './repostitch-out';
      const zipBuf = await apiRequest(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        { binary: true }
      );
      const allowOverwrite = Boolean(flags['allow-overwrite'] || flags.force);
      const manifest = await extractZipBuffer(zipBuf, outDir, { allowOverwrite });
      if (asJson) console.log(JSON.stringify({ buildId, outDir: manifest.outDir, manifest }));
      else console.log(`Exported build ${buildId} -> ${manifest.outDir}`);
      return;
    }

    printHelp();
    process.exit(2);
  } catch (err) {
    exitWithCode(err, asJson);
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  const currentFile = fileURLToPath(import.meta.url);
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(currentFile);
  } catch {
    return path.resolve(process.argv[1]) === currentFile;
  }
}

if (isMainModule()) {
  void main();
}
