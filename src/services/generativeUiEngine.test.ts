import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import { buildLocalBlueprint } from './productSynthesizer';
import {
  buildLocalStitchHtml,
  injectGuaranteedBaseStyles,
  injectPreviewRuntimeBridge,
  refineStitchHtml,
} from './generativeUiEngine';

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

  it('switches light theme smoothly via injectGuaranteedBaseStyles', () => {
    const styled = injectGuaranteedBaseStyles('<html><head></head><body><h1>Test</h1></body></html>', 'crisp-saas');
    expect(styled).toContain('--rs-bg: #F8FAFC');
    expect(styled).toContain('--rs-surface: #FFFFFF');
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

  it('emits responsive topbar breakpoints and a single-line scrollable nav row across all surfaces', () => {
    const surfaces = ['landing', 'dashboard', 'onboarding', 'pricing', 'mobile'] as const;
    for (const surface of surfaces) {
      const html = buildLocalStitchHtml({
        blueprint: sampleBlueprint,
        repos: sampleRepos,
        surface,
        presetId: 'framer',
      });

      expect(html).toContain('<nav aria-label="App routes" class="topbar-nav">');
      expect(html).not.toContain('flex-wrap:wrap;background:transparent;');
      expect(html).toContain('.top-route-btn { padding: 4px 9px; font-size: 11px; white-space: nowrap; flex-shrink: 0; }');
      expect(html).toContain('@media (max-width: 900px)');
      expect(html).toContain('@media (max-width: 520px)');
      expect(html).toContain('order: 3; flex: 1 0 100%;');
      expect(html).toContain('overflow-x: auto;');
      expect(html).toContain('scrollbar-width: none;');
      expect(html).toContain('.topbar-actions .pill { display: none; }');
      expect(html).toContain('.brand-sub { display: none; }');
      expect(html).toContain('id="open-runner-btn"');

      for (const routeSurface of surfaces) {
        expect(html).toContain(`data-route-surface="${routeSurface}"`);
      }
    }
  });
});
