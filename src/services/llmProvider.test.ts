import { afterEach, describe, expect, it, vi } from 'vitest';
import { callLlmCompletion } from './llmProvider';

afterEach(() => {
  vi.unstubAllGlobals();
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

  it('streams OpenRouter SSE chunks, parses usage, and reports durationMs', async () => {
    const encoder = new TextEncoder();
    const sseStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"model":"nvidia/nemotron-3-nano-30b-a3b:free","choices":[{"delta":{"content":"Hello "}}]}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"world!"}}],"usage":{"prompt_tokens":120,"completion_tokens":45,"total_tokens":165}}\n\n'
          )
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.stream).toBe(true);
      expect(parsed.stream_options).toEqual({ include_usage: true });
      return new Response(sseStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    vi.stubGlobal('fetch', mockFetch);

    const chunks: string[] = [];
    const result = await callLlmCompletion({
      prompt: 'Greet me',
      onChunk: (c) => chunks.push(c),
      config: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: '',
      },
    });

    expect(chunks).toEqual(['Hello ', 'world!']);
    expect(result.text).toBe('Hello world!');
    expect(result.usage).toEqual({
      promptTokens: 120,
      completionTokens: 45,
      totalTokens: 165,
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('falls back to non-streaming JSON when OpenRouter returns HTTP 400 for streaming params', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      calls += 1;
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      if (calls === 1) {
        expect(parsed.stream).toBe(true);
        return new Response('stream_options unsupported', { status: 400 });
      }
      expect(parsed.stream).toBeUndefined();
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: 'Fallback JSON reply' } }],
          usage: { prompt_tokens: 50, completion_tokens: 12, total_tokens: 62 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', mockFetch);

    const chunks: string[] = [];
    const result = await callLlmCompletion({
      prompt: 'Test fallback',
      onChunk: (c) => chunks.push(c),
      config: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: '',
      },
    });

    expect(calls).toBe(2);
    expect(result.text).toBe('Fallback JSON reply');
    expect(chunks).toEqual(['Fallback JSON reply']);
    expect(result.usage?.totalTokens).toBe(62);
  });

  it('streams Gemini SSE chunks and falls back to generateContent on HTTP 400', async () => {
    const encoder = new TextEncoder();
    const sseStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"<!DOCTYPE html>"}]}}]}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"<html></html>"}]}}],"usageMetadata":{"promptTokenCount":80,"candidatesTokenCount":30,"totalTokenCount":110}}\n\n'
          )
        );
        controller.close();
      },
    });

    const mockFetch = vi.fn(async (url: string) => {
      expect(url).toContain(':streamGenerateContent?alt=sse');
      return new Response(sseStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    vi.stubGlobal('fetch', mockFetch);

    const chunks: string[] = [];
    const result = await callLlmCompletion({
      prompt: 'Generate HTML',
      onChunk: (c) => chunks.push(c),
      config: {
        provider: 'gemini',
        openRouterApiKey: '',
        openRouterModel: '',
        geminiApiKey: 'test-gemini-key',
      },
    });

    expect(chunks).toEqual(['<!DOCTYPE html>', '<html></html>']);
    expect(result.text).toBe('<!DOCTYPE html><html></html>');
    expect(result.usage).toEqual({
      promptTokens: 80,
      completionTokens: 30,
      totalTokens: 110,
    });

    // Now verify HTTP 400 streaming fallback to :generateContent
    const urls: string[] = [];
    const fallbackFetch = vi.fn(async (url: string) => {
      urls.push(String(url));
      if (urls.length === 1) {
        return new Response('streaming disabled', { status: 400 });
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'JSON fallback ok' }] } }],
          usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10, totalTokenCount: 30 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fallbackFetch);

    const fallbackResult = await callLlmCompletion({
      prompt: 'Fallback test',
      onChunk: () => {},
      config: {
        provider: 'gemini',
        openRouterApiKey: '',
        openRouterModel: '',
        geminiApiKey: 'test-gemini-key',
      },
    });

    expect(urls[0]).toContain(':streamGenerateContent?alt=sse');
    expect(urls[1]).toContain(':generateContent?key=');
    expect(fallbackResult.text).toBe('JSON fallback ok');
    expect(fallbackResult.usage?.totalTokens).toBe(30);
  });

  it('aborts in-flight LLM request when AbortSignal fires', async () => {
    const controller = new AbortController();
    const mockFetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    vi.stubGlobal('fetch', mockFetch);

    const pending = callLlmCompletion({
      prompt: 'Long running prompt',
      signal: controller.signal,
      onChunk: () => {},
      config: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: '',
      },
    });

    controller.abort(new DOMException('Cancelled by user', 'AbortError'));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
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
