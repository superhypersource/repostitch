import { describe, expect, it, vi } from 'vitest';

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

const { useStitchStore } = await import('../store/useStitchStore');
const { decodeWorkspaceSnapshot, loadLocalWorkspaceSnapshot } = await import(
  '../services/shareState'
);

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
