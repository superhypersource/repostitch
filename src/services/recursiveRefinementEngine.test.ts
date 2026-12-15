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
      }))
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
      }))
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
              findings: [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Broken' }],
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
    expect(result.stopReason).toBe('passed');
    expect(result.fallbackReason).toContain('429');
    expect(result.retakeNotes.some((n) => n.includes('Deterministic Guard'))).toBe(true);
  });

  it('rolls back candidate, report, and messages when a repair pass regresses defect score', async () => {
    const seenPasses: Array<{
      iteration: number;
      candidate: string;
      reportScore: number;
      messages: Array<{ role: string; content: string }>;
    }> = [];

    const repairSpy = vi.fn(async ({ candidate, report, iteration, messages }) => {
      seenPasses.push({
        iteration,
        candidate,
        reportScore: report.score,
        messages: messages.map((m: { role: string; content: string }) => ({
          role: m.role,
          content: m.content,
        })),
      });
      if (iteration === 1) {
        return {
          candidate: 'regressed-draft',
          assistantMessage: 'REGRESSED_OUTPUT_BODY',
        };
      }
      return {
        candidate: 'fixed-draft',
        assistantMessage: 'FIXED_OUTPUT_BODY',
      };
    });

    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'initial-draft',
      maxIterations: 3,
      initialMessages: [
        { role: 'system', content: 'System prompt' },
        { role: 'user', content: 'Initial request' },
        { role: 'assistant', content: 'INITIAL_OUTPUT_BODY' },
      ],
      evaluate: (val) => {
        if (val === 'fixed-draft') {
          return {
            passed: true,
            score: 0,
            blockingCount: 0,
            warningCount: 0,
            findings: [],
            summary: 'Passed (0 defects)',
          };
        }
        if (val === 'regressed-draft') {
          return {
            passed: false,
            score: 30,
            blockingCount: 3,
            warningCount: 0,
            findings: [
              { id: 'r1', severity: 'blocking', category: 'dom-structure', message: 'Regressed 1' },
              { id: 'r2', severity: 'blocking', category: 'closing-tags', message: 'Regressed 2' },
              { id: 'r3', severity: 'blocking', category: 'interactivity', message: 'Regressed 3' },
            ],
            summary: '3 blocking defects (score 30)',
          };
        }
        return {
          passed: false,
          score: 10,
          blockingCount: 1,
          warningCount: 0,
          findings: [
            { id: 'i1', severity: 'blocking', category: 'placeholder', message: 'Initial defect' },
          ],
          summary: '1 blocking defect (score 10)',
        };
      },
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('passed');
    expect(result.candidate).toBe('fixed-draft');
    expect(seenPasses).toHaveLength(2);

    const pass2 = seenPasses[1];
    expect(pass2.candidate).toBe('initial-draft');
    expect(pass2.reportScore).toBe(10);
    expect(pass2.messages.some((m) => m.content.includes('REGRESSED_OUTPUT_BODY'))).toBe(false);
    expect(pass2.messages.some((m) => m.content.includes('Pass 1/3'))).toBe(false);
    expect(pass2.messages.some((m) => m.content.includes('Initial defect'))).toBe(true);
    expect(pass2.messages.some((m) => m.content.includes('Regressed 1'))).toBe(false);
  });

  it('charges cumulative outgoing message tokens (including outputInstruction) and stops before over-budget dispatch', async () => {
    const largePrompt = 'A'.repeat(1_200); // 300 tokens
    const largeAssistant = 'B'.repeat(1_200); // 300 tokens
    const outputInstruction = 'Return ONLY valid corrected output.'; // ~9 tokens
    let score = 30;

    const repairSpy = vi.fn(async ({ iteration, messages }) => {
      expect(messages[messages.length - 1]?.content).toBe(outputInstruction);
      score -= 10;
      return {
        candidate: `draft-${iteration}`,
        assistantMessage: 'C'.repeat(800), // 200 tokens
      };
    });

    // Initial messages: 600 tokens.
    // Pass 1 outgoing: ~600 + ~45 (critique) + 9 = ~654 tokens -> total after pass 1 = 600 + 654 + 200 = ~1454 tokens.
    // Pass 2 outgoing: ~600 + ~45 + 200 + ~45 + 9 = ~899 tokens -> projected total ~2353 > 2000 -> stops before pass 2!
    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'draft-0',
      maxIterations: 4,
      tokenBudget: 2_000,
      outputInstruction,
      initialMessages: [
        { role: 'user', content: largePrompt },
        { role: 'assistant', content: largeAssistant },
      ],
      evaluate: () => ({
        passed: score === 0,
        score,
        blockingCount: Math.max(0, score / 10),
        warningCount: 0,
        findings:
          score > 0
            ? [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Defect remains' }]
            : [],
        summary: `${score / 10} blocking`,
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('token_budget');
    expect(result.iterationsRun).toBe(1);
    expect(repairSpy).toHaveBeenCalledTimes(1);
  });

  it('stops immediately with timeout when shared deadlineMs has 500ms or less remaining', async () => {
    const repairSpy = vi.fn();
    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'draft',
      maxIterations: 3,
      timeoutMs: 60_000,
      deadlineMs: Date.now() + 500,
      evaluate: () => ({
        passed: false,
        score: 10,
        blockingCount: 1,
        warningCount: 0,
        findings: [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Defect' }],
        summary: '1 blocking defect',
      }),
      repairWithLlm: repairSpy,
    });

    expect(result.stopReason).toBe('timeout');
    expect(result.iterationsRun).toBe(0);
    expect(repairSpy).not.toHaveBeenCalled();
  });

  it('returns aborted and skips deterministicPatch when signal is aborted and repairWithLlm is omitted', async () => {
    const controller = new AbortController();
    controller.abort('Cancelled in local mode');
    const patchSpy = vi.fn(() => ({
      candidate: 'patched',
      notes: ['Deterministic Guard: should not run'],
    }));

    const result = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 3,
      signal: controller.signal,
      evaluate: () => ({
        passed: false,
        score: 10,
        blockingCount: 1,
        warningCount: 0,
        findings: [{ id: 'f1', severity: 'blocking', category: 'contract', message: 'Broken' }],
        summary: '1 blocking defect',
      }),
      deterministicPatch: patchSpy,
    });

    expect(result.stopReason).toBe('aborted');
    expect(result.iterationsRun).toBe(0);
    expect(result.candidate).toBe('broken');
    expect(patchSpy).not.toHaveBeenCalled();
    expect(result.swarmSteps[result.swarmSteps.length - 1]?.stopReason).toBe('aborted');
  });

  it('promotes stopReason to passed when deterministicPatch clears blocking defects after max_iterations, converged, timeout, or token_budget', async () => {
    const evalCandidate = (val: string) =>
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
            score: val === 'improved-once' ? 10 : 20,
            blockingCount: val === 'improved-once' ? 1 : 2,
            warningCount: 0,
            findings: [{ id: 'f1', severity: 'blocking' as const, category: 'contract' as const, message: 'Defect' }],
            summary: 'Blocking defect',
          };

    const patch = () => ({
      candidate: 'patched',
      notes: ['Deterministic Guard: cleared blocking defect'],
    });

    // 1. max_iterations -> passed
    const maxIterResult = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 1,
      evaluate: evalCandidate,
      repairWithLlm: async () => ({
        candidate: 'improved-once',
        assistantMessage: 'improved-once',
      }),
      deterministicPatch: patch,
    });
    expect(maxIterResult.stopReason).toBe('passed');
    expect(maxIterResult.swarmSteps[maxIterResult.swarmSteps.length - 1]?.stopReason).toBe('passed');

    // 2. converged -> passed
    const convergedResult = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 4,
      evaluate: evalCandidate,
      repairWithLlm: async ({ candidate }) => ({
        candidate,
        assistantMessage: 'unchanged',
      }),
      deterministicPatch: patch,
    });
    expect(convergedResult.stopReason).toBe('passed');
    expect(convergedResult.swarmSteps[convergedResult.swarmSteps.length - 1]?.stopReason).toBe('passed');

    // 3. timeout -> passed
    const timeoutResult = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 3,
      deadlineMs: Date.now() + 200,
      evaluate: evalCandidate,
      repairWithLlm: vi.fn(),
      deterministicPatch: patch,
    });
    expect(timeoutResult.stopReason).toBe('passed');
    expect(timeoutResult.swarmSteps[timeoutResult.swarmSteps.length - 1]?.stopReason).toBe('passed');

    // 4. token_budget -> passed
    const budgetResult = await runBoundedRecursiveRefinement({
      initialCandidate: 'broken',
      maxIterations: 3,
      tokenBudget: 10,
      initialMessages: [{ role: 'user', content: 'X'.repeat(200) }],
      evaluate: evalCandidate,
      repairWithLlm: vi.fn(),
      deterministicPatch: patch,
    });
    expect(budgetResult.stopReason).toBe('passed');
    expect(budgetResult.swarmSteps[budgetResult.swarmSteps.length - 1]?.stopReason).toBe('passed');
  });
});

describe('HTML tag-range helpers & hostname CDN detection', () => {
  it('strips script elements with whitespace in closing tags and handles nested smuggling attempts', () => {
    const htmlWithSpacedClose =
      '<main>Hello</main><script id="repostitch-runtime-bridge">console.log(1);</script >';
    expect(stripScriptElementsById(htmlWithSpacedClose, 'repostitch-runtime-bridge')).toBe(
      '<main>Hello</main>'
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
