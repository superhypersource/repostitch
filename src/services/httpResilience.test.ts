import { describe, expect, it, vi } from 'vitest';
import { fetchWithResilience, parseRetryAfterMs } from './httpResilience';

describe('fetchWithResilience', () => {
  it('retries transient HTTP 503 and network errors with exponential backoff and succeeds on recovery', async () => {
    let attempts = 0;
    const delays: number[] = [];

    const mockFetch = vi.fn<typeof fetch>(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (attempts === 2) {
        throw new TypeError('fetch failed');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const res = await fetchWithResilience(
      'https://api.github.com/repos/acme/demo',
      { method: 'GET' },
      {
        fetchImpl: mockFetch,
        maxRetries: 3,
        baseDelayMs: 100,
        maxDelayMs: 1000,
        random: () => 0.5,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    );

    expect(res.status).toBe(200);
    expect(attempts).toBe(3);
    expect(delays).toEqual([50, 100]);
  });

  it('fails fast on HTTP 400 and 404 without retrying', async () => {
    for (const status of [400, 404]) {
      const mockFetch = vi.fn<typeof fetch>(async () => new Response('nope', { status }));

      const res = await fetchWithResilience(
        'https://api.github.com/repos/acme/missing',
        { method: 'GET' },
        { fetchImpl: mockFetch, maxRetries: 3, sleep: async () => {} },
      );

      expect(res.status).toBe(status);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    }
  });

  it('does not blindly retry non-idempotent POST writes unless explicitly opted in', async () => {
    const postFetch = vi.fn<typeof fetch>(async () => new Response('err', { status: 503 }));
    const res = await fetchWithResilience(
      'https://api.github.com/user/repos',
      { method: 'POST', body: '{}' },
      { fetchImpl: postFetch, sleep: async () => {} },
    );
    expect(res.status).toBe(503);
    expect(postFetch).toHaveBeenCalledTimes(1);

    let llmAttempts = 0;
    const llmFetch = vi.fn<typeof fetch>(async () => {
      llmAttempts += 1;
      return llmAttempts === 1
        ? new Response('overloaded', { status: 503 })
        : new Response('ok', { status: 200 });
    });
    const llmRes = await fetchWithResilience(
      'https://openrouter.ai/api/v1/chat/completions',
      { method: 'POST', body: '{}' },
      { fetchImpl: llmFetch, retryNonIdempotent: true, sleep: async () => {} },
    );
    expect(llmRes.status).toBe(200);
    expect(llmAttempts).toBe(2);
  });

  it('honors Retry-After on HTTP 429 and enforces per-request timeout and caller AbortSignal', async () => {
    expect(parseRetryAfterMs('2', 5000)).toBe(2000);
    expect(parseRetryAfterMs('60', 5000)).toBe(5000);

    const delays: number[] = [];
    let attempts = 0;
    const rateLimitedFetch = vi.fn<typeof fetch>(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response('rate limited', {
          status: 429,
          headers: { 'retry-after': '1' },
        });
      }
      return new Response('ok', { status: 200 });
    });

    const okRes = await fetchWithResilience(
      'https://api.github.com/user',
      {},
      {
        fetchImpl: rateLimitedFetch,
        maxRetries: 2,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    );
    expect(okRes.status).toBe(200);
    expect(delays).toEqual([1000]);

    // Timeout cancellation
    const stalledFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        const keepAlive = setTimeout(() => {}, 5000);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(keepAlive);
          reject(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError'));
        });
      });

    await expect(
      fetchWithResilience(
        'https://api.github.com/stalled',
        {},
        { fetchImpl: stalledFetch, timeoutMs: 40, maxRetries: 2 },
      ),
    ).rejects.toThrow();

    // Caller AbortSignal cancellation
    const controller = new AbortController();
    controller.abort(new DOMException('Cancelled by user', 'AbortError'));
    await expect(
      fetchWithResilience(
        'https://api.github.com/cancelled',
        { signal: controller.signal },
        { fetchImpl: stalledFetch, timeoutMs: 5000 },
      ),
    ).rejects.toThrow();
  });
});
