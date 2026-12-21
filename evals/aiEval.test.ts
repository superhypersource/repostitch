import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateGoldenDatasetWithRubrics } from '../scripts/run-ai-evals.mjs';
import {
  evaluateBlueprintRubric,
  evaluateHtmlRubric,
} from '../src/services/recursiveRefinementEngine';

const GOLDEN_DATASET_PATH = path.resolve(process.cwd(), 'evals', 'golden-dataset.v1.json');

describe('RepoStitch golden dataset AI evaluation harness', () => {
  it('passes all versioned blueprint and HTML rubric benchmarks at configured thresholds', () => {
    const dataset = JSON.parse(fs.readFileSync(GOLDEN_DATASET_PATH, 'utf8'));
    const scorecard = evaluateGoldenDatasetWithRubrics(dataset, {
      evaluateBlueprintRubric,
      evaluateHtmlRubric,
    });

    expect(scorecard.passed).toBe(true);
    expect(scorecard.suite).toBe('repostitch-rubric-eval');
    expect(scorecard.metrics.blueprintPassRate).toBe(1);
    expect(scorecard.metrics.htmlPassRate).toBe(1);
    expect(scorecard.metrics.negativeDetectionRate).toBe(1);
    expect(scorecard.metrics.avgPassingDefectScore).toBeLessThanOrEqual(
      scorecard.thresholds.maxAvgPassingDefectScore
    );
  });

  it('fails the evaluation gate when a passing golden HTML fixture regresses', () => {
    const dataset = JSON.parse(fs.readFileSync(GOLDEN_DATASET_PATH, 'utf8'));
    const degraded = structuredClone(dataset);
    degraded.htmlCases[0].html = '<html><body><h1>Lorem ipsum</h1></body></html>';

    const scorecard = evaluateGoldenDatasetWithRubrics(degraded, {
      evaluateBlueprintRubric,
      evaluateHtmlRubric,
    });

    expect(scorecard.passed).toBe(false);
    expect(scorecard.metrics.htmlPassRate).toBeLessThan(scorecard.thresholds.minHtmlPassRate);
  });
});
