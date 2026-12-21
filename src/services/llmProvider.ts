import { fetchWithResilience } from './httpResilience';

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

export interface LlmTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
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
  timeoutMs?: number;
  maxTokens?: number;
}

export interface LlmCompletionResult {
  text: string;
  provider: LlmProviderId;
  model: string;
  usage?: LlmTokenUsage;
}

export const DEFAULT_LLM_TIMEOUT_MS = 45_000;
export const DEFAULT_LLM_MAX_TOKENS = 4_096;

function resolvePositiveInt(value: number | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  return fallback;
}

function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  if (typeof DOMException !== 'undefined') {
    return new DOMException(
      typeof reason === 'string' && reason ? reason : 'The operation was aborted.',
      'AbortError'
    );
  }
  const err = new Error(typeof reason === 'string' && reason ? reason : 'The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export function isLlmAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError';
}

export function isLlmTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'TimeoutError';
}

function normalizeTokenUsage(raw?: {
  prompt?: unknown;
  completion?: unknown;
  total?: unknown;
}): LlmTokenUsage | undefined {
  if (!raw) return undefined;
  const prompt =
    typeof raw.prompt === 'number' && Number.isFinite(raw.prompt) && raw.prompt >= 0
      ? Math.floor(raw.prompt)
      : undefined;
  const completion =
    typeof raw.completion === 'number' && Number.isFinite(raw.completion) && raw.completion >= 0
      ? Math.floor(raw.completion)
      : undefined;
  const total =
    typeof raw.total === 'number' && Number.isFinite(raw.total) && raw.total >= 0
      ? Math.floor(raw.total)
      : undefined;

  if (prompt === undefined && completion === undefined && total === undefined) {
    return undefined;
  }

  const promptTokens = prompt ?? 0;
  const completionTokens = completion ?? 0;
  const totalTokens = total ?? promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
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
    timeoutMs,
    maxTokens,
  } = params;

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

  const effectiveTimeoutMs = resolvePositiveInt(timeoutMs, DEFAULT_LLM_TIMEOUT_MS);
  const effectiveMaxTokens = resolvePositiveInt(maxTokens, DEFAULT_LLM_MAX_TOKENS);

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

    const bodyPayload: Record<string, unknown> = {
      model,
      messages: normalizedMessages,
      temperature,
      max_tokens: effectiveMaxTokens,
    };
    if (jsonMode) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    let res = await fetchWithResilience(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': referer,
          'X-Title': 'RepoStitch',
        },
        body: JSON.stringify(bodyPayload),
        signal,
      },
      { timeoutMs: effectiveTimeoutMs, retryNonIdempotent: true }
    );

    // Some OpenRouter models (e.g. Nemotron variants) reject response_format: json_object with 400
    if (res.status === 400 && jsonMode) {
      if (signal?.aborted) {
        throw createAbortError(signal);
      }
      const retryPayload: Record<string, unknown> = {
        model,
        messages: normalizedMessages,
        temperature,
        max_tokens: effectiveMaxTokens,
      };
      res = await fetchWithResilience(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': referer,
            'X-Title': 'RepoStitch',
          },
          body: JSON.stringify(retryPayload),
          signal,
        },
        { timeoutMs: effectiveTimeoutMs, retryNonIdempotent: true }
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenRouter API ${res.status}: ${errText.slice(0, 140) || 'Request failed'}`);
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
    const usage = normalizeTokenUsage(
      data.usage
        ? {
            prompt: data.usage.prompt_tokens,
            completion: data.usage.completion_tokens,
            total: data.usage.total_tokens,
          }
        : undefined
    );
    return {
      text,
      provider: 'openrouter',
      model: data.model || model,
      ...(usage ? { usage } : {}),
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

    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens: effectiveMaxTokens,
    };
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

    const requestBody: Record<string, unknown> = {
      contents,
      generationConfig,
    };
    if (combinedSystem && candidate.apiVersion === 'v1beta') {
      requestBody.systemInstruction = {
        parts: [{ text: combinedSystem }],
      };
    }

    const res = await fetchWithResilience(
      `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal,
      },
      { timeoutMs: effectiveTimeoutMs, retryNonIdempotent: true }
    );

    if (!res.ok) {
      lastStatus = res.status;
      lastDetail = await res.text().catch(() => '');
      // Continue trying fallback Gemini models on 404 or unsupported model 400
      if (res.status === 404 || res.status === 400) {
        continue;
      }
      throw new Error(`Gemini API ${res.status}: ${lastDetail.slice(0, 120) || 'Request failed'}`);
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

    const usage = normalizeTokenUsage(
      data.usageMetadata
        ? {
            prompt: data.usageMetadata.promptTokenCount,
            completion: data.usageMetadata.candidatesTokenCount,
            total: data.usageMetadata.totalTokenCount,
          }
        : undefined
    );

    return {
      text,
      provider: 'gemini',
      model: candidate.model,
      ...(usage ? { usage } : {}),
    };
  }

  throw new Error(
    `Gemini API returned ${lastStatus} across fallback models${lastDetail ? `: ${lastDetail.slice(0, 100)}` : ''}`
  );
}
