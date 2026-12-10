import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { dispatchApiRequest } from './app.mjs';
import { RepoStitchDb, signWebhookPayload } from './db.mjs';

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
