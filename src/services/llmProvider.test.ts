import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OPENROUTER_MODEL,
  callLlmCompletion,
  formatProviderModelBadge,
  getStoredGeminiKey,
  getStoredLlmConfig,
  getStoredLlmProvider,
  getStoredOpenRouterKey,
  getStoredOpenRouterModel,
  hasActiveLlmKey,
  setStoredGeminiKey,
  setStoredLlmProvider,
  setStoredOpenRouterKey,
  setStoredOpenRouterModel,
  type LlmConfig,
} from './llmProvider';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('llmProvider', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('persists and clears provider configuration in localStorage', () => {
    expect(getStoredLlmProvider()).toBe('gemini');
    expect(getStoredOpenRouterModel()).toBe(DEFAULT_OPENROUTER_MODEL);

    setStoredOpenRouterKey('  or-test-key  ');
    expect(getStoredOpenRouterKey()).toBe('or-test-key');
    // Auto-selects openrouter when only an OpenRouter key is stored
    expect(getStoredLlmProvider()).toBe('openrouter');

    setStoredGeminiKey('  gem-test-key  ');
    expect(getStoredGeminiKey()).toBe('gem-test-key');
    setStoredLlmProvider('gemini');
    setStoredOpenRouterModel('  google/gemini-2.5-flash  ');

    const cfg = getStoredLlmConfig();
    expect(cfg).toEqual({
      provider: 'gemini',
      geminiApiKey: 'gem-test-key',
      openRouterApiKey: 'or-test-key',
      openRouterModel: 'google/gemini-2.5-flash',
    });

    setStoredGeminiKey(null);
    setStoredOpenRouterKey(null);
    expect(getStoredGeminiKey()).toBeNull();
    expect(getStoredOpenRouterKey()).toBeNull();
  });

  it('computes active key and display badges', () => {
    const geminiCfg: LlmConfig = {
      provider: 'gemini',
      geminiApiKey: 'key-1',
      openRouterApiKey: null,
      openRouterModel: DEFAULT_OPENROUTER_MODEL,
    };
    expect(hasActiveLlmKey(geminiCfg)).toBe(true);

    const openRouterCfg: LlmConfig = {
      provider: 'openrouter',
      geminiApiKey: 'key-1',
      openRouterApiKey: '   ',
      openRouterModel: '',
    };
    expect(hasActiveLlmKey(openRouterCfg)).toBe(false);

    expect(formatProviderModelBadge('local')).toBe('Local Engine');
    expect(formatProviderModelBadge('openrouter', 'nvidia/nemotron-3-nano-30b-a3b:free')).toBe(
      'OpenRouter · nemotron-3-nano-30b-a3b (free)'
    );
    expect(formatProviderModelBadge('gemini', 'gemini-2.5-flash')).toBe(
      'Gemini · gemini-2.5-flash'
    );
  });

  it('calls OpenRouter and retries without response_format when jsonMode triggers 400', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('response_format unsupported', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: 'nvidia/nemotron-3-nano-30b-a3b:free',
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

    const res = await callLlmCompletion({
      config: {
        provider: 'openrouter',
        geminiApiKey: null,
        openRouterApiKey: 'or-secret-token',
        openRouterModel: DEFAULT_OPENROUTER_MODEL,
      },
      prompt: 'Return JSON',
      systemPrompt: 'You are a planner',
      jsonMode: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      text: '{"ok":true}',
      provider: 'openrouter',
      model: 'nvidia/nemotron-3-nano-30b-a3b:free',
    });
  });

  it('throws on missing OpenRouter key or empty OpenRouter response', async () => {
    await expect(
      callLlmCompletion({
        config: {
          provider: 'openrouter',
          geminiApiKey: null,
          openRouterApiKey: null,
          openRouterModel: DEFAULT_OPENROUTER_MODEL,
        },
        prompt: 'Hi',
      })
    ).rejects.toThrow(/OpenRouter API key not configured/i);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '   ' } }] }), {
        status: 200,
      })
    );

    await expect(
      callLlmCompletion({
        config: {
          provider: 'openrouter',
          geminiApiKey: null,
          openRouterApiKey: 'or-key',
          openRouterModel: DEFAULT_OPENROUTER_MODEL,
        },
        prompt: 'Hi',
      })
    ).rejects.toThrow(/OpenRouter returned empty response/i);
  });

  it('cascades through Gemini fallback models on 404 and fails fast on 401', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('model not found', { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Synthesized reply' }] } }],
          }),
          { status: 200 }
        )
      );

    const geminiConfig: LlmConfig = {
      provider: 'gemini',
      geminiApiKey: 'gem-key',
      openRouterApiKey: null,
      openRouterModel: DEFAULT_OPENROUTER_MODEL,
    };

    const res = await callLlmCompletion({
      config: geminiConfig,
      prompt: 'Hello',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      text: 'Synthesized reply',
      provider: 'gemini',
      model: 'gemini-2.0-flash',
    });

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response('invalid api key', { status: 401 }));
    await expect(
      callLlmCompletion({ config: geminiConfig, prompt: 'Hello' })
    ).rejects.toThrow(/Gemini API 401/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws when Gemini key is missing', async () => {
    await expect(
      callLlmCompletion({
        config: {
          provider: 'gemini',
          geminiApiKey: null,
          openRouterApiKey: null,
          openRouterModel: DEFAULT_OPENROUTER_MODEL,
        },
        prompt: 'Hello',
      })
    ).rejects.toThrow(/Gemini API key not configured/i);
  });
});

describe('llmProvider resilience and error contract preservation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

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
});
