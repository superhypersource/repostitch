#!/usr/bin/env node
/**
 * Deterministic golden-dataset evaluation runner for RepoStitch blueprint and HTML rubrics.
 * Uses Vite SSR module loader to execute the TypeScript rubric evaluators directly without secrets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATASET = path.join(ROOT_DIR, 'evals', 'golden-dataset.v1.json');
const DEFAULT_SCORECARD =
  process.env.AI_EVAL_SCORECARD_PATH || path.join(ROOT_DIR, 'eval-scorecard.json');

export function evaluateGoldenDatasetWithRubrics(dataset, rubrics, options = {}) {
  const thresholds = {
    minBlueprintPassRate: dataset.thresholds?.minBlueprintPassRate ?? 1.0,
    minHtmlPassRate: dataset.thresholds?.minHtmlPassRate ?? 1.0,
    minNegativeDetectionRate: dataset.thresholds?.minNegativeDetectionRate ?? 1.0,
    maxAvgPassingDefectScore: dataset.thresholds?.maxAvgPassingDefectScore ?? 5,
    ...(options.thresholds || {}),
  };

  let bpPosTotal = 0;
  let bpPosPass = 0;
  let htmlPosTotal = 0;
  let htmlPosPass = 0;
  let negTotal = 0;
  let negDetected = 0;
  let passingDefectScoreSum = 0;
  let passingDefectCount = 0;

  const blueprintResults = [];
  for (const item of dataset.blueprintCases || []) {
    const report = rubrics.evaluateBlueprintRubric(item.blueprint, item.contexts || []);
    const categories = Array.from(new Set(report.findings.map((f) => f.category)));
    let ok = report.passed === item.expectPass;
    if (!item.expectPass && Array.isArray(item.expectedCategories)) {
      ok = ok && item.expectedCategories.every((cat) => categories.includes(cat));
    }

    if (item.expectPass) {
      bpPosTotal += 1;
      if (ok) bpPosPass += 1;
      passingDefectScoreSum += report.score;
      passingDefectCount += 1;
    } else {
      negTotal += 1;
      if (ok) negDetected += 1;
    }

    blueprintResults.push({
      id: item.id,
      expectPass: item.expectPass,
      actualPassed: report.passed,
      score: report.score,
      blockingCount: report.blockingCount,
      categories,
      ok,
    });
  }

  const htmlResults = [];
  for (const item of dataset.htmlCases || []) {
    const repos = (item.repoSlugs || []).map((slug) => ({
      slug,
      name: slug.split('/').pop() || slug,
      owner: slug.split('/')[0] || 'org',
      description: slug,
      framework: 'React',
      architectureLayer: 'UI',
      stars: 0,
      components: [],
      detectedStacks: [],
      license: 'MIT',
    }));
    const report = rubrics.evaluateHtmlRubric({
      html: item.html,
      repos,
      surface: item.surface || 'dashboard',
    });
    const categories = Array.from(new Set(report.findings.map((f) => f.category)));
    let ok = report.passed === item.expectPass;
    if (!item.expectPass && Array.isArray(item.expectedCategories)) {
      ok = ok && item.expectedCategories.every((cat) => categories.includes(cat));
    }

    if (item.expectPass) {
      htmlPosTotal += 1;
      if (ok) htmlPosPass += 1;
      passingDefectScoreSum += report.score;
      passingDefectCount += 1;
    } else {
      negTotal += 1;
      if (ok) negDetected += 1;
    }

    htmlResults.push({
      id: item.id,
      surface: item.surface,
      expectPass: item.expectPass,
      actualPassed: report.passed,
      score: report.score,
      blockingCount: report.blockingCount,
      categories,
      ok,
    });
  }

  const blueprintPassRate = bpPosTotal > 0 ? Number((bpPosPass / bpPosTotal).toFixed(4)) : 1;
  const htmlPassRate = htmlPosTotal > 0 ? Number((htmlPosPass / htmlPosTotal).toFixed(4)) : 1;
  const negativeDetectionRate = negTotal > 0 ? Number((negDetected / negTotal).toFixed(4)) : 1;
  const avgPassingDefectScore =
    passingDefectCount > 0 ? Number((passingDefectScoreSum / passingDefectCount).toFixed(2)) : 0;

  const passed =
    blueprintPassRate >= thresholds.minBlueprintPassRate &&
    htmlPassRate >= thresholds.minHtmlPassRate &&
    negativeDetectionRate >= thresholds.minNegativeDetectionRate &&
    avgPassingDefectScore <= thresholds.maxAvgPassingDefectScore;

  return {
    suite: dataset.suite || 'repostitch-rubric-eval',
    datasetVersion: dataset.version || '1.0.0',
    mode: process.env.AI_EVAL_MODE || 'replay',
    timestamp: new Date().toISOString(),
    passed,
    thresholds,
    metrics: {
      blueprintCases: blueprintResults.length,
      htmlCases: htmlResults.length,
      blueprintPassRate,
      htmlPassRate,
      negativeDetectionRate,
      avgPassingDefectScore,
    },
    results: {
      blueprints: blueprintResults,
      html: htmlResults,
    },
  };
}

function parseCliArgs(argv) {
  const opts = { dataset: DEFAULT_DATASET, output: DEFAULT_SCORECARD };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dataset' && argv[i + 1]) {
      opts.dataset = path.resolve(argv[++i]);
    } else if (argv[i] === '--output' && argv[i + 1]) {
      opts.output = path.resolve(argv[++i]);
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseCliArgs(process.argv.slice(2));
  const dataset = JSON.parse(fs.readFileSync(args.dataset, 'utf8'));
  const viteServer = await createServer({
    root: ROOT_DIR,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });
  try {
    const rubrics = await viteServer.ssrLoadModule('/src/services/recursiveRefinementEngine.ts');
    const scorecard = evaluateGoldenDatasetWithRubrics(dataset, rubrics);
    fs.writeFileSync(args.output, JSON.stringify(scorecard, null, 2) + '\n', 'utf8');
    console.log(
      `[ai-eval] ${scorecard.suite} v${scorecard.datasetVersion}: ` +
        `blueprintPassRate=${(scorecard.metrics.blueprintPassRate * 100).toFixed(1)}%, ` +
        `htmlPassRate=${(scorecard.metrics.htmlPassRate * 100).toFixed(1)}%, ` +
        `negativeDetectionRate=${(scorecard.metrics.negativeDetectionRate * 100).toFixed(1)}%, ` +
        `avgDefectScore=${scorecard.metrics.avgPassingDefectScore} -> ` +
        `${scorecard.passed ? 'PASS' : 'FAIL'}`
    );
    if (!scorecard.passed) {
      process.exitCode = 1;
    }
  } finally {
    await viteServer.close();
  }
}
