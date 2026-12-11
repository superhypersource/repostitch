import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequestListener, dispatchApiRequest } from './app.mjs';
import {
  RepoStitchDb,
  hashPasswordScrypt,
  signWebhookPayload,
  verifyPasswordScrypt,
} from './db.mjs';

describe('RepoStitch full-stack HTTP API', () => {
  it('returns health, templates, and contact persistence', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    const health = await dispatchApiRequest({ method: 'GET', url: '/api/v1/health' }, db);
    expect(health.status).toBe(200);
    const healthJson = JSON.parse(health.body as string);
    expect(healthJson.status).toBe('ok');
    expect(healthJson.counts.projects).toBe(3);

    const tpl = await dispatchApiRequest({ method: 'GET', url: '/api/v1/templates' }, db);
    expect(tpl.status).toBe(200);
    expect(JSON.parse(tpl.body as string).data.length).toBeGreaterThanOrEqual(3);

    const contact = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/contact',
        body: JSON.stringify({
          name: 'Ada Lovelace',
          email: 'ada@acme.dev',
          message: 'Interested in self-hosted enterprise.',
        }),
      },
      db
    );
    expect(contact.status).toBe(201);
    expect(JSON.parse(contact.body as string).reference).toMatch(/^RS-/);
    expect(db.data.contacts).toHaveLength(1);
  });

  it('hashes passwords with scrypt and manages auth sessions', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    const signup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Grace Hopper',
          email: 'grace@navy.mil',
          password: 'password123',
          plan: 'pro',
        }),
      },
      db
    );
    expect(signup.status).toBe(201);
    const { token, user } = JSON.parse(signup.body as string);
    expect(user.email).toBe('grace@navy.mil');
    expect(db.data.org.plan).toBe('pro');

    const me = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { Authorization: `Bearer ${token}` },
      },
      db
    );
    expect(me.status).toBe(200);
    expect(JSON.parse(me.body as string).user.email).toBe('grace@navy.mil');

    const badLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'grace@navy.mil', password: 'wrong' }),
      },
      db
    );
    expect(badLogin.status).toBe(401);
  });

  it('enforces scoped API keys, runs stitch builds, exports zip, and signs webhooks', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const { token } = JSON.parse(login.body as string);
    const authHeaders = { Authorization: `Bearer ${token}` };

    // Register dry-run webhook
    const whRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/webhooks',
        headers: authHeaders,
        body: JSON.stringify({
          url: 'https://hooks.example.com/repostitch',
          events: ['build.ready'],
          dryRun: true,
        }),
      },
      db
    );
    expect(whRes.status).toBe(201);
    const webhookSecret = JSON.parse(whRes.body as string).data.secret;

    // Create a project and stitch it
    const created = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Fullstack App',
          repos: ['shadcn/ui', 'open-webui'],
          preset: 'obsidian',
        }),
      },
      db
    );
    expect(created.status).toBe(201);
    const projectId = JSON.parse(created.body as string).data.id;

    const stitch = await dispatchApiRequest(
      {
        method: 'POST',
        url: `/api/v1/projects/${projectId}/stitch`,
        headers: authHeaders,
        body: JSON.stringify({}),
      },
      db
    );
    expect(stitch.status).toBe(201);
    const build = JSON.parse(stitch.body as string);
    expect(build.status).toBe('ready');
    expect(db.data.webhooks[0].lastSignature).toMatch(/^sha256=/);
    expect(signWebhookPayload(webhookSecret, '{"test":1}')).toMatch(/^sha256=/);

    // Export build as a real ZIP archive
    const exported = await dispatchApiRequest(
      {
        method: 'GET',
        url: `/api/v1/builds/${build.id}/export`,
        headers: authHeaders,
      },
      db
    );
    expect(exported.status).toBe(200);
    const zip = await JSZip.loadAsync(exported.body as Buffer);
    expect(zip.file('package.json')).toBeTruthy();
    expect(zip.file('src/App.tsx')).toBeTruthy();

    // Create a limited-scope API key and verify audit:read is denied (403)
    const keyRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: authHeaders,
        body: JSON.stringify({ name: 'ReadOnly', scopes: ['projects:read'] }),
      },
      db
    );
    expect(keyRes.status).toBe(201);
    const apiKeyToken = JSON.parse(keyRes.body as string).token;

    const deniedAudit = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/audit',
        headers: { Authorization: `Bearer ${apiKeyToken}` },
      },
      db
    );
    expect(deniedAudit.status).toBe(403);
    expect(JSON.parse(deniedAudit.body as string).error.code).toBe('insufficient_scope');
  });
});

describe('Async scrypt, coalesced persistence, and non-blocking static serving', () => {
  const tempDirs: string[] = [];

  function makeTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('hashes and verifies passwords asynchronously without calling crypto.scryptSync on request paths', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const scryptSyncSpy = vi.spyOn(crypto, 'scryptSync');

    const directHash = await hashPasswordScrypt('secret-pass-42');
    expect(directHash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await verifyPasswordScrypt('secret-pass-42', directHash)).toBe(true);
    expect(await verifyPasswordScrypt('wrong-pass', directHash)).toBe(false);

    // Verify existing seed user hash asynchronously
    const demoLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    expect(demoLogin.status).toBe(200);

    // Sign up and log in without invoking crypto.scryptSync
    const signup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Margaret Hamilton',
          email: 'margaret@apollo.gov',
          password: 'guidance-computer',
        }),
      },
      db
    );
    expect(signup.status).toBe(201);

    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({
          email: 'margaret@apollo.gov',
          password: 'guidance-computer',
        }),
      },
      db
    );
    expect(login.status).toBe(200);
    expect(scryptSyncSpy).not.toHaveBeenCalled();
  });

  it('coalesces POST /v1/projects/:id/stitch writes into at most one atomic rename and flushes cleanly', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath, saveDebounceMs: 25 });
    await db.flush();

    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const { token } = JSON.parse(login.body as string);
    const authHeaders = { Authorization: `Bearer ${token}` };

    await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/webhooks',
        headers: authHeaders,
        body: JSON.stringify({
          url: 'https://hooks.example.com/repostitch',
          events: ['build.ready'],
          dryRun: true,
        }),
      },
      db
    );
    await db.flush();

    const renameSpy = vi.spyOn(fs.promises, 'rename');
    const writeFileSyncSpy = vi.spyOn(fs, 'writeFileSync');
    const renameSyncSpy = vi.spyOn(fs, 'renameSync');

    const stitch = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects/proj_1/stitch',
        headers: { Authorization: 'Bearer rsk_live_demo_ci_token' },
        body: JSON.stringify({}),
      },
      db
    );
    expect(stitch.status).toBe(201);

    await db.flush();

    expect(writeFileSyncSpy).not.toHaveBeenCalled();
    expect(renameSyncSpy).not.toHaveBeenCalled();
    expect(renameSpy).toHaveBeenCalledTimes(1);

    const [tmpSource, destTarget] = renameSpy.mock.calls[0];
    expect(String(destTarget)).toBe(filePath);
    expect(String(tmpSource)).not.toBe(`${filePath}.${process.pid}.tmp`);
    expect(String(tmpSource)).toContain(`${filePath}.${process.pid}.`);

    const onDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(onDisk).toEqual(db.data);
  });

  it('throttles apiKey.lastUsedAt disk persistence across 20 consecutive GET /v1/projects requests', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({
      filePath,
      saveDebounceMs: 5,
      lastUsedAtThrottleMs: 60_000,
    });
    await db.flush();

    const renameSpy = vi.spyOn(fs.promises, 'rename');
    const apiKeyHeaders = { Authorization: 'Bearer rsk_live_demo_ci_token' };

    let previousTimestamp = db.data.apiKeys[0].lastUsedAt;
    for (let i = 0; i < 20; i++) {
      const res = await dispatchApiRequest(
        {
          method: 'GET',
          url: '/api/v1/projects',
          headers: apiKeyHeaders,
        },
        db
      );
      expect(res.status).toBe(200);
      expect(db.data.apiKeys[0].lastUsedAt).toBeTruthy();
      expect(db.data.apiKeys[0].lastUsedAt >= previousTimestamp).toBe(true);
      previousTimestamp = db.data.apiKeys[0].lastUsedAt;
    }

    await db.flush();
    expect(renameSpy.mock.calls.length).toBeLessThanOrEqual(1);

    // Subsequent read-only requests within the throttle window trigger zero disk writes
    renameSpy.mockClear();
    for (let i = 0; i < 10; i++) {
      const res = await dispatchApiRequest(
        {
          method: 'GET',
          url: '/api/v1/projects',
          headers: apiKeyHeaders,
        },
        db
      );
      expect(res.status).toBe(200);
    }
    await db.flush();
    expect(renameSpy).not.toHaveBeenCalled();
  });

  it('retains dirty state and retries on the next flush when a disk write fails', async () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath, saveDebounceMs: 5 });
    await db.flush();

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const realRename = fs.promises.rename.bind(fs.promises);
    const renameSpy = vi
      .spyOn(fs.promises, 'rename')
      .mockRejectedValueOnce(new Error('EACCES: simulated failure'))
      .mockImplementation(realRename);

    db.data.org.name = 'Retry Labs';
    db.save();
    await db.flush();

    expect(errorSpy).toHaveBeenCalled();
    expect(db.isDirty).toBe(true);

    await db.flush();
    expect(db.isDirty).toBe(false);
    expect(renameSpy).toHaveBeenCalledTimes(2);
    const onDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(onDisk.org.name).toBe('Retry Labs');
  });

  it('serves static files and SPA fallback using fs.promises.stat without sync fs calls', async () => {
    const distDir = makeTempDir();
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>RepoStitch</title>');
    fs.mkdirSync(path.join(distDir, 'assets'));
    fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("ok");');

    const db = new RepoStitchDb({ inMemory: true });
    const listener = createRequestListener({ db, distDir, serveStatic: true });
    const server = http.createServer((req, res) => {
      void listener(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      const base = `http://127.0.0.1:${addr.port}`;

      const existsSyncSpy = vi.spyOn(fs, 'existsSync');
      const statSyncSpy = vi.spyOn(fs, 'statSync');

      const jsRes = await fetch(`${base}/assets/app.js`);
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers.get('content-type')).toBe('application/javascript; charset=utf-8');
      expect(jsRes.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(jsRes.headers.get('cross-origin-embedder-policy')).toBe('credentialless');
      expect(await jsRes.text()).toBe('console.log("ok");');

      const spaRes = await fetch(`${base}/workspace/proj_1`);
      expect(spaRes.status).toBe(200);
      expect(spaRes.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await spaRes.text()).toContain('<title>RepoStitch</title>');

      const dirRes = await fetch(`${base}/assets`);
      expect(dirRes.status).toBe(200);
      expect(dirRes.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await dirRes.text()).toContain('<title>RepoStitch</title>');

      expect(existsSyncSpy).not.toHaveBeenCalled();
      expect(statSyncSpy).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('hashes API keys with async scrypt and immediately rejects revoked keys', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const scryptSyncSpy = vi.spyOn(crypto, 'scryptSync');

    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const { token } = JSON.parse(login.body as string);
    const authHeaders = { Authorization: `Bearer ${token}` };

    const keyRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Scrypt Key', scopes: ['projects:read'] }),
      },
      db
    );
    expect(keyRes.status).toBe(201);
    const { data: createdKey, token: rawApiKey } = JSON.parse(keyRes.body as string);
    const storedKey = db.data.apiKeys.find((k: { id: string }) => k.id === createdKey.id);
    expect(storedKey.tokenHash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);

    // First and second requests succeed (second hits the verified-token cache)
    const first = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/projects',
        headers: { Authorization: `Bearer ${rawApiKey}` },
      },
      db
    );
    expect(first.status).toBe(200);

    const second = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/projects',
        headers: { Authorization: `Bearer ${rawApiKey}` },
      },
      db
    );
    expect(second.status).toBe(200);

    // Revoking the key must immediately reject subsequent requests
    const revoke = await dispatchApiRequest(
      {
        method: 'DELETE',
        url: `/api/v1/api-keys/${createdKey.id}`,
        headers: authHeaders,
      },
      db
    );
    expect(revoke.status).toBe(200);

    const afterRevoke = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/projects',
        headers: { Authorization: `Bearer ${rawApiKey}` },
      },
      db
    );
    expect(afterRevoke.status).toBe(401);
    expect(scryptSyncSpy).not.toHaveBeenCalled();
  });
});
