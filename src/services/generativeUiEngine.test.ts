import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_PRESETS } from './designPresets';
import { PRESET_REPOS } from './github';
import { buildLocalBlueprint } from './productSynthesizer';
import {
  buildLocalStitchHtml,
  injectGuaranteedBaseStyles,
  injectPreviewRuntimeBridge,
  refineStitchHtml,
} from './generativeUiEngine';
import { evaluateHtmlRubric } from './recursiveRefinementEngine';
import { auditHtmlTokens } from '../../shared/tokenAudit.mjs';

afterEach(() => {
  vi.unstubAllGlobals();
});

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
  }))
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

  it('emits canonical --shs-* tokens with zero --rs-* variables via injectGuaranteedBaseStyles', () => {
    const styled = injectGuaranteedBaseStyles('<html><head></head><body><h1>Test</h1></body></html>', 'crisp-saas');
    expect(styled).toContain('--shs-color-surface-void');
    expect(styled).toContain('--shs-color-surface-card');
    expect(styled).not.toMatch(/--rs-[a-z0-9-]+/i);

    const audit = auditHtmlTokens(styled);
    expect(audit.passed).toBe(true);
    expect(audit.violations).toEqual([]);
  });

  it('maps all DESIGN_PRESETS to canonical --shs-* references with zero raw hex values and blocks --rs-* in evaluateHtmlRubric', () => {
    for (const preset of Object.values(DESIGN_PRESETS)) {
      for (const swatch of preset.swatchColors) {
        expect(swatch).toMatch(/^var\(--shs-/);
        expect(swatch).not.toMatch(/#[0-9a-f]{3,8}/i);
      }
      for (const tokenRef of Object.values(preset.paletteTokens)) {
        expect(tokenRef).toMatch(/^var\(--shs-/);
      }
    }

    const legacyHtml = `<!DOCTYPE html><html lang="en"><head><style>:root { --rs-bg: #09090B; }</style></head><body><main><h1>Legacy</h1><p>shadcn/ui and open-webui</p><button id="a">Go</button></main><script>document.getElementById('a').addEventListener('click', ()=>{});</script></body></html>`;
    const report = evaluateHtmlRubric({
      html: legacyHtml,
      repos: sampleRepos,
      surface: 'dashboard',
    });
    expect(report.passed).toBe(false);
    expect(report.findings.some((f) => f.id === 'html-legacy-rs-tokens' && f.severity === 'blocking')).toBe(true);
  });

  it('preserves HTML documents larger than 24000 chars without silent slicing and runs rubric audit in refineStitchHtml', async () => {
    const filler = `<section data-marker="bulk">${'A'.repeat(28_000)}</section>`;
    const tailMarker = 'TAIL_MARKER_PRESERVED_999';
    const largeHtml = `<!DOCTYPE html>
<html lang="en">
<head><title>Large App</title></head>
<body>
  <main>
    <h1>Agent Studio</h1>
    <p>Integrates shadcn/ui and open-webui</p>
    ${filler}
    <footer>${tailMarker}</footer>
    <button id="go" type="button">Go</button>
  </main>
  <script>document.getElementById('go').addEventListener('click', function(){});</script>
</body>
</html>`;
    expect(largeHtml.length).toBeGreaterThan(24_000);

    let sentPromptContent = '';
    let callCount = 0;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      callCount += 1;
      const body = JSON.parse(String(init?.body ?? '{}'));
      const userMessages = (body.messages ?? []).filter((m: { role: string }) => m.role === 'user');
      if (callCount === 1) {
        sentPromptContent = userMessages[userMessages.length - 1]?.content ?? '';
        // First response has a blocking defect (Lorem ipsum placeholder) -> triggers bounded repair pass
        return new Response(
          JSON.stringify({
            model: 'nvidia/nemotron-3-nano-30b-a3b:free',
            choices: [
              {
                message: {
                  content: largeHtml.replace('Agent Studio', 'Lorem ipsum placeholder'),
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      // Second response (repair pass) fixes the placeholder and preserves the tail marker
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: largeHtml } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await refineStitchHtml({
      currentHtml: largeHtml,
      instruction: 'Polish footer typography',
      surface: 'dashboard',
      presetId: 'obsidian',
      blueprint: sampleBlueprint,
      repos: sampleRepos,
      llmConfig: {
        provider: 'openrouter',
        openRouterApiKey: 'test-key',
        openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
        geminiApiKey: null,
      },
    });

    // Full document (>24KB) including tailMarker was sent without silent slicing
    expect(sentPromptContent).toContain(tailMarker);
    // Bounded audit detected Lorem ipsum on pass 0 and repaired it on pass 1
    expect(callCount).toBe(2);
    expect(res.stopReason).toBe('passed');
    expect(res.iterationsRun).toBe(1);
    expect(res.html).toContain(tailMarker);
    expect(res.html).not.toMatch(/lorem ipsum/i);
    expect(res.html).toContain('repostitch-runtime-bridge');
  });

  it('injects preview runtime error bridge idempotently', () => {
    const base = '<!DOCTYPE html><html><head><title>T</title></head><body><p>Hi</p></body></html>';
    const once = injectPreviewRuntimeBridge(base, 'dashboard');
    const twice = injectPreviewRuntimeBridge(once, 'dashboard');
    expect(once).toContain('repostitch:runtime-error');
    expect(once).toContain('unhandledrejection');
    expect(twice.match(/id="repostitch-runtime-bridge"/g)?.length).toBe(1);
  });
});
