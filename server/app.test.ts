import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createRequestListener,
  dispatchApiRequest,
  emitWebhookEvent,
  isBlockedIp,
  validateWebhookTarget,
} from './app.mjs';
import { RepoStitchDb, hashPasswordScrypt, signWebhookPayload } from './db.mjs';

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
    const { token, user, org } = JSON.parse(signup.body as string);
    expect(user.email).toBe('grace@navy.mil');
    expect(org.id).not.toBe('org_acme');
    expect(org.plan).toBe('pro');
    const acmeOrg = db.data.orgs.find((o: { id: string }) => o.id === 'org_acme');
    expect(acmeOrg.plan).toBe('team');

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

describe('Tenant isolation, RBAC enforcement, and v1 migration', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function loginAs(db: RepoStitchDb, email: string, password: string) {
    const res = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        body: JSON.stringify({ email, password }),
      },
      db
    );
    return { status: res.status, json: JSON.parse(res.body as string) };
  }

  function addOrgMemberUser(
    db: RepoStitchDb,
    opts: { orgId: string; name: string; email: string; password: string; role: string; status?: string }
  ) {
    const now = new Date().toISOString();
    const userId = `acct_${opts.role}_${Math.random().toString(36).slice(2, 8)}`;
    db.data.users.push({
      id: userId,
      orgId: opts.orgId,
      name: opts.name,
      email: opts.email,
      passwordHash: hashPasswordScrypt(opts.password),
      provider: 'email',
      plan: 'team',
      createdAt: now,
    });
    const memberId = `mem_${opts.role}_${Math.random().toString(36).slice(2, 8)}`;
    db.data.members.push({
      id: memberId,
      orgId: opts.orgId,
      userId,
      name: opts.name,
      email: opts.email,
      role: opts.role,
      status: opts.status ?? 'active',
      joinedAt: now,
      lastActiveAt: now,
    });
    return { userId, memberId };
  }

  it('isolates newly self-registered users in their own organization with zero cross-tenant access', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    // Create a build in org_acme so we can verify cross-tenant build isolation too
    const demoLogin = await loginAs(db, 'demo@repostitch.dev', 'demo1234');
    expect(demoLogin.status).toBe(200);
    const demoHeaders = { Authorization: `Bearer ${demoLogin.json.token}` };
    const acmeStitch = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/projects/proj_1/stitch',
        headers: demoHeaders,
        body: JSON.stringify({}),
      },
      db
    );
    expect(acmeStitch.status).toBe(201);
    const acmeBuildId = JSON.parse(acmeStitch.body as string).id;

    // Self-signup attacker / new tenant (attempts to pass spoofed orgId/role/scopes)
    const signup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({
          name: 'Test User',
          email: 'marker-user@example.test',
          password: 'TestPassword123!',
          orgId: 'org_acme',
          role: 'owner',
          scopes: ['org:write'],
        }),
      },
      db
    );
    expect(signup.status).toBe(201);
    const signupJson = JSON.parse(signup.body as string);
    const headers = { Authorization: `Bearer ${signupJson.token}` };
    expect(signupJson.org.id).not.toBe('org_acme');

    // List endpoints must not expose any seeded org_acme resources
    const projects = JSON.parse(
      (await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db)).body as string
    );
    expect(projects.data).toEqual([]);

    const members = JSON.parse(
      (await dispatchApiRequest({ method: 'GET', url: '/api/v1/org/members', headers }, db)).body as string
    );
    expect(members.data).toHaveLength(1);
    expect(members.data[0].email).toBe('marker-user@example.test');
    expect(members.data[0].role).toBe('owner');
    expect(members.data.some((m: { email: string }) => m.email === 'maya@acme.dev')).toBe(false);

    const audit = JSON.parse(
      (await dispatchApiRequest({ method: 'GET', url: '/api/v1/audit', headers }, db)).body as string
    );
    expect(audit.data.some((a: { id: string }) => a.id === 'aud_1')).toBe(false);
    expect(audit.data.every((a: { orgId: string }) => a.orgId === signupJson.org.id)).toBe(true);

    const apiKeys = JSON.parse(
      (await dispatchApiRequest({ method: 'GET', url: '/api/v1/api-keys', headers }, db)).body as string
    );
    expect(apiKeys.data).toEqual([]);

    // PATCH /api/v1/org mutates only the new user's org, leaving org_acme untouched
    const orgPatch = await dispatchApiRequest(
      {
        method: 'PATCH',
        url: '/api/v1/org',
        headers,
        body: JSON.stringify({ name: 'Marker Org Check' }),
      },
      db
    );
    expect(orgPatch.status).toBe(200);
    expect(JSON.parse(orgPatch.body as string).data.name).toBe('Marker Org Check');
    const acmeOrg = db.data.orgs.find((o: { id: string }) => o.id === 'org_acme');
    expect(acmeOrg.name).toBe('Acme Labs');

    // Direct cross-tenant lookups by resource ID must return HTTP 404
    const crossTenantRequests = [
      { method: 'GET', url: '/api/v1/projects/proj_1' },
      { method: 'PATCH', url: '/api/v1/projects/proj_1', body: JSON.stringify({ name: 'Hijacked' }) },
      { method: 'DELETE', url: '/api/v1/projects/proj_1' },
      { method: 'POST', url: '/api/v1/projects/proj_1/stitch', body: JSON.stringify({}) },
      { method: 'GET', url: `/api/v1/builds/${acmeBuildId}` },
      { method: 'GET', url: `/api/v1/builds/${acmeBuildId}/export` },
      { method: 'PATCH', url: '/api/v1/org/members/mem_2', body: JSON.stringify({ role: 'viewer' }) },
      { method: 'DELETE', url: '/api/v1/org/members/mem_2' },
      { method: 'DELETE', url: '/api/v1/api-keys/key_1' },
    ];
    for (const reqSpec of crossTenantRequests) {
      const res = await dispatchApiRequest({ ...reqSpec, headers }, db);
      expect(res.status, `expected 404 for ${reqSpec.method} ${reqSpec.url}`).toBe(404);
    }
  });

  it('enforces RBAC scopes for viewer, member, admin, and owner roles', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    addOrgMemberUser(db, {
      orgId: 'org_acme',
      name: 'Victor Viewer',
      email: 'viewer@acme.dev',
      password: 'Password123!',
      role: 'viewer',
    });
    addOrgMemberUser(db, {
      orgId: 'org_acme',
      name: 'Mina Member',
      email: 'member@acme.dev',
      password: 'Password123!',
      role: 'member',
    });
    addOrgMemberUser(db, {
      orgId: 'org_acme',
      name: 'Alex Admin',
      email: 'admin@acme.dev',
      password: 'Password123!',
      role: 'admin',
    });

    const viewerHeaders = {
      Authorization: `Bearer ${(await loginAs(db, 'viewer@acme.dev', 'Password123!')).json.token}`,
    };
    const memberHeaders = {
      Authorization: `Bearer ${(await loginAs(db, 'member@acme.dev', 'Password123!')).json.token}`,
    };
    const adminHeaders = {
      Authorization: `Bearer ${(await loginAs(db, 'admin@acme.dev', 'Password123!')).json.token}`,
    };

    // Viewer can read projects, but cannot write projects or run stitches
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: viewerHeaders }, db)).status).toBe(200);
    expect(
      (await dispatchApiRequest({ method: 'POST', url: '/api/v1/projects', headers: viewerHeaders, body: JSON.stringify({ name: 'No' }) }, db)).status
    ).toBe(403);
    expect(
      (await dispatchApiRequest({ method: 'POST', url: '/api/v1/projects/proj_1/stitch', headers: viewerHeaders, body: JSON.stringify({}) }, db)).status
    ).toBe(403);

    // Member can create projects and run stitches
    const memberCreate = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/projects', headers: memberHeaders, body: JSON.stringify({ name: 'Member App' }) },
      db
    );
    expect(memberCreate.status).toBe(201);
    const memberProjectId = JSON.parse(memberCreate.body as string).data.id;
    expect(
      (await dispatchApiRequest({ method: 'POST', url: `/api/v1/projects/${memberProjectId}/stitch`, headers: memberHeaders, body: JSON.stringify({}) }, db)).status
    ).toBe(201);

    // Both viewer and member receive 403 on privileged org, api-keys, audit, and webhook endpoints
    const privilegedReqs = [
      { method: 'PATCH', url: '/api/v1/org', body: JSON.stringify({ name: 'Renamed' }) },
      { method: 'POST', url: '/api/v1/org/members', body: JSON.stringify({ email: 'new@acme.dev', role: 'viewer' }) },
      { method: 'POST', url: '/api/v1/api-keys', body: JSON.stringify({ name: 'Key', scopes: ['projects:read'] }) },
      { method: 'GET', url: '/api/v1/audit' },
      { method: 'POST', url: '/api/v1/webhooks', body: JSON.stringify({ url: 'https://hooks.example.com/a', dryRun: true }) },
    ];
    for (const reqSpec of privilegedReqs) {
      expect(
        (await dispatchApiRequest({ ...reqSpec, headers: viewerHeaders }, db)).status,
        `viewer ${reqSpec.method} ${reqSpec.url}`
      ).toBe(403);
      expect(
        (await dispatchApiRequest({ ...reqSpec, headers: memberHeaders }, db)).status,
        `member ${reqSpec.method} ${reqSpec.url}`
      ).toBe(403);
    }

    // Admin can manage org name, invite non-owners, read audit, and create webhooks
    expect(
      (await dispatchApiRequest({ method: 'PATCH', url: '/api/v1/org', headers: adminHeaders, body: JSON.stringify({ name: 'Acme Labs Inc' }) }, db)).status
    ).toBe(200);
    expect(
      (await dispatchApiRequest({ method: 'GET', url: '/api/v1/audit', headers: adminHeaders }, db)).status
    ).toBe(200);

    // Admin cannot mutate billing (plan/billingCycle) or owner memberships
    expect(
      (await dispatchApiRequest({ method: 'PATCH', url: '/api/v1/org', headers: adminHeaders, body: JSON.stringify({ plan: 'enterprise' }) }, db)).status
    ).toBe(403);
    expect(
      (await dispatchApiRequest({ method: 'POST', url: '/api/v1/org/members', headers: adminHeaders, body: JSON.stringify({ email: 'co-owner@acme.dev', role: 'owner' }) }, db)).status
    ).toBe(403);
    expect(
      (await dispatchApiRequest({ method: 'PATCH', url: '/api/v1/org/members/mem_1', headers: adminHeaders, body: JSON.stringify({ role: 'member' }) }, db)).status
    ).toBe(403);
    expect(
      (await dispatchApiRequest({ method: 'DELETE', url: '/api/v1/org/members/mem_1', headers: adminHeaders }, db)).status
    ).toBe(403);
  });

  it('immediately rejects suspended or removed members on active sessions and login', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const { memberId } = addOrgMemberUser(db, {
      orgId: 'org_acme',
      name: 'Sam Staff',
      email: 'sam@acme.dev',
      password: 'Password123!',
      role: 'member',
    });

    const login = await loginAs(db, 'sam@acme.dev', 'Password123!');
    expect(login.status).toBe(200);
    const samHeaders = { Authorization: `Bearer ${login.json.token}` };
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: samHeaders }, db)).status).toBe(200);

    // Owner suspends Sam
    const ownerLogin = await loginAs(db, 'demo@repostitch.dev', 'demo1234');
    const ownerHeaders = { Authorization: `Bearer ${ownerLogin.json.token}` };
    const suspend = await dispatchApiRequest(
      {
        method: 'PATCH',
        url: `/api/v1/org/members/${memberId}`,
        headers: ownerHeaders,
        body: JSON.stringify({ status: 'suspended' }),
      },
      db
    );
    expect(suspend.status).toBe(200);

    // Existing session token fails immediately
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: samHeaders }, db)).status).toBe(401);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/auth/me', headers: samHeaders }, db)).status).toBe(401);

    // Fresh login also fails while suspended
    const retryLogin = await loginAs(db, 'sam@acme.dev', 'Password123!');
    expect(retryLogin.status).toBe(403);

    // Re-activate then remove member
    await dispatchApiRequest(
      { method: 'PATCH', url: `/api/v1/org/members/${memberId}`, headers: ownerHeaders, body: JSON.stringify({ status: 'active' }) },
      db
    );
    const relogin = await loginAs(db, 'sam@acme.dev', 'Password123!');
    expect(relogin.status).toBe(200);
    const freshHeaders = { Authorization: `Bearer ${relogin.json.token}` };

    const removed = await dispatchApiRequest(
      { method: 'DELETE', url: `/api/v1/org/members/${memberId}`, headers: ownerHeaders },
      db
    );
    expect(removed.status).toBe(200);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: freshHeaders }, db)).status).toBe(401);
  });

  it('binds API keys to their owning org without falling back to users[0]', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const signup = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/auth/signup',
        body: JSON.stringify({ name: 'Tenant B', email: 'b@tenant.test', password: 'Password123!' }),
      },
      db
    );
    const { token: sessToken, org: tenantBOrg } = JSON.parse(signup.body as string);
    const keyRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { Authorization: `Bearer ${sessToken}` },
        body: JSON.stringify({ name: 'Tenant B Key', scopes: ['projects:read', 'org:read'] }),
      },
      db
    );
    expect(keyRes.status).toBe(201);
    const keyToken = JSON.parse(keyRes.body as string).token;
    const keyHeaders = { Authorization: `Bearer ${keyToken}` };

    // /v1/auth/me must NOT return db.data.users[0] (Demo Builder)
    const me = await dispatchApiRequest({ method: 'GET', url: '/api/v1/auth/me', headers: keyHeaders }, db);
    expect(me.status).toBe(200);
    const meJson = JSON.parse(me.body as string);
    expect(meJson.kind).toBe('apiKey');
    expect(meJson.user).toBeNull();
    expect(meJson.orgId).toBe(tenantBOrg.id);

    // Tenant B API key cannot see org_acme projects
    const projRes = await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers: keyHeaders }, db);
    expect(projRes.status).toBe(200);
    expect(JSON.parse(projRes.body as string).data).toEqual([]);
    expect((await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects/proj_1', headers: keyHeaders }, db)).status).toBe(404);
  });

  it('migrates legacy version 1 single-org JSON database files to version 2 with org_acme', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-v1-migrate-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'legacy.db.json');

    const legacyV1 = {
      version: 1,
      users: [
        {
          id: 'acct_demo',
          name: 'Demo Builder',
          email: 'demo@repostitch.dev',
          passwordHash: hashPasswordScrypt('demo1234'),
          provider: 'email',
          plan: 'team',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      sessions: {
        rs_sess_legacy: { userId: 'acct_demo', createdAt: '2026-01-02T00:00:00.000Z' },
      },
      org: {
        id: 'org_acme',
        name: 'Legacy Acme',
        slug: 'legacy-acme',
        plan: 'team',
        billingCycle: 'annual',
        seats: 25,
        region: 'us-east-1',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      members: [
        {
          id: 'mem_1',
          name: 'Demo Builder',
          email: 'demo@repostitch.dev',
          role: 'owner',
          status: 'active',
          joinedAt: '2026-01-01T00:00:00.000Z',
          lastActiveAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      projects: [{ id: 'proj_legacy', name: 'Legacy App', slug: 'legacy-app', repoSlugs: ['shadcn/ui'] }],
      builds: [{ id: 'bld_legacy', project_id: 'proj_legacy', status: 'ready', repos: ['shadcn/ui'], preset: 'framer' }],
      apiKeys: [{ id: 'key_legacy', name: 'Legacy CI', prefix: 'rsk_live_abc', tokenHash: 'abc', scopes: ['projects:read'], revoked: false }],
      audit: [{ id: 'aud_legacy', actor: 'demo@repostitch.dev', action: 'project.created', target: 'legacy-app', severity: 'info', at: '2026-01-02T00:00:00.000Z' }],
      contacts: [],
      webhooks: [{ id: 'wh_legacy', url: 'https://hooks.example.com/legacy', events: ['build.ready'], secret: 'whsec_1', dryRun: true }],
    };

    fs.writeFileSync(filePath, JSON.stringify(legacyV1, null, 2), 'utf8');

    const db = new RepoStitchDb({ filePath });
    expect(db.data.version).toBe(2);
    expect(db.data.orgs).toHaveLength(1);
    expect(db.data.orgs[0].id).toBe('org_acme');
    expect(db.data.users[0].orgId).toBe('org_acme');
    expect(db.data.sessions.rs_sess_legacy.orgId).toBe('org_acme');
    expect(db.data.members[0].orgId).toBe('org_acme');
    expect(db.data.projects[0].orgId).toBe('org_acme');
    expect(db.data.builds[0].orgId).toBe('org_acme');
    expect(db.data.apiKeys[0].orgId).toBe('org_acme');
    expect(db.data.audit[0].orgId).toBe('org_acme');
    expect(db.data.webhooks[0].orgId).toBe('org_acme');

    // Legacy session continues working seamlessly
    const projRes = await dispatchApiRequest(
      { method: 'GET', url: '/api/v1/projects', headers: { Authorization: 'Bearer rs_sess_legacy' } },
      db
    );
    expect(projRes.status).toBe(200);
    expect(JSON.parse(projRes.body as string).data).toHaveLength(1);
  });

  it('omits sensitive member and audit counts from public GET /v1/health', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const health = await dispatchApiRequest({ method: 'GET', url: '/api/v1/health' }, db);
    expect(health.status).toBe(200);
    const json = JSON.parse(health.body as string);
    expect(json.counts).toEqual({ projects: 3, builds: 0 });
    expect(json.counts.members).toBeUndefined();
    expect(json.counts.audit).toBeUndefined();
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

  afterEach(() => {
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
      db.flush();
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

    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };
    for (let i = 0; i < 5; i += 1) {
      const res = await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
      expect(res.status).toBe(200);
    }

    // Zero synchronous disk writes during read-only rsk_* requests
    expect(saveSpy).not.toHaveBeenCalled();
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

    // flush() persists the updated timestamp and clears dirty state
    const finalInMemoryLastUsedAt = db.data.apiKeys[0].lastUsedAt;
    db.flush();
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(db.dirty).toBe(false);

    const afterFlushDisk = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(afterFlushDisk.apiKeys[0].lastUsedAt).toBe(finalInMemoryLastUsedAt);

    // Subsequent flush() with no dirty changes is a no-op
    db.flush();
    expect(saveSpy).toHaveBeenCalledTimes(1);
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

    // Mutating request calls save() once via appendAudit(), persisting both project and lastUsedAt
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
    expect(db.dirty).toBe(false);
    expect(db._flushTimer).toBeNull();

    const persisted = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    expect(persisted.apiKeys[0].lastUsedAt).toBe(db.data.apiKeys[0].lastUsedAt);
    expect(persisted.projects.some((p: { name: string }) => p.name === 'Deferred Flush Project')).toBe(true);
  });

  it('coalesces repeated rsk_* reads and flushes once when the interval timer expires', async () => {
    vi.useFakeTimers();
    const { db, filePath } = createFileBackedDb({ flushIntervalMs: 500 });
    const saveSpy = vi.spyOn(db, 'save');
    const headers = { Authorization: 'Bearer rsk_live_demo_ci_token' };

    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);
    await dispatchApiRequest({ method: 'GET', url: '/api/v1/projects', headers }, db);

    expect(saveSpy).not.toHaveBeenCalled();
    expect(db.dirty).toBe(true);

    vi.advanceTimersByTime(499);
    expect(saveSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(saveSpy).toHaveBeenCalledTimes(1);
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
