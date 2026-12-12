import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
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
  const [isInspectOpen, setIsInspectOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [copiedContract, setCopiedContract] = useState(false);
  const [copiedDossier, setCopiedDossier] = useState(false);
  const [copiedArchitecture, setCopiedArchitecture] = useState(false);
  const [refinePrompt, setRefinePrompt] = useState('');
  const [swarmReplayActive, setSwarmReplayActive] = useState(false);
  const [replayStep, setReplayStep] = useState(0);

  const inspectContainerRef = useRef<HTMLDivElement>(null);
  const inspectTriggerRef = useRef<HTMLButtonElement>(null);
  const inspectMenuRef = useRef<HTMLDivElement>(null);
  const quickAddContainerRef = useRef<HTMLDivElement>(null);
  const quickAddTriggerRef = useRef<HTMLButtonElement>(null);
  const quickAddMenuRef = useRef<HTMLDivElement>(null);

  const quickAddChips = useMemo(
    () => [
      { label: '+ Pricing Table', cmd: 'Add interactive pricing table' },
      { label: '+ Agent Console', cmd: 'Add interactive agent console' },
      { label: '+ Analytics', cmd: 'Add live analytics chart' },
      { label: 'Light Mode', cmd: 'Switch to light mode' },
    ],
    []
  );

  const hasActiveInspectState =
    blueprintExpanded || isContractOpen || isDossierOpen || isArchitectureOpen || swarmReplayActive;

  useEffect(() => {
    if (!isInspectOpen) return;
    const focusTimer = window.requestAnimationFrame(() => {
      const firstItem = inspectMenuRef.current?.querySelector<HTMLElement>(
        '[role="menuitem"], [role="menuitemcheckbox"]'
      );
      firstItem?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsInspectOpen(false);
        inspectTriggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || inspectContainerRef.current?.contains(target)) return;
      const hadFocusInside = inspectContainerRef.current?.contains(document.activeElement);
      setIsInspectOpen(false);
      const isFocusableTarget = Boolean(
        target.closest('button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])')
      );
      if (hadFocusInside && !isFocusableTarget) {
        window.requestAnimationFrame(() => inspectTriggerRef.current?.focus());
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [isInspectOpen]);

  useEffect(() => {
    if (!isQuickAddOpen) return;
    const focusTimer = window.requestAnimationFrame(() => {
      const firstItem = quickAddMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
      firstItem?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsQuickAddOpen(false);
        quickAddTriggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || quickAddContainerRef.current?.contains(target)) return;
      const hadFocusInside = quickAddContainerRef.current?.contains(document.activeElement);
      setIsQuickAddOpen(false);
      const isFocusableTarget = Boolean(
        target.closest('button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])')
      );
      if (hadFocusInside && !isFocusableTarget) {
        window.requestAnimationFrame(() => quickAddTriggerRef.current?.focus());
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [isQuickAddOpen]);

  const handleMenuListKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
    menuEl: HTMLDivElement | null
  ) => {
    if ((event.target as HTMLElement)?.tagName === 'SELECT') return;
    const items = Array.from(
      menuEl?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([disabled]), [role="menuitemcheckbox"]:not([disabled])'
      ) ?? []
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length]?.focus();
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
          { name: 'Scout', color: '#06B6D4', x: '22%', y: '18%', note: `AST ${primarySlug}` },
          { name: 'Architect', color: '#8B5CF6', x: '72%', y: '15%', note: 'Grid tokens' },
          { name: 'Inventor', color: '#10B981', x: '45%', y: '68%', note: 'Copy queue' },
          { name: 'Jerry', color: '#F59E0B', x: '80%', y: '74%', note: 'Standby' },
        ],
      },
      {
        stageLabel: 'Architect · Locking OpenDesign spacing & card grid',
        box: isMobileFrame
          ? { left: '26%', top: '34%', width: '48%', height: '32%', dims: '356 × 224' }
          : { left: '6%', top: '36%', width: '88%', height: '30%', dims: '880 × 248' },
        cursors: [
          { name: 'Scout', color: '#06B6D4', x: '16%', y: '44%', note: `${workspaceRepos.length} stacks` },
          { name: 'Architect', color: '#8B5CF6', x: '54%', y: '40%', note: '1px borders' },
          { name: 'Inventor', color: '#10B981', x: '74%', y: '48%', note: `Wire ${surfaceMode}` },
          { name: 'Jerry', color: '#F59E0B', x: '34%', y: '78%', note: 'Audit JSX' },
        ],
      },
      {
        stageLabel: 'Inventor · Wiring interactive handlers & live telemetry',
        box: isMobileFrame
          ? { left: '26%', top: '52%', width: '48%', height: '34%', dims: '356 × 260' }
          : { left: '12%', top: '54%', width: '78%', height: '34%', dims: '820 × 220' },
        cursors: [
          { name: 'Scout', color: '#06B6D4', x: '24%', y: '62%', note: 'Routes bound' },
          { name: 'Architect', color: '#8B5CF6', x: '66%', y: '30%', note: 'Contrast OK' },
          { name: 'Inventor', color: '#10B981', x: '48%', y: '64%', note: 'JS events ✓' },
          { name: 'Jerry', color: '#F59E0B', x: '78%', y: '70%', note: 'Retake pass' },
        ],
      },
      {
        stageLabel: 'Jerry · Retake pass complete — handing off live UI',
        box: isMobileFrame
          ? { left: '24%', top: '8%', width: '52%', height: '84%', dims: '356 × 560 ✓' }
          : { left: '4%', top: '8%', width: '92%', height: '84%', dims: '100% × Auto ✓' },
        cursors: [
          { name: 'Scout', color: '#06B6D4', x: '14%', y: '20%', note: 'Synced ✓' },
          { name: 'Architect', color: '#8B5CF6', x: '82%', y: '22%', note: 'Tokens ✓' },
          { name: 'Inventor', color: '#10B981', x: '28%', y: '80%', note: 'Interactive ✓' },
          { name: 'Jerry', color: '#F59E0B', x: '68%', y: '82%', note: '0 leaks ✓' },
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
      {/* Top Preview Frame Header (Two Clean Single-Line Rows) */}
      <div className="border-b border-outline bg-surface shrink-0">
        {/* Row 1: Device Icons | Runtime Mode Tabs | Inspect Dropdown + Download + Refresh */}
        <div className="h-10 px-2 border-b border-outline/70 flex items-center justify-between gap-1">
          <div className="flex items-center gap-0.5 p-0.5 rounded bg-surface-muted border border-outline shrink-0">
            {devices.map((dev) => {
              const active = previewDevice === dev.key;
              return (
                <button
                  key={dev.key}
                  type="button"
                  aria-label={dev.label}
                  aria-pressed={active}
                  onClick={() => setPreviewDevice(dev.key)}
                  className={`p-1 rounded-sm shrink-0 transition-colors duration-state-change ease-state-change ${
                    active
                      ? 'bg-surface-elevated text-on-surface'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px] block" aria-hidden="true">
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
            className="flex items-center p-0.5 rounded bg-surface-muted border border-outline shrink-0"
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
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm font-label text-[11px] whitespace-nowrap shrink-0 transition-colors duration-state-change ease-state-change ${
                    active
                      ? 'bg-primary-soft/80 text-on-primary-soft border border-primary/50'
                      : 'text-on-surface-muted hover:text-on-surface border border-transparent'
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
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right: Inspect Dropdown + Download + Refresh */}
          <div className="flex items-center gap-0.5 shrink-0">
            <div ref={inspectContainerRef} className="relative shrink-0">
              <button
                ref={inspectTriggerRef}
                type="button"
                aria-expanded={isInspectOpen}
                aria-haspopup="menu"
                aria-controls="preview-inspect-menu"
                onClick={() => {
                  setIsInspectOpen((v) => !v);
                  setIsQuickAddOpen(false);
                }}
                className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded border font-label text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                  isInspectOpen || hasActiveInspectState
                    ? 'bg-surface-elevated border-primary/60 text-on-surface'
                    : 'bg-surface-muted border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
                }`}
              >
                {hasActiveInspectState && (
                  <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                )}
                <span>Inspect</span>
                <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">
                  {isInspectOpen ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {isInspectOpen && (
                <div
                  id="preview-inspect-menu"
                  ref={inspectMenuRef}
                  role="menu"
                  aria-label="Inspect preview panels and tools"
                  onKeyDown={(e) => handleMenuListKeyDown(e, inspectMenuRef.current)}
                  className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-md bg-surface border border-outline-strong shadow-[0_12px_32px_rgba(0,0,0,0.6)] p-2 space-y-2"
                >
                  {/* Design System Preset Picker */}
                  <div className="space-y-1 px-1 pb-2 border-b border-outline/80">
                    <label
                      htmlFor="inspect-design-preset"
                      className="block font-mono text-[10px] uppercase tracking-wider text-on-surface-muted"
                    >
                      Design Preset
                    </label>
                    <select
                      id="inspect-design-preset"
                      aria-label="Select Design System Preset"
                      value={designPresetId}
                      onChange={(e) => void setDesignPreset(e.target.value as DesignPresetId)}
                      className="w-full px-2 py-1 rounded bg-surface-muted border border-outline font-mono text-[11px] text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
                    >
                      {DESIGN_PRESET_LIST.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Inspection Drawers */}
                  <div className="space-y-0.5">
                    <div className="px-1 pb-0.5 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                      Panels
                    </div>
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={blueprintExpanded}
                      onClick={() => {
                        setBlueprintExpanded((v) => !v);
                        setIsContractOpen(false);
                        setIsDossierOpen(false);
                        setIsArchitectureOpen(false);
                        setIsInspectOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] transition-colors focus:outline-none focus:bg-surface-elevated ${
                        blueprintExpanded
                          ? 'bg-primary-soft/70 text-on-primary-soft'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[14px] shrink-0" aria-hidden="true">
                          description
                        </span>
                        <span className="truncate">Blueprint</span>
                      </span>
                      <span className="text-[10px] shrink-0 text-on-surface-muted">
                        {blueprintExpanded ? 'Active' : productBlueprint.productName.slice(0, 12)}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isContractOpen}
                      onClick={() => {
                        setIsContractOpen((v) => !v);
                        setBlueprintExpanded(false);
                        setIsDossierOpen(false);
                        setIsArchitectureOpen(false);
                        setIsInspectOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] transition-colors focus:outline-none focus:bg-surface-elevated ${
                        isContractOpen
                          ? 'bg-primary-soft/70 text-on-primary-soft'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          palette
                        </span>
                        <span>Contract</span>
                      </span>
                      {isContractOpen && (
                        <span className="text-[10px] text-on-primary-soft font-semibold">Active</span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isDossierOpen}
                      onClick={() => {
                        setIsDossierOpen((v) => !v);
                        setBlueprintExpanded(false);
                        setIsContractOpen(false);
                        setIsArchitectureOpen(false);
                        setIsInspectOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] transition-colors focus:outline-none focus:bg-surface-elevated ${
                        isDossierOpen
                          ? 'bg-secondary/15 text-secondary'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          account_tree
                        </span>
                        <span>4-Zone</span>
                      </span>
                      {isDossierOpen && (
                        <span className="text-[10px] text-secondary font-semibold">Active</span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={isArchitectureOpen}
                      onClick={() => {
                        setIsArchitectureOpen((v) => !v);
                        setBlueprintExpanded(false);
                        setIsContractOpen(false);
                        setIsDossierOpen(false);
                        setIsInspectOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] transition-colors focus:outline-none focus:bg-surface-elevated ${
                        isArchitectureOpen
                          ? 'bg-success/15 text-success'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          folder_code
                        </span>
                        <span>Arch / Ship</span>
                      </span>
                      {isArchitectureOpen && (
                        <span className="text-[10px] text-success font-semibold">Active</span>
                      )}
                    </button>
                  </div>

                  {/* Swarm Actions */}
                  <div className="pt-1.5 border-t border-outline/80 space-y-0.5">
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={swarmReplayActive}
                      onClick={() => {
                        if (swarmReplayActive) {
                          setSwarmReplayActive(false);
                        } else {
                          startSwarmReplay();
                        }
                        setIsInspectOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] transition-colors focus:outline-none focus:bg-surface-elevated ${
                        swarmReplayActive
                          ? 'bg-secondary/15 text-secondary'
                          : 'text-on-surface hover:bg-surface-elevated'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          {swarmReplayActive ? 'stop_circle' : 'replay'}
                        </span>
                        <span>Swarm Replay</span>
                      </span>
                      {swarmReplayActive && (
                        <span className="text-[10px] text-secondary font-semibold">Playing</span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSynthesizing}
                      onClick={() => {
                        setIsInspectOpen(false);
                        void inventProduct();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] text-on-surface hover:bg-surface-elevated focus:outline-none focus:bg-surface-elevated transition-colors disabled:opacity-50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          auto_awesome
                        </span>
                        <span>{isSynthesizing ? 'Synthesizing...' : 'Invent'}</span>
                      </span>
                      <span className="text-[10px] text-on-surface-muted">Re-run</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              title="Download active HTML"
              aria-label="Download generated HTML"
              onClick={handleDownloadHtml}
              className="p-1 rounded-sm shrink-0 text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
            >
              <span className="material-symbols-outlined text-[16px] block" aria-hidden="true">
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
              className="p-1 rounded-sm shrink-0 text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
            >
              <span className="material-symbols-outlined text-[16px] block" aria-hidden="true">
                refresh
              </span>
            </button>
            {webContainerUrl && (
              <a
                href={webContainerUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Open WebContainer preview in New Tab"
                className="p-1 rounded-sm shrink-0 text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
              >
                <span className="material-symbols-outlined text-[16px] block" aria-hidden="true">
                  open_in_new
                </span>
              </a>
            )}
          </div>
        </div>

        {/* Row 2: Surface Tabs | Version Pill + Undo + Pinned Generate & Build All */}
        <div className="h-9 px-2 bg-surface-muted flex items-center justify-between gap-1">
          <div
            role="tablist"
            aria-label="Product surface switcher"
            className="flex items-center gap-0.5 min-w-0 overflow-x-auto"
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
                  className={`px-1.5 py-1 rounded-sm font-label text-[10.5px] whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-primary-soft text-on-primary-soft border border-primary/50'
                      : 'text-on-surface-muted hover:text-on-surface border border-transparent'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={openBriefModal}
              title="Edit Product Goal, Target Audience & Screen Toggles"
              className="px-1 py-1 rounded-sm font-label text-[10.5px] text-secondary hover:bg-surface-elevated whitespace-nowrap shrink-0 transition-colors"
            >
              + Brief
            </button>
          </div>

          {/* Right: Version Pill + Undo + Pinned Generate + Build All */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-surface border border-outline shrink-0">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => selectHtmlVersion(activeIdx - 1)}
                title="Undo to previous version"
                aria-label="Undo to previous version"
                className="p-0.5 rounded-full text-on-surface-muted hover:text-on-surface disabled:opacity-30 shrink-0"
              >
                <span className="material-symbols-outlined text-[12px] block" aria-hidden="true">
                  undo
                </span>
              </button>
              <button
                type="button"
                disabled={currentVersions.length <= 1}
                onClick={() =>
                  selectHtmlVersion((activeIdx + 1) % Math.max(1, currentVersions.length))
                }
                title={
                  currentVersions.length > 1
                    ? `${activeVersion?.prompt || 'Active version'} (click to cycle ${currentVersions.length} versions)`
                    : activeVersion?.prompt || 'Active version'
                }
                className="px-0.5 rounded-full font-mono text-[10px] text-on-surface-muted hover:text-on-surface whitespace-nowrap shrink-0 disabled:cursor-default"
              >
                {activeVersion?.versionLabel || 'v1'}
              </button>
              <button
                type="button"
                disabled={activeIdx >= currentVersions.length - 1}
                onClick={() => selectHtmlVersion(activeIdx + 1)}
                title="Redo to next version"
                aria-label="Redo to next version"
                className="p-0.5 rounded-full text-on-surface-muted hover:text-on-surface disabled:opacity-30 shrink-0"
              >
                <span className="material-symbols-outlined text-[12px] block" aria-hidden="true">
                  redo
                </span>
              </button>
            </div>

            <button
              type="button"
              disabled={isGeneratingDesign || isSynthesizing}
              onClick={() => void generateDesign()}
              title="Generate bespoke interactive UI for current surface"
              className="inline-flex items-center px-1.5 py-1 rounded bg-surface border border-outline-strong font-label text-[11px] text-on-surface hover:border-secondary whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              {isGeneratingDesign ? 'Designing...' : 'Generate'}
            </button>

            <button
              type="button"
              disabled={isGeneratingDesign || isSynthesizing}
              onClick={() => void generateAllSelectedScreens()}
              title={`Build all ${productBrief.selectedScreens.length} screens from Product Brief`}
              className="inline-flex items-center px-1.5 py-1 rounded bg-primary text-on-primary font-label text-[11px] font-semibold hover:bg-on-primary-soft whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              Build All ({productBrief.selectedScreens.length})
            </button>
          </div>
        </div>

        {/* Collapsible Inspection Drawers (rendered below Row 2 when toggled via Inspect menu) */}
        {blueprintExpanded && (
          <div className="px-3 pb-3 pt-2 border-t border-outline bg-surface/95 space-y-2.5 text-xs max-h-56 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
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
              </div>
              <button
                type="button"
                aria-label="Close Blueprint panel"
                onClick={() => setBlueprintExpanded(false)}
                className="p-0.5 rounded text-on-surface-muted hover:text-on-surface shrink-0"
              >
                <span className="material-symbols-outlined text-[15px] block" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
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
                    setBlueprintExpanded(false);
                    setIsContractOpen(false);
                    setIsArchitectureOpen(false);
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
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyContract()}
                  className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
                >
                  {copiedContract ? 'Copied!' : 'Copy Contract JSON'}
                </button>
                <button
                  type="button"
                  aria-label="Close Contract panel"
                  onClick={() => setIsContractOpen(false)}
                  className="p-0.5 rounded text-on-surface-muted hover:text-on-surface shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px] block" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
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
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyDossier()}
                  className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
                >
                  {copiedDossier ? 'Copied!' : 'Copy Dossier'}
                </button>
                <button
                  type="button"
                  aria-label="Close 4-Zone panel"
                  onClick={() => setIsDossierOpen(false)}
                  className="p-0.5 rounded text-on-surface-muted hover:text-on-surface shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px] block" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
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
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyArchitecture()}
                  className="px-2.5 py-1 rounded bg-surface border border-outline-strong font-mono text-[11px] text-secondary hover:border-secondary shrink-0"
                >
                  {copiedArchitecture ? 'Copied!' : 'Copy Arch JSON'}
                </button>
                <button
                  type="button"
                  aria-label="Close Arch / Ship panel"
                  onClick={() => setIsArchitectureOpen(false)}
                  className="p-0.5 rounded text-on-surface-muted hover:text-on-surface shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px] block" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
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
      <div className="flex-1 p-2.5 overflow-hidden flex flex-col gap-2 min-h-[360px] lg:min-h-0">
        {previewMode === 'stitch' ? (
          <div
            className={`${deviceWidthClass} flex-1 min-h-0 rounded-md bg-background border border-outline-strong overflow-hidden relative flex flex-col`}
          >
            {isGeneratingDesign && (
              <div className="absolute inset-0 z-10 bg-background/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center p-4">
                <span className="material-symbols-outlined text-[24px] text-primary animate-spin" aria-hidden="true">
                  progress_activity
                </span>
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
              className="w-full h-full flex-1 border-0 bg-background min-h-0"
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
                        stroke="#09090B"
                        strokeWidth="1.2"
                      />
                    </svg>
                    <div
                      className="mt-2 px-2 py-0.5 rounded-full border font-mono text-[10px] font-medium shadow-md whitespace-nowrap flex items-center gap-1"
                      style={{
                        backgroundColor: 'rgba(18, 18, 21, 0.92)',
                        borderColor: cursor.color,
                        color: '#FAFAFA',
                      }}
                    >
                      <span style={{ color: cursor.color }}>{cursor.name}</span>
                      <span className="text-[#A1A1AA]">· {cursor.note}</span>
                    </div>
                  </div>
                ))}

                {/* Floating Replay Controls */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-outline-strong shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
                  <span className="w-2 h-2 rounded-full bg-secondary animate-pulse shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[11px] text-on-surface whitespace-nowrap">
                    {Math.min(replayStep + 1, 4)}/4 · {currentReplayFrame.stageLabel}
                  </span>
                  <button
                    type="button"
                    onClick={startSwarmReplay}
                    className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-secondary hover:border-secondary"
                  >
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSwarmReplayActive(false);
                      setReplayStep(0);
                    }}
                    className="px-2 py-0.5 rounded bg-primary text-on-primary font-mono text-[10px] hover:bg-on-primary-soft"
                  >
                    Skip to Live
                  </button>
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

        {/* Floating Stitch-Style "Refine Design" Prompt Bar with on-demand Quick Add popover */}
        {previewMode === 'stitch' && (
          <div ref={quickAddContainerRef} className="relative shrink-0">
            {isQuickAddOpen && (
              <div
                id="quick-add-popover"
                ref={quickAddMenuRef}
                role="menu"
                aria-label="Quick add prompt suggestions"
                onKeyDown={(e) => handleMenuListKeyDown(e, quickAddMenuRef.current)}
                className="absolute bottom-full left-0 mb-2 z-30 w-56 rounded-md bg-surface border border-outline-strong shadow-[0_12px_28px_rgba(0,0,0,0.6)] p-1.5 space-y-0.5"
              >
                <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-on-surface-muted">
                  Quick Add
                </div>
                {quickAddChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    role="menuitem"
                    disabled={isGeneratingDesign}
                    onClick={() => {
                      setIsQuickAddOpen(false);
                      void refineDesign(chip.cmd);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left font-mono text-[11px] text-on-surface hover:bg-surface-elevated focus:outline-none focus:bg-surface-elevated transition-colors disabled:opacity-45"
                  >
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => void handleRefineSubmit(e)}
              className="rounded-md bg-surface/95 border border-outline-strong p-1.5 flex items-center gap-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <button
                ref={quickAddTriggerRef}
                type="button"
                aria-label="Quick add prompt suggestions"
                aria-expanded={isQuickAddOpen}
                aria-haspopup="menu"
                aria-controls="quick-add-popover"
                title="Quick add suggestions"
                onClick={() => {
                  setIsQuickAddOpen((v) => !v);
                  setIsInspectOpen(false);
                }}
                className={`w-7 h-7 rounded border flex items-center justify-center shrink-0 transition-colors ${
                  isQuickAddOpen
                    ? 'bg-primary-soft border-primary/60 text-on-primary-soft'
                    : 'bg-surface-elevated border-outline-strong text-on-surface hover:border-primary/60'
                }`}
              >
                <span className="material-symbols-outlined text-[16px] block" aria-hidden="true">
                  add
                </span>
              </button>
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
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-surface-elevated transition-colors duration-state-change ease-state-change"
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
