import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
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
              <button
                key={dev.key}
                type="button"
                aria-label={dev.label}
                aria-pressed={active}
                onClick={() => setPreviewDevice(dev.key)}
                className={`p-1 rounded-sm transition-colors duration-state-change ease-state-change ${
                  active
                    ? 'bg-surface-elevated text-on-surface'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {dev.icon}
                </span>
              </button>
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
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPreviewMode(m.key)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm font-mono text-[11px] truncate transition-colors duration-state-change ease-state-change ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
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
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Download active HTML"
            aria-label="Download generated HTML"
            onClick={handleDownloadHtml}
            className="p-1 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              download
            </span>
          </button>
          <button
            type="button"
            aria-label="Refresh preview"
            onClick={() => {
              refreshPreview();
              appendLog('info', '[preview] Refreshed preview frame');
            }}
            className="p-1 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              refresh
            </span>
          </button>
          {webContainerUrl && (
            <a
              href={webContainerUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Open WebContainer preview in New Tab"
              className="p-1 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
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
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSurfaceMode(s.key)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-[11px] transition-colors ${
                  active
                    ? 'bg-primary-soft text-on-primary-soft border border-primary/50'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  {s.icon}
                </span>
                <span>{s.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={openBriefModal}
            title="Edit Product Goal, Target Audience & Screen Toggles"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-sm font-mono text-[10px] text-secondary hover:bg-surface-elevated transition-colors"
          >
            <span>+ Screens / Brief</span>
          </button>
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

          <button
            type="button"
            onClick={() => {
              setIsContractOpen((v) => !v);
              setIsDossierOpen(false);
              setIsArchitectureOpen(false);
            }}
            aria-expanded={isContractOpen}
            title="Inspect OpenDesign System Contract"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-mono text-[11px] transition-colors ${
              isContractOpen
                ? 'bg-primary-soft border-primary/50 text-on-primary-soft'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              palette
            </span>
            <span>Contract</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsDossierOpen((v) => !v);
              setIsContractOpen(false);
              setIsArchitectureOpen(false);
            }}
            aria-expanded={isDossierOpen}
            title="Inspect 4-Zone Architecture & Dense Repo Dossier"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-mono text-[11px] transition-colors ${
              isDossierOpen
                ? 'bg-secondary/15 border-secondary/60 text-secondary'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              account_tree
            </span>
            <span>4-Zone</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsArchitectureOpen((v) => !v);
              setIsContractOpen(false);
              setIsDossierOpen(false);
            }}
            aria-expanded={isArchitectureOpen}
            title="Inspect Live Project File Tree, Repo Wiring & Shipping Checklist"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-mono text-[11px] transition-colors ${
              isArchitectureOpen
                ? 'bg-success/15 border-success/60 text-success'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
            }`}
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              folder_code
            </span>
            <span>Arch / Ship</span>
          </button>

          <button
            type="button"
            disabled={isGeneratingDesign || isSynthesizing}
            onClick={() => void generateDesign()}
            title="Generate bespoke interactive UI for current surface"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary transition-colors disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              auto_fix_high
            </span>
            <span>{isGeneratingDesign ? 'Designing...' : 'Generate Design'}</span>
          </button>

          <button
            type="button"
            disabled={isGeneratingDesign || isSynthesizing}
            onClick={() => void generateAllSelectedScreens()}
            title={`Build all ${productBrief.selectedScreens.length} screens from Product Brief`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary/15 border border-primary/50 font-mono text-[11px] text-on-primary-soft hover:bg-primary/25 transition-colors disabled:opacity-50"
          >
            <span>Build All ({productBrief.selectedScreens.length})</span>
          </button>
        </div>
      </div>

      {/* Collapsible Product Blueprint Banner + Version Switcher */}
      <div className="border-b border-outline bg-surface/80 shrink-0">
        <div className="px-3 py-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setBlueprintExpanded((v) => !v)}
            aria-expanded={blueprintExpanded}
            className="flex items-center gap-2 min-w-0 text-left hover:opacity-90"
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
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => selectHtmlVersion(activeIdx - 1)}
              aria-label="Undo to previous version"
              title="Undo to previous version"
              className="p-0.5 rounded text-on-surface-muted hover:text-on-surface disabled:opacity-30"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                undo
              </span>
            </button>
            <button
              type="button"
              disabled={activeIdx >= currentVersions.length - 1}
              onClick={() => selectHtmlVersion(activeIdx + 1)}
              aria-label="Redo to next version"
              title="Redo to next version"
              className="p-0.5 rounded text-on-surface-muted hover:text-on-surface disabled:opacity-30"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                redo
              </span>
            </button>
            <div className="flex items-center gap-0.5 bg-surface-muted border border-outline rounded p-0.5">
              {currentVersions.slice(-4).map((ver) => {
                const realIdx = currentVersions.indexOf(ver);
                const isActive = realIdx === activeIdx;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => selectHtmlVersion(realIdx)}
                    title={ver.prompt}
                    className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] transition-colors ${
                      isActive
                        ? 'bg-primary text-on-primary font-semibold'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {ver.versionLabel}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                if (swarmReplayActive) {
                  setSwarmReplayActive(false);
                } else {
                  startSwarmReplay();
                }
              }}
              aria-pressed={swarmReplayActive}
              title="Toggle multiplayer agent cursor rebuild replay over preview"
              className={`ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] transition-colors ${
                swarmReplayActive
                  ? 'bg-secondary/20 border-secondary text-secondary'
                  : 'bg-surface-elevated border-outline text-on-surface-muted hover:text-on-surface hover:border-secondary'
              }`}
            >
              <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                {swarmReplayActive ? 'stop_circle' : 'replay'}
              </span>
              <span>Swarm Replay</span>
            </button>
            <button
              type="button"
              disabled={isSynthesizing}
              onClick={() => void inventProduct()}
              title="Re-synthesize product blueprint"
              className="ml-1 px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface hover:border-primary disabled:opacity-50"
            >
              {isSynthesizing ? '...' : 'Invent'}
            </button>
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
                <button
                  type="button"
                  onClick={() => {
                    setIsDossierOpen(true);
                    setIsContractOpen(false);
                  }}
                  className="font-mono text-[10px] text-secondary hover:underline"
                >
                  Open Full Dossier →
                </button>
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
              <button
                type="button"
                onClick={() => void handleCopyContract()}
                className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedContract ? 'Copied!' : 'Copy Contract JSON'}
              </button>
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
              <button
                type="button"
                onClick={() => void handleCopyDossier()}
                className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedDossier ? 'Copied!' : 'Copy Dossier'}
              </button>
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
              <button
                type="button"
                onClick={() => void handleCopyArchitecture()}
                className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
              >
                {copiedArchitecture ? 'Copied!' : 'Copy Arch JSON'}
              </button>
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
                <button
                  type="button"
                  onClick={cancelActiveAiRun}
                  className="px-3 py-1 rounded bg-surface border border-error/50 font-mono text-[11px] text-error hover:bg-error/10 transition-colors"
                >
                  Cancel Run
                </button>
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
                        <button
                          type="button"
                          disabled={clampedReplayIndex <= 0}
                          onClick={() => setReplayStep((s) => Math.max(0, s - 1))}
                          className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface hover:border-secondary disabled:opacity-40"
                        >
                          ← Prev
                        </button>
                        <button
                          type="button"
                          disabled={clampedReplayIndex >= activeSwarmLog.length - 1}
                          onClick={() =>
                            setReplayStep((s) => Math.min(activeSwarmLog.length - 1, s + 1))
                          }
                          className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface hover:border-secondary disabled:opacity-40"
                        >
                          Next →
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSwarmReplayActive(false);
                          setReplayStep(0);
                        }}
                        className="px-2 py-0.5 rounded bg-primary text-on-primary font-mono text-[10px] hover:bg-on-primary-soft"
                      >
                        Close Replay
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-on-surface-muted">
                    <span>No swarm iterations recorded yet. Run Invent, Generate Design, or Refine to capture real telemetry.</span>
                    <button
                      type="button"
                      onClick={() => setSwarmReplayActive(false)}
                      className="px-2 py-0.5 rounded bg-surface-elevated border border-outline text-[10px] text-on-surface shrink-0"
                    >
                      Close
                    </button>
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
                  <button
                    type="button"
                    onClick={runStitch}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      play_arrow
                    </span>
                    <span>{webContainerPhase === 'idle' ? 'Run Stitch Now' : 'Retry Stitch'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('stitch')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md hover:border-outline-strong"
                  >
                    <span>AI Stitch Design</span>
                  </button>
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
                <button
                  key={chip.label}
                  type="button"
                  disabled={isGeneratingDesign}
                  onClick={() => void refineDesign(chip.cmd)}
                  className="px-2 py-0.5 rounded-full bg-surface border border-outline font-mono text-[10px] text-on-surface-muted hover:text-on-surface hover:border-primary/60 transition-colors disabled:opacity-45"
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => void handleRefineSubmit(e)}
              className="rounded-md bg-surface/95 border border-outline-strong p-1.5 flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <span className="material-symbols-outlined text-[16px] text-primary pl-1.5 shrink-0" aria-hidden="true">
                auto_awesome
              </span>
              <input
                type="text"
                value={refinePrompt}
                onChange={(e) => setRefinePrompt(e.target.value)}
                placeholder="Refine design: add pricing table, add agent console, switch to light mode..."
                aria-label="Refine generated design prompt"
                className="flex-1 min-w-0 bg-transparent border-none text-on-surface placeholder-on-surface-muted font-mono text-mono-sm focus:ring-0 focus:outline-none py-1"
              />
              <button
                type="submit"
                disabled={isGeneratingDesign || !refinePrompt.trim()}
                className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors disabled:opacity-45 shrink-0"
              >
                {isGeneratingDesign ? 'Refining...' : 'Refine'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Drawer: In-Browser Console (WebContainer) */}
      <PreviewConsoleDrawer />
    </section>
  );
}

const LazyWebContainerTerminal = lazy(() => import('./WebContainerTerminal'));

type ConsoleDrawerTab = 'logs' | 'terminal';

const DEFAULT_DRAWER_HEIGHT = 180;
const EXPANDED_DRAWER_HEIGHT = 360;
const MIN_DRAWER_HEIGHT = 128;
const MAX_DRAWER_HEIGHT = 520;

export function PreviewConsoleDrawer() {
  const { consoleLogs, isConsoleOpen, toggleConsole, clearLogs, appendLog, webContainerPhase } =
    useStitchStore(
      useShallow((s) => ({
        consoleLogs: s.consoleLogs,
        isConsoleOpen: s.isConsoleOpen,
        toggleConsole: s.toggleConsole,
        clearLogs: s.clearLogs,
        appendLog: s.appendLog,
        webContainerPhase: s.webContainerPhase,
      }))
    );

  const [activeTab, setActiveTab] = useState<ConsoleDrawerTab>('logs');
  const [hasActivatedTerminal, setHasActivatedTerminal] = useState(false);
  const [drawerHeight, setDrawerHeight] = useState(DEFAULT_DRAWER_HEIGHT);
  const [restartNonce, setRestartNonce] = useState(0);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [terminalStatus, setTerminalStatus] = useState<
    'loading' | 'booting' | 'ready' | 'exited' | 'error'
  >('loading');

  const logsEndRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isCrossOriginIsolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
  const isExpandedHeight = drawerHeight >= EXPANDED_DRAWER_HEIGHT - 20;

  useEffect(() => {
    if (isConsoleOpen && activeTab === 'logs') {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [consoleLogs.length, isConsoleOpen, activeTab]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleSelectTab = useCallback(
    (tab: ConsoleDrawerTab) => {
      setActiveTab(tab);
      if (!isConsoleOpen) {
        toggleConsole();
      }
      if (tab === 'terminal' && isCrossOriginIsolated) {
        setHasActivatedTerminal(true);
      }
    },
    [isConsoleOpen, toggleConsole, isCrossOriginIsolated]
  );

  const handleCopyLogs = useCallback(async () => {
    if (consoleLogs.length === 0) return;
    const text = consoleLogs.map((entry) => `[${entry.timestamp}] ${entry.message}`).join('\n');
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedLogs(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedLogs(false);
      }, 1800);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  }, [consoleLogs]);

  const handleToggleHeight = useCallback(() => {
    setDrawerHeight((prev) =>
      prev >= EXPANDED_DRAWER_HEIGHT - 20 ? DEFAULT_DRAWER_HEIGHT : EXPANDED_DRAWER_HEIGHT
    );
  }, []);

  const handleResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = { startY: e.clientY, startHeight: drawerHeight };
    },
    [drawerHeight]
  );

  const handleResizePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const deltaY = drag.startY - e.clientY;
    const nextHeight = Math.min(
      MAX_DRAWER_HEIGHT,
      Math.max(MIN_DRAWER_HEIGHT, drag.startHeight + deltaY)
    );
    setDrawerHeight(nextHeight);
  }, []);

  const handleResizePointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  }, []);

  const handleRestartShell = useCallback(() => {
    if (!isCrossOriginIsolated) return;
    setHasActivatedTerminal(true);
    setRestartNonce((n) => n + 1);
  }, [isCrossOriginIsolated]);

  const statusDotClass =
    webContainerPhase === 'error' || (activeTab === 'terminal' && terminalStatus === 'error')
      ? 'bg-error'
      : webContainerPhase === 'installing' ||
          webContainerPhase === 'booting' ||
          webContainerPhase === 'stitching' ||
          (hasActivatedTerminal && (terminalStatus === 'loading' || terminalStatus === 'booting'))
        ? 'bg-warning animate-pulse'
        : 'bg-success';

  return (
    <div className="border-t border-outline bg-surface shrink-0">
      {isConsoleOpen && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize console drawer"
          tabIndex={0}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          onDoubleClick={handleToggleHeight}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setDrawerHeight((h) => Math.min(MAX_DRAWER_HEIGHT, h + 24));
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setDrawerHeight((h) => Math.max(MIN_DRAWER_HEIGHT, h - 24));
            }
          }}
          className="h-1.5 w-full cursor-row-resize flex items-center justify-center hover:bg-primary/25 transition-colors group"
        >
          <span className="w-10 h-0.5 rounded-full bg-outline-strong group-hover:bg-primary transition-colors" />
        </div>
      )}

      <div className="w-full px-3 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={toggleConsole}
            aria-expanded={isConsoleOpen}
            aria-controls={activeTab === 'logs' ? 'webcontainer-logs' : 'webcontainer-terminal'}
            className="flex items-center gap-2 min-w-0 text-left hover:text-on-surface transition-colors"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} aria-hidden="true" />
            <span className="font-mono text-mono-sm text-on-surface shrink-0">Console</span>
          </button>

          <div role="tablist" aria-label="Console views" className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              role="tab"
              id="console-tab-logs"
              aria-selected={isConsoleOpen && activeTab === 'logs'}
              aria-controls="webcontainer-logs"
              onClick={() => handleSelectTab('logs')}
              className={`px-2 py-0.5 rounded font-mono text-[11px] transition-colors ${
                isConsoleOpen && activeTab === 'logs'
                  ? 'bg-primary/20 text-primary border border-primary/40'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-transparent'
              }`}
            >
              Logs ({consoleLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              id="console-tab-terminal"
              aria-selected={isConsoleOpen && activeTab === 'terminal'}
              aria-controls="webcontainer-terminal"
              onClick={() => handleSelectTab('terminal')}
              className={`px-2 py-0.5 rounded font-mono text-[11px] inline-flex items-center gap-1 transition-colors ${
                isConsoleOpen && activeTab === 'terminal'
                  ? 'bg-primary/20 text-primary border border-primary/40'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-transparent'
              }`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                terminal
              </span>
              <span>Terminal</span>
            </button>
          </div>

          {!isConsoleOpen && consoleLogs[consoleLogs.length - 1] && (
            <span className="font-mono text-[11px] text-on-surface-muted truncate">
              {consoleLogs[consoleLogs.length - 1].message}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isConsoleOpen && activeTab === 'logs' && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyLogs()}
                disabled={consoleLogs.length === 0}
                aria-label="Copy console logs"
                title="Copy logs"
                className="px-2 py-0.5 rounded font-mono text-[11px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-outline/70 transition-colors inline-flex items-center gap-1 disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  {copiedLogs ? 'check' : 'content_copy'}
                </span>
                <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={clearLogs}
                disabled={consoleLogs.length === 0}
                aria-label="Clear console logs"
                title="Clear logs"
                className="px-2 py-0.5 rounded font-mono text-[11px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-outline/70 transition-colors inline-flex items-center gap-1 disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  delete_sweep
                </span>
                <span>Clear</span>
              </button>
            </>
          )}

          {isConsoleOpen && activeTab === 'terminal' && isCrossOriginIsolated && (
            <button
              type="button"
              onClick={handleRestartShell}
              aria-label="Restart shell"
              title="Restart /bin/jsh shell"
              className="px-2 py-0.5 rounded font-mono text-[11px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-outline/70 transition-colors inline-flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                restart_alt
              </span>
              <span>Restart</span>
            </button>
          )}

          {isConsoleOpen && (
            <button
              type="button"
              onClick={handleToggleHeight}
              aria-label={isExpandedHeight ? 'Collapse console height' : 'Expand console height'}
              title={isExpandedHeight ? 'Compact height' : 'Expand height'}
              className="p-1 rounded text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                {isExpandedHeight ? 'close_fullscreen' : 'open_in_full'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleConsole}
            aria-label={isConsoleOpen ? 'Collapse console drawer' : 'Expand console drawer'}
            className="p-1 rounded text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {isConsoleOpen ? 'expand_more' : 'expand_less'}
            </span>
          </button>
        </div>
      </div>

      {/* Logs Panel */}
      {isConsoleOpen && activeTab === 'logs' && (
        <div
          id="webcontainer-logs"
          role="tabpanel"
          aria-labelledby="console-tab-logs"
          style={{ height: `${drawerHeight}px` }}
          className="px-3 pb-3 pt-1.5 border-t border-outline bg-surface-muted font-mono text-mono-sm flex flex-col gap-1 overflow-y-auto"
        >
          {consoleLogs.length === 0 ? (
            <div className="text-on-surface-muted/70 text-[11px] py-2">
              Console log buffer cleared.
            </div>
          ) : (
            consoleLogs.map((entry) => {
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
            })
          )}
          <div ref={logsEndRef} />
        </div>
      )}

      {/* Terminal Panel (kept mounted once activated to preserve running /bin/jsh across drawer collapse) */}
      {isCrossOriginIsolated ? (
        hasActivatedTerminal && (
          <div
            id="webcontainer-terminal"
            role="tabpanel"
            aria-labelledby="console-tab-terminal"
            style={{ height: `${drawerHeight}px` }}
            className={`border-t border-outline bg-[#0d0d12] overflow-hidden ${
              isConsoleOpen && activeTab === 'terminal' ? 'block' : 'hidden'
            }`}
          >
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center font-mono text-mono-sm text-on-surface-muted">
                  Loading terminal module...
                </div>
              }
            >
              <LazyWebContainerTerminal
                isVisible={isConsoleOpen && activeTab === 'terminal'}
                restartNonce={restartNonce}
                onStatusChange={setTerminalStatus}
                onLog={appendLog}
              />
            </Suspense>
          </div>
        )
      ) : (
        isConsoleOpen &&
        activeTab === 'terminal' && (
          <div
            id="webcontainer-terminal"
            role="tabpanel"
            aria-labelledby="console-tab-terminal"
            style={{ height: `${drawerHeight}px` }}
            className="px-4 py-3 border-t border-outline bg-surface-muted flex flex-col justify-center gap-2 overflow-y-auto"
          >
            <div className="flex items-start gap-2.5">
              <span
                className="material-symbols-outlined text-[18px] text-warning shrink-0 mt-0.5"
                aria-hidden="true"
              >
                shield_lock
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-mono text-mono-sm text-on-surface font-medium">
                  Interactive terminal requires Cross-Origin Isolation (COOP/COEP)
                </p>
                <p className="font-mono text-[11px] text-on-surface-muted leading-relaxed">
                  This session is running with <code className="text-on-surface">window.crossOriginIsolated === false</code>, so WebContainer shells cannot boot. Serve RepoStitch with{' '}
                  <code className="text-on-surface">Cross-Origin-Opener-Policy: same-origin</code> and{' '}
                  <code className="text-on-surface">Cross-Origin-Embedder-Policy: credentialless</code>{' '}
                  headers to enable <code className="text-on-surface">/bin/jsh</code>. Instant Preview and the Logs tab remain fully usable.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('logs')}
                    className="px-2.5 py-1 rounded bg-surface border border-outline font-mono text-[11px] text-on-surface hover:border-primary/60 transition-colors"
                  >
                    Switch to Logs
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
