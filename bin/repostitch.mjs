#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RepoStitchDb, slugify, uid } from '../server/db.mjs';
import { startMcpStdioServer } from '../server/mcp.mjs';
import {
  analyzeRepositories,
  createZipBuffer,
  extractZipBufferSafe,
  stitchRepositories,
} from '../server/stitchEngine.mjs';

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
    if (key === 'json' || key === 'help' || key === 'local') {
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
    console.error(JSON.stringify({ error: err.message, code: err.code || 'error', status }));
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
    err.code = payload?.error?.code;
    throw err;
  }
  if (options.binary) {
    return Buffer.from(await res.arrayBuffer());
  }
  return res.json();
}

export async function extractZipBuffer(buffer, outDir) {
  return extractZipBufferSafe(buffer, outDir);
}

function printHelp() {
  console.log(`RepoStitch CLI (MIT)

Usage:
  repostitch mcp [--mode local|backend] [--api-url <url>] [--token <token>] [--data-file <path>]
  repostitch analyze --repo <slug> [--repo <slug>] [--branch <branch>] [--json]
  repostitch whoami [--json]
  repostitch login --token <token> [--api-url <url>]
  repostitch logout
  repostitch projects list [--local] [--json]
  repostitch projects create --name <name> [--repo <slug>] [--preset <id>] [--local] [--json]
  repostitch projects delete <id> [--local] [--json]
  repostitch stitch --repo <slug> [--preset <id>] [--name <name>] [--out <dir>] [--local] [--json]
  repostitch export (--project <id> | --build <id>) [--output <dir>] [--local] [--json]
`);
}

async function main() {
  const { positionals, flags } = parseFlags(process.argv.slice(2));
  const [cmd, sub, arg3] = positionals;
  const config = readConfig();
  const explicitApiUrl = flags['api-url'] || process.env.REPOSTITCH_API_URL || config.api_url || '';
  const apiUrl = explicitApiUrl || 'http://127.0.0.1:8787';
  const token = flags.token || process.env.REPOSTITCH_TOKEN || config.token || '';
  const asJson = Boolean(flags.json);
  const useLocal =
    Boolean(flags.local) ||
    (!explicitApiUrl && (cmd === 'stitch' || cmd === 'analyze'));

  if (!cmd || flags.help || cmd === 'help') {
    printHelp();
    process.exit(0);
  }

  if (cmd === 'mcp') {
    const mode =
      flags.mode ||
      (flags.local ? 'local' : explicitApiUrl ? 'backend' : 'local');
    await startMcpStdioServer({
      mode,
      apiUrl: explicitApiUrl || undefined,
      apiToken: token || undefined,
      dataFile: flags['data-file'] || process.env.REPOSTITCH_DATA_FILE,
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
    if (cmd === 'analyze') {
      if (flags.repo.length === 0) {
        console.error('Provide at least one --repo <slug>.');
        process.exit(2);
      }
      const analysis = await analyzeRepositories(flags.repo, {
        branch: flags.branch,
      });
      if (asJson) {
        console.log(JSON.stringify(analysis, null, 2));
      } else {
        for (const r of analysis.repos) {
          console.log(
            `${r.slug}  ${r.framework}  (${r.architectureLayer})  [${r.detectedStacks.join(', ')}]`
          );
        }
      }
      return;
    }

    if (cmd === 'whoami') {
      const data = await apiRequest(apiUrl, token, '/api/v1/auth/me');
      if (asJson) console.log(JSON.stringify(data, null, 2));
      else console.log(`${data.user?.email || 'token'} (${data.kind})`);
      return;
    }

    if (cmd === 'projects') {
      if (useLocal) {
        const db = new RepoStitchDb({
          filePath: flags['data-file'] || process.env.REPOSTITCH_DATA_FILE,
        });
        if (sub === 'list') {
          if (asJson) console.log(JSON.stringify({ data: db.data.projects }, null, 2));
          else {
            for (const p of db.data.projects) {
              console.log(`${p.id}  ${p.name}  (${(p.repoSlugs || []).join(', ')})`);
            }
          }
          return;
        }
        if (sub === 'create') {
          const name = flags.name || 'CLI Stitch';
          const project = {
            id: uid('proj'),
            name,
            slug: slugify(name),
            description: flags.prompt || '',
            repos: flags.repo.length,
            repoSlugs: flags.repo,
            presetId: flags.preset || config.default_preset || 'framer',
            status: 'draft',
            hue: Math.floor(Math.random() * 360),
            updatedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          };
          db.data.projects.unshift(project);
          db.save();
          if (asJson) console.log(JSON.stringify({ data: project }, null, 2));
          else console.log(`Created ${project.id} (${project.slug})`);
          return;
        }
        if (sub === 'delete' && arg3) {
          const idx = db.data.projects.findIndex((p) => p.id === arg3 || p.slug === arg3);
          if (idx === -1) {
            const err = new Error('Project not found.');
            err.status = 404;
            throw err;
          }
          const [removed] = db.data.projects.splice(idx, 1);
          db.save();
          if (asJson) console.log(JSON.stringify({ deleted: true, id: removed.id }, null, 2));
          else console.log(`Deleted ${removed.id}`);
          return;
        }
        console.error('Unknown projects subcommand.');
        process.exit(2);
      }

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
      const targetRepos = flags.repo.length ? flags.repo : ['shadcn/ui', 'open-webui'];
      const preset = flags.preset || config.default_preset || 'framer';
      const name = flags.name || 'CLI Stitch';
      const outDir = flags.out || flags.output || config.output_dir || './repostitch-out';

      if (useLocal) {
        const db = new RepoStitchDb({
          filePath: flags['data-file'] || process.env.REPOSTITCH_DATA_FILE,
        });
        const project = {
          id: uid('proj'),
          name,
          slug: slugify(name),
          description: flags.prompt || '',
          repos: targetRepos.length,
          repoSlugs: targetRepos,
          presetId: preset,
          status: 'draft',
          hue: Math.floor(Math.random() * 360),
          updatedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        const buildId = uid('bld');
        const result = await stitchRepositories({
          projectName: project.name,
          projectId: project.id,
          buildId,
          repos: targetRepos,
          preset,
          description: project.description,
        });
        const build = {
          id: buildId,
          project_id: project.id,
          status: 'ready',
          repos: result.repos.map((r) => r.slug),
          preset,
          duration_ms: result.durationMs,
          file_count: result.files.length,
          file_paths: result.filePaths,
          files: result.files,
          created_at: new Date().toISOString(),
        };
        project.status = 'live';
        project.repoSlugs = build.repos;
        project.repos = build.repos.length;
        db.data.projects.unshift(project);
        db.data.builds.unshift(build);
        db.save();

        const zipBuf = await createZipBuffer(result.files);
        await extractZipBuffer(zipBuf, outDir);
        const { files: _files, ...publicBuild } = build;
        if (asJson) {
          console.log(
            JSON.stringify(
              { mode: 'local', project, build: publicBuild, stats: result.stats, outDir },
              null,
              2
            )
          );
        } else {
          console.log(
            `Stitched ${project.id} (${result.files.length} files, ${result.durationMs}ms) -> ${outDir}`
          );
        }
        return;
      }

      const created = await apiRequest(apiUrl, token, '/api/v1/projects', {
        method: 'POST',
        body: {
          name,
          repos: targetRepos,
          preset,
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
      const zipBuf = await apiRequest(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(build.id)}/export`,
        { binary: true }
      );
      await extractZipBuffer(zipBuf, outDir);
      if (asJson) {
        console.log(JSON.stringify({ mode: 'backend', project: created.data, build, outDir }, null, 2));
      } else {
        console.log(`Stitched ${created.data.id} -> ${outDir}`);
      }
      return;
    }

    if (cmd === 'export') {
      const outDir = flags.output || flags.out || config.output_dir || './repostitch-out';

      if (useLocal) {
        const db = new RepoStitchDb({
          filePath: flags['data-file'] || process.env.REPOSTITCH_DATA_FILE,
        });
        let build = flags.build ? db.data.builds.find((b) => b.id === flags.build) : null;
        if (!build && flags.project) {
          const project = db.data.projects.find(
            (p) => p.id === flags.project || p.slug === flags.project
          );
          if (project) {
            build = db.data.builds.find(
              (b) => b.project_id === project.id && b.status === 'ready'
            );
          }
        }
        if (!build || !Array.isArray(build.files) || build.files.length === 0) {
          const err = new Error('Build not found or has no exportable files.');
          err.status = 404;
          throw err;
        }
        const zipBuf = await createZipBuffer(build.files);
        await extractZipBuffer(zipBuf, outDir);
        if (asJson) console.log(JSON.stringify({ mode: 'local', buildId: build.id, outDir }));
        else console.log(`Exported build ${build.id} -> ${outDir}`);
        return;
      }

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
      const zipBuf = await apiRequest(
        apiUrl,
        token,
        `/api/v1/builds/${encodeURIComponent(buildId)}/export`,
        { binary: true }
      );
      await extractZipBuffer(zipBuf, outDir);
      if (asJson) console.log(JSON.stringify({ mode: 'backend', buildId, outDir }));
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
