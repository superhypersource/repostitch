import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { GitHubIcon, RepoStitchLogo } from '../components/Logo';
import { SkipLink } from '../components/layout/SkipLink';
import { RepoLibrarySidebar } from '../components/workspace/RepoLibrarySidebar';
import { StitchCanvas } from '../components/workspace/StitchCanvas';
import { LivePreviewPane } from '../components/workspace/LivePreviewPane';
import { InspectorModal } from '../components/modals/InspectorModal';
import { ExportShareModal } from '../components/modals/ExportShareModal';
import { ConnectGitHubModal } from '../components/modals/ConnectGitHubModal';
import { ImportSheetModal } from '../components/modals/ImportSheetModal';
import { GeminiKeyModal } from '../components/modals/GeminiKeyModal';
import { ProductBriefModal } from '../components/modals/ProductBriefModal';
import { useAuthStore } from '../auth/authStore';
import { getUserInitials } from '../auth/returnTo';
import { slugify, useOrgStore } from '../org/orgStore';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../store/useStitchStore';
import type { ViewMode } from '../types/repostitch';

export function WorkspacePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isEmbed = searchParams.get('embed') === '1';
  const saveIntent = searchParams.get('intent') === 'save';
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const [savedNotice, setSavedNotice] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const autoSavedIntentRef = useRef(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreMenuListRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuListRef = useRef<HTMLDivElement>(null);

  const {
    projectTitle,
    setProjectTitle,
    viewMode,
    setViewMode,
    webContainerStatus,
    webContainerPhase,
    githubUser,
    geminiApiKey,
    openRouterApiKey,
    llmProvider,
    isSynthesizing,
    isGeneratingDesign,
    autoStitch,
    openExportModal,
    openGitHubModal,
    openGeminiModal,
    openBriefModal,
    hydrateGitHubSession,
    bootWebContainer,
    ensureWorkspaceInitialized,
    persistWorkspaceSnapshot,
    restoreFromShareHashOrStorage,
  } = useStitchStore(
    useShallow((s) => ({
      projectTitle: s.projectTitle,
      setProjectTitle: s.setProjectTitle,
      viewMode: s.viewMode,
      setViewMode: s.setViewMode,
      webContainerStatus: s.webContainerStatus,
      webContainerPhase: s.webContainerPhase,
      githubUser: s.githubUser,
      geminiApiKey: s.geminiApiKey,
      openRouterApiKey: s.openRouterApiKey,
      llmProvider: s.llmProvider,
      isSynthesizing: s.isSynthesizing,
      isGeneratingDesign: s.isGeneratingDesign,
      autoStitch: s.autoStitch,
      openExportModal: s.openExportModal,
      openGitHubModal: s.openGitHubModal,
      openGeminiModal: s.openGeminiModal,
      openBriefModal: s.openBriefModal,
      hydrateGitHubSession: s.hydrateGitHubSession,
      bootWebContainer: s.bootWebContainer,
      ensureWorkspaceInitialized: s.ensureWorkspaceInitialized,
      persistWorkspaceSnapshot: s.persistWorkspaceSnapshot,
      restoreFromShareHashOrStorage: s.restoreFromShareHashOrStorage,
    }))
  );

  const hasActiveAiKey =
    llmProvider === 'openrouter' ? Boolean(openRouterApiKey) : Boolean(geminiApiKey);

  useEffect(() => {
    let active = true;
    void hydrateGitHubSession();
    void restoreFromShareHashOrStorage()
      .then((restored) => {
        if (!restored) {
          return ensureWorkspaceInitialized();
        }
      })
      .finally(() => {
        if (active) {
          setWorkspaceReady(true);
        }
      });
    void bootWebContainer();
    return () => {
      active = false;
    };
  }, [
    hydrateGitHubSession,
    restoreFromShareHashOrStorage,
    ensureWorkspaceInitialized,
    bootWebContainer,
  ]);

  useEffect(() => {
    if (isEmbed) {
      setViewMode('preview');
    }
  }, [isEmbed, setViewMode]);

  useEffect(() => {
    if (!moreMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMoreMenuOpen(false);
        moreButtonRef.current?.focus();
      }
    };

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setMoreMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    mediaQuery.addEventListener('change', handleMediaChange);

    const firstItem = moreMenuListRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      mediaQuery.removeEventListener('change', handleMediaChange);
    };
  }, [moreMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAccountMenuOpen(false);
        accountButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    const firstItem = accountMenuListRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const handleAccountMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      accountMenuListRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const runAccountAction = (action: () => void) => {
    setAccountMenuOpen(false);
    action();
  };

  const handleMoreMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      moreMenuListRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const runMoreAction = (action: () => void) => {
    setMoreMenuOpen(false);
    moreButtonRef.current?.focus();
    action();
  };

  const handleSaveToDashboard = useCallback(() => {
    const stitchState = useStitchStore.getState();
    const orgState = useOrgStore.getState();
    const slugs = stitchState.workspaceRepos.map((r) => r.slug);
    const targetSlug = slugify(stitchState.projectTitle);
    const existing = orgState.projects.find((p) => p.slug === targetSlug);
    if (existing) {
      orgState.updateProject(existing.id, {
        name: stitchState.projectTitle,
        description: stitchState.productBlueprint.tagline,
        repoSlugs: slugs,
        repos: slugs.length,
        presetId: stitchState.designPresetId,
        status: 'live',
      });
    } else {
      orgState.addProject({
        name: stitchState.projectTitle,
        description: stitchState.productBlueprint.tagline,
        repoSlugs: slugs,
        presetId: stitchState.designPresetId,
        status: 'live',
      });
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  }, []);

  const handleSaveAction = () => {
    if (user) {
      handleSaveToDashboard();
      return;
    }
    persistWorkspaceSnapshot();
    navigate('/signup?returnTo=/workspace&intent=save');
  };

  const navigateWithWorkspaceSnapshot = (path: string) => {
    persistWorkspaceSnapshot();
    navigate(path);
  };

  useEffect(() => {
    if (!saveIntent) {
      autoSavedIntentRef.current = false;
      return;
    }
    if (!workspaceReady || !user || autoSavedIntentRef.current) return;
    autoSavedIntentRef.current = true;
    handleSaveToDashboard();
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('intent');
    setSearchParams(nextParams, { replace: true });
  }, [workspaceReady, user, saveIntent, handleSaveToDashboard, searchParams, setSearchParams]);

  const viewTabs: { key: ViewMode; label: string }[] = [
    { key: 'canvas', label: 'Canvas' },
    { key: 'split', label: 'Split View' },
    { key: 'preview', label: 'Full Preview' },
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-background text-on-background">
      <SkipLink />
      <h1 className="sr-only">Stitch canvas</h1>
      {/* Top Toolbar (two-row on mobile/tablet, 48px single-row on desktop >= 1024px) */}
      <header className="shrink-0 border-b border-outline bg-surface/85 backdrop-blur-md px-3 py-2.5 lg:px-gutter-md lg:py-0 lg:h-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-gutter-md z-30">
        {/* Row 1 on mobile/tablet; flattened into header flex row on lg+ */}
        <div className="flex items-center justify-between gap-2 min-w-0 lg:contents">
          {/* Left: App Logo, Editable Project Title, Browser Runtime Badge */}
          <div className="flex items-center gap-2 lg:gap-gutter-sm min-w-0 flex-1 lg:flex-initial lg:order-1">
            <Link
              to="/"
              aria-label="RepoStitch Home"
              className="w-9 h-9 lg:w-7 lg:h-7 rounded bg-surface border border-outline-strong flex items-center justify-center shrink-0 hover:border-primary transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RepoStitchLogo size={16} />
            </Link>

            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              aria-label="Project title"
              className="bg-transparent border border-transparent hover:border-outline focus:border-primary focus:bg-surface rounded px-1.5 lg:px-2 py-1 min-h-[36px] lg:min-h-0 font-label text-[13px] lg:text-label-lg text-on-background focus:outline-none focus:ring-0 flex-1 min-w-0 w-full lg:flex-initial lg:w-32 xl:w-44 2xl:w-48 truncate"
            />

            <span
              role="status"
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface border border-outline font-mono text-mono-sm text-on-surface shrink-0"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  webContainerStatus === 'booting'
                    ? 'bg-warning animate-pulse'
                    : webContainerStatus === 'error'
                      ? 'bg-error'
                      : 'bg-success'
                }`}
                aria-hidden="true"
              />
              <span>
                Sandbox:{' '}
                {webContainerPhase === 'installing'
                  ? 'Installing'
                  : webContainerPhase === 'stitching'
                    ? 'Stitching'
                    : webContainerStatus === 'booting'
                      ? 'Booting'
                      : webContainerStatus === 'error'
                        ? 'Instant Mode'
                        : 'Ready'}
              </span>
            </span>
          </div>

          {/* Right: Primary Auto-Stitch CTA, Desktop Secondary Actions, Mobile More Overflow Menu */}
          <div className="flex items-center gap-1.5 xl:gap-gutter-sm shrink-0 lg:order-3">
            <button
              type="button"
              onClick={openGeminiModal}
              title="Configure Gemini or OpenRouter (Nemotron) API Key"
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 py-1.5 rounded bg-surface text-on-surface border border-outline font-mono text-mono-sm transition-colors duration-state-change ease-state-change hover:border-primary hover:bg-surface-elevated whitespace-nowrap"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'}`}
                aria-hidden="true"
              />
              <span>{llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}</span>
            </button>

            <button
              type="button"
              onClick={openBriefModal}
              title="Define Product Goal, Screens & Model Brief"
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 py-1.5 rounded bg-surface text-secondary border border-outline font-mono text-mono-sm transition-colors duration-state-change ease-state-change hover:border-secondary hover:bg-surface-elevated whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                tune
              </span>
              <span>Brief</span>
            </button>

            <button
              type="button"
              disabled={isSynthesizing || isGeneratingDesign}
              onClick={() => void autoStitch()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] lg:min-h-0 px-2.5 xl:px-3 py-1.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-[12px] lg:text-label-md whitespace-nowrap transition-opacity duration-state-change ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary shadow-[0_0_18px_rgba(139,92,246,0.4)] disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                auto_awesome
              </span>
              <span>
                {isSynthesizing || isGeneratingDesign ? (
                  'Designing...'
                ) : (
                  <>
                    Auto-Stitch<span className="sr-only sm:not-sr-only"> UI</span>
                  </>
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveAction}
              title={
                user
                  ? 'Save stitch to your Dashboard projects'
                  : 'Create a free account to save this stitch to your Dashboard'
              }
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md whitespace-nowrap transition-colors duration-state-change ease-state-change hover:border-secondary hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
            >
              <span className="material-symbols-outlined text-[15px] text-secondary" aria-hidden="true">
                {savedNotice ? 'check' : 'bookmark_add'}
              </span>
              <span>{savedNotice ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={openExportModal}
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md whitespace-nowrap transition-colors duration-state-change ease-state-change hover:border-outline-strong hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[16px] text-on-surface-muted" aria-hidden="true">
                ios_share
              </span>
              <span>Share / Export</span>
            </button>

            <button
              type="button"
              onClick={openGitHubModal}
              aria-label={githubUser ? `GitHub: @${githubUser.login}` : 'Connect GitHub'}
              title={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub PAT'}
              className="hidden lg:flex w-7 h-7 rounded-full bg-surface-elevated border border-outline-strong items-center justify-center text-on-surface hover:border-primary transition-colors duration-state-change ease-state-change overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
            >
              {githubUser ? (
                <img
                  src={githubUser.avatarUrl}
                  alt={githubUser.login}
                  className="w-full h-full object-cover"
                />
              ) : (
                <GitHubIcon className="w-3.5 h-3.5 text-on-surface-muted" />
              )}
            </button>

            {/* Desktop Account / Auth Menu */}
            <div className="hidden lg:block relative" ref={accountMenuRef}>
              {user ? (
                <button
                  ref={accountButtonRef}
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  aria-label={`Account menu for ${user.name}`}
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-controls="workspace-account-menu"
                  title={`${user.name} (${user.email})`}
                  className="w-7 h-7 rounded-full bg-gradient-to-br from-primary to-secondary border border-outline-strong flex items-center justify-center font-label text-[11px] text-on-primary hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary overflow-hidden"
                >
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
                  ) : (
                    getUserInitials(user.name)
                  )}
                </button>
              ) : (
                <button
                  ref={accountButtonRef}
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  aria-label="Account and signup menu"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-controls="workspace-account-menu"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-surface-elevated text-on-surface border border-primary/50 font-label text-label-md whitespace-nowrap hover:border-primary hover:bg-primary-soft/40 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span>Sign up</span>
                  <span className="material-symbols-outlined text-[15px] text-on-surface-muted" aria-hidden="true">
                    expand_more
                  </span>
                </button>
              )}

              {accountMenuOpen && (
                <div
                  id="workspace-account-menu"
                  ref={accountMenuListRef}
                  role="menu"
                  aria-label={user ? 'Account options' : 'Sign up and account options'}
                  onKeyDown={handleAccountMenuKeyDown}
                  className="absolute right-0 mt-2 w-56 rounded-md bg-surface border border-outline-strong shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-1.5 z-50 flex flex-col gap-0.5"
                >
                  {user ? (
                    <>
                      <div className="px-2.5 py-2 border-b border-outline mb-1">
                        <div className="font-label text-label-md text-on-surface truncate">{user.name}</div>
                        <div className="font-mono text-[11px] text-on-surface-muted truncate">{user.email}</div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(() => navigate('/dashboard'))}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="material-symbols-outlined text-[16px] text-on-surface-muted" aria-hidden="true">
                          dashboard
                        </span>
                        <span>Dashboard</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(() => navigate('/pricing'))}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">
                          payments
                        </span>
                        <span>Pricing &amp; Plans</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(openGitHubModal)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <GitHubIcon className="w-4 h-4 text-on-surface-muted shrink-0" />
                        <span className="truncate">
                          {githubUser ? `GitHub (@${githubUser.login})` : 'Connect GitHub'}
                        </span>
                      </button>
                      <div className="my-1 border-t border-outline" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(() => signOut())}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-error hover:bg-error/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          logout
                        </span>
                        <span>Sign out</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          runAccountAction(() =>
                            navigateWithWorkspaceSnapshot('/signup?returnTo=/workspace')
                          )
                        }
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-primary bg-primary hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          person_add
                        </span>
                        <span>Sign up free</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          runAccountAction(() =>
                            navigateWithWorkspaceSnapshot('/login?returnTo=/workspace')
                          )
                        }
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="material-symbols-outlined text-[16px] text-on-surface-muted" aria-hidden="true">
                          login
                        </span>
                        <span>Sign in</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(() => navigate('/pricing'))}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">
                          payments
                        </span>
                        <span>Pricing &amp; Plans</span>
                      </button>
                      <div className="my-1 border-t border-outline" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAccountAction(openGitHubModal)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <GitHubIcon className="w-4 h-4 text-on-surface-muted shrink-0" />
                        <span className="truncate">
                          {githubUser ? `GitHub (@${githubUser.login})` : 'Connect GitHub'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Mobile/Tablet Overflow Menu */}
            <div className="relative lg:hidden" ref={moreMenuRef}>
              <button
                ref={moreButtonRef}
                type="button"
                onClick={() => setMoreMenuOpen((open) => !open)}
                aria-label="More workspace actions"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                aria-controls="workspace-more-menu"
                title="More workspace actions"
                className="w-9 h-9 shrink-0 rounded bg-surface-muted hover:bg-surface-elevated border border-outline-strong flex items-center justify-center text-on-surface-muted hover:text-on-surface transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="5" r="1.75" />
                  <circle cx="12" cy="12" r="1.75" />
                  <circle cx="12" cy="19" r="1.75" />
                </svg>
              </button>

              {moreMenuOpen && (
                <div
                  id="workspace-more-menu"
                  ref={moreMenuListRef}
                  role="menu"
                  aria-label="Workspace actions"
                  onKeyDown={handleMoreMenuKeyDown}
                  className="absolute right-0 mt-2 w-60 rounded-md bg-surface border border-outline-strong shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-1.5 z-50 flex flex-col gap-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMoreAction(openGeminiModal)}
                    className="w-full min-h-[36px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted shrink-0">
                      {hasActiveAiKey ? 'Active' : 'API Key'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMoreAction(openBriefModal)}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                      tune
                    </span>
                    <span>Brief</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMoreAction(handleSaveAction)}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                      {savedNotice ? 'check' : 'bookmark_add'}
                    </span>
                    <span>{savedNotice ? 'Saved' : 'Save'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMoreAction(openExportModal)}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px] text-on-surface-muted shrink-0" aria-hidden="true">
                      ios_share
                    </span>
                    <span>Share / Export</span>
                  </button>

                  <div className="my-1 border-t border-outline" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runMoreAction(openGitHubModal)}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    {githubUser ? (
                      <img
                        src={githubUser.avatarUrl}
                        alt=""
                        className="w-4 h-4 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <GitHubIcon className="w-4 h-4 text-on-surface-muted shrink-0" />
                    )}
                    <span className="truncate">
                      {githubUser ? `GitHub (@${githubUser.login})` : 'Connect GitHub'}
                    </span>
                  </button>

                  <div className="my-1 border-t border-outline" role="separator" />

                  {user ? (
                    <>
                      <div className="px-2.5 py-1.5">
                        <div className="font-label text-label-sm text-on-surface truncate">{user.name}</div>
                        <div className="font-mono text-[11px] text-on-surface-muted truncate">{user.email}</div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runMoreAction(() => navigate('/dashboard'))}
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] text-on-surface-muted shrink-0" aria-hidden="true">
                          dashboard
                        </span>
                        <span>Dashboard</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runMoreAction(() => navigate('/pricing'))}
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                          payments
                        </span>
                        <span>Pricing &amp; Plans</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runMoreAction(() => signOut())}
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-error hover:bg-error/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                          logout
                        </span>
                        <span>Sign out</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          runMoreAction(() =>
                            navigateWithWorkspaceSnapshot('/signup?returnTo=/workspace')
                          )
                        }
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-primary bg-primary hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-opacity"
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                          person_add
                        </span>
                        <span>Sign up free</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() =>
                          runMoreAction(() =>
                            navigateWithWorkspaceSnapshot('/login?returnTo=/workspace')
                          )
                        }
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] text-on-surface-muted shrink-0" aria-hidden="true">
                          login
                        </span>
                        <span>Sign in</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runMoreAction(() => navigate('/pricing'))}
                        className="w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-2 rounded text-left font-label text-label-md text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] text-secondary shrink-0" aria-hidden="true">
                          payments
                        </span>
                        <span>Pricing &amp; Plans</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2 on mobile/tablet; centered in single-row header on lg+ */}
        <div
          role="tablist"
          aria-label="Workspace view mode"
          className="w-full grid grid-cols-3 lg:w-auto lg:flex lg:items-center p-0.5 rounded bg-surface-muted lg:bg-surface border border-outline shrink-0 lg:order-2"
        >
          {viewTabs.map((tab) => {
            const active = viewMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(tab.key)}
                className={`min-h-[36px] lg:min-h-0 px-2.5 py-1.5 lg:py-1 rounded-sm font-label text-[12px] lg:text-label-md text-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong shadow-sm'
                    : 'text-on-surface-muted hover:text-on-surface border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col lg:flex-row min-h-0 focus:outline-none">
        {viewMode !== 'preview' && <RepoLibrarySidebar />}

        {viewMode !== 'preview' && (
          <section
            id="pane-canvas"
            aria-label="Interactive Node Canvas"
            className="flex-[50] min-w-0 lg:h-full relative bg-background border-b lg:border-b-0 lg:border-r border-outline flex flex-col justify-between overflow-hidden"
          >
            <StitchCanvas />
          </section>
        )}

        {viewMode !== 'canvas' && <LivePreviewPane />}
      </main>

      {/* Modals */}
      <InspectorModal />
      <ExportShareModal />
      <ConnectGitHubModal />
      <ImportSheetModal />
      <GeminiKeyModal />
      <ProductBriefModal />
    </div>
  );
}
