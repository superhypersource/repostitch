import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildGitDeployHandoffUrl,
  clearStoredDeployToken,
  deployToNetlify,
  deployToVercel,
  getStoredDeployToken,
  normalizeExternalUrl,
  sanitizeDeployProjectName,
  setStoredDeployToken,
} from './deployProvider';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeExternalUrl', () => {
  it('preserves valid https and http URLs without duplicating scheme', () => {
    expect(normalizeExternalUrl('https://repostitch.vercel.app/workspace#s=abc')).toBe(
      'https://repostitch.vercel.app/workspace#s=abc',
    );
    expect(normalizeExternalUrl('http://localhost:5173/workspace#s=abc')).toBe(
      'http://localhost:5173/workspace#s=abc',
    );
  });

  it('adds https:// when missing and collapses duplicated schemes', () => {
    expect(normalizeExternalUrl('my-app.vercel.app')).toBe('https://my-app.vercel.app');
    expect(normalizeExternalUrl('https://https://my-app.vercel.app')).toBe(
      'https://my-app.vercel.app',
    );
    expect(normalizeExternalUrl('https://http://localhost:5173/workspace#s=1')).toBe(
      'http://localhost:5173/workspace#s=1',
    );
  });
});

describe('sanitizeDeployProjectName', () => {
  it('normalizes project names to provider-safe slugs', () => {
    expect(sanitizeDeployProjectName('My Stitched App! v2')).toBe('my-stitched-app-v2');
    expect(sanitizeDeployProjectName('   ')).toBe('repostitch-app');
  });
});

describe('buildGitDeployHandoffUrl', () => {
  it('builds prefilled Vercel and Netlify Git deploy URLs', () => {
    const vercelUrl = buildGitDeployHandoffUrl(
      'vercel',
      'https://github.com/acme/stitched-app.git',
      'Stitched App',
    );
    expect(vercelUrl).toBe(
      'https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Facme%2Fstitched-app&project-name=stitched-app',
    );

    const netlifyUrl = buildGitDeployHandoffUrl('netlify', 'https://github.com/acme/stitched-app');
    expect(netlifyUrl).toBe(
      'https://app.netlify.com/start/deploy?repository=https%3A%2F%2Fgithub.com%2Facme%2Fstitched-app',
    );
  });

  it('rejects non-GitHub URLs', () => {
    expect(() => buildGitDeployHandoffUrl('vercel', 'https://example.com/foo')).toThrow(
      /valid GitHub repository URL/i,
    );
  });
});

describe('deploy token localStorage helpers', () => {
  it('stores, retrieves, and clears Vercel and Netlify tokens independently', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, val: string) => {
          storage.set(key, val);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
    });

    setStoredDeployToken('vercel', '  vrc_test_123  ');
    setStoredDeployToken('netlify', 'ntl_test_456');

    expect(getStoredDeployToken('vercel')).toBe('vrc_test_123');
    expect(getStoredDeployToken('netlify')).toBe('ntl_test_456');

    clearStoredDeployToken('vercel');
    expect(getStoredDeployToken('vercel')).toBeNull();
    expect(getStoredDeployToken('netlify')).toBe('ntl_test_456');
  });
});

describe('deployToVercel', () => {
  it('uploads files exclusively to api.vercel.com, polls until READY, and returns https URL', async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    const statuses: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, auth: headers.Authorization ?? null });

      if (url === 'https://api.vercel.com/v13/deployments' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body));
        expect(parsed.name).toBe('my-app');
        expect(parsed.projectSettings.framework).toBe('vite');
        expect(parsed.files).toEqual([
          { file: 'index.html', data: '<html></html>', encoding: 'utf-8' },
        ]);
        return new Response(
          JSON.stringify({
            id: 'dpl_123',
            url: 'my-app-abc.vercel.app',
            readyState: 'BUILDING',
            inspectorUrl: 'https://vercel.com/acme/my-app/dpl_123',
          }),
          { status: 200 },
        );
      }

      if (url === 'https://api.vercel.com/v13/deployments/dpl_123') {
        return new Response(
          JSON.stringify({
            id: 'dpl_123',
            url: 'my-app-abc.vercel.app',
            readyState: 'READY',
            inspectorUrl: 'https://vercel.com/acme/my-app/dpl_123',
          }),
          { status: 200 },
        );
      }

      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await deployToVercel({
      token: 'vrc_secret',
      projectName: 'My App',
      files: [{ path: '/index.html', content: '<html></html>' }],
      onStatus: (u) => statuses.push(u.phase),
      pollIntervalMs: 0,
      maxPollAttempts: 2,
    });

    expect(calls.every((c) => c.url.startsWith('https://api.vercel.com/'))).toBe(true);
    expect(calls.every((c) => c.auth === 'Bearer vrc_secret')).toBe(true);
    expect(statuses).toContain('uploading');
    expect(statuses).toContain('building');
    expect(statuses).toContain('ready');
    expect(result).toEqual({
      provider: 'vercel',
      deploymentId: 'dpl_123',
      url: 'https://my-app-abc.vercel.app',
      inspectorUrl: 'https://vercel.com/acme/my-app/dpl_123',
      readyState: 'READY',
    });
  });

  it('surfaces actionable errors for 401/403 and 429 rate limits', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Forbidden' } }), { status: 403 }),
      ),
    );

    await expect(
      deployToVercel({
        token: 'bad_token',
        projectName: 'demo',
        files: [{ path: 'index.html', content: 'hi' }],
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow(/lacks deployment permissions/i);

    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Too many requests' } }), {
            status: 429,
            headers: { 'Retry-After': '30' },
          }),
      ),
    );

    await expect(
      deployToVercel({
        token: 'rate_limited',
        projectName: 'demo',
        files: [{ path: 'index.html', content: 'hi' }],
        pollIntervalMs: 0,
      }),
    ).rejects.toThrow(/rate limit exceeded.*30s/i);
  });
});

describe('deployToNetlify', () => {
  it('creates a site (retrying on 422 name collision) and uploads ZIP exclusively to api.netlify.com', async () => {
    let siteAttempts = 0;
    const calledUrls: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calledUrls.push(url);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer ntl_secret');

      if (url === 'https://api.netlify.com/api/v1/sites') {
        siteAttempts += 1;
        if (siteAttempts === 1) {
          return new Response(JSON.stringify({ message: 'subdomain already taken' }), {
            status: 422,
          });
        }
        return new Response(
          JSON.stringify({
            id: 'site_789',
            ssl_url: 'https://brave-turing-123.netlify.app',
            admin_url: 'https://app.netlify.com/sites/brave-turing-123',
          }),
          { status: 201 },
        );
      }

      if (url === 'https://api.netlify.com/api/v1/sites/site_789/deploys') {
        expect(headers['Content-Type']).toBe('application/zip');
        return new Response(
          JSON.stringify({
            id: 'dep_999',
            state: 'ready',
            ssl_url: 'https://brave-turing-123.netlify.app',
            admin_url: 'https://app.netlify.com/sites/brave-turing-123/deploys/dep_999',
          }),
          { status: 200 },
        );
      }

      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await deployToNetlify({
      token: 'ntl_secret',
      projectName: 'taken-name',
      files: [{ path: 'index.html', content: '<h1>Hello</h1>' }],
    });

    expect(siteAttempts).toBe(2);
    expect(calledUrls.every((u) => u.startsWith('https://api.netlify.com/'))).toBe(true);
    expect(result).toEqual({
      provider: 'netlify',
      deploymentId: 'dep_999',
      url: 'https://brave-turing-123.netlify.app',
      inspectorUrl: 'https://app.netlify.com/sites/brave-turing-123/deploys/dep_999',
      readyState: 'ready',
    });
  });

  it('surfaces actionable errors for unauthorized Netlify tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 })),
    );

    await expect(
      deployToNetlify({
        token: 'bad_ntl',
        projectName: 'demo',
        files: [{ path: 'index.html', content: 'hi' }],
      }),
    ).rejects.toThrow(/401 Unauthorized/i);
  });
});
