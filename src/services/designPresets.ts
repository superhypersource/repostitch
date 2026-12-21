import type { DesignContract, DesignPresetId, RepoItem } from '../types/repostitch';

export interface DesignSystemPreset {
  id: DesignPresetId;
  name: string;
  reference: string;
  aesthetic: string;
  themeMode: 'auto' | 'dark' | 'light';
  swatchColors: [string, string, string];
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
  typographyHint: string;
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
  promptDirectives: string;
}

export const DESIGN_PRESETS: Record<DesignPresetId, DesignSystemPreset> = {
  auto: {
    id: 'auto',
    name: 'Auto (AI Picks)',
    reference: 'Domain-adaptive',
    aesthetic: 'High-contrast technical precision tuned dynamically to the stitched repo domains using @superhypersource/tokens.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-accent-primary)',
      'var(--shs-color-accent-secondary)',
      'var(--shs-color-surface-card)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-void)',
      surface: 'var(--shs-color-surface-card)',
      surfaceMuted: 'var(--shs-color-surface-muted)',
      text: 'var(--shs-color-text-primary)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-default)',
      primary: 'var(--shs-color-accent-primary)',
      secondary: 'var(--shs-color-accent-secondary)',
    },
    typographyHint: 'Inter for crisp UI hierarchy + JetBrains Mono for technical labels and metrics.',
    typographyScale: {
      display: 'Inter 36px/44px (-0.025em, 700)',
      headline: 'Inter 18px/26px (-0.015em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500, tabular-nums)',
    },
    layoutRules: [
      '1px hairline borders separating tonal surfaces over drop shadows',
      '8px base spacing rhythm with 12px card radii and 8px control radii',
      'Every stitched repo surfaced with explicit stack + architecture layer badge',
    ],
    surfaceContracts: {
      landing: 'Centered hero with live capture CTA, 2-col capability grid, 3-tier pricing selector',
      dashboard: '230px architecture sidebar, 3-KPI telemetry strip, searchable module grid, interactive command bridge',
      mobile: '356px centered phone frame, quick action pills, stacked repo cards, 4-tab bottom navigation',
      onboarding: 'Multi-step guided auth/SSO, repo connection checklist, role selector, and launch summary',
      pricing: 'Billing cycle switcher, interactive 3-tier plan matrix, and live workflow estimator',
    },
    promptDirectives:
      'Adapt contrast, card density, and accent hierarchy using canonical --shs-* custom properties while maintaining crisp 1px borders and clean visual separation.',
  },
  framer: {
    id: 'framer',
    name: 'Framer Kinetic',
    reference: 'Framer Interactive Motion',
    aesthetic: 'Fluid spring-animated dark glass canvas with luminous electric-violet to cyan-glow surfaces, bento cards, and kinetic micro-interactions.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-void)',
      'var(--shs-color-accent-primary)',
      'var(--shs-color-accent-secondary)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-void)',
      surface: 'var(--shs-color-surface-card)',
      surfaceMuted: 'var(--shs-color-surface-base)',
      text: 'var(--shs-color-text-primary)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-strong)',
      primary: 'var(--shs-color-accent-primary)',
      secondary: 'var(--shs-color-accent-secondary)',
    },
    typographyHint: 'Inter tight display scale with spring-lifted bento cards and responsive breakpoint cues.',
    typographyScale: {
      display: 'Inter 44px/48px (-0.035em, 700)',
      headline: 'Inter 20px/28px (-0.02em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      'Spring cubic-bezier(0.22,1,0.36,1) hover elevation and staggered entrance transitions',
      'Asymmetric Bento layout blocks with translucent surface borders and radial ambient glow',
      'Responsive Desktop / Tablet / Mobile breakpoint frames with crisp focus rings',
    ],
    surfaceContracts: {
      landing: 'Kinetic hero with staggered reveal, asymmetric Bento showcase, interactive repo tabs & pricing',
      dashboard: 'Glass sidebar workspace, animated KPI sparklines, spring-lifted module bento grid',
      mobile: 'Smooth 356px kinetic mobile viewport with pill triggers and fluid tab panel switches',
      onboarding: 'Animated 3-step workspace onboarding with role pills and live repo validation',
      pricing: 'Interactive monthly/annual switcher with animated tier selection & pipeline estimator',
    },
    promptDirectives:
      'Design like a flagship Framer site using canonical --shs-* tokens: void canvas (--shs-color-surface-void), frosted bento cards (--shs-color-surface-card), luminous primary/secondary accents (--shs-color-accent-primary / --shs-color-accent-secondary), smooth hover lift, and staggered entrance transitions.',
  },
  webflow: {
    id: 'webflow',
    name: 'Webflow Editorial',
    reference: 'Webflow Structured SaaS Grid',
    aesthetic: 'Structured 12-column editorial SaaS layout with crisp hierarchy, hairline borders, and cyan/success semantic tokens.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-base)',
      'var(--shs-color-accent-secondary)',
      'var(--shs-color-status-success)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-base)',
      surface: 'var(--shs-color-surface-card)',
      surfaceMuted: 'var(--shs-color-surface-muted)',
      text: 'var(--shs-color-text-on-surface)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-subtle)',
      primary: 'var(--shs-color-accent-secondary)',
      secondary: 'var(--shs-color-status-success)',
    },
    typographyHint: 'Structured editorial sans hierarchy paired with disciplined 12-column bento spacing and crisp mono metadata.',
    typographyScale: {
      display: 'Inter 42px/48px (-0.03em, 700)',
      headline: 'Inter 20px/28px (-0.015em, 600)',
      body: 'Inter 15px/24px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      '12-column structured grid sections with clean editorial section dividers',
      '16px/24px/32px spacing rhythm with high-contrast --shs-color-text-on-surface over --shs-color-surface-base',
      'Modular Webflow-style feature blocks, comparison grids, and clear CTA hierarchy',
    ],
    surfaceContracts: {
      landing: 'Editorial SaaS hero, structured 2-up/3-up bento blocks, filterable repo capabilities & billing matrix',
      dashboard: 'Clean structured sidebar, crisp metric strip with sparklines, tabular API surface & runtime bridge',
      mobile: 'High-legibility editorial mobile frame with structured cards and crisp 4-tab navigation',
      onboarding: 'Structured 3-step SaaS account provisioning with clear field spacing & checklist',
      pricing: 'Editorial SaaS pricing matrix with billing toggle and structured workflow seat estimator',
    },
    promptDirectives:
      'Design like a polished Webflow SaaS launch site anchored to canonical --shs-* tokens: structured 12-column editorial grid, --shs-color-surface-base ground, --shs-color-surface-card cards, --shs-color-border-subtle hairline borders, --shs-color-accent-secondary primary CTAs, and --shs-color-status-success highlights.',
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian DevTool',
    reference: 'Linear / Vercel Dark',
    aesthetic: 'Deep obsidian ground with dark slate cards, hairline zinc borders, and violet/cyan focus signals.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-void)',
      'var(--shs-color-accent-primary)',
      'var(--shs-color-accent-secondary)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-void)',
      surface: 'var(--shs-color-surface-card)',
      surfaceMuted: 'var(--shs-color-surface-muted)',
      text: 'var(--shs-color-text-primary)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-default)',
      primary: 'var(--shs-color-accent-primary)',
      secondary: 'var(--shs-color-accent-secondary)',
    },
    typographyHint: 'Inter + JetBrains Mono with tight negative headline tracking and hairline 1px zinc borders.',
    typographyScale: {
      display: 'Inter 40px/46px (-0.03em, 700)',
      headline: 'Inter 18px/26px (-0.015em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500, tabular-nums)',
    },
    layoutRules: [
      'Surface elevation steps from --shs-color-surface-void -> --shs-color-surface-muted -> --shs-color-surface-card via 1px --shs-color-border-default borders',
      'Electric violet (--shs-color-accent-primary) reserved for primary CTAs and active selection',
      'Cyan glow (--shs-color-accent-secondary) reserved for live status badges and runtime telemetry',
    ],
    surfaceContracts: {
      landing: 'Dark developer hero with inline waitlist form, technical capability cards, interactive pricing grid',
      dashboard: 'Obsidian split workspace with sidebar nav, KPI cards, filterable module cards, runtime terminal',
      mobile: 'Dark zinc phone shell with pill actions, monospace badges, and cyan active bottom tab',
      onboarding: 'Obsidian stepper modal flow with OAuth buttons, API token step, and workspace provisioning',
      pricing: 'Hairline dark comparison matrix with billing toggle and stitched workflow pipeline builder',
    },
    promptDirectives:
      'Use canonical --shs-* tokens: --shs-color-surface-void canvas, --shs-color-surface-card cards with crisp 1px --shs-color-border-default borders, --shs-color-accent-primary primary CTAs, and --shs-color-accent-secondary telemetry highlights.',
  },
  'crisp-saas': {
    id: 'crisp-saas',
    name: 'Crisp SaaS',
    reference: 'Stripe / Notion Editorial',
    aesthetic: 'Editorial clarity with crisp typography, elevated cards, and primary/info semantic accents.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-elevated)',
      'var(--shs-color-accent-primary)',
      'var(--shs-color-status-info)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-base)',
      surface: 'var(--shs-color-surface-elevated)',
      surfaceMuted: 'var(--shs-color-surface-muted)',
      text: 'var(--shs-color-text-primary)',
      mutedText: 'var(--shs-color-text-muted)',
      border: 'var(--shs-color-border-strong)',
      primary: 'var(--shs-color-accent-primary)',
      secondary: 'var(--shs-color-status-info)',
    },
    typographyHint: 'Inter with generous whitespace, high-legibility typography, and subtle 1px borders.',
    typographyScale: {
      display: 'Inter 42px/48px (-0.025em, 700)',
      headline: 'Inter 20px/28px (-0.01em, 600)',
      body: 'Inter 15px/24px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      'Generous breathing room on --shs-color-surface-base canvas with --shs-color-surface-elevated cards',
      'Subtle --shs-color-border-strong 1px borders for card hierarchy',
      'High-contrast --shs-color-text-primary headings paired with --shs-color-accent-primary CTAs',
    ],
    surfaceContracts: {
      landing: 'Editorial hero, clean 2-col feature breakdown, high-contrast pricing tiers',
      dashboard: 'Clean sidebar navigation, crisp metric cards, searchable repo modules, clean activity log',
      mobile: 'Clean mobile card stack over --shs-color-surface-muted shell with action pills',
      onboarding: 'Clean step-by-step workspace setup with role selection and SSO options',
      pricing: 'Crisp SaaS pricing cards with monthly/annual discount toggle and interactive ROI/workflow calculator',
    },
    promptDirectives:
      'Use canonical --shs-* tokens (--shs-color-surface-base ground, --shs-color-surface-elevated cards, --shs-color-border-strong borders, --shs-color-text-primary ink, --shs-color-accent-primary CTAs).',
  },
  'dark-ops': {
    id: 'dark-ops',
    name: 'Dark-Ops Telemetry',
    reference: 'Cyber / OSINT HUD',
    aesthetic: 'Pitch-dark telemetry HUD with high-density monospace readouts, emerald signals, and amber alerts.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-void)',
      'var(--shs-color-status-success)',
      'var(--shs-color-status-warning)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-void)',
      surface: 'var(--shs-color-surface-base)',
      surfaceMuted: 'var(--shs-color-surface-muted)',
      text: 'var(--shs-color-text-on-surface)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-strong)',
      primary: 'var(--shs-color-status-success)',
      secondary: 'var(--shs-color-status-warning)',
    },
    typographyHint: 'JetBrains Mono heavy telemetry metrics, tabular numbers, compact HUD status strips.',
    typographyScale: {
      display: 'Inter 34px/40px (-0.02em, 700)',
      headline: 'JetBrains Mono 16px/22px (600)',
      body: 'Inter 13px/20px (400)',
      mono: 'JetBrains Mono 11px/15px (600, tabular-nums)',
    },
    layoutRules: [
      'Dense operational HUD panels (--shs-color-surface-base) with sharp --shs-color-border-strong grid dividers',
      'Status success (--shs-color-status-success) for active live nodes and warning (--shs-color-status-warning) for diagnostics',
      'Monospace status headers and tabular counters on every module card',
    ],
    surfaceContracts: {
      landing: 'Command-center hero with live telemetry pulse, tactical module matrix, deployment tiers',
      dashboard: 'HUD sidebar with stack layers, real-time KPI counters, probe-ready module cards & log console',
      mobile: 'Tactical pocket HUD frame with live status pills and compact telemetry cards',
      onboarding: 'Security clearance stepper with token validation, node enrollment, and telemetry link check',
      pricing: 'Operational deployment tiers with node quota estimator and SLA workflow pipeline',
    },
    promptDirectives:
      'Use canonical --shs-* HUD tokens (--shs-color-surface-void / --shs-color-surface-base), crisp 1px --shs-color-border-strong grid borders, --shs-color-status-success live signals, --shs-color-status-warning alerts, and dense operational telemetry cards.',
  },
  tactile: {
    id: 'tactile',
    name: 'Tactile Consumer',
    reference: 'Vibrant Product / Mobile',
    aesthetic: 'Tactile surfaces with 16px-20px rounded geometry, vibrant primary actions, and secondary accents.',
    themeMode: 'dark',
    swatchColors: [
      'var(--shs-color-surface-card)',
      'var(--shs-color-accent-primary)',
      'var(--shs-color-accent-secondary)',
    ],
    paletteTokens: {
      background: 'var(--shs-color-surface-base)',
      surface: 'var(--shs-color-surface-elevated)',
      surfaceMuted: 'var(--shs-color-surface-card)',
      text: 'var(--shs-color-text-primary)',
      mutedText: 'var(--shs-color-text-secondary)',
      border: 'var(--shs-color-border-default)',
      primary: 'var(--shs-color-accent-primary)',
      secondary: 'var(--shs-color-accent-secondary)',
    },
    typographyHint: 'Inter with friendly rounded-2xl cards, pill chips, and tactile buttons.',
    typographyScale: {
      display: 'Inter 38px/44px (-0.02em, 700)',
      headline: 'Inter 18px/26px (-0.01em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      'Generous 16px card radii (--shs-radius-lg) and full-pill (--shs-radius-full) interactive buttons',
      'Tactile --shs-color-surface-elevated cards contrasted with --shs-color-accent-primary and --shs-color-accent-secondary',
      'Friendly consumer micro-feedback on every card and quick action',
    ],
    surfaceContracts: {
      landing: 'Tactile consumer hero with pill waitlist, friendly capability cards, rounded pricing selector',
      dashboard: 'Approachable workspace with pill filters, KPI tiles, interactive runner feed',
      mobile: 'Tactile consumer phone app with pill quick-actions, rounded cards, and bottom tab bar',
      onboarding: 'Friendly 3-step creator/team onboarding carousel with pill toggles and instant launch',
      pricing: 'Pill-based plan cards with interactive team seat & workflow slider',
    },
    promptDirectives:
      'Use canonical --shs-* tokens (--shs-color-surface-base, --shs-color-surface-elevated, --shs-radius-lg, --shs-radius-full) with --shs-color-accent-primary and --shs-color-accent-secondary accents.',
  },
};

export const DESIGN_PRESET_LIST: DesignSystemPreset[] = Object.values(DESIGN_PRESETS);

export function buildDesignContract(
  presetId: DesignPresetId,
  repos: RepoItem[] = []
): DesignContract {
  const effectiveId: DesignPresetId =
    presetId !== 'auto'
      ? presetId
      : (() => {
          const combined = repos
            .map((r) => `${r.slug} ${r.framework} ${r.architectureLayer} ${r.description}`)
            .join(' ')
            .toLowerCase();
          if (/framer|motion|animate|ui|canvas|design|draw/.test(combined)) return 'framer';
          if (/docs|notion|cms|blog|stripe|commerce|saas/.test(combined)) return 'webflow';
          if (/rust|go|telemetry|osint|security|mcp|cli/.test(combined)) return 'dark-ops';
          return 'obsidian';
        })();

  const preset = DESIGN_PRESETS[effectiveId];

  const repoBindings = repos.map((repo) => {
    let visualTreatment = 'Card module with interactive state toggle';
    if (repo.architectureLayer === 'UI / Edge') {
      visualTreatment = 'Primary interactive viewport & component showcase';
    } else if (repo.architectureLayer === 'AI Agents') {
      visualTreatment = 'Streaming prompt/agent execution drawer with live response feed';
    } else if (repo.architectureLayer === 'Tools / MCP') {
      visualTreatment = 'Actionable tool-call pill & JSON parameter inspector';
    } else if (repo.architectureLayer === 'API & Routing') {
      visualTreatment = 'Endpoint telemetry card with live probe action';
    } else if (repo.architectureLayer === 'Data & Infra') {
      visualTreatment = 'System status metric tile & infrastructure indicator';
    }

    return {
      slug: repo.slug,
      stack: repo.framework,
      layer: repo.architectureLayer,
      visualTreatment,
    };
  });

  return {
    name: `${preset.name} OpenDesign Contract`,
    presetId: preset.id,
    aesthetic: preset.aesthetic,
    paletteTokens: { ...preset.paletteTokens },
    typographyScale: { ...preset.typographyScale },
    layoutRules: [...preset.layoutRules],
    surfaceContracts: { ...preset.surfaceContracts },
    repoBindings,
  };
}
