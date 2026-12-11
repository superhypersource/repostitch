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

describe('useStitchStore GitHub error recovery notices', () => {
  it('records and retries branch-switch failures, private repo scope failures, and expired tokens', async () => {
    vi.resetModules();

    const actualGithub = await vi.importActual<typeof import('../services/github')>(
      '../services/github'
    );

    const fetchGitHubRepoMock = vi.fn();
    const validateGitHubTokenMock = vi.fn();
    const fetchUserPrivateReposMock = vi.fn();

    vi.doMock('../services/github', () => ({
      ...actualGithub,
      fetchGitHubRepo: fetchGitHubRepoMock,
      validateGitHubToken: validateGitHubTokenMock,
      fetchUserPrivateRepos: fetchUserPrivateReposMock,
    }));

    try {
      const { useStitchStore: isolatedStore } = await import('../store/useStitchStore');
      const repo = isolatedStore.getState().workspaceRepos[0];
      expect(repo).toBeDefined();

      // 1. Branch switch failure sets a retryable branch-switch notice
      fetchGitHubRepoMock.mockRejectedValueOnce(new Error('GitHub API rate limit exceeded (429)'));
      await isolatedStore.getState().setRepoBranch(repo.id, 'canary');

      const afterBranchFail = isolatedStore.getState();
      expect(afterBranchFail.githubNotice).not.toBeNull();
      expect(afterBranchFail.githubNotice?.kind).toBe('branch-switch');
      expect(afterBranchFail.githubNotice?.canRetry).toBe(true);
      expect(afterBranchFail.githubNotice?.canReconnect).toBe(true);

      // Retrying clears the notice on success
      fetchGitHubRepoMock.mockResolvedValueOnce({ ...repo, selectedBranch: 'canary' });
      await isolatedStore.getState().retryGitHubNotice();
      expect(isolatedStore.getState().githubNotice).toBeNull();

      // 2. Private repo scope failure keeps user connected and sets private-repos notice
      validateGitHubTokenMock.mockResolvedValueOnce({
        login: 'octocat',
        name: 'Octocat',
        avatarUrl: 'https://avatars.githubusercontent.com/u/1',
        rateLimitRemaining: 4999,
      });
      fetchUserPrivateReposMock.mockRejectedValueOnce(new Error('403 Forbidden'));
      await isolatedStore.getState().connectGitHubToken('ghp_valid_public_only');

      const afterPrivateFail = isolatedStore.getState();
      expect(afterPrivateFail.githubUser?.login).toBe('octocat');
      expect(afterPrivateFail.githubNotice?.kind).toBe('private-repos');
      expect(afterPrivateFail.githubNotice?.canRetry).toBe(true);
      expect(afterPrivateFail.githubNotice?.canReconnect).toBe(true);

      // Dismissing clears the notice
      isolatedStore.getState().dismissGitHubNotice();
      expect(isolatedStore.getState().githubNotice).toBeNull();

      // 3. Stale token hydration clears stored token and sets token-expired notice
      validateGitHubTokenMock.mockRejectedValueOnce(new Error('401 Unauthorized'));
      await isolatedStore.getState().hydrateGitHubSession(true);

      const afterExpired = isolatedStore.getState();
      expect(afterExpired.githubToken).toBeNull();
      expect(afterExpired.githubUser).toBeNull();
      expect(afterExpired.githubNotice?.kind).toBe('token-expired');
      expect(afterExpired.githubNotice?.canReconnect).toBe(true);
    } finally {
      vi.doUnmock('../services/github');
    }
  });
});
