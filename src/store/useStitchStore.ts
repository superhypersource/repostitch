import { create } from 'zustand';
import type {
  ActiveRunState,
  ConsoleLogEntry,
  DesignPresetId,
  ExternalContextUrl,
  GitHubUser,
  PreviewDevice,
  PreviewMode,
  ProductBlueprint,
  ProductScreenBrief,
  RefinementTurn,
  RepoAccent,
  RepoItem,
  RepoLibraryTab,
  RunStopReason,
  RunSummary,
  RuntimePreviewError,
  StitchHtmlVersion,
  SurfaceMode,
  SwarmStepEntry,
  ViewMode,
  WebContainerPhase,
} from '../types/repostitch';
import {
  buildCombinedArchitectureDossierSummary,
  buildFourZoneArchitecture,
} from '../services/slashGraphDossier';
import {
  createPlaceholderRepo,
  fetchGitHubRepo,
  fetchUserPrivateRepos,
  getStoredGitHubToken,
  parseGitHubRepoUrl,
  PRESET_REPOS,
  setStoredGitHubToken,
  validateGitHubToken,
} from '../services/github';
import {
  DEFAULT_GEMINI_MODEL,
  getStoredGeminiKey,
  getStoredLlmConfig,
  getStoredLlmProvider,
  getStoredOpenRouterKey,
  getStoredOpenRouterModel,
  hasActiveLlmKey,
  setStoredGeminiKey,
  setStoredLlmProvider,
  setStoredOpenRouterKey,
  setStoredOpenRouterModel,
  type LlmConfig,
  type LlmProviderId,
} from '../services/llmProvider';
import {
  decodeWorkspaceSnapshot,
  encodeWorkspaceSnapshot,
  loadLocalWorkspaceSnapshot,
  saveLocalWorkspaceSnapshot,
  type WorkspaceShareSnapshot,
} from '../services/shareState';
import { escapeHtml, nowTime } from '../lib/format';
import {
  DEFAULT_MAX_SCREEN_ITERATIONS,
  sharedRunController,
  type RunLease,
} from '../services/runController';
import { loadWebContainerModule } from '../services/webcontainerLoader';

type ProductSynthesizerModule = typeof import('../services/productSynthesizer');
type GenerativeUiEngineModule = typeof import('../services/generativeUiEngine');

let productSynthesizerModule: ProductSynthesizerModule | null = null;
let productSynthesizerPromise: Promise<ProductSynthesizerModule> | null = null;
let generativeUiEngineModule: GenerativeUiEngineModule | null = null;
let generativeUiEnginePromise: Promise<GenerativeUiEngineModule> | null = null;

function loadProductSynthesizer(): Promise<ProductSynthesizerModule> {
  if (!productSynthesizerPromise) {
    productSynthesizerPromise = import('../services/productSynthesizer')
      .then((mod) => {
        productSynthesizerModule = mod;
        return mod;
      })
      .catch((err) => {
        productSynthesizerPromise = null;
        throw err;
      });
  }
  return productSynthesizerPromise;
}

function loadGenerativeUiEngine(): Promise<GenerativeUiEngineModule> {
  if (!generativeUiEnginePromise) {
    generativeUiEnginePromise = import('../services/generativeUiEngine')
      .then((mod) => {
        generativeUiEngineModule = mod;
        return mod;
      })
      .catch((err) => {
        generativeUiEnginePromise = null;
        throw err;
      });
  }
  return generativeUiEnginePromise;
}

function loadWorkspaceEngines(): Promise<[ProductSynthesizerModule, GenerativeUiEngineModule]> {
  return Promise.all([loadProductSynthesizer(), loadGenerativeUiEngine()]);
}

export interface CanvasConnection {
  id: string;
  source: string;
  target: string;
  accent: RepoAccent;
}

export interface CanvasSnapshot {
  workspaceRepos: RepoItem[];
  connections: CanvasConnection[];
  nodePositions: Record<string, { x: number; y: number }>;
  label: string;
}

const MAX_CANVAS_HISTORY = 20;
const MAX_REFINEMENT_HISTORY = 12;
const MAX_RUNTIME_REPAIR_ATTEMPTS = 2;

function createEmptyRefinementHistory(): Record<SurfaceMode, RefinementTurn[]> {
  return {
    landing: [],
    dashboard: [],
    mobile: [],
    onboarding: [],
    pricing: [],
  };
}

function getLlmConfigFromState(state: StitchState): LlmConfig {
  return {
    provider: state.llmProvider,
    geminiApiKey: state.geminiApiKey,
    openRouterApiKey: state.openRouterApiKey,
    openRouterModel: state.openRouterModel,
  };
}

function createCanvasSnapshot(state: StitchState, label: string): CanvasSnapshot {
  return {
    workspaceRepos: state.workspaceRepos,
    connections: state.connections,
    nodePositions: { ...state.nodePositions },
    label,
  };
}

function pushCanvasHistory(state: StitchState, label: string) {
  const snapshot = createCanvasSnapshot(state, label);
  return {
    canvasUndoStack: [...state.canvasUndoStack, snapshot].slice(-MAX_CANVAS_HISTORY),
    canvasRedoStack: [] as CanvasSnapshot[],
    canvasUndoToast: { id: Date.now(), message: label },
  };
}

interface StitchState {
  projectTitle: string;
  landingRepos: string[];
  workspaceRepos: RepoItem[];
  libraryRepos: RepoItem[];
  privateRepos: RepoItem[];
  connections: CanvasConnection[];
  nodePositions: Record<string, { x: number; y: number }>;
  canvasUndoStack: CanvasSnapshot[];
  canvasRedoStack: CanvasSnapshot[];
  canvasUndoToast: { id: number; message: string } | null;
  inspectedRepoId: string | null;
  isExportModalOpen: boolean;
  isGitHubModalOpen: boolean;
  isImportSheetModalOpen: boolean;
  isGeminiModalOpen: boolean;
  isBriefModalOpen: boolean;
  githubToken: string | null;
  githubUser: GitHubUser | null;
  geminiApiKey: string | null;
  openRouterApiKey: string | null;
  llmProvider: LlmProviderId;
  openRouterModel: string;
  productBrief: ProductScreenBrief;
  viewMode: ViewMode;
  previewMode: PreviewMode;
  surfaceMode: SurfaceMode;
  previewDevice: PreviewDevice;
  designPresetId: DesignPresetId;
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>;
  activeHtmlVersionIndex: Record<SurfaceMode, number>;
  refinementHistory: Record<SurfaceMode, RefinementTurn[]>;
  lastRuntimeError: RuntimePreviewError | null;
  runtimeRepairAttempts: Record<string, number>;
  isGeneratingDesign: boolean;
  productBlueprint: ProductBlueprint;
  externalContextUrls: ExternalContextUrl[];
  swarmSteps: SwarmStepEntry[];
  isSynthesizing: boolean;
  activeRun: ActiveRunState | null;
  lastRunSummary: RunSummary | null;
  lastRunStopReason: RunStopReason | null;
  maxScreenIterations: number;
  repoLibraryTab: RepoLibraryTab;
  repoSearchQuery: string;
  consoleLogs: ConsoleLogEntry[];
  isConsoleOpen: boolean;
  webContainerStatus: 'ready' | 'booting' | 'error';
  webContainerPhase: WebContainerPhase;
  webContainerUrl: string | null;
  webContainerError: string | null;
  allowRemix: boolean;
  previewRefreshKey: number;
  hmrLatencyMs: number;

  // Actions
  setProjectTitle: (title: string) => void;
  setLandingRepos: (repos: string[]) => void;
  addLandingRepo: (input: string) => void;
  removeLandingRepo: (slug: string) => void;
  launchWorkspaceWithRepos: (
    slugs: string[],
    webUrls?: ExternalContextUrl[],
    options?: {
      projectTitle?: string;
      prompt?: string;
      presetId?: DesignPresetId;
      autoBuild?: boolean;
    }
  ) => Promise<void>;
  addRepoToCanvas: (input: string) => Promise<void>;
  retryRepoFetch: (repoId: string) => Promise<void>;
  removeRepoFromCanvas: (repoId: string) => void;
  clearCanvasRepos: () => void;
  removeInvalidCanvasRepos: () => void;
  undoCanvas: () => void;
  redoCanvas: () => void;
  dismissCanvasUndoToast: () => void;
  toggleComponentSelection: (repoId: string, componentId: string) => void;
  setRepoBranch: (repoId: string, branch: string) => Promise<void>;
  refreshRepoFromGitHub: (repoId: string) => Promise<void>;
  updateRepoSettings: (
    repoId: string,
    updates: Partial<Pick<RepoItem, 'mockDataMode' | 'inheritTailwindTokens' | 'overrideDarkTheme'>>
  ) => void;
  updateNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  connectRepoToMaster: (sourceRepoId: string) => void;
  removeConnection: (connectionId: string) => void;
  autoLayout: () => void;
  runStitch: () => void;
  autoStitch: () => Promise<void>;
  inventProduct: () => Promise<void>;
  generateDesign: (surfaceOverride?: SurfaceMode) => Promise<void>;
  generateAllSelectedScreens: (options?: { maxIterations?: number }) => Promise<void>;
  refineDesign: (instruction: string) => Promise<void>;
  cancelActiveRun: () => void;
  cancelActiveAiRun: () => void;
  handlePreviewRuntimeError: (error: RuntimePreviewError) => Promise<void>;
  setDesignPreset: (presetId: DesignPresetId) => Promise<void>;
  selectHtmlVersion: (index: number) => void;
  importReposFromSheet: (slugs: string[], webUrls?: ExternalContextUrl[]) => Promise<void>;
  addExternalContextUrls: (urls: ExternalContextUrl[]) => void;
  openInspector: (repoId: string) => void;
  closeInspector: () => void;
  openExportModal: () => void;
  closeExportModal: () => void;
  openGitHubModal: () => void;
  closeGitHubModal: () => void;
  openImportSheetModal: () => void;
  closeImportSheetModal: () => void;
  openGeminiModal: () => void;
  closeGeminiModal: () => void;
  openBriefModal: () => void;
  closeBriefModal: () => void;
  updateProductBrief: (updates: Partial<ProductScreenBrief>) => void;
  proposeBriefFromRepos: () => ProductScreenBrief;
  saveLlmSettings: (settings: {
    provider: LlmProviderId;
    geminiApiKey: string | null;
    openRouterApiKey: string | null;
    openRouterModel: string;
  }) => void;
  connectGitHubToken: (token: string) => Promise<void>;
  disconnectGitHub: () => void;
  hydrateGitHubSession: () => Promise<void>;
  setViewMode: (mode: ViewMode) => void;
  setPreviewMode: (mode: PreviewMode) => void;
  setSurfaceMode: (mode: SurfaceMode) => void;
  setPreviewDevice: (device: PreviewDevice) => void;
  setRepoLibraryTab: (tab: RepoLibraryTab) => void;
  setRepoSearchQuery: (query: string) => void;
  toggleConsole: () => void;
  setAllowRemix: (allow: boolean) => void;
  refreshPreview: () => void;
  appendLog: (type: ConsoleLogEntry['type'], message: string) => void;
  bootWebContainer: () => Promise<void>;
  ensureWorkspaceInitialized: () => Promise<void>;
  buildShareableUrl: () => string;
  restoreFromShareHashOrStorage: () => Promise<boolean>;
}

const DEFAULT_WORKSPACE_REPOS: RepoItem[] = [
  PRESET_REPOS['shadcn/ui'],
  PRESET_REPOS['vercel/ai-chatbot'],
  PRESET_REPOS['tldraw/tldraw'],
];

const DEFAULT_LIBRARY_REPOS: RepoItem[] = [
  PRESET_REPOS['shadcn/ui'],
  PRESET_REPOS['vercel/ai-chatbot'],
  PRESET_REPOS['tldraw/tldraw'],
  PRESET_REPOS['vuejs/core'],
];

function computeDefaultPositions(repos: RepoItem[]): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const spacingY = 128;
  const totalHeight = Math.max(0, (repos.length - 1) * spacingY);
  const startY = 40;

  repos.forEach((repo, index) => {
    positions[repo.id] = {
      x: 24,
      y: startY + index * spacingY,
    };
  });

  positions['stitched-frontend'] = {
    x: 410,
    y: startY + Math.max(100, totalHeight / 2 - 12),
  };

  return positions;
}

function createEmptyBlueprint(projectTitle: string): ProductBlueprint {
  return {
    productName: projectTitle,
    tagline: 'Stitched multi-repository web application',
    targetAudience: 'Builders, engineers, and product teams',
    coreProblemSolved: 'Unifying multiple open-source repositories into a single live frontend',
    synthesizedBy: 'local',
    generatedAt: '',
    repoRoleMap: [],
    landing: {
      heroHeadline: projectTitle,
      heroSubheadline: 'Stitched multi-repository web application',
      primaryCta: 'Launch Workspace',
      secondaryCta: 'Inspect Architecture',
      features: [],
      pricingTiers: [],
    },
    dashboard: {
      navItems: ['Overview', 'Repositories', 'Architecture', 'Console'],
      kpis: [],
      primaryActionLabel: 'Run Stitch',
      modules: [],
    },
    mobile: {
      tabs: ['Home', 'Repos', 'Live'],
      greeting: projectTitle,
      quickActions: ['Preview', 'Export'],
      cards: [],
    },
  };
}

function createEmptyHtmlVersions(): Record<SurfaceMode, StitchHtmlVersion[]> {
  return {
    landing: [],
    dashboard: [],
    mobile: [],
    onboarding: [],
    pricing: [],
  };
}

function buildImmediatePreviewHtml(
  projectTitle: string,
  repos: RepoItem[],
  surface: SurfaceMode
): string {
  const safeTitle = escapeHtml(projectTitle || 'RepoStitch Workspace');
  const repoList =
    repos.length > 0
      ? repos.map((r) => `<li><code>${escapeHtml(r.slug)}</code></li>`).join('')
      : '<li>No repositories linked</li>';
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${safeTitle} · ${surface}</title><style>body{margin:0;padding:24px;background:#09090b;color:#fafafa;font-family:system-ui,sans-serif}h1{font-size:20px;margin:0 0 8px}p{color:#a1a1aa;margin:0 0 16px}ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}li{padding:6px 10px;border:1px solid #27272a;border-radius:6px;background:#18181b;font-size:13px}</style></head><body><main><h1>${safeTitle}</h1><p>Syncing ${surface} preview for ${repos.length} linked repositories…</p><ul>${repoList}</ul></main></body></html>`;
}

function buildImmediateHtmlVersions(
  projectTitle: string,
  repos: RepoItem[],
  presetId: DesignPresetId
): Record<SurfaceMode, StitchHtmlVersion[]> {
  const ts = nowTime();
  const makeEntry = (surface: SurfaceMode): StitchHtmlVersion[] => [
    {
      id: `v1-${surface}-${Date.now()}`,
      versionLabel: 'v1',
      html: buildImmediatePreviewHtml(projectTitle, repos, surface),
      prompt: `Syncing ${surface} preview`,
      presetId,
      source: 'local',
      timestamp: ts,
    },
  ];
  return {
    landing: makeEntry('landing'),
    dashboard: makeEntry('dashboard'),
    mobile: makeEntry('mobile'),
    onboarding: makeEntry('onboarding'),
    pricing: makeEntry('pricing'),
  };
}

function buildInitialHtmlVersions(
  blueprint: ProductBlueprint,
  repos: RepoItem[],
  presetId: DesignPresetId,
  buildLocalStitchHtml: GenerativeUiEngineModule['buildLocalStitchHtml']
): Record<SurfaceMode, StitchHtmlVersion[]> {
  const ts = nowTime();
  return {
    landing: [
      {
        id: `v1-landing-${Date.now()}`,
        versionLabel: 'v1',
        html: buildLocalStitchHtml({ blueprint, repos, surface: 'landing', presetId }),
        prompt: 'Initial synthesized landing page',
        presetId,
        source: 'local',
        timestamp: ts,
      },
    ],
    dashboard: [
      {
        id: `v1-dashboard-${Date.now()}`,
        versionLabel: 'v1',
        html: buildLocalStitchHtml({ blueprint, repos, surface: 'dashboard', presetId }),
        prompt: 'Initial synthesized dashboard',
        presetId,
        source: 'local',
        timestamp: ts,
      },
    ],
    mobile: [
      {
        id: `v1-mobile-${Date.now()}`,
        versionLabel: 'v1',
        html: buildLocalStitchHtml({ blueprint, repos, surface: 'mobile', presetId }),
        prompt: 'Initial synthesized mobile app',
        presetId,
        source: 'local',
        timestamp: ts,
      },
    ],
    onboarding: [
      {
        id: `v1-onboarding-${Date.now()}`,
        versionLabel: 'v1',
        html: buildLocalStitchHtml({ blueprint, repos, surface: 'onboarding', presetId }),
        prompt: 'Initial synthesized onboarding & auth flow',
        presetId,
        source: 'local',
        timestamp: ts,
      },
    ],
    pricing: [
      {
        id: `v1-pricing-${Date.now()}`,
        versionLabel: 'v1',
        html: buildLocalStitchHtml({ blueprint, repos, surface: 'pricing', presetId }),
        prompt: 'Initial synthesized pricing & workflow builder',
        presetId,
        source: 'local',
        timestamp: ts,
      },
    ],
  };
}

function buildProposedBrief(
  repos: RepoItem[],
  presetId: DesignPresetId,
  llmConfig: LlmConfig
): ProductScreenBrief {
  const combined = repos
    .map((r) => `${r.slug} ${r.description} ${r.architectureLayer} ${r.framework}`)
    .join(' ')
    .toLowerCase();

  let goalPreset: ProductScreenBrief['productGoalPreset'] = 'saas';
  let productGoal = `Unified web application combining ${repos.map((r) => r.repo).slice(0, 3).join(', ')} into an end-to-end user product`;
  let targetAudience = 'Product engineers, teams, and power users seeking a unified workflow';

  if (/ai|agent|llm|mcp|chat|copilot|rag|nemotron/.test(combined)) {
    goalPreset = 'ai-workspace';
    productGoal = `AI Agent Workspace & Collaborative Studio uniting ${repos.map((r) => r.repo).slice(0, 3).join(' + ')} with live tool execution`;
    targetAudience = 'AI builders, product teams, and operators orchestrating multi-agent workflows';
  } else if (/shop|commerce|market|store|pay|stripe/.test(combined)) {
    goalPreset = 'marketplace';
    productGoal = `Interactive SaaS Marketplace & Operator Portal powered by ${repos.map((r) => r.repo).slice(0, 3).join(' + ')}`;
    targetAudience = 'Merchants, buyers, and marketplace operators';
  } else if (/canvas|draw|editor|design|media|creator|video|blog|docs/.test(combined)) {
    goalPreset = 'creator-tool';
    productGoal = `Interactive Creator Studio & Visual Workspace combining ${repos.map((r) => r.repo).slice(0, 3).join(' + ')}`;
    targetAudience = 'Designers, creators, and collaborative product teams';
  }

  return {
    productGoalPreset: goalPreset,
    productGoal,
    targetAudience,
    selectedScreens: ['landing', 'dashboard', 'mobile'],
    designPresetId: presetId,
    preferredProvider: llmConfig.provider,
    preferredModel:
      llmConfig.provider === 'openrouter' ? llmConfig.openRouterModel : DEFAULT_GEMINI_MODEL,
    additionalNotes: '',
  };
}

const INITIAL_LLM_CONFIG = getStoredLlmConfig();
const INITIAL_BRIEF = buildProposedBrief(DEFAULT_WORKSPACE_REPOS, 'auto', INITIAL_LLM_CONFIG);

let sessionHydrated = false;
let hasExplicitLaunch = false;
let workspaceRestored = false;
let lastRestoredShareHash = '';
let workspaceInitialized = false;
let workspaceInitPromise: Promise<void> | null = null;
let graphSyncSeq = 0;

function getActiveWorkspaceRepos(state: StitchState): RepoItem[] {
  const connectedIds = new Set(state.connections.map((c) => c.source));
  const connectedRepos = state.workspaceRepos.filter((r) => connectedIds.has(r.id));
  return connectedRepos.length > 0 ? connectedRepos : state.workspaceRepos;
}

interface SynthesizedWorkspacePatchInput {
  projectTitle: string;
  repos: RepoItem[];
  externalContextUrls: ExternalContextUrl[];
  designPresetId: DesignPresetId;
  productBrief?: ProductScreenBrief;
  synth: ProductSynthesizerModule;
  ui: GenerativeUiEngineModule;
  includePlaceholderComponents?: boolean;
  includeRepoMetadata?: boolean;
}

function buildSynthesizedWorkspacePatch({
  projectTitle,
  repos,
  externalContextUrls,
  designPresetId,
  productBrief,
  synth,
  ui,
  includePlaceholderComponents = false,
  includeRepoMetadata = true,
}: SynthesizedWorkspacePatchInput) {
  const nextBlueprint: ProductBlueprint = {
    ...synth.buildLocalBlueprint(
      projectTitle,
      repos.map((r) => ({
        slug: r.slug,
        description: r.description,
        topics: r.topics ?? [],
        readmeExcerpt: includeRepoMetadata ? r.readmeSummary || '' : '',
        selectedComponents: r.components
          .filter((c) => c.selected && (includePlaceholderComponents || !c.isPlaceholder))
          .map((c) => c.name),
        framework: r.framework,
        ...(includeRepoMetadata ? { architectureLayer: r.architectureLayer } : {}),
      })),
      productBrief
    ),
    fourZoneArchitecture: buildFourZoneArchitecture(repos, externalContextUrls),
    combinedDossierSummary: buildCombinedArchitectureDossierSummary(repos, externalContextUrls),
  };

  return {
    productBlueprint: nextBlueprint,
    htmlVersions: buildInitialHtmlVersions(
      nextBlueprint,
      repos,
      designPresetId,
      ui.buildLocalStitchHtml
    ),
    activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
  };
}

function buildGraphSyncedPatch(
  state: StitchState,
  synth: ProductSynthesizerModule,
  ui: GenerativeUiEngineModule
) {
  const activeRepos = getActiveWorkspaceRepos(state);
  return {
    ...buildSynthesizedWorkspacePatch({
      projectTitle: state.projectTitle,
      repos: activeRepos,
      externalContextUrls: state.externalContextUrls,
      designPresetId: state.designPresetId,
      productBrief: state.productBrief,
      synth,
      ui,
    }),
    previewRefreshKey: state.previewRefreshKey + 1,
  };
}

function buildSyncOrDeferredGraphPatch(
  state: StitchState,
  set: (partial: Partial<StitchState> | ((s: StitchState) => Partial<StitchState>)) => void,
  get: () => StitchState
) {
  const seq = ++graphSyncSeq;
  if (productSynthesizerModule && generativeUiEngineModule) {
    workspaceInitialized = true;
    return buildGraphSyncedPatch(state, productSynthesizerModule, generativeUiEngineModule);
  }

  const activeRepos = getActiveWorkspaceRepos(state);
  void loadWorkspaceEngines().then(([synth, ui]) => {
    if (seq !== graphSyncSeq) return;
    workspaceInitialized = true;
    const latest = get();
    set(buildGraphSyncedPatch(latest, synth, ui));
  });

  return {
    htmlVersions: buildImmediateHtmlVersions(state.projectTitle, activeRepos, state.designPresetId),
    activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
    previewRefreshKey: state.previewRefreshKey + 1,
  };
}

const SHEET_IMPORT_MAX_CONCURRENCY = 4;

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex++;
        await worker(items[currentIndex]);
      }
    })
  );
}

function buildWorkspaceSnapshot(state: StitchState): WorkspaceShareSnapshot {
  return {
    v: 1,
    projectTitle: state.projectTitle,
    repoSlugs: state.workspaceRepos.map((r) => r.slug).slice(0, 12),
    externalContextUrls: state.externalContextUrls,
    designPresetId: state.designPresetId,
    surfaceMode: state.surfaceMode,
    productBrief: state.productBrief,
  };
}

function persistWorkspaceState(get: () => StitchState) {
  saveLocalWorkspaceSnapshot(buildWorkspaceSnapshot(get()));
}

type StoreSet = (
  partial:
    | StitchState
    | Partial<StitchState>
    | ((state: StitchState) => StitchState | Partial<StitchState>)
) => void;

async function executeInventProductStep(
  get: () => StitchState,
  set: StoreSet,
  lease: RunLease
): Promise<{ blueprint: ProductBlueprint | null; aborted: boolean; errorMessage?: string }> {
  const state = get();
  const targetRepos = getActiveWorkspaceRepos(state);
  const llmConfig = getLlmConfigFromState(state);
  const modelDesc = hasActiveLlmKey(llmConfig)
    ? llmConfig.provider === 'openrouter'
      ? `OpenRouter · ${llmConfig.openRouterModel}`
      : `Gemini · ${DEFAULT_GEMINI_MODEL}`
    : 'local engine';

  lease.setStepLabel('Synthesizing product blueprint...');
  set({ activeRun: lease.getSnapshot(), isSynthesizing: true, swarmSteps: [] });
  get().appendLog(
    'info',
    `[swarm] Starting Scout → Architect → Inventor → Bounded Retaker (${modelDesc})...`
  );

  try {
    const [{ synthesizeProductBlueprint }, { buildLocalStitchHtml }] =
      await loadWorkspaceEngines();
    if (lease.isAborted()) {
      return { blueprint: null, aborted: true };
    }

    const blueprint = await synthesizeProductBlueprint({
      projectTitle: state.projectTitle,
      repos: targetRepos,
      designPresetId: state.designPresetId,
      githubToken: state.githubToken,
      geminiApiKey: state.geminiApiKey,
      llmConfig,
      productBrief: state.productBrief,
      externalContextUrls: state.externalContextUrls,
      signal: lease.signal,
      onSwarmStep: (entry) => {
        set((prev) => ({ swarmSteps: [...prev.swarmSteps, entry] }));
        get().appendLog(
          entry.status === 'retake' ? 'warning' : 'info',
          `[${entry.agentName}] ${entry.summary}`
        );
      },
    });

    if (lease.isAborted() || blueprint.stopReason === 'aborted') {
      return { blueprint: null, aborted: true };
    }

    workspaceInitialized = true;
    graphSyncSeq += 1;
    lease.recordStep('Synthesized product blueprint');

    set((prev) => ({
      productBlueprint: blueprint,
      swarmSteps: blueprint.swarmLog ?? prev.swarmSteps,
      isSynthesizing: false,
      activeRun: lease.getSnapshot(),
      refinementHistory: createEmptyRefinementHistory(),
      runtimeRepairAttempts: {},
      htmlVersions: buildInitialHtmlVersions(
        blueprint,
        targetRepos,
        prev.designPresetId,
        buildLocalStitchHtml
      ),
      activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
      previewRefreshKey: prev.previewRefreshKey + 1,
    }));

    if (blueprint.synthesisError) {
      lease.markFallback(blueprint.synthesisError);
      get().appendLog(
        'warning',
        `! LLM synthesis fallback for "${blueprint.productName}": ${blueprint.synthesisError}`
      );
    } else {
      get().appendLog(
        'success',
        `✓ Invented "${blueprint.productName}" (${blueprint.synthesizedBy === 'openrouter' ? `OpenRouter · ${blueprint.synthesizedModel || llmConfig.openRouterModel}` : blueprint.synthesizedBy === 'gemini' ? 'Gemini 2.5 Flash' : 'Local Synthesizer'}${blueprint.stopReason ? ` · ${blueprint.stopReason}` : ''}${blueprint.retakeCount ? ` · ${blueprint.retakeCount} retakes` : ''})`
      );
    }

    return { blueprint, aborted: false };
  } catch (err) {
    set({ isSynthesizing: false });
    if (lease.isAborted()) {
      return { blueprint: null, aborted: true };
    }
    const msg = err instanceof Error ? err.message : 'Synthesis failed';
    get().appendLog('warning', `! ${msg}`);
    return { blueprint: null, aborted: false, errorMessage: msg };
  }
}

async function executeGenerateDesignStep(
  get: () => StitchState,
  set: StoreSet,
  targetSurface: SurfaceMode,
  lease: RunLease,
  options: { managedByParent: boolean }
): Promise<{
  result: Awaited<ReturnType<GenerativeUiEngineModule['generateStitchHtml']>> | null;
  aborted: boolean;
  errorMessage?: string;
}> {
  const state = get();
  const targetRepos = getActiveWorkspaceRepos(state);
  const llmConfig = getLlmConfigFromState(state);
  const hasLlm = hasActiveLlmKey(llmConfig);
  const modelLabel = hasLlm
    ? llmConfig.provider === 'openrouter'
      ? `OpenRouter · ${llmConfig.openRouterModel}`
      : `Gemini · ${DEFAULT_GEMINI_MODEL}`
    : 'local generator';

  lease.setStepLabel(`Generating ${targetSurface} UI...`);
  set({ activeRun: lease.getSnapshot(), isGeneratingDesign: true, previewMode: 'stitch' });
  get().appendLog(
    'info',
    `[stitch-ui] Generating bespoke ${targetSurface} UI (${state.designPresetId} preset · ${modelLabel})...`
  );

  try {
    await get().ensureWorkspaceInitialized();
    const { generateStitchHtml } = await loadGenerativeUiEngine();
    if (lease.isAborted()) {
      return { result: null, aborted: true };
    }

    const result = await generateStitchHtml({
      blueprint: get().productBlueprint,
      repos: targetRepos,
      surface: targetSurface,
      presetId: state.designPresetId,
      geminiApiKey: state.geminiApiKey,
      llmConfig,
      productBrief: state.productBrief,
      externalContextUrls: state.externalContextUrls,
      signal: lease.signal,
      onSwarmStep: (entry) => {
        set((prev) => ({ swarmSteps: [...prev.swarmSteps, entry] }));
        get().appendLog(
          entry.status === 'retake' ? 'warning' : 'info',
          `[${entry.agentName}] ${entry.summary}`
        );
      },
    });

    if (lease.isAborted() || result.stopReason === 'aborted') {
      return { result: null, aborted: true };
    }

    if (options.managedByParent && hasLlm && result.fallbackReason) {
      lease.markFallback(result.fallbackReason);
      get().appendLog(
        'warning',
        `! LLM UI call failed (${result.fallbackReason}) — halting autonomous run for ${targetSurface}`
      );
      return { result, aborted: false };
    }

    lease.recordStep(`Rendered ${targetSurface}`);
    set((prev) => {
      const list = prev.htmlVersions[targetSurface] ?? [];
      const nextVersionNum = list.length + 1;
      const newEntry: StitchHtmlVersion = {
        id: `v${nextVersionNum}-${targetSurface}-${Date.now()}`,
        versionLabel: `v${nextVersionNum}`,
        html: result.html,
        prompt: `Generated ${targetSurface} (${prev.designPresetId})`,
        presetId: prev.designPresetId,
        source: result.source,
        modelId: result.modelId,
        fallbackReason: result.fallbackReason,
        retakeCount: result.retakeCount ?? 0,
        retakeNotes: result.retakeNotes ?? [],
        stopReason: result.stopReason,
        iterationsRun: result.iterationsRun,
        defectScore: result.defectScore,
        swarmLog: result.swarmLog,
        budgetWarning: result.budgetWarning,
        timestamp: nowTime(),
      };
      const updatedList = [...list, newEntry];
      return {
        ...(options.managedByParent ? {} : { isGeneratingDesign: false }),
        activeRun: lease.getSnapshot(),
        htmlVersions: {
          ...prev.htmlVersions,
          [targetSurface]: updatedList,
        },
        activeHtmlVersionIndex: {
          ...prev.activeHtmlVersionIndex,
          [targetSurface]: updatedList.length - 1,
        },
      };
    });

    if (result.fallbackReason) {
      lease.markFallback(result.fallbackReason);
      get().appendLog(
        'warning',
        `! LLM UI call failed (${result.fallbackReason}) — rendered Local Synthesizer fallback for ${targetSurface}`
      );
    } else {
      get().appendLog(
        'success',
        `✓ Rendered ${targetSurface} design (${result.source === 'openrouter' ? `OpenRouter · ${result.modelId || llmConfig.openRouterModel}` : result.source === 'gemini' ? 'Gemini 2.5 Flash' : 'Local Engine'}${result.stopReason ? ` · ${result.stopReason}` : ''}${result.retakeCount ? ` · ${result.retakeCount} retakes` : ''})`
      );
    }

    return { result, aborted: false };
  } catch (err) {
    if (!options.managedByParent) {
      set({ isGeneratingDesign: false });
    }
    if (lease.isAborted()) {
      return { result: null, aborted: true };
    }
    const msg = err instanceof Error ? err.message : 'Design generation failed';
    get().appendLog('warning', `! ${msg}`);
    return { result: null, aborted: false, errorMessage: msg };
  }
}

export const useStitchStore = create<StitchState>((set, get) => ({
  projectTitle: 'My AI Workspace Stitch',
  landingRepos: ['shadcn/ui', 'open-webui', 'excalidraw'],
  workspaceRepos: DEFAULT_WORKSPACE_REPOS,
  libraryRepos: DEFAULT_LIBRARY_REPOS,
  privateRepos: [],
  connections: DEFAULT_WORKSPACE_REPOS.map((repo) => ({
    id: `edge-${repo.id}-to-master`,
    source: repo.id,
    target: 'stitched-frontend',
    accent: repo.accent,
  })),
  nodePositions: computeDefaultPositions(DEFAULT_WORKSPACE_REPOS),
  canvasUndoStack: [],
  canvasRedoStack: [],
  canvasUndoToast: null,
  inspectedRepoId: null,
  isExportModalOpen: false,
  isGitHubModalOpen: false,
  isImportSheetModalOpen: false,
  isGeminiModalOpen: false,
  isBriefModalOpen: false,
  githubToken: getStoredGitHubToken(),
  githubUser: null,
  geminiApiKey: getStoredGeminiKey(),
  openRouterApiKey: getStoredOpenRouterKey(),
  llmProvider: getStoredLlmProvider(),
  openRouterModel: getStoredOpenRouterModel(),
  productBrief: INITIAL_BRIEF,
  viewMode: 'split',
  previewMode: 'stitch',
  surfaceMode: 'dashboard',
  previewDevice: 'desktop',
  designPresetId: 'auto',
  htmlVersions: createEmptyHtmlVersions(),
  activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
  refinementHistory: createEmptyRefinementHistory(),
  lastRuntimeError: null,
  runtimeRepairAttempts: {},
  isGeneratingDesign: false,
  productBlueprint: createEmptyBlueprint('My AI Workspace Stitch'),
  externalContextUrls: [],
  swarmSteps: [],
  isSynthesizing: false,
  activeRun: null,
  lastRunSummary: null,
  lastRunStopReason: null,
  maxScreenIterations: DEFAULT_MAX_SCREEN_ITERATIONS,
  repoLibraryTab: 'public',
  repoSearchQuery: '',
  consoleLogs: [
    {
      id: 'init-1',
      timestamp: nowTime(),
      type: 'success',
      message: '✓ Mounted shadcn/ui, vercel/ai-chatbot, tldraw/tldraw',
    },
    {
      id: 'init-2',
      timestamp: nowTime(),
      type: 'info',
      message: '[webcontainer] Ready — click Run Stitch to boot live Vite sandbox',
    },
  ],
  isConsoleOpen: false,
  webContainerStatus: 'ready',
  webContainerPhase: 'idle',
  webContainerUrl: null,
  webContainerError: null,
  allowRemix: true,
  previewRefreshKey: 1,
  hmrLatencyMs: 38,

  setProjectTitle: (title) => {
    set({ projectTitle: title });
    persistWorkspaceState(get);
  },

  setLandingRepos: (repos) => set({ landingRepos: repos }),

  addLandingRepo: (input) => {
    const parsed = parseGitHubRepoUrl(input);
    const cleaned = parsed
      ? parsed.displaySlug
      : input
          .trim()
          .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
          .replace(/\/+$/, '');
    if (!cleaned) return;
    set((state) => {
      if (state.landingRepos.includes(cleaned)) return state;
      return { landingRepos: [...state.landingRepos, cleaned] };
    });
  },

  removeLandingRepo: (slug) =>
    set((state) => ({
      landingRepos: state.landingRepos.filter((item) => item !== slug),
    })),

  launchWorkspaceWithRepos: async (slugs, webUrls = [], options) => {
    hasExplicitLaunch = true;
    const cleanSlugs =
      slugs.length > 0 ? slugs : ['shadcn/ui', 'vercel/ai-chatbot', 'tldraw/tldraw'];
    const initialRepos: RepoItem[] = cleanSlugs.map((slug, idx) => {
      const accent: RepoAccent = idx % 2 === 0 ? 'primary' : 'secondary';
      const preset = PRESET_REPOS[slug];
      if (preset) {
        return { ...preset, accent };
      }
      return createPlaceholderRepo(slug, accent);
    });

    const connections: CanvasConnection[] = initialRepos.map((repo) => ({
      id: `edge-${repo.id}-to-master`,
      source: repo.id,
      target: 'stitched-frontend',
      accent: repo.accent,
    }));

    const launchSeq = ++graphSyncSeq;
    let resolvedTitleForInit = options?.projectTitle?.trim() || get().projectTitle;
    let chosenPresetForInit: DesignPresetId = options?.presetId ?? get().designPresetId;
    let nextBriefForInit: ProductScreenBrief | null = null;

    set((state) => {
      const chosenPreset = options?.presetId ?? state.designPresetId;
      const resolvedTitle = options?.projectTitle?.trim() || state.projectTitle;
      chosenPresetForInit = chosenPreset;
      resolvedTitleForInit = resolvedTitle;
      const baseBrief = buildProposedBrief(initialRepos, chosenPreset, {
        provider: state.llmProvider,
        geminiApiKey: state.geminiApiKey,
        openRouterApiKey: state.openRouterApiKey,
        openRouterModel: state.openRouterModel,
      });
      const nextBrief: ProductScreenBrief = options?.prompt?.trim()
        ? {
            ...baseBrief,
            productGoalPreset: 'custom',
            productGoal: options.prompt.trim(),
          }
        : baseBrief;
      nextBriefForInit = nextBrief;

      const syncPatch =
        productSynthesizerModule && generativeUiEngineModule
          ? (() => {
              workspaceInitialized = true;
              return buildSynthesizedWorkspacePatch({
                projectTitle: resolvedTitle,
                repos: initialRepos,
                externalContextUrls: webUrls,
                designPresetId: chosenPreset,
                productBrief: nextBrief,
                synth: productSynthesizerModule,
                ui: generativeUiEngineModule,
                includePlaceholderComponents: true,
                includeRepoMetadata: false,
              });
            })()
          : {
              productBlueprint: createEmptyBlueprint(resolvedTitle),
              htmlVersions: buildImmediateHtmlVersions(resolvedTitle, initialRepos, chosenPreset),
              activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
            };

      return {
        projectTitle: resolvedTitle,
        workspaceRepos: initialRepos,
        libraryRepos: [
          ...initialRepos,
          ...state.libraryRepos.filter((r) => !initialRepos.some((ir) => ir.id === r.id)),
        ],
        connections,
        nodePositions: computeDefaultPositions(initialRepos),
        canvasRedoStack: [],
        canvasUndoToast: null,
        inspectedRepoId: null,
        isExportModalOpen: false,
        externalContextUrls: webUrls,
        designPresetId: chosenPreset,
        productBrief: nextBrief,
        ...syncPatch,
        consoleLogs: [
          {
            id: `launch-${Date.now()}`,
            timestamp: nowTime(),
            type: 'success',
            message: `✓ Linked ${initialRepos.map((r) => r.slug).join(', ')} (${chosenPreset} aesthetic)`,
          },
          {
            id: `launch-ready-${Date.now()}`,
            timestamp: nowTime(),
            type: 'info',
            message: '[stitch-ui] AI Stitch Design ready — click Auto-Stitch UI or Run Stitch',
          },
        ],
      };
    });

    const enginesReadyPromise =
      productSynthesizerModule && generativeUiEngineModule
        ? Promise.resolve()
        : loadWorkspaceEngines().then(([synth, ui]) => {
            if (launchSeq !== graphSyncSeq) return;
            workspaceInitialized = true;
            set(
              buildSynthesizedWorkspacePatch({
                projectTitle: resolvedTitleForInit,
                repos: initialRepos,
                externalContextUrls: webUrls,
                designPresetId: chosenPresetForInit,
                productBrief: nextBriefForInit ?? undefined,
                synth,
                ui,
                includePlaceholderComponents: true,
                includeRepoMetadata: false,
              })
            );
          });

    const token = get().githubToken;
    const toFetch = initialRepos.filter((r) => r.fetchStatus === 'loading');
    await Promise.all(
      toFetch.map(async (placeholder) => {
        try {
          const liveRepo = await fetchGitHubRepo(placeholder.slug, {
            accent: placeholder.accent,
            existing: placeholder,
            token,
          });
          set((state) => ({
            workspaceRepos: state.workspaceRepos.map((r) =>
              r.id === placeholder.id ? { ...liveRepo, id: placeholder.id } : r
            ),
            libraryRepos: state.libraryRepos.map((r) =>
              r.id === placeholder.id ? { ...liveRepo, id: placeholder.id } : r
            ),
          }));
          get().appendLog(
            'success',
            `✓ Fetched ${liveRepo.owner}/${liveRepo.repo} (${liveRepo.components.length} components detected)`
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : 'GitHub fetch failed';
          const rateLimited = /rate limit|403|429/i.test(message);
          set((state) => ({
            workspaceRepos: state.workspaceRepos.map((r) =>
              r.id === placeholder.id
                ? {
                    ...r,
                    fetchStatus: 'error',
                    fetchError: message,
                    description: message,
                    isRateLimited: rateLimited,
                    statusNotice: rateLimited
                      ? 'Rate limited — Connect GitHub'
                      : message,
                    components: [],
                  }
                : r
            ),
            libraryRepos: state.libraryRepos.map((r) =>
              r.id === placeholder.id
                ? {
                    ...r,
                    fetchStatus: 'error',
                    fetchError: message,
                    isRateLimited: rateLimited,
                    statusNotice: rateLimited
                      ? 'Rate limited — Connect GitHub'
                      : message,
                    components: [],
                  }
                : r
            ),
          }));
          get().appendLog('warning', `! ${message}`);
        }
      })
    );

    await enginesReadyPromise;

    if (options?.autoBuild) {
      await get().inventProduct();
      await get().generateDesign();
    }
    persistWorkspaceState(get);
  },

  addRepoToCanvas: async (input) => {
    const trimmed = input.trim();
    if (!trimmed) return;

    const existingPrivate = get().privateRepos.find(
      (r) => r.id === trimmed || r.slug === trimmed
    );
    const existingPreset = PRESET_REPOS[trimmed];
    const parsed = parseGitHubRepoUrl(trimmed);
    const id = existingPrivate?.id ?? existingPreset?.id ?? parsed?.displaySlug ?? trimmed;

    const alreadyOnCanvas = get().workspaceRepos.some((r) => r.id === id);
    if (alreadyOnCanvas) {
      get().appendLog('info', `[canvas] ${id} is already linked on the canvas`);
      return;
    }

    const nextAccent: RepoAccent = get().workspaceRepos.length % 2 === 0 ? 'primary' : 'secondary';
    const seedRepo: RepoItem = existingPrivate
      ? { ...existingPrivate, accent: nextAccent }
      : existingPreset
        ? { ...existingPreset, accent: nextAccent }
        : createPlaceholderRepo(trimmed, nextAccent);

    set((state) => {
      const updatedRepos = [...state.workspaceRepos, seedRepo];
      const nextPos = {
        ...state.nodePositions,
        [seedRepo.id]: {
          x: 24,
          y: 40 + (updatedRepos.length - 1) * 128,
        },
      };
      return {
        workspaceRepos: updatedRepos,
        libraryRepos: state.libraryRepos.some((r) => r.id === seedRepo.id)
          ? state.libraryRepos
          : [seedRepo, ...state.libraryRepos],
        connections: [
          ...state.connections,
          {
            id: `edge-${seedRepo.id}-to-master`,
            source: seedRepo.id,
            target: 'stitched-frontend',
            accent: seedRepo.accent,
          },
        ],
        nodePositions: nextPos,
        canvasRedoStack: [],
        hmrLatencyMs: 32 + Math.floor(Math.random() * 18),
      };
    });

    get().appendLog('info', `[github] Inspecting ${seedRepo.owner}/${seedRepo.repo}...`);

    try {
      const liveRepo = await fetchGitHubRepo(trimmed, {
        accent: nextAccent,
        existing: seedRepo,
        token: get().githubToken,
      });

      const [synth, ui] = await loadWorkspaceEngines();
      workspaceInitialized = true;
      graphSyncSeq += 1;
      set((state) => {
        const nextRepos = state.workspaceRepos.map((r) =>
          r.id === seedRepo.id ? { ...liveRepo, id: seedRepo.id } : r
        );
        const nextState = {
          ...state,
          workspaceRepos: nextRepos,
          libraryRepos: state.libraryRepos.map((r) =>
            r.id === seedRepo.id ? { ...liveRepo, id: seedRepo.id } : r
          ),
        };
        return {
          workspaceRepos: nextState.workspaceRepos,
          libraryRepos: nextState.libraryRepos,
          ...buildGraphSyncedPatch(nextState, synth, ui),
        };
      });
      persistWorkspaceState(get);

      get().appendLog(
        'success',
        `✓ Linked ${liveRepo.slug} · ${liveRepo.components.length} components from ${liveRepo.selectedBranch}`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub fetch failed';
      const rateLimited = /rate limit|403|429/i.test(message);
      if (!existingPreset && !existingPrivate) {
        set((state) => ({
          workspaceRepos: state.workspaceRepos.map((r) =>
            r.id === seedRepo.id
              ? {
                  ...r,
                  fetchStatus: 'error',
                  fetchError: message,
                  description: message,
                  isRateLimited: rateLimited,
                  statusNotice: rateLimited
                    ? 'Rate limited — Connect GitHub'
                    : message,
                  components: [],
                }
              : r
          ),
          libraryRepos: state.libraryRepos.map((r) =>
            r.id === seedRepo.id
              ? {
                  ...r,
                  fetchStatus: 'error',
                  fetchError: message,
                  isRateLimited: rateLimited,
                  statusNotice: rateLimited
                    ? 'Rate limited — Connect GitHub'
                    : message,
                  components: [],
                }
              : r
          ),
        }));
      } else {
        const [synth, ui] = await loadWorkspaceEngines();
        workspaceInitialized = true;
        graphSyncSeq += 1;
        set((state) => buildGraphSyncedPatch(state, synth, ui));
        persistWorkspaceState(get);
      }
      get().appendLog('warning', `! ${message}`);
    }
  },

  retryRepoFetch: async (repoId) => {
    const target =
      get().workspaceRepos.find((r) => r.id === repoId) ??
      get().libraryRepos.find((r) => r.id === repoId);
    if (!target) return;

    set((state) => ({
      workspaceRepos: state.workspaceRepos.map((r) =>
        r.id === repoId
          ? {
              ...r,
              fetchStatus: 'loading',
              fetchError: undefined,
              statusNotice: undefined,
              isRateLimited: false,
            }
          : r
      ),
      libraryRepos: state.libraryRepos.map((r) =>
        r.id === repoId
          ? {
              ...r,
              fetchStatus: 'loading',
              fetchError: undefined,
              statusNotice: undefined,
              isRateLimited: false,
            }
          : r
      ),
    }));

    get().appendLog('info', `[github] Retrying ${target.owner}/${target.repo}...`);

    try {
      const liveRepo = await fetchGitHubRepo(target.slug, {
        branchOverride: target.selectedBranch,
        accent: target.accent,
        existing: target,
        token: get().githubToken,
      });

      const [synth, ui] = await loadWorkspaceEngines();
      workspaceInitialized = true;
      graphSyncSeq += 1;
      set((state) => {
        const nextRepos = state.workspaceRepos.map((r) =>
          r.id === repoId ? { ...liveRepo, id: repoId } : r
        );
        const nextState = {
          ...state,
          workspaceRepos: nextRepos,
          libraryRepos: state.libraryRepos.map((r) =>
            r.id === repoId ? { ...liveRepo, id: repoId } : r
          ),
        };
        return {
          workspaceRepos: nextState.workspaceRepos,
          libraryRepos: nextState.libraryRepos,
          ...buildGraphSyncedPatch(nextState, synth, ui),
        };
      });
      persistWorkspaceState(get);

      get().appendLog(
        'success',
        `✓ Retried ${liveRepo.slug} · ${liveRepo.components.length} components from ${liveRepo.selectedBranch}`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'GitHub fetch failed';
      const rateLimited = /rate limit|403|429/i.test(message);
      set((state) => ({
        workspaceRepos: state.workspaceRepos.map((r) =>
          r.id === repoId
            ? {
                ...r,
                fetchStatus: 'error',
                fetchError: message,
                description: message,
                isRateLimited: rateLimited,
                statusNotice: rateLimited
                  ? 'Rate limited — Connect GitHub'
                  : message,
                components: [],
              }
            : r
        ),
        libraryRepos: state.libraryRepos.map((r) =>
          r.id === repoId
            ? {
                ...r,
                fetchStatus: 'error',
                fetchError: message,
                isRateLimited: rateLimited,
                statusNotice: rateLimited
                  ? 'Rate limited — Connect GitHub'
                  : message,
                components: [],
              }
            : r
        ),
      }));
      get().appendLog('warning', `! ${message}`);
    }
  },

  removeRepoFromCanvas: (repoId) => {
    set((state) => {
      const target = state.workspaceRepos.find((r) => r.id === repoId);
      if (!target) return state;
      const historyPatch = pushCanvasHistory(state, `Removed ${target.slug}`);
      const nextRepos = state.workspaceRepos.filter((r) => r.id !== repoId);
      const nextConnections = state.connections.filter((c) => c.source !== repoId);
      const nextState = { ...state, workspaceRepos: nextRepos, connections: nextConnections };
      return {
        ...historyPatch,
        workspaceRepos: nextRepos,
        connections: nextConnections,
        inspectedRepoId: state.inspectedRepoId === repoId ? null : state.inspectedRepoId,
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
        consoleLogs: [
          ...state.consoleLogs,
          {
            id: `rm-${Date.now()}`,
            timestamp: nowTime(),
            type: 'info' as const,
            message: `[hmr] Unlinked ${repoId} from stitched-frontend`,
          },
        ],
      };
    });
    persistWorkspaceState(get);
  },

  clearCanvasRepos: () => {
    set((state) => {
      if (state.workspaceRepos.length === 0) return state;
      const count = state.workspaceRepos.length;
      const historyPatch = pushCanvasHistory(
        state,
        `Cleared ${count} ${count === 1 ? 'repo' : 'repos'} from canvas`
      );
      const nextState = { ...state, workspaceRepos: [], connections: [] };
      return {
        ...historyPatch,
        workspaceRepos: [],
        connections: [],
        inspectedRepoId: null,
        nodePositions: {
          'stitched-frontend': state.nodePositions['stitched-frontend'] ?? { x: 410, y: 156 },
        },
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
      };
    });
    persistWorkspaceState(get);
    get().appendLog('info', '[canvas] Cleared all repositories from canvas');
  },

  removeInvalidCanvasRepos: () => {
    const isInvalid = (r: RepoItem) =>
      r.fetchStatus === 'error' ||
      (r.fetchStatus === 'live' && r.components.filter((c) => !c.isPlaceholder).length === 0);

    const state = get();
    const invalidIds = new Set(state.workspaceRepos.filter(isInvalid).map((r) => r.id));
    if (invalidIds.size === 0) {
      get().appendLog('info', '[canvas] No invalid or empty nodes found');
      return;
    }
    const remaining = state.workspaceRepos.filter((r) => !invalidIds.has(r.id));

    set((prev) => {
      const historyPatch = pushCanvasHistory(
        prev,
        `Removed ${invalidIds.size} invalid ${invalidIds.size === 1 ? 'node' : 'nodes'}`
      );
      const nextConnections = prev.connections.filter((c) => !invalidIds.has(c.source));
      const nextState = { ...prev, workspaceRepos: remaining, connections: nextConnections };
      return {
        ...historyPatch,
        workspaceRepos: remaining,
        libraryRepos: prev.libraryRepos.filter((r) => !invalidIds.has(r.id) && !isInvalid(r)),
        connections: nextConnections,
        inspectedRepoId:
          prev.inspectedRepoId && invalidIds.has(prev.inspectedRepoId)
            ? null
            : prev.inspectedRepoId,
        nodePositions: computeDefaultPositions(remaining),
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
      };
    });
    persistWorkspaceState(get);

    get().appendLog(
      'info',
      `✓ Removed ${invalidIds.size} invalid/empty ${invalidIds.size === 1 ? 'node' : 'nodes'} from canvas`
    );
  },

  undoCanvas: () => {
    const current = get();
    if (current.canvasUndoStack.length === 0) return;
    const snapshot = current.canvasUndoStack[current.canvasUndoStack.length - 1];

    set((state) => {
      if (state.canvasUndoStack.length === 0) return state;
      const last = state.canvasUndoStack[state.canvasUndoStack.length - 1];
      const nextUndo = state.canvasUndoStack.slice(0, -1);
      const redoSnapshot = createCanvasSnapshot(state, last.label);
      const nextRedo = [...state.canvasRedoStack, redoSnapshot].slice(-MAX_CANVAS_HISTORY);
      const nextState = {
        ...state,
        workspaceRepos: last.workspaceRepos,
        connections: last.connections,
        nodePositions: last.nodePositions,
      };
      return {
        workspaceRepos: last.workspaceRepos,
        connections: last.connections,
        nodePositions: last.nodePositions,
        canvasUndoStack: nextUndo,
        canvasRedoStack: nextRedo,
        canvasUndoToast: null,
        inspectedRepoId:
          state.inspectedRepoId &&
          last.workspaceRepos.some((r) => r.id === state.inspectedRepoId)
            ? state.inspectedRepoId
            : null,
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
      };
    });
    persistWorkspaceState(get);
    get().appendLog('info', `[canvas] Undid: ${snapshot.label}`);
  },

  redoCanvas: () => {
    const current = get();
    if (current.canvasRedoStack.length === 0) return;
    const snapshot = current.canvasRedoStack[current.canvasRedoStack.length - 1];

    set((state) => {
      if (state.canvasRedoStack.length === 0) return state;
      const last = state.canvasRedoStack[state.canvasRedoStack.length - 1];
      const nextRedo = state.canvasRedoStack.slice(0, -1);
      const undoSnapshot = createCanvasSnapshot(state, last.label);
      const nextUndo = [...state.canvasUndoStack, undoSnapshot].slice(-MAX_CANVAS_HISTORY);
      const nextState = {
        ...state,
        workspaceRepos: last.workspaceRepos,
        connections: last.connections,
        nodePositions: last.nodePositions,
      };
      return {
        workspaceRepos: last.workspaceRepos,
        connections: last.connections,
        nodePositions: last.nodePositions,
        canvasUndoStack: nextUndo,
        canvasRedoStack: nextRedo,
        canvasUndoToast: null,
        inspectedRepoId:
          state.inspectedRepoId &&
          last.workspaceRepos.some((r) => r.id === state.inspectedRepoId)
            ? state.inspectedRepoId
            : null,
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
      };
    });
    persistWorkspaceState(get);
    get().appendLog('info', `[canvas] Redid: ${snapshot.label}`);
  },

  dismissCanvasUndoToast: () => set({ canvasUndoToast: null }),

  toggleComponentSelection: (repoId, componentId) => {
    let toggledName = '';
    let isSelected = false;

    set((state) => {
      const nextRepos = state.workspaceRepos.map((repo) => {
        if (repo.id !== repoId) return repo;
        return {
          ...repo,
          components: repo.components.map((comp) => {
            if (comp.id !== componentId) return comp;
            toggledName = comp.name;
            isSelected = !comp.selected;
            return { ...comp, selected: !comp.selected };
          }),
        };
      });
      const nextState = { ...state, workspaceRepos: nextRepos };
      return {
        workspaceRepos: nextRepos,
        hmrLatencyMs: 28 + Math.floor(Math.random() * 20),
        ...buildSyncOrDeferredGraphPatch(nextState, set, get),
      };
    });

    if (toggledName) {
      get().appendLog(
        'info',
        `[hmr] ${isSelected ? 'Enabled' : 'Disabled'} ${repoId}#${toggledName} in stitched-frontend.tsx`
      );
    }
  },

  setRepoBranch: async (repoId, branch) => {
    const target = get().workspaceRepos.find((r) => r.id === repoId);
    if (!target) return;

    set((state) => ({
      workspaceRepos: state.workspaceRepos.map((r) =>
        r.id === repoId ? { ...r, selectedBranch: branch, versionLabel: branch } : r
      ),
    }));

    get().appendLog('info', `[git] Switched ${target.slug} to branch "${branch}"`);

    try {
      const updated = await fetchGitHubRepo(target.slug, {
        branchOverride: branch,
        accent: target.accent,
        existing: target,
        token: get().githubToken,
      });
      set((state) => ({
        workspaceRepos: state.workspaceRepos.map((r) =>
          r.id === repoId ? { ...updated, id: repoId } : r
        ),
      }));
      get().appendLog(
        'success',
        `✓ Synced ${updated.components.length} components from ${target.slug}@${branch}`
      );
    } catch {
      // Keep local branch switch if GitHub API is rate-limited
    }
  },

  refreshRepoFromGitHub: async (repoId) => {
    const target = get().workspaceRepos.find((r) => r.id === repoId);
    if (!target) return;
    try {
      const updated = await fetchGitHubRepo(target.slug, {
        branchOverride: target.selectedBranch,
        accent: target.accent,
        existing: target,
        token: get().githubToken,
      });
      set((state) => ({
        workspaceRepos: state.workspaceRepos.map((r) =>
          r.id === repoId ? { ...updated, id: repoId } : r
        ),
      }));
      get().appendLog(
        'success',
        `✓ Refreshed ${updated.slug} (${updated.starsFormatted} ★ · ${updated.components.length} components)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to refresh repository';
      const rateLimited = /rate limit|403|429/i.test(msg);
      if (target.fetchStatus !== 'preset') {
        set((state) => ({
          workspaceRepos: state.workspaceRepos.map((r) =>
            r.id === repoId
              ? {
                  ...r,
                  fetchStatus: 'error',
                  fetchError: msg,
                  isRateLimited: rateLimited,
                  statusNotice: rateLimited
                    ? 'Rate limited — Connect GitHub'
                    : msg,
                }
              : r
          ),
        }));
      }
      get().appendLog('warning', `! ${msg}`);
    }
  },

  updateRepoSettings: (repoId, updates) =>
    set((state) => ({
      workspaceRepos: state.workspaceRepos.map((r) =>
        r.id === repoId ? { ...r, ...updates } : r
      ),
    })),

  updateNodePosition: (nodeId, position) =>
    set((state) => ({
      nodePositions: {
        ...state.nodePositions,
        [nodeId]: position,
      },
    })),

  connectRepoToMaster: (sourceRepoId) =>
    set((state) => {
      if (state.connections.some((c) => c.source === sourceRepoId && c.target === 'stitched-frontend')) {
        return state;
      }
      const repo = state.workspaceRepos.find((r) => r.id === sourceRepoId);
      const nextConnections = [
        ...state.connections,
        {
          id: `edge-${sourceRepoId}-to-master`,
          source: sourceRepoId,
          target: 'stitched-frontend',
          accent: repo?.accent ?? 'primary',
        },
      ];
      return {
        connections: nextConnections,
        canvasRedoStack: [],
        ...buildSyncOrDeferredGraphPatch({ ...state, connections: nextConnections }, set, get),
      };
    }),

  removeConnection: (connectionId) =>
    set((state) => {
      const nextConnections = state.connections.filter((c) => c.id !== connectionId);
      return {
        connections: nextConnections,
        canvasRedoStack: [],
        ...buildSyncOrDeferredGraphPatch({ ...state, connections: nextConnections }, set, get),
      };
    }),

  autoLayout: () => {
    const repos = get().workspaceRepos;
    set({
      nodePositions: computeDefaultPositions(repos),
    });
    get().appendLog('info', '[canvas] Auto-layout aligned nodes and Bezier wires');
  },

  runStitch: () => {
    const state = get();
    const reposToStitch = getActiveWorkspaceRepos(state);

    set({
      isConsoleOpen: true,
      previewMode: 'webcontainer',
      webContainerError: null,
      webContainerStatus: 'booting',
      previewRefreshKey: state.previewRefreshKey + 1,
    });

    void Promise.all([loadWebContainerModule(), get().ensureWorkspaceInitialized()])
      .then(([{ stitchAndRunInWebContainer }]) =>
        stitchAndRunInWebContainer({
          projectTitle: state.projectTitle,
          repos: reposToStitch,
          blueprint: get().productBlueprint,
          token: state.githubToken,
          onLog: (level, message) => get().appendLog(level, message),
          onPhase: (phase) =>
            set({
              webContainerPhase: phase,
              webContainerStatus:
                phase === 'error' ? 'error' : phase === 'ready' ? 'ready' : 'booting',
            }),
          onServerReady: (url) =>
            set({
              webContainerUrl: url,
              webContainerStatus: 'ready',
              webContainerPhase: 'ready',
            }),
        })
      )
      .then((result) => {
        if (result && typeof result === 'object' && 'status' in result && result.status === 'cancelled') {
          return;
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'WebContainer execution failed';
        set({
          webContainerPhase: 'error',
          webContainerStatus: 'error',
          webContainerError: msg,
        });
        get().appendLog('error', `✗ ${msg}`);
      });
  },

  inventProduct: async () => {
    const lease = sharedRunController.acquire('inventProduct', {
      totalSteps: 1,
      maxSteps: 1,
      label: 'Synthesizing product blueprint...',
    });
    if (!lease) {
      get().appendLog(
        'warning',
        '[run] Ignoring inventProduct — another autonomous run is already active.'
      );
      return;
    }

    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    try {
      const outcome = await executeInventProductStep(get, set, lease);
      if (outcome.aborted || lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else if (outcome.errorMessage) {
        stopReason = 'error';
        errorMessage = outcome.errorMessage;
      } else if (outcome.blueprint?.synthesisError && hasActiveLlmKey(getLlmConfigFromState(get()))) {
        stopReason = 'fallback_halted';
        errorMessage = outcome.blueprint.synthesisError;
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isSynthesizing: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  generateDesign: async (surfaceOverride) => {
    const targetSurface = surfaceOverride ?? get().surfaceMode;
    const lease = sharedRunController.acquire('generateDesign', {
      totalSteps: 1,
      maxSteps: 1,
      label: `Generating ${targetSurface} UI...`,
    });
    if (!lease) {
      get().appendLog(
        'warning',
        '[run] Ignoring generateDesign — another autonomous run is already active.'
      );
      return;
    }

    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    try {
      const outcome = await executeGenerateDesignStep(get, set, targetSurface, lease, {
        managedByParent: false,
      });
      if (outcome.aborted || lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else if (outcome.errorMessage) {
        stopReason = 'error';
        errorMessage = outcome.errorMessage;
      } else if (outcome.result?.fallbackReason && hasActiveLlmKey(getLlmConfigFromState(get()))) {
        stopReason = 'fallback_halted';
        errorMessage = outcome.result.fallbackReason;
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isGeneratingDesign: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  generateAllSelectedScreens: async (options) => {
    const state = get();
    const rawScreens: SurfaceMode[] =
      state.productBrief.selectedScreens.length > 0
        ? state.productBrief.selectedScreens
        : ['landing', 'dashboard', 'mobile'];
    const uniqueScreens = Array.from(new Set(rawScreens));
    const cap = Math.max(
      1,
      options?.maxIterations ?? state.maxScreenIterations ?? DEFAULT_MAX_SCREEN_ITERATIONS
    );
    const screensToRun = uniqueScreens.slice(0, cap);
    const exceededCap = uniqueScreens.length > cap;

    const lease = sharedRunController.acquire('generateAllSelectedScreens', {
      totalSteps: screensToRun.length + 1,
      maxSteps: cap + 1,
      label: `Building ${screensToRun.length} selected screens...`,
    });
    if (!lease) {
      get().appendLog(
        'warning',
        '[run] Ignoring generateAllSelectedScreens — another autonomous run is already active.'
      );
      return;
    }

    const hasLlm = hasActiveLlmKey(getLlmConfigFromState(state));
    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    set({
      activeRun: lease.getSnapshot(),
      isSynthesizing: true,
      isGeneratingDesign: true,
      previewMode: 'stitch',
    });

    get().appendLog(
      'info',
      `[multi-screen] Building ${screensToRun.length} screen(s) from Product Brief (${screensToRun.join(', ')})...`
    );

    try {
      const inventOutcome = await executeInventProductStep(get, set, lease);
      set({ isSynthesizing: false, activeRun: lease.getSnapshot() });

      if (inventOutcome.aborted || lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
        get().appendLog('warning', '[multi-screen] Cancelled during blueprint synthesis.');
        return;
      }
      if (inventOutcome.errorMessage) {
        stopReason = 'error';
        errorMessage = inventOutcome.errorMessage;
        return;
      }
      if (hasLlm && inventOutcome.blueprint?.synthesisError) {
        stopReason = 'fallback_halted';
        errorMessage = inventOutcome.blueprint.synthesisError;
        lease.markFallback(inventOutcome.blueprint.synthesisError);
        get().appendLog(
          'warning',
          `[multi-screen] Halted autonomous run (fallback_halted) after LLM synthesis error: ${inventOutcome.blueprint.synthesisError}`
        );
        return;
      }

      for (const screen of screensToRun) {
        if (lease.isAborted()) {
          stopReason = 'cancelled';
          errorMessage = 'Cancelled by user';
          get().appendLog('warning', `[multi-screen] Cancelled before ${screen}; skipping remaining screens.`);
          return;
        }

        const designOutcome = await executeGenerateDesignStep(get, set, screen, lease, {
          managedByParent: true,
        });

        if (designOutcome.aborted || lease.isAborted()) {
          stopReason = 'cancelled';
          errorMessage = 'Cancelled by user';
          get().appendLog('warning', `[multi-screen] Cancelled during ${screen}; skipping remaining screens.`);
          return;
        }
        if (designOutcome.errorMessage) {
          stopReason = 'error';
          errorMessage = designOutcome.errorMessage;
          return;
        }
        if (hasLlm && designOutcome.result?.fallbackReason) {
          stopReason = 'fallback_halted';
          errorMessage = designOutcome.result.fallbackReason;
          lease.markFallback(designOutcome.result.fallbackReason);
          get().appendLog(
            'warning',
            `[multi-screen] Halted autonomous run (fallback_halted) on ${screen}: ${designOutcome.result.fallbackReason}`
          );
          return;
        }
      }

      if (screensToRun.length > 0 && !screensToRun.includes(get().surfaceMode)) {
        set({ surfaceMode: screensToRun[0] });
      }

      if (exceededCap) {
        stopReason = 'iteration_cap';
        errorMessage = `Stopped after ${cap} screen(s) (iteration cap)`;
        get().appendLog(
          'warning',
          `[multi-screen] Reached iteration cap (${cap} screens); skipped ${uniqueScreens.length - cap} remaining screen(s).`
        );
      } else {
        stopReason = 'completed';
        get().appendLog(
          'success',
          `✓ Built all ${screensToRun.length} selected screens (${screensToRun.join(', ')})`
        );
      }
    } catch (err) {
      if (lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else {
        stopReason = 'error';
        errorMessage = err instanceof Error ? err.message : 'Multi-screen build failed';
        get().appendLog('warning', `! [multi-screen] ${errorMessage}`);
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isSynthesizing: false,
        isGeneratingDesign: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  refineDesign: async (instruction) => {
    const trimmed = instruction.trim();
    if (!trimmed) return;
    const state = get();
    const surface = state.surfaceMode;
    const targetRepos = getActiveWorkspaceRepos(state);
    const llmConfig = getLlmConfigFromState(state);

    const lease = sharedRunController.acquire('refineDesign', {
      totalSteps: 1,
      maxSteps: 1,
      label: `Refining ${surface} UI...`,
    });
    if (!lease) {
      get().appendLog(
        'warning',
        '[run] Ignoring refineDesign — another autonomous run is already active.'
      );
      return;
    }

    set({
      activeRun: lease.getSnapshot(),
      isGeneratingDesign: true,
      previewMode: 'stitch',
    });
    get().appendLog('info', `[refine] Applying "${trimmed}" to ${surface} UI...`);

    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    try {
      await get().ensureWorkspaceInitialized();
      const { buildLocalStitchHtml, refineStitchHtml } = await loadGenerativeUiEngine();
      const latestState = get();
      const versions = latestState.htmlVersions[surface] ?? [];
      const activeIdx = latestState.activeHtmlVersionIndex[surface] ?? versions.length - 1;
      const currentHtml =
        versions[activeIdx]?.html ??
        buildLocalStitchHtml({
          blueprint: latestState.productBlueprint,
          repos: latestState.workspaceRepos,
          surface,
          presetId: latestState.designPresetId,
        });
      const priorHistory = latestState.refinementHistory[surface] ?? [];

      const result = await refineStitchHtml({
        currentHtml,
        instruction: trimmed,
        surface,
        presetId: latestState.designPresetId,
        blueprint: latestState.productBlueprint,
        repos: targetRepos,
        geminiApiKey: latestState.geminiApiKey,
        llmConfig,
        history: priorHistory,
        signal: lease.signal,
        onSwarmStep: (entry) => {
          set((prev) => ({ swarmSteps: [...prev.swarmSteps, entry] }));
          get().appendLog(
            entry.status === 'retake' ? 'warning' : 'info',
            `[${entry.agentName}] ${entry.summary}`
          );
        },
      });

      if (lease.isAborted() || result.stopReason === 'aborted') {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
        return;
      }

      const turnTimestamp = nowTime();
      set((prev) => {
        const list = prev.htmlVersions[surface] ?? [];
        const nextVersionNum = list.length + 1;
        const versionLabel = `v${nextVersionNum}`;
        const newEntry: StitchHtmlVersion = {
          id: `${versionLabel}-${surface}-${Date.now()}`,
          versionLabel,
          html: result.html,
          prompt: trimmed,
          presetId: prev.designPresetId,
          source: result.source,
          modelId: result.modelId,
          fallbackReason: result.fallbackReason,
          retakeCount: result.retakeCount ?? 0,
          retakeNotes: result.retakeNotes ?? [],
          stopReason: result.stopReason,
          iterationsRun: result.iterationsRun,
          defectScore: result.defectScore,
          swarmLog: result.swarmLog,
          budgetWarning: result.budgetWarning,
          timestamp: turnTimestamp,
        };
        const updatedList = [...list, newEntry];
        const prevTurns = prev.refinementHistory[surface] ?? [];
        const newTurn: RefinementTurn = {
          id: `turn-${surface}-${Date.now()}`,
          instruction: trimmed,
          summary: `${versionLabel} (${result.source}${result.stopReason ? ` · ${result.stopReason}` : ''})`,
          timestamp: turnTimestamp,
          versionLabel,
        };
        return {
          htmlVersions: {
            ...prev.htmlVersions,
            [surface]: updatedList,
          },
          activeHtmlVersionIndex: {
            ...prev.activeHtmlVersionIndex,
            [surface]: updatedList.length - 1,
          },
          refinementHistory: {
            ...prev.refinementHistory,
            [surface]: [...prevTurns, newTurn].slice(-MAX_REFINEMENT_HISTORY),
          },
        };
      });

      lease.recordStep(`Refined ${surface}`);
      if (result.budgetWarning) {
        get().appendLog('warning', `[refine-budget] ${result.budgetWarning}`);
      }
      if (result.fallbackReason) {
        lease.markFallback(result.fallbackReason);
        get().appendLog(
          'warning',
          `! LLM refinement failed (${result.fallbackReason}) — applied local refinement`
        );
      } else {
        get().appendLog(
          'success',
          `✓ Refined ${surface} UI → saved new version (${result.stopReason ?? 'passed'})`
        );
      }
    } catch (err) {
      if (lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else {
        stopReason = 'error';
        errorMessage = err instanceof Error ? err.message : 'Refinement failed';
        get().appendLog('warning', `! ${errorMessage}`);
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isGeneratingDesign: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  cancelActiveRun: () => {
    const summary = sharedRunController.cancel('Cancelled by user');
    if (summary) {
      set({
        lastRunSummary: summary,
        lastRunStopReason: 'cancelled',
      });
      get().appendLog('warning', `[run] Cancelled active ${summary.kind} run`);
    }
  },

  cancelActiveAiRun: () => {
    get().cancelActiveRun();
  },

  handlePreviewRuntimeError: async (error) => {
    const state = get();
    const targetSurface = error.surface ?? state.surfaceMode;
    const sourceLabel = error.source === 'webcontainer' ? 'WebContainer' : 'Preview Iframe';
    const contextPrefix = error.componentTitle
      ? `${error.componentTitle}${error.repoSlug ? ` (${error.repoSlug})` : ''}: `
      : '';
    const detailMessage = `${contextPrefix}${error.message}`;

    const guardStep: SwarmStepEntry = {
      id: `swarm-runtime-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      stage: 'retaker',
      agentName: 'Runtime Guard',
      status: 'retake',
      surface: targetSurface,
      summary: `${sourceLabel} runtime error captured: ${detailMessage}`,
      findings: [detailMessage, ...(error.stack ? [error.stack.split('\n')[0]] : [])],
      timestamp: error.timestamp || nowTime(),
    };

    set((prev) => ({
      lastRuntimeError: error,
      swarmSteps: [...prev.swarmSteps, guardStep],
    }));
    get().appendLog('error', `[runtime-error:${error.source}] ${detailMessage}`);

    if (state.activeRun || state.isGeneratingDesign || state.isSynthesizing) {
      return;
    }

    const versions = state.htmlVersions[targetSurface] ?? [];
    const activeIdx = state.activeHtmlVersionIndex[targetSurface] ?? versions.length - 1;
    const activeVersion = versions[activeIdx];
    const attemptKey = `${targetSurface}:${activeVersion?.id ?? 'initial'}`;
    const priorAttempts = state.runtimeRepairAttempts[attemptKey] ?? 0;

    if (priorAttempts >= MAX_RUNTIME_REPAIR_ATTEMPTS) {
      get().appendLog(
        'warning',
        `[runtime-repair] Reached auto-repair cap (${MAX_RUNTIME_REPAIR_ATTEMPTS}) for ${targetSurface}; awaiting manual refinement.`
      );
      return;
    }

    const lease = sharedRunController.acquire('runtimeRepair', {
      totalSteps: 1,
      maxSteps: 1,
      label: `Auto-repairing ${targetSurface}...`,
    });
    if (!lease) {
      return;
    }

    set((prev) => ({
      runtimeRepairAttempts: {
        ...prev.runtimeRepairAttempts,
        [attemptKey]: priorAttempts + 1,
      },
      activeRun: lease.getSnapshot(),
      isGeneratingDesign: true,
    }));

    get().appendLog(
      'info',
      `[runtime-repair] Running bounded auto-repair pass ${priorAttempts + 1}/${MAX_RUNTIME_REPAIR_ATTEMPTS} for ${targetSurface}...`
    );

    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    try {
      await get().ensureWorkspaceInitialized();
      const { buildLocalStitchHtml, refineStitchHtml } = await loadGenerativeUiEngine();
      const latestState = get();
      const latestVersions = latestState.htmlVersions[targetSurface] ?? [];
      const latestIdx = latestState.activeHtmlVersionIndex[targetSurface] ?? latestVersions.length - 1;
      const currentHtml =
        latestVersions[latestIdx]?.html ??
        buildLocalStitchHtml({
          blueprint: latestState.productBlueprint,
          repos: latestState.workspaceRepos,
          surface: targetSurface,
          presetId: latestState.designPresetId,
        });

      const connectedIds = new Set(latestState.connections.map((c) => c.source));
      const connectedRepos = latestState.workspaceRepos.filter((r) => connectedIds.has(r.id));
      const targetRepos = connectedRepos.length > 0 ? connectedRepos : latestState.workspaceRepos;
      const llmConfig = getLlmConfigFromState(latestState);

      const repairInstruction = `Fix the following live ${sourceLabel} runtime error without removing existing features:\nError: ${detailMessage}${
        error.stack ? `\nStack:\n${error.stack.slice(0, 600)}` : ''
      }\nEnsure all scripts guard against null DOM queries, undefined variables, and unhandled promise rejections.`;

      const result = await refineStitchHtml({
        currentHtml,
        instruction: repairInstruction,
        surface: targetSurface,
        presetId: latestState.designPresetId,
        blueprint: latestState.productBlueprint,
        repos: targetRepos,
        geminiApiKey: latestState.geminiApiKey,
        llmConfig,
        history: latestState.refinementHistory[targetSurface] ?? [],
        signal: lease.signal,
        maxIterations: 2,
        onSwarmStep: (entry) => {
          set((prev) => ({ swarmSteps: [...prev.swarmSteps, entry] }));
        },
      });

      if (lease.isAborted() || result.stopReason === 'aborted') {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
        return;
      }

      set((prev) => {
        const list = prev.htmlVersions[targetSurface] ?? [];
        const nextVersionNum = list.length + 1;
        const versionLabel = `v${nextVersionNum}`;
        const repairedEntry: StitchHtmlVersion = {
          id: `${versionLabel}-${targetSurface}-repair-${Date.now()}`,
          versionLabel,
          html: result.html,
          prompt: `Auto-repair: ${error.message.slice(0, 80)}`,
          presetId: prev.designPresetId,
          source: result.source,
          modelId: result.modelId,
          fallbackReason: result.fallbackReason,
          retakeCount: result.retakeCount ?? 0,
          retakeNotes: result.retakeNotes ?? [],
          stopReason: result.stopReason,
          iterationsRun: result.iterationsRun,
          defectScore: result.defectScore,
          swarmLog: result.swarmLog,
          timestamp: nowTime(),
        };
        const updatedList = [...list, repairedEntry];
        return {
          htmlVersions: {
            ...prev.htmlVersions,
            [targetSurface]: updatedList,
          },
          activeHtmlVersionIndex: {
            ...prev.activeHtmlVersionIndex,
            [targetSurface]: updatedList.length - 1,
          },
          previewRefreshKey: prev.previewRefreshKey + 1,
        };
      });

      lease.recordStep(`Auto-repaired ${targetSurface}`);
      get().appendLog(
        'success',
        `✓ Auto-repaired ${targetSurface} after runtime error (${result.stopReason ?? 'passed'})`
      );
    } catch (err) {
      if (lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else {
        stopReason = 'error';
        errorMessage = err instanceof Error ? err.message : 'Runtime auto-repair failed';
        get().appendLog('warning', `! [runtime-repair] ${errorMessage}`);
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isGeneratingDesign: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  setDesignPreset: async (presetId) => {
    set((prev) => ({
      designPresetId: presetId,
      productBrief: { ...prev.productBrief, designPresetId: presetId },
    }));
    await get().ensureWorkspaceInitialized();
    const { buildLocalStitchHtml } = await loadGenerativeUiEngine();
    const state = get();
    set((prev) => ({
      designPresetId: presetId,
      productBrief: { ...prev.productBrief, designPresetId: presetId },
      htmlVersions: buildInitialHtmlVersions(
        state.productBlueprint,
        state.workspaceRepos,
        presetId,
        buildLocalStitchHtml
      ),
      activeHtmlVersionIndex: { landing: 0, dashboard: 0, mobile: 0, onboarding: 0, pricing: 0 },
      previewRefreshKey: prev.previewRefreshKey + 1,
    }));
    persistWorkspaceState(get);
    const llmConfig: LlmConfig = {
      provider: state.llmProvider,
      geminiApiKey: state.geminiApiKey,
      openRouterApiKey: state.openRouterApiKey,
      openRouterModel: state.openRouterModel,
    };
    if (hasActiveLlmKey(llmConfig)) {
      await get().generateDesign();
    }
  },

  selectHtmlVersion: (index) =>
    set((state) => {
      const surface = state.surfaceMode;
      const list = state.htmlVersions[surface] ?? [];
      if (index < 0 || index >= list.length) return state;
      return {
        activeHtmlVersionIndex: {
          ...state.activeHtmlVersionIndex,
          [surface]: index,
        },
      };
    }),

  autoStitch: async () => {
    const lease = sharedRunController.acquire('autoStitch', {
      totalSteps: 2,
      maxSteps: 2,
      label: 'Auto-stitching workspace...',
    });
    if (!lease) {
      get().appendLog(
        'warning',
        '[run] Ignoring autoStitch — another autonomous run is already active.'
      );
      return;
    }

    const repos = get().workspaceRepos;
    const hasLlm = hasActiveLlmKey(getLlmConfigFromState(get()));
    let stopReason: RunStopReason = 'completed';
    let errorMessage: string | undefined;

    set((state) => ({
      activeRun: lease.getSnapshot(),
      isSynthesizing: true,
      isGeneratingDesign: true,
      previewMode: 'stitch',
      connections: repos.map((repo) => ({
        id: `edge-${repo.id}-to-master`,
        source: repo.id,
        target: 'stitched-frontend',
        accent: repo.accent,
      })),
      workspaceRepos: state.workspaceRepos.map((repo) => ({
        ...repo,
        components: repo.components.map((comp, idx) =>
          idx === 0 ? { ...comp, selected: true } : comp
        ),
      })),
    }));

    try {
      const inventOutcome = await executeInventProductStep(get, set, lease);
      set({ isSynthesizing: false, activeRun: lease.getSnapshot() });

      if (inventOutcome.aborted || lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
        get().appendLog('warning', '[auto-stitch] Cancelled during blueprint synthesis.');
        return;
      }
      if (inventOutcome.errorMessage) {
        stopReason = 'error';
        errorMessage = inventOutcome.errorMessage;
        return;
      }
      if (hasLlm && inventOutcome.blueprint?.synthesisError) {
        stopReason = 'fallback_halted';
        errorMessage = inventOutcome.blueprint.synthesisError;
        lease.markFallback(inventOutcome.blueprint.synthesisError);
        get().appendLog(
          'warning',
          `[auto-stitch] Halted autonomous run (fallback_halted) after LLM synthesis error: ${inventOutcome.blueprint.synthesisError}`
        );
        return;
      }

      const targetSurface = get().surfaceMode;
      const designOutcome = await executeGenerateDesignStep(get, set, targetSurface, lease, {
        managedByParent: true,
      });

      if (designOutcome.aborted || lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
        get().appendLog('warning', `[auto-stitch] Cancelled during ${targetSurface} generation.`);
        return;
      }
      if (designOutcome.errorMessage) {
        stopReason = 'error';
        errorMessage = designOutcome.errorMessage;
        return;
      }
      if (hasLlm && designOutcome.result?.fallbackReason) {
        stopReason = 'fallback_halted';
        errorMessage = designOutcome.result.fallbackReason;
        lease.markFallback(designOutcome.result.fallbackReason);
        get().appendLog(
          'warning',
          `[auto-stitch] Halted autonomous run (fallback_halted) on ${targetSurface}: ${designOutcome.result.fallbackReason}`
        );
        return;
      }

      stopReason = 'completed';
    } catch (err) {
      if (lease.isAborted()) {
        stopReason = 'cancelled';
        errorMessage = 'Cancelled by user';
      } else {
        stopReason = 'error';
        errorMessage = err instanceof Error ? err.message : 'Auto-stitch failed';
        get().appendLog('warning', `! [auto-stitch] ${errorMessage}`);
      }
    } finally {
      const summary = lease.finish(stopReason, errorMessage);
      set({
        isSynthesizing: false,
        isGeneratingDesign: false,
        activeRun: null,
        lastRunSummary: summary,
        lastRunStopReason: summary.stopReason,
      });
    }
  },

  addExternalContextUrls: (urls) =>
    set((state) => {
      if (urls.length === 0) return state;
      const seen = new Set(state.externalContextUrls.map((u) => u.url.toLowerCase()));
      const merged = [...state.externalContextUrls];
      for (const item of urls) {
        const key = item.url.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
      return { externalContextUrls: merged };
    }),

  importReposFromSheet: async (slugs, webUrls = []) => {
    const cleanSlugs = slugs
      .slice(0, 12)
      .map((slug) => slug.trim())
      .filter(Boolean);
    if (webUrls.length > 0) {
      get().addExternalContextUrls(webUrls);
      get().appendLog(
        'info',
        `[url-bridge] Bridged ${webUrls.length} external web/OpenAPI/spec URL(s) into product context.`
      );
    }

    let didSeedRepos = false;
    if (cleanSlugs.length > 0) {
      get().appendLog('info', `[sheet] Importing ${cleanSlugs.length} repositories into canvas...`);

      const initialState = get();
      const seenIds = new Set(initialState.workspaceRepos.map((r) => r.id));
      const baseCount = initialState.workspaceRepos.length;

      interface SeededSheetEntry {
        input: string;
        seedRepo: RepoItem;
        isPresetOrPrivate: boolean;
        repoIndex: number;
      }

      const seededEntries: SeededSheetEntry[] = [];

      for (const trimmed of cleanSlugs) {
        const existingPrivate = initialState.privateRepos.find(
          (r) => r.id === trimmed || r.slug === trimmed
        );
        const existingPreset = PRESET_REPOS[trimmed];
        const parsed = parseGitHubRepoUrl(trimmed);
        const id = existingPrivate?.id ?? existingPreset?.id ?? parsed?.displaySlug ?? trimmed;

        if (seenIds.has(id)) {
          get().appendLog('info', `[canvas] ${id} is already linked on the canvas`);
          continue;
        }
        seenIds.add(id);

        const repoIndex = baseCount + seededEntries.length;
        const nextAccent: RepoAccent = repoIndex % 2 === 0 ? 'primary' : 'secondary';
        const seedRepo: RepoItem = existingPrivate
          ? { ...existingPrivate, accent: nextAccent }
          : existingPreset
            ? { ...existingPreset, accent: nextAccent }
            : createPlaceholderRepo(trimmed, nextAccent);

        seededEntries.push({
          input: trimmed,
          seedRepo,
          isPresetOrPrivate: Boolean(existingPreset || existingPrivate),
          repoIndex,
        });
      }

      if (seededEntries.length > 0) {
        didSeedRepos = true;
        graphSyncSeq += 1;
        set((state) => {
          const seedRepos = seededEntries.map((entry) => entry.seedRepo);
          const existingLibraryIds = new Set(state.libraryRepos.map((r) => r.id));
          const newLibraryRepos = seedRepos
            .filter((r) => !existingLibraryIds.has(r.id))
            .reverse();
          const nextPositions = { ...state.nodePositions };
          const newConnections: CanvasConnection[] = [];

          for (const entry of seededEntries) {
            nextPositions[entry.seedRepo.id] = {
              x: 24,
              y: 40 + entry.repoIndex * 128,
            };
            newConnections.push({
              id: `edge-${entry.seedRepo.id}-to-master`,
              source: entry.seedRepo.id,
              target: 'stitched-frontend',
              accent: entry.seedRepo.accent,
            });
          }

          return {
            workspaceRepos: [...state.workspaceRepos, ...seedRepos],
            libraryRepos:
              newLibraryRepos.length > 0
                ? [...newLibraryRepos, ...state.libraryRepos]
                : state.libraryRepos,
            connections: [...state.connections, ...newConnections],
            nodePositions: nextPositions,
            hmrLatencyMs: 32 + Math.floor(Math.random() * 18),
          };
        });

        await runWithConcurrency(seededEntries, SHEET_IMPORT_MAX_CONCURRENCY, async (entry) => {
          const { input, seedRepo, isPresetOrPrivate } = entry;
          get().appendLog('info', `[github] Inspecting ${seedRepo.owner}/${seedRepo.repo}...`);

          try {
            const liveRepo = await fetchGitHubRepo(input, {
              accent: seedRepo.accent,
              existing: seedRepo,
              token: get().githubToken,
            });

            set((state) => ({
              workspaceRepos: state.workspaceRepos.map((r) =>
                r.id === seedRepo.id ? { ...liveRepo, id: seedRepo.id } : r
              ),
              libraryRepos: state.libraryRepos.map((r) =>
                r.id === seedRepo.id ? { ...liveRepo, id: seedRepo.id } : r
              ),
            }));

            get().appendLog(
              'success',
              `✓ Linked ${liveRepo.slug} · ${liveRepo.components.length} components from ${liveRepo.selectedBranch}`
            );
          } catch (err) {
            const message = err instanceof Error ? err.message : 'GitHub fetch failed';
            const rateLimited = /rate limit|403|429/i.test(message);
            if (!isPresetOrPrivate) {
              set((state) => ({
                workspaceRepos: state.workspaceRepos.map((r) =>
                  r.id === seedRepo.id
                    ? {
                        ...r,
                        fetchStatus: 'error',
                        fetchError: message,
                        description: message,
                        isRateLimited: rateLimited,
                        statusNotice: rateLimited
                          ? 'Rate limited — Connect GitHub'
                          : message,
                        components: [],
                      }
                    : r
                ),
                libraryRepos: state.libraryRepos.map((r) =>
                  r.id === seedRepo.id
                    ? {
                        ...r,
                        fetchStatus: 'error',
                        fetchError: message,
                        isRateLimited: rateLimited,
                        statusNotice: rateLimited
                          ? 'Rate limited — Connect GitHub'
                          : message,
                        components: [],
                      }
                    : r
                ),
              }));
            }
            get().appendLog('warning', `! ${message}`);
          }
        });
      }
    }

    if (didSeedRepos || webUrls.length > 0) {
      persistWorkspaceState(get);
    }
    await get().inventProduct();
  },

  openInspector: (repoId) => {
    set({ inspectedRepoId: repoId });
    const repo = get().workspaceRepos.find((r) => r.id === repoId);
    if (repo && repo.fetchStatus === 'preset') {
      void get().refreshRepoFromGitHub(repoId);
    }
  },

  closeInspector: () => set({ inspectedRepoId: null }),
  openExportModal: () => set({ isExportModalOpen: true }),
  closeExportModal: () => set({ isExportModalOpen: false }),
  openGitHubModal: () => set({ isGitHubModalOpen: true }),
  closeGitHubModal: () => set({ isGitHubModalOpen: false }),
  openImportSheetModal: () => set({ isImportSheetModalOpen: true }),
  closeImportSheetModal: () => set({ isImportSheetModalOpen: false }),
  openGeminiModal: () => set({ isGeminiModalOpen: true }),
  closeGeminiModal: () => set({ isGeminiModalOpen: false }),
  openBriefModal: () => set({ isBriefModalOpen: true }),
  closeBriefModal: () => set({ isBriefModalOpen: false }),
  updateProductBrief: (updates) =>
    set((state) => {
      const nextBrief = { ...state.productBrief, ...updates };
      const syncUpdates: Partial<StitchState> = { productBrief: nextBrief };
      if (updates.designPresetId) {
        syncUpdates.designPresetId = updates.designPresetId;
      }
      if (updates.preferredProvider) {
        setStoredLlmProvider(updates.preferredProvider);
        syncUpdates.llmProvider = updates.preferredProvider;
      }
      if (updates.preferredModel && (updates.preferredProvider ?? state.llmProvider) === 'openrouter') {
        setStoredOpenRouterModel(updates.preferredModel);
        syncUpdates.openRouterModel = updates.preferredModel;
      }
      return syncUpdates;
    }),
  proposeBriefFromRepos: () => {
    const state = get();
    const proposed = buildProposedBrief(state.workspaceRepos, state.designPresetId, {
      provider: state.llmProvider,
      geminiApiKey: state.geminiApiKey,
      openRouterApiKey: state.openRouterApiKey,
      openRouterModel: state.openRouterModel,
    });
    set({ productBrief: proposed });
    return proposed;
  },
  saveLlmSettings: ({ provider, geminiApiKey, openRouterApiKey, openRouterModel }) => {
    setStoredLlmProvider(provider);
    setStoredGeminiKey(geminiApiKey);
    setStoredOpenRouterKey(openRouterApiKey);
    setStoredOpenRouterModel(openRouterModel);
    set((state) => ({
      llmProvider: provider,
      geminiApiKey,
      openRouterApiKey,
      openRouterModel,
      productBrief: {
        ...state.productBrief,
        preferredProvider: provider,
        preferredModel: provider === 'openrouter' ? openRouterModel : DEFAULT_GEMINI_MODEL,
      },
    }));
    const activeLabel =
      provider === 'openrouter'
        ? `OpenRouter (${openRouterModel})`
        : `Gemini (${DEFAULT_GEMINI_MODEL})`;
    get().appendLog(
      'success',
      `✓ AI Provider set to ${activeLabel}${
        (provider === 'openrouter' ? openRouterApiKey : geminiApiKey)
          ? ' — API key stored locally'
          : ' — using local engine fallback until key is added'
      }`
    );
  },

  connectGitHubToken: async (token) => {
    const user = await validateGitHubToken(token);
    setStoredGitHubToken(token);
    set({ githubToken: token.trim(), githubUser: user });
    get().appendLog(
      'success',
      `✓ Connected GitHub as @${user.login} (${user.rateLimitRemaining ?? '5000'} API req remaining)`
    );
    try {
      const privates = await fetchUserPrivateRepos(token.trim());
      set({ privateRepos: privates });
      get().appendLog('info', `[github] Indexed ${privates.length} private repositories`);
    } catch {
      // Token may only have public_repo scope; keep connected cleanly
    }

    const erroredRepos = get().workspaceRepos.filter(
      (r) => r.fetchStatus === 'error' || r.isRateLimited
    );
    if (erroredRepos.length > 0) {
      await Promise.all(erroredRepos.map((r) => get().retryRepoFetch(r.id)));
    }
  },

  disconnectGitHub: () => {
    setStoredGitHubToken(null);
    set({
      githubToken: null,
      githubUser: null,
      privateRepos: [],
    });
    get().appendLog('info', '[github] Disconnected Personal Access Token');
  },

  hydrateGitHubSession: async () => {
    if (sessionHydrated) return;
    sessionHydrated = true;
    const token = get().githubToken;
    if (!token) return;
    try {
      const user = await validateGitHubToken(token);
      set({ githubUser: user });
      const privates = await fetchUserPrivateRepos(token);
      set({ privateRepos: privates });
    } catch {
      // Stale token; clear silently
      setStoredGitHubToken(null);
      set({ githubToken: null, githubUser: null });
    }
  },

  setViewMode: (viewMode) => set({ viewMode }),
  setPreviewMode: (previewMode) => set({ previewMode }),
  setSurfaceMode: (surfaceMode) => {
    const state = get();
    const existing = state.htmlVersions[surfaceMode] ?? [];
    const activeIdx = state.activeHtmlVersionIndex[surfaceMode] ?? 0;
    const currentVer = existing[activeIdx];

    if (existing.length === 0 || (currentVer && currentVer.presetId !== state.designPresetId)) {
      if (generativeUiEngineModule) {
        const generated = generativeUiEngineModule.buildLocalStitchHtml({
          blueprint: state.productBlueprint,
          repos: state.workspaceRepos,
          surface: surfaceMode,
          presetId: state.designPresetId,
        });
        set((prev) => ({
          surfaceMode,
          htmlVersions: {
            ...prev.htmlVersions,
            [surfaceMode]: [
              ...existing,
              {
                id: `v${existing.length + 1}-${surfaceMode}-${Date.now()}`,
                versionLabel: `v${existing.length + 1}`,
                html: generated,
                prompt: `Rendered ${surfaceMode} (${prev.designPresetId})`,
                presetId: prev.designPresetId,
                source: 'local',
                timestamp: nowTime(),
              },
            ],
          },
          activeHtmlVersionIndex: {
            ...prev.activeHtmlVersionIndex,
            [surfaceMode]: existing.length,
          },
        }));
      } else {
        set({ surfaceMode });
        void get()
          .ensureWorkspaceInitialized()
          .then(async () => {
            const { buildLocalStitchHtml } = await loadGenerativeUiEngine();
            const latest = get();
            const latestExisting = latest.htmlVersions[surfaceMode] ?? [];
            const latestActiveIdx = latest.activeHtmlVersionIndex[surfaceMode] ?? 0;
            const latestVer = latestExisting[latestActiveIdx];
            if (
              latestExisting.length === 0 ||
              (latestVer && latestVer.presetId !== latest.designPresetId)
            ) {
              const generated = buildLocalStitchHtml({
                blueprint: latest.productBlueprint,
                repos: latest.workspaceRepos,
                surface: surfaceMode,
                presetId: latest.designPresetId,
              });
              set((prev) => ({
                htmlVersions: {
                  ...prev.htmlVersions,
                  [surfaceMode]: [
                    ...latestExisting,
                    {
                      id: `v${latestExisting.length + 1}-${surfaceMode}-${Date.now()}`,
                      versionLabel: `v${latestExisting.length + 1}`,
                      html: generated,
                      prompt: `Rendered ${surfaceMode} (${prev.designPresetId})`,
                      presetId: prev.designPresetId,
                      source: 'local',
                      timestamp: nowTime(),
                    },
                  ],
                },
                activeHtmlVersionIndex: {
                  ...prev.activeHtmlVersionIndex,
                  [surfaceMode]: latestExisting.length,
                },
              }));
            }
          });
      }
    } else {
      set({ surfaceMode });
    }
    persistWorkspaceState(get);
  },
  setPreviewDevice: (previewDevice) => set({ previewDevice }),
  setRepoLibraryTab: (repoLibraryTab) => set({ repoLibraryTab }),
  setRepoSearchQuery: (repoSearchQuery) => set({ repoSearchQuery }),
  toggleConsole: () => set((state) => ({ isConsoleOpen: !state.isConsoleOpen })),
  setAllowRemix: (allowRemix) => set({ allowRemix }),
  refreshPreview: () => set((state) => ({ previewRefreshKey: state.previewRefreshKey + 1 })),

  appendLog: (type, message) =>
    set((state) => ({
      consoleLogs: [
        ...state.consoleLogs.slice(-49),
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          type,
          message,
        },
      ],
    })),

  bootWebContainer: async () => {
    if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
      set({
        webContainerStatus: 'ready',
        webContainerPhase: 'idle',
        webContainerError: null,
      });
      get().appendLog(
        'info',
        '[sandbox] Instant Preview active (WebContainer requires COOP/COEP cross-origin isolation)'
      );
      return;
    }
    try {
      set({ webContainerStatus: 'booting', webContainerPhase: 'booting' });
      const { bootWebContainerSingleton } = await loadWebContainerModule();
      await bootWebContainerSingleton(
        (level, msg) => get().appendLog(level, msg),
        (phase) => set({ webContainerPhase: phase })
      );
      set({
        webContainerStatus: 'ready',
        webContainerPhase: get().webContainerUrl ? 'ready' : 'idle',
        webContainerError: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebContainer failed to boot';
      set({
        webContainerStatus: 'error',
        webContainerPhase: 'error',
        webContainerError: msg,
      });
      get().appendLog('warning', `! ${msg}`);
    }
  },

  ensureWorkspaceInitialized: async () => {
    if (workspaceInitialized) return;
    if (workspaceInitPromise) return workspaceInitPromise;

    const seqAtStart = graphSyncSeq;
    workspaceInitPromise = loadWorkspaceEngines()
      .then(([synth, ui]) => {
        if (workspaceInitialized || seqAtStart !== graphSyncSeq) return;
        workspaceInitialized = true;
        const state = get();
        const activeRepos = getActiveWorkspaceRepos(state);
        set(
          buildSynthesizedWorkspacePatch({
            projectTitle: state.projectTitle,
            repos: activeRepos,
            externalContextUrls: state.externalContextUrls,
            designPresetId: state.designPresetId,
            productBrief: state.productBrief,
            synth,
            ui,
          })
        );
      })
      .finally(() => {
        workspaceInitPromise = null;
      });

    return workspaceInitPromise;
  },

  buildShareableUrl: () => {
    const token = encodeWorkspaceSnapshot(buildWorkspaceSnapshot(get()));
    if (typeof window === 'undefined') return `https://repostitch.vercel.app/workspace#s=${token}`;
    const fullUrl = `${window.location.origin}/workspace#s=${token}`;
    try {
      window.history.replaceState(null, '', `/workspace#s=${token}`);
    } catch {
      // ignore history errors
    }
    return fullUrl;
  },

  restoreFromShareHashOrStorage: async () => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash || '';
    const shared = hash.startsWith('#s=') ? decodeWorkspaceSnapshot(hash) : null;
    if (shared && shared.repoSlugs.length > 0 && hash !== lastRestoredShareHash) {
      lastRestoredShareHash = hash;
      workspaceRestored = true;
      set({ projectTitle: shared.projectTitle, surfaceMode: shared.surfaceMode });
      await get().launchWorkspaceWithRepos(shared.repoSlugs, shared.externalContextUrls ?? [], {
        projectTitle: shared.projectTitle,
        prompt: shared.productBrief?.productGoal,
        presetId: shared.designPresetId,
      });
      if (shared.productBrief) {
        set({ productBrief: shared.productBrief });
      }
      get().appendLog('success', `✓ Restored shared workspace "${shared.projectTitle}" from URL state`);
      return true;
    }

    if (workspaceRestored) return false;
    workspaceRestored = true;

    if (hasExplicitLaunch) return false;
    const saved = loadLocalWorkspaceSnapshot();
    if (saved && saved.repoSlugs.length > 0) {
      set({ projectTitle: saved.projectTitle, surfaceMode: saved.surfaceMode });
      await get().launchWorkspaceWithRepos(saved.repoSlugs, saved.externalContextUrls ?? [], {
        prompt: saved.productBrief?.productGoal,
        presetId: saved.designPresetId,
      });
      if (saved.productBrief) {
        set({ productBrief: saved.productBrief });
      }
      get().appendLog('info', `[storage] Restored browser workspace (${saved.repoSlugs.length} repos)`);
      return true;
    }

    return false;
  },
}));
