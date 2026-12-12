import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { buildDesignContract, DESIGN_PRESET_LIST } from '../../services/designPresets';
import { injectGuaranteedBaseStyles } from '../../services/generativeUiEngine';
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
import {
  BareInput,
  Button,
  Chip,
  Icon,
  IconButton,
  Select,
  StatusDot,
  Tabs,
  colors,
  type IconName,
} from '../../design-system';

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

  const activeSwarmLog =
    swarmSteps.length > 0 ? swarmSteps : productBlueprint.swarmLog ?? [];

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
      const data = event.data as { type?: string; surface?: SurfaceMode } | null;
      if (data?.type === 'repostitch:navigate' && data.surface && validSurfaces.has(data.surface)) {
        setSurfaceMode(data.surface);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [setSurfaceMode]);

  useEffect(() => {
    if (!swarmReplayActive) return;
    if (replayStep >= 4) {
      setSwarmReplayActive(false);
      setReplayStep(0);
      return;
    }
    const timer = window.setTimeout(() => {
      setReplayStep((s) => s + 1);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [swarmReplayActive, replayStep]);

  const startSwarmReplay = () => {
    setPreviewMode('stitch');
    setReplayStep(0);
    setSwarmReplayActive(true);
  };

  const replayFrames = useMemo(() => {
    const isMobileFrame = surfaceMode === 'mobile';
    const primarySlug = workspaceRepos[0]?.slug.split('/').pop() || 'core';
    return [
      {
        stageLabel: 'Scout · Mapping repo capabilities & routes',
        box: isMobileFrame
          ? { left: '26%', top: '12%', width: '48%', height: '22%', dims: '356 × 132' }
          : { left: '6%', top: '10%', width: '88%', height: '26%', dims: '960 × 184' },
        cursors: [
          { name: 'Scout', color: colors.secondary.value, x: '22%', y: '18%', note: `AST ${primarySlug}` },
          { name: 'Architect', color: colors.primary.value, x: '72%', y: '15%', note: 'Grid tokens' },
          { name: 'Inventor', color: colors.success.value, x: '45%', y: '68%', note: 'Copy queue' },
          { name: 'Jerry', color: colors.warning.value, x: '80%', y: '74%', note: 'Standby' },
        ],
      },
      {
        stageLabel: 'Architect · Locking OpenDesign spacing & card grid',
        box: isMobileFrame
          ? { left: '26%', top: '34%', width: '48%', height: '32%', dims: '356 × 224' }
          : { left: '6%', top: '36%', width: '88%', height: '30%', dims: '880 × 248' },
        cursors: [
          { name: 'Scout', color: colors.secondary.value, x: '16%', y: '44%', note: `${workspaceRepos.length} stacks` },
          { name: 'Architect', color: colors.primary.value, x: '54%', y: '40%', note: '1px borders' },
          { name: 'Inventor', color: colors.success.value, x: '74%', y: '48%', note: `Wire ${surfaceMode}` },
          { name: 'Jerry', color: colors.warning.value, x: '34%', y: '78%', note: 'Audit JSX' },
        ],
      },
      {
        stageLabel: 'Inventor · Wiring interactive handlers & live telemetry',
        box: isMobileFrame
          ? { left: '26%', top: '52%', width: '48%', height: '34%', dims: '356 × 260' }
          : { left: '12%', top: '54%', width: '78%', height: '34%', dims: '820 × 220' },
        cursors: [
          { name: 'Scout', color: colors.secondary.value, x: '24%', y: '62%', note: 'Routes bound' },
          { name: 'Architect', color: colors.primary.value, x: '66%', y: '30%', note: 'Contrast OK' },
          { name: 'Inventor', color: colors.success.value, x: '48%', y: '64%', note: 'JS events ✓' },
          { name: 'Jerry', color: colors.warning.value, x: '78%', y: '70%', note: 'Retake pass' },
        ],
      },
      {
        stageLabel: 'Jerry · Retake pass complete — handing off live UI',
        box: isMobileFrame
          ? { left: '24%', top: '8%', width: '52%', height: '84%', dims: '356 × 560 ✓' }
          : { left: '4%', top: '8%', width: '92%', height: '84%', dims: '100% × Auto ✓' },
        cursors: [
          { name: 'Scout', color: colors.secondary.value, x: '14%', y: '20%', note: 'Synced ✓' },
          { name: 'Architect', color: colors.primary.value, x: '82%', y: '22%', note: 'Tokens ✓' },
          { name: 'Inventor', color: colors.success.value, x: '28%', y: '80%', note: 'Interactive ✓' },
          { name: 'Jerry', color: colors.warning.value, x: '68%', y: '82%', note: '0 leaks ✓' },
        ],
      },
    ];
  }, [surfaceMode, workspaceRepos]);

  const currentReplayFrame = replayFrames[Math.min(replayStep, replayFrames.length - 1)];

  const currentVersions = htmlVersions[surfaceMode] ?? [];
  const activeIdx = Math.min(
    activeHtmlVersionIndex[surfaceMode] ?? 0,
    Math.max(0, currentVersions.length - 1)
  );
  const activeVersion = currentVersions[activeIdx];
  const totalRetakes =
    (productBlueprint.retakeCount ?? 0) + (activeVersion?.retakeCount ?? 0);
  const rawHtml = activeVersion?.html ?? '';
  const activeHtml = useMemo(
    () =>
      rawHtml
        ? injectGuaranteedBaseStyles(rawHtml, activeVersion?.presetId ?? designPresetId, workspaceRepos)
        : '',
    [rawHtml, activeVersion?.presetId, designPresetId, workspaceRepos]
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

  const devices: { key: PreviewDevice; icon: IconName; label: string }[] = [
    { key: 'desktop', icon: 'monitor', label: 'Desktop preview' },
    { key: 'tablet', icon: 'tablet', label: 'Tablet preview' },
    { key: 'mobile', icon: 'smartphone', label: 'Mobile preview' },
  ];

  const previewModes: { key: PreviewMode; label: string }[] = [
    { key: 'stitch', label: 'AI Stitch Design' },
    { key: 'webcontainer', label: 'WebContainer Live' },
  ];

  const allSurfaces: { key: SurfaceMode; label: string; icon: IconName }[] = [
    { key: 'landing', label: 'Landing Page', icon: 'globe' },
    { key: 'dashboard', label: 'Dashboard', icon: 'grid' },
    { key: 'mobile', label: 'Mobile App', icon: 'smartphone' },
    { key: 'onboarding', label: 'Onboarding', icon: 'shield' },
    { key: 'pricing', label: 'Pricing', icon: 'card' },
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
                className={`w-7 h-7 rounded-sm ${
                  active
                    ? 'bg-surface-elevated text-on-surface'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <Icon name={dev.icon} className="w-3.5 h-3.5" />
              </IconButton>
            );
          })}
        </div>

        {/* Mode Toggle: AI Stitch Design vs WebContainer Live */}
        <Tabs<PreviewMode>
          aria-label="Preview runtime mode"
          value={previewMode}
          onChange={setPreviewMode}
          size="sm"
          className="bg-surface-muted min-w-0"
          tabClassName="font-mono py-0.5"
          options={previewModes.map((m) => ({
            value: m.key,
            label: m.label,
            icon: (
              <StatusDot
                tone={
                  m.key === 'stitch'
                    ? isGeneratingDesign
                      ? 'warning'
                      : 'primary'
                    : webContainerUrl
                      ? 'success'
                      : 'secondary'
                }
                pulse={m.key === 'stitch' && isGeneratingDesign}
                className="w-1.5 h-1.5"
              />
            ),
          }))}
        />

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
            <Icon name="download" className="w-4 h-4" />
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
            <Icon name="refresh" className="w-4 h-4" />
          </IconButton>
          {webContainerUrl && (
            <a
              href={webContainerUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Open WebContainer preview in New Tab"
              className="inline-flex items-center justify-center w-7 h-7 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon name="external" className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

      {/* 3-Surface Switcher + Design System Preset + Version History */}
      <div className="px-3 py-1.5 border-b border-outline bg-surface-muted flex flex-wrap items-center justify-between gap-2 shrink-0">
        <Tabs<SurfaceMode>
          aria-label="Product surface switcher"
          value={surfaceMode}
          onChange={setSurfaceMode}
          variant="primary"
          size="sm"
          className="flex-wrap"
          options={surfaces.map((s) => ({
            value: s.key,
            label: s.label,
            icon: <Icon name={s.icon} className="w-3.5 h-3.5" />,
          }))}
          trailing={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={openBriefModal}
              title="Edit Product Goal, Target Audience & Screen Toggles"
              className="px-2 py-1 rounded-sm font-mono text-[10px] text-secondary hover:text-secondary"
            >
              + Screens / Brief
            </Button>
          }
        />

        {/* Design System Preset Selector */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <Select
            aria-label="Select Design System Preset"
            controlSize="sm"
            value={designPresetId}
            onChange={(e) => void setDesignPreset(e.target.value as DesignPresetId)}
            options={DESIGN_PRESET_LIST.map((preset) => ({
              value: preset.id,
              label: preset.name,
            }))}
            wrapperClassName="w-auto"
          />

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
            startIcon={<Icon name="palette" className="w-3.5 h-3.5" />}
            className={`px-2 py-1 font-mono text-[11px] ${
              isContractOpen
                ? 'bg-primary-soft border-primary/50 text-on-primary-soft hover:bg-primary-soft'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
            }`}
          >
            Contract
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setIsDossierOpen((v) => !v);
              setIsContractOpen(false);
              setIsArchitectureOpen(false);
            }}
            aria-expanded={isDossierOpen}
            title="Inspect 4-Zone Architecture & Dense Repo Dossier"
            startIcon={<Icon name="network" className="w-3.5 h-3.5" />}
            className={`px-2 py-1 font-mono text-[11px] ${
              isDossierOpen
                ? 'bg-secondary/15 border-secondary/60 text-secondary hover:bg-secondary/15'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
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
            startIcon={<Icon name="folderCode" className="w-3.5 h-3.5" />}
            className={`px-2 py-1 font-mono text-[11px] ${
              isArchitectureOpen
                ? 'bg-success/15 border-success/60 text-success hover:bg-success/15'
                : 'bg-surface border-outline text-on-surface-muted hover:text-on-surface'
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
            startIcon={<Icon name="wand" className="w-3.5 h-3.5" />}
            className="px-2 py-1 font-mono text-[11px] text-secondary"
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setBlueprintExpanded((v) => !v)}
            aria-expanded={blueprintExpanded}
            className="px-1 py-0.5 min-w-0 text-left justify-start hover:bg-transparent hover:opacity-90"
            endIcon={
              <Icon
                name={blueprintExpanded ? 'chevronUp' : 'chevronDown'}
                className="w-3.5 h-3.5 text-on-surface-muted"
              />
            }
          >
            <span className="inline-flex items-center gap-2 min-w-0">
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
            </span>
          </Button>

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
              className="w-6 h-6"
            >
              <Icon name="undo" className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={activeIdx >= currentVersions.length - 1}
              onClick={() => selectHtmlVersion(activeIdx + 1)}
              aria-label="Redo to next version"
              title="Redo to next version"
              className="w-6 h-6"
            >
              <Icon name="redo" className="w-3.5 h-3.5" />
            </IconButton>
            <div className="flex items-center gap-0.5 bg-surface-muted border border-outline rounded p-0.5">
              {currentVersions.slice(-4).map((ver) => {
                const realIdx = currentVersions.indexOf(ver);
                const isActive = realIdx === activeIdx;
                return (
                  <Button
                    key={ver.id}
                    type="button"
                    variant={isActive ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => selectHtmlVersion(realIdx)}
                    title={ver.prompt}
                    className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] shadow-none ${
                      isActive ? 'font-semibold' : ''
                    }`}
                  >
                    {ver.versionLabel}
                  </Button>
                );
              })}
            </div>
            <Button
              type="button"
              variant="outline"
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
                <Icon
                  name={swarmReplayActive ? 'stopCircle' : 'refresh'}
                  className="w-3 h-3"
                />
              }
              className={`ml-1 px-2 py-0.5 font-mono text-[10px] ${
                swarmReplayActive
                  ? 'bg-secondary/20 border-secondary text-secondary'
                  : 'text-on-surface-muted hover:text-on-surface hover:border-secondary'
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
              className="ml-1 px-2 py-0.5 font-mono text-[10px]"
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
                  className="px-1.5 py-0.5 font-mono text-[10px] text-secondary hover:text-secondary"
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
                      className="px-2 py-1 rounded bg-surface-muted border border-outline flex items-start justify-between gap-2 font-mono text-[11px]"
                    >
                      <span
                        className={
                          step.status === 'retake'
                            ? 'text-warning shrink-0'
                            : 'text-success shrink-0'
                        }
                      >
                        [{step.agentName}]
                      </span>
                      <span className="text-on-surface-muted flex-1">{step.summary}</span>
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
                className="px-2.5 py-1 font-mono text-[11px] text-secondary shrink-0"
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
                className="px-2.5 py-1 font-mono text-[11px] text-secondary shrink-0"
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
                className="px-2.5 py-1 font-mono text-[11px] text-secondary shrink-0"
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
            {isGeneratingDesign && (
              <div className="absolute inset-0 z-10 bg-background/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center p-4">
                <Icon name="loader" className="w-6 h-6 text-primary animate-spin" />
                <span className="font-mono text-mono-sm text-on-surface">
                  Synthesizing bespoke {surfaceMode} UI...
                </span>
              </div>
            )}

            <iframe
              key={`${surfaceMode}-${activeVersion?.id}-${designPresetId}-${previewRefreshKey}`}
              srcDoc={activeHtml}
              title={`AI Stitch Design — ${surfaceMode}`}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full h-full flex-1 border-0 bg-background min-h-[380px]"
            />

            {/* Optional Swarm Build Replay Multiplayer Cursor Overlay */}
            {swarmReplayActive && currentReplayFrame && (
              <div
                aria-label="Swarm Build Replay Overlay"
                className="absolute inset-0 z-20 pointer-events-none overflow-hidden bg-background/15"
              >
                {/* Animated Section Blueprint Wireframe Box with W x H callout */}
                <div
                  className="absolute rounded-md border border-dashed border-secondary/80 bg-secondary/5 transition-all duration-700 ease-out"
                  style={{
                    left: currentReplayFrame.box.left,
                    top: currentReplayFrame.box.top,
                    width: currentReplayFrame.box.width,
                    height: currentReplayFrame.box.height,
                  }}
                >
                  <span className="absolute -top-5 left-1 px-1.5 py-0.5 rounded bg-surface/95 border border-secondary/50 font-mono text-[10px] text-secondary shadow">
                    {currentReplayFrame.box.dims}
                  </span>
                </div>

                {/* Animated Multiplayer Agent Cursors */}
                {currentReplayFrame.cursors.map((cursor) => (
                  <div
                    key={cursor.name}
                    className="absolute transition-all duration-700 ease-out flex items-start gap-1"
                    style={{ left: cursor.x, top: cursor.y }}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 18 18"
                      fill="none"
                      aria-hidden="true"
                      className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] shrink-0"
                    >
                      <path
                        d="M2 2L15 7.5L9.2 9.8L7 15.5L2 2Z"
                        fill={cursor.color}
                        stroke={colors.surface.value}
                        strokeWidth="1.2"
                      />
                    </svg>
                    <div
                      className="mt-2 px-2 py-0.5 rounded-full border font-mono text-[10px] font-medium shadow-md whitespace-nowrap flex items-center gap-1 bg-surface-muted/95 text-on-surface"
                      style={{
                        borderColor: cursor.color,
                      }}
                    >
                      <span style={{ color: cursor.color }}>{cursor.name}</span>
                      <span className="text-on-surface-muted">· {cursor.note}</span>
                    </div>
                  </div>
                ))}

                {/* Floating Replay Controls */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-outline-strong shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
                  <span className="w-2 h-2 rounded-full bg-secondary animate-pulse shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[11px] text-on-surface whitespace-nowrap">
                    {Math.min(replayStep + 1, 4)}/4 · {currentReplayFrame.stageLabel}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={startSwarmReplay}
                    className="px-2 py-0.5 font-mono text-[10px] text-secondary"
                  >
                    Replay
                  </Button>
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
                    Skip to Live
                  </Button>
                </div>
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
                  <Icon
                    name={
                      webContainerPhase === 'error'
                        ? 'alertCircle'
                        : webContainerPhase === 'idle'
                          ? 'terminal'
                          : 'loader'
                    }
                    className={`w-5 h-5 ${
                      webContainerPhase === 'error'
                        ? 'text-error'
                        : webContainerPhase === 'idle'
                          ? 'text-secondary'
                          : 'text-secondary animate-spin'
                    }`}
                  />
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
                    startIcon={<Icon name="play" className="w-4 h-4" />}
                    onClick={runStitch}
                  >
                    {webContainerPhase === 'idle' ? 'Run Stitch Now' : 'Retry Stitch'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewMode('stitch')}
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
                <Chip
                  key={chip.label}
                  variant="action"
                  onClick={() => {
                    if (!isGeneratingDesign) void refineDesign(chip.cmd);
                  }}
                  className={isGeneratingDesign ? 'opacity-45 pointer-events-none text-[10px]' : 'text-[10px]'}
                >
                  {chip.label}
                </Chip>
              ))}
            </div>
            <form
              onSubmit={(e) => void handleRefineSubmit(e)}
              className="rounded-md bg-surface/95 border border-outline-strong p-1.5 flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <Icon name="sparkles" className="w-4 h-4 text-primary ml-1.5" />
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
                className="shrink-0"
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
      <Button
        type="button"
        variant="ghost"
        size="sm"
        fullWidth
        onClick={toggleConsole}
        aria-expanded={isConsoleOpen}
        aria-controls="webcontainer-logs"
        className="px-3 py-1.5 rounded-none justify-between hover:bg-surface-elevated"
        endIcon={
          <Icon
            name={isConsoleOpen ? 'chevronDown' : 'chevronUp'}
            className="w-4 h-4 text-on-surface-muted"
          />
        }
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <StatusDot
            tone={
              webContainerPhase === 'error'
                ? 'error'
                : webContainerPhase === 'installing' ||
                    webContainerPhase === 'booting' ||
                    webContainerPhase === 'stitching'
                  ? 'warning'
                  : 'success'
            }
            pulse={
              webContainerPhase === 'installing' ||
              webContainerPhase === 'booting' ||
              webContainerPhase === 'stitching'
            }
          />
          <span className="font-mono text-mono-sm text-on-surface shrink-0">
            Console ({consoleLogs.length})
          </span>
          {!isConsoleOpen && consoleLogs[consoleLogs.length - 1] && (
            <span className="font-mono text-[11px] text-on-surface-muted truncate">
              {consoleLogs[consoleLogs.length - 1].message}
            </span>
          )}
        </span>
      </Button>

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
