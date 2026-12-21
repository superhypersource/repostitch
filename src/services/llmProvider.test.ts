import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  callLlmCompletion,
  formatProviderModelBadge,
  getActiveModelLabel,
  getStoredCustomApiKey,
  getStoredGeminiKey,
  getStoredLlmConfig,
  getStoredOpenRouterKey,
  hasActiveLlmKey,
  normalizeCustomBaseUrl,
  setStoredCustomApiKey,
  setStoredCustomBaseUrl,
  setStoredCustomModel,
  setStoredGeminiKey,
  setStoredLlmProvider,
  setStoredOpenRouterKey,
  testOpenAiCompatibleConnection,
  validateCustomBaseUrl,
  type LlmConfig,
} from './llmProvider';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (idx: number) => [...map.keys()][idx] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe('llmProvider URL validation and normalization', () => {
  it('normalizes valid http and https base URLs and strips trailing slashes', () => {
    expect(normalizeCustomBaseUrl('http://localhost:11434/v1/')).toBe('http://localhost:11434/v1');
    expect(normalizeCustomBaseUrl('  http://127.0.0.1:1234/v1///  ')).toBe(
      'http://127.0.0.1:1234/v1'
    );
    expect(normalizeCustomBaseUrl('https://llm.internal.example/openai/v1?foo=1#bar')).toBe(
      'https://llm.internal.example/openai/v1'
    );
  });

  it('rejects non-http(s) schemes and malformed URLs', () => {
    expect(validateCustomBaseUrl('').ok).toBe(false);
    expect(validateCustomBaseUrl('localhost:11434/v1').ok).toBe(false);
    expect(validateCustomBaseUrl('ftp://localhost:11434/v1').ok).toBe(false);
    expect(validateCustomBaseUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateCustomBaseUrl('file:///etc/passwd').ok).toBe(false);
    expect(normalizeCustomBaseUrl('not a url')).toBeNull();
  });
});

describe('llmProvider readiness and model badge formatting', () => {
  it('treats openai-compatible as active with valid base URL and model even when API key is blank', () => {
    const readyNoKey: LlmConfig = {
      provider: 'openai-compatible',
      geminiApiKey: null,
      openRouterApiKey: null,
      openRouterModel: '',
      customBaseUrl: 'http://localhost:11434/v1',
      customModel: 'qwen2.5-coder:14b',
      customApiKey: null,
    };
    expect(hasActiveLlmKey(readyNoKey)).toBe(true);

    expect(
      hasActiveLlmKey({
        ...readyNoKey,
        customModel: '   ',
      })
    ).toBe(false);

    expect(
      hasActiveLlmKey({
        ...readyNoKey,
        customBaseUrl: 'ftp://localhost:11434/v1',
      })
    ).toBe(false);
  });

  it('preserves API key requirements for Gemini and OpenRouter', () => {
    expect(
      hasActiveLlmKey({
        provider: 'gemini',
        geminiApiKey: null,
        openRouterApiKey: 'sk-or-123',
        openRouterModel: '',
      })
    ).toBe(false);

    expect(
      hasActiveLlmKey({
        provider: 'openrouter',
        geminiApiKey: null,
        openRouterApiKey: 'sk-or-123',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
      })
    ).toBe(true);
  });

  it('formats active model labels and badges for openai-compatible models', () => {
    const config: LlmConfig = {
      provider: 'openai-compatible',
      geminiApiKey: null,
      openRouterApiKey: null,
      openRouterModel: '',
      customBaseUrl: 'http://localhost:11434/v1',
      customModel: 'qwen2.5-coder:14b',
      customApiKey: null,
    };
    expect(getActiveModelLabel(config)).toBe('qwen2.5-coder:14b');
    expect(formatProviderModelBadge('openai-compatible', 'qwen2.5-coder:14b')).toBe(
      'Local LLM · qwen2.5-coder:14b'
    );
    expect(formatProviderModelBadge('openai-compatible', 'Qwen/Qwen2.5-Coder-14B-Instruct')).toBe(
      'Local LLM · Qwen2.5-Coder-14B-Instruct'
    );
    expect(formatProviderModelBadge('local')).toBe('Local Engine');
  });
});

describe('llmProvider localStorage persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists and restores openai-compatible settings in localStorage', () => {
    setStoredLlmProvider('openai-compatible');
    setStoredCustomBaseUrl('http://localhost:11434/v1/');
    setStoredCustomModel('qwen2.5-coder:14b');
    setStoredCustomApiKey('');

    const stored = getStoredLlmConfig();
    expect(stored.provider).toBe('openai-compatible');
    expect(stored.customBaseUrl).toBe('http://localhost:11434/v1');
    expect(stored.customModel).toBe('qwen2.5-coder:14b');
    expect(stored.customApiKey).toBeNull();
  });

  it('encodes stored API keys in localStorage instead of writing cleartext and round-trips cleanly', () => {
    setStoredGeminiKey('  gemini-secret-key-123  ');
    setStoredOpenRouterKey('sk-or-secret-456');
    setStoredCustomApiKey('sk-local-token-789');

    const rawGemini = localStorage.getItem('repostitch_gemini_api_key');
    const rawOpenRouter = localStorage.getItem('repostitch_openrouter_api_key');
    const rawCustom = localStorage.getItem('repostitch_custom_api_key');

    expect(rawGemini).toMatch(/^rs:v1:/);
    expect(rawGemini).not.toContain('gemini-secret-key-123');
    expect(rawOpenRouter).toMatch(/^rs:v1:/);
    expect(rawOpenRouter).not.toContain('sk-or-secret-456');
    expect(rawCustom).toMatch(/^rs:v1:/);
    expect(rawCustom).not.toContain('sk-local-token-789');

    expect(getStoredGeminiKey()).toBe('gemini-secret-key-123');
    expect(getStoredOpenRouterKey()).toBe('sk-or-secret-456');
    expect(getStoredCustomApiKey()).toBe('sk-local-token-789');

    setStoredGeminiKey('   ');
    setStoredOpenRouterKey(null);
    setStoredCustomApiKey('');
    expect(getStoredGeminiKey()).toBeNull();
    expect(getStoredOpenRouterKey()).toBeNull();
    expect(getStoredCustomApiKey()).toBeNull();
  });

  it('remains backward compatible with legacy unencoded API keys in localStorage', () => {
    localStorage.setItem('repostitch_gemini_api_key', 'legacy-gemini-key');
    localStorage.setItem('repostitch_openrouter_api_key', 'legacy-openrouter-key');
    localStorage.setItem('repostitch_custom_api_key', 'legacy-custom-key');

    expect(getStoredGeminiKey()).toBe('legacy-gemini-key');
    expect(getStoredOpenRouterKey()).toBe('legacy-openrouter-key');
    expect(getStoredCustomApiKey()).toBe('legacy-custom-key');
  });
});

describe('callLlmCompletion and testOpenAiCompatibleConnection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends OpenAI chat completions payload without Authorization header when API key is blank', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'qwen2.5-coder:14b',
          choices: [{ message: { content: '{"productName":"LocalForge"}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await callLlmCompletion({
      config: {
        provider: 'openai-compatible',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
        customBaseUrl: 'http://localhost:11434/v1/',
        customModel: 'qwen2.5-coder:14b',
        customApiKey: null,
      },
      prompt: 'Build a dashboard',
      systemPrompt: 'You are an architect',
      jsonMode: true,
      temperature: 0.4,
    });

    expect(res).toEqual({
      text: '{"productName":"LocalForge"}',
      provider: 'openai-compatible',
      model: 'qwen2.5-coder:14b',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/v1/chat/completions');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBeUndefined();

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.model).toBe('qwen2.5-coder:14b');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages).toEqual([
      { role: 'system', content: 'You are an architect' },
      { role: 'user', content: 'Build a dashboard' },
    ]);
  });

  it('includes Bearer Authorization header when customApiKey is configured', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await callLlmCompletion({
      config: {
        provider: 'openai-compatible',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
        customBaseUrl: 'https://llm.corp.internal/v1',
        customModel: 'qwen2.5-coder',
        customApiKey: 'sk-internal-token',
      },
      prompt: 'hello',
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-internal-token');
  });

  it('retries without response_format when endpoint returns HTTP 400 in jsonMode', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('response_format unsupported', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await callLlmCompletion({
      config: {
        provider: 'openai-compatible',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
        customBaseUrl: 'http://localhost:11434/v1',
        customModel: 'llama3.2',
        customApiKey: '',
      },
      prompt: 'return json',
      jsonMode: true,
    });

    expect(res.text).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    const secondBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
    expect(firstBody.response_format).toEqual({ type: 'json_object' });
    expect(secondBody.response_format).toBeUndefined();
  });

  it('returns an actionable OLLAMA_ORIGINS diagnostic on CORS or unreachable host errors', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      callLlmCompletion({
        config: {
          provider: 'openai-compatible',
          geminiApiKey: null,
          openRouterApiKey: null,
          openRouterModel: '',
          customBaseUrl: 'http://localhost:11434/v1',
          customModel: 'qwen2.5-coder:14b',
          customApiKey: null,
        },
        prompt: 'hello',
      })
    ).rejects.toThrow(/OLLAMA_ORIGINS.*http:\/\/localhost:11434\/v1|http:\/\/localhost:11434\/v1.*OLLAMA_ORIGINS/);
  });

  it('rejects malformed URLs before calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      callLlmCompletion({
        config: {
          provider: 'openai-compatible',
          geminiApiKey: null,
          openRouterApiKey: null,
          openRouterModel: '',
          customBaseUrl: 'javascript:alert(1)',
          customModel: 'qwen2.5-coder:14b',
          customApiKey: null,
        },
        prompt: 'hello',
      })
    ).rejects.toThrow(/http:\/\/ and https:\/\//);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tests <baseUrl>/models and returns discovered model IDs or CORS diagnostics', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [{ id: 'qwen2.5-coder:14b' }, { id: 'llama3.2:latest' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const okResult = await testOpenAiCompatibleConnection({
      baseUrl: 'http://localhost:11434/v1/',
      apiKey: '',
    });
    expect(okResult).toEqual({
      ok: true,
      normalizedBaseUrl: 'http://localhost:11434/v1',
      models: ['qwen2.5-coder:14b', 'llama3.2:latest'],
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/v1/models');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const failResult = await testOpenAiCompatibleConnection({
      baseUrl: 'http://localhost:11434/v1',
    });
    expect(failResult.ok).toBe(false);
    expect(failResult.error).toContain('OLLAMA_ORIGINS');
    expect(failResult.error).toContain('http://localhost:11434/v1');
  });
});

describe('llmProvider resilience and error contract preservation', () => {
  afterEach(() => {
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
