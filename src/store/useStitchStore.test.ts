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
    expect(missingRepo?.statusNotice).toBe('Repository not found (404)');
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

describe('useStitchStore fetch error preservation, retry, and token auto-retry', () => {
  it('preserves real fetch error messages in statusNotice and recovers via retryRepoFetch', async () => {
    vi.resetModules();

    const actualGithub = await vi.importActual<typeof import('../services/github')>(
      '../services/github'
    );
    const fetchGitHubRepoMock = vi.fn();

    vi.doMock('../services/github', () => ({
      ...actualGithub,
      fetchGitHubRepo: fetchGitHubRepoMock,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const errorMessage = 'Repository acme/private-ui not found or is private (HTTP 404)';
      fetchGitHubRepoMock.mockRejectedValueOnce(new Error(errorMessage));

      await isolatedStore.getState().addRepoToCanvas('acme/private-ui');

      const failedWorkspaceRepo = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.slug === 'acme/private-ui');
      const failedLibraryRepo = isolatedStore
        .getState()
        .libraryRepos.find((r) => r.slug === 'acme/private-ui');

      expect(failedWorkspaceRepo).toBeDefined();
      expect(failedWorkspaceRepo?.fetchStatus).toBe('error');
      expect(failedWorkspaceRepo?.fetchError).toBe(errorMessage);
      expect(failedWorkspaceRepo?.statusNotice).toBe(errorMessage);
      expect(failedWorkspaceRepo?.statusNotice).not.toBe('No UI components found');
      expect(failedLibraryRepo?.statusNotice).toBe(errorMessage);

      // Now retry and succeed
      const recoveredRepo = {
        ...failedWorkspaceRepo!,
        fetchStatus: 'live' as const,
        fetchError: undefined,
        statusNotice: undefined,
        isRateLimited: false,
        description: 'Recovered private UI repo',
        components: [
          {
            id: 'comp-1',
            name: 'DataTable',
            filePath: 'src/DataTable.tsx',
            sizeKb: 12,
            selected: true,
            category: 'ui' as const,
            propsContract: {},
          },
        ],
      };
      fetchGitHubRepoMock.mockResolvedValueOnce(recoveredRepo);

      await isolatedStore.getState().retryRepoFetch(failedWorkspaceRepo!.id);

      const retriedWorkspaceRepo = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.id === failedWorkspaceRepo!.id);
      const retriedLibraryRepo = isolatedStore
        .getState()
        .libraryRepos.find((r) => r.id === failedWorkspaceRepo!.id);

      expect(retriedWorkspaceRepo?.fetchStatus).toBe('live');
      expect(retriedWorkspaceRepo?.fetchError).toBeUndefined();
      expect(retriedWorkspaceRepo?.components).toHaveLength(1);
      expect(retriedLibraryRepo?.fetchStatus).toBe('live');
      expect(retriedLibraryRepo?.components).toHaveLength(1);
    } finally {
      vi.doUnmock('../services/github');
    }
  });

  it('preserves real fetch error messages in launchWorkspaceWithRepos', async () => {
    vi.resetModules();

    const actualGithub = await vi.importActual<typeof import('../services/github')>(
      '../services/github'
    );
    const fetchGitHubRepoMock = vi.fn().mockRejectedValue(new Error('Network timeout fetching repo'));

    vi.doMock('../services/github', () => ({
      ...actualGithub,
      fetchGitHubRepo: fetchGitHubRepoMock,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      await isolatedStore.getState().launchWorkspaceWithRepos(['acme/broken-repo']);

      const repo = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.slug === 'acme/broken-repo');
      expect(repo?.fetchStatus).toBe('error');
      expect(repo?.statusNotice).toBe('Network timeout fetching repo');
      expect(repo?.fetchError).toBe('Network timeout fetching repo');
    } finally {
      vi.doUnmock('../services/github');
    }
  });

  it('automatically retries errored and rate-limited canvas repos when connectGitHubToken succeeds', async () => {
    vi.resetModules();

    const actualGithub = await vi.importActual<typeof import('../services/github')>(
      '../services/github'
    );
    const fetchGitHubRepoMock = vi.fn();
    const validateGitHubTokenMock = vi.fn().mockResolvedValue({
      login: 'octocat',
      name: 'Octocat',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
      rateLimitRemaining: 4999,
    });
    const fetchUserPrivateReposMock = vi.fn().mockResolvedValue([]);

    vi.doMock('../services/github', () => ({
      ...actualGithub,
      fetchGitHubRepo: fetchGitHubRepoMock,
      validateGitHubToken: validateGitHubTokenMock,
      fetchUserPrivateRepos: fetchUserPrivateReposMock,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');

      // Add a rate-limited repo and an errored repo
      fetchGitHubRepoMock
        .mockRejectedValueOnce(new Error('GitHub API rate limit exceeded (403)'))
        .mockRejectedValueOnce(new Error('Repository not found (404)'));

      await isolatedStore.getState().addRepoToCanvas('acme/rate-limited');
      await isolatedStore.getState().addRepoToCanvas('acme/private-repo');

      const rateLimitedRepo = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.slug === 'acme/rate-limited')!;
      const privateRepo = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.slug === 'acme/private-repo')!;

      expect(rateLimitedRepo.isRateLimited).toBe(true);
      expect(privateRepo.fetchStatus).toBe('error');

      fetchGitHubRepoMock.mockImplementation(async (slug: string, opts?: { token?: string | null }) => ({
        ...actualGithub.createPlaceholderRepo(slug, 'primary'),
        fetchStatus: 'live' as const,
        isRateLimited: false,
        fetchError: undefined,
        statusNotice: undefined,
        description: `Fetched with token ${opts?.token}`,
        components: [
          {
            id: `${slug}-comp`,
            name: 'HeroCard',
            filePath: 'src/HeroCard.tsx',
            sizeKb: 8,
            selected: true,
            category: 'ui' as const,
            propsContract: {},
          },
        ],
      }));

      await isolatedStore.getState().connectGitHubToken('ghp_test_token_12345');

      const updatedRateLimited = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.id === rateLimitedRepo.id);
      const updatedPrivate = isolatedStore
        .getState()
        .workspaceRepos.find((r) => r.id === privateRepo.id);

      expect(updatedRateLimited?.fetchStatus).toBe('live');
      expect(updatedRateLimited?.isRateLimited).toBe(false);
      expect(updatedPrivate?.fetchStatus).toBe('live');
      expect(updatedPrivate?.description).toContain('ghp_test_token_12345');
    } finally {
      vi.doUnmock('../services/github');
    }
  });
});

describe('useStitchStore canvas undo/redo history', () => {
  it('restores workspaceRepos, connections, and nodePositions after remove, clear, and removeInvalid', async () => {
    vi.resetModules();
    const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');

    const initialRepos = isolatedStore.getState().workspaceRepos;
    const initialConnections = isolatedStore.getState().connections;
    const initialPositions = { ...isolatedStore.getState().nodePositions };
    const firstRepo = initialRepos[0];

    // 1. Remove single repo -> Undo -> Redo -> Undo
    isolatedStore.getState().removeRepoFromCanvas(firstRepo.id);
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(initialRepos.length - 1);
    expect(isolatedStore.getState().canvasUndoStack).toHaveLength(1);
    expect(isolatedStore.getState().canvasUndoToast?.message).toContain(firstRepo.slug);

    isolatedStore.getState().undoCanvas();
    expect(isolatedStore.getState().workspaceRepos.map((r) => r.id)).toEqual(
      initialRepos.map((r) => r.id)
    );
    expect(isolatedStore.getState().connections.map((c) => c.id)).toEqual(
      initialConnections.map((c) => c.id)
    );
    expect(isolatedStore.getState().nodePositions).toEqual(initialPositions);
    expect(isolatedStore.getState().canvasRedoStack).toHaveLength(1);

    isolatedStore.getState().redoCanvas();
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(initialRepos.length - 1);

    // 2. Clear all -> Undo restores previous state
    isolatedStore.getState().clearCanvasRepos();
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(0);
    expect(isolatedStore.getState().connections).toHaveLength(0);
    // New mutation clears redo stack
    expect(isolatedStore.getState().canvasRedoStack).toHaveLength(0);

    isolatedStore.getState().undoCanvas();
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(initialRepos.length - 1);
    expect(isolatedStore.getState().connections).toHaveLength(initialConnections.length - 1);

    // 3. Remove invalid nodes -> Undo restores them
    const erroredRepo = {
      ...firstRepo,
      id: 'acme/errored',
      slug: 'acme/errored',
      fetchStatus: 'error' as const,
      fetchError: '404 Not Found',
      components: [],
    };
    isolatedStore.setState((s) => ({
      workspaceRepos: [...s.workspaceRepos, erroredRepo],
    }));
    const countWithErrored = isolatedStore.getState().workspaceRepos.length;

    isolatedStore.getState().removeInvalidCanvasRepos();
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(countWithErrored - 1);

    isolatedStore.getState().undoCanvas();
    expect(isolatedStore.getState().workspaceRepos).toHaveLength(countWithErrored);
    expect(isolatedStore.getState().workspaceRepos.some((r) => r.id === 'acme/errored')).toBe(true);
  });

  it('caps canvasUndoStack at 20 snapshots', async () => {
    vi.resetModules();
    const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
    const sampleRepo = isolatedStore.getState().workspaceRepos[0];

    for (let i = 0; i < 25; i++) {
      isolatedStore.setState((s) => ({
        workspaceRepos: [
          ...s.workspaceRepos,
          { ...sampleRepo, id: `repo-${i}`, slug: `acme/repo-${i}` },
        ],
      }));
      isolatedStore.getState().removeRepoFromCanvas(`repo-${i}`);
    }

    expect(isolatedStore.getState().canvasUndoStack).toHaveLength(20);
  });
});

describe('useStitchStore parallel multi-screen worker pool', () => {
  it('caps concurrency at MULTI_SCREEN_CONCURRENCY (3) across 5 screens and finishes faster than serial execution', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    const allFiveScreens = ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'] as const;
    const delayMs = 40;
    let inFlight = 0;
    let maxObservedConcurrency = 0;

    const synthesizeProductBlueprintSpy = vi.fn(async () => ({
      ...actualSynth.buildLocalBlueprint('Parallel Suite', []),
      productName: 'Parallel Suite',
    }));

    const generateStitchHtmlSpy = vi.fn(
      async (input: Parameters<typeof actualUi.generateStitchHtml>[0]) => {
        inFlight += 1;
        maxObservedConcurrency = Math.max(maxObservedConcurrency, inFlight);
        await delay(delayMs);
        inFlight -= 1;
        return {
          html: `<html><body><h1>${input.surface} generated</h1></body></html>`,
          source: 'local' as const,
          stopReason: 'passed' as const,
        };
      }
    );

    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      synthesizeProductBlueprint: synthesizeProductBlueprintSpy,
    }));
    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
    }));

    try {
      const { useStitchStore: isolatedStore, MULTI_SCREEN_CONCURRENCY } = await import(
        '../store/useStitchStore'
      );

      expect(MULTI_SCREEN_CONCURRENCY).toBe(3);

      isolatedStore.setState((prev) => ({
        productBrief: {
          ...prev.productBrief,
          selectedScreens: [...allFiveScreens],
        },
        consoleLogs: [],
      }));

      const start = performance.now();
      await isolatedStore.getState().generateAllSelectedScreens();
      const elapsedMs = performance.now() - start;

      expect(synthesizeProductBlueprintSpy).toHaveBeenCalledTimes(1);
      expect(generateStitchHtmlSpy).toHaveBeenCalledTimes(5);
      expect(maxObservedConcurrency).toBe(MULTI_SCREEN_CONCURRENCY);
      // 5 screens * 40ms = 200ms serially; 2 parallel waves should finish well under serial time
      expect(elapsedMs).toBeLessThan(delayMs * allFiveScreens.length);

      const finalState = isolatedStore.getState();
      expect(finalState.isGeneratingDesign).toBe(false);
      expect(finalState.generatingSurfaces).toEqual([]);
      for (const screen of allFiveScreens) {
        const versions = finalState.htmlVersions[screen];
        const activeIdx = finalState.activeHtmlVersionIndex[screen];
        expect(versions[activeIdx]?.html).toContain(`${screen} generated`);
      }
    } finally {
      vi.doUnmock('../services/productSynthesizer');
      vi.doUnmock('../services/generativeUiEngine');
    }
  });

  it('commits concurrent out-of-order completions independently without resetting isGeneratingDesign early and logs summary counts', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    const delaysBySurface: Record<string, number> = {
      landing: 65,
      dashboard: 15,
      mobile: 35,
      onboarding: 25,
    };

    const synthesizeProductBlueprintSpy = vi.fn(async () => ({
      ...actualSynth.buildLocalBlueprint('Concurrent Commits', []),
      productName: 'Concurrent Commits',
    }));

    const generateStitchHtmlSpy = vi.fn(
      async (input: Parameters<typeof actualUi.generateStitchHtml>[0]) => {
        await delay(delaysBySurface[input.surface] ?? 20);
        if (input.surface === 'mobile') {
          return {
            html: `<html><body><h1>${input.surface} fallback</h1></body></html>`,
            source: 'local' as const,
            fallbackReason: 'Provider rate limit',
            stopReason: 'provider_fallback' as const,
          };
        }
        return {
          html: `<html><body><h1>${input.surface} ok</h1></body></html>`,
          source: 'gemini' as const,
          stopReason: 'passed' as const,
        };
      }
    );

    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      synthesizeProductBlueprint: synthesizeProductBlueprintSpy,
    }));
    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const selected = ['landing', 'dashboard', 'mobile', 'onboarding'] as const;

      isolatedStore.setState((prev) => ({
        surfaceMode: 'pricing',
        productBrief: {
          ...prev.productBrief,
          selectedScreens: [...selected],
        },
        consoleLogs: [],
      }));

      let sawGeneratingTrue = false;
      let sawGeneratingFalseBeforeAllCommitted = false;
      let peakGeneratingSurfaces = 0;

      const unsubscribe = isolatedStore.subscribe((state) => {
        if (state.isGeneratingDesign) {
          sawGeneratingTrue = true;
          peakGeneratingSurfaces = Math.max(
            peakGeneratingSurfaces,
            state.generatingSurfaces.length
          );
        } else if (sawGeneratingTrue) {
          const allCommitted = selected.every((screen) => {
            const list = state.htmlVersions[screen] ?? [];
            const idx = state.activeHtmlVersionIndex[screen] ?? 0;
            return (
              list[idx]?.html.includes(`${screen} ok`) ||
              list[idx]?.html.includes(`${screen} fallback`)
            );
          });
          if (!allCommitted) {
            sawGeneratingFalseBeforeAllCommitted = true;
          }
        }
      });

      await isolatedStore.getState().generateAllSelectedScreens();
      unsubscribe();

      expect(sawGeneratingTrue).toBe(true);
      expect(peakGeneratingSurfaces).toBeGreaterThan(1);
      expect(sawGeneratingFalseBeforeAllCommitted).toBe(false);

      const finalState = isolatedStore.getState();
      expect(finalState.isGeneratingDesign).toBe(false);
      expect(finalState.generatingSurfaces).toEqual([]);
      // Active surface switched to first selected screen because 'pricing' wasn't selected
      expect(finalState.surfaceMode).toBe('landing');

      for (const screen of selected) {
        const list = finalState.htmlVersions[screen];
        const activeIdx = finalState.activeHtmlVersionIndex[screen];
        expect(list.length).toBe(2); // initial blueprint version + generated version
        expect(activeIdx).toBe(1);
        expect(list[activeIdx].html).toContain(screen);
      }

      // Completion summary log should report succeeded and fallback counts
      expect(
        finalState.consoleLogs.some(
          (l) =>
            l.message.includes('3 succeeded') &&
            l.message.includes('1 fallback')
        )
      ).toBe(true);
    } finally {
      vi.doUnmock('../services/productSynthesizer');
      vi.doUnmock('../services/generativeUiEngine');
    }
  });

  it('aborts in-flight requests, skips queued screens, resets state, and ignores aborted fallbacks on cancelActiveAiRun mid-batch', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    const startedSurfaces: string[] = [];
    const abortEvents: string[] = [];
    let resolveFirstWaveStarted: (() => void) | null = null;
    const firstWaveStarted = new Promise<void>((resolve) => {
      resolveFirstWaveStarted = resolve;
    });

    const synthesizeProductBlueprintSpy = vi.fn(async () => ({
      ...actualSynth.buildLocalBlueprint('Cancel Mid-Batch', []),
      productName: 'Cancel Mid-Batch',
    }));

    const generateStitchHtmlSpy = vi.fn(
      (input: Parameters<typeof actualUi.generateStitchHtml>[0]) =>
        new Promise<Awaited<ReturnType<typeof actualUi.generateStitchHtml>>>((resolve) => {
          startedSurfaces.push(input.surface);
          if (startedSurfaces.length === 3) {
            resolveFirstWaveStarted?.();
          }
          const onAbort = () => {
            abortEvents.push(input.surface);
            // Simulate generativeUiEngine.ts returning an aborted local fallback
            resolve({
              html: `<html><body>ABORTED FALLBACK FOR ${input.surface}</body></html>`,
              source: 'local',
              fallbackReason: 'Cancelled by user',
              stopReason: 'aborted',
            });
          };
          if (input.signal?.aborted) {
            onAbort();
          } else {
            input.signal?.addEventListener('abort', onAbort, { once: true });
          }
        })
    );

    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      synthesizeProductBlueprint: synthesizeProductBlueprintSpy,
    }));
    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const allFive = ['landing', 'dashboard', 'mobile', 'onboarding', 'pricing'] as const;

      isolatedStore.setState((prev) => ({
        productBrief: {
          ...prev.productBrief,
          selectedScreens: [...allFive],
        },
        consoleLogs: [],
      }));

      const batchPromise = isolatedStore.getState().generateAllSelectedScreens();

      await firstWaveStarted;
      expect(isolatedStore.getState().isGeneratingDesign).toBe(true);
      expect(isolatedStore.getState().generatingSurfaces).toHaveLength(3);

      // Runtime auto-repair should remain paused while batch is active
      await isolatedStore.getState().handlePreviewRuntimeError({
        message: 'Transient iframe error during batch',
        source: 'iframe',
        surface: 'dashboard',
        timestamp: '12:00:00',
      });

      isolatedStore.getState().cancelActiveAiRun();
      expect(isolatedStore.getState().isGeneratingDesign).toBe(false);
      expect(isolatedStore.getState().generatingSurfaces).toEqual([]);

      await batchPromise;

      // Only the 3 screens in wave 1 should have started; queued onboarding & pricing never started
      expect(startedSurfaces).toEqual(['landing', 'dashboard', 'mobile']);
      expect(abortEvents.sort()).toEqual(['dashboard', 'landing', 'mobile']);
      expect(generateStitchHtmlSpy).toHaveBeenCalledTimes(3);

      // No aborted fallback HTML should have been committed to any surface
      const finalState = isolatedStore.getState();
      expect(finalState.isGeneratingDesign).toBe(false);
      expect(finalState.generatingSurfaces).toEqual([]);
      for (const screen of allFive) {
        const versions = finalState.htmlVersions[screen];
        expect(versions).toHaveLength(1); // Only initial blueprint version
        expect(versions.some((v) => v.html.includes('ABORTED FALLBACK'))).toBe(false);
      }

      // Single cancellation notice logged, no "Built ... selected screens" completion log
      const cancelLogs = finalState.consoleLogs.filter((l) =>
        l.message.includes('Cancelled active AI')
      );
      expect(cancelLogs).toHaveLength(1);
      expect(
        finalState.consoleLogs.some((l) => l.message.includes('selected screens'))
      ).toBe(false);
    } finally {
      vi.doUnmock('../services/productSynthesizer');
      vi.doUnmock('../services/generativeUiEngine');
    }
  });

  it('stops generateAllSelectedScreens before any screen starts when cancelled during inventProduct', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );
    const actualSynth = await vi.importActual<typeof import('../services/productSynthesizer')>(
      '../services/productSynthesizer'
    );

    let resolveSynthStarted: (() => void) | null = null;
    const synthStarted = new Promise<void>((resolve) => {
      resolveSynthStarted = resolve;
    });

    const synthesizeProductBlueprintSpy = vi.fn(
      (input: Parameters<typeof actualSynth.synthesizeProductBlueprint>[0]) =>
        new Promise<Awaited<ReturnType<typeof actualSynth.synthesizeProductBlueprint>>>(
          (resolve) => {
            resolveSynthStarted?.();
            const onAbort = () => {
              resolve({
                ...actualSynth.buildLocalBlueprint('Aborted Blueprint', []),
                productName: 'Aborted Blueprint',
                stopReason: 'aborted',
              });
            };
            if (input.signal?.aborted) {
              onAbort();
            } else {
              input.signal?.addEventListener('abort', onAbort, { once: true });
            }
          }
        )
    );

    const generateStitchHtmlSpy = vi.fn(async () => ({
      html: '<html><body>should not run</body></html>',
      source: 'local' as const,
    }));

    vi.doMock('../services/productSynthesizer', () => ({
      ...actualSynth,
      synthesizeProductBlueprint: synthesizeProductBlueprintSpy,
    }));
    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const initialBlueprintName = isolatedStore.getState().productBlueprint.productName;

      const batchPromise = isolatedStore.getState().generateAllSelectedScreens();
      await synthStarted;
      expect(isolatedStore.getState().isSynthesizing).toBe(true);

      isolatedStore.getState().cancelActiveAiRun();
      await batchPromise;

      expect(synthesizeProductBlueprintSpy).toHaveBeenCalledTimes(1);
      expect(generateStitchHtmlSpy).not.toHaveBeenCalled();
      expect(isolatedStore.getState().isSynthesizing).toBe(false);
      expect(isolatedStore.getState().isGeneratingDesign).toBe(false);
      expect(isolatedStore.getState().generatingSurfaces).toEqual([]);
      expect(isolatedStore.getState().productBlueprint.productName).toBe(initialBlueprintName);
    } finally {
      vi.doUnmock('../services/productSynthesizer');
      vi.doUnmock('../services/generativeUiEngine');
    }
  });

  it('preserves single-screen generateDesign superseding behavior via startActiveAiRun', async () => {
    vi.resetModules();

    const actualUi = await vi.importActual<typeof import('../services/generativeUiEngine')>(
      '../services/generativeUiEngine'
    );

    let firstRunAborted = false;
    let resolveFirstStarted: (() => void) | null = null;
    const firstStarted = new Promise<void>((resolve) => {
      resolveFirstStarted = resolve;
    });

    const generateStitchHtmlSpy = vi.fn(
      (input: Parameters<typeof actualUi.generateStitchHtml>[0]) => {
        if (input.surface === 'landing') {
          return new Promise<Awaited<ReturnType<typeof actualUi.generateStitchHtml>>>((resolve) => {
            resolveFirstStarted?.();
            input.signal?.addEventListener(
              'abort',
              () => {
                firstRunAborted = true;
                resolve({
                  html: '<html><body>SUPERSEDED LANDING FALLBACK</body></html>',
                  source: 'local',
                  fallbackReason: 'Superseded by new AI run',
                  stopReason: 'aborted',
                });
              },
              { once: true }
            );
          });
        }
        return Promise.resolve({
          html: '<html><body>WINNING DASHBOARD</body></html>',
          source: 'gemini' as const,
          stopReason: 'passed' as const,
        });
      }
    );

    vi.doMock('../services/generativeUiEngine', () => ({
      ...actualUi,
      generateStitchHtml: generateStitchHtmlSpy,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      await isolatedStore.getState().ensureWorkspaceInitialized();
      const initialLandingCount = isolatedStore.getState().htmlVersions.landing.length;

      const firstRun = isolatedStore.getState().generateDesign('landing');
      await firstStarted;

      const secondRun = isolatedStore.getState().generateDesign('dashboard');
      await Promise.all([firstRun, secondRun]);

      expect(firstRunAborted).toBe(true);
      const state = isolatedStore.getState();
      expect(state.isGeneratingDesign).toBe(false);
      expect(state.generatingSurfaces).toEqual([]);
      // Superseded landing fallback was ignored
      expect(state.htmlVersions.landing).toHaveLength(initialLandingCount);
      // Second run committed cleanly to dashboard
      const activeDashIdx = state.activeHtmlVersionIndex.dashboard;
      expect(state.htmlVersions.dashboard[activeDashIdx].html).toContain('WINNING DASHBOARD');
    } finally {
      vi.doUnmock('../services/generativeUiEngine');
    }
  });
});
