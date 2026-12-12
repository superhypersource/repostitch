import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import {
  buildLiveProjectArchitecture,
  buildLocalBlueprint,
  synthesizeProductBlueprint,
} from './productSynthesizer';
import type { SwarmStepEntry } from '../types/repostitch';

const sampleRepos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['open-webui']];

describe('productSynthesizer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a structured live project architecture with file tree, wiring flows, and dependencies', () => {
    const arch = buildLiveProjectArchitecture('Agent Studio', sampleRepos);

    expect(arch.summary).toContain('Agent Studio');
    expect(arch.fileTree.length).toBeGreaterThanOrEqual(sampleRepos.length);
    expect(arch.wiringFlows.length).toBeGreaterThanOrEqual(1);
    expect(arch.dependencies).toContain('react');
    expect(arch.dependencies).toContain('zustand');
    expect(arch.shippingSteps.length).toBeGreaterThanOrEqual(3);
  });

  it('builds a deterministic local blueprint with inferred product name and brief overrides', () => {
    const contexts = sampleRepos.map((r) => ({
      slug: r.slug,
      description: r.description,
      topics: r.topics ?? [],
      readmeExcerpt: r.readmeSummary ?? '',
      selectedComponents: r.components.filter((c) => c.selected).map((c) => c.name),
      framework: r.framework,
      architectureLayer: r.architectureLayer,
    }));

    const autoNamed = buildLocalBlueprint('My AI Workspace Stitch', contexts);
    expect(autoNamed.productName).not.toBe('My AI Workspace Stitch');
    expect(autoNamed.repoRoleMap).toHaveLength(2);
    expect(autoNamed.landing.features.length).toBeGreaterThan(0);
    expect(autoNamed.dashboard.modules.length).toBeGreaterThan(0);

    const customBrief = buildLocalBlueprint('Custom Ops', contexts, {
      productGoalPreset: 'saas',
      productGoal: 'Ship multi-agent ops dashboards in minutes',
      targetAudience: 'Platform engineering teams',
      selectedScreens: ['landing', 'dashboard'],
      designPresetId: 'obsidian',
      preferredProvider: 'gemini',
      preferredModel: 'gemini-2.5-flash',
      additionalNotes: 'High contrast obsidian palette',
    });
    expect(customBrief.productName).toBe('Custom Ops');
    expect(customBrief.tagline).toBe('Ship multi-agent ops dashboards in minutes');
    expect(customBrief.targetAudience).toBe('Platform engineering teams');
  });

  it('synthesizes offline using local fallback when no LLM API key is configured', async () => {
    // Reject any accidental GitHub metadata fetch so test stays 100% offline
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    const steps: SwarmStepEntry[] = [];
    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'Offline Studio',
      repos: sampleRepos,
      designPresetId: 'obsidian',
      llmConfig: {
        provider: 'gemini',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
      },
      onSwarmStep: (entry) => steps.push(entry),
    });

    expect(blueprint.productName).toBe('Offline Studio');
    expect(blueprint.synthesizedBy).toBe('local');
    expect(blueprint.liveProjectArchitecture).toBeDefined();
    expect(steps.some((s) => s.stage === 'scout')).toBe(true);
  });

  it('uses mocked LLM JSON output when an active LLM key is provided', async () => {
    const llmJson = JSON.stringify({
      productName: 'NeuralCanvas Pro',
      tagline: 'Unified AI agent and UI component studio',
      targetAudience: 'AI product builders',
      coreProblemSolved: 'Bridges UI libraries and LLM runtimes',
      repoRoleMap: [
        { slug: 'shadcn/ui', role: 'UI Primitives', contribution: 'Accessible design system' },
        { slug: 'open-webui', role: 'AI Runtime', contribution: 'Streaming model chat' },
      ],
      landing: {
        heroHeadline: 'Stitch repos into live apps',
        heroSubheadline: 'Combine shadcn/ui and open-webui in one workspace.',
        primaryCta: 'Launch Studio',
        secondaryCta: 'View Docs',
        features: [
          { title: 'UI Kit', description: 'Accessible primitives', sourceRepo: 'shadcn/ui' },
          { title: 'AI Chat', description: 'Streaming prompts', sourceRepo: 'open-webui' },
        ],
        pricingTiers: [
          { name: 'Starter', price: '$0', summary: 'Solo builders' },
          { name: 'Team', price: '$29/mo', summary: 'Collaborative workspaces' },
        ],
      },
      dashboard: {
        navItems: ['Overview', 'Canvas', 'Agents'],
        kpis: [{ label: 'Repos Stitched', value: '2', delta: '+100%' }],
        primaryActionLabel: 'Run Stitch',
        modules: [
          { title: 'Primitives', repoSlug: 'shadcn/ui', summary: 'Design tokens', metric: '12 components' },
          { title: 'Agent Hub', repoSlug: 'open-webui', summary: 'Model runner', metric: 'Live' },
        ],
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('openrouter.ai')) {
        return new Response(
          JSON.stringify({
            model: 'nvidia/nemotron-3-nano-30b-a3b:free',
            choices: [{ message: { content: llmJson } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      // Offline stub for GitHub context lookup
      return new Response('{}', { status: 404 });
    });

    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'Ignored Default',
      repos: sampleRepos,
      designPresetId: 'framer',
      llmConfig: {
        provider: 'openrouter',
        geminiApiKey: null,
        openRouterApiKey: 'or-mock-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
      },
    });

    expect(blueprint.productName).toBe('NeuralCanvas Pro');
    expect(blueprint.tagline).toBe('Unified AI agent and UI component studio');
    expect(blueprint.synthesizedBy).toBe('openrouter');
  });
});
