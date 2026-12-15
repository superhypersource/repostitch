import { describe, expect, it, vi } from 'vitest';
import { dispatchApiRequest, PINNED_LLM_MODELS } from './app.mjs';
import { RepoStitchDb } from './db.mjs';

async function loginDemoOwner(db: RepoStitchDb): Promise<string> {
  const login = await dispatchApiRequest(
    {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
    },
    db
  );
  expect(login.status).toBe(200);
  return JSON.parse(login.body as string).token as string;
}

describe('POST /v1/llm/completions server proxy', () => {
  it('rejects unauthenticated requests with HTTP 401 and enforces stitch:run scope with HTTP 403', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    const unauth = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        body: JSON.stringify({ provider: 'gemini', prompt: 'Hello' }),
      },
      db
    );
    expect(unauth.status).toBe(401);
    expect(JSON.parse(unauth.body as string).error.code).toBe('unauthorized');

    const ownerToken = await loginDemoOwner(db);
    const keyRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'readonly-key', scopes: ['projects:read'] }),
      },
      db
    );
    expect(keyRes.status).toBe(201);
    const readonlyToken = JSON.parse(keyRes.body as string).token as string;

    const forbidden = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${readonlyToken}` },
        body: JSON.stringify({ provider: 'gemini', prompt: 'Hello' }),
      },
      db
    );
    expect(forbidden.status).toBe(403);
    expect(JSON.parse(forbidden.body as string).error.code).toBe('insufficient_scope');
  });

  it('calls Gemini with pinned model and x-goog-api-key header (never ?key=) and logs sanitized audit entry', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const token = await loginDemoOwner(db);
    const secretPrompt = 'TOP_SECRET_CUSTOMER_PROMPT_999';
    const upstreamApiKey = 'gm-server-secret-key-xyz';

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(
        `https://generativelanguage.googleapis.com/v1beta/models/${PINNED_LLM_MODELS.gemini.default}:generateContent`
      );
      expect(url).not.toContain('?key=');
      expect(url).not.toContain(upstreamApiKey);
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe(upstreamApiKey);

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"productName":"Orbit"}' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          provider: 'gemini',
          prompt: secretPrompt,
          jsonMode: true,
        }),
      },
      db,
      {
        env: { GEMINI_API_KEY: upstreamApiKey },
        fetchImpl: fetchMock,
      }
    );

    expect(res.status).toBe(200);
    const payload = JSON.parse(res.body as string);
    expect(payload.text).toBe('{"productName":"Orbit"}');
    expect(payload.provider).toBe('gemini');
    expect(payload.model).toBe(PINNED_LLM_MODELS.gemini.default);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const auditEntry = db.data.audit.find((a) => a.action === 'llm.completion');
    expect(auditEntry).toBeDefined();
    expect(auditEntry?.actor).toBe('demo@repostitch.dev');
    expect(auditEntry?.target).toBe(`gemini:${PINNED_LLM_MODELS.gemini.default}`);
    const serializedAudit = JSON.stringify(auditEntry);
    expect(serializedAudit).not.toContain(secretPrompt);
    expect(serializedAudit).not.toContain(upstreamApiKey);
  });

  it('calls OpenRouter with server key, enforces pinned allowlist, and handles missing server key with HTTP 503', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const token = await loginDemoOwner(db);

    // Unpinned model rejected with 422
    const unpinned = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          provider: 'openrouter',
          model: 'untrusted/arbitrary-model',
          prompt: 'Hello',
        }),
      },
      db,
      { env: { OPENROUTER_API_KEY: 'or-secret' } }
    );
    expect(unpinned.status).toBe(422);

    // Missing server secret returns 503
    const missingKey = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'openrouter', prompt: 'Hello' }),
      },
      db,
      { env: {} }
    );
    expect(missingKey.status).toBe(503);
    expect(JSON.parse(missingKey.body as string).error.code).toBe('provider_not_configured');

    // Valid OpenRouter call
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer or-server-secret');
      return new Response(
        JSON.stringify({
          model: PINNED_LLM_MODELS.openrouter.default,
          choices: [{ message: { content: 'OpenRouter reply' } }],
        }),
        { status: 200 }
      );
    });

    const okRes = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'openrouter', prompt: 'Hello' }),
      },
      db,
      { env: { OPENROUTER_API_KEY: 'or-server-secret' }, fetchImpl: fetchMock }
    );
    expect(okRes.status).toBe(200);
    expect(JSON.parse(okRes.body as string).text).toBe('OpenRouter reply');
  });

  it('enforces per-workspace rate limits with HTTP 429 and Retry-After', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const token = await loginDemoOwner(db);
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200 }
      )
    );

    const ctx = {
      env: { GEMINI_API_KEY: 'gm-secret' },
      fetchImpl: fetchMock,
      llmRateLimit: { maxRequests: 2, windowMs: 60_000, now: () => 1_700_000_000_000 },
    };

    const r1 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'gemini', prompt: '1' }),
      },
      db,
      ctx
    );
    const r2 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'gemini', prompt: '2' }),
      },
      db,
      ctx
    );
    const r3 = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/llm/completions',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: 'gemini', prompt: '3' }),
      },
      db,
      ctx
    );

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(JSON.parse(r3.body as string).error.code).toBe('rate_limited');
    expect(Number(r3.headers['Retry-After'])).toBeGreaterThanOrEqual(1);
    expect(db.data.audit.some((a) => a.action === 'llm.rate_limited')).toBe(true);
  });
});
