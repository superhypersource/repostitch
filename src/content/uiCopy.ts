import type { SurfaceMode, SwarmStage } from '../types/repostitch';

export interface ReplayCursor {
  name: string;
  color: string;
  x: string;
  y: string;
  note: string;
}

export interface ReplayFrame {
  stageLabel: string;
  box: {
    left: string;
    top: string;
    width: string;
    height: string;
    dims: string;
  };
  cursors: ReplayCursor[];
}

export const SWARM_STAGE_LABELS: Record<SwarmStage, string> = {
  scout: 'Scout',
  architect: 'Architect',
  inventor: 'Builder',
  retaker: 'Reviewer',
};

export const PREVIEW_COPY = {
  toolbar: {
    styleGuide: 'Style Guide',
    styleGuideTitle: 'Inspect style guide tokens and layout rules',
    architecture: 'Architecture',
    architectureTitle: 'Inspect app architecture and repository summary',
    filesExport: 'Files & Export',
    filesExportTitle: 'Inspect project file tree, wiring, and export checklist',
  },
  actions: {
    buildReplay: 'Build Replay',
    buildReplayTitle: 'Replay the step-by-step build sequence over the preview',
    regenerate: 'Regenerate',
    regenerateTitle: 'Regenerate product blueprint',
    revisionSingular: 'revision',
    revisionPlural: 'revisions',
  },
  drawers: {
    appArchitectureTitle: 'App Architecture',
    openFullArchitectureCta: 'Open Full Architecture →',
    buildActivityLogTitle: 'Build Activity Log',
    buildPipelineSteps: 'Scout → Architect → Builder → Reviewer',
    qualityImprovementsTitle: 'Quality Improvements',
    styleGuideCopyButton: 'Copy Style Guide JSON',
    surfaceGuidelinesLabel: 'Surface Guidelines',
    architectureDrawerTitle: 'App Architecture & Repository Summary',
    architectureCopyButton: 'Copy Summary',
    repoSummariesHeading: 'Repository Summaries',
  },
  replayOverlayAriaLabel: 'Build Replay Overlay',
} as const;

export const SIDEBAR_COPY = {
  privateRepoTitle: 'Connect GitHub PAT',
  privateRepoHelperPrefix: 'Add a Personal Access Token (',
  privateRepoScope: 'repo',
  privateRepoHelperSuffix:
    ' scope) to browse and stitch your private GitHub repositories directly in the workspace.',
  privateRepoCta: 'Connect GitHub',
} as const;

export const IMPORT_MODAL_COPY = {
  externalSpecLinksBadge: 'External Spec Links',
  detectedUrlsHeading: 'Detected Web / OpenAPI / Spec URLs',
} as const;

export const SETTINGS_COPY = {
  sessionDescription: 'Manage your active sign-in session and workspace access on this device.',
} as const;

export const HEADER_COPY = {
  aiProviderLabels: {
    gemini: 'AI: Gemini',
    openrouter: 'AI: OpenRouter',
    setup: 'AI: Setup',
  },
  aiProviderAriaLabel: 'Configure AI provider',
  aiProviderTitle: 'Configure AI provider API key (Gemini or OpenRouter)',
  connectGitHub: 'Connect GitHub',
  githubShort: 'GitHub',
  accountMenuAriaLabel: 'Account menu',
  menuItems: {
    dashboard: 'Dashboard',
    settings: 'Settings',
    billing: 'Billing & plan',
    connectGitHub: 'Connect GitHub',
    signOut: 'Sign out',
  },
} as const;

export function getAiProviderLabel(
  llmProvider: 'gemini' | 'openrouter',
  hasActiveAiKey: boolean
): string {
  if (!hasActiveAiKey) return HEADER_COPY.aiProviderLabels.setup;
  return llmProvider === 'openrouter'
    ? HEADER_COPY.aiProviderLabels.openrouter
    : HEADER_COPY.aiProviderLabels.gemini;
}

export function getUserInitials(name?: string | null, fallbackHandle?: string | null): string {
  const cleaned = (name ?? '').trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }
  const handle = (fallbackHandle ?? '').replace(/^@/, '').trim();
  if (handle) {
    return handle.slice(0, 2).toUpperCase();
  }
  return 'U';
}

export function formatStyleGuideName(contractName: string): string {
  return contractName.replace(/\s*OpenDesign\s+Contract$/i, ' Style Guide');
}

export function getBuildStageDisplayName(stage: SwarmStage, agentName?: string): string {
  if (stage in SWARM_STAGE_LABELS) {
    return SWARM_STAGE_LABELS[stage];
  }
  return sanitizeBuildLogText(agentName ?? 'Builder');
}

export function sanitizeBuildLogText(text: string): string {
  return text
    .replace(/Tom\s*\/\s*Jerry\s+Retaker/gi, 'Reviewer')
    .replace(/Tom\s*\/\s*Jerry\s+retakes?/gi, 'quality revisions')
    .replace(/Goal-Retaker\s+Swarm\s+Log/gi, PREVIEW_COPY.drawers.buildActivityLogTitle)
    .replace(/Goal-Retaker\s+Audit/gi, 'Quality Review')
    .replace(/Goal-Retaker\s+Swarm/gi, 'build pipeline')
    .replace(/Tom-jerry\.ai/gi, 'private GitHub')
    .replace(/\b4-Zone\s+Business\s+Architecture\b/gi, PREVIEW_COPY.drawers.appArchitectureTitle)
    .replace(/\b4-Zone\s+Architecture\b/gi, PREVIEW_COPY.drawers.appArchitectureTitle)
    .replace(/\b4-Zone\b/gi, PREVIEW_COPY.toolbar.architecture)
    .replace(/\bOpenDesign\s+Contract\b/gi, PREVIEW_COPY.toolbar.styleGuide)
    .replace(/\bOpenDesign\b/gi, 'Style Guide')
    .replace(/\bswarm\s+pipeline\b/gi, 'build pipeline')
    .replace(/\bRetaker\b/gi, 'Reviewer')
    .replace(/\bJerry\b/gi, 'Reviewer')
    .replace(/\bTom\b/gi, 'Reviewer');
}

export function buildReplayFrames(
  surfaceMode: SurfaceMode,
  primarySlug: string,
  repoCount: number
): ReplayFrame[] {
  const isMobileFrame = surfaceMode === 'mobile';
  return [
    {
      stageLabel: 'Scout · Mapping repo capabilities & routes',
      box: isMobileFrame
        ? { left: '26%', top: '12%', width: '48%', height: '22%', dims: '356 × 132' }
        : { left: '6%', top: '10%', width: '88%', height: '26%', dims: '960 × 184' },
      cursors: [
        { name: 'Scout', color: '#06B6D4', x: '22%', y: '18%', note: `AST ${primarySlug}` },
        { name: 'Architect', color: '#8B5CF6', x: '72%', y: '15%', note: 'Grid tokens' },
        { name: 'Builder', color: '#10B981', x: '45%', y: '68%', note: 'Copy queue' },
        { name: 'Reviewer', color: '#F59E0B', x: '80%', y: '74%', note: 'Standby' },
      ],
    },
    {
      stageLabel: 'Architect · Locking style guide spacing & card grid',
      box: isMobileFrame
        ? { left: '26%', top: '34%', width: '48%', height: '32%', dims: '356 × 224' }
        : { left: '6%', top: '36%', width: '88%', height: '30%', dims: '880 × 248' },
      cursors: [
        { name: 'Scout', color: '#06B6D4', x: '16%', y: '44%', note: `${repoCount} stacks` },
        { name: 'Architect', color: '#8B5CF6', x: '54%', y: '40%', note: '1px borders' },
        { name: 'Builder', color: '#10B981', x: '74%', y: '48%', note: `Wire ${surfaceMode}` },
        { name: 'Reviewer', color: '#F59E0B', x: '34%', y: '78%', note: 'Audit JSX' },
      ],
    },
    {
      stageLabel: 'Builder · Wiring interactive handlers & live telemetry',
      box: isMobileFrame
        ? { left: '26%', top: '52%', width: '48%', height: '34%', dims: '356 × 260' }
        : { left: '12%', top: '54%', width: '78%', height: '34%', dims: '820 × 220' },
      cursors: [
        { name: 'Scout', color: '#06B6D4', x: '24%', y: '62%', note: 'Routes bound' },
        { name: 'Architect', color: '#8B5CF6', x: '66%', y: '30%', note: 'Contrast OK' },
        { name: 'Builder', color: '#10B981', x: '48%', y: '64%', note: 'JS events ✓' },
        { name: 'Reviewer', color: '#F59E0B', x: '78%', y: '70%', note: 'Review pass' },
      ],
    },
    {
      stageLabel: 'Reviewer · Review pass complete — handing off live UI',
      box: isMobileFrame
        ? { left: '24%', top: '8%', width: '52%', height: '84%', dims: '356 × 560 ✓' }
        : { left: '4%', top: '8%', width: '92%', height: '84%', dims: '100% × Auto ✓' },
      cursors: [
        { name: 'Scout', color: '#06B6D4', x: '14%', y: '20%', note: 'Synced ✓' },
        { name: 'Architect', color: '#8B5CF6', x: '82%', y: '22%', note: 'Tokens ✓' },
        { name: 'Builder', color: '#10B981', x: '28%', y: '80%', note: 'Interactive ✓' },
        { name: 'Reviewer', color: '#F59E0B', x: '68%', y: '82%', note: '0 issues ✓' },
      ],
    },
  ];
}
