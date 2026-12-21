import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callLlmCompletion,
  getStoredLlmConfig,
  hasActiveLlmKey,
  resolveEffectiveLlmConfig,
} from './llmProvider';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('llmProvider resilience and error contract preservation', () => {
  it('retries transient OpenRouter 503 and preserves HTTP 400 jsonMode fallback', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      calls += 1;
      expect(init?.signal).toBeDefined();
      if (calls === 1) {
        return new Response('overloaded', { status: 503 });
      }
      if (calls === 2) {
        // Model rejects response_format: json_object with 400 -> must not retry 400, must fall back
        return new Response('json_object unsupported', { status: 400 });
      }
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.response_format).toBeUndefined();
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await callLlmCompletion({
      prompt: 'Return JSON',
      jsonMode: true,
      config: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: '',
      },
    });

    expect(result.text).toBe('{"ok":true}');
    expect(calls).toBe(3);
  });

  it('retries transient Gemini 503 and preserves HTTP 404 model cascade fallback', async () => {
    const requestedUrls: string[] = [];
    let calls = 0;
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls += 1;
      requestedUrls.push(String(url));
      expect(init?.signal).toBeDefined();
      if (calls === 1) {
        // First candidate returns 404 -> fail fast to next candidate
        return new Response('model not found', { status: 404 });
      }
      if (calls === 2) {
        // Second candidate returns 503 -> retry with backoff
        return new Response('temporarily unavailable', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Hello from Gemini' }] } }],
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await callLlmCompletion({
      prompt: 'Say hello',
      config: {
        provider: 'gemini',
        openRouterApiKey: '',
        openRouterModel: '',
        geminiApiKey: 'test-gemini-key',
      },
    });

    expect(result.text).toBe('Hello from Gemini');
    expect(calls).toBe(3);
    expect(requestedUrls[0]).not.toBe(requestedUrls[1]);
    expect(requestedUrls[1]).toBe(requestedUrls[2]);
  });

  it('sends multi-turn messages and maxTokens to OpenRouter and respects AbortSignal', async () => {
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.max_tokens).toBe(2048);
      expect(parsed.messages).toEqual([
        { role: 'system', content: 'Be concise.' },
        { role: 'user', content: 'Turn 1' },
        { role: 'assistant', content: 'Reply 1' },
        { role: 'user', content: 'Turn 2' },
      ]);
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: 'Reply 2' } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await callLlmCompletion({
      systemPrompt: 'Be concise.',
      messages: [
        { role: 'user', content: 'Turn 1' },
        { role: 'assistant', content: 'Reply 1' },
        { role: 'user', content: 'Turn 2' },
      ],
      maxTokens: 2048,
      timeoutMs: 12_000,
      config: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
    });
    expect(res.text).toBe('Reply 2');

    // Pre-aborted AbortSignal must reject immediately without calling fetch
    const controller = new AbortController();
    controller.abort(new DOMException('Cancelled', 'AbortError'));
    await expect(
      callLlmCompletion({
        prompt: 'Should abort',
        signal: controller.signal,
        config: {
          provider: 'openrouter',
          openRouterApiKey: 'test-key',
          openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
          geminiApiKey: null,
        },
      })
    ).rejects.toThrow(/Cancelled|Abort/i);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('maps multi-turn messages and systemInstruction for Gemini and respects AbortSignal', async () => {
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.systemInstruction).toEqual({
        parts: [{ text: 'System rules' }],
      });
      expect(parsed.contents).toEqual([
        { role: 'user', parts: [{ text: 'First prompt' }] },
        { role: 'model', parts: [{ text: 'First answer' }] },
        { role: 'user', parts: [{ text: 'Second prompt' }] },
      ]);
      expect(parsed.generationConfig.maxOutputTokens).toBe(1024);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Second answer' }] } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await callLlmCompletion({
      messages: [
        { role: 'system', content: 'System rules' },
        { role: 'user', content: 'First prompt' },
        { role: 'assistant', content: 'First answer' },
        { role: 'user', content: 'Second prompt' },
      ],
      maxTokens: 1024,
      config: {
        provider: 'gemini',
        geminiApiKey: 'test-gemini-key',
        openRouterApiKey: null,
        openRouterModel: '',
      },
    });
    expect(res.text).toBe('Second answer');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('routes signed-in completions through /api/v1/llm/completions without reading LLM API keys from localStorage', async () => {
    const accessedKeys: string[] = [];
    const storageMap = new Map<string, string>([
      ['repostitch_api_token_v1', 'rs_sess_signed_in_token'],
      ['repostitch_gemini_api_key', 'should-never-be-read'],
      ['repostitch_openrouter_api_key', 'should-never-be-read'],
    ]);
    const mockStorage = {
      getItem: vi.fn((key: string) => {
        accessedKeys.push(key);
        return storageMap.get(key) ?? null;
      }),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: storageMap.size,
    };
    vi.stubGlobal('window', { localStorage: mockStorage, location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', mockStorage);

    const storedConfig = getStoredLlmConfig();
    expect(storedConfig.useServerProxy).toBe(true);
    expect(storedConfig.geminiApiKey).toBeNull();
    expect(storedConfig.openRouterApiKey).toBeNull();
    expect(hasActiveLlmKey(storedConfig)).toBe(true);

    const effective = resolveEffectiveLlmConfig(undefined, 'ignored-when-signed-in');
    expect(effective.useServerProxy).toBe(true);
    expect(effective.geminiApiKey).toBeNull();

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/v1/llm/completions');
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer rs_sess_signed_in_token');
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.provider).toBe('gemini');
      expect(parsed.geminiApiKey).toBeUndefined();
      expect(parsed.openRouterApiKey).toBeUndefined();
      return new Response(
        JSON.stringify({
          text: 'Proxied completion',
          provider: 'gemini',
          model: 'gemini-2.5-flash-001',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await callLlmCompletion({
      prompt: 'Build workspace',
      config: effective,
    });

    expect(res).toEqual({
      text: 'Proxied completion',
      provider: 'gemini',
      model: 'gemini-2.5-flash-001',
    });
    expect(accessedKeys).not.toContain('repostitch_gemini_api_key');
    expect(accessedKeys).not.toContain('repostitch_openrouter_api_key');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('sends Gemini key in x-goog-api-key header rather than URL query string in direct fallback mode', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).not.toContain('?key=');
      expect(url).not.toContain('direct-gemini-key');
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe('direct-gemini-key');
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Header auth ok' }] } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await callLlmCompletion({
      prompt: 'Ping',
      config: {
        provider: 'gemini',
        geminiApiKey: 'direct-gemini-key',
        openRouterApiKey: null,
        openRouterModel: '',
        useServerProxy: false,
      },
    });
    expect(res.text).toBe('Header auth ok');
  });
});
