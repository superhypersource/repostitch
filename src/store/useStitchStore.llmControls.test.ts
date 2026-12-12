import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const { useOrgStore, getCurrentUsageMonth } = await import('../org/orgStore');
const {
  useStitchStore,
  appendBoundedHtmlVersion,
  MAX_HTML_VERSIONS_PER_SURFACE,
  MAX_CONSECUTIVE_PROVIDER_FAILURES,
} = await import('./useStitchStore');

const orgBaseline = useOrgStore.getState();

beforeEach(() => {
  memory.clear();
  useOrgStore.setState(
    {
      ...orgBaseline,
      org: { ...orgBaseline.org, plan: 'pro' },
      aiCreditsUsed: 0,
      aiUsageMonth: getCurrentUsageMonth(),
      aiTokensUsed: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    },
    true
  );
  useStitchStore.setState({
    llmProvider: 'openrouter',
    openRouterApiKey: null,
    geminiApiKey: null,
    openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
    isSynthesizing: false,
    isGeneratingDesign: false,
    generationProgress: null,
    surfaceMode: 'dashboard',
    consoleLogs: [],
    htmlVersions: {
      landing: [],
      dashboard: [],
      mobile: [],
      onboarding: [],
      pricing: [],
    },
    activeHtmlVersionIndex: {
      landing: 0,
      dashboard: 0,
      mobile: 0,
      onboarding: 0,
      pricing: 0,
    },
  });
});

afterEach(() => {
  useStitchStore.getState().cancelGeneration();
  vi.unstubAllGlobals();
});

function buildValidMockHtml(): string {
  const repoSlugs = useStitchStore
    .getState()
    .workspaceRepos.map((r) => r.slug)
    .join(', ');
  return `<!DOCTYPE html><html><head><title>TokenCapApp Workspace</title><style>body{margin:0;font-family:system-ui;background:#09090b;color:#f4f4f5;}</style></head><body><main><h1>TokenCapApp Workspace</h1><p>Interactive multi-repo workspace combining ${repoSlugs} into one live interface.</p><button type="button" id="run-btn">Run Workflow</button></main><script>document.getElementById("run-btn")?.addEventListener("click", () => {});</script></body></html>`;
}

describe('useStitchStore LLM budgets, cancellation, history caps, and quota checks', () => {
  it('caps htmlVersions per surface at 20 and preserves a valid activeHtmlVersionIndex across >20 calls', async () => {
    expect(MAX_HTML_VERSIONS_PER_SURFACE).toBe(20);

    // Run 12 generateDesign + 12 refineDesign calls (24 total > 20 cap) on dashboard
    for (let i = 0; i < 12; i += 1) {
      await useStitchStore.getState().generateDesign('dashboard');
    }
    for (let i = 0; i < 12; i += 1) {
      await useStitchStore.getState().refineDesign(`Add metric tile ${i + 1}`);
    }

    const state = useStitchStore.getState();
    const versions = state.htmlVersions.dashboard;
    expect(versions).toHaveLength(20);
    expect(state.activeHtmlVersionIndex.dashboard).toBe(19);
    expect(versions[state.activeHtmlVersionIndex.dashboard]).toBeDefined();
    // Initial workspace hydration seeds v1, plus 24 generate/refine calls -> v25 (v6..v25 kept)
    expect(versions[versions.length - 1]?.versionLabel).toBe('v25');
    expect(versions[0]?.versionLabel).toBe('v6');
  });

  it('appendBoundedHtmlVersion evicts oldest entries and keeps activeIndex in bounds', () => {
    let list = [] as ReturnType<typeof appendBoundedHtmlVersion>['versions'];
    let activeIndex = 0;
    for (let i = 1; i <= 25; i += 1) {
      const res = appendBoundedHtmlVersion(list, {
        id: `v${i}`,
        versionLabel: `v${i}`,
        html: `<!DOCTYPE html><html><body>${i}</body></html>`,
        prompt: `step ${i}`,
        presetId: 'auto',
        source: 'local',
        timestamp: '12:00:00',
      });
      list = res.versions;
      activeIndex = res.activeIndex;
    }
    expect(list).toHaveLength(20);
    expect(activeIndex).toBe(19);
    expect(list[0].id).toBe('v6');
    expect(list[19].id).toBe('v25');
  });

  it('aborts in-flight LLM request on cancelGeneration during generateAllSelectedScreens and skips remaining surfaces', async () => {
    let openRouterCalls = 0;
    const mockFetch = vi.fn((url: string, init?: RequestInit) => {
      if (String(url).includes('openrouter.ai')) {
        openRouterCalls += 1;
        return new Promise<Response>((_resolve, reject) => {
          const timer = setTimeout(() => {}, 5000);
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      // Return empty 404 for any GitHub scout context lookup
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-or-key',
      productBrief: {
        ...useStitchStore.getState().productBrief,
        selectedScreens: ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'],
      },
    });

    const runPromise = useStitchStore.getState().generateAllSelectedScreens();

    // Wait until the first OpenRouter call is in flight
    await vi.waitFor(() => {
      expect(openRouterCalls).toBe(1);
    });

    useStitchStore.getState().cancelGeneration();
    await runPromise;

    const state = useStitchStore.getState();
    expect(openRouterCalls).toBe(1);
    expect(state.isSynthesizing).toBe(false);
    expect(state.isGeneratingDesign).toBe(false);
    expect(state.generationProgress).toBeNull();
    // Should NOT have generated any screen versions after abort
    expect(state.htmlVersions.landing).toHaveLength(0);
    expect(state.htmlVersions.dashboard).toHaveLength(0);
    expect(state.htmlVersions.mobile).toHaveLength(0);
    expect(useOrgStore.getState().aiCreditsUsed).toBe(0);
  });

  it('blocks paid LLM calls when monthly quota is reached and increments live usage on completion', async () => {
    const mockFetch = vi.fn((url: string) => {
      if (String(url).includes('openrouter.ai')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              model: 'nvidia/nemotron-3-nano-30b-a3b:free',
              choices: [
                {
                  message: {
                    content: buildValidMockHtml(),
                  },
                },
              ],
              usage: {
                prompt_tokens: 150,
                completion_tokens: 250,
                total_tokens: 400,
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    // Free plan cap is 25; set to 24 so 1 call succeeds and the next is blocked
    useOrgStore.setState((s) => ({
      ...s,
      org: { ...s.org, plan: 'free' },
      aiCreditsUsed: 24,
      aiUsageMonth: getCurrentUsageMonth(),
      aiTokensUsed: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    }));

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-or-key',
    });

    // 25th call succeeds and increments live usage to 25 + 400 tokens
    await useStitchStore.getState().generateDesign('dashboard');
    expect(useOrgStore.getState().aiCreditsUsed).toBe(25);
    expect(useOrgStore.getState().aiTokensUsed.totalTokens).toBe(400);

    const openRouterCallsBeforeBlock = mockFetch.mock.calls.filter(([u]) =>
      String(u).includes('openrouter.ai')
    ).length;

    // 26th call is blocked by checkAiGenerationLimit without hitting OpenRouter
    await useStitchStore.getState().generateDesign('landing');
    const openRouterCallsAfterBlock = mockFetch.mock.calls.filter(([u]) =>
      String(u).includes('openrouter.ai')
    ).length;

    expect(openRouterCallsAfterBlock).toBe(openRouterCallsBeforeBlock);
    expect(useOrgStore.getState().aiCreditsUsed).toBe(25);
    expect(
      useStitchStore
        .getState()
        .consoleLogs.some((l) => l.message.includes('25 AI generations per month'))
    ).toBe(true);
  });

  it('stops multi-screen runs early after repeated provider failures', async () => {
    let openRouterCalls = 0;
    const mockFetch = vi.fn((url: string) => {
      if (String(url).includes('openrouter.ai')) {
        openRouterCalls += 1;
        // 401 is non-transient so fetchWithResilience fails fast without retrying
        return Promise.resolve(new Response('Unauthorized', { status: 401 }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'bad-key',
      productBrief: {
        ...useStitchStore.getState().productBrief,
        selectedScreens: ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'],
      },
    });

    await useStitchStore.getState().generateAllSelectedScreens();

    // Should stop after MAX_CONSECUTIVE_PROVIDER_FAILURES (2) instead of running all 6 calls
    expect(openRouterCalls).toBe(MAX_CONSECUTIVE_PROVIDER_FAILURES);
    expect(
      useStitchStore
        .getState()
        .consoleLogs.some((l) => l.message.includes('consecutive LLM provider failures'))
    ).toBe(true);
  });

  it('stops multi-screen runs early when run token budget is exhausted', async () => {
    let openRouterCalls = 0;
    const mockFetch = vi.fn((url: string) => {
      if (String(url).includes('openrouter.ai')) {
        openRouterCalls += 1;
        const content =
          openRouterCalls === 1
            ? JSON.stringify({ productName: 'TokenCapApp', tagline: 'Test' })
            : buildValidMockHtml();
        return Promise.resolve(
          new Response(
            JSON.stringify({
              model: 'nvidia/nemotron-3-nano-30b-a3b:free',
              choices: [{ message: { content } }],
              usage: {
                prompt_tokens: 20_000,
                completion_tokens: 10_000,
                total_tokens: 30_000,
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', mockFetch);

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-key',
      productBrief: {
        ...useStitchStore.getState().productBrief,
        selectedScreens: ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'],
      },
    });

    await useStitchStore.getState().generateAllSelectedScreens();

    // 2 calls * 30,000 = 60,000 >= DEFAULT_RUN_MAX_TOKENS (48,000) -> stops after 2 calls
    expect(openRouterCalls).toBe(2);
    expect(useOrgStore.getState().aiCreditsUsed).toBe(2);
    expect(useOrgStore.getState().aiTokensUsed.totalTokens).toBe(60_000);
    expect(
      useStitchStore
        .getState()
        .consoleLogs.some((l) => l.message.includes('Run token budget reached'))
    ).toBe(true);
  });
});
