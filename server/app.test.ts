import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createRequestListener,
  dispatchApiRequest,
  emitWebhookEvent,
  escapeHtml,
  generateStitchZipFiles,
  isBlockedIp,
  validateWebhookTarget,
} from './app.mjs';
import {
  RepoStitchDb,
  hashPasswordScrypt,
  signWebhookPayload,
  verifyPasswordScrypt,
} from './db.mjs';

async function withHttpServer(
  listener: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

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

  it('requires member invites for signup, hashes passwords with scrypt, and never mutates org.plan', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const initialPlan = db.data.org.plan;

    // Uninvited signup must be rejected with 403 and leave org.plan unchanged
    const uninvited = await dispatchApiRequest(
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
    expect(uninvited.status).toBe(403);
    expect(JSON.parse(uninvited.body as string).error.code).toBe('invite_required');
    expect(db.data.org.plan).toBe(initialPlan);

    // Owner invites Grace Hopper
    const ownerLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    expect(ownerLogin.status).toBe(200);
    const ownerToken = JSON.parse(ownerLogin.body as string).token;

    const invite = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'Grace Hopper', email: 'grace@navy.mil', role: 'member' }),
      },
      db
    );
    expect(invite.status).toBe(201);

    // Invited signup succeeds and still does not mutate org.plan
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
    expect(db.data.org.plan).toBe(initialPlan);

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
    expect(JSON.parse(me.body as string).role).toBe('member');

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

  it('skips demo seeding in production unless REPOSTITCH_DEMO_MODE=true', async () => {
    const prodDb = new RepoStitchDb({
      inMemory: true,
      env: { NODE_ENV: 'production' },
    });
    expect(prodDb.data.users).toHaveLength(0);
    expect(prodDb.data.apiKeys).toHaveLength(0);
    expect(prodDb.data.members).toHaveLength(0);

    const demoLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      prodDb
    );
    expect(demoLogin.status).toBe(401);

    const demoKeyProjects = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/projects',
        headers: { Authorization: 'Bearer rsk_live_demo_ci_token' },
      },
      prodDb
    );
    expect(demoKeyProjects.status).toBe(401);

    // Explicit REPOSTITCH_DEMO_MODE=true re-enables demo credentials even in production
    const demoOverrideDb = new RepoStitchDb({
      inMemory: true,
      env: { NODE_ENV: 'production', REPOSTITCH_DEMO_MODE: 'true' },
    });
    expect(demoOverrideDb.data.users.some((u: { email: string }) => u.email === 'demo@repostitch.dev')).toBe(true);
    expect(demoOverrideDb.data.apiKeys).toHaveLength(1);
  });

  it('supports initial owner bootstrap via env vars or one-time signup and locks afterward', async () => {
    // 1. Env var bootstrap
    const envBootDb = new RepoStitchDb({
      inMemory: true,
      env: {
        NODE_ENV: 'production',
        REPOSTITCH_ADMIN_EMAIL: 'owner@acme.dev',
        REPOSTITCH_ADMIN_PASSWORD: 'super-secret-password',
      },
    });
    expect(envBootDb.data.users).toHaveLength(1);
    expect(envBootDb.data.members).toHaveLength(1);
    expect(envBootDb.data.members[0].role).toBe('owner');

    const envOwnerLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'owner@acme.dev', password: 'super-secret-password' }),
      },
      envBootDb
    );
    expect(envOwnerLogin.status).toBe(200);

    // Subsequent uninvited signup is blocked
    const blockedAfterEnv = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Attacker',
          email: 'attacker@evil.example',
          password: 'password123',
        }),
      },
      envBootDb
    );
    expect(blockedAfterEnv.status).toBe(403);

    // 2. One-time bootstrap signup on empty production DB
    const emptyProdDb = new RepoStitchDb({
      inMemory: true,
      env: { NODE_ENV: 'production' },
    });
    const firstSignup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Initial Owner',
          email: 'founder@acme.dev',
          password: 'founder-password-123',
          plan: 'pro',
        }),
      },
      emptyProdDb
    );
    expect(firstSignup.status).toBe(201);
    expect(emptyProdDb.data.members[0].role).toBe('owner');
    expect(emptyProdDb.data.org.plan).toBe('team');

    const { token: ownerToken } = JSON.parse(firstSignup.body as string);
    const ownerAudit = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/audit',
        headers: { Authorization: `Bearer ${ownerToken}` },
      },
      emptyProdDb
    );
    expect(ownerAudit.status).toBe(200);

    // Second uninvited signup is now locked
    const secondSignup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Uninvited User',
          email: 'uninvited@evil.example',
          password: 'password123',
        }),
      },
      emptyProdDb
    );
    expect(secondSignup.status).toBe(403);
  });

  it('enforces member RBAC scopes and denies suspended or missing members', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    const ownerLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const ownerHeaders = { Authorization: `Bearer ${JSON.parse(ownerLogin.body as string).token}` };

    // Invite a viewer and a member
    const inviteViewer = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: ownerHeaders,
        body: JSON.stringify({ name: 'Vic Viewer', email: 'viewer@acme.dev', role: 'viewer' }),
      },
      db
    );
    expect(inviteViewer.status).toBe(201);
    const viewerMemberId = JSON.parse(inviteViewer.body as string).data.id;

    const inviteMember = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: ownerHeaders,
        body: JSON.stringify({ name: 'Dev Member', email: 'dev@acme.dev', role: 'member' }),
      },
      db
    );
    expect(inviteMember.status).toBe(201);

    // Both complete signup
    const viewerSignup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Vic Viewer',
          email: 'viewer@acme.dev',
          password: 'viewer-password-1',
        }),
      },
      db
    );
    expect(viewerSignup.status).toBe(201);
    const viewerHeaders = { Authorization: `Bearer ${JSON.parse(viewerSignup.body as string).token}` };

    const memberSignup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Dev Member',
          email: 'dev@acme.dev',
          password: 'member-password-1',
        }),
      },
      db
    );
    expect(memberSignup.status).toBe(201);
    const memberHeaders = { Authorization: `Bearer ${JSON.parse(memberSignup.body as string).token}` };

    // Viewer can read projects but cannot write projects or access admin endpoints
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: viewerHeaders }, db)).status).toBe(200);
    expect(
      (
        await dispatchApiRequest(
          { method: 'POST', url: '/api/v1/projects', headers: viewerHeaders, body: JSON.stringify({ name: 'Blocked' }) },
          db
        )
      ).status
    ).toBe(403);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/audit', headers: viewerHeaders }, db)).status).toBe(403);
    expect(
      (
        await dispatchApiRequest(
          { method: 'POST', url: '/api/v1/api-keys', headers: viewerHeaders, body: JSON.stringify({ name: 'Nope' }) },
          db
        )
      ).status
    ).toBe(403);
    expect(
      (
        await dispatchApiRequest(
          { method: 'PATCH', url: '/api/v1/org', headers: viewerHeaders, body: JSON.stringify({ name: 'Hacked' }) },
          db
        )
      ).status
    ).toBe(403);

    // Member can create projects and run stitches, but gets 403 on admin endpoints
    const memberProject = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/projects', headers: memberHeaders, body: JSON.stringify({ name: 'Member App' }) },
      db
    );
    expect(memberProject.status).toBe(201);
    const memberProjectId = JSON.parse(memberProject.body as string).data.id;
    expect(
      (
        await dispatchApiRequest(
          { method: 'POST', url: `/api/v1/projects/${memberProjectId}/stitch`, headers: memberHeaders, body: JSON.stringify({}) },
          db
        )
      ).status
    ).toBe(201);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/audit', headers: memberHeaders }, db)).status).toBe(403);
    expect(
      (
        await dispatchApiRequest(
          { method: 'POST', url: '/api/v1/api-keys', headers: memberHeaders, body: JSON.stringify({ name: 'Nope' }) },
          db
        )
      ).status
    ).toBe(403);
    expect(
      (
        await dispatchApiRequest(
          { method: 'PATCH', url: '/api/v1/org', headers: memberHeaders, body: JSON.stringify({ name: 'Hacked' }) },
          db
        )
      ).status
    ).toBe(403);

    // Suspending the viewer immediately invalidates their session and blocks login
    const suspend = await dispatchApiRequest(
      {
        method: 'PATCH',
        url: `/api/v1/org/members/${viewerMemberId}`,
        headers: ownerHeaders,
        body: JSON.stringify({ status: 'suspended' }),
      },
      db
    );
    expect(suspend.status).toBe(200);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: viewerHeaders }, db)).status).toBe(401);
    expect(
      (
        await dispatchApiRequest(
          {
            method: 'POST',
            url: '/api/v1/auth/login',
            body: JSON.stringify({ email: 'viewer@acme.dev', password: 'viewer-password-1' }),
          },
          db
        )
      ).status
    ).toBe(403);
  });

  it('emits Access-Control-Allow-Origin only for exact allowlisted origins', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const listener = createRequestListener({
      db,
      serveStatic: false,
      allowedOrigins: 'https://studio.repostitch.dev, http://localhost:5173',
    });

    await withHttpServer(listener, async (baseUrl) => {
      // Untrusted origin receives no Access-Control-Allow-Origin header
      const untrustedRes = await fetch(`${baseUrl}/api/v1/health`, {
        headers: { Origin: 'https://untrusted.example' },
      });
      expect(untrustedRes.status).toBe(200);
      expect(untrustedRes.headers.get('access-control-allow-origin')).toBeNull();

      // Prefix/suffix spoofed origin also receives no Access-Control-Allow-Origin header
      const spoofedRes = await fetch(`${baseUrl}/api/v1/health`, {
        headers: { Origin: 'https://studio.repostitch.dev.evil.example' },
      });
      expect(spoofedRes.status).toBe(200);
      expect(spoofedRes.headers.get('access-control-allow-origin')).toBeNull();

      // Exact allowlisted origin receives Access-Control-Allow-Origin
      const allowedRes = await fetch(`${baseUrl}/api/v1/health`, {
        headers: { Origin: 'https://studio.repostitch.dev' },
      });
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.headers.get('access-control-allow-origin')).toBe(
        'https://studio.repostitch.dev'
      );
      expect(allowedRes.headers.get('vary')).toContain('Origin');
    });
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
    const { token: ownerToken } = JSON.parse(demoLogin.body as string);

    // Invite user first (signup requires an active invitation when an owner exists)
    const invite = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({
          name: 'Margaret Hamilton',
          email: 'margaret@apollo.gov',
          role: 'member',
        }),
      },
      db
    );
    expect(invite.status).toBe(201);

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

    // No disk writes occur during read-only rsk_* requests before flush
    expect(renameSpy).not.toHaveBeenCalled();

    await db.flush();
    expect(renameSpy).toHaveBeenCalledTimes(1);

    // Subsequent read-only requests within the flush window trigger zero disk writes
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
    expect(renameSpy).not.toHaveBeenCalled();
    db.dirty = false;
    await db.flush();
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

interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function sendRawHttpRequest(
  port: number,
  options: {
    method?: string;
    path: string;
    headers?: Record<string, string | number>;
    body?: string | Buffer;
  }
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method: options.method || 'GET',
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', (err) => {
      // Ignore write EPIPE/ECONNRESET if the server already responded with 413 and closed the socket.
      if ((err as NodeJS.ErrnoException).code === 'EPIPE' || (err as NodeJS.ErrnoException).code === 'ECONNRESET') {
        return;
      }
      reject(err);
    });
    if (options.body !== undefined) {
      req.end(options.body);
    } else {
      req.end();
    }
  });
}

async function startTestServer(options: Parameters<typeof createRequestListener>[0] = {}) {
  const listener = createRequestListener({ serveStatic: false, ...options });
  const server = http.createServer((req, res) => {
    void listener(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }
  return { server, port: address.port };
}

describe('createRequestListener HTTP error boundaries and body limits', () => {
  const servers: http.Server[] = [];
  const tempDirs: string[] = [];
  const originalMaxBodyEnv = process.env.REPOSTITCH_MAX_BODY_BYTES;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (originalMaxBodyEnv === undefined) {
      delete process.env.REPOSTITCH_MAX_BODY_BYTES;
    } else {
      process.env.REPOSTITCH_MAX_BODY_BYTES = originalMaxBodyEnv;
    }
    while (servers.length > 0) {
      const server = servers.pop()!;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles malformed percent-encoded URIs safely with auth-before-decode and zero unhandledRejections', async () => {
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);

    try {
      const db = new RepoStitchDb({ inMemory: true });
      const { server, port } = await startTestServer({ db });
      servers.push(server);

      // Unauthenticated requests to malformed project and member routes must return 401 before decoding.
      for (const reqSpec of [
        { method: 'GET', path: '/api/v1/projects/%' },
        { method: 'GET', path: '/api/v1/projects/%E0%A4%A' },
        { method: 'PATCH', path: '/api/v1/projects/%' },
        { method: 'DELETE', path: '/api/v1/projects/%' },
        { method: 'PATCH', path: '/api/v1/org/members/%' },
        { method: 'DELETE', path: '/api/v1/org/members/%' },
      ]) {
        const res = await sendRawHttpRequest(port, reqSpec);
        expect(res.status).toBe(401);
        const json = JSON.parse(res.body);
        expect(json.error.code).toBe('unauthorized');
        expect(json.error.request_id).toMatch(/^req_/);
      }

      // Sign in as demo user and verify all six parameterized routes return 400 invalid_uri.
      const loginRes = await sendRawHttpRequest(port, {
        method: 'POST',
        path: '/api/v1/auth/login',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      });
      expect(loginRes.status).toBe(200);
      const { token } = JSON.parse(loginRes.body);
      const authHeaders = { Authorization: `Bearer ${token}` };

      for (const reqSpec of [
        { method: 'GET', path: '/api/v1/projects/%' },
        { method: 'GET', path: '/api/v1/projects/%E0%A4%A' },
        { method: 'PATCH', path: '/api/v1/projects/%' },
        { method: 'DELETE', path: '/api/v1/projects/%' },
        { method: 'POST', path: '/api/v1/projects/%/stitch' },
        { method: 'GET', path: '/api/v1/builds/%' },
        { method: 'GET', path: '/api/v1/builds/%/export' },
        { method: 'PATCH', path: '/api/v1/org/members/%' },
        { method: 'DELETE', path: '/api/v1/org/members/%' },
        { method: 'DELETE', path: '/api/v1/api-keys/%' },
      ]) {
        const res = await sendRawHttpRequest(port, {
          ...reqSpec,
          headers: authHeaders,
        });
        expect(res.status).toBe(400);
        const json = JSON.parse(res.body);
        expect(json.error.code).toBe('invalid_uri');
        expect(json.error.message).toBeTruthy();
        expect(json.error.request_id).toMatch(/^req_/);
      }

      // Server remains healthy and serves subsequent traffic.
      const health = await sendRawHttpRequest(port, { method: 'GET', path: '/api/v1/health' });
      expect(health.status).toBe(200);
      expect(rejections).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  it('rejects 2 MiB POST bodies with HTTP 413 payload_too_large and aborts streaming payloads early', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const { server, port } = await startTestServer({ db });
    servers.push(server);

    const loginRes = await sendRawHttpRequest(port, {
      method: 'POST',
      path: '/api/v1/auth/login',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
    });
    const { token } = JSON.parse(loginRes.body);

    const twoMiBPayload = JSON.stringify({
      name: 'Oversized',
      email: 'big@example.com',
      message: 'x'.repeat(2 * 1024 * 1024),
    });

    // 1. 2 MiB POST to /api/v1/contact with Content-Length
    const contactRes = await sendRawHttpRequest(port, {
      method: 'POST',
      path: '/api/v1/contact',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(twoMiBPayload),
      },
      body: twoMiBPayload,
    });
    expect(contactRes.status).toBe(413);
    const contactJson = JSON.parse(contactRes.body);
    expect(contactJson.error.code).toBe('payload_too_large');
    expect(contactJson.error.request_id).toMatch(/^req_/);

    // 2. 2 MiB POST to /api/v1/projects
    const projectRes = await sendRawHttpRequest(port, {
      method: 'POST',
      path: '/api/v1/projects',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(twoMiBPayload),
      },
      body: twoMiBPayload,
    });
    expect(projectRes.status).toBe(413);
    expect(JSON.parse(projectRes.body).error.code).toBe('payload_too_large');

    // 3. Chunked streaming body (no Content-Length) aborts early without waiting for req.end()
    process.env.REPOSTITCH_MAX_BODY_BYTES = '1024';
    const { server: smallServer, port: smallPort } = await startTestServer({ db });
    servers.push(smallServer);

    const streamResult = await new Promise<HttpResponse>((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: smallPort,
          method: 'POST',
          path: '/api/v1/contact',
          headers: {
            'Content-Type': 'application/json',
            'Transfer-Encoding': 'chunked',
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
          res.on('end', () => {
            resolve({
              status: res.statusCode || 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        }
      );
      req.on('error', (err) => {
        if ((err as NodeJS.ErrnoException).code === 'EPIPE' || (err as NodeJS.ErrnoException).code === 'ECONNRESET') {
          return;
        }
        reject(err);
      });

      // Write slightly over 1024 bytes without calling req.end(); server must reply 413 immediately.
      req.write('{"message":"' + 'a'.repeat(1500));
    });

    expect(streamResult.status).toBe(413);
    expect(JSON.parse(streamResult.body).error.code).toBe('payload_too_large');
  });

  it('catches unexpected exceptions inside dispatchApiRequest and returns sanitized HTTP 500 JSON', async () => {
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const realDb = new RepoStitchDb({ inMemory: true });
      let shouldThrow = true;
      const flakyDb = {
        inMemory: true,
        get data() {
          if (shouldThrow) {
            throw new Error('SENSITIVE_DB_SECRET_FAILURE');
          }
          return realDb.data;
        },
      };

      const { server, port } = await startTestServer({ db: flakyDb });
      servers.push(server);

      const errorRes = await sendRawHttpRequest(port, {
        method: 'GET',
        path: '/api/v1/health',
      });
      expect(errorRes.status).toBe(500);
      expect(errorRes.body).not.toContain('SENSITIVE_DB_SECRET_FAILURE');
      expect(errorRes.body).not.toContain('at ');
      const errorJson = JSON.parse(errorRes.body);
      expect(errorJson.error.code).toBe('internal_error');
      expect(errorJson.error.message).toBeTruthy();
      expect(errorJson.error.request_id).toMatch(/^req_/);

      // Process stays alive and serves subsequent requests normally.
      shouldThrow = false;
      const okRes = await sendRawHttpRequest(port, {
        method: 'GET',
        path: '/api/v1/health',
      });
      expect(okRes.status).toBe(200);
      expect(JSON.parse(okRes.body).status).toBe('ok');
      expect(rejections).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  it('preserves static file serving with cross-origin isolation headers', async () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-dist-'));
    tempDirs.push(distDir);
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><h1>RepoStitch</h1>');

    const db = new RepoStitchDb({ inMemory: true });
    const { server, port } = await startTestServer({ db, distDir, serveStatic: true });
    servers.push(server);

    const res = await sendRawHttpRequest(port, { method: 'GET', path: '/' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['cross-origin-embedder-policy']).toBe('credentialless');
    expect(res.body).toContain('RepoStitch');
  });
});

describe('Webhook SSRF protection and outbound fetch hardening', () => {
  async function loginDemo(db: RepoStitchDb) {
    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const { token } = JSON.parse(login.body as string);
    return { Authorization: `Bearer ${token}` };
  }

  it('rejects loopback, private, metadata, CGNAT, ULA, multicast, and IPv4-mapped IPv6 URLs with HTTP 422', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const authHeaders = await loginDemo(db);

    const blockedUrls = [
      'http://127.0.0.1',
      'http://[::1]',
      'http://169.254.169.254',
      'http://10.0.0.1',
      'http://[::ffff:127.0.0.1]',
      'https://127.0.0.1/canary',
      'https://[::1]/canary',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.1/internal',
      'https://172.16.0.1/internal',
      'https://192.168.1.1/internal',
      'https://100.64.0.1/cgnat',
      'https://0.0.0.0/unspec',
      'https://224.0.0.1/multicast',
      'https://[::ffff:127.0.0.1]/mapped',
      'https://[::ffff:169.254.169.254]/mapped-meta',
      'https://[fc00::1]/ula',
      'https://[fe80::1]/link-local',
      'https://[ff02::1]/multicast',
      'https://localhost/hook',
      'https://user:pass@93.184.216.34/hook',
      'http://93.184.216.34/insecure',
    ];

    for (const targetUrl of blockedUrls) {
      const res = await dispatchApiRequest(
        {
          method: 'POST',
          url: '/api/v1/webhooks',
          headers: authHeaders,
          body: JSON.stringify({ url: targetUrl, events: ['build.ready'] }),
        },
        db
      );
      expect(res.status, `expected 422 for ${targetUrl}`).toBe(422);
      expect(JSON.parse(res.body as string).error.code).toBe('validation_error');
    }

    expect(db.data.webhooks).toHaveLength(0);
  });

  it('validates IP ranges, multi-record DNS responses, DNS failures, and insecure http opt-in', async () => {
    expect(isBlockedIp('93.184.216.34')).toBe(false);
    expect(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
    expect(isBlockedIp('::ffff:169.254.169.254')).toBe(true);
    expect(isBlockedIp('fe80::1%eth0')).toBe(true);
    expect(isBlockedIp('fd12:3456::1')).toBe(true);

    // Multi-record DNS with one public and one private IP must fail closed
    const mixedDns = await validateWebhookTarget('https://hooks.public.test/cb', {
      lookup: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.42', family: 4 },
      ],
    });
    expect(mixedDns.ok).toBe(false);

    // Multi-record DNS with IPv4-mapped IPv6 metadata address must fail closed
    const mappedDns = await validateWebhookTarget('https://hooks.public.test/cb', {
      lookup: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '::ffff:169.254.169.254', family: 6 },
      ],
    });
    expect(mappedDns.ok).toBe(false);

    // DNS failure must fail closed
    const failedDns = await validateWebhookTarget('https://nonexistent.invalid/cb', {
      lookup: async () => {
        throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
      },
    });
    expect(failedDns.ok).toBe(false);

    // All public records succeed
    const publicDns = await validateWebhookTarget('https://hooks.public.test/cb', {
      lookup: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
      ],
    });
    expect(publicDns.ok).toBe(true);

    // http: allowed only with explicit opt-in, and still blocks private IPs
    const httpOptIn = await validateWebhookTarget('http://hooks.public.test/cb', {
      allowInsecureHttp: true,
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(httpOptIn.ok).toBe(true);

    const httpOptInPrivate = await validateWebhookTarget('http://127.0.0.1/cb', {
      allowInsecureHttp: true,
    });
    expect(httpOptInPrivate.ok).toBe(false);
  });

  it('re-validates DNS before delivery to mitigate DNS rebinding and logs an audit warning', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    db.data.webhooks.push({
      id: 'wh_rebind',
      url: 'https://rebind.example.test/hook',
      events: ['build.ready'],
      secret: 'whsec_test_secret',
      dryRun: false,
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    });

    const fetchSpy = vi.fn();
    const results = await emitWebhookEvent(
      db,
      'build.ready',
      { build_id: 'bld_1', project_id: 'proj_1' },
      {
        lookup: async () => [{ address: '127.0.0.1', family: 4 }],
        fetchImpl: fetchSpy,
      }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('blocked');
    expect(
      db.data.audit.some(
        (entry: { action: string; severity: string; target: string }) =>
          entry.action === 'webhook.delivery_blocked' &&
          entry.severity === 'warning' &&
          entry.target === 'https://rebind.example.test/hook'
      )
    ).toBe(true);
  });

  it('aborts outbound webhook delivery on HTTP redirects and timeouts', async () => {
    let secretHit = false;
    let openResponse: http.ServerResponse | null = null;

    const server = http.createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/secret-internal' });
        res.end();
        return;
      }
      if (req.url === '/secret-internal') {
        secretHit = true;
        res.writeHead(200);
        res.end('leaked');
        return;
      }
      if (req.url === '/slow') {
        openResponse = res;
        // Intentionally never respond so AbortSignal.timeout triggers
        return;
      }
      res.writeHead(200);
      res.end('ok');
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to bind local test server');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

      // 1. Redirect must be aborted and /secret-internal must never be requested
      const dbRedirect = new RepoStitchDb({ inMemory: true });
      dbRedirect.data.webhooks.push({
        id: 'wh_redirect',
        url: 'https://hooks.public.test/redirect',
        events: ['build.ready'],
        secret: 'whsec_redirect',
        dryRun: false,
        createdAt: new Date().toISOString(),
        lastDeliveryAt: null,
        lastSignature: null,
      });

      const redirectResults = await emitWebhookEvent(
        dbRedirect,
        'build.ready',
        { build_id: 'bld_r' },
        {
          lookup: publicLookup,
          fetchImpl: (url: string, init: RequestInit) => {
            expect(init.redirect).toBe('error');
            expect(init.signal).toBeInstanceOf(AbortSignal);
            const pathName = new URL(url).pathname;
            return fetch(`${baseUrl}${pathName}`, init);
          },
        }
      );

      expect(redirectResults[0].status).toBe('failed');
      expect(secretHit).toBe(false);
      expect(
        dbRedirect.data.audit.some(
          (e: { action: string; severity: string }) =>
            e.action === 'webhook.delivery_failed' && e.severity === 'warning'
        )
      ).toBe(true);

      // 2. Slow endpoint must be aborted by AbortSignal.timeout
      const dbTimeout = new RepoStitchDb({ inMemory: true });
      dbTimeout.data.webhooks.push({
        id: 'wh_slow',
        url: 'https://hooks.public.test/slow',
        events: ['build.ready'],
        secret: 'whsec_slow',
        dryRun: false,
        createdAt: new Date().toISOString(),
        lastDeliveryAt: null,
        lastSignature: null,
      });

      const timeoutResults = await emitWebhookEvent(
        dbTimeout,
        'build.ready',
        { build_id: 'bld_t' },
        {
          lookup: publicLookup,
          timeoutMs: 120,
          fetchImpl: (url: string, init: RequestInit) => {
            expect(init.redirect).toBe('error');
            expect(init.signal).toBeInstanceOf(AbortSignal);
            const pathName = new URL(url).pathname;
            return fetch(`${baseUrl}${pathName}`, init);
          },
        }
      );

      expect(timeoutResults[0].status).toBe('failed');
      expect(timeoutResults[0].errorName).toBe('TimeoutError');
      expect(
        dbTimeout.data.audit.some(
          (e: { action: string; severity: string }) =>
            e.action === 'webhook.delivery_failed' && e.severity === 'warning'
        )
      ).toBe(true);
    } finally {
      if (openResponse) {
        (openResponse as http.ServerResponse).destroy();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Export ZIP HTML escaping and JSX serialization', () => {
  async function loginDemo(db: RepoStitchDb) {
    const login = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    const { token } = JSON.parse(login.body as string);
    return { Authorization: `Bearer ${token}` };
  }

  it('escapes HTML breakout payloads in index.html and serializes JSX constants in src/App.tsx via export API', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const authHeaders = await loginDemo(db);

    const maliciousName = 'Demo</title><meta name="canary" content="injected">';
    const maliciousPreset = "framer {'JSX_MARKER'}";

    const created = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers: authHeaders,
        body: JSON.stringify({
          name: maliciousName,
          repos: ['shadcn/ui'],
          preset: 'framer',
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
        body: JSON.stringify({
          preset: maliciousPreset,
          repos: ['shadcn/ui'],
        }),
      },
      db
    );
    expect(stitch.status).toBe(201);
    const build = JSON.parse(stitch.body as string);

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
    const indexHtml = await zip.file('index.html')!.async('string');
    const appTsx = await zip.file('src/App.tsx')!.async('string');

    // index.html must escape HTML tag breakout characters
    expect(indexHtml).not.toContain('</title><meta name="canary" content="injected">');
    expect(indexHtml).toContain(
      '<title>Demo&lt;/title&gt;&lt;meta name=&quot;canary&quot; content=&quot;injected&quot;&gt;</title>'
    );

    // src/App.tsx must serialize values into JS constants and render via JSX identifiers
    expect(appTsx).not.toContain("Preset: framer {'JSX_MARKER'}");
    expect(appTsx).not.toContain('</title><meta');
    expect(appTsx).toContain(
      'const title = "Demo\\u003c/title\\u003e\\u003cmeta name=\\"canary\\" content=\\"injected\\"\\u003e";'
    );
    expect(appTsx).toContain(`const preset = ${JSON.stringify(maliciousPreset)};`);
    expect(appTsx).toContain(`const buildId = ${JSON.stringify(build.id)};`);
    expect(appTsx).toContain('>{title}</h1>');
    expect(appTsx).toContain('>Preset: {preset} · Build {buildId}</p>');
  });

  it('handles null, undefined, non-string metadata and preserves Unicode, quotes, and ampersands without double-escaping in JSX', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(12345)).toBe('12345');
    expect(escapeHtml(`A & B < "C" 'D'`)).toBe('A &amp; B &lt; &quot;C&quot; &#39;D&#39;');

    // Null/undefined/non-string coercion fallback
    const fallbackFiles = generateStitchZipFiles(
      { id: 'proj_null', name: null, presetId: undefined, repoSlugs: null },
      { id: 42, preset: null, repos: [] }
    );
    const fallbackHtml = fallbackFiles.find((f) => f.path === 'index.html')!.content;
    const fallbackApp = fallbackFiles.find((f) => f.path === 'src/App.tsx')!.content;
    expect(fallbackHtml).toContain('<title>RepoStitch App</title>');
    expect(fallbackApp).toContain('const title = "RepoStitch App";');
    expect(fallbackApp).toContain('const preset = "framer";');
    expect(fallbackApp).toContain('const buildId = "42";');

    // Legitimate Unicode, quotes, and ampersands
    const unicodeName = `Café & "Studio" '26 — 🚀`;
    const unicodeFiles = generateStitchZipFiles(
      { id: 'proj_uni', name: unicodeName, presetId: 'obsidian', repoSlugs: ['shadcn/ui'] },
      { id: 'bld_uni', preset: 'obsidian', repos: ['shadcn/ui'] }
    );
    const unicodeHtml = unicodeFiles.find((f) => f.path === 'index.html')!.content;
    const unicodeApp = unicodeFiles.find((f) => f.path === 'src/App.tsx')!.content;

    expect(unicodeHtml).toContain('<title>Café &amp; &quot;Studio&quot; &#39;26 — 🚀</title>');
    expect(unicodeApp).toContain(`const title = ${JSON.stringify(unicodeName)};`);
    expect(unicodeApp).not.toContain('&amp;');
    expect(unicodeApp).not.toContain('&quot;');
    expect(unicodeApp).not.toContain('&#39;');
  });
});

describe('Deferred API key lastUsedAt disk persistence', () => {
  const tempDirs: string[] = [];
  const dbs: RepoStitchDb[] = [];
  const originalKeyFlushEnv = process.env.REPOSTITCH_KEY_FLUSH_MS;

  function createFileBackedDb(options: { flushIntervalMs?: number } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-db-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'repostitch.db.json');
    const db = new RepoStitchDb({ filePath, ...options });
    dbs.push(db);
    return { db, filePath };
  }

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalKeyFlushEnv === undefined) {
      delete process.env.REPOSTITCH_KEY_FLUSH_MS;
    } else {
      process.env.REPOSTITCH_KEY_FLUSH_MS = originalKeyFlushEnv;
    }
    while (dbs.length > 0) {
      const db = dbs.pop()!;
      db.dirty = false;
      await db.flush();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('defers disk writes on repeated rsk_* reads while keeping in-memory lastUsedAt current, and persists on flush()', async () => {
    const { db, filePath } = createFileBackedDb({ flushIntervalMs: 60_000 });
    const initialLastUsedAt = db.data.apiKeys[0].lastUsedAt;
    const saveSpy = vi.spyOn(db, 'save');
    const renameSpy = vi.spyOn(fs.promises, 'rename');

    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };
    for (let i = 0; i < 5; i += 1) {
      const res = await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
      expect(res.status).toBe(200);
    }

    // Zero disk writes during read-only rsk_* requests
    expect(saveSpy).not.toHaveBeenCalled();
    expect(renameSpy).not.toHaveBeenCalled();
    expect(db.dirty).toBe(true);

    // In-memory lastUsedAt is updated and visible via GET /api/v1/api-keys
    const updatedLastUsedAt = db.data.apiKeys[0].lastUsedAt;
    expect(updatedLastUsedAt).not.toBe(initialLastUsedAt);
    const keysRes = await dispatchApiRequest({ method: 'GET', url: '/api/v1/api-keys', headers }, db);
    expect(keysRes.status).toBe(200);
    expect(JSON.parse(keysRes.body as string).data[0].lastUsedAt).toBe(db.data.apiKeys[0].lastUsedAt);
    expect(saveSpy).not.toHaveBeenCalled();

    // Disk file still holds the initial timestamp until flushed
    const beforeFlushDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(beforeFlushDisk.apiKeys[0].lastUsedAt).toBe(initialLastUsedAt);

    // flush() persists the updated timestamp asynchronously and clears dirty state
    const finalInMemoryLastUsedAt = db.data.apiKeys[0].lastUsedAt;
    await db.flush();
    expect(renameSpy).toHaveBeenCalledTimes(1);
    expect(db.dirty).toBe(false);

    const afterFlushDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(afterFlushDisk.apiKeys[0].lastUsedAt).toBe(finalInMemoryLastUsedAt);

    // Subsequent flush() with no dirty changes is a no-op
    await db.flush();
    expect(renameSpy).toHaveBeenCalledTimes(1);
  });

  it('persists updated lastUsedAt during normal mutating requests and clears pending timer', async () => {
    const { db, filePath } = createFileBackedDb({ flushIntervalMs: 60_000 });
    const saveSpy = vi.spyOn(db, 'save');
    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };

    const readRes = await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
    expect(readRes.status).toBe(200);
    expect(saveSpy).not.toHaveBeenCalled();
    expect(db.dirty).toBe(true);
    expect(db._flushTimer).not.toBeNull();

    // Mutating request calls save() once via appendAudit(), clearing the deferred flush timer
    const createRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers,
        body: JSON.stringify({ name: 'Deferred Flush Project', repos: ['shadcn/ui'] }),
      },
      db
    );
    expect(createRes.status).toBe(201);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(db._flushTimer).toBeNull();

    await db.flush();
    expect(db.dirty).toBe(false);

    const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(persisted.apiKeys[0].lastUsedAt).toBe(db.data.apiKeys[0].lastUsedAt);
    expect(persisted.projects.some((p: { name: string }) => p.name === 'Deferred Flush Project')).toBe(true);
  });

  it('coalesces repeated rsk_* reads and flushes once when the interval timer expires', async () => {
    vi.useFakeTimers();
    const { db, filePath } = createFileBackedDb({ flushIntervalMs: 500 });
    const renameSpy = vi.spyOn(fs.promises, 'rename');
    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };

    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);

    expect(renameSpy).not.toHaveBeenCalled();
    expect(db.dirty).toBe(true);

    await vi.advanceTimersByTimeAsync(499);
    expect(renameSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await db.flush();
    expect(renameSpy).toHaveBeenCalledTimes(1);
    expect(db.dirty).toBe(false);
    expect(db._flushTimer).toBeNull();

    const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(persisted.apiKeys[0].lastUsedAt).toBe(db.data.apiKeys[0].lastUsedAt);
  });

  it('ignores markDirty() for in-memory stores and safely falls back on invalid flushIntervalMs values', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const memDb = new RepoStitchDb({ inMemory: true, flushIntervalMs: 100 });
    memDb.markDirty();
    expect(memDb.dirty).toBe(false);
    expect(memDb._flushTimer).toBeNull();
    expect(setTimeoutSpy).not.toHaveBeenCalled();

    const { db: zeroDb } = createFileBackedDb({ flushIntervalMs: 0 });
    expect(zeroDb.flushIntervalMs).toBe(60_000);

    const { db: negativeDb } = createFileBackedDb({ flushIntervalMs: -50 });
    expect(negativeDb.flushIntervalMs).toBe(60_000);

    process.env.REPOSTITCH_KEY_FLUSH_MS = '1234';
    const { db: envDb } = createFileBackedDb();
    expect(envDb.flushIntervalMs).toBe(1234);

    process.env.REPOSTITCH_KEY_FLUSH_MS = '0';
    const { db: badEnvDb } = createFileBackedDb();
    expect(badEnvDb.flushIntervalMs).toBe(60_000);
  });
});

describe('First-party funnel telemetry ingestion and metrics API', () => {
  it('accepts valid single and batched events with 202, strips PII, and rejects malformed or oversized payloads', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    // Single event
    const single = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        headers: { 'X-RepoStitch-Session-Id': 'rs_anon_single1' },
        body: JSON.stringify({
          name: 'page_view',
          path: '/?secret=ignore',
          referrer: 'https://news.ycombinator.com/item?id=999',
          utm: { utm_source: 'hn', utm_campaign: 'launch' },
          properties: {
            route: '/',
            email: 'leaked@acme.dev',
            password: 'secret-password',
            token: 'rs_sess_abc123456',
            message: 'private free text',
            note: 'reach me at leaked@acme.dev',
          },
          timestamp: '2026-12-10T10:00:00.000Z',
        }),
      },
      db
    );
    expect(single.status).toBe(202);
    expect(JSON.parse(single.body as string)).toEqual({ accepted: 1, stored: 1 });
    expect(db.data.telemetryEvents).toHaveLength(1);
    const stored = db.data.telemetryEvents[0];
    expect(stored.sessionId).toBe('rs_anon_single1');
    expect(stored.path).toBe('/');
    expect(stored.referrer).toBe('https://news.ycombinator.com/item');
    expect(stored.properties).toEqual({
      route: '/',
      note: 'reach me at [redacted-email]',
    });

    // Batch of events
    const batch = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({
          events: [
            {
              name: 'landing_cta_click',
              sessionId: 'rs_anon_single1',
              path: '/',
              properties: { cta: 'stitch_and_preview', repoCount: 3 },
            },
            {
              name: 'workspace_launched',
              sessionId: 'rs_anon_single1',
              path: '/workspace',
              properties: { presetId: 'framer', repoCount: 3 },
            },
          ],
        }),
      },
      db
    );
    expect(batch.status).toBe(202);
    expect(JSON.parse(batch.body as string)).toEqual({ accepted: 2, stored: 3 });

    // Malformed JSON -> 400
    const badJson = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/events', body: '{not-valid-json' },
      db
    );
    expect(badJson.status).toBe(400);

    // Unknown event name -> 422
    const badEvent = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({ name: 'arbitrary_unlisted_event' }),
      },
      db
    );
    expect(badEvent.status).toBe(422);

    // Invalid timestamp -> 422
    const badTs = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({ name: 'page_view', timestamp: 'not-a-date' }),
      },
      db
    );
    expect(badTs.status).toBe(422);

    // Oversized batch (>50 events) -> 422
    const tooMany = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({
          events: Array.from({ length: 51 }, () => ({ name: 'page_view', path: '/' })),
        }),
      },
      db
    );
    expect(tooMany.status).toBe(422);

    // Oversized properties (>4096 bytes) -> 422
    const oversizedProps = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({
          name: 'page_view',
          properties: { big: 'x'.repeat(5000) },
        }),
      },
      db
    );
    expect(oversizedProps.status).toBe(422);
  });

  it('enforces per-IP rate limiting on POST /v1/events', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const ctx = { clientIp: '203.0.113.42', telemetryRateLimit: 2, telemetryRateWindowMs: 60_000 };

    const r1 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/events', body: JSON.stringify({ name: 'page_view', path: '/' }) },
      db,
      ctx
    );
    const r2 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/events', body: JSON.stringify({ name: 'page_view', path: '/pricing' }) },
      db,
      ctx
    );
    const r3 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/events', body: JSON.stringify({ name: 'page_view', path: '/docs' }) },
      db,
      ctx
    );

    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(r3.status).toBe(429);
    expect(r3.headers['Retry-After']).toBeDefined();
  });

  it('caps stored telemetry events with a ring buffer and uses deferred markDirty() flushes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-telemetry-db-'));
    const filePath = path.join(tmpDir, 'db.json');
    try {
      const db = new RepoStitchDb({
        filePath,
        maxTelemetryEvents: 3,
        flushIntervalMs: 60_000,
      });
      const renameSpy = vi.spyOn(fs.promises, 'rename');

      for (let i = 1; i <= 5; i++) {
        const res = await dispatchApiRequest(
          {
            method: 'POST',
            url: '/api/v1/events',
            body: JSON.stringify({
              name: 'page_view',
              sessionId: `rs_anon_${i}`,
              path: `/step-${i}`,
            }),
          },
          db
        );
        expect(res.status).toBe(202);
      }

      // Bounded ring buffer keeps only the latest 3 events
      expect(db.data.telemetryEvents).toHaveLength(3);
      expect(db.data.telemetryEvents.map((e: { path: string }) => e.path)).toEqual([
        '/step-3',
        '/step-4',
        '/step-5',
      ]);
      // Deferred persistence via markDirty() — no immediate disk write
      expect(db.dirty).toBe(true);
      expect(renameSpy).not.toHaveBeenCalled();

      await db.flush();
      expect(db.dirty).toBe(false);
      const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      expect(persisted.telemetryEvents).toHaveLength(3);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('records authoritative server-side funnel events and computes stage conversion metrics via GET /v1/metrics/funnel', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    // 1. Unauthenticated metrics request -> 401
    const unauth = await dispatchApiRequest({ method: 'GET', url: '/api/v1/metrics/funnel' }, db);
    expect(unauth.status).toBe(401);

    // 2. Owner logs in (also records server-side login_completed)
    const ownerLogin = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'X-RepoStitch-Session-Id': 'rs_sess_owner' },
        body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
      },
      db
    );
    expect(ownerLogin.status).toBe(200);
    const ownerToken = JSON.parse(ownerLogin.body as string).token;

    // 3. Invite a regular member (lacks audit:read scope) and sign them up
    await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'Linus', email: 'linus@acme.dev', role: 'member' }),
      },
      db
    );
    const memberSignup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        headers: { 'X-RepoStitch-Session-Id': 'rs_anon_s1' },
        body: JSON.stringify({
          name: 'Linus',
          email: 'linus@acme.dev',
          password: 'password123',
          utm: { utm_source: 'github', utm_campaign: 'oss' },
        }),
      },
      db
    );
    expect(memberSignup.status).toBe(201);
    const memberToken = JSON.parse(memberSignup.body as string).token;

    // Member cannot read funnel metrics -> 403
    const forbidden = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/metrics/funnel',
        headers: { Authorization: `Bearer ${memberToken}` },
      },
      db
    );
    expect(forbidden.status).toBe(403);

    // 4. Seed client funnel journey across 2 sessions (s1 converts fully, s2 drops after workspace)
    await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/events',
        body: JSON.stringify({
          events: [
            {
              name: 'page_view',
              sessionId: 'rs_anon_s1',
              path: '/',
              utm: { utm_source: 'github', utm_campaign: 'oss' },
            },
            {
              name: 'workspace_launched',
              sessionId: 'rs_anon_s1',
              path: '/workspace',
              utm: { utm_source: 'github', utm_campaign: 'oss' },
            },
            {
              name: 'pricing_plan_selected',
              sessionId: 'rs_anon_s1',
              path: '/pricing',
              utm: { utm_source: 'github', utm_campaign: 'oss' },
            },
            {
              name: 'page_view',
              sessionId: 'rs_anon_s2',
              path: '/',
              utm: { utm_source: 'docs', utm_campaign: 'guides' },
            },
            {
              name: 'workspace_launched',
              sessionId: 'rs_anon_s2',
              path: '/workspace',
              utm: { utm_source: 'docs', utm_campaign: 'guides' },
            },
          ],
        }),
      },
      db
    );

    // 5. Server-side project creation, org plan upgrade, and enterprise contact correlated with rs_anon_s1
    const projRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'X-RepoStitch-Session-Id': 'rs_anon_s1',
        },
        body: JSON.stringify({
          name: 'Funnel App',
          description: 'Activated project',
          repos: ['shadcn/ui'],
          utm: { utm_source: 'github', utm_campaign: 'oss' },
        }),
      },
      db
    );
    expect(projRes.status).toBe(201);

    const orgRes = await dispatchApiRequest(
      {
        method: 'PATCH',
        url: '/api/v1/org',
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'X-RepoStitch-Session-Id': 'rs_anon_s1',
        },
        body: JSON.stringify({
          plan: 'enterprise',
          utm: { utm_source: 'github', utm_campaign: 'oss' },
        }),
      },
      db
    );
    expect(orgRes.status).toBe(200);

    const contactRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/contact',
        headers: { 'X-RepoStitch-Session-Id': 'rs_anon_s1' },
        body: JSON.stringify({
          name: 'Linus',
          email: 'linus@acme.dev',
          company: 'Acme',
          intent: 'enterprise',
          message: 'Looking for SSO and self-hosting.',
          utm: { utm_source: 'github', utm_campaign: 'oss' },
        }),
      },
      db
    );
    expect(contactRes.status).toBe(201);

    // Ensure contact event stripped PII
    const contactEvt = db.data.telemetryEvents.find(
      (e: { name: string }) => e.name === 'contact_submitted'
    );
    expect(contactEvt).toBeDefined();
    expect(contactEvt.source).toBe('server');
    expect(contactEvt.properties).toEqual({
      intent: 'enterprise',
      teamSize: '1-10',
      hasCompany: true,
    });

    // 6. Query GET /v1/metrics/funnel as owner
    const metricsRes = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/metrics/funnel?window=24h',
        headers: { Authorization: `Bearer ${ownerToken}` },
      },
      db
    );
    expect(metricsRes.status).toBe(200);
    const metrics = JSON.parse(metricsRes.body as string);

    expect(metrics.totals.clientEvents).toBe(5);
    expect(metrics.totals.serverEvents).toBe(5); // login, signup, project, org upgrade, contact
    const stageMap = Object.fromEntries(
      metrics.stages.map((s: { stage: string }) => [s.stage, s])
    );
    expect(stageMap.landing_visit.uniqueSessions).toBe(2);
    expect(stageMap.workspace_launched.uniqueSessions).toBe(2);
    expect(stageMap.workspace_launched.conversionFromPrevious).toBe(1);
    expect(stageMap.pricing_selected.uniqueSessions).toBe(1);
    expect(stageMap.pricing_selected.conversionFromPrevious).toBe(0.5);
    expect(stageMap.signup_completed.uniqueSessions).toBe(1);
    expect(stageMap.project_created.uniqueSessions).toBe(1);
    expect(stageMap.billing_plan_upgraded.uniqueSessions).toBe(1);
    expect(stageMap.contact_submitted.uniqueSessions).toBe(1);
    expect(stageMap.contact_submitted.conversionFromStart).toBe(0.5);

    // 7. Filter by utm_source=github
    const filteredRes = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/metrics/funnel?utm_source=github',
        headers: { Authorization: `Bearer ${ownerToken}` },
      },
      db
    );
    expect(filteredRes.status).toBe(200);
    const filtered = JSON.parse(filteredRes.body as string);
    expect(filtered.totals.uniqueSessions).toBe(1);
    expect(filtered.utmBreakdown).toHaveLength(1);
    expect(filtered.utmBreakdown[0].utm_source).toBe('github');
    expect(filtered.utmBreakdown[0].signups).toBe(1);
    expect(filtered.utmBreakdown[0].upgrades).toBe(1);
    expect(filtered.utmBreakdown[0].contacts).toBe(1);
  });
});

