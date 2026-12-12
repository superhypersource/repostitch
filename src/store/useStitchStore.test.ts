import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExternalContextUrl, RepoItem } from '../types/repostitch';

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

const fetchGitHubRepoSpy = vi.fn();
const fetchRepoContextForSynthesisSpy = vi.fn();
const saveLocalWorkspaceSnapshotSpy = vi.fn();
const buildLocalStitchHtmlSpy = vi.fn();

let actualSaveLocalWorkspaceSnapshot: typeof import('../services/shareState').saveLocalWorkspaceSnapshot;
let actualBuildLocalStitchHtml: typeof import('../services/generativeUiEngine').buildLocalStitchHtml;

vi.mock('../services/github', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/github')>();
  fetchGitHubRepoSpy.mockImplementation(actual.fetchGitHubRepo);
  fetchRepoContextForSynthesisSpy.mockImplementation(actual.fetchRepoContextForSynthesis);
  return {
    ...actual,
    fetchGitHubRepo: (...args: Parameters<typeof actual.fetchGitHubRepo>) =>
      fetchGitHubRepoSpy(...args),
    fetchRepoContextForSynthesis: (
      ...args: Parameters<typeof actual.fetchRepoContextForSynthesis>
    ) => fetchRepoContextForSynthesisSpy(...args),
  };
});

vi.mock('../services/shareState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/shareState')>();
  actualSaveLocalWorkspaceSnapshot = actual.saveLocalWorkspaceSnapshot;
  saveLocalWorkspaceSnapshotSpy.mockImplementation(actual.saveLocalWorkspaceSnapshot);
  return {
    ...actual,
    saveLocalWorkspaceSnapshot: (
      ...args: Parameters<typeof actual.saveLocalWorkspaceSnapshot>
    ) => saveLocalWorkspaceSnapshotSpy(...args),
  };
});

vi.mock('../services/generativeUiEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/generativeUiEngine')>();
  actualBuildLocalStitchHtml = actual.buildLocalStitchHtml;
  buildLocalStitchHtmlSpy.mockImplementation(actual.buildLocalStitchHtml);
  return {
    ...actual,
    buildLocalStitchHtml: (...args: Parameters<typeof actual.buildLocalStitchHtml>) =>
      buildLocalStitchHtmlSpy(...args),
  };
});

const { useStitchStore } = await import('../store/useStitchStore');
const { decodeWorkspaceSnapshot, loadLocalWorkspaceSnapshot } = await import(
  '../services/shareState'
);
const githubModule = await import('../services/github');

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeStubLiveRepo(
  input: string,
  options?: { accent?: 'primary' | 'secondary'; existing?: RepoItem }
): RepoItem {
  const parsed = githubModule.parseGitHubRepoUrl(input);
  const owner = options?.existing?.owner ?? parsed?.owner ?? 'acme';
  const repo = options?.existing?.repo ?? parsed?.repo ?? input;
  const slug = options?.existing?.slug ?? parsed?.displaySlug ?? `${owner}/${repo}`;
  return {
    ...(options?.existing ?? githubModule.createPlaceholderRepo(input, options?.accent ?? 'primary')),
    id: options?.existing?.id ?? slug,
    slug,
    owner,
    repo,
    accent: options?.accent ?? options?.existing?.accent ?? 'primary',
    description: `Live metadata for ${slug}`,
    selectedBranch: 'main',
    defaultBranch: 'main',
    branches: ['main'],
    fetchStatus: 'live',
    fetchError: undefined,
    isRateLimited: false,
    statusNotice: undefined,
    components: [
      {
        id: `${slug}::src/App.tsx`,
        name: `${repo} App`,
        filePath: 'src/App.tsx',
        sizeKb: 12,
        selected: true,
        category: 'ui',
        propsContract: { component: 'App', source: 'src/App.tsx' },
      },
    ],
  };
}

function resetStoreForBatchImport(initialRepos: RepoItem[] = [], privateRepos: RepoItem[] = []) {
  const connections = initialRepos.map((repo) => ({
    id: `edge-${repo.id}-to-master`,
    source: repo.id,
    target: 'stitched-frontend',
    accent: repo.accent,
  }));
  const nodePositions: Record<string, { x: number; y: number }> = {
    'stitched-frontend': { x: 460, y: 120 },
  };
  initialRepos.forEach((repo, idx) => {
    nodePositions[repo.id] = { x: 24, y: 40 + idx * 128 };
  });

  useStitchStore.setState({
    workspaceRepos: initialRepos,
    libraryRepos: [...initialRepos],
    privateRepos,
    connections,
    nodePositions,
    externalContextUrls: [],
    consoleLogs: [],
    previewRefreshKey: 1,
    geminiApiKey: null,
    openRouterApiKey: null,
  });
}

describe('useStitchStore canvas-to-preview reactivity', () => {
  it('updates live preview HTML and refresh key when repos or connections change', () => {
    const initial = useStitchStore.getState();
    const initialRefreshKey = initial.previewRefreshKey;
    const firstRepo = initial.workspaceRepos[0];
    expect(firstRepo).toBeDefined();

    useStitchStore.getState().removeRepoFromCanvas(firstRepo.id);
    const afterRemove = useStitchStore.getState();
    expect(afterRemove.workspaceRepos.some((r) => r.id === firstRepo.id)).toBe(false);
    expect(afterRemove.previewRefreshKey).toBeGreaterThan(initialRefreshKey);

    const activeIdx = afterRemove.activeHtmlVersionIndex[afterRemove.surfaceMode] ?? 0;
    const activeHtml = afterRemove.htmlVersions[afterRemove.surfaceMode][activeIdx]?.html ?? '';
    expect(activeHtml.length).toBeGreaterThan(200);
  });

  it('handles non-isolated WebContainer boot gracefully without error state', async () => {
    await useStitchStore.getState().bootWebContainer();
    const s = useStitchStore.getState();
    expect(s.webContainerStatus).toBe('ready');
    expect(s.webContainerPhase).toBe('idle');
    expect(s.webContainerError).toBeNull();
  });
});

describe('useStitchStore importReposFromSheet bounded concurrency and single sync', () => {
  beforeEach(async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();
    memory.clear();
    fetchGitHubRepoSpy.mockReset();
    fetchRepoContextForSynthesisSpy.mockReset();
    saveLocalWorkspaceSnapshotSpy.mockReset();
    buildLocalStitchHtmlSpy.mockReset();

    saveLocalWorkspaceSnapshotSpy.mockImplementation(actualSaveLocalWorkspaceSnapshot);
    buildLocalStitchHtmlSpy.mockImplementation(actualBuildLocalStitchHtml);
    fetchRepoContextForSynthesisSpy.mockResolvedValue({
      description: '',
      topics: [],
      readmeExcerpt: '',
    });
  });

  it('caps concurrency at 4, builds HTML once inside inventProduct, persists once, and bridges webUrls', async () => {
    resetStoreForBatchImport();

    const slugs = Array.from({ length: 12 }, (_, i) => `acme/repo-${i + 1}`);
    const webUrls: ExternalContextUrl[] = [
      { url: 'https://api.acme.dev/openapi.json', hostname: 'api.acme.dev', kind: 'openapi' },
    ];

    let inFlight = 0;
    let maxObservedConcurrency = 0;
    let seededCountOnFirstFetch = 0;

    fetchGitHubRepoSpy.mockImplementation(async (input: string, options?: { accent?: 'primary' | 'secondary'; existing?: RepoItem }) => {
      if (seededCountOnFirstFetch === 0) {
        seededCountOnFirstFetch = useStitchStore.getState().workspaceRepos.length;
      }
      inFlight += 1;
      maxObservedConcurrency = Math.max(maxObservedConcurrency, inFlight);
      await delay(15);
      inFlight -= 1;
      return makeStubLiveRepo(input, options);
    });

    await useStitchStore.getState().importReposFromSheet(slugs, webUrls);

    const state = useStitchStore.getState();
    expect(seededCountOnFirstFetch).toBe(12);
    expect(fetchGitHubRepoSpy).toHaveBeenCalledTimes(12);
    expect(maxObservedConcurrency).toBeGreaterThan(1);
    expect(maxObservedConcurrency).toBeLessThanOrEqual(4);
    expect(saveLocalWorkspaceSnapshotSpy).toHaveBeenCalledTimes(1);
    // 5 surfaces built once inside inventProduct (instead of 12 * 5 + 5 = 65)
    expect(buildLocalStitchHtmlSpy).toHaveBeenCalledTimes(5);
    expect(state.workspaceRepos).toHaveLength(12);
    expect(state.workspaceRepos.every((r) => r.fetchStatus === 'live')).toBe(true);
    expect(state.externalContextUrls).toEqual(webUrls);
    expect(
      state.consoleLogs.some((l) =>
        l.message.includes('[url-bridge] Bridged 1 external web/OpenAPI/spec URL(s) into product context.')
      )
    ).toBe(true);
  });

  it('benchmarks serial baseline vs bounded parallel import and achieves >= 3x speedup', async () => {
    const slugs = Array.from({ length: 12 }, (_, i) => `bench/service-${i + 1}`);
    const stubDelayMs = 25;

    fetchGitHubRepoSpy.mockImplementation(async (input: string, options?: { accent?: 'primary' | 'secondary'; existing?: RepoItem }) => {
      await delay(stubDelayMs);
      return makeStubLiveRepo(input, options);
    });

    // Serial baseline: 12 sequential addRepoToCanvas calls + inventProduct
    resetStoreForBatchImport();
    buildLocalStitchHtmlSpy.mockClear();
    saveLocalWorkspaceSnapshotSpy.mockClear();
    const serialStart = performance.now();
    for (const slug of slugs) {
      await useStitchStore.getState().addRepoToCanvas(slug);
    }
    await useStitchStore.getState().inventProduct();
    const serialDurationMs = performance.now() - serialStart;
    const serialHtmlBuilds = buildLocalStitchHtmlSpy.mock.calls.length;
    const serialPersists = saveLocalWorkspaceSnapshotSpy.mock.calls.length;

    // Bounded parallel batch import
    resetStoreForBatchImport();
    buildLocalStitchHtmlSpy.mockClear();
    saveLocalWorkspaceSnapshotSpy.mockClear();
    const parallelStart = performance.now();
    await useStitchStore.getState().importReposFromSheet(slugs);
    const parallelDurationMs = performance.now() - parallelStart;
    const parallelHtmlBuilds = buildLocalStitchHtmlSpy.mock.calls.length;
    const parallelPersists = saveLocalWorkspaceSnapshotSpy.mock.calls.length;

    const speedup = serialDurationMs / parallelDurationMs;
    console.info(
      `[benchmark] 12-repo import: serial=${serialDurationMs.toFixed(1)}ms (${serialHtmlBuilds} HTML builds, ${serialPersists} persists) vs parallel=${parallelDurationMs.toFixed(1)}ms (${parallelHtmlBuilds} HTML builds, ${parallelPersists} persists) -> ${speedup.toFixed(2)}x speedup`
    );

    expect(serialHtmlBuilds).toBe(65);
    expect(serialPersists).toBe(12);
    expect(parallelHtmlBuilds).toBe(5);
    expect(parallelPersists).toBe(1);
    expect(speedup).toBeGreaterThanOrEqual(3);
  });

  it('produces identical workspaceRepos, connections, nodePositions, and error fields as serial addRepoToCanvas for mixed batches', async () => {
    const existingOnCanvas = makeStubLiveRepo('acme/already-linked', { accent: 'primary' });
    const privateRepo: RepoItem = {
      ...githubModule.createPlaceholderRepo('corp/private-api', 'secondary'),
      id: 'corp/private-api',
      slug: 'corp/private-api',
      isPublic: false,
      fetchStatus: 'preset',
      description: 'Internal private API repo',
      components: [
        {
          id: 'corp/private-api::src/index.tsx',
          name: 'Private API View',
          filePath: 'src/index.tsx',
          sizeKb: 8,
          selected: true,
          category: 'ui',
          propsContract: { component: 'PrivateApiView', source: 'src/index.tsx' },
        },
      ],
    };

    const mixedSlugs = [
      'acme/already-linked', // duplicate already on canvas
      '  ', // empty entry
      'shadcn/ui', // preset repo (succeeds)
      'corp/private-api', // private repo (fails fetch, should keep preset/private data)
      'acme/valid-one', // normal repo (succeeds)
      'https://github.com/acme/valid-one', // duplicate within same batch
      'acme/rate-limited', // fails with 403 rate limit
      'acme/missing-repo', // fails with 404
    ];

    const stubFetch = async (
      input: string,
      options?: { accent?: 'primary' | 'secondary'; existing?: RepoItem }
    ) => {
      await delay(5);
      if (input === 'corp/private-api') {
        throw new Error('GitHub API 404 for private repo');
      }
      if (input === 'acme/rate-limited') {
        throw new Error('GitHub API rate limit exceeded (403)');
      }
      if (input === 'acme/missing-repo') {
        throw new Error('Repository not found (404)');
      }
      return makeStubLiveRepo(input, options);
    };

    // Run serial baseline
    resetStoreForBatchImport([existingOnCanvas], [privateRepo]);
    fetchGitHubRepoSpy.mockImplementation(stubFetch);
    for (const slug of mixedSlugs.slice(0, 12)) {
      await useStitchStore.getState().addRepoToCanvas(slug);
    }
    await useStitchStore.getState().inventProduct();
    const serialState = useStitchStore.getState();

    // Run batched importReposFromSheet
    resetStoreForBatchImport([existingOnCanvas], [privateRepo]);
    fetchGitHubRepoSpy.mockImplementation(stubFetch);
    await useStitchStore.getState().importReposFromSheet(mixedSlugs);
    const batchState = useStitchStore.getState();

    expect(batchState.workspaceRepos).toEqual(serialState.workspaceRepos);
    expect(batchState.connections).toEqual(serialState.connections);
    expect(batchState.nodePositions).toEqual(serialState.nodePositions);

    const rateLimitedRepo = batchState.workspaceRepos.find((r) => r.id === 'acme/rate-limited');
    expect(rateLimitedRepo?.fetchStatus).toBe('error');
    expect(rateLimitedRepo?.isRateLimited).toBe(true);
    expect(rateLimitedRepo?.statusNotice).toBe('Rate limited — Connect GitHub');
    expect(rateLimitedRepo?.components).toEqual([]);

    const missingRepo = batchState.workspaceRepos.find((r) => r.id === 'acme/missing-repo');
    expect(missingRepo?.fetchStatus).toBe('error');
    expect(missingRepo?.isRateLimited).toBe(false);
    expect(missingRepo?.statusNotice).toBe('No UI components found');
    expect(missingRepo?.components).toEqual([]);

    const keptPrivateRepo = batchState.workspaceRepos.find((r) => r.id === 'corp/private-api');
    expect(keptPrivateRepo?.fetchStatus).toBe('preset');
    expect(keptPrivateRepo?.components).toHaveLength(1);
  });

  it('preserves immediate buildGraphSyncedPatch and persistWorkspaceState on single addRepoToCanvas', async () => {
    resetStoreForBatchImport();
    fetchGitHubRepoSpy.mockImplementation(async (input: string, options?: { accent?: 'primary' | 'secondary'; existing?: RepoItem }) =>
      makeStubLiveRepo(input, options)
    );

    await useStitchStore.getState().addRepoToCanvas('acme/single-repo');

    expect(buildLocalStitchHtmlSpy).toHaveBeenCalledTimes(5);
    expect(saveLocalWorkspaceSnapshotSpy).toHaveBeenCalledTimes(1);
    expect(useStitchStore.getState().workspaceRepos).toHaveLength(1);
  });
});

describe('useStitchStore lazy initialization', () => {
  it('does not eagerly generate five preview HTML documents or run local synthesis at module load', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    const buildLocalStitchHtmlSpy = vi.fn(actualUi.buildLocalStitchHtml);
    const buildLocalBlueprintSpy = vi.fn(actualSynth.buildLocalBlueprint);

    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      buildLocalStitchHtml: buildLocalStitchHtmlSpy,
    }));
    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      buildLocalBlueprint: buildLocalBlueprintSpy,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const initial = isolatedStore.getState();

      expect(buildLocalStitchHtmlSpy).not.toHaveBeenCalled();
      expect(buildLocalBlueprintSpy).not.toHaveBeenCalled();
      expect(initial.htmlVersions.landing).toHaveLength(0);
      expect(initial.htmlVersions.dashboard).toHaveLength(0);
      expect(initial.htmlVersions.mobile).toHaveLength(0);
      expect(initial.htmlVersions.onboarding).toHaveLength(0);
      expect(initial.htmlVersions.pricing).toHaveLength(0);

      // Concurrent initialization calls should deduplicate module loading and synthesis
      await Promise.all([
        isolatedStore.getState().ensureWorkspaceInitialized(),
        isolatedStore.getState().ensureWorkspaceInitialized(),
      ]);

      const initialized = isolatedStore.getState();
      expect(buildLocalBlueprintSpy).toHaveBeenCalledTimes(1);
      expect(buildLocalStitchHtmlSpy).toHaveBeenCalledTimes(5);
      expect(initialized.htmlVersions.landing).toHaveLength(1);
      expect(initialized.htmlVersions.dashboard).toHaveLength(1);
      expect(initialized.htmlVersions.mobile).toHaveLength(1);
      expect(initialized.htmlVersions.onboarding).toHaveLength(1);
      expect(initialized.htmlVersions.pricing).toHaveLength(1);
      expect(initialized.htmlVersions.dashboard[0].html.length).toBeGreaterThan(200);
    } finally {
      vi.doUnmock('../services/generativeUiEngine');
      vi.doUnmock('../services/productSynthesizer');
    }
  });
});

describe('useStitchStore snapshot generation parity', () => {
  it('produces identical v1 WorkspaceShareSnapshot payloads for local persistence and shareable URLs', () => {
    memory.clear();
    const baseState = useStitchStore.getState();
    const templateRepo = baseState.workspaceRepos[0];
    expect(templateRepo).toBeDefined();

    const fourteenRepos = Array.from({ length: 14 }, (_, idx) => ({
      ...templateRepo,
      id: `repo-snap-${idx}`,
      slug: `org/repo-${idx}`,
      repo: `repo-${idx}`,
      owner: 'org',
    }));

    const externalContextUrls = [
      {
        url: 'https://example.com/docs',
        hostname: 'example.com',
        kind: 'docs' as const,
        note: 'Reference architecture docs',
      },
    ];

    useStitchStore.setState({
      workspaceRepos: fourteenRepos,
      externalContextUrls,
      designPresetId: 'obsidian',
      surfaceMode: 'pricing',
    });

    // setProjectTitle triggers persistWorkspaceState -> saveLocalWorkspaceSnapshot
    useStitchStore.getState().setProjectTitle('Parity Check Workspace');

    const persisted = loadLocalWorkspaceSnapshot();
    const shareUrl = useStitchStore.getState().buildShareableUrl();
    const hash = shareUrl.slice(shareUrl.indexOf('#s='));
    const decoded = decodeWorkspaceSnapshot(hash);

    expect(persisted).not.toBeNull();
    expect(decoded).not.toBeNull();
    expect(decoded).toEqual(persisted);
    expect(decoded?.v).toBe(1);
    expect(decoded?.projectTitle).toBe('Parity Check Workspace');
    expect(decoded?.repoSlugs).toHaveLength(12);
    expect(decoded?.repoSlugs).toEqual(fourteenRepos.slice(0, 12).map((r) => r.slug));
    expect(decoded?.externalContextUrls).toEqual(externalContextUrls);
    expect(decoded?.designPresetId).toBe('obsidian');
    expect(decoded?.surfaceMode).toBe('pricing');
    expect(decoded?.productBrief).toEqual(useStitchStore.getState().productBrief);
  });
});

describe('useStitchStore active repository selection', () => {
  it('passes connected repos (or falls back to all workspaceRepos) across stitch, invent, generate, and refine actions', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    const synthesizeProductBlueprintSpy = vi.fn(async (input: { repos: Array<{ id: string }> }) => ({
      ...actualSynth.buildLocalBlueprint('Test', []),
      productName: `Invented (${input.repos.length})`,
    }));
    const generateStitchHtmlSpy = vi.fn(async () => ({
      html: '<html><body>generated</body></html>',
      source: 'local' as const,
    }));
    const refineStitchHtmlSpy = vi.fn(async () => ({
      html: '<html><body>refined</body></html>',
      source: 'local' as const,
    }));
    const stitchAndRunInWebContainerSpy = vi.fn(async () => {});

    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      synthesizeProductBlueprint: synthesizeProductBlueprintSpy,
    }));
    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
      refineStitchHtml: refineStitchHtmlSpy,
    }));
    vi.doMock('../services/webcontainer', () => ({
      stitchAndRunInWebContainer: stitchAndRunInWebContainerSpy,
      bootWebContainer: vi.fn(async () => {}),
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const allRepos = isolatedStore.getState().workspaceRepos;
      expect(allRepos.length).toBeGreaterThanOrEqual(2);
      const onlyConnectedRepo = allRepos[1];

      // Subset connected: only the connected repo should be passed
      isolatedStore.setState({
        connections: [
          {
            id: `edge-${onlyConnectedRepo.id}-to-master`,
            source: onlyConnectedRepo.id,
            target: 'stitched-frontend',
            accent: onlyConnectedRepo.accent,
          },
        ],
      });

      await isolatedStore.getState().inventProduct();
      expect(synthesizeProductBlueprintSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: [expect.objectContaining({ id: onlyConnectedRepo.id })],
        })
      );

      await isolatedStore.getState().generateDesign('dashboard');
      expect(generateStitchHtmlSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: [expect.objectContaining({ id: onlyConnectedRepo.id })],
        })
      );

      await isolatedStore.getState().refineDesign('Make header bolder');
      expect(refineStitchHtmlSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: [expect.objectContaining({ id: onlyConnectedRepo.id })],
        })
      );

      isolatedStore.getState().runStitch();
      await vi.waitFor(() => {
        expect(stitchAndRunInWebContainerSpy).toHaveBeenCalledTimes(1);
      });
      expect(stitchAndRunInWebContainerSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: [expect.objectContaining({ id: onlyConnectedRepo.id })],
        })
      );

      // No connections: should fall back to all workspaceRepos
      isolatedStore.setState({ connections: [] });

      await isolatedStore.getState().inventProduct();
      expect(synthesizeProductBlueprintSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: allRepos,
        })
      );

      await isolatedStore.getState().generateDesign('dashboard');
      expect(generateStitchHtmlSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: allRepos,
        })
      );

      await isolatedStore.getState().refineDesign('Tighten spacing');
      expect(refineStitchHtmlSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: allRepos,
        })
      );

      isolatedStore.getState().runStitch();
      await vi.waitFor(() => {
        expect(stitchAndRunInWebContainerSpy).toHaveBeenCalledTimes(2);
      });
      expect(stitchAndRunInWebContainerSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          repos: allRepos,
        })
      );
    } finally {
      vi.doUnmock('../services/productSynthesizer');
      vi.doUnmock('../services/generativeUiEngine');
      vi.doUnmock('../services/webcontainer');
    }
  });
});
