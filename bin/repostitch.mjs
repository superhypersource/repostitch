#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { auditProjectFilesForTokens } from '../shared/tokenAudit.mjs';
import { createGitHubPullRequest, parseOwnerRepo } from '../shared/githubPr.mjs';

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

  fs.mkdirSync(resolvedRoot, { recursive: true });
  for (const { dest, entry } of filesToWrite) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, await entry.async('nodebuffer'));
  }
}

export async function unpackZipFiles(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const files = [];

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
    const resolvedRoot = path.resolve('/repostitch-virtual-root');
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
    files.push({
      path: normalizedRelPath.replace(/^\/+/, ''),
      content: await entry.async('string'),
    });
  }

  return files;
}

export async function createPullRequestFromBuild(options) {
  const {
    apiUrl,
    token = '',
    buildId: explicitBuildId,
    projectId,
    repo,
    baseBranch = 'main',
    branchName,
    title,
    body,
    githubToken = process.env.GITHUB_TOKEN || '',
    requestFn = apiRequest,
    fetchImpl = fetch,
    githubApiBaseUrl,
    signal,
  } = options;

  const parsedRepo = parseOwnerRepo(repo);
  if (!parsedRepo) {
    const err = new Error('Provide a valid target repository via --repo <owner/repo>.');
    err.status = 422;
    throw err;
  }

  let buildId = explicitBuildId;
  if (!buildId && projectId) {
    const build = await requestFn(
      apiUrl,
      token,
      `/api/v1/projects/${encodeURIComponent(projectId)}/stitch`,
      { method: 'POST', body: {}, signal, fetchImpl }
    );
    buildId = build.id;
  }
  if (!buildId) {
    const err = new Error('Provide --build <id> or --project <id>.');
    err.status = 422;
    throw err;
  }

  const zipBuf = await requestFn(
    apiUrl,
    token,
    `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
    { binary: true, signal, fetchImpl }
  );

  const files = await unpackZipFiles(zipBuf);
  const tokenAudit = auditProjectFilesForTokens(files);
  if (!tokenAudit.passed) {
    const err = new Error(`Token compliance audit failed: ${tokenAudit.summary}`);
    err.status = 422;
    err.tokenAudit = tokenAudit;
    throw err;
  }

  const resolvedBranch = branchName || `repostitch/build-${buildId}`;
  const resolvedTitle = title || `feat: stitch build ${buildId} via RepoStitch`;
  const resolvedBody =
    body ||
    [
      `Automated pull request opened by RepoStitch for build \`${buildId}\`.`,
      '',
      `- Verified files: ${files.length}`,
      `- Token audit: passed (${tokenAudit.auditedFiles.length} source files checked against \`@superhypersource/tokens\`)`,
    ].join('\n');

  const pr = await createGitHubPullRequest({
    token: githubToken,
    owner: parsedRepo.owner,
    repo: parsedRepo.repo,
    baseBranch,
    branchName: resolvedBranch,
    title: resolvedTitle,
    body: resolvedBody,
    files,
    fetchImpl,
    apiBaseUrl: githubApiBaseUrl,
  });

  return {
    buildId,
    ...pr,
    tokenAudit: {
      passed: true,
      auditedFiles: tokenAudit.auditedFiles.length,
      summary: tokenAudit.summary,
    },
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
  repostitch pr (--build <id> | --project <id>) --repo <owner/repo> [--base <branch>] [--branch <name>] [--title <title>] [--json]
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
      await extractZipBuffer(zipBuf, outDir);
      if (asJson) {
        console.log(JSON.stringify({ project: created.data, build, outDir }, null, 2));
      } else {
        console.log(`Stitched ${created.data.id} -> ${outDir}`);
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

    if (cmd === 'pr') {
      const targetRepo = flags.repo[0] || '';
      const result = await createPullRequestFromBuild({
        apiUrl,
        token,
        buildId: flags.build,
        projectId: flags.project,
        repo: targetRepo,
        baseBranch: flags.base || 'main',
        branchName: flags.branch,
        title: flags.title,
        body: flags.body,
        githubToken: flags['github-token'] || process.env.GITHUB_TOKEN || '',
      });
      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `Opened PR #${result.prNumber} on ${result.fullName} (${result.branchName}): ${result.prUrl}`
        );
      }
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
