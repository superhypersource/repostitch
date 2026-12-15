import { getApiSessionToken } from './apiClient';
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
  /** Route completions through the authenticated RepoStitch server proxy (/api/v1/llm/completions). */
  useServerProxy?: boolean;
  /** Optional explicit bearer token override for server proxy requests (defaults to getApiSessionToken()). */
  authToken?: string | null;
  /** Optional API base URL prefix (defaults to same-origin ''). */
  apiBaseUrl?: string;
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
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LlmCompletionResult {
  text: string;
  provider: LlmProviderId;
  model: string;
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

export function isServerProxyActive(config?: Partial<LlmConfig>): boolean {
  if (config?.useServerProxy === false) return false;
  if (config?.useServerProxy === true) return true;
  const token = (config?.authToken ?? getApiSessionToken())?.trim();
  return Boolean(token);
}

export function getStoredLlmProvider(): LlmProviderId {
  try {
    const val = localStorage.getItem(PROVIDER_STORAGE);
    if (val === 'openrouter' || val === 'gemini') return val;
    if (getApiSessionToken()) return 'gemini';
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
  if (getApiSessionToken()) {
    return {
      provider: getStoredLlmProvider(),
      geminiApiKey: null,
      openRouterApiKey: null,
      openRouterModel: getStoredOpenRouterModel(),
      useServerProxy: true,
    };
  }
  return {
    provider: getStoredLlmProvider(),
    geminiApiKey: getStoredGeminiKey(),
    openRouterApiKey: getStoredOpenRouterKey(),
    openRouterModel: getStoredOpenRouterModel(),
  };
}

export function resolveEffectiveLlmConfig(
  llmConfig?: LlmConfig,
  geminiApiKey?: string | null
): LlmConfig {
  if (llmConfig) {
    if (isServerProxyActive(llmConfig)) {
      return {
        ...llmConfig,
        geminiApiKey: null,
        openRouterApiKey: null,
        useServerProxy: true,
      };
    }
    return llmConfig;
  }
  const stored = getStoredLlmConfig();
  if (isServerProxyActive(stored)) {
    return {
      ...stored,
      geminiApiKey: null,
      openRouterApiKey: null,
      useServerProxy: true,
    };
  }
  return {
    ...stored,
    geminiApiKey: geminiApiKey ?? stored.geminiApiKey,
  };
}

export function hasActiveLlmKey(config: LlmConfig): boolean {
  if (isServerProxyActive(config)) {
    return true;
  }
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
    maxTokens,
    timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
  } = params;

  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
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

  // Authenticated workspace sessions route strictly through the server LLM proxy
  // without reading or transmitting raw upstream API keys from browser localStorage.
  if (isServerProxyActive(config)) {
    const token = (config.authToken ?? getApiSessionToken())?.trim();
    if (!token) {
      throw new Error('Authentication required for RepoStitch server LLM proxy');
    }
    const baseUrl = (config.apiBaseUrl ?? '').replace(/\/$/, '');
    const proxyPayload: Record<string, unknown> = {
      provider: config.provider,
      messages: normalizedMessages,
      jsonMode,
      temperature,
    };
    if (config.provider === 'openrouter' && config.openRouterModel?.trim()) {
      proxyPayload.model = config.openRouterModel.trim();
    }
    if (resolvedMaxTokens !== undefined) {
      proxyPayload.maxTokens = resolvedMaxTokens;
    }

    const res = await fetchWithResilience(
      `${baseUrl}/api/v1/llm/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(proxyPayload),
        signal,
      },
      { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      let errDetail = errText.slice(0, 140);
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } };
        if (parsed?.error?.message) errDetail = parsed.error.message;
      } catch {
        // use raw text slice
      }
      throw new Error(`LLM proxy ${res.status}: ${errDetail || 'Request failed'}`);
    }

    const data = (await res.json()) as {
      text?: string;
      provider?: LlmProviderId;
      model?: string;
    };
    const text = data.text?.trim();
    if (!text) {
      throw new Error('LLM proxy returned empty response');
    }
    return {
      text,
      provider: data.provider === 'openrouter' ? 'openrouter' : config.provider,
      model:
        data.model ||
        (config.provider === 'openrouter' ? config.openRouterModel || DEFAULT_OPENROUTER_MODEL : DEFAULT_GEMINI_MODEL),
    };
  }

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
    };
    if (resolvedMaxTokens !== undefined) {
      bodyPayload.max_tokens = resolvedMaxTokens;
    }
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
      { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
    );

    // Some OpenRouter models (e.g. Nemotron variants) reject response_format: json_object with 400
    if (res.status === 400 && jsonMode) {
      const retryPayload: Record<string, unknown> = {
        model,
        messages: normalizedMessages,
        temperature,
      };
      if (resolvedMaxTokens !== undefined) {
        retryPayload.max_tokens = resolvedMaxTokens;
      }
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
        { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenRouter API ${res.status}: ${errText.slice(0, 140) || 'Request failed'}`);
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('OpenRouter returned empty response');
    }
    return {
      text,
      provider: 'openrouter',
      model: data.model || model,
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
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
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
      `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify(requestBody),
        signal,
      },
      { timeoutMs: resolvedTimeoutMs, retryNonIdempotent: true }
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
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      continue;
    }

    return {
      text,
      provider: 'gemini',
      model: candidate.model,
    };
  }

  throw new Error(
    `Gemini API returned ${lastStatus} across fallback models${lastDetail ? `: ${lastDetail.slice(0, 100)}` : ''}`
  );
}
