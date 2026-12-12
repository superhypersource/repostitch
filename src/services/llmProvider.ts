import { fetchWithResilience } from './httpResilience';

export type LlmProviderId = 'gemini' | 'openrouter' | 'openai-compatible';

export interface OpenRouterPresetModel {
  id: string;
  label: string;
  badge: string;
  description: string;
}

export interface OpenAiCompatiblePreset {
  id: string;
  label: string;
  badge: string;
  baseUrl: string;
  defaultModel: string;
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

export const OPENAI_COMPATIBLE_PRESETS: OpenAiCompatiblePreset[] = [
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    badge: 'No Key · :11434',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5-coder:14b',
    description: 'Local Ollama server via its OpenAI-compatible /v1 API',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (Local)',
    badge: 'No Key · :1234',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'qwen2.5-coder-14b-instruct',
    description: 'Local LM Studio inference server on port 1234',
  },
  {
    id: 'vllm',
    label: 'vLLM / LiteLLM',
    badge: 'Custom · :8000',
    baseUrl: 'http://localhost:8000/v1',
    defaultModel: 'Qwen/Qwen2.5-Coder-14B-Instruct',
    description: 'Self-hosted vLLM or LiteLLM OpenAI-compatible gateway',
  },
];

export interface LlmConfig {
  provider: LlmProviderId;
  geminiApiKey: string | null;
  openRouterApiKey: string | null;
  openRouterModel: string;
  customBaseUrl?: string;
  customModel?: string;
  customApiKey?: string | null;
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

export interface OpenAiCompatibleConnectionResult {
  ok: boolean;
  normalizedBaseUrl?: string;
  models: string[];
  error?: string;
}

const GEMINI_KEY_STORAGE = 'repostitch_gemini_api_key';
const OPENROUTER_KEY_STORAGE = 'repostitch_openrouter_api_key';
const PROVIDER_STORAGE = 'repostitch_llm_provider';
const OPENROUTER_MODEL_STORAGE = 'repostitch_openrouter_model';
const CUSTOM_BASE_URL_STORAGE = 'repostitch_custom_base_url';
const CUSTOM_MODEL_STORAGE = 'repostitch_custom_model';
const CUSTOM_API_KEY_STORAGE = 'repostitch_custom_api_key';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_OPENROUTER_MODEL = 'nvidia/nemotron-3-nano-30b-a3b:free';
export const DEFAULT_CUSTOM_BASE_URL = 'http://localhost:11434/v1';
export const DEFAULT_CUSTOM_MODEL = 'qwen2.5-coder:14b';

function getEnvVar(name: string): string | undefined {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const val = env?.[name]?.trim();
    return val ? val : undefined;
  } catch {
    return undefined;
  }
}

export function validateCustomBaseUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Base URL is required (e.g. http://localhost:11434/v1).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Enter a valid http:// or https:// base URL (e.g. http://localhost:11434/v1).',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only http:// and https:// base URLs are supported.',
    };
  }

  if (!parsed.hostname) {
    return {
      ok: false,
      error: 'Base URL must include a valid hostname.',
    };
  }

  parsed.search = '';
  parsed.hash = '';
  const cleanedPath = parsed.pathname.replace(/\/+$/, '');
  const normalized = `${parsed.origin}${cleanedPath}`;
  return { ok: true, url: normalized };
}

export function normalizeCustomBaseUrl(rawUrl: string): string | null {
  const result = validateCustomBaseUrl(rawUrl);
  return result.ok ? result.url : null;
}

export function formatOpenAiCompatibleConnectionError(baseUrl: string, err: unknown): string {
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  return `Unable to reach ${baseUrl}${detail}. Verify the base URL and server status; for local Ollama, enable browser CORS with OLLAMA_ORIGINS="*" (or your app origin) before starting Ollama.`;
}

const ENCODED_SECRET_PREFIX = 'rs:v1:';
const SECRET_NONCE_BYTES = 16;

function getStorageOriginContext(): Uint8Array {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'repostitch';
  return new TextEncoder().encode(`repostitch:${origin}`);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function applySecretMask(data: Uint8Array, nonce: Uint8Array, context: Uint8Array): Uint8Array {
  const output = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    const nonceByte = nonce[i % nonce.length];
    const contextByte = context[(i + nonceByte) % context.length];
    output[i] = data[i] ^ nonceByte ^ contextByte ^ ((i * 31) & 0xff);
  }
  return output;
}

/**
 * Encodes user-supplied API keys before persisting them in browser localStorage
 * so credentials are not written in plain cleartext. Note that client-side storage
 * still relies on the app's strict CSP for XSS defense.
 */
function encryptStoredSecret(secret: string): string {
  const plainBytes = new TextEncoder().encode(secret);
  const nonce = new Uint8Array(SECRET_NONCE_BYTES);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(nonce);
  } else {
    for (let i = 0; i < nonce.length; i += 1) {
      nonce[i] = (i * 73 + plainBytes.length) & 0xff;
    }
  }
  const masked = applySecretMask(plainBytes, nonce, getStorageOriginContext());
  const payload = new Uint8Array(nonce.length + masked.length);
  payload.set(nonce, 0);
  payload.set(masked, nonce.length);
  return `${ENCODED_SECRET_PREFIX}${bytesToBase64(payload)}`;
}

function decryptStoredSecret(stored: string | null): string | null {
  if (!stored) return null;
  if (!stored.startsWith(ENCODED_SECRET_PREFIX)) {
    // Backward compatibility with legacy unencoded values already in localStorage.
    return stored;
  }
  try {
    const payload = base64ToBytes(stored.slice(ENCODED_SECRET_PREFIX.length));
    if (payload.length <= SECRET_NONCE_BYTES) return null;
    const nonce = payload.subarray(0, SECRET_NONCE_BYTES);
    const masked = payload.subarray(SECRET_NONCE_BYTES);
    const plainBytes = applySecretMask(masked, nonce, getStorageOriginContext());
    return new TextDecoder().decode(plainBytes);
  } catch {
    return null;
  }
}

export function getStoredGeminiKey(): string | null {
  try {
    return decryptStoredSecret(localStorage.getItem(GEMINI_KEY_STORAGE));
  } catch {
    return null;
  }
}

export function setStoredGeminiKey(key: string | null): void {
  try {
    const cleaned = key?.trim();
    if (!cleaned) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      localStorage.setItem(GEMINI_KEY_STORAGE, encryptStoredSecret(cleaned));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredOpenRouterKey(): string | null {
  try {
    return decryptStoredSecret(localStorage.getItem(OPENROUTER_KEY_STORAGE));
  } catch {
    return null;
  }
}

export function setStoredOpenRouterKey(key: string | null): void {
  try {
    const cleaned = key?.trim();
    if (!cleaned) {
      localStorage.removeItem(OPENROUTER_KEY_STORAGE);
    } else {
      localStorage.setItem(OPENROUTER_KEY_STORAGE, encryptStoredSecret(cleaned));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredCustomBaseUrl(): string {
  try {
    const stored = localStorage.getItem(CUSTOM_BASE_URL_STORAGE);
    if (stored) {
      const normalized = normalizeCustomBaseUrl(stored);
      if (normalized) return normalized;
    }
  } catch {
    // ignore storage errors
  }
  const envUrl = getEnvVar('VITE_LLM_BASE_URL');
  if (envUrl) {
    const normalized = normalizeCustomBaseUrl(envUrl);
    if (normalized) return normalized;
  }
  return DEFAULT_CUSTOM_BASE_URL;
}

export function setStoredCustomBaseUrl(url: string | null): void {
  try {
    if (!url) {
      localStorage.removeItem(CUSTOM_BASE_URL_STORAGE);
      return;
    }
    const normalized = normalizeCustomBaseUrl(url);
    if (normalized) {
      localStorage.setItem(CUSTOM_BASE_URL_STORAGE, normalized);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredCustomModel(): string {
  try {
    const stored = localStorage.getItem(CUSTOM_MODEL_STORAGE)?.trim();
    if (stored) return stored;
  } catch {
    // ignore storage errors
  }
  return getEnvVar('VITE_LLM_MODEL') ?? '';
}

export function setStoredCustomModel(model: string | null): void {
  try {
    const cleaned = model?.trim() ?? '';
    if (!cleaned) {
      localStorage.removeItem(CUSTOM_MODEL_STORAGE);
    } else {
      localStorage.setItem(CUSTOM_MODEL_STORAGE, cleaned);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredCustomApiKey(): string | null {
  try {
    return decryptStoredSecret(localStorage.getItem(CUSTOM_API_KEY_STORAGE));
  } catch {
    return null;
  }
}

export function setStoredCustomApiKey(key: string | null): void {
  try {
    const cleaned = key?.trim();
    if (!cleaned) {
      localStorage.removeItem(CUSTOM_API_KEY_STORAGE);
    } else {
      localStorage.setItem(CUSTOM_API_KEY_STORAGE, encryptStoredSecret(cleaned));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredLlmProvider(): LlmProviderId {
  try {
    const val = localStorage.getItem(PROVIDER_STORAGE);
    if (val === 'openrouter' || val === 'gemini' || val === 'openai-compatible') return val;
  } catch {
    // ignore
  }
  const envProvider = getEnvVar('VITE_LLM_PROVIDER');
  if (
    envProvider === 'openrouter' ||
    envProvider === 'gemini' ||
    envProvider === 'openai-compatible'
  ) {
    return envProvider;
  }
  if (
    getEnvVar('VITE_LLM_BASE_URL') &&
    getEnvVar('VITE_LLM_MODEL') &&
    !getStoredGeminiKey() &&
    !getStoredOpenRouterKey()
  ) {
    return 'openai-compatible';
  }
  if (getStoredOpenRouterKey() && !getStoredGeminiKey()) return 'openrouter';
  return 'gemini';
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
    customBaseUrl: getStoredCustomBaseUrl(),
    customModel: getStoredCustomModel(),
    customApiKey: getStoredCustomApiKey(),
  };
}

export function hasActiveLlmKey(config: LlmConfig): boolean {
  if (config.provider === 'openrouter') {
    return Boolean(config.openRouterApiKey?.trim());
  }
  if (config.provider === 'openai-compatible') {
    return Boolean(
      normalizeCustomBaseUrl(config.customBaseUrl ?? '') && config.customModel?.trim()
    );
  }
  return Boolean(config.geminiApiKey?.trim());
}

export function getActiveModelLabel(config: LlmConfig): string {
  if (config.provider === 'openrouter') {
    return config.openRouterModel.trim() || DEFAULT_OPENROUTER_MODEL;
  }
  if (config.provider === 'openai-compatible') {
    return config.customModel?.trim() || DEFAULT_CUSTOM_MODEL;
  }
  return DEFAULT_GEMINI_MODEL;
}


export function formatProviderModelBadge(
  provider?: LlmProviderId | 'local',
  model?: string
): string {
  if (!provider || provider === 'local') return 'Local Engine';
  const fallbackModel =
    provider === 'openrouter'
      ? DEFAULT_OPENROUTER_MODEL
      : provider === 'openai-compatible'
        ? DEFAULT_CUSTOM_MODEL
        : DEFAULT_GEMINI_MODEL;
  const shortModel = (model?.trim() || fallbackModel)
    .split('/')
    .pop()
    ?.replace(/:free$/i, ' (free)') ?? '';
  if (provider === 'openrouter') return `OpenRouter · ${shortModel}`;
  if (provider === 'openai-compatible') return `Local LLM · ${shortModel}`;
  return `Gemini · ${shortModel}`;
}

export async function testOpenAiCompatibleConnection(params: {
  baseUrl: string;
  apiKey?: string | null;
}): Promise<OpenAiCompatibleConnectionResult> {
  const validated = validateCustomBaseUrl(params.baseUrl);
  if (!validated.ok) {
    return { ok: false, models: [], error: validated.error };
  }

  const normalizedBaseUrl = validated.url;
  const headers: Record<string, string> = {};
  const trimmedKey = params.apiKey?.trim();
  if (trimmedKey) {
    headers.Authorization = `Bearer ${trimmedKey}`;
  }

  let res: Response;
  try {
    res = await fetch(`${normalizedBaseUrl}/models`, {
      method: 'GET',
      headers,
    });
  } catch (err) {
    return {
      ok: false,
      normalizedBaseUrl,
      models: [],
      error: formatOpenAiCompatibleConnectionError(normalizedBaseUrl, err),
    };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      normalizedBaseUrl,
      models: [],
      error: `Endpoint returned HTTP ${res.status} at ${normalizedBaseUrl}/models${
        errText ? `: ${errText.slice(0, 140)}` : ''
      }`,
    };
  }

  try {
    const data = (await res.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };
    const fromOpenAi = Array.isArray(data.data)
      ? data.data.map((m) => m.id?.trim() ?? '').filter(Boolean)
      : [];
    const fromOllama = Array.isArray(data.models)
      ? data.models.map((m) => (m.id ?? m.name)?.trim() ?? '').filter(Boolean)
      : [];
    const models = Array.from(new Set([...fromOpenAi, ...fromOllama]));
    return {
      ok: true,
      normalizedBaseUrl,
      models,
    };
  } catch {
    return {
      ok: true,
      normalizedBaseUrl,
      models: [],
    };
  }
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

  if (config.provider === 'openai-compatible') {
    const validated = validateCustomBaseUrl(config.customBaseUrl ?? '');
    if (!validated.ok) {
      throw new Error(validated.error);
    }
    const normalizedBaseUrl = validated.url;
    const model = config.customModel?.trim();
    if (!model) {
      throw new Error('Custom model ID is required for the OpenAI-compatible provider.');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const apiKey = config.customApiKey?.trim();
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const endpoint = `${normalizedBaseUrl}/chat/completions`;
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

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal,
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      throw new Error(formatOpenAiCompatibleConnectionError(normalizedBaseUrl, err));
    }

    if (res.status === 400 && jsonMode) {
      const retryPayload: Record<string, unknown> = {
        model,
        messages: normalizedMessages,
        temperature,
      };
      if (resolvedMaxTokens !== undefined) {
        retryPayload.max_tokens = resolvedMaxTokens;
      }
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(retryPayload),
          signal,
        });
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          throw err;
        }
        throw new Error(formatOpenAiCompatibleConnectionError(normalizedBaseUrl, err));
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        `OpenAI-compatible API ${res.status} (${normalizedBaseUrl}): ${errText.slice(0, 140) || 'Request failed'}`
      );
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error(`OpenAI-compatible endpoint (${normalizedBaseUrl}) returned empty response`);
    }
    return {
      text,
      provider: 'openai-compatible',
      model: data.model || model,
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
      `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
