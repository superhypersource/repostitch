import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { buildDesignContract, DESIGN_PRESET_LIST } from '../../services/designPresets';
import {
  injectGuaranteedBaseStyles,
  injectPreviewRuntimeBridge,
} from '../../services/generativeUiEngine';
import { formatProviderModelBadge } from '../../services/llmProvider';
import { buildLiveProjectArchitecture } from '../../services/productSynthesizer';
import {
  buildCombinedArchitectureDossierSummary,
  buildFourZoneArchitecture,
  getOrBuildRepoDossier,
} from '../../services/slashGraphDossier';
import { useShallow } from 'zustand/react/shallow';
import { BareInput, Button, IconButton } from '../../design-system';
import { useStitchStore } from '../../store/useStitchStore';
import type {
  DesignPresetId,
  PreviewDevice,
  PreviewMode,
  SurfaceMode,
} from '../../types/repostitch';

export function LivePreviewPane() {
  const {
    workspaceRepos,
    externalContextUrls,
    previewMode,
    setPreviewMode,
    surfaceMode,
    setSurfaceMode,
    previewDevice,
    setPreviewDevice,
    designPresetId,
    setDesignPreset,
    htmlVersions,
    activeHtmlVersionIndex,
    selectHtmlVersion,
    isGeneratingDesign,
    generateDesign,
    refineDesign,
    cancelActiveAiRun,
    handlePreviewRuntimeError,
    productBlueprint,
    productBrief,
    openBriefModal,
    generateAllSelectedScreens,
    swarmSteps,
    isSynthesizing,
    inventProduct,
    refreshPreview,
    previewRefreshKey,
    appendLog,
    webContainerPhase,
    webContainerUrl,
    webContainerError,
    runStitch,
  } = useStitchStore(
    useShallow((s) => ({
      workspaceRepos: s.workspaceRepos,
      externalContextUrls: s.externalContextUrls,
      previewMode: s.previewMode,
      setPreviewMode: s.setPreviewMode,
      surfaceMode: s.surfaceMode,
      setSurfaceMode: s.setSurfaceMode,
      previewDevice: s.previewDevice,
      setPreviewDevice: s.setPreviewDevice,
      designPresetId: s.designPresetId,
      setDesignPreset: s.setDesignPreset,
      htmlVersions: s.htmlVersions,
      activeHtmlVersionIndex: s.activeHtmlVersionIndex,
      selectHtmlVersion: s.selectHtmlVersion,
      isGeneratingDesign: s.isGeneratingDesign,
      generateDesign: s.generateDesign,
      refineDesign: s.refineDesign,
      cancelActiveAiRun: s.cancelActiveAiRun,
      handlePreviewRuntimeError: s.handlePreviewRuntimeError,
      productBlueprint: s.productBlueprint,
      productBrief: s.productBrief,
      openBriefModal: s.openBriefModal,
      generateAllSelectedScreens: s.generateAllSelectedScreens,
      swarmSteps: s.swarmSteps,
      isSynthesizing: s.isSynthesizing,
      inventProduct: s.inventProduct,
      refreshPreview: s.refreshPreview,
      previewRefreshKey: s.previewRefreshKey,
      appendLog: s.appendLog,
      webContainerPhase: s.webContainerPhase,
      webContainerUrl: s.webContainerUrl,
      webContainerError: s.webContainerError,
      runStitch: s.runStitch,
    }))
  );

  const [blueprintExpanded, setBlueprintExpanded] = useState(false);
  const [isContractOpen, setIsContractOpen] = useState(false);
  const [isDossierOpen, setIsDossierOpen] = useState(false);
  const [isArchitectureOpen, setIsArchitectureOpen] = useState(false);
  const [copiedContract, setCopiedContract] = useState(false);
  const [copiedDossier, setCopiedDossier] = useState(false);
  const [copiedArchitecture, setCopiedArchitecture] = useState(false);
  const [refinePrompt, setRefinePrompt] = useState('');
  const [swarmReplayActive, setSwarmReplayActive] = useState(false);
  const [replayStep, setReplayStep] = useState(0);

  const designContract = useMemo(
    () => buildDesignContract(designPresetId, workspaceRepos),
    [designPresetId, workspaceRepos]
  );

  const fourZoneArchitecture = useMemo(
    () =>
      productBlueprint.fourZoneArchitecture ??
      buildFourZoneArchitecture(workspaceRepos, externalContextUrls),
    [productBlueprint.fourZoneArchitecture, workspaceRepos, externalContextUrls]
  );

  const repoDossiers = useMemo(
    () => workspaceRepos.map((repo) => ({ repo, dossier: getOrBuildRepoDossier(repo) })),
    [workspaceRepos]
  );

  const combinedDossierSummary = useMemo(
    () =>
      productBlueprint.combinedDossierSummary ??
      buildCombinedArchitectureDossierSummary(workspaceRepos, externalContextUrls),
    [productBlueprint.combinedDossierSummary, workspaceRepos, externalContextUrls]
  );

  const liveProjectArchitecture = useMemo(
    () =>
      productBlueprint.liveProjectArchitecture ??
      buildLiveProjectArchitecture(productBlueprint.productName, workspaceRepos),
    [productBlueprint.liveProjectArchitecture, productBlueprint.productName, workspaceRepos]
  );

  const currentVersions = htmlVersions[surfaceMode] ?? [];
  const activeIdx = Math.min(
    activeHtmlVersionIndex[surfaceMode] ?? 0,
    Math.max(0, currentVersions.length - 1)
  );
  const activeVersion = currentVersions[activeIdx];
  const totalRetakes =
    (productBlueprint.retakeCount ?? 0) + (activeVersion?.retakeCount ?? 0);

  const activeSwarmLog = useMemo(() => {
    const merged = [
      ...(swarmSteps.length > 0 ? swarmSteps : productBlueprint.swarmLog ?? []),
      ...(activeVersion?.swarmLog ?? []),
    ];
    const seen = new Set<string>();
    return merged.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  }, [swarmSteps, productBlueprint.swarmLog, activeVersion?.swarmLog]);

  const handleCopyContract = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(designContract, null, 2));
    } catch {
      // ignore
    }
    setCopiedContract(true);
    setTimeout(() => setCopiedContract(false), 1600);
  };

  const handleCopyDossier = async () => {
    try {
      await navigator.clipboard.writeText(combinedDossierSummary);
    } catch {
      // ignore
    }
    setCopiedDossier(true);
    setTimeout(() => setCopiedDossier(false), 1600);
  };

  const handleCopyArchitecture = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(liveProjectArchitecture, null, 2));
    } catch {
      // ignore
    }
    setCopiedArchitecture(true);
    setTimeout(() => setCopiedArchitecture(false), 1600);
  };

  useEffect(() => {
    const validSurfaces = new Set<SurfaceMode>([
      'landing',
      'dashboard',
      'mobile',
      'onboarding',
      'pricing',
    ]);
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        surface?: SurfaceMode;
        source?: 'iframe' | 'webcontainer';
        message?: string;
        stack?: string;
        componentTitle?: string;
        repoSlug?: string;
      } | null;
      if (data?.type === 'repostitch:navigate' && data.surface && validSurfaces.has(data.surface)) {
        setSurfaceMode(data.surface);
        return;
      }
      if (data?.type === 'repostitch:runtime-error' && typeof data.message === 'string') {
        void handlePreviewRuntimeError({
          message: data.message,
          stack: typeof data.stack === 'string' ? data.stack : undefined,
          source: data.source === 'webcontainer' ? 'webcontainer' : 'iframe',
          componentTitle: typeof data.componentTitle === 'string' ? data.componentTitle : undefined,
          repoSlug: typeof data.repoSlug === 'string' ? data.repoSlug : undefined,
          surface: data.surface && validSurfaces.has(data.surface) ? data.surface : surfaceMode,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [setSurfaceMode, handlePreviewRuntimeError, surfaceMode]);

  const startSwarmReplay = () => {
    setPreviewMode('stitch');
    setReplayStep(0);
    setSwarmReplayActive(true);
  };

  const clampedReplayIndex =
    activeSwarmLog.length > 0
      ? Math.min(Math.max(0, replayStep), activeSwarmLog.length - 1)
      : 0;
  const currentReplayStep = activeSwarmLog[clampedReplayIndex] ?? null;

  const rawHtml = activeVersion?.html ?? '';
  const activeHtml = useMemo(
    () =>
      rawHtml
        ? injectPreviewRuntimeBridge(
            injectGuaranteedBaseStyles(rawHtml, activeVersion?.presetId ?? designPresetId, workspaceRepos),
            surfaceMode
          )
        : '',
    [rawHtml, activeVersion?.presetId, designPresetId, workspaceRepos, surfaceMode]
  );

  const handleRefineSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!refinePrompt.trim() || isGeneratingDesign) return;
    const text = refinePrompt;
    setRefinePrompt('');
    await refineDesign(text);
  };

  const handleDownloadHtml = () => {
    if (!activeHtml) return;
    const slug =
      productBlueprint.productName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'repostitch-design';
    const blob = new Blob([activeHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-${surfaceMode}-${activeVersion?.versionLabel || 'v1'}.html`;
    a.click();
    URL.revokeObjectURL(url);
    appendLog('success', `✓ Downloaded ${slug}-${surfaceMode}.html`);
  };

  const deviceWidthClass =
    previewDevice === 'mobile'
      ? 'max-w-[360px] mx-auto w-full'
      : previewDevice === 'tablet'
        ? 'max-w-[520px] mx-auto w-full'
        : 'w-full';

  const devices: { key: PreviewDevice; icon: string; label: string }[] = [
    { key: 'desktop', icon: 'desktop_windows', label: 'Desktop preview' },
    { key: 'tablet', icon: 'tablet_mac', label: 'Tablet preview' },
    { key: 'mobile', icon: 'smartphone', label: 'Mobile preview' },
  ];

  const previewModes: { key: PreviewMode; label: string }[] = [
    { key: 'stitch', label: 'AI Stitch Design' },
    { key: 'webcontainer', label: 'WebContainer Live' },
  ];

  const allSurfaces: { key: SurfaceMode; label: string; icon: string }[] = [
    { key: 'landing', label: 'Landing Page', icon: 'web' },
    { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { key: 'mobile', label: 'Mobile App', icon: 'smartphone' },
    { key: 'onboarding', label: 'Onboarding', icon: 'verified_user' },
    { key: 'pricing', label: 'Pricing', icon: 'payments' },
  ];

  const surfaces = allSurfaces.filter(
    (s) =>
      s.key === 'landing' ||
      s.key === 'dashboard' ||
      s.key === 'mobile' ||
      s.key === surfaceMode ||
      productBrief.selectedScreens.includes(s.key)
  );

  const phaseLabel: Record<string, string> = {
    idle: 'Waiting for Run Stitch...',
    booting: 'Booting WebContainer kernel...',
    installing: 'Running npm install inside browser...',
    stitching: 'Fetching GitHub modules & generating 3-surface App.tsx...',
    ready: 'WebContainer Vite server active',
    error: 'WebContainer unavailable',
  };

  return (
    <section
      id="pane-preview"
      aria-label="Live Frontend Preview"
      className="flex-[45] min-w-0 lg:h-full lg:overflow-hidden bg-surface-muted flex flex-col justify-between"
    >
      {/* Top Preview Frame Header */}
      <div className="h-11 px-3 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded bg-surface-muted border border-outline shrink-0">
          {devices.map((dev) => {
            const active = previewDevice === dev.key;
            return (
              <IconButton
                key={dev.key}
                type="button"
                variant="ghost"
                size="sm"
                aria-label={dev.label}
                aria-pressed={active}
                onClick={() => setPreviewDevice(dev.key)}
                className={`w-6 h-6 rounded-sm ${
                  active
                    ? 'bg-surface-elevated text-on-surface'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {dev.icon}
                </span>
              </IconButton>
            );
          })}
        </div>

        {/* Mode Toggle: AI Stitch Design vs WebContainer Live */}
        <div
          role="tablist"
          aria-label="Preview runtime mode"
          className="flex items-center p-0.5 rounded bg-surface-muted border border-outline min-w-0"
        >
          {previewModes.map((m) => {
            const active = previewMode === m.key;
            return (
              <Button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={active}
                variant="ghost"
                size="sm"
                onClick={() => setPreviewMode(m.key)}
                startIcon={
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      m.key === 'stitch'
                        ? isGeneratingDesign
                          ? 'bg-warning animate-pulse'
                          : 'bg-primary'
                        : webContainerUrl
                          ? 'bg-success'
                          : 'bg-secondary'
                    }`}
                    aria-hidden="true"
                  />
                }
                className={`px-2 py-0.5 rounded-sm font-mono text-[11px] min-w-0 ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                    : 'text-on-surface-muted hover:text-on-surface border border-transparent'
                }`}
              >
                {m.label}
              </Button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            title="Download active HTML"
            aria-label="Download generated HTML"
            onClick={handleDownloadHtml}
            className="w-7 h-7 rounded-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              download
            </span>
          </IconButton>
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Refresh preview"
            onClick={() => {
              refreshPreview();
              appendLog('info', '[preview] Refreshed preview frame');
            }}
            className="w-7 h-7 rounded-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              refresh
            </span>
          </IconButton>
          {webContainerUrl && (
            <a
              href={webContainerUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Open WebContainer preview in New Tab"
              className="p-1 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                open_in_new
              </span>
            </a>
          )}
        </div>
      </div>

      {/* 3-Surface Switcher + Design System Preset + Version History */}
      <div className="px-3 py-1.5 border-b border-outline bg-surface-muted flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="Product surface switcher"
          className="flex flex-wrap items-center gap-1 p-0.5 rounded bg-surface border border-outline"
        >
          {surfaces.map((s) => {
            const active = surfaceMode === s.key;
            return (
              <Button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={active}
                variant="ghost"
                size="sm"
                onClick={() => setSurfaceMode(s.key)}
                startIcon={
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    {s.icon}
                  </span>
                }
                className={`px-2 py-1 rounded-sm text-[11px] ${
                  active
                    ? 'bg-primary-soft text-on-primary-soft border border-primary/50 hover:bg-primary-soft hover:text-on-primary-soft'
                    : 'text-on-surface-muted hover:text-on-surface border border-transparent'
                }`}
              >
                {s.label}
              </Button>
            );
          })}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={openBriefModal}
            title="Edit Product Goal, Target Audience & Screen Toggles"
            className="px-2 py-1 rounded-sm font-mono text-[10px] text-secondary hover:text-secondary hover:bg-surface-elevated"
          >
            + Screens / Brief
          </Button>
        </div>

        {/* Design System Preset Selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Select Design System Preset"
            value={designPresetId}
            onChange={(e) => void setDesignPreset(e.target.value as DesignPresetId)}
            className="px-2 py-1 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          >
            {DESIGN_PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setIsContractOpen((v) => !v);
              setIsDossierOpen(false);
              setIsArchitectureOpen(false);
            }}
            aria-expanded={isContractOpen}
            title="Inspect OpenDesign System Contract"
            startIcon={
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                palette
              </span>
            }
            className={`px-2 py-1 font-mono text-[11px] ${
              isContractOpen
                ? 'bg-primary-soft border-primary/50 text-on-primary-soft hover:bg-primary-soft'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            Contract
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsDossierOpen((v) => !v);
              setIsContractOpen(false);
              setIsArchitectureOpen(false);
            }}
            aria-expanded={isDossierOpen}
            title="Inspect 4-Zone Architecture & Dense Repo Dossier"
            startIcon={
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                account_tree
              </span>
            }
            className={`px-2 py-1 font-mono text-[11px] ${
              isDossierOpen
                ? 'bg-secondary/15 border-secondary/60 text-secondary hover:bg-secondary/20'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            4-Zone
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setIsArchitectureOpen((v) => !v);
              setIsContractOpen(false);
              setIsDossierOpen(false);
            }}
            aria-expanded={isArchitectureOpen}
            title="Inspect Live Project File Tree, Repo Wiring & Shipping Checklist"
            startIcon={
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                folder_code
              </span>
            }
            className={`px-2 py-1 font-mono text-[11px] ${
              isArchitectureOpen
                ? 'bg-success/15 border-success/60 text-success hover:bg-success/20'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            Arch / Ship
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isGeneratingDesign || isSynthesizing}
            onClick={() => void generateDesign()}
            title="Generate bespoke interactive UI for current surface"
            startIcon={
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                auto_fix_high
              </span>
            }
            className="px-2 py-1 bg-surface border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary"
          >
            {isGeneratingDesign ? 'Designing...' : 'Generate Design'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isGeneratingDesign || isSynthesizing}
            onClick={() => void generateAllSelectedScreens()}
            title={`Build all ${productBrief.selectedScreens.length} screens from Product Brief`}
            className="px-2 py-1 bg-primary/15 border-primary/50 font-mono text-[11px] text-on-primary-soft hover:bg-primary/25"
          >
            Build All ({productBrief.selectedScreens.length})
          </Button>
        </div>
      </div>

      {/* Collapsible Product Blueprint Banner + Version Switcher */}
      <div className="border-b border-outline bg-surface/80 shrink-0">
        <div className="px-3 py-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setBlueprintExpanded((v) => !v)}
            aria-expanded={blueprintExpanded}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-90 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span
              className="px-1.5 py-0.5 rounded-sm bg-primary-soft border border-primary/40 font-mono text-[10px] text-on-primary-soft shrink-0"
              title="AI Provider & Model used for this screen"
            >
              {activeVersion?.source === 'openrouter' || activeVersion?.source === 'gemini'
                ? formatProviderModelBadge(activeVersion.source, activeVersion.modelId)
                : productBlueprint.synthesizedBy !== 'local'
                  ? `${formatProviderModelBadge(productBlueprint.synthesizedBy, productBlueprint.synthesizedModel)} · Local UI`
                  : 'Local Synthesizer'}
            </span>
            <span className="font-label text-label-md text-on-background truncate">
              {productBlueprint.productName}
            </span>
            {(activeVersion?.fallbackReason || productBlueprint.synthesisError) && (
              <span
                title={activeVersion?.fallbackReason || productBlueprint.synthesisError}
                className="px-1.5 py-0.5 rounded-sm bg-error/10 border border-error/40 font-mono text-[10px] text-error truncate max-w-[180px]"
              >
                LLM Fallback: {activeVersion?.fallbackReason || productBlueprint.synthesisError}
              </span>
            )}
            {totalRetakes > 0 && (
              <span className="px-1.5 py-0.5 rounded-sm bg-surface-elevated border border-warning/40 font-mono text-[10px] text-warning shrink-0">
                {totalRetakes} {totalRetakes === 1 ? 'retake' : 'retakes'}
              </span>
            )}
            <span className="material-symbols-outlined text-[15px] text-on-surface-muted shrink-0" aria-hidden="true">
              {blueprintExpanded ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {/* Version History Switcher (v1, v2, v3) */}
          <div className="flex items-center gap-1 shrink-0">
            <IconButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={activeIdx <= 0}
              onClick={() => selectHtmlVersion(activeIdx - 1)}
              aria-label="Undo to previous version"
              title="Undo to previous version"
              className="w-6 h-6 rounded"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                undo
              </span>
            </IconButton>
            <IconButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={activeIdx >= currentVersions.length - 1}
              onClick={() => selectHtmlVersion(activeIdx + 1)}
              aria-label="Redo to next version"
              title="Redo to next version"
              className="w-6 h-6 rounded"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                redo
              </span>
            </IconButton>
            <div className="flex items-center gap-0.5 bg-surface-muted border border-outline rounded p-0.5">
              {currentVersions.slice(-4).map((ver) => {
                const realIdx = currentVersions.indexOf(ver);
                const isActive = realIdx === activeIdx;
                return (
                  <Button
                    key={ver.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => selectHtmlVersion(realIdx)}
                    title={ver.prompt}
                    className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] ${
                      isActive
                        ? 'bg-primary text-on-primary font-semibold hover:bg-primary hover:text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {ver.versionLabel}
                  </Button>
                );
              })}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (swarmReplayActive) {
                  setSwarmReplayActive(false);
                } else {
                  startSwarmReplay();
                }
              }}
              aria-pressed={swarmReplayActive}
              title="Toggle multiplayer agent cursor rebuild replay over preview"
              startIcon={
                <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                  {swarmReplayActive ? 'stop_circle' : 'replay'}
                </span>
              }
              className={`ml-1 px-2 py-0.5 font-mono text-[10px] ${
                swarmReplayActive
                  ? 'bg-secondary/20 border-secondary text-secondary hover:bg-secondary/25'
                  : 'bg-surface-elevated border-outline text-on-surface-muted hover:text-on-surface hover:border-secondary'
              }`}
            >
              Swarm Replay
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSynthesizing}
              onClick={() => void inventProduct()}
              title="Re-synthesize product blueprint"
              className="ml-1 px-2 py-0.5 bg-surface-elevated border-outline font-mono text-[10px] text-on-surface hover:border-primary"
            >
              {isSynthesizing ? '...' : 'Invent'}
            </Button>
          </div>
        </div>

        {blueprintExpanded && (
          <div className="px-3 pb-3 pt-1.5 border-t border-outline/70 space-y-2.5 text-xs max-h-56 overflow-y-auto">
            <div className="font-mono text-[11px] text-on-surface">{productBlueprint.tagline}</div>
            <p className="text-on-surface-muted">{productBlueprint.coreProblemSolved}</p>
            <div className="font-mono text-[11px] text-secondary">
              Target: {productBlueprint.targetAudience}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {productBlueprint.repoRoleMap.map((item) => (
                <div
                  key={item.slug}
                  className="px-2 py-1 rounded bg-surface-muted border border-outline flex flex-col gap-0.5 max-w-full"
                >
                  <span className="font-mono text-[11px] text-on-surface">{item.slug}</span>
                  <span className="font-mono text-[10px] text-on-primary-soft">{item.role}</span>
                </div>
              ))}
            </div>

            {/* 4-Zone Business Architecture Compact View */}
            <div className="pt-2 border-t border-outline/70 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  4-Zone Business Architecture
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsDossierOpen(true);
                    setIsContractOpen(false);
                  }}
                  className="px-1.5 py-0.5 font-mono text-[10px] text-secondary hover:text-secondary hover:underline"
                >
                  Open Full Dossier →
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {[
                  { label: 'Experience & UI', item: fourZoneArchitecture.experienceUi },
                  { label: 'Core Logic & APIs', item: fourZoneArchitecture.coreLogicApis },
                  { label: 'Data & State', item: fourZoneArchitecture.dataState },
                  { label: 'Agents & Automation', item: fourZoneArchitecture.agentsAutomation },
                ].map((zone) => (
                  <div
                    key={zone.label}
                    className="p-1.5 rounded bg-surface-muted border border-outline space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-on-primary-soft uppercase">
                        {zone.label}
                      </span>
                      <span className="font-mono text-[10px] text-secondary">
                        {zone.item.repos.length} repo{zone.item.repos.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-on-surface truncate">
                      {zone.item.title}
                    </div>
                    <div className="font-mono text-[10px] text-on-surface-muted truncate">
                      {zone.item.summary}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Goal-Retaker Swarm Timeline */}
            {activeSwarmLog.length > 0 && (
              <div className="pt-2 border-t border-outline/70 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                    Goal-Retaker Swarm Log
                  </span>
                  <span className="font-mono text-[10px] text-secondary">
                    Scout → Architect → Inventor → Retaker
                  </span>
                </div>
                <div className="space-y-1">
                  {activeSwarmLog.map((step) => (
                    <div
                      key={step.id}
                      className="px-2 py-1.5 rounded bg-surface-muted border border-outline space-y-1 font-mono text-[11px]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={
                              step.status === 'retake'
                                ? 'text-warning shrink-0'
                                : 'text-success shrink-0'
                            }
                          >
                            [{step.agentName}]
                          </span>
                          {typeof step.iteration === 'number' && typeof step.maxIterations === 'number' && (
                            <span className="px-1 py-0.2 rounded bg-surface border border-outline text-[10px] text-secondary">
                              Pass {step.iteration}/{step.maxIterations}
                            </span>
                          )}
                          {typeof step.defectScore === 'number' && (
                            <span className="px-1 py-0.2 rounded bg-surface border border-outline text-[10px] text-on-surface-muted">
                              score {step.defectScore}
                              {typeof step.blockingDefects === 'number'
                                ? ` · ${step.blockingDefects} blocking`
                                : ''}
                            </span>
                          )}
                          {step.stopReason && (
                            <span className="px-1 py-0.2 rounded bg-primary-soft border border-primary/40 text-[10px] text-on-primary-soft">
                              {step.stopReason}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-on-surface-muted shrink-0">
                          {step.timestamp}
                        </span>
                      </div>
                      <div className="text-on-surface-muted">{step.summary}</div>
                      {step.findings && step.findings.length > 0 && (
                        <div className="pl-2 border-l border-warning/40 space-y-0.5 text-[10px] text-warning/90">
                          {step.findings.slice(0, 3).map((finding, fIdx) => (
                            <div key={fIdx}>• {finding}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Retake Improvements */}
            {((productBlueprint.retakeImprovements?.length ?? 0) > 0 ||
              (activeVersion?.retakeNotes?.length ?? 0) > 0) && (
              <div className="pt-1.5 border-t border-outline/70 space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-warning">
                  Tom / Jerry Retake Improvements
                </span>
                {[...(productBlueprint.retakeImprovements ?? []), ...(activeVersion?.retakeNotes ?? [])].map(
                  (note, idx) => (
                    <div key={idx} className="font-mono text-[11px] text-on-surface-muted">
                      • {note}
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* OpenDesign Contract Drawer */}
        {isContractOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-outline bg-surface-muted/90 space-y-2.5 text-xs max-h-64 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-label text-label-md text-on-background truncate">
                  {designContract.name}
                </div>
                <div className="font-mono text-[11px] text-on-surface-muted truncate">
                  {designContract.aesthetic}
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyContract()}
                className="px-2.5 py-1 bg-surface border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedContract ? 'Copied!' : 'Copy Contract JSON'}
              </Button>
            </div>

            {/* Palette Swatches */}
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(designContract.paletteTokens).map(([key, hex]) => (
                <span
                  key={key}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface border border-outline font-mono text-[10px] text-on-surface"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm border border-outline-strong shrink-0"
                    style={{ backgroundColor: hex }}
                  />
                  <span>{key}: {hex}</span>
                </span>
              ))}
            </div>

            {/* Typography & Surface Contracts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 rounded bg-surface border border-outline space-y-1">
                <div className="font-mono text-[10px] text-secondary uppercase">Typography Scale</div>
                <div className="font-mono text-[10px] text-on-surface-muted">Display: {designContract.typographyScale.display}</div>
                <div className="font-mono text-[10px] text-on-surface-muted">Body: {designContract.typographyScale.body}</div>
                <div className="font-mono text-[10px] text-on-surface-muted">Mono: {designContract.typographyScale.mono}</div>
              </div>
              <div className="p-2 rounded bg-surface border border-outline space-y-1">
                <div className="font-mono text-[10px] text-on-primary-soft uppercase">Layout Rules</div>
                {designContract.layoutRules.map((rule, i) => (
                  <div key={i} className="font-mono text-[10px] text-on-surface-muted">• {rule}</div>
                ))}
              </div>
            </div>

            <div className="p-2 rounded bg-surface border border-outline space-y-1">
              <div className="font-mono text-[10px] text-secondary uppercase">
                Surface Contract ({surfaceMode})
              </div>
              <div className="font-mono text-[11px] text-on-surface">
                {designContract.surfaceContracts[surfaceMode]}
              </div>
            </div>
          </div>
        )}

        {/* 4-Zone Business Architecture & SlashGraph Dense Dossier Drawer */}
        {isDossierOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-outline bg-surface-muted/90 space-y-3 text-xs max-h-72 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-label text-label-md text-on-background truncate">
                  4-Zone Business Architecture &amp; Dense Repo Dossier
                </div>
                <div className="font-mono text-[11px] text-on-surface-muted truncate">
                  Routes, schemas, env vars &amp; URL context (~
                  {Math.max(1, Math.ceil(combinedDossierSummary.length / 4))} est. tokens)
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyDossier()}
                className="px-2.5 py-1 bg-surface border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedDossier ? 'Copied!' : 'Copy Dossier'}
              </Button>
            </div>

            {/* 4-Zone Architecture Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                {
                  title: '1. Experience / UI',
                  accent: 'text-on-primary-soft',
                  item: fourZoneArchitecture.experienceUi,
                },
                {
                  title: '2. Core Logic & APIs',
                  accent: 'text-secondary',
                  item: fourZoneArchitecture.coreLogicApis,
                },
                {
                  title: '3. Data & State',
                  accent: 'text-success',
                  item: fourZoneArchitecture.dataState,
                },
                {
                  title: '4. Agents / Automation',
                  accent: 'text-warning',
                  item: fourZoneArchitecture.agentsAutomation,
                },
              ].map((zone) => (
                <div key={zone.title} className="p-2 rounded bg-surface border border-outline space-y-1.5">
                  <div className={`font-mono text-[10px] uppercase tracking-wider ${zone.accent}`}>
                    {zone.title}
                  </div>
                  <div className="font-mono text-[10px] space-y-1">
                    <div className="text-on-surface font-medium">{zone.item.title}</div>
                    <div className="text-on-surface-muted leading-snug">{zone.item.summary}</div>
                    {zone.item.repos.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {zone.item.repos.slice(0, 4).map((slug) => (
                          <span
                            key={slug}
                            className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-on-surface"
                          >
                            {slug}
                          </span>
                        ))}
                      </div>
                    )}
                    {zone.item.capabilities.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {zone.item.capabilities.slice(0, 4).map((cap, idx) => (
                          <span
                            key={`${cap}-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline text-secondary"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Per-Repo Dense Dossiers */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                Extracted Repo Dossiers ({repoDossiers.length})
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {repoDossiers.map(({ repo, dossier }) => (
                  <div
                    key={repo.id}
                    className="p-2 rounded bg-surface border border-outline space-y-1 font-mono text-[10px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-on-surface font-semibold">{repo.slug}</span>
                      <span className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline text-secondary">
                        {dossier.stack || repo.framework} · {repo.architectureLayer ?? 'UI / Edge'}
                      </span>
                    </div>
                    <div className="text-on-surface-muted">{dossier.compactSummary}</div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {dossier.routes.slice(0, 4).map((rt) => (
                        <span
                          key={rt}
                          className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-secondary"
                        >
                          route: {rt}
                        </span>
                      ))}
                      {dossier.schemas.slice(0, 4).map((sc) => (
                        <span
                          key={sc}
                          className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-on-primary-soft"
                        >
                          schema: {sc}
                        </span>
                      ))}
                      {dossier.envVars.slice(0, 4).map((ev) => (
                        <span
                          key={ev}
                          className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-warning"
                        >
                          env: {ev}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bridged Web / OpenAPI / Spec URLs */}
            {externalContextUrls.length > 0 && (
              <div className="space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Bridged Web / OpenAPI Context ({externalContextUrls.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {externalContextUrls.map((item) => (
                    <span
                      key={item.url}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface border border-outline font-mono text-[10px] text-on-surface"
                    >
                      <span className="uppercase text-secondary">{item.kind}</span>
                      <span className="truncate max-w-[260px]">{item.url}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Project Architecture & Shipping Checklist Drawer */}
        {isArchitectureOpen && (
          <div className="px-3 pb-3 pt-2 border-t border-outline bg-surface-muted/90 space-y-3 text-xs max-h-80 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-label text-label-md text-on-background truncate">
                  Live Project Architecture &amp; Dev Readiness
                </div>
                <div className="font-mono text-[11px] text-on-surface-muted truncate">
                  {liveProjectArchitecture.summary}
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyArchitecture()}
                className="px-2.5 py-1 bg-surface border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedArchitecture ? 'Copied!' : 'Copy Arch JSON'}
              </Button>
            </div>

            {/* Project Tree & Repo-to-Role Wiring */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 rounded bg-surface border border-outline space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Project Structure &amp; File Tree ({liveProjectArchitecture.fileTree.length})
                </div>
                <div className="space-y-1">
                  {liveProjectArchitecture.fileTree.map((node, idx) => (
                    <div key={`${node.path}-${idx}`} className="font-mono text-[10px] leading-snug">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-on-surface font-medium truncate">{node.path}</span>
                        <span className="text-on-primary-soft shrink-0">{node.ownerRepo}</span>
                      </div>
                      <div className="text-on-surface-muted truncate">{node.purpose}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded bg-surface border border-outline space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-on-primary-soft">
                  Repo-to-Role Wiring, DDD &amp; Git Reuse
                </div>
                <div className="space-y-2">
                  {liveProjectArchitecture.wiringFlows.map((flow, idx) => (
                    <div key={`${flow.sourceRepo}-${idx}`} className="font-mono text-[10px] leading-snug border-b border-outline/60 pb-1.5 last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-on-surface font-medium">{flow.sourceRepo}</span>
                        <span className="text-secondary">{flow.dddLayer || flow.targetLayer}</span>
                      </div>
                      <div className="text-on-surface-muted">{flow.ownership}</div>
                      <div className="text-on-surface-muted/80">↳ {flow.dataFlow}</div>
                      {flow.reuseMethod && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-surface-elevated border border-outline text-on-primary-soft">
                            {flow.reuseMethod}
                          </span>
                          {flow.licenseNote && (
                            <span className="text-warning/90">{flow.licenseNote}</span>
                          )}
                        </div>
                      )}
                      {flow.cliCommand && (
                        <code className="block mt-0.5 text-[9px] text-secondary/90 truncate">
                          $ {flow.cliCommand}
                        </code>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Integration & Shipping Checklist */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 rounded bg-surface border border-outline space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-warning">
                  Dependencies &amp; .env Checklist
                </div>
                <div className="flex flex-wrap gap-1">
                  {liveProjectArchitecture.dependencies.map((dep) => (
                    <span
                      key={dep}
                      className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline font-mono text-[10px] text-on-surface"
                    >
                      {dep}
                    </span>
                  ))}
                </div>
                <div className="space-y-1 pt-1">
                  {liveProjectArchitecture.envChecklist.map((ev) => (
                    <div key={ev.key} className="font-mono text-[10px] flex items-center justify-between gap-2">
                      <span className="text-warning truncate">{ev.key}</span>
                      <span className="text-on-surface-muted shrink-0">
                        {ev.required ? 'required' : 'optional'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded bg-surface border border-outline space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-success">
                  Shipping Checklist
                </div>
                <div className="space-y-1">
                  {liveProjectArchitecture.shippingSteps.map((step, idx) => (
                    <div key={idx} className="font-mono text-[10px] leading-snug">
                      <div className="text-on-surface">{step.title}</div>
                      <code className="text-secondary">{step.commandOrAction}</code>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Preview Body: AI Stitch Design Iframe OR WebContainer Live Iframe */}
      <div className="flex-1 p-3 overflow-hidden flex flex-col gap-2.5 min-h-[420px]">
        {previewMode === 'stitch' ? (
          <div
            className={`${deviceWidthClass} flex-1 rounded-md bg-background border border-outline-strong overflow-hidden relative flex flex-col`}
          >
            {(isGeneratingDesign || isSynthesizing) && (
              <div className="absolute inset-0 z-10 bg-background/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5 text-center p-4">
                <span className="material-symbols-outlined text-[24px] text-primary animate-spin" aria-hidden="true">
                  progress_activity
                </span>
                <span className="font-mono text-mono-sm text-on-surface">
                  {isSynthesizing
                    ? 'Running bounded blueprint synthesis & audit...'
                    : `Running bounded ${surfaceMode} refinement & rubric audit...`}
                </span>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={cancelActiveAiRun}
                  className="px-3 py-1 bg-surface font-mono text-[11px]"
                >
                  Cancel Run
                </Button>
              </div>
            )}

            <iframe
              key={`${surfaceMode}-${activeVersion?.id}-${designPresetId}-${previewRefreshKey}`}
              srcDoc={activeHtml}
              title={`AI Stitch Design — ${surfaceMode}`}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full h-full flex-1 border-0 bg-background min-h-[380px]"
            />

            {/* Real Swarm Iteration Telemetry Replay Inspector */}
            {swarmReplayActive && (
              <div
                aria-label="Swarm Build Replay Overlay"
                className="absolute inset-x-3 bottom-3 z-20 pointer-events-auto rounded-lg bg-surface/95 backdrop-blur-md border border-outline-strong shadow-[0_12px_32px_rgba(0,0,0,0.65)] p-3 space-y-2"
              >
                {currentReplayStep ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        <span className="w-2 h-2 rounded-full bg-secondary shrink-0" aria-hidden="true" />
                        <span className="text-on-surface font-semibold">
                          Step {clampedReplayIndex + 1}/{activeSwarmLog.length}
                        </span>
                        <span className="text-secondary">[{currentReplayStep.agentName}]</span>
                        {typeof currentReplayStep.iteration === 'number' &&
                          typeof currentReplayStep.maxIterations === 'number' && (
                            <span className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-[10px] text-on-surface">
                              Pass {currentReplayStep.iteration}/{currentReplayStep.maxIterations}
                            </span>
                          )}
                        {typeof currentReplayStep.defectScore === 'number' && (
                          <span className="px-1.5 py-0.5 rounded bg-surface-muted border border-outline text-[10px] text-on-surface-muted">
                            Score {currentReplayStep.defectScore} (
                            {currentReplayStep.blockingDefects ?? 0} blocking)
                          </span>
                        )}
                        {currentReplayStep.stopReason && (
                          <span className="px-1.5 py-0.5 rounded bg-primary-soft border border-primary/40 text-[10px] text-on-primary-soft">
                            {currentReplayStep.stopReason}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-on-surface-muted shrink-0">
                        {currentReplayStep.timestamp}
                      </span>
                    </div>

                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {currentReplayStep.summary}
                    </p>

                    {currentReplayStep.findings && currentReplayStep.findings.length > 0 && (
                      <div className="rounded bg-surface-muted border border-outline p-2 space-y-0.5 font-mono text-[10px] text-warning/90 max-h-24 overflow-y-auto">
                        {currentReplayStep.findings.map((finding, idx) => (
                          <div key={idx}>• {finding}</div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={clampedReplayIndex <= 0}
                          onClick={() => setReplayStep((s) => Math.max(0, s - 1))}
                          className="px-2 py-0.5 bg-surface-elevated border-outline font-mono text-[10px]"
                        >
                          ← Prev
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={clampedReplayIndex >= activeSwarmLog.length - 1}
                          onClick={() =>
                            setReplayStep((s) => Math.min(activeSwarmLog.length - 1, s + 1))
                          }
                          className="px-2 py-0.5 bg-surface-elevated border-outline font-mono text-[10px]"
                        >
                          Next →
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setSwarmReplayActive(false);
                          setReplayStep(0);
                        }}
                        className="px-2 py-0.5 font-mono text-[10px]"
                      >
                        Close Replay
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-on-surface-muted">
                    <span>No swarm iterations recorded yet. Run Invent, Generate Design, or Refine to capture real telemetry.</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSwarmReplayActive(false)}
                      className="px-2 py-0.5 bg-surface-elevated border-outline font-mono text-[10px] shrink-0"
                    >
                      Close
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            className={`${deviceWidthClass} flex-1 rounded-md bg-background border border-outline-strong overflow-hidden flex flex-col`}
          >
            {webContainerUrl ? (
              <iframe
                key={`${webContainerUrl}-${previewRefreshKey}`}
                src={webContainerUrl}
                title="WebContainer Live Stitched Preview"
                className="w-full h-full flex-1 border-0 bg-background min-h-[380px]"
                allow="cross-origin-isolated"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-4">
                <div className="w-11 h-11 rounded-md bg-surface border border-outline-strong flex items-center justify-center shadow-[0_0_24px_rgba(6,182,212,0.18)]">
                  <span
                    className={`material-symbols-outlined text-[22px] ${
                      webContainerPhase === 'error'
                        ? 'text-error'
                        : 'text-secondary animate-spin'
                    }`}
                    aria-hidden="true"
                  >
                    {webContainerPhase === 'error'
                      ? 'error_outline'
                      : webContainerPhase === 'idle'
                        ? 'terminal'
                        : 'progress_activity'}
                  </span>
                </div>

                <div className="space-y-1.5 max-w-sm">
                  <div className="font-mono text-mono-md text-on-surface">
                    {phaseLabel[webContainerPhase] ?? 'Initializing WebContainer...'}
                  </div>
                  <p className="text-body-md text-on-surface-muted">
                    {webContainerError
                      ? webContainerError
                      : 'WebContainer installs Vite, React, Tailwind & Lucide directly inside your browser.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={runStitch}
                    startIcon={
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        play_arrow
                      </span>
                    }
                    className="px-3.5 py-2"
                  >
                    {webContainerPhase === 'idle' ? 'Run Stitch Now' : 'Retry Stitch'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewMode('stitch')}
                    className="px-3.5 py-2 bg-surface border-outline hover:border-outline-strong"
                  >
                    AI Stitch Design
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Floating Stitch-Style "Refine Design" Prompt Bar */}
        {previewMode === 'stitch' && (
          <div className="flex flex-col gap-1.5 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                Quick add
              </span>
              {[
                { label: '+ Pricing Table', cmd: 'Add interactive pricing table' },
                { label: '+ Agent Console', cmd: 'Add interactive agent console' },
                { label: '+ Analytics', cmd: 'Add live analytics chart' },
                { label: 'Light Mode', cmd: 'Switch to light mode' },
              ].map((chip) => (
                <Button
                  key={chip.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGeneratingDesign}
                  onClick={() => void refineDesign(chip.cmd)}
                  className="px-2 py-0.5 rounded-full bg-surface border-outline font-mono text-[10px] text-on-surface-muted hover:text-on-surface hover:border-primary/60"
                >
                  {chip.label}
                </Button>
              ))}
            </div>
            <form
              onSubmit={(e) => void handleRefineSubmit(e)}
              className="rounded-md bg-surface/95 border border-outline-strong p-1.5 flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary"
            >
              <span className="material-symbols-outlined text-[16px] text-primary pl-1.5 shrink-0" aria-hidden="true">
                auto_awesome
              </span>
              <BareInput
                type="text"
                value={refinePrompt}
                onChange={(e) => setRefinePrompt(e.target.value)}
                placeholder="Refine design: add pricing table, add agent console, switch to light mode..."
                aria-label="Refine generated design prompt"
                className="min-w-0 text-mono-sm"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isGeneratingDesign || !refinePrompt.trim()}
                className="px-3 py-1.5 shrink-0"
              >
                {isGeneratingDesign ? 'Refining...' : 'Refine'}
              </Button>
            </form>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Drawer: In-Browser Console (WebContainer) */}
      <PreviewConsoleDrawer />
    </section>
  );
}

export function PreviewConsoleDrawer() {
  const { consoleLogs, isConsoleOpen, toggleConsole, webContainerPhase } = useStitchStore(
    useShallow((s) => ({
      consoleLogs: s.consoleLogs,
      isConsoleOpen: s.isConsoleOpen,
      toggleConsole: s.toggleConsole,
      webContainerPhase: s.webContainerPhase,
    }))
  );
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isConsoleOpen) {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [consoleLogs.length, isConsoleOpen]);

  return (
    <div className="border-t border-outline bg-surface shrink-0">
      <button
        type="button"
        onClick={toggleConsole}
        aria-expanded={isConsoleOpen}
        aria-controls="webcontainer-logs"
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-surface-elevated transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              webContainerPhase === 'error'
                ? 'bg-error'
                : webContainerPhase === 'installing' ||
                    webContainerPhase === 'booting' ||
                    webContainerPhase === 'stitching'
                  ? 'bg-warning animate-pulse'
                  : 'bg-success'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono text-mono-sm text-on-surface shrink-0">
            Console ({consoleLogs.length})
          </span>
          {!isConsoleOpen && consoleLogs[consoleLogs.length - 1] && (
            <span className="font-mono text-[11px] text-on-surface-muted truncate">
              {consoleLogs[consoleLogs.length - 1].message}
            </span>
          )}
        </div>
        <span className="material-symbols-outlined text-[16px] text-on-surface-muted shrink-0" aria-hidden="true">
          {isConsoleOpen ? 'expand_more' : 'expand_less'}
        </span>
      </button>

      {isConsoleOpen && (
        <div
          id="webcontainer-logs"
          className="px-3 pb-3 pt-1.5 border-t border-outline bg-surface-muted font-mono text-mono-sm flex flex-col gap-1 max-h-32 overflow-y-auto"
        >
          {consoleLogs.map((entry) => {
            const colorClass =
              entry.type === 'success'
                ? 'text-success'
                : entry.type === 'warning'
                  ? 'text-warning'
                  : entry.type === 'error'
                    ? 'text-error'
                    : 'text-on-surface-muted';
            return (
              <div key={entry.id} className={`${colorClass} break-all`}>
                {entry.message}
              </div>
            );
          })}
          <div ref={logsEndRef} />
        </div>
      )}
    </div>
  );
}
