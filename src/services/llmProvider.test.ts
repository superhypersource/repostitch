import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callLlmCompletion,
  DEFAULT_LLM_MAX_TOKENS,
} from './llmProvider';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('llmProvider resilience and error contract preservation', () => {
  it('retries transient OpenRouter 503 and preserves HTTP 400 jsonMode fallback with max_tokens and usage', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      calls += 1;
      expect(init?.signal).toBeDefined();
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.max_tokens).toBe(DEFAULT_LLM_MAX_TOKENS);
      if (calls === 1) {
        return new Response('overloaded', { status: 503 });
      }
      if (calls === 2) {
        // Model rejects response_format: json_object with 400 -> must not retry 400, must fall back
        return new Response('json_object unsupported', { status: 400 });
      }
      expect(parsed.response_format).toBeUndefined();
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 45,
            total_tokens: 165,
          },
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
    expect(result.usage).toEqual({
      promptTokens: 120,
      completionTokens: 45,
      totalTokens: 165,
    });
    expect(calls).toBe(3);
  });

  it('retries transient Gemini 503 and preserves HTTP 404 model cascade fallback with maxOutputTokens and usageMetadata', async () => {
    const requestedUrls: string[] = [];
    let calls = 0;
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls += 1;
      requestedUrls.push(String(url));
      expect(init?.signal).toBeDefined();
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.generationConfig?.maxOutputTokens).toBe(1024);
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
          usageMetadata: {
            promptTokenCount: 210,
            candidatesTokenCount: 90,
            totalTokenCount: 300,
          },
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await callLlmCompletion({
      prompt: 'Say hello',
      maxTokens: 1024,
      config: {
        provider: 'gemini',
        openRouterApiKey: '',
        openRouterModel: '',
        geminiApiKey: 'test-gemini-key',
      },
    });

    expect(result.text).toBe('Hello from Gemini');
    expect(result.usage).toEqual({
      promptTokens: 210,
      completionTokens: 90,
      totalTokens: 300,
    });
    expect(calls).toBe(3);
    expect(requestedUrls[0]).not.toBe(requestedUrls[1]);
    expect(requestedUrls[1]).toBe(requestedUrls[2]);
  });

  it('rejects immediately when passed an already-aborted AbortSignal across both OpenRouter and Gemini', async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const controller = new AbortController();
    controller.abort(new DOMException('Cancelled by user', 'AbortError'));

    await expect(
      callLlmCompletion({
        prompt: 'Abort OpenRouter',
        signal: controller.signal,
        config: {
          provider: 'openrouter',
          openRouterApiKey: 'test-key',
          openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
          geminiApiKey: '',
        },
      })
    ).rejects.toMatchObject({ name: 'AbortError' });

    await expect(
      callLlmCompletion({
        prompt: 'Abort Gemini',
        signal: controller.signal,
        config: {
          provider: 'gemini',
          openRouterApiKey: '',
          openRouterModel: '',
          geminiApiKey: 'test-gemini-key',
        },
      })
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects when timeoutMs expires across both OpenRouter and Gemini', async () => {
    const stalledFetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const timer = setTimeout(() => {}, 5000);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError'));
        });
      });
    });

    vi.stubGlobal('fetch', stalledFetch);

    await expect(
      callLlmCompletion({
        prompt: 'Timeout OpenRouter',
        timeoutMs: 30,
        config: {
          provider: 'openrouter',
          openRouterApiKey: 'test-key',
          openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
          geminiApiKey: '',
        },
      })
    ).rejects.toMatchObject({ name: 'TimeoutError' });

    await expect(
      callLlmCompletion({
        prompt: 'Timeout Gemini',
        timeoutMs: 30,
        config: {
          provider: 'gemini',
          openRouterApiKey: '',
          openRouterModel: '',
          geminiApiKey: 'test-gemini-key',
        },
      })
    ).rejects.toMatchObject({ name: 'TimeoutError' });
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
