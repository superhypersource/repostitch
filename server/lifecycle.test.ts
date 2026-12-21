import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRequestListener, createWebhookDispatcher, dispatchApiRequest } from './app.mjs';
import { RepoStitchDb } from './db.mjs';
import { attachServerErrorHandler, createHttpLifecycle } from './lifecycle.mjs';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function httpGet(
  port: number,
  urlPath: string,
  agent?: http.Agent
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method: 'GET',
        agent,
        headers: { Connection: 'keep-alive' },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, headers: res.headers, body });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.chmodSync(dir, 0o755);
    } catch {
      // ignore
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('RepoStitch service lifecycle and health probes', () => {
  it('returns 200 when ready and writable, and 503 when draining', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    let draining = false;

    const okRes = await dispatchApiRequest(
      { method: 'GET', url: '/v1/health' },
      db,
      { isDraining: () => draining }
    );
    expect(okRes.status).toBe(200);
    const okBody = JSON.parse(okRes.body as string);
    expect(okBody.status).toBe('ok');
    expect(okBody.ready).toBe(true);
    expect(okBody.draining).toBe(false);
    expect(okBody.storage_writable).toBe(true);

    draining = true;
    const drainingRes = await dispatchApiRequest(
      { method: 'GET', url: '/v1/health' },
      db,
      { isDraining: () => draining }
    );
    expect(drainingRes.status).toBe(503);
    expect(drainingRes.headers.Connection).toBe('close');
    const drainingBody = JSON.parse(drainingRes.body as string);
    expect(drainingBody.status).toBe('draining');
    expect(drainingBody.ready).toBe(false);
    expect(drainingBody.draining).toBe(true);
  });

  it('returns 503 on GET /v1/health when file storage path is not writable', async () => {
    const dir = makeTempDir('repostitch-ro-');
    const dbFile = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath: dbFile });

    const readyRes = await dispatchApiRequest({ method: 'GET', url: '/api/v1/health' }, db);
    expect(readyRes.status).toBe(200);

    fs.chmodSync(dbFile, 0o444);
    fs.chmodSync(dir, 0o555);
    try {
      const unhealthyRes = await dispatchApiRequest({ method: 'GET', url: '/api/v1/health' }, db);
      expect(unhealthyRes.status).toBe(503);
      const body = JSON.parse(unhealthyRes.body as string);
      expect(body.status).toBe('unhealthy');
      expect(body.ready).toBe(false);
      expect(body.storage_writable).toBe(false);
      expect(body.storage_error).toBeTruthy();
    } finally {
      fs.chmodSync(dir, 0o755);
      fs.chmodSync(dbFile, 0o644);
    }
  });

  it('drains health probe to 503 and enforces shutdown deadline under active keep-alive traffic', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    let lifecycle: ReturnType<typeof createHttpLifecycle> | null = null;
    const listener = createRequestListener({
      db,
      serveStatic: false,
      isDraining: () => Boolean(lifecycle?.isDraining()),
    });

    const server = http.createServer((req, res) => {
      if (req.url === '/slow') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.write('holding');
        return;
      }
      void listener(req, res);
    });

    lifecycle = createHttpLifecycle(server, {
      serviceName: 'repostitch-test',
      shutdownTimeoutMs: 150,
      stderr: { write: () => true } as unknown as NodeJS.WriteStream,
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    // Open a slow active connection so server.close() cannot finish until forced by deadline.
    const slowSocket = net.createConnection({ host: '127.0.0.1', port });
    await new Promise<void>((resolve) => slowSocket.once('connect', () => resolve()));
    slowSocket.write('GET /slow HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n');
    await new Promise<void>((resolve) => slowSocket.once('data', () => resolve()));

    const started = Date.now();
    const shutdownPromise = lifecycle.shutdown('SIGTERM');
    expect(lifecycle.isDraining()).toBe(true);

    // Health check dispatched while draining returns 503.
    const probe = await dispatchApiRequest(
      { method: 'GET', url: '/v1/health' },
      db,
      { isDraining: () => lifecycle!.isDraining() }
    );
    expect(probe.status).toBe(503);

    const result = await shutdownPromise;
    const elapsed = Date.now() - started;
    expect(result.forced).toBe(true);
    expect(elapsed).toBeLessThan(1500);
    slowSocket.destroy();
  });

  it('handles server bind errors cleanly via attachServerErrorHandler', async () => {
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
    const addr = blocker.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const server = http.createServer();
    let capturedMessage = '';
    const errors: string[] = [];

    attachServerErrorHandler(server, {
      host: '127.0.0.1',
      port,
      serviceName: 'repostitch',
      stderr: {
        write: (chunk: string) => {
          errors.push(chunk);
          return true;
        },
      } as unknown as NodeJS.WriteStream,
      onError: (_err: unknown, message: string) => {
        capturedMessage = message;
      },
    });

    try {
      await new Promise<void>((resolve) => {
        server.once('error', () => resolve());
        server.listen(port, '127.0.0.1');
      });
      expect(capturedMessage).toMatch(/EADDRINUSE/i);
      expect(errors.join('')).toMatch(/already in use/i);
    } finally {
      blocker.close();
    }
  });

  it('exits non-zero without stack trace on EADDRINUSE and exits cleanly on SIGTERM with keep-alive traffic', async () => {
    const dir = makeTempDir('repostitch-proc-');
    const dbFile = path.join(dir, 'repostitch.db.json');
    const port = await getFreePort();
    const serverEntry = path.resolve(process.cwd(), 'server', 'index.mjs');

    // 1. Occupied port test
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(port, '127.0.0.1', () => resolve()));
    try {
      const bindFail = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
        const child = spawn(process.execPath, [serverEntry], {
          env: {
            ...process.env,
            HOST: '127.0.0.1',
            PORT: String(port),
            REPOSTITCH_DATA_FILE: dbFile,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderr = '';
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
          stderr += chunk;
        });
        child.on('exit', (code) => resolve({ code, stderr }));
      });
      expect(bindFail.code).not.toBe(0);
      expect(bindFail.stderr).toMatch(/EADDRINUSE/i);
      expect(bindFail.stderr).not.toMatch(/at Server\.listen|node:events/);
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }

    // 2. Live SIGTERM test under keep-alive connection
    const child = spawn(process.execPath, [serverEntry], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(port),
        REPOSTITCH_DATA_FILE: dbFile,
        REPOSTITCH_SHUTDOWN_TIMEOUT_MS: '500',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server failed to start in time')), 5000);
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
        if (stdout.includes('listening on')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited early with code ${code}`));
      });
    });

    const keepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    try {
      const health = await httpGet(port, '/v1/health', keepAliveAgent);
      expect(health.status).toBe(200);

      const started = Date.now();
      const exitPromise = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
        child.once('exit', (code, signal) => resolve({ code, signal }));
      });

      child.kill('SIGTERM');
      const { code, signal } = await exitPromise;
      const elapsed = Date.now() - started;

      if (process.platform !== 'win32') {
        // Windows has no POSIX SIGTERM delivery: child.kill('SIGTERM') terminates
        // the process forcefully, so only assert graceful drain on POSIX.
        expect(signal).toBeNull();
        expect(code).toBe(0);
      }
      expect(elapsed).toBeLessThan(2000);
    } finally {
      keepAliveAgent.destroy();
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
    }
  });

  it('drains in-flight background webhook deliveries during SIGTERM shutdown and flushes DB before completing', async () => {
    const dir = makeTempDir('repostitch-wh-drain-');
    const dbFile = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath: dbFile, saveDebounceMs: 500 });
    const webhookDispatcher = createWebhookDispatcher({ concurrency: 5 });

    db.data.webhooks.push({
      id: 'wh_shutdown_1',
      url: 'https://hooks.example.test/build-ready',
      events: ['build.ready'],
      secret: 'whsec_shutdown_secret',
      dryRun: false,
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    });

    let deliveryFinished = false;
    let lifecycle: ReturnType<typeof createHttpLifecycle> | null = null;
    const listener = createRequestListener({
      db,
      serveStatic: false,
      isDraining: () => Boolean(lifecycle?.isDraining()),
      webhookDispatcher,
      webhookLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      webhookFetchImpl: async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
        deliveryFinished = true;
        return { ok: true, status: 200 };
      },
    });

    const server = http.createServer((req, res) => {
      void listener(req, res);
    });

    let drainOutcome: { drained: boolean; inFlight: number; pending: number } | null = null;
    lifecycle = createHttpLifecycle(server, {
      serviceName: 'repostitch-test',
      shutdownTimeoutMs: 1000,
      stderr: { write: () => true } as unknown as NodeJS.WriteStream,
      onShutdownComplete: async ({ remainingTimeoutMs }: { remainingTimeoutMs: number }) => {
        drainOutcome = await webhookDispatcher.drain(remainingTimeoutMs);
        await db.flush();
      },
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    // Log in and trigger POST /api/v1/projects/proj_1/stitch over real HTTP
    const loginRes = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
    });
    const { token } = (await loginRes.json()) as { token: string };

    const stitchStarted = performance.now();
    const stitchRes = await fetch(`http://127.0.0.1:${port}/api/v1/projects/proj_1/stitch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const stitchElapsedMs = performance.now() - stitchStarted;

    expect(stitchRes.status).toBe(201);
    expect(stitchElapsedMs).toBeLessThan(80);
    expect(deliveryFinished).toBe(false);
    expect(webhookDispatcher.getStats().inFlight).toBe(1);

    // Initiate SIGTERM shutdown while webhook delivery is still in flight
    await lifecycle.shutdown('SIGTERM');

    expect(deliveryFinished).toBe(true);
    expect(drainOutcome).toEqual({ drained: true, inFlight: 0, pending: 0 });
    expect(db.dirty).toBe(false);

    const persisted = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    expect(persisted.webhooks[0].lastSignature).toMatch(/^sha256=/);
    expect(persisted.webhooks[0].lastDeliveryAt).toBeTruthy();
  });

  it('does not block SIGTERM shutdown beyond shutdownTimeoutMs when a background webhook hangs', async () => {
    const dir = makeTempDir('repostitch-wh-hang-');
    const dbFile = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath: dbFile });
    const webhookDispatcher = createWebhookDispatcher({ concurrency: 5 });

    db.data.webhooks.push({
      id: 'wh_hang',
      url: 'https://hang.example.test/build-ready',
      events: ['build.ready'],
      secret: 'whsec_hang_secret',
      dryRun: false,
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    });

    let releaseHangingFetch: (() => void) | null = null;
    const hangingFetchPromise = new Promise<void>((resolve) => {
      releaseHangingFetch = resolve;
    });

    let lifecycle: ReturnType<typeof createHttpLifecycle> | null = null;
    const listener = createRequestListener({
      db,
      serveStatic: false,
      isDraining: () => Boolean(lifecycle?.isDraining()),
      webhookDispatcher,
      webhookLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      webhookFetchImpl: async () => {
        await hangingFetchPromise;
        return { ok: true, status: 200 };
      },
    });

    const server = http.createServer((req, res) => {
      void listener(req, res);
    });

    let drainOutcome: { drained: boolean; inFlight: number; pending: number } | null = null;
    lifecycle = createHttpLifecycle(server, {
      serviceName: 'repostitch-test',
      shutdownTimeoutMs: 150,
      stderr: { write: () => true } as unknown as NodeJS.WriteStream,
      onShutdownComplete: async ({ remainingTimeoutMs }: { remainingTimeoutMs: number }) => {
        drainOutcome = await webhookDispatcher.drain(remainingTimeoutMs);
        await db.flush();
      },
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const loginRes = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      });
      const { token } = (await loginRes.json()) as { token: string };

      const stitchRes = await fetch(`http://127.0.0.1:${port}/api/v1/projects/proj_1/stitch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      expect(stitchRes.status).toBe(201);

      const started = Date.now();
      await lifecycle.shutdown('SIGTERM');
      const elapsedMs = Date.now() - started;

      expect(drainOutcome).toEqual({ drained: false, inFlight: 1, pending: 0 });
      expect(elapsedMs).toBeLessThan(1000);
    } finally {
      releaseHangingFetch?.();
      await webhookDispatcher.drain(500);
    }
  });
});
