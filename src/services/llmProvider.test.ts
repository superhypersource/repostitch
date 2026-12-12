import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  callLlmCompletion,
  formatProviderModelBadge,
  getActiveModelLabel,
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

  it('computes active key, model label, and display badges', () => {
    const geminiCfg: LlmConfig = {
      provider: 'gemini',
      geminiApiKey: 'key-1',
      openRouterApiKey: null,
      openRouterModel: DEFAULT_OPENROUTER_MODEL,
    };
    expect(hasActiveLlmKey(geminiCfg)).toBe(true);
    expect(getActiveModelLabel(geminiCfg)).toBe(DEFAULT_GEMINI_MODEL);

    const openRouterCfg: LlmConfig = {
      provider: 'openrouter',
      geminiApiKey: 'key-1',
      openRouterApiKey: '   ',
      openRouterModel: '',
    };
    expect(hasActiveLlmKey(openRouterCfg)).toBe(false);
    expect(getActiveModelLabel(openRouterCfg)).toBe(DEFAULT_OPENROUTER_MODEL);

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
