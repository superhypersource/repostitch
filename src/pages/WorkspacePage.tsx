import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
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
import { slugify, useOrgStore } from '../org/orgStore';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../store/useStitchStore';
import type { ViewMode } from '../types/repostitch';
import {
  Badge,
  BareInput,
  Button,
  Icon,
  IconButton,
  StatusDot,
  Tabs,
} from '../design-system';

export function WorkspacePage() {
  const [searchParams] = useSearchParams();
  const isEmbed = searchParams.get('embed') === '1';
  const user = useAuthStore((s) => s.user);
  const { projects, addProject, updateProject } = useOrgStore();
  const [savedNotice, setSavedNotice] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreMenuListRef = useRef<HTMLDivElement>(null);

  const {
    projectTitle,
    setProjectTitle,
    workspaceRepos,
    designPresetId,
    productBlueprint,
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
    restoreFromShareHashOrStorage,
  } = useStitchStore(
    useShallow((s) => ({
      projectTitle: s.projectTitle,
      setProjectTitle: s.setProjectTitle,
      workspaceRepos: s.workspaceRepos,
      designPresetId: s.designPresetId,
      productBlueprint: s.productBlueprint,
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
      restoreFromShareHashOrStorage: s.restoreFromShareHashOrStorage,
    }))
  );

  const hasActiveAiKey =
    llmProvider === 'openrouter' ? Boolean(openRouterApiKey) : Boolean(geminiApiKey);

  useEffect(() => {
    void hydrateGitHubSession();
    void restoreFromShareHashOrStorage().then((restored) => {
      if (!restored) {
        void ensureWorkspaceInitialized();
      }
    });
    void bootWebContainer();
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

  const handleMoreMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      moreMenuListRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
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

  const handleSaveToDashboard = () => {
    const slugs = workspaceRepos.map((r) => r.slug);
    const targetSlug = slugify(projectTitle);
    const existing = projects.find((p) => p.slug === targetSlug);
    if (existing) {
      updateProject(existing.id, {
        name: projectTitle,
        description: productBlueprint.tagline,
        repoSlugs: slugs,
        repos: slugs.length,
        presetId: designPresetId,
        status: 'live',
      });
    } else {
      addProject({
        name: projectTitle,
        description: productBlueprint.tagline,
        repoSlugs: slugs,
        presetId: designPresetId,
        status: 'live',
      });
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const viewTabs: { value: ViewMode; label: string }[] = [
    { value: 'canvas', label: 'Canvas' },
    { value: 'split', label: 'Split View' },
    { value: 'preview', label: 'Full Preview' },
  ];

  const sandboxTone =
    webContainerStatus === 'booting'
      ? 'warning'
      : webContainerStatus === 'error'
        ? 'error'
        : 'success';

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

            <BareInput
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              aria-label="Project title"
              placeholder="Untitled stitch"
              className="border border-transparent hover:border-outline focus:border-primary focus:bg-surface rounded px-1.5 lg:px-2 py-1 min-h-[36px] lg:min-h-0 font-label text-[13px] lg:text-label-lg text-on-background flex-1 min-w-0 w-full lg:flex-initial lg:w-44 xl:w-48 truncate"
            />

            <Badge
              role="status"
              variant="numeric"
              icon={<StatusDot tone={sandboxTone} pulse={webContainerStatus === 'booting'} />}
              className="hidden xl:inline-flex py-0.5 shrink-0"
            >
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
            </Badge>
          </div>

          {/* Right: Primary Auto-Stitch CTA, Desktop Secondary Actions, Mobile More Overflow Menu */}
          <div className="flex items-center gap-1.5 lg:gap-gutter-sm shrink-0 lg:order-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openGeminiModal}
              title="Configure Gemini or OpenRouter (Nemotron) API Key"
              startIcon={
                <StatusDot tone={hasActiveAiKey ? 'success' : 'neutral'} className="w-1.5 h-1.5" />
              }
              className="hidden lg:inline-flex px-2.5 font-mono text-mono-sm"
            >
              {llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={openBriefModal}
              title="Define Product Goal, Screens & Model Brief"
              startIcon={<Icon name="sliders" className="w-3.5 h-3.5 text-secondary" />}
              className="hidden lg:inline-flex px-2.5 font-mono text-mono-sm text-secondary"
            >
              Brief
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSynthesizing || isGeneratingDesign}
              onClick={() => void autoStitch()}
              startIcon={<Icon name="sparkles" className="w-3.5 h-3.5" />}
              className="min-h-[36px] lg:min-h-0 px-2.5 lg:px-3 text-[12px] lg:text-label-md whitespace-nowrap"
            >
              {isSynthesizing || isGeneratingDesign ? (
                'Designing...'
              ) : (
                <>
                  Auto-Stitch<span className="sr-only sm:not-sr-only"> UI</span>
                </>
              )}
            </Button>

            {user && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSaveToDashboard}
                title="Save stitch to your Dashboard projects"
                startIcon={
                  <Icon
                    name={savedNotice ? 'check' : 'bookmark'}
                    className="w-3.5 h-3.5 text-secondary"
                  />
                }
                className="hidden lg:inline-flex px-2.5"
              >
                {savedNotice ? 'Saved' : 'Save'}
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openExportModal}
              startIcon={<Icon name="share" className="w-3.5 h-3.5 text-on-surface-muted" />}
              className="hidden lg:inline-flex"
            >
              Share / Export
            </Button>

            <IconButton
              type="button"
              variant="outline"
              size="sm"
              onClick={openGitHubModal}
              aria-label={githubUser ? `GitHub: @${githubUser.login}` : 'Connect GitHub'}
              title={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub PAT'}
              className="hidden lg:flex w-7 h-7 rounded-full overflow-hidden font-mono text-mono-sm"
            >
              {githubUser ? (
                <img
                  src={githubUser.avatarUrl}
                  alt={githubUser.login}
                  className="w-full h-full object-cover"
                />
              ) : (
                'AK'
              )}
            </IconButton>

            {/* Mobile/Tablet Overflow Menu */}
            <div className="relative lg:hidden" ref={moreMenuRef}>
              <IconButton
                ref={moreButtonRef}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMoreMenuOpen((open) => !open)}
                aria-label="More workspace actions"
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                aria-controls="workspace-more-menu"
                title="More workspace actions"
                className="w-9 h-9 shrink-0 rounded bg-surface-muted hover:bg-surface-elevated border-outline-strong text-on-surface-muted hover:text-on-surface"
              >
                <Icon name="moreVertical" className="w-4 h-4" />
              </IconButton>

              {moreMenuOpen && (
                <div
                  id="workspace-more-menu"
                  ref={moreMenuListRef}
                  role="menu"
                  aria-label="Workspace actions"
                  onKeyDown={handleMoreMenuKeyDown}
                  className="absolute right-0 mt-2 w-60 rounded-md bg-surface border border-outline-strong shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-1.5 z-50 flex flex-col gap-0.5"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    role="menuitem"
                    onClick={() => runMoreAction(openGeminiModal)}
                    className="w-full min-h-[36px] justify-between gap-2.5 px-2.5 py-2 text-left text-on-surface"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <StatusDot
                        tone={hasActiveAiKey ? 'success' : 'neutral'}
                        className="w-2 h-2 shrink-0"
                      />
                      <span className="truncate">
                        {llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted shrink-0">
                      {hasActiveAiKey ? 'Active' : 'API Key'}
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    role="menuitem"
                    onClick={() => runMoreAction(openBriefModal)}
                    startIcon={<Icon name="sliders" className="w-4 h-4 text-secondary" />}
                    className="w-full min-h-[36px] justify-start gap-2.5 px-2.5 py-2 text-left text-on-surface"
                  >
                    Brief
                  </Button>

                  {user && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      role="menuitem"
                      onClick={() => runMoreAction(handleSaveToDashboard)}
                      startIcon={
                        <Icon
                          name={savedNotice ? 'check' : 'bookmark'}
                          className="w-4 h-4 text-secondary"
                        />
                      }
                      className="w-full min-h-[36px] justify-start gap-2.5 px-2.5 py-2 text-left text-on-surface"
                    >
                      {savedNotice ? 'Saved' : 'Save'}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    role="menuitem"
                    onClick={() => runMoreAction(openExportModal)}
                    startIcon={<Icon name="share" className="w-4 h-4 text-on-surface-muted" />}
                    className="w-full min-h-[36px] justify-start gap-2.5 px-2.5 py-2 text-left text-on-surface"
                  >
                    Share / Export
                  </Button>

                  <div className="my-1 border-t border-outline" role="separator" />

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    role="menuitem"
                    onClick={() => runMoreAction(openGitHubModal)}
                    startIcon={
                      githubUser ? (
                        <img
                          src={githubUser.avatarUrl}
                          alt=""
                          className="w-4 h-4 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <GitHubIcon className="w-4 h-4 text-on-surface-muted shrink-0" />
                      )
                    }
                    className="w-full min-h-[36px] justify-start gap-2.5 px-2.5 py-2 text-left text-on-surface"
                  >
                    {githubUser ? `GitHub (@${githubUser.login})` : 'Connect GitHub'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2 on mobile/tablet; centered in single-row header on lg+ */}
        <Tabs<ViewMode>
          aria-label="Workspace view mode"
          value={viewMode}
          onChange={setViewMode}
          options={viewTabs}
          className="w-full grid grid-cols-3 lg:w-auto lg:flex lg:items-center bg-surface-muted lg:bg-surface shrink-0 lg:order-2"
          tabClassName="min-h-[36px] lg:min-h-0 text-[12px] lg:text-label-md"
        />
      </header>

      {/* Main 3-Pane Workspace */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 flex flex-col lg:flex-row min-h-0 focus:outline-none"
      >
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
