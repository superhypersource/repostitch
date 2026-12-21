export type RepoAccent = 'primary' | 'secondary';

export type FrameworkType =
  | 'React'
  | 'Next.js'
  | 'Vue'
  | 'Svelte'
  | 'Astro'
  | 'Vanilla JS'
  | 'Python'
  | 'Rust'
  | 'Go'
  | 'MCP'
  | 'TypeScript';

export type ArchitectureLayer =
  | 'UI / Edge'
  | 'API & Routing'
  | 'AI Agents'
  | 'Tools / MCP'
  | 'Data & Infra';

export type ModuleKind = 'ui' | 'api' | 'agent' | 'tool' | 'theme';

export interface RepoComponent {
  id: string;
  name: string;
  filePath: string;
  sizeKb: number;
  selected: boolean;
  category: ModuleKind;
  badgeText?: string;
  isPlaceholder?: boolean;
  propsContract: Record<string, string>;
}

export interface RepoArchitectureDossier {
  slug: string;
  stack: string;
  layer: ArchitectureLayer;
  routes: string[];
  schemas: string[];
  envVars: string[];
  stackSignals: string[];
  compactSummary: string;
}

export interface ExternalContextUrl {
  url: string;
  hostname: string;
  kind: 'openapi' | 'docs' | 'webapp' | 'spec';
  note?: string;
}

export interface FourZoneItem {
  title: string;
  summary: string;
  repos: string[];
  capabilities: string[];
}

export interface FourZoneArchitecture {
  experienceUi: FourZoneItem;
  coreLogicApis: FourZoneItem;
  dataState: FourZoneItem;
  agentsAutomation: FourZoneItem;
}

export interface RepoItem {
  id: string;
  slug: string;
  owner: string;
  repo: string;
  url: string;
  stars: number;
  starsFormatted: string;
  defaultBranch: string;
  branches: string[];
  selectedBranch: string;
  versionLabel: string;
  framework: FrameworkType;
  architectureLayer: ArchitectureLayer;
  detectedStacks: string[];
  licenseSpdx?: string | null;
  licensePolicy?: 'permissive' | 'copyleft' | 'unlicensed';
  readmeSummary?: string;
  dossier?: RepoArchitectureDossier;
  accent: RepoAccent;
  isPublic: boolean;
  description: string;
  topics?: string[];
  components: RepoComponent[];
  mockDataMode: boolean;
  inheritTailwindTokens: boolean;
  overrideDarkTheme: boolean;
  fetchStatus: 'preset' | 'loading' | 'live' | 'error';
  fetchError?: string;
  statusNotice?: string;
  isRateLimited?: boolean;
  fileTreeCount?: number;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  rateLimitRemaining?: number;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  type: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

export interface RepoRoleMapping {
  slug: string;
  role: string;
  contribution: string;
}

export type SwarmStage = 'scout' | 'architect' | 'inventor' | 'retaker';

export type ConvergenceReason =
  | 'passed'
  | 'converged'
  | 'max_iterations'
  | 'timeout'
  | 'token_budget'
  | 'aborted'
  | 'provider_fallback';

export interface RubricFinding {
  id: string;
  severity: 'blocking' | 'warning';
  category:
    | 'dom-structure'
    | 'closing-tags'
    | 'external-cdn'
    | 'repo-coverage'
    | 'interactivity'
    | 'placeholder'
    | 'contract'
    | 'budget';
  message: string;
}

export interface RefinementTurn {
  id: string;
  instruction: string;
  summary: string;
  timestamp: string;
  versionLabel?: string;
}

export interface RuntimePreviewError {
  message: string;
  stack?: string;
  source: 'iframe' | 'webcontainer';
  componentTitle?: string;
  repoSlug?: string;
  surface?: SurfaceMode;
  timestamp: string;
}

export type PreviewTelemetryKind =
  | 'window.onerror'
  | 'unhandledrejection'
  | 'console.error'
  | 'broken-navigation'
  | 'missing-handlers'
  | 'verification-report';

export interface PreviewTelemetryEvent {
  type: 'repostitch:telemetry';
  kind: PreviewTelemetryKind;
  surface: SurfaceMode;
  message: string;
  stack?: string;
  targetSurface?: string;
  verificationId?: string;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export interface SurfaceVerificationResult {
  surface: SurfaceMode;
  passed: boolean;
  timedOut: boolean;
  errors: PreviewTelemetryEvent[];
  warnings: PreviewTelemetryEvent[];
  checkedAt: string;
  repairPassesRun?: number;
}

export type SharedSurfaceStateValue = string | number | boolean | null;
export type SharedSurfaceState = Record<string, SharedSurfaceStateValue>;

export interface SwarmStepEntry {
  id: string;
  stage: SwarmStage;
  agentName: string;
  status: 'running' | 'done' | 'retake';
  summary: string;
  timestamp: string;
  iteration?: number;
  maxIterations?: number;
  defectScore?: number;
  blockingDefects?: number;
  findings?: string[];
  stopReason?: ConvergenceReason;
  surface?: SurfaceMode;
}

export interface DesignContract {
  name: string;
  presetId: DesignPresetId;
  aesthetic: string;
  paletteTokens: {
    background: string;
    surface: string;
    surfaceMuted: string;
    text: string;
    mutedText: string;
    border: string;
    primary: string;
    secondary: string;
  };
  typographyScale: {
    display: string;
    headline: string;
    body: string;
    mono: string;
  };
  layoutRules: string[];
  surfaceContracts: {
    landing: string;
    dashboard: string;
    mobile: string;
    onboarding: string;
    pricing: string;
  };
  repoBindings: Array<{
    slug: string;
    stack: string;
    layer: string;
    visualTreatment: string;
  }>;
}

export type ProductGoalPreset = 'ai-workspace' | 'saas' | 'marketplace' | 'creator-tool' | 'custom';

export interface ProductScreenBrief {
  productGoalPreset: ProductGoalPreset;
  productGoal: string;
  targetAudience: string;
  selectedScreens: SurfaceMode[];
  designPresetId: DesignPresetId;
  preferredProvider: 'gemini' | 'openrouter';
  preferredModel: string;
  additionalNotes: string;
}

export interface LiveProjectFileNode {
  path: string;
  purpose: string;
  ownerRepo: string;
}

export interface RepoWiringFlow {
  sourceRepo: string;
  targetLayer: string;
  ownership: string;
  dataFlow: string;
  reuseMethod?: string;
  cliCommand?: string;
  dddLayer?: string;
  licenseNote?: string;
}

export interface LiveProjectArchitecture {
  summary: string;
  fileTree: LiveProjectFileNode[];
  wiringFlows: RepoWiringFlow[];
  dependencies: string[];
  envChecklist: Array<{
    key: string;
    description: string;
    required: boolean;
  }>;
  shippingSteps: Array<{
    title: string;
    commandOrAction: string;
  }>;
}

export interface ProductBlueprint {
  productName: string;
  tagline: string;
  targetAudience: string;
  coreProblemSolved: string;
  synthesizedBy: 'gemini' | 'openrouter' | 'local';
  synthesizedModel?: string;
  synthesisError?: string;
  generatedAt: string;
  repoRoleMap: RepoRoleMapping[];
  fourZoneArchitecture?: FourZoneArchitecture;
  combinedDossierSummary?: string;
  liveProjectArchitecture?: LiveProjectArchitecture;
  retakeCount?: number;
  retakeImprovements?: string[];
  swarmLog?: SwarmStepEntry[];
  stopReason?: ConvergenceReason;
  iterationsRun?: number;
  defectScore?: number;
  landing: {
    heroHeadline: string;
    heroSubheadline: string;
    primaryCta: string;
    secondaryCta: string;
    features: Array<{
      title: string;
      description: string;
      sourceRepo: string;
    }>;
    pricingTiers: Array<{
      name: string;
      price: string;
      summary: string;
    }>;
  };
  dashboard: {
    navItems: string[];
    kpis: Array<{
      label: string;
      value: string;
      delta: string;
    }>;
    primaryActionLabel: string;
    modules: Array<{
      title: string;
      repoSlug: string;
      summary: string;
      metric: string;
    }>;
  };
  mobile: {
    tabs: string[];
    greeting: string;
    quickActions: string[];
    cards: Array<{
      title: string;
      subtitle: string;
      badge: string;
      repoSlug: string;
    }>;
  };
  onboarding?: {
    welcomeHeadline: string;
    steps: Array<{
      title: string;
      description: string;
      repoSlug: string;
    }>;
    roles: string[];
  };
  pricing?: {
    billingHeadline: string;
    workflowSteps: Array<{
      stage: string;
      repoSlug: string;
      action: string;
    }>;
  };
}

export type DesignPresetId =
  | 'auto'
  | 'framer'
  | 'webflow'
  | 'obsidian'
  | 'crisp-saas'
  | 'dark-ops'
  | 'tactile';

export interface StitchHtmlVersion {
  id: string;
  versionLabel: string;
  html: string;
  prompt: string;
  presetId: DesignPresetId;
  source: 'gemini' | 'openrouter' | 'local';
  modelId?: string;
  fallbackReason?: string;
  retakeCount?: number;
  retakeNotes?: string[];
  stopReason?: ConvergenceReason;
  iterationsRun?: number;
  defectScore?: number;
  swarmLog?: SwarmStepEntry[];
  budgetWarning?: string;
  runtimeVerified?: boolean;
  runtimeWarnings?: string[];
  timestamp: string;
}

export type ViewMode = 'canvas' | 'split' | 'preview';
export type PreviewMode = 'stitch' | 'webcontainer';
export type SurfaceMode = 'landing' | 'dashboard' | 'mobile' | 'onboarding' | 'pricing';
export type PreviewDevice = 'desktop' | 'tablet' | 'mobile';
export type RepoLibraryTab = 'public' | 'private' | 'trending';
export type WebContainerPhase =
  | 'idle'
  | 'booting'
  | 'installing'
  | 'stitching'
  | 'ready'
  | 'error';
