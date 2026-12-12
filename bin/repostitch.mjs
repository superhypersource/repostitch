#!/usr/bin/env node
import crypto from 'node:crypto';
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
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetchWithResilience(
    `${apiUrl.replace(/\/+$/, '')}${reqPath}`,
    {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    },
    {
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
      baseDelayMs: options.baseDelayMs,
      maxDelayMs: options.maxDelayMs,
      fetchImpl: options.fetchImpl,
      sleep: options.sleep,
      random: options.random,
    }
  );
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

export async function extractZipBuffer(buffer, outDir) {
  const zip = await JSZip.loadAsync(buffer);
  const resolvedRoot = path.resolve(outDir);
  const filesToWrite = [];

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
    if (entry.dir) continue;
    if (relative === '') {
      throw new Error(`Unsafe archive entry path: ${relPath}`);
    }
    filesToWrite.push({ dest, entry });
  }

  const parentDir = path.dirname(resolvedRoot);
  fs.mkdirSync(parentDir, { recursive: true });
  const stagingDir = fs.mkdtempSync(path.join(parentDir, '.repostitch-stage-'));
  const backupDir = path.join(parentDir, `.repostitch-backup-${process.pid}-${Date.now()}`);
  let movedExistingToBackup = false;

  try {
    for (const { dest, entry } of filesToWrite) {
      const rel = path.relative(resolvedRoot, dest);
      const stagedDest = path.join(stagingDir, rel);
      fs.mkdirSync(path.dirname(stagedDest), { recursive: true });
      fs.writeFileSync(stagedDest, await entry.async('nodebuffer'));
    }

    if (fs.existsSync(resolvedRoot)) {
      fs.renameSync(resolvedRoot, backupDir);
      movedExistingToBackup = true;
    }
    fs.renameSync(stagingDir, resolvedRoot);
    if (movedExistingToBackup) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }
  } catch (err) {
    if (movedExistingToBackup && fs.existsSync(backupDir)) {
      try {
        fs.renameSync(backupDir, resolvedRoot);
      } catch {
        // Best-effort restore
      }
    }
    throw err;
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

export function computeStitchIdempotencyKey({ name, repos, preset, prompt, outDir }) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        name,
        repos,
        preset,
        prompt,
        outDir: path.resolve(outDir),
      })
    )
    .digest('hex')
    .slice(0, 32);
}

export async function runStitchCommand({
  apiUrl,
  token,
  name = 'CLI Stitch',
  repos = ['shadcn/ui', 'open-webui'],
  preset = 'framer',
  prompt = '',
  outDir = './repostitch-out',
  idempotencyKey,
  requestFn = apiRequest,
  extractFn = extractZipBuffer,
}) {
  const baseKey =
    idempotencyKey || computeStitchIdempotencyKey({ name, repos, preset, prompt, outDir });
  let createdProjectId = null;

  try {
    const created = await requestFn(apiUrl, token, '/api/v1/projects', {
      method: 'POST',
      headers: {
        'Idempotency-Key': `stitch-project-${baseKey}`,
      },
      body: {
        name,
        repos,
        preset,
        description: prompt,
      },
    });
    createdProjectId = created.data.id;

    const build = await requestFn(
      apiUrl,
      token,
      `/api/v1/projects/${encodeURIComponent(created.data.id)}/stitch`,
      {
        method: 'POST',
        headers: {
          'Idempotency-Key': `stitch-build-${created.data.id}-${baseKey}`,
        },
        body: {
          repos: created.data.repoSlugs,
          preset: created.data.presetId,
        },
      }
    );

    const zipBuf = await requestFn(
      apiUrl,
      token,
      `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
      { binary: true }
    );
    await extractFn(zipBuf, outDir);
    return { project: created.data, build, outDir };
  } catch (err) {
    if (createdProjectId) {
      try {
        await requestFn(
          apiUrl,
          token,
          `/api/v1/projects/${encodeURIComponent(createdProjectId)}`,
          { method: 'DELETE' }
        );
      } catch {
        // Best-effort cleanup of orphaned project; preserve original error
      }
    }
    throw err;
  }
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
      const outDir = flags.out || flags.output || config.output_dir || './repostitch-out';
      const result = await runStitchCommand({
        apiUrl,
        token,
        name: flags.name || 'CLI Stitch',
        repos: flags.repo.length ? flags.repo : ['shadcn/ui', 'open-webui'],
        preset: flags.preset || config.default_preset || 'framer',
        prompt: flags.prompt || '',
        outDir,
        idempotencyKey: flags['idempotency-key'],
      });
      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`Stitched ${result.project.id} -> ${result.outDir}`);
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
      await extractZipBuffer(zipBuf, outDir);
      if (asJson) console.log(JSON.stringify({ buildId, outDir }));
      else console.log(`Exported build ${buildId} -> ${outDir}`);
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
