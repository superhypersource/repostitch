import { describe, expect, it } from 'vitest';
import {
  buildLocalStitchHtml,
  injectGuaranteedBaseStyles,
  refineStitchHtml,
} from './generativeUiEngine';
import { PRESET_REPOS } from './github';
import { buildLocalBlueprint } from './productSynthesizer';

const sampleRepos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['open-webui']];
const sampleBlueprint = buildLocalBlueprint(
  'Agent Studio',
  sampleRepos.map((r) => ({
    slug: r.slug,
    description: r.description,
    topics: [],
    readmeExcerpt: '',
    selectedComponents: r.components.map((c) => c.name),
    framework: r.framework,
    architectureLayer: r.architectureLayer,
  })),
);

describe('generativeUiEngine local synthesis & refinement', () => {
  it('generates self-contained HTML with guaranteed base styles', () => {
    const html = buildLocalStitchHtml({
      blueprint: sampleBlueprint,
      repos: sampleRepos,
      surface: 'dashboard',
      presetId: 'framer',
    });
    expect(html).toContain('repostitch-guaranteed-base');
    expect(html).toContain('shadcn/ui');
    expect(html).toContain('open-webui');
  });

  it('refines locally with real interactive pricing and agent console sections', async () => {
    const base = buildLocalStitchHtml({
      blueprint: sampleBlueprint,
      repos: sampleRepos,
      surface: 'landing',
      presetId: 'obsidian',
    });

    const pricing = await refineStitchHtml({
      currentHtml: base,
      instruction: 'Add interactive pricing table',
      surface: 'landing',
      presetId: 'obsidian',
      blueprint: sampleBlueprint,
      repos: sampleRepos,
      geminiApiKey: null,
      llmConfig: {
        provider: 'gemini',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
      },
    });
    expect(pricing.source).toBe('local');
    expect(pricing.html).toContain('id="refined-pricing"');
    expect(pricing.html).toContain('Switch to Annual');

    const consoleRes = await refineStitchHtml({
      currentHtml: base,
      instruction: 'Add interactive agent console',
      surface: 'landing',
      presetId: 'obsidian',
      blueprint: sampleBlueprint,
      repos: sampleRepos,
      geminiApiKey: null,
      llmConfig: {
        provider: 'gemini',
        geminiApiKey: null,
        openRouterApiKey: null,
        openRouterModel: '',
      },
    });
    expect(consoleRes.html).toContain('id="refined-console"');
  });

  it('switches light theme smoothly via injectGuaranteedBaseStyles', () => {
    const styled = injectGuaranteedBaseStyles(
      '<html><head></head><body><h1>Test</h1></body></html>',
      'crisp-saas',
    );
    expect(styled).toContain('--rs-bg: #F8FAFC');
    expect(styled).toContain('--rs-surface: #FFFFFF');
  });
});
