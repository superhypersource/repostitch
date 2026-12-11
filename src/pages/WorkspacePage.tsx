import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RepoStitchLogo } from '../components/Logo';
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

export function WorkspacePage() {
  const [searchParams] = useSearchParams();
  const isEmbed = searchParams.get('embed') === '1';
  const user = useAuthStore((s) => s.user);
  const { projects, createProject, updateProject } = useOrgStore();
  const [savedNotice, setSavedNotice] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);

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
      setLimitError(null);
    } else {
      const result = createProject({
        name: projectTitle,
        description: productBlueprint.tagline,
        repoSlugs: slugs,
        presetId: designPresetId,
        status: 'live',
      });
      if (!result.ok) {
        setLimitError(result.error);
        return;
      }
      setLimitError(null);
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const viewTabs: { key: ViewMode; label: string }[] = [
    { key: 'canvas', label: 'Canvas' },
    { key: 'split', label: 'Split View' },
    { key: 'preview', label: 'Full Preview' },
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-background text-on-background">
      <SkipLink />
      <h1 className="sr-only">Stitch canvas</h1>
      {/* Top Toolbar (48px height) */}
      <header className="h-12 shrink-0 border-b border-outline bg-surface/85 backdrop-blur-md px-gutter-md flex items-center justify-between gap-gutter-md z-30">
        {/* Left: App Logo, Editable Project Title, Browser Runtime Badge */}
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Link
            to="/"
            aria-label="RepoStitch Home"
            className="w-7 h-7 rounded bg-surface border border-outline-strong flex items-center justify-center shrink-0 hover:border-primary transition-colors duration-state-change ease-state-change"
          >
            <RepoStitchLogo size={16} />
          </Link>

          <input
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            aria-label="Project title"
            className="bg-transparent border border-transparent hover:border-outline focus:border-primary focus:bg-surface rounded px-2 py-1 font-label text-label-lg text-on-background focus:outline-none focus:ring-0 w-44 sm:w-48 truncate"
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

        {/* Center: View Mode Segmented Control */}
        <div
          role="tablist"
          aria-label="Workspace view mode"
          className="flex items-center p-0.5 rounded bg-surface border border-outline shrink-0"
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
                className={`px-2.5 py-1 rounded-sm font-label text-label-md transition-colors duration-state-change ease-state-change ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right: AI Provider Key, Product Brief, Auto-Stitch UI, Share / Export, GitHub Avatar */}
        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={openGeminiModal}
            title="Configure Gemini or OpenRouter (Nemotron) API Key"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-surface text-on-surface border border-outline font-mono text-mono-sm transition-colors duration-state-change ease-state-change hover:border-primary hover:bg-surface-elevated"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${hasActiveAiKey ? 'bg-success' : 'bg-on-surface-muted'}`}
              aria-hidden="true"
            />
            <span className="hidden md:inline">
              {llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}
            </span>
          </button>

          <button
            type="button"
            onClick={openBriefModal}
            title="Define Product Goal, Screens & Model Brief"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-surface text-secondary border border-outline font-mono text-mono-sm transition-colors duration-state-change ease-state-change hover:border-secondary hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              tune
            </span>
            <span className="hidden md:inline">Brief</span>
          </button>

          <button
            type="button"
            disabled={isSynthesizing || isGeneratingDesign}
            onClick={() => void autoStitch()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-md transition-opacity duration-state-change ease-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary shadow-[0_0_18px_rgba(139,92,246,0.4)] disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              auto_awesome
            </span>
            <span className="hidden sm:inline">
              {isSynthesizing || isGeneratingDesign ? 'Designing...' : 'Auto-Stitch UI'}
            </span>
          </button>

          {user && (
            <button
              type="button"
              onClick={handleSaveToDashboard}
              title="Save stitch to your Dashboard projects"
              className="hidden sm:inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-secondary hover:bg-surface-elevated"
            >
              <span className="material-symbols-outlined text-[15px] text-secondary" aria-hidden="true">
                {savedNotice ? 'check' : 'bookmark_add'}
              </span>
              <span className="hidden lg:inline">{savedNotice ? 'Saved' : 'Save'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={openExportModal}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-surface text-on-surface border border-outline font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-outline-strong hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-[16px] text-on-surface-muted" aria-hidden="true">
              ios_share
            </span>
            <span className="hidden sm:inline">Share / Export</span>
          </button>

          <button
            type="button"
            onClick={openGitHubModal}
            aria-label={githubUser ? `GitHub: @${githubUser.login}` : 'Connect GitHub'}
            title={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub PAT'}
            className="w-7 h-7 rounded-full bg-surface-elevated border border-outline-strong flex items-center justify-center font-mono text-mono-sm text-on-surface hover:border-primary transition-colors duration-state-change ease-state-change overflow-hidden"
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
          </button>
        </div>
      </header>

      {limitError && (
        <div
          role="alert"
          className="shrink-0 border-b border-warning/40 bg-warning/10 px-gutter-md py-2 flex flex-wrap items-center justify-between gap-2 text-body-md text-warning"
        >
          <span>{limitError}</span>
          <div className="flex items-center gap-2">
            <Link
              to="/settings?tab=billing"
              className="font-label text-label-md underline hover:opacity-80"
            >
              Upgrade plan
            </Link>
            <button
              type="button"
              onClick={() => setLimitError(null)}
              className="font-mono text-[11px] opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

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
