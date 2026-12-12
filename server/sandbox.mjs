import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_MAX_MEMORY_MB = 256;
const DEFAULT_MAX_SESSIONS = 4;
const MAX_FILES_PER_SESSION = 200;
const MAX_TOTAL_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
const MAX_LOG_HISTORY = 200;

const OFFLINE_LUCIDE_SHIM = `import React from 'react';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
}

function makeIcon(glyph: string) {
  const Icon = React.forwardRef<SVGSVGElement, IconProps>(
    ({ size = 16, className = '', ...rest }, ref) => (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        data-lucide-offline={glyph}
        {...rest}
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    )
  );
  Icon.displayName = glyph;
  return Icon;
}

export const Sparkles = makeIcon('Sparkles');
export const Terminal = makeIcon('Terminal');
export const RefreshCw = makeIcon('RefreshCw');
export const Code2 = makeIcon('Code2');
export const Send = makeIcon('Send');
export const Layers = makeIcon('Layers');
export const CheckCircle2 = makeIcon('CheckCircle2');
export const Sliders = makeIcon('Sliders');
export const Play = makeIcon('Play');
export const Check = makeIcon('Check');
export const X = makeIcon('X');
export const ChevronRight = makeIcon('ChevronRight');
export const ChevronDown = makeIcon('ChevronDown');
export const Search = makeIcon('Search');
export const Settings = makeIcon('Settings');
export const Plus = makeIcon('Plus');
export const Trash2 = makeIcon('Trash2');
export const Copy = makeIcon('Copy');
export const ExternalLink = makeIcon('ExternalLink');
export const AlertCircle = makeIcon('AlertCircle');
export const Info = makeIcon('Info');
`;

function resolvePositiveInt(value, fallback) {
  if (value !== undefined && value !== null && value !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

function stripAnsi(str) {
  return String(str).replace(/\x1B\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(port);
      });
    });
  });
}

function isSafeRelativePath(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return false;
  if (relPath.includes('\0') || path.isAbsolute(relPath)) return false;
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
  if (normalized.startsWith('..') || normalized === '.' || normalized.startsWith('/')) {
    return false;
  }
  if (normalized === 'node_modules' || normalized.startsWith('node_modules/')) {
    return false;
  }
  return true;
}

function writeSseEvent(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // ignore broken client sockets
  }
}

export class LocalSandboxManager {
  constructor(options = {}) {
    this.cacheDir = path.resolve(
      options.cacheDir ||
        process.env.REPOSTITCH_SANDBOX_CACHE_DIR ||
        path.resolve(process.cwd(), 'node_modules')
    );
    this.tmpRoot = path.resolve(options.tmpRoot || os.tmpdir());
    this.idleTimeoutMs = resolvePositiveInt(
      options.idleTimeoutMs ?? process.env.REPOSTITCH_SANDBOX_IDLE_TIMEOUT_MS,
      DEFAULT_IDLE_TIMEOUT_MS
    );
    this.maxMemoryMb = resolvePositiveInt(
      options.maxMemoryMb ?? process.env.REPOSTITCH_SANDBOX_MAX_MEMORY_MB,
      DEFAULT_MAX_MEMORY_MB
    );
    this.maxSessions = resolvePositiveInt(
      options.maxSessions ?? process.env.REPOSTITCH_SANDBOX_MAX_SESSIONS,
      DEFAULT_MAX_SESSIONS
    );
    this.sessions = new Map();

    const sweepMs = Math.min(30_000, Math.max(1_000, Math.floor(this.idleTimeoutMs / 2)));
    this.sweepTimer = setInterval(() => {
      this.cleanupIdleSessions();
    }, sweepMs);
    this.sweepTimer.unref?.();

    this._onProcessExit = () => {
      this.disposeAllSync();
    };
    process.once('exit', this._onProcessExit);
  }

  getViteBinPath() {
    const candidate = path.join(this.cacheDir, 'vite', 'bin', 'vite.js');
    return fs.existsSync(candidate) ? candidate : null;
  }

  isOfflineCacheReady() {
    const required = ['vite', 'react', 'react-dom', 'tailwindcss'];
    return required.every((pkg) => fs.existsSync(path.join(this.cacheDir, pkg, 'package.json')));
  }

  getHealth() {
    return {
      ok: true,
      runner: 'local-server',
      offlineCacheReady: this.isOfflineCacheReady(),
      activeSessions: this.sessions.size,
      maxSessions: this.maxSessions,
      idleTimeoutMs: this.idleTimeoutMs,
      maxMemoryMb: this.maxMemoryMb,
    };
  }

  /**
   * Builds a strictly sanitized environment for the sandboxed Vite child process
   * so untrusted component code cannot read host API tokens or secrets.
   */
  buildSanitizedChildEnv(sessionDir) {
    return {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      NODE_ENV: 'development',
      HOME: sessionDir,
      TMPDIR: sessionDir,
      NODE_OPTIONS: `--max-old-space-size=${this.maxMemoryMb}`,
      // Prevent Vite or dependencies from attempting telemetry or update checks
      NO_UPDATE_NOTIFIER: '1',
      CI: '1',
    };
  }

  validateFilesPayload(files) {
    if (!files || typeof files !== 'object' || Array.isArray(files)) {
      return { ok: false, reason: 'Request body must include a files object map.' };
    }
    const entries = Object.entries(files);
    if (entries.length === 0) {
      return { ok: false, reason: 'At least one project file is required.' };
    }
    if (entries.length > MAX_FILES_PER_SESSION) {
      return {
        ok: false,
        reason: `Too many files (${entries.length}); maximum is ${MAX_FILES_PER_SESSION}.`,
      };
    }

    let totalBytes = 0;
    for (const [relPath, contents] of entries) {
      if (!isSafeRelativePath(relPath)) {
        return { ok: false, reason: `Unsafe file path rejected: ${relPath}` };
      }
      if (typeof contents !== 'string') {
        return { ok: false, reason: `File contents must be a string for: ${relPath}` };
      }
      totalBytes += Buffer.byteLength(contents, 'utf8');
      if (totalBytes > MAX_TOTAL_FILE_BYTES) {
        return {
          ok: false,
          reason: `Total project file size exceeds ${MAX_TOTAL_FILE_BYTES} bytes.`,
        };
      }
    }
    return { ok: true };
  }

  materializeFiles(sessionDir, files, hasLucideInCache) {
    const resolvedRoot = path.resolve(sessionDir);

    // Clean dynamic stitched directories on updates so removed components don't linger
    for (const dynamicDir of ['src/stitched', 'src/mocks/stubs']) {
      const target = path.join(resolvedRoot, dynamicDir);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
      fs.mkdirSync(target, { recursive: true });
    }

    for (const [relPath, contents] of Object.entries(files)) {
      const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
      const fullPath = path.resolve(resolvedRoot, normalized);
      if (!fullPath.startsWith(resolvedRoot + path.sep)) {
        throw new Error(`Path traversal rejected: ${relPath}`);
      }
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, contents, 'utf8');
    }

    // If lucide-react is not installed in the pre-warmed offline cache, provide an offline SVG shim
    // and wire Vite alias so stitched components render cleanly with zero network access.
    if (!hasLucideInCache) {
      const shimPath = path.join(resolvedRoot, 'src', 'mocks', 'lucide-react.tsx');
      fs.mkdirSync(path.dirname(shimPath), { recursive: true });
      fs.writeFileSync(shimPath, OFFLINE_LUCIDE_SHIM, 'utf8');

      const viteConfigPath = path.join(resolvedRoot, 'vite.config.js');
      const offlineViteConfig = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'lucide-react': fileURLToPath(new URL('./src/mocks/lucide-react.tsx', import.meta.url)),
    },
  },
});
`;
      fs.writeFileSync(viteConfigPath, offlineViteConfig, 'utf8');
    }
  }

  emitLog(session, level, message) {
    const clean = stripAnsi(message).trim();
    if (!clean) return;
    const entry = { level, message: clean, timestamp: new Date().toISOString() };
    session.logs.push(entry);
    if (session.logs.length > MAX_LOG_HISTORY) {
      session.logs.splice(0, session.logs.length - MAX_LOG_HISTORY);
    }
    for (const res of session.subscribers) {
      writeSseEvent(res, 'log', entry);
    }
  }

  emitPhase(session, phase) {
    session.status = phase;
    for (const res of session.subscribers) {
      writeSseEvent(res, 'phase', { phase });
    }
  }

  emitReady(session) {
    session.status = 'ready';
    for (const res of session.subscribers) {
      writeSseEvent(res, 'ready', {
        id: session.id,
        previewUrl: session.previewUrl,
      });
    }
  }

  emitError(session, message) {
    session.status = 'error';
    session.error = message;
    this.emitLog(session, 'error', message);
    for (const res of session.subscribers) {
      writeSseEvent(res, 'sandbox-error', { message });
    }
  }

  async createOrUpdateSession({ sessionId, files, projectTitle }) {
    const validation = this.validateFilesPayload(files);
    if (!validation.ok) {
      const err = new Error(validation.reason);
      err.statusCode = 422;
      throw err;
    }

    const hasLucideInCache = fs.existsSync(path.join(this.cacheDir, 'lucide-react', 'package.json'));

    // Reuse existing active session if requested and still alive
    if (sessionId && this.sessions.has(sessionId)) {
      const existing = this.sessions.get(sessionId);
      if (existing && existing.status !== 'error' && existing.child && !existing.child.killed) {
        existing.lastActiveAt = Date.now();
        this.materializeFiles(existing.dir, files, hasLucideInCache);
        this.emitLog(
          existing,
          'success',
          `✓ Updated stitched files in isolated session ${existing.id} (${projectTitle || 'workspace'})`
        );
        return this.serializeSession(existing);
      }
    }

    // Enforce max concurrent sessions by evicting the oldest idle session
    if (this.sessions.size >= this.maxSessions) {
      let oldest = null;
      for (const s of this.sessions.values()) {
        if (!oldest || s.lastActiveAt < oldest.lastActiveAt) {
          oldest = s;
        }
      }
      if (oldest) {
        await this.disposeSession(oldest.id);
      }
    }

    const viteBin = this.getViteBinPath();
    if (!viteBin) {
      const err = new Error(
        `Offline Vite binary not found in cache directory (${this.cacheDir}). Run npm install or configure REPOSTITCH_SANDBOX_CACHE_DIR.`
      );
      err.statusCode = 503;
      throw err;
    }

    const id = `sbx_${crypto.randomBytes(8).toString('hex')}`;
    const dir = fs.mkdtempSync(path.join(this.tmpRoot, `repostitch-sandbox-${id}-`));
    const port = await findFreePort();
    const previewUrl = `/api/v1/sandbox/sessions/${id}/preview/`;
    const logsUrl = `/api/v1/sandbox/sessions/${id}/logs`;

    const session = {
      id,
      dir,
      port,
      previewUrl,
      logsUrl,
      status: 'booting',
      error: null,
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
      logs: [],
      subscribers: new Set(),
      child: null,
    };

    this.sessions.set(id, session);

    try {
      // Symlink pre-warmed node_modules so Vite operates 100% offline with zero npm registry calls
      const nmTarget = path.join(dir, 'node_modules');
      fs.symlinkSync(this.cacheDir, nmTarget, 'dir');

      this.materializeFiles(dir, files, hasLucideInCache);
      this.emitLog(
        session,
        'info',
        `[sandbox] Isolated session ${id} created (memory cap ${this.maxMemoryMb}MB, offline cache linked)`
      );

      this.spawnViteServer(session, viteBin);
      return this.serializeSession(session);
    } catch (err) {
      await this.disposeSession(id);
      throw err;
    }
  }

  spawnViteServer(session, viteBin) {
    const env = this.buildSanitizedChildEnv(session.dir);
    const args = [
      viteBin,
      '--host',
      '127.0.0.1',
      '--port',
      String(session.port),
      '--strictPort',
      '--base',
      session.previewUrl,
    ];

    this.emitPhase(session, 'booting');
    this.emitLog(session, 'info', `[vite] Starting local Vite dev server on 127.0.0.1:${session.port}...`);

    const child = spawn(process.execPath, args, {
      cwd: session.dir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    session.child = child;

    let readyDetected = false;
    const handleOutput = (chunk, level) => {
      const text = stripAnsi(chunk.toString('utf8'));
      for (const rawLine of text.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;
        this.emitLog(session, level, `[vite] ${line}`);
        if (!readyDetected && (/Local:\s+http:\/\//i.test(line) || /ready in\s+\d+/i.test(line))) {
          readyDetected = true;
          this.emitLog(session, 'success', `✓ Local Vite dev server ready at ${session.previewUrl}`);
          this.emitReady(session);
        }
      }
    };

    child.stdout?.on('data', (chunk) => handleOutput(chunk, 'info'));
    child.stderr?.on('data', (chunk) => handleOutput(chunk, 'warning'));

    child.on('error', (err) => {
      if (this.sessions.has(session.id)) {
        this.emitError(session, `Failed to spawn local Vite process: ${err.message}`);
      }
    });

    child.on('exit', (code, signal) => {
      if (this.sessions.has(session.id) && !readyDetected && session.status !== 'error') {
        this.emitError(
          session,
          `Local Vite dev server exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`
        );
      }
    });
  }

  serializeSession(session) {
    return {
      id: session.id,
      status: session.status,
      previewUrl: session.previewUrl,
      logsUrl: session.logsUrl,
      error: session.error,
    };
  }

  getSession(id) {
    const session = this.sessions.get(id);
    if (session) {
      session.lastActiveAt = Date.now();
    }
    return session || null;
  }

  attachLogStream(id, req, res) {
    const session = this.getSession(id);
    if (!session) return false;

    // Prevent server.requestTimeout from killing long-lived SSE connections
    req.setTimeout?.(0);
    res.setTimeout?.(0);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Replay buffered logs and current phase
    for (const entry of session.logs) {
      writeSseEvent(res, 'log', entry);
    }
    writeSseEvent(res, 'phase', { phase: session.status });
    if (session.status === 'ready') {
      writeSseEvent(res, 'ready', { id: session.id, previewUrl: session.previewUrl });
    } else if (session.status === 'error') {
      writeSseEvent(res, 'sandbox-error', { message: session.error || 'Sandbox failed' });
    }

    session.subscribers.add(res);
    const keepAlive = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(keepAlive);
        return;
      }
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 15_000);
    keepAlive.unref?.();

    const cleanup = () => {
      clearInterval(keepAlive);
      session.subscribers.delete(res);
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    return true;
  }

  proxyRequest(id, req, res) {
    const session = this.getSession(id);
    if (!session) {
      return false;
    }

    const upstreamReq = http.request(
      {
        hostname: '127.0.0.1',
        port: session.port,
        method: req.method,
        path: req.url,
        headers: {
          ...req.headers,
          host: `127.0.0.1:${session.port}`,
        },
      },
      (upstreamRes) => {
        const headers = { ...upstreamRes.headers };
        // Ensure same-origin preview never forces cross-origin isolation headers
        delete headers['cross-origin-opener-policy'];
        delete headers['cross-origin-embedder-policy'];
        res.writeHead(upstreamRes.statusCode || 502, headers);
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.on('error', (err) => {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            error: {
              code: 'sandbox_upstream_unavailable',
              message: `Local preview server not ready: ${err.message}`,
            },
          })
        );
      }
    });

    req.pipe(upstreamReq);
    return true;
  }

  async disposeSession(id) {
    const session = this.sessions.get(id);
    if (!session) return false;
    this.sessions.delete(id);

    for (const res of session.subscribers) {
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    }
    session.subscribers.clear();

    if (session.child && !session.child.killed) {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (!done) {
            done = true;
            resolve();
          }
        };
        session.child.once('exit', finish);
        try {
          session.child.kill('SIGTERM');
        } catch {
          finish();
        }
        const killer = setTimeout(() => {
          try {
            session.child.kill('SIGKILL');
          } catch {
            // ignore
          }
          finish();
        }, 1500);
        killer.unref?.();
      });
    }

    try {
      fs.rmSync(session.dir, { recursive: true, force: true });
    } catch {
      // ignore fs cleanup error
    }
    return true;
  }

  cleanupIdleSessions(now = Date.now()) {
    const expiredIds = [];
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.lastActiveAt >= this.idleTimeoutMs) {
        expiredIds.push(id);
      }
    }
    for (const id of expiredIds) {
      void this.disposeSession(id);
    }
    return expiredIds;
  }

  async disposeAll() {
    clearInterval(this.sweepTimer);
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.disposeSession(id)));
  }

  disposeAllSync() {
    clearInterval(this.sweepTimer);
    for (const [id, session] of this.sessions.entries()) {
      this.sessions.delete(id);
      try {
        if (session.child && !session.child.killed) {
          session.child.kill('SIGKILL');
        }
      } catch {
        // ignore
      }
      try {
        fs.rmSync(session.dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}
