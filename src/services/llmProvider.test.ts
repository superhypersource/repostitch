import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getStoredGeminiKey,
  getStoredOpenRouterKey,
  setStoredGeminiKey,
  setStoredOpenRouterKey,
} from './llmProvider';

const memory = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, String(value)),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
};

vi.stubGlobal('localStorage', localStorageStub);

describe('llmProvider encrypted key storage', () => {
  beforeEach(() => {
    memory.clear();
  });

  it('encrypts Gemini API keys before writing to localStorage and decrypts on read', () => {
    setStoredGeminiKey('  AIzaSy-test-secret-123  ');

    const rawStored = memory.get('repostitch_gemini_api_key');
    expect(rawStored).toBeDefined();
    expect(rawStored?.startsWith('enc:v1:')).toBe(true);
    expect(rawStored).not.toContain('AIzaSy-test-secret-123');
    expect(getStoredGeminiKey()).toBe('AIzaSy-test-secret-123');
  });

  it('encrypts OpenRouter API keys with a fresh nonce on each write', () => {
    setStoredOpenRouterKey('sk-or-v1-secret-abc');
    const firstCipher = memory.get('repostitch_openrouter_api_key');

    setStoredOpenRouterKey('sk-or-v1-secret-abc');
    const secondCipher = memory.get('repostitch_openrouter_api_key');

    expect(firstCipher?.startsWith('enc:v1:')).toBe(true);
    expect(secondCipher?.startsWith('enc:v1:')).toBe(true);
    expect(firstCipher).not.toContain('sk-or-v1-secret-abc');
    expect(firstCipher).not.toBe(secondCipher);
    expect(getStoredOpenRouterKey()).toBe('sk-or-v1-secret-abc');
  });

  it('remains backward compatible with legacy unencrypted keys in localStorage', () => {
    memory.set('repostitch_gemini_api_key', 'AIzaSy-legacy-key');
    memory.set('repostitch_openrouter_api_key', 'sk-or-legacy-key');

    expect(getStoredGeminiKey()).toBe('AIzaSy-legacy-key');
    expect(getStoredOpenRouterKey()).toBe('sk-or-legacy-key');
  });

  it('removes stored keys when cleared or set to whitespace', () => {
    setStoredGeminiKey('AIzaSy-test-key');
    setStoredOpenRouterKey('sk-or-test-key');

    setStoredGeminiKey(null);
    setStoredOpenRouterKey('   ');

    expect(memory.has('repostitch_gemini_api_key')).toBe(false);
    expect(memory.has('repostitch_openrouter_api_key')).toBe(false);
    expect(getStoredGeminiKey()).toBeNull();
    expect(getStoredOpenRouterKey()).toBeNull();
  });
});
