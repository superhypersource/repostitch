import { describe, expect, it, vi } from 'vitest';
import { PRESET_REPOS } from './github';
import { buildLocalBlueprint } from './productSynthesizer';
import {
  evaluateBlueprintRubric,
  evaluateHtmlRubric,
  extractHtmlTagBlocks,
  runBoundedRecursiveRefinement,
  stripScriptElementsById,
} from './recursiveRefinementEngine';

const sampleRepos = [PRESET_REPOS['shadcn/ui'], PRESET_REPOS['vercel/ai-chatbot']];

describe('deterministic rubric evaluators', () => {
  it('flags missing closing tags, external CDN URLs, missing repos, missing interactivity, and placeholder text', () => {
    const brokenHtml = `<!DOCTYPE html>
<html>
<head>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body>
  <h1>Lorem ipsum dolor sit amet</h1>
  <p>Only one repo here: shadcn/ui</p>
`;
    const report = evaluateHtmlRubric({
      html: brokenHtml,
      repos: sampleRepos,
      surface: 'dashboard',
    });

    expect(report.passed).toBe(false);
    expect(report.blockingCount).toBeGreaterThanOrEqual(5);
    const categories = new Set(report.findings.map((f) => f.category));
    expect(categories.has('closing-tags')).toBe(true);
    expect(categories.has('external-cdn')).toBe(true);
    expect(categories.has('repo-coverage')).toBe(true);
    expect(categories.has('interactivity')).toBe(true);
    expect(categories.has('placeholder')).toBe(true);
  });

  it('passes valid self-contained interactive HTML covering all connected repos', () => {
    const validHtml = `<!DOCTYPE html>
<html lang="en">
<head><title>App</title><style>body { background: #09090B; color: #FAFAFA; }</style></head>
<body>
  <main>
    <h1>Unified AI Workspace</h1>
    <p>Powered by shadcn/ui and vercel/ai-chatbot with real telemetry.</p>
    <button id="run-btn" type="button">Run Action</button>
  </main>
  <script>
    document.getElementById('run-btn').addEventListener('click', function () {});
  </script>
</body>
</html>`;
    const report = evaluateHtmlRubric({
      html: validHtml,
      repos: sampleRepos,
      surface: 'dashboard',
    });
    expect(report.passed).toBe(true);
    expect(report.blockingCount).toBe(0);
    expect(report.score).toBe(0);
  });

  it('detects missing repo coverage, insufficient mobile tabs, and placeholders in blueprints', () => {
    const bp = buildLocalBlueprint(
      'Demo',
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
    bp.landing.heroSubheadline = 'Lorem ipsum placeholder text';
    bp.mobile.tabs = ['Home'];
    bp.dashboard.modules = [];

    const report = evaluateBlueprintRubric(
      bp,
      sampleRepos.map((r) => ({
        slug: r.slug,
        framework: r.framework,
        architectureLayer: r.architectureLayer,
      })),
    );

    expect(report.passed).toBe(false);
    expect(report.findings.some((f) => f.category === 'placeholder')).toBe(true);
    expect(report.findings.some((f) => f.category === 'repo-coverage')).toBe(true);
    expect(report.findings.some((f) => f.id === 'bp-mobile-tabs')).toBe(true);
  });
});

describe('runBoundedRecursiveRefinement orchestrator', () => {
  it('stops immediately with stopReason=passed when initial candidate has 0 blocking defects', async () => {
    const repairSpy = vi.fn();
    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'good',
      maxIterations: 3,
      evaluate: () => ({
        passed: true,
        score: 0,
        blockingCount: 0,
        warningCount: 0,
        findings: [],
        summary: 'Passed (0 defects)',
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('passed');
    expect(result.iterationsRun).toBe(0);
    expect(repairSpy).not.toHaveBeenCalled();
  });

  it('stops early with stopReason=converged after 2 consecutive non-improving iterations', async () => {
    const repairSpy = vi.fn(async ({ candidate }) => ({
      candidate,
      assistantMessage: 'unchanged',
    }));

    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'stuck',
      maxIterations: 5,
      evaluate: () => ({
        passed: false,
        score: 20,
        blockingCount: 2,
        warningCount: 0,
        findings: [
          { id: 'f1', severity: 'blocking', category: 'dom-structure', message: 'Still broken' },
          { id: 'f2', severity: 'blocking', category: 'interactivity', message: 'No handlers' },
        ],
        summary: '2 blocking defects (score 20)',
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('converged');
    expect(result.iterationsRun).toBe(2);
    expect(repairSpy).toHaveBeenCalledTimes(2);
  });

  it('enforces maxIterations cap when score keeps improving slowly without reaching 0', async () => {
    let score = 30;
    const repairSpy = vi.fn(async ({ iteration }) => {
      score -= 10;
      return { candidate: `pass-${iteration}`, assistantMessage: `pass-${iteration}` };
    });

    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'pass-0',
      maxIterations: 2,
      evaluate: () => ({
        passed: score === 0,
        score,
        blockingCount: Math.max(0, score / 10),
        warningCount: 0,
        findings:
          score > 0
            ? [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Defect' }]
            : [],
        summary: `${score / 10} blocking`,
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('max_iterations');
    expect(result.iterationsRun).toBe(2);
    expect(result.candidate).toBe('pass-2');
    expect(repairSpy).toHaveBeenCalledTimes(2);
  });

  it('respects AbortSignal cancellation and stops cleanly', async () => {
    const controller = new AbortController();
    controller.abort('User clicked cancel');
    const repairSpy = vi.fn();

    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'draft',
      maxIterations: 3,
      signal: controller.signal,
      evaluate: () => ({
        passed: false,
        score: 10,
        blockingCount: 1,
        warningCount: 0,
        findings: [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Missing' }],
        summary: '1 blocking defect',
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('aborted');
    expect(result.iterationsRun).toBe(0);
    expect(repairSpy).not.toHaveBeenCalled();
  });

  it('falls back cleanly to best candidate + deterministicPatch on provider error', async () => {
    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 3,
      evaluate: (val) =>
        val === 'patched'
          ? {
              passed: true,
              score: 0,
              blockingCount: 0,
              warningCount: 0,
              findings: [],
              summary: 'Passed (0 defects)',
            }
          : {
              passed: false,
              score: 10,
              blockingCount: 1,
              warningCount: 0,
              findings: [
                { id: 'f1', severity: 'blocking', category: 'contract', message: 'Broken' },
              ],
              summary: '1 blocking defect',
            },
      repairWithLlm: async () => {
        throw new Error('429 rate limited');
      },
      deterministicPatch: () => ({
        candidate: 'patched',
        notes: ['Deterministic Guard: repaired'],
      }),
    });

    expect(result.candidate).toBe('patched');
    expect(result.report.passed).toBe(true);
    expect(result.fallbackReason).toContain('429');
    expect(result.retakeNotes.some((n) => n.includes('Deterministic Guard'))).toBe(true);
  });
});

describe('HTML tag-range helpers & hostname CDN detection', () => {
  it('strips script elements with whitespace in closing tags and handles nested smuggling attempts', () => {
    const htmlWithSpacedClose =
      '<main>Hello</main><script id="repostitch-runtime-bridge">console.log(1);</script >';
    expect(stripScriptElementsById(htmlWithSpacedClose, 'repostitch-runtime-bridge')).toBe(
      '<main>Hello</main>',
    );

    const extracted = extractHtmlTagBlocks(htmlWithSpacedClose, 'script');
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toContain('</script >');

    const nested =
      '<scr<script id="repostitch-runtime-bridge">x</script>ipt id="repostitch-runtime-bridge">y</script>';
    expect(stripScriptElementsById(nested, 'repostitch-runtime-bridge')).toBe('');
  });

  it('detects forbidden CDN hosts strictly by URL hostname rather than arbitrary query substrings', () => {
    const htmlWithBenignQuery = `<!DOCTYPE html>
<html lang="en">
<head><title>Safe</title><style>body{color:#fff}</style></head>
<body>
  <main>
    <p>Connected repos: shadcn/ui and vercel/ai-chatbot</p>
    <a href="https://example.com/docs?ref=unpkg.com">Docs</a>
    <button id="go">Run</button>
  </main>
  <script>document.getElementById('go').addEventListener('click', function () {});</script>
</body>
</html>`;
    const report = evaluateHtmlRubric({
      html: htmlWithBenignQuery,
      repos: sampleRepos,
      surface: 'dashboard',
    });
    expect(report.findings.some((f) => f.category === 'external-cdn')).toBe(false);
  });
});
