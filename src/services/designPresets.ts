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
    aesthetic: 'High-contrast technical precision tuned dynamically to the stitched repo domains.',
    themeMode: 'dark',
    swatchColors: ['#8B5CF6', '#06B6D4', '#18181B'],
    paletteTokens: {
      background: '#09090B',
      surface: '#18181B',
      surfaceMuted: '#121215',
      text: '#FAFAFA',
      mutedText: '#A1A1AA',
      border: '#27272A',
      primary: '#8B5CF6',
      secondary: '#06B6D4',
    },
    typographyHint:
      'Inter for crisp UI hierarchy + JetBrains Mono for technical labels and metrics.',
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
      landing:
        'Centered hero with live capture CTA, 2-col capability grid, 3-tier pricing selector',
      dashboard:
        '230px architecture sidebar, 3-KPI telemetry strip, searchable module grid, interactive command bridge',
      mobile:
        '356px centered phone frame, quick action pills, stacked repo cards, 4-tab bottom navigation',
      onboarding:
        'Multi-step guided auth/SSO, repo connection checklist, role selector, and launch summary',
      pricing:
        'Billing cycle switcher, interactive 3-tier plan matrix, and live workflow estimator',
    },
    promptDirectives:
      'Adapt contrast, card density, and accent hierarchy to match the stitched repositories while maintaining crisp 1px borders and clean visual separation.',
  },
  framer: {
    id: 'framer',
    name: 'Framer Kinetic',
    reference: 'Framer Interactive Motion',
    aesthetic:
      'Fluid spring-animated dark glass canvas (#060609) with luminous indigo-to-cyan surfaces, bento cards, and kinetic micro-interactions.',
    themeMode: 'dark',
    swatchColors: ['#060609', '#6366F1', '#22D3EE'],
    paletteTokens: {
      background: '#060609',
      surface: '#111118',
      surfaceMuted: '#0C0C12',
      text: '#F8FAFC',
      mutedText: '#94A3B8',
      border: '#232334',
      primary: '#6366F1',
      secondary: '#22D3EE',
    },
    typographyHint:
      'Inter tight display scale with spring-lifted bento cards and responsive breakpoint cues.',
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
      landing:
        'Kinetic hero with staggered reveal, asymmetric Bento showcase, interactive repo tabs & pricing',
      dashboard:
        'Glass sidebar workspace, animated KPI sparklines, spring-lifted module bento grid',
      mobile:
        'Smooth 356px kinetic mobile viewport with pill triggers and fluid tab panel switches',
      onboarding: 'Animated 3-step workspace onboarding with role pills and live repo validation',
      pricing:
        'Interactive monthly/annual switcher with animated tier selection & pipeline estimator',
    },
    promptDirectives:
      'Design like a flagship Framer site: deep midnight canvas (#060609), frosted #111118 bento cards, luminous #6366F1 -> #22D3EE accents, smooth cubic-bezier hover lift, and staggered entrance transitions.',
  },
  webflow: {
    id: 'webflow',
    name: 'Webflow Editorial',
    reference: 'Webflow Structured SaaS Grid',
    aesthetic:
      'Structured 12-column editorial SaaS layout (#FAF9F6) with crisp hierarchy, hairline stone borders, and cobalt/emerald tokens.',
    themeMode: 'light',
    swatchColors: ['#FAF9F6', '#2563EB', '#059669'],
    paletteTokens: {
      background: '#FAF9F6',
      surface: '#FFFFFF',
      surfaceMuted: '#F3F4F6',
      text: '#111827',
      mutedText: '#4B5563',
      border: '#E5E7EB',
      primary: '#2563EB',
      secondary: '#059669',
    },
    typographyHint:
      'Structured editorial sans hierarchy paired with disciplined 12-column bento spacing and crisp mono metadata.',
    typographyScale: {
      display: 'Inter 42px/48px (-0.03em, 700)',
      headline: 'Inter 20px/28px (-0.015em, 600)',
      body: 'Inter 15px/24px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      '12-column structured grid sections with clean editorial section dividers',
      '16px/24px/32px spacing rhythm with high-contrast #111827 ink over #FAF9F6 paper ground',
      'Modular Webflow-style feature blocks, comparison grids, and clear CTA hierarchy',
    ],
    surfaceContracts: {
      landing:
        'Editorial SaaS hero, structured 2-up/3-up bento blocks, filterable repo capabilities & billing matrix',
      dashboard:
        'Clean structured sidebar, crisp metric strip with sparklines, tabular API surface & runtime bridge',
      mobile:
        'High-legibility editorial mobile frame with structured cards and crisp 4-tab navigation',
      onboarding:
        'Structured 3-step SaaS account provisioning with clear field spacing & checklist',
      pricing:
        'Editorial SaaS pricing matrix with billing toggle and structured workflow seat estimator',
    },
    promptDirectives:
      'Design like a polished Webflow SaaS launch site: structured 12-column editorial grid, #FAF9F6 ground with crisp white cards, #E5E7EB hairline borders, cobalt #2563EB primary CTAs, and emerald #059669 highlights.',
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian DevTool',
    reference: 'Linear / Vercel Dark',
    aesthetic:
      'Deep obsidian ground (#09090B) with dark slate cards, hairline zinc borders, and violet/cyan focus signals.',
    themeMode: 'dark',
    swatchColors: ['#09090B', '#8B5CF6', '#06B6D4'],
    paletteTokens: {
      background: '#09090B',
      surface: '#18181B',
      surfaceMuted: '#121215',
      text: '#FAFAFA',
      mutedText: '#A1A1AA',
      border: '#27272A',
      primary: '#8B5CF6',
      secondary: '#06B6D4',
    },
    typographyHint:
      'Inter + JetBrains Mono with tight negative headline tracking and hairline 1px zinc borders.',
    typographyScale: {
      display: 'Inter 40px/46px (-0.03em, 700)',
      headline: 'Inter 18px/26px (-0.015em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500, tabular-nums)',
    },
    layoutRules: [
      'Surface elevation steps from #09090B -> #121215 -> #18181B via 1px #27272A borders',
      'Electric violet (#8B5CF6) reserved for primary CTAs and active selection',
      'Cyan glow (#06B6D4) reserved for live status badges and runtime telemetry',
    ],
    surfaceContracts: {
      landing:
        'Dark developer hero with inline waitlist form, technical capability cards, interactive pricing grid',
      dashboard:
        'Obsidian split workspace with sidebar nav, KPI cards, filterable module cards, runtime terminal',
      mobile:
        'Dark zinc phone shell with pill actions, monospace badges, and cyan active bottom tab',
      onboarding:
        'Obsidian stepper modal flow with OAuth buttons, API token step, and workspace provisioning',
      pricing:
        'Hairline dark comparison matrix with billing toggle and stitched workflow pipeline builder',
    },
    promptDirectives:
      'Use deep obsidian (#09090B) canvas, #18181B cards with crisp 1px #27272A borders, electric violet (#8B5CF6) primary CTAs, and cyan (#06B6D4) telemetry highlights.',
  },
  'crisp-saas': {
    id: 'crisp-saas',
    name: 'Crisp SaaS Light',
    reference: 'Stripe / Notion Light',
    aesthetic:
      'Editorial light-mode clarity with crisp slate ink, pure white cards, and indigo/sky accents.',
    themeMode: 'light',
    swatchColors: ['#FFFFFF', '#4F46E5', '#0EA5E9'],
    paletteTokens: {
      background: '#F8FAFC',
      surface: '#FFFFFF',
      surfaceMuted: '#F1F5F9',
      text: '#0F172A',
      mutedText: '#64748B',
      border: '#E2E8F0',
      primary: '#4F46E5',
      secondary: '#0EA5E9',
    },
    typographyHint:
      'Inter with generous whitespace, high-legibility slate typography, and subtle 1px borders.',
    typographyScale: {
      display: 'Inter 42px/48px (-0.025em, 700)',
      headline: 'Inter 20px/28px (-0.01em, 600)',
      body: 'Inter 15px/24px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      'Generous breathing room on #F8FAFC canvas with pure #FFFFFF elevated cards',
      'Subtle #E2E8F0 1px borders and soft ambient shadows for card hierarchy',
      'High-contrast #0F172A headings paired with #4F46E5 indigo CTAs',
    ],
    surfaceContracts: {
      landing:
        'Editorial light hero, clean 2-col feature breakdown, high-contrast Stripe-like pricing tiers',
      dashboard:
        'Light sidebar navigation, crisp metric cards, searchable repo modules, clean activity log',
      mobile: 'Clean white mobile card stack over #F1F5F9 shell with indigo action pills',
      onboarding:
        'Stripe-inspired clean step-by-step workspace setup with role selection and SSO options',
      pricing:
        'Crisp SaaS pricing cards with monthly/annual discount toggle and interactive ROI/workflow calculator',
    },
    promptDirectives:
      'Use a clean light-mode SaaS palette (#F8FAFC page ground, pure #FFFFFF cards, #E2E8F0 borders, #0F172A ink, #4F46E5 indigo primary CTAs, and soft elevation shadows).',
  },
  'dark-ops': {
    id: 'dark-ops',
    name: 'Dark-Ops Telemetry',
    reference: 'Cyber / OSINT HUD',
    aesthetic:
      'Pitch-dark telemetry HUD with high-density monospace readouts, emerald signals, and amber alerts.',
    themeMode: 'dark',
    swatchColors: ['#04070D', '#10B981', '#F59E0B'],
    paletteTokens: {
      background: '#04070D',
      surface: '#0B111C',
      surfaceMuted: '#070C14',
      text: '#E2E8F0',
      mutedText: '#94A3B8',
      border: '#1E293B',
      primary: '#10B981',
      secondary: '#F59E0B',
    },
    typographyHint:
      'JetBrains Mono heavy telemetry metrics, tabular numbers, compact HUD status strips.',
    typographyScale: {
      display: 'Inter 34px/40px (-0.02em, 700)',
      headline: 'JetBrains Mono 16px/22px (600)',
      body: 'Inter 13px/20px (400)',
      mono: 'JetBrains Mono 11px/15px (600, tabular-nums)',
    },
    layoutRules: [
      'Dense operational HUD panels (#0B111C) with sharp #1E293B grid dividers',
      'Emerald (#10B981) for active live nodes and Amber (#F59E0B) for diagnostics',
      'Monospace status headers and tabular counters on every module card',
    ],
    surfaceContracts: {
      landing:
        'Command-center hero with live telemetry pulse, tactical module matrix, deployment tiers',
      dashboard:
        'HUD sidebar with stack layers, real-time KPI counters, probe-ready module cards & log console',
      mobile: 'Tactical pocket HUD frame with live status pills and compact telemetry cards',
      onboarding:
        'Security clearance stepper with token validation, node enrollment, and telemetry link check',
      pricing: 'Operational deployment tiers with node quota estimator and SLA workflow pipeline',
    },
    promptDirectives:
      'Use pitch-dark HUD panels (#04070D / #0B111C), crisp 1px #1E293B grid borders, emerald (#10B981) live signals, amber (#F59E0B) alerts, and dense operational telemetry cards.',
  },
  tactile: {
    id: 'tactile',
    name: 'Tactile Consumer',
    reference: 'Vibrant Product / Mobile',
    aesthetic:
      'Warm tactile surfaces with 16px-20px rounded geometry, coral primary actions, and plum accents.',
    themeMode: 'light',
    swatchColors: ['#FFFDF9', '#FF5A36', '#7C3AED'],
    paletteTokens: {
      background: '#FFFDF9',
      surface: '#FFFFFF',
      surfaceMuted: '#F5F3FF',
      text: '#18181B',
      mutedText: '#52525B',
      border: '#E4E4E7',
      primary: '#FF5A36',
      secondary: '#7C3AED',
    },
    typographyHint: 'Inter with friendly rounded-2xl cards, pill chips, and tactile buttons.',
    typographyScale: {
      display: 'Inter 38px/44px (-0.02em, 700)',
      headline: 'Inter 18px/26px (-0.01em, 600)',
      body: 'Inter 14px/22px (400)',
      mono: 'JetBrains Mono 12px/16px (500)',
    },
    layoutRules: [
      'Generous 16px card radii and full-pill (9999px) interactive buttons',
      'Warm #FFFDF9 ground contrasted with vibrant coral (#FF5A36) and plum (#7C3AED)',
      'Friendly consumer micro-feedback on every card and quick action',
    ],
    surfaceContracts: {
      landing:
        'Warm consumer hero with pill waitlist, friendly capability cards, rounded pricing selector',
      dashboard:
        'Bright workspace with pill filters, approachable KPI tiles, interactive runner feed',
      mobile:
        'Tactile consumer phone app with pill quick-actions, rounded cards, and bottom tab bar',
      onboarding:
        'Friendly 3-step creator/team onboarding carousel with pill toggles and instant launch',
      pricing: 'Warm pill-based plan cards with interactive team seat & workflow slider',
    },
    promptDirectives:
      'Use warm inviting surfaces (#FFFDF9), rounded-2xl cards with subtle tactile borders, vibrant coral (#FF5A36) and plum (#7C3AED) accents, and friendly consumer-grade micro-interactions.',
  },
};

export const DESIGN_PRESET_LIST: DesignSystemPreset[] = Object.values(DESIGN_PRESETS);

export function buildDesignContract(
  presetId: DesignPresetId,
  repos: RepoItem[] = [],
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
