import { describe, expect, it } from 'vitest';
import { PRESET_REPOS } from './github';
import {
  DESIGN_PRESETS,
  DESIGN_PRESET_LIST,
  buildDesignContract,
} from './designPresets';
import type { ArchitectureLayer, RepoItem } from '../types/repostitch';

function makeRepo(overrides: Partial<RepoItem> & { slug: string }): RepoItem {
  const base = PRESET_REPOS['shadcn/ui'];
  return {
    ...base,
    ...overrides,
  };
}

describe('designPresets', () => {
  it('exposes all preset definitions consistently in DESIGN_PRESETS and DESIGN_PRESET_LIST', () => {
    const keys = Object.keys(DESIGN_PRESETS);
    expect(DESIGN_PRESET_LIST.length).toBe(keys.length);
    for (const preset of DESIGN_PRESET_LIST) {
      expect(DESIGN_PRESETS[preset.id]).toBe(preset);
      expect(preset.swatchColors).toHaveLength(3);
      expect(preset.layoutRules.length).toBeGreaterThan(0);
      expect(preset.surfaceContracts.landing.length).toBeGreaterThan(0);
      expect(preset.surfaceContracts.dashboard.length).toBeGreaterThan(0);
      expect(preset.surfaceContracts.mobile.length).toBeGreaterThan(0);
      expect(preset.surfaceContracts.onboarding.length).toBeGreaterThan(0);
      expect(preset.surfaceContracts.pricing.length).toBeGreaterThan(0);
    }
  });

  it('builds a contract for an explicit preset and clones mutable structures', () => {
    const contract = buildDesignContract('webflow', [PRESET_REPOS['shadcn/ui']]);
    expect(contract.presetId).toBe('webflow');
    expect(contract.name).toBe('Webflow Editorial OpenDesign Contract');
    expect(contract.paletteTokens).toEqual(DESIGN_PRESETS.webflow.paletteTokens);
    expect(contract.paletteTokens).not.toBe(DESIGN_PRESETS.webflow.paletteTokens);
    expect(contract.layoutRules).not.toBe(DESIGN_PRESETS.webflow.layoutRules);
  });

  it('selects domain-adaptive presets when presetId is auto', () => {
    const framerContract = buildDesignContract('auto', [
      makeRepo({ slug: 'acme/motion-canvas', description: 'Interactive canvas drawing studio' }),
    ]);
    expect(framerContract.presetId).toBe('framer');

    const webflowContract = buildDesignContract('auto', [
      makeRepo({
        slug: 'acme/stripe-docs',
        framework: 'Next.js',
        architectureLayer: 'API & Routing',
        description: 'SaaS blog and CMS docs',
      }),
    ]);
    expect(webflowContract.presetId).toBe('webflow');

    const darkOpsContract = buildDesignContract('auto', [
      makeRepo({
        slug: 'acme/rust-telemetry',
        framework: 'Rust',
        architectureLayer: 'Tools / MCP',
        description: 'Security CLI & MCP monitor',
      }),
    ]);
    expect(darkOpsContract.presetId).toBe('dark-ops');

    const fallbackContract = buildDesignContract('auto', [
      makeRepo({ slug: 'acme/plain-lib', framework: 'TypeScript', architectureLayer: 'Data & Infra', description: 'Utility helpers' }),
    ]);
    expect(fallbackContract.presetId).toBe('obsidian');
  });

  it('maps each architectureLayer to its expected visual treatment in repoBindings', () => {
    const layers: Array<{ layer: ArchitectureLayer; expected: RegExp }> = [
      { layer: 'UI / Edge', expected: /Primary interactive viewport/i },
      { layer: 'AI Agents', expected: /Streaming prompt\/agent execution/i },
      { layer: 'Tools / MCP', expected: /Actionable tool-call pill/i },
      { layer: 'API & Routing', expected: /Endpoint telemetry card/i },
      { layer: 'Data & Infra', expected: /System status metric tile/i },
    ];

    const repos = layers.map(({ layer }, i) =>
      makeRepo({ slug: `org/repo-${i}`, architectureLayer: layer })
    );

    const contract = buildDesignContract('obsidian', repos);
    expect(contract.repoBindings).toHaveLength(layers.length);
    layers.forEach(({ expected }, idx) => {
      expect(contract.repoBindings[idx].visualTreatment).toMatch(expected);
      expect(contract.repoBindings[idx].slug).toBe(`org/repo-${idx}`);
    });
  });
});
