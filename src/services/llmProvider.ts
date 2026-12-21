import type { LlmTokenUsage } from '../types/repostitch';
import { fetchWithResilience } from './httpResilience';

export type { LlmTokenUsage };
export type LlmProviderId = 'gemini' | 'openrouter';

export interface OpenRouterPresetModel {
  id: string;
  label: string;
  badge: string;
  description: string;
}

export const OPENROUTER_MODEL_PRESETS: OpenRouterPresetModel[] = [
  {
    id: 'nvidia/nemotron-3-nano-30b-a3b:free',
    label: 'NVIDIA Nemotron 3 Nano 30B (Free)',
    badge: 'Free · Fast',
    description: 'Fast browser-friendly NVIDIA Nemotron MoE model via OpenRouter',
  },
  {
    id: 'nvidia/llama-3.3-nemotron-super-49b-v1',
    label: 'NVIDIA Llama 3.3 Nemotron Super 49B',
    badge: 'Reasoning',
    description: 'High-reasoning NVIDIA Nemotron model for architecture & full-page UI code',
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    label: 'NVIDIA Llama 3.1 Nemotron 70B',
    badge: 'Flagship',
    description: 'Rich product invention & multi-surface HTML synthesis',
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (via OpenRouter)',
    badge: 'Balanced',
    description: 'Google Gemini 2.5 Flash routed through OpenRouter',
  },
];

export interface LlmConfig {
  provider: LlmProviderId;
  geminiApiKey: string | null;
  openRouterApiKey: string | null;
  openRouterModel: string;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionParams {
  config: LlmConfig;
  prompt?: string;
  messages?: LlmMessage[];
  systemPrompt?: string;
  jsonMode?: boolean;
  temperature?: number;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
  stream?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LlmCompletionResult {
  text: string;
  provider: LlmProviderId;
  model: string;
  durationMs: number;
  usage?: LlmTokenUsage;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError';
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('Request aborted', 'AbortError');
}

function normalizeOpenRouterUsage(raw?: {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}): LlmTokenUsage | undefined {
  if (!raw) return undefined;
  const promptTokens = typeof raw.prompt_tokens === 'number' && Number.isFinite(raw.prompt_tokens) ? raw.prompt_tokens : 0;
  const completionTokens =
    typeof raw.completion_tokens === 'number' && Number.isFinite(raw.completion_tokens)
      ? raw.completion_tokens
      : 0;
  const totalTokens =
    typeof raw.total_tokens === 'number' && Number.isFinite(raw.total_tokens)
      ? raw.total_tokens
      : promptTokens + completionTokens;
  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return undefined;
  return { promptTokens, completionTokens, totalTokens };
}

function normalizeGeminiUsage(raw?: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}): LlmTokenUsage | undefined {
  if (!raw) return undefined;
  const promptTokens =
    typeof raw.promptTokenCount === 'number' && Number.isFinite(raw.promptTokenCount)
      ? raw.promptTokenCount
      : 0;
  const completionTokens =
    typeof raw.candidatesTokenCount === 'number' && Number.isFinite(raw.candidatesTokenCount)
      ? raw.candidatesTokenCount
      : 0;
  const totalTokens =
    typeof raw.totalTokenCount === 'number' && Number.isFinite(raw.totalTokenCount)
      ? raw.totalTokenCount
      : promptTokens + completionTokens;
  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return undefined;
  return { promptTokens, completionTokens, totalTokens };
}

async function readSseEvents(
  response: Response,
  onData: (dataPayload: string) => void,
  signal?: AbortSignal
): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const processBuffer = (flushAll: boolean) => {
    const normalized = buffer.replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');
    if (!flushAll) {
      buffer = lines.pop() ?? '';
    } else {
      buffer = '';
    }
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(':')) continue;
      if (trimmed.startsWith('data:')) {
        const payload = trimmed.slice(5).trim();
        if (payload && payload !== '[DONE]') {
          onData(payload);
        }
      }
    }
  };

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw createAbortError(signal);
      }
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        processBuffer(false);
      }
    }
    buffer += decoder.decode();
    processBuffer(true);
  } finally {
    signal?.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }
}

export async function parseOpenRouterSseStream(
  response: Response,
  onChunk?: (chunk: string) => void,
  signal?: AbortSignal
): Promise<{ text: string; model?: string; usage?: LlmTokenUsage }> {
  let fullText = '';
  let resolvedModel: string | undefined;
  let usage: LlmTokenUsage | undefined;

  await readSseEvents(
    response,
    (payload) => {
      try {
        const parsed = JSON.parse(payload) as {
          model?: string;
          choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
          };
        };
        if (parsed.model) resolvedModel = parsed.model;
        const delta =
          parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
        if (delta) {
          fullText += delta;
          onChunk?.(delta);
        }
        const normalized = normalizeOpenRouterUsage(parsed.usage);
        if (normalized) usage = normalized;
      } catch {
        // Ignore non-JSON heartbeat/comment frames
      }
    },
    signal
  );

  return { text: fullText.trim(), model: resolvedModel, usage };
}

export async function parseGeminiSseStream(
  response: Response,
  onChunk?: (chunk: string) => void,
  signal?: AbortSignal
): Promise<{ text: string; usage?: LlmTokenUsage }> {
  let fullText = '';
  let usage: LlmTokenUsage | undefined;

  await readSseEvents(
    response,
    (payload) => {
      try {
        const parsed = JSON.parse(payload) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        };
        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          if (part.text) {
            fullText += part.text;
            onChunk?.(part.text);
          }
        }
        const normalized = normalizeGeminiUsage(parsed.usageMetadata);
        if (normalized) usage = normalized;
      } catch {
        // Ignore malformed SSE lines
      }
    },
    signal
  );

  return { text: fullText.trim(), usage };
}

const GEMINI_KEY_STORAGE = 'repostitch_gemini_api_key';
const OPENROUTER_KEY_STORAGE = 'repostitch_openrouter_api_key';
const PROVIDER_STORAGE = 'repostitch_llm_provider';
const OPENROUTER_MODEL_STORAGE = 'repostitch_openrouter_model';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_OPENROUTER_MODEL = 'nvidia/nemotron-3-nano-30b-a3b:free';

export function getStoredGeminiKey(): string | null {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE);
  } catch {
    return null;
  }
}

export function setStoredGeminiKey(key: string | null): void {
  try {
    if (!key) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredOpenRouterKey(): string | null {
  try {
    return localStorage.getItem(OPENROUTER_KEY_STORAGE);
  } catch {
    return null;
  }
}

export function setStoredOpenRouterKey(key: string | null): void {
  try {
    if (!key) {
      localStorage.removeItem(OPENROUTER_KEY_STORAGE);
    } else {
      localStorage.setItem(OPENROUTER_KEY_STORAGE, key.trim());
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredLlmProvider(): LlmProviderId {
  try {
    const val = localStorage.getItem(PROVIDER_STORAGE);
    if (val === 'openrouter' || val === 'gemini') return val;
    if (getStoredOpenRouterKey() && !getStoredGeminiKey()) return 'openrouter';
    return 'gemini';
  } catch {
    return 'gemini';
  }
}

export function setStoredLlmProvider(provider: LlmProviderId): void {
  try {
    localStorage.setItem(PROVIDER_STORAGE, provider);
  } catch {
    // ignore
  }
}

export function getStoredOpenRouterModel(): string {
  try {
    return localStorage.getItem(OPENROUTER_MODEL_STORAGE) || DEFAULT_OPENROUTER_MODEL;
  } catch {
    return DEFAULT_OPENROUTER_MODEL;
  }
}

export function setStoredOpenRouterModel(model: string): void {
  try {
    const cleaned = model.trim();
    localStorage.setItem(OPENROUTER_MODEL_STORAGE, cleaned || DEFAULT_OPENROUTER_MODEL);
  } catch {
    // ignore
  }
}

export function getStoredLlmConfig(): LlmConfig {
  return {
    provider: getStoredLlmProvider(),
    geminiApiKey: getStoredGeminiKey(),
    openRouterApiKey: getStoredOpenRouterKey(),
    openRouterModel: getStoredOpenRouterModel(),
  };
}

export function hasActiveLlmKey(config: LlmConfig): boolean {
  if (config.provider === 'openrouter') {
    return Boolean(config.openRouterApiKey?.trim());
  }
  return Boolean(config.geminiApiKey?.trim());
}

export function formatProviderModelBadge(
  provider?: LlmProviderId | 'local',
  model?: string
): string {
  if (!provider || provider === 'local') return 'Local Engine';
  const shortModel = (model || (provider === 'openrouter' ? DEFAULT_OPENROUTER_MODEL : DEFAULT_GEMINI_MODEL))
    .split('/')
    .pop()
    ?.replace(/:free$/i, ' (free)') ?? '';
  return provider === 'openrouter' ? `OpenRouter · ${shortModel}` : `Gemini · ${shortModel}`;
}

const DEFAULT_LLM_TIMEOUT_MS = 45_000;

function buildNormalizedMessages(params: {
  prompt?: string;
  messages?: LlmMessage[];
  systemPrompt?: string;
}): LlmMessage[] {
  const result: LlmMessage[] = [];
  const hasLeadingSystem =
    Array.isArray(params.messages) &&
    params.messages.some((m) => m.role === 'system' && m.content.trim().length > 0);

  if (params.systemPrompt?.trim() && !hasLeadingSystem) {
    result.push({ role: 'system', content: params.systemPrompt.trim() });
  }

  if (Array.isArray(params.messages)) {
    for (const msg of params.messages) {
      if (msg.content && msg.content.trim().length > 0) {
        result.push({ role: msg.role, content: msg.content });
      }
    }
  }

  if (params.prompt?.trim()) {
    result.push({ role: 'user', content: params.prompt });
  }

  return result;
}

export async function callLlmCompletion(
  params: LlmCompletionParams
): Promise<LlmCompletionResult> {
  const {
    config,
    prompt,
    messages: inputMessages,
    systemPrompt,
    jsonMode = false,
    temperature = 0.7,
    signal,
    onChunk,
    stream,
    maxTokens,
    timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
  } = params;
  const shouldStream = stream ?? typeof onChunk === 'function';
  const startedAt = nowMs();

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  const normalizedMessages = buildNormalizedMessages({
    prompt,
    messages: inputMessages,
    systemPrompt,
  });
  if (normalizedMessages.length === 0) {
    throw new Error('LLM completion requires either a prompt or non-empty messages');
  }

  const resolvedMaxTokens =
    typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0
      ? Math.floor(maxTokens)
      : undefined;
  const resolvedTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.floor(timeoutMs)
      : DEFAULT_LLM_TIMEOUT_MS;

  if (config.provider === 'openrouter') {
    const apiKey = config.openRouterApiKey?.trim();
    if (!apiKey) {
      throw new Error('OpenRouter API key not configured');
    }
    const model = config.openRouterModel.trim() || DEFAULT_OPENROUTER_MODEL;
    const referer =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://repostitch.vercel.app';

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': referer,
      'X-Title': 'RepoStitch',
    };

    const buildOpenRouterBody = (useStream: boolean, useJsonMode: boolean) => {
      const payload: Record<string, unknown> = {
        model,
        messages: normalizedMessages,
        temperature,
      };
      if (resolvedMaxTokens !== undefined) {
        payload.max_tokens = resolvedMaxTokens;
      }
      if (useJsonMode) {
        payload.response_format = { type: 'json_object' };
      }
      if (useStream) {
        payload.stream = true;
        payload.stream_options = { include_usage: true };
      }
      return payload;
    };

    const sendOpenRouter = (useStream: boolean, useJsonMode: boolean) =>
      fetchWithResilience(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers,
          body: JSON.stringify(buildOpenRouterBody(useStream, useJsonMode)),
          signal,
        },
        { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
      );

    let usingStream = shouldStream;
    let res = await sendOpenRouter(usingStream, jsonMode);

    // If a model rejects streaming parameters with HTTP 400, fall back cleanly to non-streaming JSON mode
    if (res.status === 400 && usingStream) {
      usingStream = false;
      res = await sendOpenRouter(false, jsonMode);
    }

    // Some OpenRouter models (e.g. Nemotron variants) reject response_format: json_object with 400
    if (res.status === 400 && jsonMode) {
      res = await sendOpenRouter(false, false);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenRouter API ${res.status}: ${errText.slice(0, 140) || 'Request failed'}`);
    }

    const contentType = res.headers?.get?.('content-type')?.toLowerCase() ?? '';
    const isSseResponse = contentType.includes('text/event-stream');

    if (isSseResponse) {
      const streamed = await parseOpenRouterSseStream(res, onChunk, signal);
      if (!streamed.text) {
        throw new Error('OpenRouter returned empty response');
      }
      return {
        text: streamed.text,
        provider: 'openrouter',
        model: streamed.model || model,
        durationMs: Math.max(0, Math.round(nowMs() - startedAt)),
        usage: streamed.usage,
      };
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('OpenRouter returned empty response');
    }
    if (onChunk) {
      onChunk(text);
    }
    return {
      text,
      provider: 'openrouter',
      model: data.model || model,
      durationMs: Math.max(0, Math.round(nowMs() - startedAt)),
      usage: normalizeOpenRouterUsage(data.usage),
    };
  }

  // Google Gemini path with automatic 404 model/endpoint cascade
  const geminiKey = config.geminiApiKey?.trim();
  if (!geminiKey) {
    throw new Error('Gemini API key not configured');
  }

  const systemParts = normalizedMessages
    .filter((m) => m.role === 'system')
    .map((m) => m.content.trim())
    .filter(Boolean);
  const combinedSystem = systemParts.join('\n\n');
  const conversationMessages = normalizedMessages.filter((m) => m.role !== 'system');

  const geminiCandidates: Array<{ apiVersion: 'v1beta' | 'v1'; model: string }> = [
    { apiVersion: 'v1beta', model: DEFAULT_GEMINI_MODEL },
    { apiVersion: 'v1beta', model: 'gemini-2.0-flash' },
    { apiVersion: 'v1beta', model: 'gemini-1.5-flash-latest' },
    { apiVersion: 'v1', model: 'gemini-1.5-flash' },
  ];

  let lastStatus = 404;
  let lastDetail = '';

  for (const candidate of geminiCandidates) {
    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    const generationConfig: Record<string, unknown> = { temperature };
    if (resolvedMaxTokens !== undefined) {
      generationConfig.maxOutputTokens = resolvedMaxTokens;
    }
    if (jsonMode && candidate.apiVersion === 'v1beta') {
      generationConfig.responseMimeType = 'application/json';
    }

    const contents =
      conversationMessages.length > 0
        ? conversationMessages.map((msg, idx) => {
            const text =
              idx === 0 && candidate.apiVersion === 'v1' && combinedSystem
                ? `${combinedSystem}\n\n${msg.content}`
                : msg.content;
            return {
              role: msg.role === 'assistant' ? 'model' : 'user',
              parts: [{ text }],
            };
          })
        : [{ role: 'user', parts: [{ text: combinedSystem }] }];

    const requestPayload: Record<string, unknown> = {
      contents,
      generationConfig,
    };
    if (combinedSystem && candidate.apiVersion === 'v1beta') {
      requestPayload.systemInstruction = {
        parts: [{ text: combinedSystem }],
      };
    }

    const requestBody = JSON.stringify(requestPayload);

    const sendGemini = (useStream: boolean) => {
      const endpoint = useStream
        ? `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(
            geminiKey
          )}`
        : `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`;
      return fetchWithResilience(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal,
        },
        { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
      );
    };

    let usingStream = shouldStream;
    let res = await sendGemini(usingStream);

    // If model rejects streaming endpoint with HTTP 400, fall back to standard JSON mode on the same model
    if (res.status === 400 && usingStream) {
      usingStream = false;
      res = await sendGemini(false);
    }

    if (!res.ok) {
      lastStatus = res.status;
      lastDetail = await res.text().catch(() => '');
      // Continue trying fallback Gemini models on 404 or unsupported model 400
      if (res.status === 404 || res.status === 400) {
        continue;
      }
      throw new Error(`Gemini API ${res.status}: ${lastDetail.slice(0, 120) || 'Request failed'}`);
    }

    const contentType = res.headers?.get?.('content-type')?.toLowerCase() ?? '';
    const isSseResponse = contentType.includes('text/event-stream');

    if (isSseResponse) {
      const streamed = await parseGeminiSseStream(res, onChunk, signal);
      if (!streamed.text) {
        continue;
      }
      return {
        text: streamed.text,
        provider: 'gemini',
        model: candidate.model,
        durationMs: Math.max(0, Math.round(nowMs() - startedAt)),
        usage: streamed.usage,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      continue;
    }
    if (onChunk) {
      onChunk(text);
    }

    return {
      text,
      provider: 'gemini',
      model: candidate.model,
      durationMs: Math.max(0, Math.round(nowMs() - startedAt)),
      usage: normalizeGeminiUsage(data.usageMetadata),
    };
  }

  throw new Error(
    `Gemini API returned ${lastStatus} across fallback models${lastDetail ? `: ${lastDetail.slice(0, 100)}` : ''}`
  );
}
