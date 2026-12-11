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
      {/* Top Toolbar (48px height) */}
      <header className="h-12 shrink-0 border-b border-outline bg-surface/85 backdrop-blur-md px-gutter-md flex items-center justify-between gap-gutter-md z-30">
        {/* Left: App Logo, Editable Project Title, Browser Runtime Badge */}
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Link
            to="/"
            aria-label="RepoStitch Home"
            className="w-7 h-7 rounded bg-surface border border-outline-strong flex items-center justify-center shrink-0 hover:border-primary transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RepoStitchLogo size={16} />
          </Link>

          <BareInput
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            aria-label="Project title"
            placeholder="Untitled stitch"
            className="min-w-0 w-44 sm:w-48 flex-none border border-transparent hover:border-outline focus:border-primary focus:bg-surface rounded px-2 py-1 font-label text-label-lg text-on-background truncate"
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

        {/* Center: View Mode Segmented Control */}
        <Tabs<ViewMode>
          aria-label="Workspace view mode"
          value={viewMode}
          onChange={setViewMode}
          options={viewTabs}
          className="shrink-0"
        />

        {/* Right: AI Provider Key, Product Brief, Auto-Stitch UI, Share / Export, GitHub Avatar */}
        <div className="flex items-center gap-gutter-sm shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openGeminiModal}
            title="Configure Gemini or OpenRouter (Nemotron) API Key"
            startIcon={<StatusDot tone={hasActiveAiKey ? 'success' : 'neutral'} className="w-1.5 h-1.5" />}
            className="px-2.5 font-mono text-mono-sm"
          >
            <span className="hidden md:inline">
              {llmProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'}
            </span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={openBriefModal}
            title="Define Product Goal, Screens & Model Brief"
            startIcon={<Icon name="sliders" className="w-3.5 h-3.5 text-secondary" />}
            className="px-2.5 font-mono text-mono-sm text-secondary"
          >
            <span className="hidden md:inline">Brief</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isSynthesizing || isGeneratingDesign}
            onClick={() => void autoStitch()}
            startIcon={<Icon name="sparkles" className="w-3.5 h-3.5" />}
          >
            <span className="hidden sm:inline">
              {isSynthesizing || isGeneratingDesign ? 'Designing...' : 'Auto-Stitch UI'}
            </span>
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
              className="hidden sm:inline-flex px-2.5"
            >
              <span className="hidden lg:inline">{savedNotice ? 'Saved' : 'Save'}</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openExportModal}
            startIcon={<Icon name="share" className="w-3.5 h-3.5 text-on-surface-muted" />}
          >
            <span className="hidden sm:inline">Share / Export</span>
          </Button>

          <IconButton
            type="button"
            variant="outline"
            size="sm"
            onClick={openGitHubModal}
            aria-label={githubUser ? `GitHub: @${githubUser.login}` : 'Connect GitHub'}
            title={githubUser ? `Connected as @${githubUser.login}` : 'Connect GitHub PAT'}
            className="w-7 h-7 rounded-full overflow-hidden font-mono text-mono-sm"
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
        </div>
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
