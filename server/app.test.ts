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

  it('preserves static file serving and omits COOP/COEP headers by default', async () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-dist-'));
    tempDirs.push(distDir);
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><h1>RepoStitch</h1>');

    const db = new RepoStitchDb({ inMemory: true });
    const { server, port } = await startTestServer({ db, distDir, serveStatic: true });
    servers.push(server);

    const res = await sendRawHttpRequest(port, { method: 'GET', path: '/' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cross-origin-opener-policy']).toBeUndefined();
    expect(res.headers['cross-origin-embedder-policy']).toBeUndefined();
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

describe('LocalServerRunner sandbox endpoints & default security headers', () => {
  it('omits COOP/COEP headers on static responses by default and enables them on opt-in', async () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'repostitch-dist-'));
    fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>ok</body></html>');

    const defaultSrv = await startTestServer({ serveStatic: true, distDir: tmpDist });
    const optInSrv = await startTestServer({
      serveStatic: true,
      distDir: tmpDist,
      enableWebContainerHeaders: true,
    });

    try {
      const defaultRes = await sendRawHttpRequest(defaultSrv.port, { path: '/' });
      expect(defaultRes.status).toBe(200);
      expect(defaultRes.headers['cross-origin-opener-policy']).toBeUndefined();
      expect(defaultRes.headers['cross-origin-embedder-policy']).toBeUndefined();

      const optInRes = await sendRawHttpRequest(optInSrv.port, { path: '/' });
      expect(optInRes.status).toBe(200);
      expect(optInRes.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(optInRes.headers['cross-origin-embedder-policy']).toBe('credentialless');
    } finally {
      await new Promise<void>((resolve) => defaultSrv.server.close(() => resolve()));
      await new Promise<void>((resolve) => optInSrv.server.close(() => resolve()));
      fs.rmSync(tmpDist, { recursive: true, force: true });
    }
  });

  it('rejects path traversal and strips host secrets from sandbox child environment', async () => {
    const { LocalSandboxManager } = await import('./sandbox.mjs');
    const manager = new LocalSandboxManager({ idleTimeoutMs: 60_000 });
    try {
      const bad = manager.validateFilesPayload({ '../escape.txt': 'nope' });
      expect(bad.ok).toBe(false);

      const badNm = manager.validateFilesPayload({ 'node_modules/evil/index.js': 'nope' });
      expect(badNm.ok).toBe(false);

      process.env.REPOSTITCH_TEST_SECRET_TOKEN = 'super-secret-value';
      const childEnv = manager.buildSanitizedChildEnv('/tmp/fake-session');
      expect(childEnv.REPOSTITCH_TEST_SECRET_TOKEN).toBeUndefined();
      expect(childEnv.NODE_OPTIONS).toContain('--max-old-space-size=');
      delete process.env.REPOSTITCH_TEST_SECRET_TOKEN;
    } finally {
      await manager.disposeAll();
    }
  });

  it('boots an isolated offline Vite sandbox, streams SSE logs, proxies same-origin preview, and cleans up temp dir on delete & idle expiry', async () => {
    const { LocalSandboxManager } = await import('./sandbox.mjs');
    const manager = new LocalSandboxManager({ idleTimeoutMs: 60_000, maxMemoryMb: 256 });
    const srv = await startTestServer({ sandboxManager: manager });

    try {
      const health = await sendRawHttpRequest(srv.port, { path: '/api/v1/sandbox/health' });
      expect(health.status).toBe(200);
      const healthJson = JSON.parse(health.body);
      expect(healthJson.ok).toBe(true);
      expect(healthJson.runner).toBe('local-server');
      expect(healthJson.offlineCacheReady).toBe(true);

      const files = {
        'package.json': JSON.stringify({ name: 'test-sbx', private: true, type: 'module' }),
        'index.html':
          '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
        'src/main.tsx':
          'import React from "react"; import { createRoot } from "react-dom/client"; createRoot(document.getElementById("root")!).render(React.createElement("h1", null, "Offline Sandbox Works"));',
      };

      const created = await sendRawHttpRequest(srv.port, {
        method: 'POST',
        path: '/api/v1/sandbox/sessions',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectTitle: 'Airgap Test', files }),
      });
      expect(created.status).toBe(201);
      const session = JSON.parse(created.body);
      expect(session.id).toMatch(/^sbx_/);
      expect(session.previewUrl).toBe(`/api/v1/sandbox/sessions/${session.id}/preview/`);

      const internalSession = manager.getSession(session.id);
      expect(internalSession).toBeTruthy();
      const sessionDir = internalSession.dir;
      expect(fs.existsSync(sessionDir)).toBe(true);

      // Subscribe to SSE logs until Vite emits ready
      const sseEvents: string[] = [];
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timed out waiting for SSE ready event')), 15_000);
        const req = http.get(
          { hostname: '127.0.0.1', port: srv.port, path: session.logsUrl },
          (res) => {
            expect(res.statusCode).toBe(200);
            expect(res.headers['content-type']).toContain('text/event-stream');
            let buf = '';
            res.on('data', (chunk) => {
              buf += chunk.toString('utf8');
              sseEvents.push(chunk.toString('utf8'));
              if (buf.includes('event: ready')) {
                clearTimeout(timeout);
                req.destroy();
                resolve();
              } else if (buf.includes('event: sandbox-error')) {
                clearTimeout(timeout);
                req.destroy();
                reject(new Error(`Sandbox error in SSE stream: ${buf}`));
              }
            });
          }
        );
        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
            clearTimeout(timeout);
            reject(err);
          }
        });
      });

      expect(sseEvents.join('')).toContain('event: log');
      expect(sseEvents.join('')).toContain('event: ready');

      // Fetch proxied same-origin preview HTML
      const previewRes = await sendRawHttpRequest(srv.port, { path: session.previewUrl });
      expect(previewRes.status).toBe(200);
      expect(previewRes.body).toContain('<div id="root"></div>');
      expect(previewRes.headers['cross-origin-opener-policy']).toBeUndefined();
      expect(previewRes.headers['cross-origin-embedder-policy']).toBeUndefined();

      // Delete session and verify temp directory cleanup
      const delRes = await sendRawHttpRequest(srv.port, {
        method: 'DELETE',
        path: `/api/v1/sandbox/sessions/${session.id}`,
      });
      expect(delRes.status).toBe(200);
      expect(fs.existsSync(sessionDir)).toBe(false);

      // Verify idle cleanup removes expired sessions
      const second = await sendRawHttpRequest(srv.port, {
        method: 'POST',
        path: '/api/v1/sandbox/sessions',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectTitle: 'Idle Cleanup Test', files }),
      });
      const secondSession = JSON.parse(second.body);
      const secondDir = manager.getSession(secondSession.id).dir;
      expect(fs.existsSync(secondDir)).toBe(true);
      const expired = manager.cleanupIdleSessions(Date.now() + 120_000);
      expect(expired).toContain(secondSession.id);
      await new Promise((r) => setTimeout(r, 100));
      expect(fs.existsSync(secondDir)).toBe(false);
    } finally {
      await manager.disposeAll();
      await new Promise<void>((resolve) => srv.server.close(() => resolve()));
    }
  }, 25_000);
});
