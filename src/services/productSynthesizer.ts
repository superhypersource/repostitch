import type {
  DesignPresetId,
  ExternalContextUrl,
  LiveProjectArchitecture,
  LiveProjectFileNode,
  LlmTokenUsage,
  ProductBlueprint,
  ProductScreenBrief,
  RepoItem,
  RepoRoleMapping,
  RepoWiringFlow,
  SwarmStepEntry,
} from '../types/repostitch';
import { buildDesignContract } from './designPresets';
import { fetchRepoContextForSynthesis } from './github';
import {
  callLlmCompletion,
  DEFAULT_GEMINI_MODEL,
  getStoredGeminiKey,
  getStoredLlmConfig,
  hasActiveLlmKey,
  isAbortError,
  setStoredGeminiKey,
  type LlmConfig,
  type LlmMessage,
} from './llmProvider';
import {
  DEFAULT_LOOP_TIMEOUT_MS,
  DEFAULT_MAX_ITERATIONS,
  evaluateBlueprintRubric,
  runBoundedRecursiveRefinement,
} from './recursiveRefinementEngine';
import {
  buildCombinedArchitectureDossierSummary,
  buildFourZoneArchitecture,
  getOrBuildRepoDossier,
} from './slashGraphDossier';
import { nowTime } from '../lib/format';

export { getStoredGeminiKey, setStoredGeminiKey };

interface RepoEnrichedContext {
  slug: string;
  description: string;
  topics: string[];
  readmeExcerpt: string;
  selectedComponents: string[];
  framework: string;
  architectureLayer: string;
}

function inferRepoRole(ctx: RepoEnrichedContext, index: number): { role: string; contribution: string } {
  const text = `${ctx.slug} ${ctx.description} ${ctx.topics.join(' ')} ${ctx.selectedComponents.join(' ')} ${ctx.architectureLayer}`.toLowerCase();

  if (/mcp|tool/.test(text)) {
    return {
      role: 'Tools & MCP Server Bridge',
      contribution: `Exposes typed tool calls and structured integrations via ${ctx.selectedComponents[0] || ctx.framework}.`,
    };
  }
  if (/shadcn|radix|ui|tailwind|design|component/.test(text)) {
    return {
      role: 'Design Shell & UI Primitives',
      contribution: `Supplies responsive navigation, surfaces, and ${ctx.selectedComponents[0] || 'core UI primitives'}.`,
    };
  }
  if (/chat|llm|ai|openai|webui|agent|prompt|bot/.test(text)) {
    return {
      role: 'AI Copilot & Streaming Engine',
      contribution: `Powers natural-language workflows, prompt input, and streaming responses via ${ctx.selectedComponents[0] || 'chat runtime'}.`,
    };
  }
  if (/tldraw|excalidraw|canvas|draw|diagram|whiteboard|flow/.test(text)) {
    return {
      role: 'Spatial Canvas & Diagramming',
      contribution: `Enables visual editing, interactive boards, and real-time diagram state with ${ctx.selectedComponents[0] || 'canvas engine'}.`,
    };
  }
  if (/auth|session|clerk|login|security/.test(text)) {
    return {
      role: 'Identity & Access Control',
      contribution: 'Handles client-side session mocks, workspace roles, and protected views.',
    };
  }
  if (/doc|mdx|content|markdown|fumadocs/.test(text)) {
    return {
      role: 'Interactive Knowledge Base',
      contribution: 'Embeds live documentation, searchable guides, and inline reference panels.',
    };
  }
  if (/table|data|chart|analytics|dashboard/.test(text)) {
    return {
      role: 'Data Grid & Telemetry',
      contribution: 'Renders structured metrics, live filters, and operational tables.',
    };
  }
  if (/python|fastapi|rust|go|api|routing/.test(text)) {
    return {
      role: `${ctx.framework} ${ctx.architectureLayer}`,
      contribution: ctx.description || `Powers backend endpoints and ${ctx.selectedComponents[0] || 'service pipelines'}.`,
    };
  }

  return {
    role: index === 0 ? 'Core Application Shell' : `Feature Module #${index + 1}`,
    contribution: ctx.description || `Integrates ${ctx.selectedComponents.join(', ') || ctx.framework} capabilities.`,
  };
}

export function buildLiveProjectArchitecture(
  productName: string,
  repos: RepoItem[],
  contexts: RepoEnrichedContext[] = []
): LiveProjectArchitecture {
  const fileTree: LiveProjectFileNode[] = [];
  const wiringFlows: RepoWiringFlow[] = [];
  const depSet = new Set<string>(['react', 'react-dom', 'vite', 'tailwindcss', 'lucide-react', 'zustand']);
  const envMap = new Map<string, { description: string; required: boolean }>();

  repos.forEach((repo, idx) => {
    const dossier = getOrBuildRepoDossier(repo);
    const ctx = contexts.find((c) => c.slug.toLowerCase() === repo.slug.toLowerCase());
    const inferred = inferRepoRole(
      ctx ?? {
        slug: repo.slug,
        description: repo.description,
        topics: repo.topics ?? [],
        readmeExcerpt: repo.readmeSummary ?? '',
        selectedComponents: repo.components
          .filter((c) => c.selected && !c.isPlaceholder)
          .map((c) => c.name),
        framework: repo.framework,
        architectureLayer: repo.architectureLayer,
      },
      idx
    );

    const shortSlug = (repo.repo || repo.slug.split('/').pop() || `module${idx + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    const layerLower = repo.architectureLayer.toLowerCase();
    let folder = `src/modules/${shortSlug}`;
    let ownership = inferred.role;
    let dataFlow = `Dispatches user actions via ${repo.framework} adapter into shared app state`;

    if (layerLower.includes('ui')) {
      if (/canvas|draw|tldraw|excalidraw|flow/.test(`${repo.slug} ${repo.description}`.toLowerCase())) {
        folder = 'src/components/canvas';
        ownership = 'Interactive spatial canvas & node state';
        dataFlow = 'Canvas viewport events -> Zustand store -> syncs AI & preview state';
      } else {
        folder = 'src/components/shell';
        ownership = 'Design tokens, layout shell & UI primitives';
        dataFlow = 'Provides accessible UI primitives & Tailwind tokens to all feature views';
      }
    } else if (layerLower.includes('agent')) {
      folder = 'src/components/chat';
      ownership = 'AI prompt orchestration & streaming agent responses';
      dataFlow = 'User prompt -> Agent/LLM stream -> updates workspace & canvas state';
      depSet.add('ai');
    } else if (layerLower.includes('api')) {
      folder = 'src/services/api';
      ownership = 'Backend API routes, auth session & request bridge';
      dataFlow = `Routes (${dossier.routes.slice(0, 2).join(', ') || '/api/*'}) <-> typed client bridge`;
    } else if (layerLower.includes('mcp') || layerLower.includes('tool')) {
      folder = 'src/services/tools';
      ownership = 'MCP tool registry & external capability adapters';
      dataFlow = 'Agent tool call -> typed MCP schema validation -> structured action result';
    } else {
      folder = 'src/lib/data';
      ownership = 'Schemas, persistence & domain models';
      dataFlow = `Models (${dossier.schemas.slice(0, 2).join(', ') || 'AppState'}) <-> client store & API`;
    }

    const firstComp = repo.components.find((c) => c.selected && !c.isPlaceholder);
    fileTree.push({
      path: `${folder}/${firstComp ? firstComp.name.replace(/\s+/g, '') + '.tsx' : 'index.ts'}`,
      purpose: inferred.contribution,
      ownerRepo: repo.slug,
    });

    const dddLayer = layerLower.includes('agent')
      ? '4. Feature: AI Engine & Agents'
      : layerLower.includes('api')
        ? '2. API Gateway & Edge'
        : layerLower.includes('mcp') || layerLower.includes('tool')
          ? '8. Application & CQRS Layer'
          : layerLower.includes('data') || layerLower.includes('infra')
            ? '9. Infrastructure & Adapters'
            : '3. Feature: UI & Edge Shell';

    const reuseMethod =
      /rust|c\+\+|go/i.test(repo.framework) && !layerLower.includes('ui')
        ? 'Git Submodule'
        : layerLower.includes('ui') || layerLower.includes('agent')
          ? 'Git Subtree'
          : layerLower.includes('data')
            ? 'Monorepo Workspace'
            : 'Private Registry Package';

    const cliCommand =
      reuseMethod === 'Git Subtree'
        ? `git subtree add --prefix=modules/${shortSlug} https://github.com/${repo.slug}.git main --squash`
        : reuseMethod === 'Git Submodule'
          ? `git submodule add https://github.com/${repo.slug}.git modules/${shortSlug}`
          : reuseMethod === 'Monorepo Workspace'
            ? `pnpm add @workspace/${shortSlug} --filter=web-app`
            : `npm install @stitched/${shortSlug}`;

    const licenseNote =
      repo.licensePolicy === 'unlicensed'
        ? 'No OSS License detected — wrap via clean adapter / do not copy verbatim'
        : repo.licensePolicy === 'copyleft'
          ? `${repo.licenseSpdx || 'Copyleft'} — review share-alike boundary before shipping`
          : `${repo.licenseSpdx || 'Permissive OSS'} — safe to stitch & compose`;

    wiringFlows.push({
      sourceRepo: repo.slug,
      targetLayer: repo.architectureLayer,
      ownership,
      dataFlow,
      reuseMethod,
      cliCommand,
      dddLayer,
      licenseNote,
    });

    for (const ev of dossier.envVars) {
      if (!envMap.has(ev)) {
        envMap.set(ev, {
          description: `Required by ${repo.slug} (${repo.framework})`,
          required: !/optional|debug|mock/i.test(ev),
        });
      }
    }

    if (/next/i.test(repo.framework)) depSet.add('next');
    if (/vue/i.test(repo.framework)) depSet.add('vue');
    if (/python/i.test(repo.framework)) depSet.add('fastapi (python service)');
    if (/tldraw/i.test(repo.slug)) depSet.add('tldraw');
    if (/excalidraw/i.test(repo.slug)) depSet.add('@excalidraw/excalidraw');
    if (/supabase/i.test(repo.slug)) depSet.add('@supabase/supabase-js');
    if (/xyflow|reactflow/i.test(repo.slug)) depSet.add('@xyflow/react');
  });

  fileTree.push(
    {
      path: 'src/lib/state/useAppStore.ts',
      purpose: `Unified Zustand store bridging events across ${repos.length} stitched repositories`,
      ownerRepo: 'repostitch/core',
    },
    {
      path: '.env.example',
      purpose: 'Environment configuration template inferred from stitched repo dossiers',
      ownerRepo: 'repostitch/core',
    }
  );

  if (envMap.size === 0) {
    envMap.set('VITE_APP_NAME', {
      description: `Display title for ${productName}`,
      required: false,
    });
    envMap.set('VITE_API_BASE_URL', {
      description: 'Optional API origin (defaults to browser mock bridge when omitted)',
      required: false,
    });
  }

  return {
    summary: `${productName} wires ${repos.length} repositories into a modular Vite + React + Zustand architecture with clear UI, state, and API boundaries.`,
    fileTree,
    wiringFlows,
    dependencies: Array.from(depSet),
    envChecklist: Array.from(envMap.entries()).map(([key, meta]) => ({
      key,
      description: meta.description,
      required: meta.required,
    })),
    shippingSteps: [
      { title: '1. Install unified workspace dependencies', commandOrAction: 'npm install' },
      { title: '2. Configure environment variables', commandOrAction: 'cp .env.example .env.local' },
      { title: '3. Start local stitched dev server', commandOrAction: 'npm run dev' },
      { title: '4. Build & deploy production bundle', commandOrAction: 'npm run build && npx vercel --prod' },
    ],
  };
}

export function buildLocalBlueprint(
  projectTitle: string,
  contexts: Array<Omit<RepoEnrichedContext, 'architectureLayer'> & { architectureLayer?: string }>,
  brief?: ProductScreenBrief
): ProductBlueprint {
  const normalized: RepoEnrichedContext[] = contexts.map((c) => ({
    ...c,
    architectureLayer: c.architectureLayer || 'UI / Edge',
  }));

  const combined = normalized
    .map((c) => `${c.slug} ${c.description} ${c.topics.join(' ')} ${c.framework}`)
    .join(' ')
    .toLowerCase();

  const hasAI = /ai|llm|chat|prompt|webui|copilot|agent/.test(combined);
  const hasCanvas = /canvas|draw|tldraw|excalidraw|diagram|board/.test(combined);
  const hasDocs = /doc|mdx|fumadocs|markdown/.test(combined);
  const hasAuth = /auth|session|saas|dashboard/.test(combined);
  const hasMcp = /mcp|tool/.test(combined);

  let productName = projectTitle.trim() || 'StitchForge Studio';
  if (productName === 'My AI Workspace Stitch') {
    if (hasAI && hasCanvas) productName = 'SketchMind Studio';
    else if (hasAI && hasMcp) productName = 'SwarmPilot Hub';
    else if (hasAI && hasDocs) productName = 'DocPilot Cloud';
    else if (hasAuth) productName = 'PulseOps Workspace';
    else productName = normalized[0] ? `${normalized[0].slug.split('/')[1] || normalized[0].slug} Studio` : 'StitchForge App';
  }

  const tagline = brief?.productGoal?.trim()
    ? brief.productGoal.trim()
    : hasAI && hasCanvas
      ? 'Think visually with an AI copilot and live collaborative canvas in one unified workspace.'
      : hasAI && hasMcp
        ? 'Orchestrate AI agents, MCP tools, and live telemetry inside one browser control plane.'
        : hasAI && hasDocs
          ? 'Interactive documentation paired with an embedded streaming AI assistant.'
          : `A unified ${normalized.length}-repo product combining ${normalized.map((c) => c.slug).join(', ')}.`;

  const targetAudience = brief?.targetAudience?.trim()
    ? brief.targetAudience.trim()
    : hasAI
      ? 'Product engineers, indie builders, and AI-native teams shipping interactive tools'
      : 'Frontend teams and open-source builders prototyping multi-module web apps';

  const coreProblemSolved = `Eliminates context-switching by unifying ${normalized
    .map((c) => c.slug)
    .join(' + ')} into one cohesive Landing Page, Dashboard, and Mobile companion.`;

  const repoRoleMap: RepoRoleMapping[] = normalized.map((ctx, idx) => {
    const inferred = inferRepoRole(ctx, idx);
    return {
      slug: ctx.slug,
      role: inferred.role,
      contribution: inferred.contribution,
    };
  });

  const features = normalized.slice(0, 4).map((ctx, idx) => {
    const inferred = inferRepoRole(ctx, idx);
    return {
      title: inferred.role,
      description: ctx.description || inferred.contribution,
      sourceRepo: ctx.slug,
    };
  });

  return {
    productName,
    tagline,
    targetAudience,
    coreProblemSolved,
    synthesizedBy: 'local',
    generatedAt: new Date().toISOString(),
    repoRoleMap,
    retakeCount: 0,
    retakeImprovements: [],
    swarmLog: [],
    landing: {
      heroHeadline: `${productName}: ${hasAI ? 'Build & Reason Faster' : 'Ship Modular Frontends Fast'}.`,
      heroSubheadline: tagline,
      primaryCta: 'Launch Live Workspace',
      secondaryCta: 'Explore Interactive Demo',
      features:
        features.length > 0
          ? features
          : [
              {
                title: 'Unified Multi-Repo Runtime',
                description: 'Combines open-source UI primitives into one live browser product.',
                sourceRepo: 'repostitch',
              },
            ],
      pricingTiers: [
        { name: 'Starter OSS', price: '$0', summary: 'Public repos · Browser sandbox' },
        { name: 'Pro Studio', price: '$19/mo', summary: 'Private repos · Team remixes' },
        { name: 'Enterprise', price: 'Custom', summary: 'Self-hosted WebContainer runner' },
      ],
    },
    dashboard: {
      navItems: ['Overview', ...normalized.slice(0, 3).map((c) => c.slug.split('/').pop() || c.slug), 'Settings'],
      kpis: [
        { label: 'Active Modules', value: String(normalized.length), delta: '+100% synced' },
        {
          label: 'Stitched Capabilities',
          value: String(normalized.reduce((s, c) => s + Math.max(1, c.selectedComponents.length), 0)),
          delta: 'Zero backend',
        },
        { label: 'Runtime Latency', value: '38ms', delta: 'Browser HMR' },
      ],
      primaryActionLabel: hasAI ? 'Run AI Workflow' : 'Sync Workspace',
      modules: normalized.map((ctx, idx) => ({
        title: ctx.selectedComponents[0] || inferRepoRole(ctx, idx).role,
        repoSlug: ctx.slug,
        summary: ctx.description || inferRepoRole(ctx, idx).contribution,
        metric: `${ctx.selectedComponents.length || 1} active`,
      })),
    },
    mobile: {
      tabs: ['Home', 'Workspace', 'Activity', 'Profile'],
      greeting: `Welcome to ${productName}`,
      quickActions: [
        hasAI ? 'Ask Copilot' : 'Quick Sync',
        hasCanvas ? 'New Sketch' : hasMcp ? 'Run Tool' : 'Inspect',
        'Share Link',
      ],
      cards: normalized.slice(0, 4).map((ctx, idx) => ({
        title: ctx.selectedComponents[0] || ctx.slug,
        subtitle: ctx.description || inferRepoRole(ctx, idx).contribution,
        badge: ctx.framework,
        repoSlug: ctx.slug,
      })),
    },
    onboarding: {
      welcomeHeadline: `Provision your ${productName} workspace in 3 guided steps`,
      steps: normalized.slice(0, 3).map((ctx, idx) => ({
        title: `Connect ${ctx.slug.split('/').pop() || ctx.slug}`,
        description: ctx.description || inferRepoRole(ctx, idx).contribution,
        repoSlug: ctx.slug,
      })),
      roles: ['Builder / Engineer', 'AI Agent Operator', 'Product Designer', 'Team Admin'],
    },
    pricing: {
      billingHeadline: `Scale ${productName} from solo browser prototyping to team deployments`,
      workflowSteps: normalized.slice(0, 4).map((ctx, idx) => ({
        stage: `Step ${idx + 1} · ${ctx.architectureLayer}`,
        repoSlug: ctx.slug,
        action: ctx.selectedComponents[0] || inferRepoRole(ctx, idx).role,
      })),
    },
    liveProjectArchitecture: buildLiveProjectArchitecture(
      productName,
      normalized.map((ctx) => ({
        id: ctx.slug,
        slug: ctx.slug,
        owner: ctx.slug.split('/')[0] || 'github',
        repo: ctx.slug.split('/')[1] || ctx.slug,
        url: `https://github.com/${ctx.slug}`,
        stars: 0,
        starsFormatted: '0',
        defaultBranch: 'main',
        branches: ['main'],
        selectedBranch: 'main',
        versionLabel: 'main',
        framework: (ctx.framework as RepoItem['framework']) || 'TypeScript',
        architectureLayer: (ctx.architectureLayer as RepoItem['architectureLayer']) || 'UI / Edge',
        detectedStacks: [ctx.framework],
        accent: 'primary',
        isPublic: true,
        description: ctx.description,
        topics: ctx.topics,
        components: ctx.selectedComponents.map((name) => ({
          id: `${ctx.slug}::${name}`,
          name,
          filePath: `src/${name}.tsx`,
          sizeKb: 8,
          selected: true,
          category: 'ui',
          propsContract: {},
        })),
        mockDataMode: true,
        inheritTailwindTokens: true,
        overrideDarkTheme: false,
        fetchStatus: 'preset',
      })),
      normalized
    ),
  };
}

function parseBlueprintJsonResponse(
  rawText: string,
  fallback: ProductBlueprint,
  localLiveArch: LiveProjectArchitecture,
  provider: 'gemini' | 'openrouter',
  model: string
): ProductBlueprint | null {
  try {
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const parsed = JSON.parse(cleanedJson) as Omit<
      ProductBlueprint,
      'synthesizedBy' | 'synthesizedModel' | 'generatedAt'
    >;

    return {
      productName: parsed.productName || fallback.productName,
      tagline: parsed.tagline || fallback.tagline,
      targetAudience: parsed.targetAudience || fallback.targetAudience,
      coreProblemSolved: parsed.coreProblemSolved || fallback.coreProblemSolved,
      repoRoleMap:
        Array.isArray(parsed.repoRoleMap) && parsed.repoRoleMap.length > 0
          ? parsed.repoRoleMap
          : fallback.repoRoleMap,
      liveProjectArchitecture: {
        ...localLiveArch,
        ...(parsed.liveProjectArchitecture || {}),
        fileTree:
          Array.isArray(parsed.liveProjectArchitecture?.fileTree) &&
          parsed.liveProjectArchitecture.fileTree.length > 0
            ? parsed.liveProjectArchitecture.fileTree
            : localLiveArch.fileTree,
        wiringFlows:
          Array.isArray(parsed.liveProjectArchitecture?.wiringFlows) &&
          parsed.liveProjectArchitecture.wiringFlows.length > 0
            ? parsed.liveProjectArchitecture.wiringFlows
            : localLiveArch.wiringFlows,
        dependencies:
          Array.isArray(parsed.liveProjectArchitecture?.dependencies) &&
          parsed.liveProjectArchitecture.dependencies.length > 0
            ? parsed.liveProjectArchitecture.dependencies
            : localLiveArch.dependencies,
        envChecklist:
          Array.isArray(parsed.liveProjectArchitecture?.envChecklist) &&
          parsed.liveProjectArchitecture.envChecklist.length > 0
            ? parsed.liveProjectArchitecture.envChecklist
            : localLiveArch.envChecklist,
        shippingSteps:
          Array.isArray(parsed.liveProjectArchitecture?.shippingSteps) &&
          parsed.liveProjectArchitecture.shippingSteps.length > 0
            ? parsed.liveProjectArchitecture.shippingSteps
            : localLiveArch.shippingSteps,
      },
      landing: {
        ...fallback.landing,
        ...(parsed.landing || {}),
      },
      dashboard: {
        ...fallback.dashboard,
        ...(parsed.dashboard || {}),
      },
      mobile: {
        ...fallback.mobile,
        ...(parsed.mobile || {}),
      },
      onboarding: parsed.onboarding || fallback.onboarding,
      pricing: parsed.pricing || fallback.pricing,
      synthesizedBy: provider,
      synthesizedModel: model,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Deterministic safety patch used if the bounded recursive LLM repair loop
 * cannot run (no API key / provider failure) or stops with remaining defects.
 */
function applyDeterministicBlueprintPatch(
  blueprint: ProductBlueprint,
  contexts: RepoEnrichedContext[]
): { candidate: ProductBlueprint; notes: string[] } {
  const improvements: string[] = [];
  const next: ProductBlueprint = {
    ...blueprint,
    repoRoleMap: [...(blueprint.repoRoleMap || [])],
    landing: {
      ...blueprint.landing,
      features: [...(blueprint.landing.features || [])],
      pricingTiers: [...(blueprint.landing.pricingTiers || [])],
    },
    dashboard: {
      ...blueprint.dashboard,
      navItems: [...(blueprint.dashboard.navItems || [])],
      kpis: [...(blueprint.dashboard.kpis || [])],
      modules: [...(blueprint.dashboard.modules || [])],
    },
    mobile: {
      ...blueprint.mobile,
      tabs: [...(blueprint.mobile.tabs || [])],
      quickActions: [...(blueprint.mobile.quickActions || [])],
      cards: [...(blueprint.mobile.cards || [])],
    },
  };

  // 1. Ensure every stitched repo has a role mapping, Landing feature & Dashboard module
  for (let i = 0; i < contexts.length; i++) {
    const ctx = contexts[i];
    const hasRole = next.repoRoleMap.some(
      (r) => r.slug.toLowerCase() === ctx.slug.toLowerCase()
    );
    if (!hasRole) {
      const inferred = inferRepoRole(ctx, i);
      next.repoRoleMap.push({
        slug: ctx.slug,
        role: inferred.role,
        contribution: ctx.description || inferred.contribution,
      });
      improvements.push(`Deterministic Guard: Added missing repoRoleMap entry for ${ctx.slug}`);
    }

    const hasFeature = next.landing.features.some(
      (f) => f.sourceRepo.toLowerCase() === ctx.slug.toLowerCase()
    );
    if (!hasFeature && next.landing.features.length < 6) {
      const inferred = inferRepoRole(ctx, i);
      next.landing.features.push({
        title: `${ctx.framework}: ${inferred.role}`,
        description: ctx.description || inferred.contribution,
        sourceRepo: ctx.slug,
      });
      improvements.push(`Deterministic Guard: Added missing ${ctx.framework} capability feature for ${ctx.slug}`);
    }

    const hasDashMod = next.dashboard.modules.some(
      (m) => m.repoSlug.toLowerCase() === ctx.slug.toLowerCase()
    );
    if (!hasDashMod) {
      const inferred = inferRepoRole(ctx, i);
      next.dashboard.modules.push({
        title: ctx.selectedComponents[0] || inferred.role,
        repoSlug: ctx.slug,
        summary: ctx.description || inferred.contribution,
        metric: `${ctx.selectedComponents.length || 1} active`,
      });
      improvements.push(`Deterministic Guard: Wired missing ${ctx.architectureLayer} dashboard module for ${ctx.slug}`);
    }
  }

  // 2. Ensure mobile has 4 bottom tabs and non-empty cards
  if (next.mobile.tabs.length < 4) {
    next.mobile.tabs = ['Home', 'Workspace', 'Activity', 'Profile'];
    improvements.push('Deterministic Guard: Restored 4-tab mobile navigation contract');
  }
  if (next.mobile.cards.length === 0 && contexts.length > 0) {
    next.mobile.cards = contexts.slice(0, 4).map((ctx, idx) => ({
      title: ctx.selectedComponents[0] || ctx.slug,
      subtitle: ctx.description || inferRepoRole(ctx, idx).contribution,
      badge: ctx.framework,
      repoSlug: ctx.slug,
    }));
    improvements.push('Deterministic Guard: Populated mobile cards from stitched repository stack');
  }

  // 3. Reject generic lorem ipsum / placeholder copy
  const placeholderRegex = /\b(lorem ipsum|dolor sit amet|placeholder text|todo:)\b/i;
  if (placeholderRegex.test(next.landing.heroSubheadline)) {
    next.landing.heroSubheadline = next.coreProblemSolved || next.tagline;
    improvements.push('Deterministic Guard: Replaced placeholder hero copy with real repository value prop');
  }
  if (placeholderRegex.test(next.tagline)) {
    next.tagline = `Unified workspace combining ${contexts.map((c) => c.slug).join(' + ')}`;
    improvements.push('Deterministic Guard: Replaced placeholder tagline');
  }
  next.landing.features = next.landing.features.map((f) =>
    placeholderRegex.test(`${f.title} ${f.description}`)
      ? {
          ...f,
          description: `Production capability powered by ${f.sourceRepo || 'stitched modules'}.`,
        }
      : f
  );

  return {
    candidate: next,
    notes: improvements,
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('Synthesis cancelled', 'AbortError');
}

export async function synthesizeProductBlueprint(params: {
  projectTitle: string;
  repos: RepoItem[];
  externalContextUrls?: ExternalContextUrl[];
  designPresetId?: DesignPresetId;
  githubToken?: string | null;
  geminiApiKey?: string | null;
  llmConfig?: LlmConfig;
  productBrief?: ProductScreenBrief;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
  onSwarmStep?: (entry: SwarmStepEntry) => void;
  maxIterations?: number;
  timeoutMs?: number;
}): Promise<ProductBlueprint> {
  const {
    projectTitle,
    repos,
    externalContextUrls = [],
    designPresetId = 'auto',
    githubToken,
    geminiApiKey,
    llmConfig,
    productBrief,
    signal,
    onChunk,
    onSwarmStep,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    timeoutMs = DEFAULT_LOOP_TIMEOUT_MS,
  } = params;

  const resolvedConfig: LlmConfig = llmConfig ?? {
    ...getStoredLlmConfig(),
    geminiApiKey: geminiApiKey ?? getStoredLlmConfig().geminiApiKey,
  };
  const totalStartedAt = nowMs();

  const swarmLog: SwarmStepEntry[] = [];
  const upsertStep = (entry: SwarmStepEntry) => {
    const idx = swarmLog.findIndex((item) => item.id === entry.id);
    if (idx >= 0) {
      swarmLog[idx] = entry;
    } else {
      swarmLog.push(entry);
    }
    onSwarmStep?.(entry);
  };

  const startStage = (
    stage: SwarmStepEntry['stage'],
    agentName: string,
    summary: string,
    extra: Partial<SwarmStepEntry> = {}
  ): { entry: SwarmStepEntry; startedAt: number } => {
    const startedAt = nowMs();
    const entry: SwarmStepEntry = {
      id: `swarm-${stage}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      stage,
      agentName,
      status: 'running',
      summary,
      timestamp: nowTime(),
      iteration: 1,
      ...extra,
    };
    upsertStep(entry);
    return { entry, startedAt };
  };

  const finishStage = (
    handle: { entry: SwarmStepEntry; startedAt: number },
    status: SwarmStepEntry['status'],
    summary: string,
    extra: Partial<SwarmStepEntry> = {}
  ) => {
    const updated: SwarmStepEntry = {
      ...handle.entry,
      status,
      summary,
      durationMs: Math.max(0, Math.round(nowMs() - handle.startedAt)),
      timestamp: nowTime(),
      ...extra,
    };
    handle.entry = updated;
    upsertStep(updated);
  };

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  // STAGE 1: SCOUT
  const scoutStep = startStage(
    'scout',
    'Scout',
    `Scanning ${repos.length} repositories and ${externalContextUrls.length} external specs...`,
    { provider: 'local', model: 'repo-scout' }
  );

  const contexts: RepoEnrichedContext[] = await Promise.all(
    repos.map(async (repo) => {
      const selectedComponents = repo.components
        .filter((c) => c.selected && !c.isPlaceholder)
        .map((c) => c.name);

      try {
        const extra = await fetchRepoContextForSynthesis(repo.owner, repo.repo, githubToken);
        return {
          slug: repo.slug,
          description: extra.description || repo.description,
          topics: extra.topics.length > 0 ? extra.topics : repo.topics ?? [],
          readmeExcerpt: extra.readmeExcerpt || repo.readmeSummary || '',
          selectedComponents,
          framework: repo.framework,
          architectureLayer: repo.architectureLayer,
        };
      } catch {
        return {
          slug: repo.slug,
          description: repo.description,
          topics: repo.topics ?? [],
          readmeExcerpt: repo.readmeSummary || '',
          selectedComponents,
          framework: repo.framework,
          architectureLayer: repo.architectureLayer,
        };
      }
    })
  );

  if (signal?.aborted) {
    finishStage(scoutStep, 'cancelled', 'Scout scan cancelled by user', {
      errorMessage: 'Cancelled by user',
    });
    throw createAbortError(signal);
  }

  const combinedDossierSummary = buildCombinedArchitectureDossierSummary(
    repos,
    externalContextUrls
  );
  const fourZoneArchitecture = buildFourZoneArchitecture(repos, externalContextUrls);

  finishStage(
    scoutStep,
    'done',
    `Scanned ${contexts.length} repos + ${externalContextUrls.length} external specs (${Array.from(
      new Set(contexts.map((c) => c.framework))
    ).join(', ')})`,
    { rubricScore: 100 }
  );

  // STAGE 2: ARCHITECT
  const architectStep = startStage(
    'architect',
    'Architect',
    `Locking 4-Zone Architecture & ${designPresetId} design contract...`,
    { provider: 'local', model: 'opendesign-contract' }
  );

  if (signal?.aborted) {
    finishStage(architectStep, 'cancelled', 'Architecture pass cancelled by user', {
      errorMessage: 'Cancelled by user',
    });
    throw createAbortError(signal);
  }

  const contract = buildDesignContract(designPresetId, repos);
  finishStage(
    architectStep,
    'done',
    `Locked 4-Zone Architecture + ${contract.name} (${repos.map((r) => getOrBuildRepoDossier(r).routes.length).reduce((a, b) => a + b, 0)} routes, ${repos.map((r) => getOrBuildRepoDossier(r).schemas.length).reduce((a, b) => a + b, 0)} schemas)`,
    { rubricScore: 100 }
  );

  // STAGE 3: INVENTOR
  const useRemoteLlm = hasActiveLlmKey(resolvedConfig);
  const plannedProvider: 'gemini' | 'openrouter' | 'local' = useRemoteLlm
    ? resolvedConfig.provider
    : 'local';
  const plannedModel = useRemoteLlm
    ? resolvedConfig.provider === 'openrouter'
      ? resolvedConfig.openRouterModel
      : DEFAULT_GEMINI_MODEL
    : 'local-architect';

  const inventorStep = startStage(
    'inventor',
    'Inventor',
    useRemoteLlm
      ? `Synthesizing product blueprint via ${plannedProvider === 'openrouter' ? 'OpenRouter' : 'Gemini'} (${plannedModel})...`
      : `Synthesizing local product blueprint for "${projectTitle}"...`,
    {
      provider: plannedProvider,
      model: plannedModel,
      iteration: 1,
    }
  );

  if (signal?.aborted) {
    finishStage(inventorStep, 'cancelled', 'Product invention cancelled by user', {
      errorMessage: 'Cancelled by user',
    });
    throw createAbortError(signal);
  }

  let draftBlueprint = buildLocalBlueprint(projectTitle, contexts, productBrief);
  const localLiveArch = buildLiveProjectArchitecture(draftBlueprint.productName, repos, contexts);
  draftBlueprint = {
    ...draftBlueprint,
    liveProjectArchitecture: localLiveArch,
  };
  let synthesisError: string | undefined;
  let completionUsage: LlmTokenUsage | undefined;
  let completionModel: string | undefined = plannedModel;
  let completionProvider: 'gemini' | 'openrouter' | 'local' = plannedProvider;
  let streamBuffer = '';
  const initialMessages: LlmMessage[] = [];
  const hasLlm = useRemoteLlm;

  if (hasLlm && !signal?.aborted) {
    try {
      const briefSection = productBrief
        ? `\nUser Product & Screen Brief:\n- Product Goal: ${productBrief.productGoal}\n- Target Audience: ${productBrief.targetAudience}\n- Requested Screens: ${productBrief.selectedScreens.join(', ')}\n- Extra Guidance: ${productBrief.additionalNotes || 'None'}\n`
        : '';

      const systemPrompt =
        'You are a Principal Product & Frontend Architect in a Goal-Retaker Swarm. Always return ONLY valid JSON matching the requested schema with 100% repository coverage and zero placeholder copy.';

      const prompt = `Given these stitched GitHub repositories, the User Product Brief, and the OpenDesign Contract, invent a cohesive, realistic software product across multiple screens AND define its concrete live-project architecture (file tree, repo-to-role wiring, and shipping checklist).
${briefSection}
OpenDesign Contract:
${JSON.stringify(contract, null, 2)}

Dense SlashGraph Architecture Dossier (<600 tok/repo):
${combinedDossierSummary}

4-Zone Business Architecture:
${JSON.stringify(fourZoneArchitecture, null, 2)}

Repositories JSON:
${JSON.stringify(contexts, null, 2)}

Return ONLY valid JSON matching this exact schema:
{
  "productName": "string (2-3 words, memorable)",
  "tagline": "string (1 crisp sentence)",
  "targetAudience": "string",
  "coreProblemSolved": "string",
  "repoRoleMap": [{ "slug": "owner/repo", "role": "string", "contribution": "string" }],
  "liveProjectArchitecture": {
    "summary": "string (how the stitched repos fit together into a single runnable repo)",
    "fileTree": [{ "path": "src/components/canvas/WorkspaceCanvas.tsx", "purpose": "string", "ownerRepo": "owner/repo" }],
    "wiringFlows": [{ "sourceRepo": "owner/repo", "targetLayer": "UI / Edge | AI Agents | API & Routing", "ownership": "string", "dataFlow": "string (state/events flow)" }],
    "dependencies": ["react", "zustand", "lucide-react"],
    "envChecklist": [{ "key": "OPENAI_API_KEY", "description": "string", "required": false }],
    "shippingSteps": [{ "title": "string", "commandOrAction": "string" }]
  },
  "landing": {
    "heroHeadline": "string",
    "heroSubheadline": "string",
    "primaryCta": "string",
    "secondaryCta": "string",
    "features": [{ "title": "string", "description": "string", "sourceRepo": "owner/repo" }],
    "pricingTiers": [{ "name": "string", "price": "string", "summary": "string" }]
  },
  "dashboard": {
    "navItems": ["string", "string", "string", "string"],
    "kpis": [{ "label": "string", "value": "string", "delta": "string" }],
    "primaryActionLabel": "string",
    "modules": [{ "title": "string", "repoSlug": "owner/repo", "summary": "string", "metric": "string" }]
  },
  "mobile": {
    "tabs": ["Home", "Workspace", "Activity", "Profile"],
    "greeting": "string",
    "quickActions": ["string", "string", "string"],
    "cards": [{ "title": "string", "subtitle": "string", "badge": "string", "repoSlug": "owner/repo" }]
  },
  "onboarding": {
    "welcomeHeadline": "string",
    "steps": [{ "title": "string", "description": "string", "repoSlug": "owner/repo" }],
    "roles": ["string", "string", "string"]
  },
  "pricing": {
    "billingHeadline": "string",
    "workflowSteps": [{ "stage": "string", "repoSlug": "owner/repo", "action": "string" }]
  }
}`;

      initialMessages.push(
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      );

      const completion = await callLlmCompletion({
        config: resolvedConfig,
        messages: initialMessages,
        jsonMode: true,
        temperature: 0.7,
        signal,
        timeoutMs: Math.min(timeoutMs, 45_000),
        onChunk: (chunk) => {
          streamBuffer = (streamBuffer + chunk).slice(-320);
          onChunk?.(chunk);
          inventorStep.entry = {
            ...inventorStep.entry,
            streamPreview: streamBuffer,
          };
          upsertStep(inventorStep.entry);
        },
      });

      completionUsage = completion.usage;
      completionModel = completion.model;
      completionProvider = completion.provider;

      const parsed = parseBlueprintJsonResponse(
        completion.text,
        draftBlueprint,
        localLiveArch,
        completion.provider,
        completion.model
      );
      if (!parsed) {
        throw new Error('LLM returned invalid blueprint JSON');
      }
      draftBlueprint = parsed;
      initialMessages.push({ role: 'assistant', content: completion.text });
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        finishStage(inventorStep, 'cancelled', 'Blueprint synthesis cancelled by user', {
          errorMessage: 'Cancelled by user',
          streamPreview: undefined,
        });
        throw err;
      }
      synthesisError = err instanceof Error ? err.message : 'LLM synthesis request failed';
    }
  }

  finishStage(
    inventorStep,
    synthesisError ? 'failed' : 'done',
    synthesisError
      ? `LLM call failed (${synthesisError}) — used Local Project Architect for "${draftBlueprint.productName}"`
      : `Synthesized "${draftBlueprint.productName}" (${
          draftBlueprint.synthesizedBy === 'openrouter'
            ? `OpenRouter · ${draftBlueprint.synthesizedModel || resolvedConfig.openRouterModel}`
            : draftBlueprint.synthesizedBy === 'gemini'
              ? `Gemini · ${draftBlueprint.synthesizedModel || DEFAULT_GEMINI_MODEL}`
              : 'Local Engine'
        })`,
    {
      provider: synthesisError ? plannedProvider : completionProvider,
      model: completionModel,
      tokenUsage: completionUsage,
      rubricScore: synthesisError ? 72 : 94,
      errorMessage: synthesisError,
      streamPreview: undefined,
    }
  );

  // STAGE 4: BOUNDED RECURSIVE EVALUATION & REPAIR PASS
  const retakerStep = startStage(
    'retaker',
    'Tom/Jerry Retaker',
    'Auditing repo coverage and placeholder density...',
    { provider: 'local', model: 'tom-jerry-auditor', iteration: 1 }
  );

  if (signal?.aborted) {
    finishStage(retakerStep, 'cancelled', 'Quality audit cancelled by user', {
      errorMessage: 'Cancelled by user',
    });
    throw createAbortError(signal);
  }

  const fallbackSnapshot = draftBlueprint;
  const loopResult = await runBoundedRecursiveRefinement<ProductBlueprint>({
    initialCandidate: draftBlueprint,
    maxIterations,
    timeoutMs,
    signal,
    agentName: 'Tom/Jerry Retaker',
    initialMessages,
    evaluate: (bp) => evaluateBlueprintRubric(bp, contexts),
    repairWithLlm:
      hasLlm && !synthesisError
        ? async ({ messages, signal: iterSignal, remainingTimeoutMs }) => {
            const completion = await callLlmCompletion({
              config: resolvedConfig,
              messages: [
                ...messages,
                {
                  role: 'user',
                  content:
                    'Return ONLY the complete corrected blueprint JSON with all blocking findings resolved.',
                },
              ],
              jsonMode: true,
              temperature: 0.45,
              signal: iterSignal,
              timeoutMs: Math.min(remainingTimeoutMs, 35_000),
            });
            if (completion.usage) {
              completionUsage = completionUsage
                ? {
                    promptTokens: completionUsage.promptTokens + completion.usage.promptTokens,
                    completionTokens:
                      completionUsage.completionTokens + completion.usage.completionTokens,
                    totalTokens: completionUsage.totalTokens + completion.usage.totalTokens,
                  }
                : completion.usage;
            }
            const repaired = parseBlueprintJsonResponse(
              completion.text,
              fallbackSnapshot,
              localLiveArch,
              completion.provider,
              completion.model
            );
            if (!repaired) return null;
            return {
              candidate: repaired,
              assistantMessage: completion.text,
              provider: completion.provider,
              model: completion.model,
            };
          }
        : undefined,
    deterministicPatch: (bp) => applyDeterministicBlueprintPatch(bp, contexts),
    onSwarmStep: (entry) => {
      upsertStep(entry);
    },
  });

  if (signal?.aborted) {
    finishStage(retakerStep, 'cancelled', 'Quality audit cancelled by user', {
      errorMessage: 'Cancelled by user',
    });
    throw createAbortError(signal);
  }

  const rubricScore = Math.max(60, 100 - loopResult.retakeNotes.length * 8);
  finishStage(
    retakerStep,
    loopResult.retakeNotes.length > 0 ? 'retake' : 'done',
    loopResult.retakeNotes.length > 0
      ? `Completed ${loopResult.retakeNotes.length} retake ${loopResult.retakeNotes.length === 1 ? 'fix' : 'fixes'}: ${loopResult.retakeNotes[0]}`
      : 'Quality check passed (100% repo coverage, 0 placeholders)',
    {
      iteration: Math.max(1, loopResult.iterationsRun),
      rubricScore,
      defectScore: loopResult.report.score,
      stopReason: loopResult.stopReason,
    }
  );

  return {
    ...loopResult.candidate,
    synthesisError: synthesisError ?? loopResult.fallbackReason,
    fourZoneArchitecture,
    combinedDossierSummary,
    retakeCount: loopResult.retakeNotes.length,
    retakeImprovements: loopResult.retakeNotes,
    swarmLog,
    durationMs: Math.max(0, Math.round(nowMs() - totalStartedAt)),
    tokenUsage: completionUsage,
    stopReason: loopResult.stopReason,
    iterationsRun: loopResult.iterationsRun,
    defectScore: loopResult.report.score,
  };
}
