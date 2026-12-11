import { beforeEach, describe, expect, it, vi } from 'vitest';

const buildLocalStitchHtmlSpy = vi.fn(() => '<html></html>');
vi.mock('../services/generativeUiEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/generativeUiEngine')>();
  return {
    ...actual,
    buildLocalStitchHtml: buildLocalStitchHtmlSpy,
  };
});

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
vi.stubGlobal('window', {
  localStorage: localStorageStub,
  crossOriginIsolated: false,
  location: { origin: 'http://localhost:5173', hash: '' },
  history: { replaceState: () => {} },
});

const { useSessionStore } = await import('./useSessionStore');

describe('useSessionStore', () => {
  beforeEach(() => {
    memory.clear();
  });

  it('executes zero buildLocalStitchHtml calls on import and session mutations', () => {
    useSessionStore.getState().openGitHubModal();
    useSessionStore.getState().closeGitHubModal();
    useSessionStore.getState().saveLlmSettings({
      provider: 'openrouter',
      geminiApiKey: null,
      openRouterApiKey: 'sk-or-test',
      openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
    });

    expect(buildLocalStitchHtmlSpy).not.toHaveBeenCalled();
  });

  it('queues and consumes pending workspace launch parameters once', () => {
    useSessionStore.getState().queueWorkspaceLaunch(['shadcn/ui', 'open-webui'], [], {
      prompt: 'Build an AI workspace',
      presetId: 'framer',
      autoBuild: true,
    });

    const consumed = useSessionStore.getState().consumePendingWorkspaceLaunch();
    expect(consumed).toEqual({
      slugs: ['shadcn/ui', 'open-webui'],
      webUrls: [],
      options: {
        prompt: 'Build an AI workspace',
        presetId: 'framer',
        autoBuild: true,
      },
    });
    expect(useSessionStore.getState().consumePendingWorkspaceLaunch()).toBeNull();
  });

  it('synchronizes LLM settings and modal flags with useStitchStore', async () => {
    const { useStitchStore } = await import('./useStitchStore');

    useSessionStore.getState().saveLlmSettings({
      provider: 'gemini',
      geminiApiKey: 'AIza-test-key',
      openRouterApiKey: null,
      openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
    });

    expect(useStitchStore.getState().llmProvider).toBe('gemini');
    expect(useStitchStore.getState().geminiApiKey).toBe('AIza-test-key');

    useSessionStore.getState().openGeminiModal();
    expect(useStitchStore.getState().isGeminiModalOpen).toBe(true);
    useSessionStore.getState().closeGeminiModal();
    expect(useStitchStore.getState().isGeminiModalOpen).toBe(false);
  });
});
