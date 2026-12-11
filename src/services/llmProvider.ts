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

export interface LlmCompletionParams {
  config: LlmConfig;
  prompt: string;
  systemPrompt?: string;
  jsonMode?: boolean;
  temperature?: number;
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
const STORAGE_CIPHER_KEY = 'repostitch_storage_cipher_key';
const ENCRYPTED_KEY_PREFIX = 'enc:v1:';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_OPENROUTER_MODEL = 'nvidia/nemotron-3-nano-30b-a3b:free';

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

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  }
  return bytes;
}

function getOrCreateCipherKey(): Uint8Array {
  const existing = localStorage.getItem(STORAGE_CIPHER_KEY);
  if (existing) {
    try {
      const decoded = base64ToBytes(existing);
      if (decoded.length === 32) return decoded;
    } catch {
      // regenerate corrupted key
    }
  }
  const fresh = randomBytes(32);
  localStorage.setItem(STORAGE_CIPHER_KEY, bytesToBase64(fresh));
  return fresh;
}

function applyKeystream(input: Uint8Array, key: Uint8Array, nonce: Uint8Array): Uint8Array {
  const output = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const nonceByte = nonce[i % nonce.length];
    const keyByte = key[(i + nonceByte) % key.length];
    output[i] = input[i] ^ keyByte ^ nonceByte ^ ((i * 31) & 0xff);
  }
  return output;
}

function encryptStoredKey(plaintext: string): string {
  const key = getOrCreateCipherKey();
  const nonce = randomBytes(16);
  const plainBytes = new TextEncoder().encode(plaintext);
  const cipherBytes = applyKeystream(plainBytes, key, nonce);
  return `${ENCRYPTED_KEY_PREFIX}${bytesToBase64(nonce)}:${bytesToBase64(cipherBytes)}`;
}

function decryptStoredKey(stored: string | null): string | null {
  if (!stored) return null;
  if (!stored.startsWith(ENCRYPTED_KEY_PREFIX)) {
    return stored;
  }
  const payload = stored.slice(ENCRYPTED_KEY_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 2) return null;
  const keyEncoded = localStorage.getItem(STORAGE_CIPHER_KEY);
  if (!keyEncoded) return null;
  try {
    const key = base64ToBytes(keyEncoded);
    if (key.length !== 32) return null;
    const nonce = base64ToBytes(parts[0]);
    const cipherBytes = base64ToBytes(parts[1]);
    if (nonce.length === 0) return null;
    const plainBytes = applyKeystream(cipherBytes, key, nonce);
    return new TextDecoder().decode(plainBytes);
  } catch {
    return null;
  }
}

export function getStoredGeminiKey(): string | null {
  try {
    return decryptStoredKey(localStorage.getItem(GEMINI_KEY_STORAGE));
  } catch {
    return null;
  }
}

export function setStoredGeminiKey(key: string | null): void {
  try {
    const trimmed = key?.trim();
    if (!trimmed) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      localStorage.setItem(GEMINI_KEY_STORAGE, encryptStoredKey(trimmed));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredOpenRouterKey(): string | null {
  try {
    return decryptStoredKey(localStorage.getItem(OPENROUTER_KEY_STORAGE));
  } catch {
    return null;
  }
}

export function setStoredOpenRouterKey(key: string | null): void {
  try {
    const trimmed = key?.trim();
    if (!trimmed) {
      localStorage.removeItem(OPENROUTER_KEY_STORAGE);
    } else {
      localStorage.setItem(OPENROUTER_KEY_STORAGE, encryptStoredKey(trimmed));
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

export function getActiveModelLabel(config: LlmConfig): string {
  if (config.provider === 'openrouter') {
    return config.openRouterModel.trim() || DEFAULT_OPENROUTER_MODEL;
  }
  return DEFAULT_GEMINI_MODEL;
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

export async function callLlmCompletion(
  params: LlmCompletionParams
): Promise<LlmCompletionResult> {
  const { config, prompt, systemPrompt, jsonMode = false, temperature = 0.7 } = params;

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

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: prompt });

    const bodyPayload: Record<string, unknown> = {
      model,
      messages,
      temperature,
    };
    if (jsonMode) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    let res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': referer,
        'X-Title': 'RepoStitch',
      },
      body: JSON.stringify(bodyPayload),
    });

    // Some OpenRouter models (e.g. Nemotron variants) reject response_format: json_object with 400
    if (res.status === 400 && jsonMode) {
      const retryPayload = { model, messages, temperature };
      res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': referer,
          'X-Title': 'RepoStitch',
        },
        body: JSON.stringify(retryPayload),
      });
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

  const combinedPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
  const geminiCandidates: Array<{ apiVersion: 'v1beta' | 'v1'; model: string }> = [
    { apiVersion: 'v1beta', model: DEFAULT_GEMINI_MODEL },
    { apiVersion: 'v1beta', model: 'gemini-2.0-flash' },
    { apiVersion: 'v1beta', model: 'gemini-1.5-flash-latest' },
    { apiVersion: 'v1', model: 'gemini-1.5-flash' },
  ];

  let lastStatus = 404;
  let lastDetail = '';

  for (const candidate of geminiCandidates) {
    const generationConfig: Record<string, unknown> = { temperature };
    if (jsonMode && candidate.apiVersion === 'v1beta') {
      generationConfig.responseMimeType = 'application/json';
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/${candidate.apiVersion}/models/${candidate.model}:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: combinedPrompt }] }],
          generationConfig,
        }),
      }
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
