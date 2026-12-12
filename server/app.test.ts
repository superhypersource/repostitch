import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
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
import { RepoStitchDb, createSeedState, hashApiKey, signWebhookPayload } from './db.mjs';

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
    expect(healthJson.storage).toBe('sqlite-memory');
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
    expect(db.listContacts()).toHaveLength(1);
  });

  it('requires member invites for signup, hashes passwords with scrypt, and never mutates org.plan', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const initialPlan = db.getOrg().plan;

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
    expect(db.getOrg().plan).toBe(initialPlan);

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
    expect(db.getOrg().plan).toBe(initialPlan);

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
    expect(db.listWebhooks().data[0].lastSignature).toMatch(/^sha256=/);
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
    expect(prodDb.getPrimaryUser()).toBeNull();
    expect(prodDb.listApiKeys().data).toHaveLength(0);
    expect(prodDb.listMembers().data).toHaveLength(0);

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
    expect(demoOverrideDb.getUserByEmail('demo@repostitch.dev')).toBeTruthy();
    expect(demoOverrideDb.listApiKeys().data).toHaveLength(1);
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
    expect(envBootDb.getUserByEmail('owner@acme.dev')).toBeTruthy();
    expect(envBootDb.listMembers().data).toHaveLength(1);
    expect(envBootDb.listMembers().data[0].role).toBe('owner');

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
    expect(emptyProdDb.listMembers().data[0].role).toBe('owner');
    expect(emptyProdDb.getOrg().plan).toBe('team');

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
        storageBackend: 'sqlite-memory',
        getCounts() {
          if (shouldThrow) {
            throw new Error('SENSITIVE_DB_SECRET_FAILURE');
          }
          return realDb.getCounts();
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

    expect(db.listWebhooks().data).toHaveLength(0);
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
    db.insertWebhook({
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
      db.listAudit().data.some(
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
      dbRedirect.insertWebhook({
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
        dbRedirect.listAudit().data.some(
          (e: { action: string; severity: string }) =>
            e.action === 'webhook.delivery_failed' && e.severity === 'warning'
        )
      ).toBe(true);

      // 2. Slow endpoint must be aborted by AbortSignal.timeout
      const dbTimeout = new RepoStitchDb({ inMemory: true });
      dbTimeout.insertWebhook({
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
        dbTimeout.listAudit().data.some(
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

describe('Embedded SQLite WAL storage, pagination, migration, and concurrency', () => {
  const tempDirs: string[] = [];
  const dbsToClose: RepoStitchDb[] = [];

  afterEach(() => {
    while (dbsToClose.length > 0) {
      dbsToClose.pop()!.close();
    }
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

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

  async function collectAllPages<T extends { id: string }>(
    db: RepoStitchDb,
    baseUrl: string,
    headers: Record<string, string>,
    limit: number
  ): Promise<{ items: T[]; pages: number }> {
    const items: T[] = [];
    let cursor: string | null = null;
    let pages = 0;

    while (true) {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const url = cursor
        ? `${baseUrl}${sep}limit=${limit}&cursor=${encodeURIComponent(cursor)}`
        : `${baseUrl}${sep}limit=${limit}`;
      const res = await dispatchApiRequest({ method: 'GET', url, headers }, db);
      expect(res.status).toBe(200);
      const json = JSON.parse(res.body as string) as { data: T[]; next_cursor: string | null };
      expect(json.data.length).toBeLessThanOrEqual(limit);
      items.push(...json.data);
      pages += 1;
      if (!json.next_cursor) break;
      cursor = json.next_cursor;
      expect(pages).toBeLessThan(100);
    }

    return { items, pages };
  }

  it('runs file-backed databases in SQLite WAL mode and reports backend in /v1/health', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-wal-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'repostitch.db');

    const db = new RepoStitchDb({ filePath: dbPath });
    dbsToClose.push(db);

    expect(db.storageBackend).toBe('sqlite-wal');
    expect(db.getJournalMode()).toBe('wal');

    const health = await dispatchApiRequest({ method: 'GET', url: '/api/v1/health' }, db);
    expect(health.status).toBe(200);
    const healthJson = JSON.parse(health.body as string);
    expect(healthJson.storage).toBe('sqlite-wal');
    expect(healthJson.counts.projects).toBe(3);
  });

  it('enforces uniqueness and audit logging atomically on signup, members, and projects', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    dbsToClose.push(db);
    const authHeaders = await loginDemo(db);

    // 1. Signup uniqueness (invite first per RBAC policy)
    const inviteUnique = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Unique User', email: 'unique@example.dev', role: 'member' }),
      },
      db
    );
    expect(inviteUnique.status).toBe(201);

    const signup1 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Unique User',
          email: 'unique@example.dev',
          password: 'password123',
        }),
      },
      db
    );
    expect(signup1.status).toBe(201);
    const auditAfterSignup1 = db.getCounts().audit;

    const signup2 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Duplicate User',
          email: 'unique@example.dev',
          password: 'password123',
        }),
      },
      db
    );
    expect(signup2.status).toBe(409);
    expect(db.getCounts().audit).toBe(auditAfterSignup1);

    // 2. Member uniqueness
    const mem1 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Alice', email: 'alice@acme.dev', role: 'member' }),
      },
      db
    );
    expect(mem1.status).toBe(201);
    const auditAfterMem1 = db.getCounts().audit;

    const mem2 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/org/members',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Alice Again', email: 'alice@acme.dev', role: 'admin' }),
      },
      db
    );
    expect(mem2.status).toBe(409);
    expect(db.getCounts().audit).toBe(auditAfterMem1);

    // 3. Project slug uniqueness
    const proj1 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Atomic Project' }),
      },
      db
    );
    expect(proj1.status).toBe(201);
    const auditAfterProj1 = db.getCounts().audit;

    const proj2 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects',
        headers: authHeaders,
        body: JSON.stringify({ name: 'Atomic Project' }),
      },
      db
    );
    expect(proj2.status).toBe(409);
    expect(JSON.parse(proj2.body as string).error.code).toBe('conflict');
    expect(db.getCounts().audit).toBe(auditAfterProj1);
  });

  it('supports cursor pagination without duplicates or gaps across all 5 list endpoints', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    dbsToClose.push(db);
    const authHeaders = await loginDemo(db);

    // Seed additional records in each collection
    for (let i = 1; i <= 7; i++) {
      const pRes = await dispatchApiRequest(
        {
          method: 'POST',
          url: '/api/v1/projects',
          headers: authHeaders,
          body: JSON.stringify({ name: `Paginated Project ${i}` }),
        },
        db
      );
      expect(pRes.status).toBe(201);

      const mRes = await dispatchApiRequest(
        {
          method: 'POST',
          url: '/api/v1/org/members',
          headers: authHeaders,
          body: JSON.stringify({ name: `Member ${i}`, email: `member${i}@acme.dev` }),
        },
        db
      );
      expect(mRes.status).toBe(201);

      const kRes = await dispatchApiRequest(
        {
          method: 'POST',
          url: '/api/v1/api-keys',
          headers: authHeaders,
          body: JSON.stringify({ name: `Key ${i}`, scopes: ['projects:read'] }),
        },
        db
      );
      expect(kRes.status).toBe(201);

      const wRes = await dispatchApiRequest(
        {
          method: 'POST',
          url: '/api/v1/webhooks',
          headers: authHeaders,
          body: JSON.stringify({
            url: `https://hooks.example.com/hook-${i}`,
            events: ['build.ready'],
            dryRun: true,
          }),
        },
        db
      );
      expect(wRes.status).toBe(201);
    }

    // 1. Projects (3 seeded + 7 created = 10)
    const projectsPage = await collectAllPages<{ id: string }>(db, '/api/v1/projects', authHeaders, 3);
    expect(projectsPage.items).toHaveLength(10);
    expect(new Set(projectsPage.items.map((p) => p.id)).size).toBe(10);
    expect(projectsPage.pages).toBe(4);

    // 2. Members (3 seeded + 7 created = 10)
    const membersPage = await collectAllPages<{ id: string }>(db, '/api/v1/org/members', authHeaders, 4);
    expect(membersPage.items).toHaveLength(10);
    expect(new Set(membersPage.items.map((m) => m.id)).size).toBe(10);
    expect(membersPage.pages).toBe(3);

    // 3. API keys (1 seeded + 7 created = 8)
    const keysPage = await collectAllPages<{ id: string }>(db, '/api/v1/api-keys', authHeaders, 3);
    expect(keysPage.items).toHaveLength(8);
    expect(new Set(keysPage.items.map((k) => k.id)).size).toBe(8);
    expect(keysPage.pages).toBe(3);

    // 4. Webhooks (7 created)
    const hooksPage = await collectAllPages<{ id: string }>(db, '/api/v1/webhooks', authHeaders, 2);
    expect(hooksPage.items).toHaveLength(7);
    expect(new Set(hooksPage.items.map((w) => w.id)).size).toBe(7);
    expect(hooksPage.pages).toBe(4);

    // 5. Audit (all + filtered by severity=warning)
    const totalAudit = db.getCounts().audit;
    const auditPage = await collectAllPages<{ id: string }>(db, '/api/v1/audit', authHeaders, 5);
    expect(auditPage.items).toHaveLength(totalAudit);
    expect(new Set(auditPage.items.map((a) => a.id)).size).toBe(totalAudit);

    const warningAuditPage = await collectAllPages<{ id: string; severity: string }>(
      db,
      '/api/v1/audit?severity=warning',
      authHeaders,
      3
    );
    expect(warningAuditPage.items).toHaveLength(7); // 7 webhook.created warnings
    expect(warningAuditPage.items.every((a) => a.severity === 'warning')).toBe(true);

    // Invalid cursor returns HTTP 400 invalid_cursor
    const badCursorRes = await dispatchApiRequest(
      { method: 'GET', url: '/api/v1/projects?cursor=not-a-valid-cursor', headers: authHeaders },
      db
    );
    expect(badCursorRes.status).toBe(400);
    expect(JSON.parse(badCursorRes.body as string).error.code).toBe('invalid_cursor');
  });

  it('enforces the 500-entry audit retention cap', () => {
    const db = new RepoStitchDb({ inMemory: true });
    dbsToClose.push(db);

    for (let i = 0; i < 525; i++) {
      db.appendAudit({
        actor: 'bench@repostitch.dev',
        action: 'retention.test',
        target: `item-${i}`,
        severity: 'info',
      });
    }

    expect(db.getCounts().audit).toBe(500);
    const newest = db.listAudit({ limit: 1 }).data[0];
    expect(newest.target).toBe('item-524');
  });

  it('auto-imports legacy version 1 repostitch.db.json atomically and creates a backup file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-migrate-'));
    tempDirs.push(dir);
    const legacyJsonPath = path.join(dir, 'repostitch.db.json');

    const legacy = createSeedState();
    const legacySessionToken = 'rs_sess_legacy_migrated_token_123456';
    (legacy.sessions as Record<string, { userId: string; createdAt: string }>)[legacySessionToken] = {
      userId: 'acct_demo',
      createdAt: new Date().toISOString(),
    };
    legacy.org.name = 'Legacy Corp';
    legacy.projects.unshift({
      id: 'proj_legacy',
      name: 'Legacy Imported App',
      slug: 'legacy-imported-app',
      description: 'Imported from JSON',
      repos: 1,
      repoSlugs: ['shadcn/ui'],
      presetId: 'framer',
      status: 'live',
      hue: 120,
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    legacy.builds.unshift({
      id: 'bld_legacy_1',
      project_id: 'proj_legacy',
      status: 'ready',
      repos: ['shadcn/ui'],
      preset: 'framer',
      preview_url: '/workspace?project=proj_legacy',
      duration_ms: 560,
      created_at: new Date().toISOString(),
    });
    legacy.contacts.unshift({
      id: 'cnt_legacy_1',
      reference: 'RS-LEGACY',
      name: 'Legacy Lead',
      email: 'lead@legacy.dev',
      company: 'Legacy Corp',
      teamSize: '50+',
      intent: 'enterprise',
      message: 'Please migrate us.',
      createdAt: new Date().toISOString(),
    });
    legacy.webhooks.push({
      id: 'wh_legacy_1',
      url: 'https://hooks.legacy.dev/events',
      events: ['build.ready'],
      secret: 'whsec_legacy_secret',
      dryRun: true,
      createdAt: new Date().toISOString(),
      lastDeliveryAt: null,
      lastSignature: null,
    });

    fs.writeFileSync(legacyJsonPath, JSON.stringify(legacy, null, 2), 'utf8');

    // Boot pointing at legacy JSON path (or SQLite path with adjacent legacy JSON)
    const db = new RepoStitchDb({ filePath: legacyJsonPath });
    dbsToClose.push(db);

    expect(db.migratedFromLegacyJson).toBe(true);
    expect(db.filePath).toBe(path.join(dir, 'repostitch.db'));
    expect(fs.existsSync(legacyJsonPath)).toBe(false);
    expect(fs.existsSync(`${legacyJsonPath}.bak`)).toBe(true);

    // Verify all collections imported accurately
    expect(db.getOrg().name).toBe('Legacy Corp');
    expect(db.getProjectBySlug('legacy-imported-app')?.id).toBe('proj_legacy');
    expect(db.getBuildById('bld_legacy_1')?.project_id).toBe('proj_legacy');
    expect(db.listContacts()).toHaveLength(1);
    expect(db.listWebhooks().data).toHaveLength(1);
    expect(db.getCounts().projects).toBe(4);

    // Verify migrated session token works through the API without re-login
    const meRes = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { Authorization: `Bearer ${legacySessionToken}` },
      },
      db
    );
    expect(meRes.status).toBe(200);
    expect(JSON.parse(meRes.body as string).user.email).toBe('demo@repostitch.dev');

    // Re-opening the same SQLite DB is idempotent
    db.close();
    const db2 = new RepoStitchDb({ filePath: path.join(dir, 'repostitch.db') });
    dbsToClose.push(db2);
    expect(db2.migratedFromLegacyJson).toBe(false);
    expect(db2.getProjectBySlug('legacy-imported-app')?.id).toBe('proj_legacy');
  });

  it('preserves every committed write when two separate processes write simultaneously', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-concurrent-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'repostitch.db');

    // Initialize DB once before spawning concurrent writers
    const initDb = new RepoStitchDb({ filePath: dbPath });
    initDb.close();

    const dbModuleUrl = new URL('./db.mjs', import.meta.url).href;
    const workerScript = `
      import { RepoStitchDb } from ${JSON.stringify(dbModuleUrl)};
      const dbPath = process.argv[1];
      const prefix = process.argv[2];
      const count = Number(process.argv[3]);
      const db = new RepoStitchDb({ filePath: dbPath });
      for (let i = 0; i < count; i++) {
        const res = db.createProject(
          { name: prefix + '-project-' + i, description: 'from ' + prefix },
          { actor: prefix + '@acme.dev' }
        );
        if (res.conflict) throw new Error('Unexpected conflict');
      }
      db.close();
    `;

    const runWorker = (prefix: string, count: number) =>
      new Promise<void>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          ['--input-type=module', '-e', workerScript, dbPath, prefix, String(count)],
          { stdio: ['ignore', 'pipe', 'pipe'] }
        );
        let stderr = '';
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('error', reject);
        child.on('exit', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Worker ${prefix} exited with ${code}: ${stderr}`));
        });
      });

    await Promise.all([runWorker('procA', 25), runWorker('procB', 25)]);

    const verifyDb = new RepoStitchDb({ filePath: dbPath });
    dbsToClose.push(verifyDb);

    // 3 seeded + 25 from procA + 25 from procB = 53 projects with zero lost writes
    expect(verifyDb.getCounts().projects).toBe(53);
    expect(verifyDb.getProjectBySlug('proca-project-0')).toBeTruthy();
    expect(verifyDb.getProjectBySlug('proca-project-24')).toBeTruthy();
    expect(verifyDb.getProjectBySlug('procb-project-0')).toBeTruthy();
    expect(verifyDb.getProjectBySlug('procb-project-24')).toBeTruthy();
  });

  it('delivers sub-millisecond indexed lookups at 1,000 projects, 1,000 builds, 500 sessions, and 500 audit entries', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-scale-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'repostitch.db');

    const db = new RepoStitchDb({ filePath: dbPath });
    dbsToClose.push(db);

    let lastProjectId = '';
    let lastProjectSlug = '';
    let lastBuildId = '';
    let lastSessionToken = '';
    const benchApiToken = `rsk_live_${crypto.randomBytes(18).toString('hex')}`;

    db.transaction(() => {
      db.createApiKey({
        name: 'Scale Key',
        prefix: `${benchApiToken.slice(0, 14)}…`,
        tokenHash: hashApiKey(benchApiToken),
        scopes: ['projects:read'],
      });

      for (let i = 0; i < 1000; i++) {
        const { project } = db.createProject(
          { name: `Scale Project ${i}`, repoSlugs: ['shadcn/ui'] },
          { actor: 'scale@repostitch.dev' }
        );
        lastProjectId = project!.id;
        lastProjectSlug = project!.slug;

        const stitched = db.createStitchBuild(
          project!.id,
          { repos: ['shadcn/ui'], preset: 'framer' },
          { actor: 'scale@repostitch.dev' }
        );
        lastBuildId = stitched!.build.id;
      }

      const demoUser = db.getUserByEmail('demo@repostitch.dev')!;
      for (let i = 0; i < 500; i++) {
        lastSessionToken = db.loginSession({ user: demoUser });
      }
    });

    expect(db.getCounts().projects).toBe(1003);
    expect(db.getCounts().builds).toBe(1000);
    expect(db.getCounts().audit).toBe(500);

    const iterations = 100;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      expect(db.getProjectByIdOrSlug(lastProjectId)?.id).toBe(lastProjectId);
      expect(db.getProjectByIdOrSlug(lastProjectSlug)?.id).toBe(lastProjectId);
      expect(db.getBuildById(lastBuildId)?.id).toBe(lastBuildId);
      expect(db.getUserByEmail('demo@repostitch.dev')?.id).toBe('acct_demo');
      expect(db.getSessionWithUser(lastSessionToken)?.id).toBe('acct_demo');
      expect(db.authenticateApiKey(benchApiToken)?.apiKey.name).toBe('Scale Key');
    }
    const elapsedMs = performance.now() - start;
    const avgLookupMs = elapsedMs / (iterations * 6);
    expect(avgLookupMs).toBeLessThan(1.0);
  });

  it('persists API key lastUsedAt directly in SQLite WAL on rsk_* reads without writing a JSON file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-apikey-wal-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'repostitch.db');
    const db = new RepoStitchDb({ filePath: dbPath });
    dbsToClose.push(db);

    const initialLastUsedAt = db.listApiKeys().data[0].lastUsedAt;
    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };

    for (let i = 0; i < 5; i += 1) {
      const res = await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
      expect(res.status).toBe(200);
    }

    const updatedLastUsedAt = db.listApiKeys().data[0].lastUsedAt;
    expect(updatedLastUsedAt).not.toBe(initialLastUsedAt);
    expect(fs.existsSync(`${dbPath}.json`)).toBe(false);

    // flush() is a safe compatibility no-op
    db.flush();
    db.close();
    dbsToClose.pop();

    const reopened = new RepoStitchDb({ filePath: dbPath });
    dbsToClose.push(reopened);
    expect(reopened.listApiKeys().data[0].lastUsedAt).toBe(updatedLastUsedAt);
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
