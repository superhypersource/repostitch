import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createRequestListener } from '../server/app.mjs';
import { RepoStitchDb } from '../server/db.mjs';

const DEFAULT_MAX_API_P95_MS = 250;
const WARMUP_ITERATIONS = 5;
const MEASURED_ITERATIONS = 25;

function resolvePositiveNumber(envKey, fallback) {
  const raw = process.env[envKey];
  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      console.error(`[verify-latency-budget] Invalid ${envKey}: ${raw}`);
      process.exit(1);
    }
    return parsed;
  }
  return fallback;
}

function percentile(sortedValues, p) {
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1)
  );
  return Number(sortedValues[index].toFixed(2));
}

async function measureRoute(baseUrl, routePath) {
  for (let i = 0; i < WARMUP_ITERATIONS; i += 1) {
    const res = await fetch(`${baseUrl}${routePath}`);
    if (res.status !== 200) {
      throw new Error(`Warmup ${routePath} returned HTTP ${res.status}`);
    }
    await res.text();
  }

  const samples = [];
  for (let i = 0; i < MEASURED_ITERATIONS; i += 1) {
    const start = performance.now();
    const res = await fetch(`${baseUrl}${routePath}`);
    if (res.status !== 200) {
      throw new Error(`Measured ${routePath} returned HTTP ${res.status}`);
    }
    await res.text();
    samples.push(performance.now() - start);
  }

  const sorted = [...samples].sort((a, b) => a - b);
  return {
    route: routePath,
    warmupIterations: WARMUP_ITERATIONS,
    measuredIterations: MEASURED_ITERATIONS,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

async function main() {
  const maxApiP95Ms = resolvePositiveNumber('REPOSTITCH_MAX_API_P95_MS', DEFAULT_MAX_API_P95_MS);
  const db = new RepoStitchDb({ inMemory: true });
  const listener = createRequestListener({ db, distDir: null });
  const server = http.createServer(listener);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to resolve loopback server address.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const routes = ['/api/v1/health', '/api/v1/templates'];
  const results = [];
  const violations = [];

  try {
    for (const route of routes) {
      const stats = await measureRoute(baseUrl, route);
      results.push(stats);
      console.log(
        `[verify-latency-budget] GET ${route} — p50=${stats.p50Ms}ms p95=${stats.p95Ms}ms max=${stats.maxMs}ms (limit p95<=${maxApiP95Ms}ms)`
      );
      if (stats.p95Ms > maxApiP95Ms) {
        violations.push(
          `GET ${route} p95 latency ${stats.p95Ms}ms exceeded budget ${maxApiP95Ms}ms`
        );
      }
    }
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }

  const reportDir = path.resolve(process.cwd(), 'test-results', 'budgets');
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportDir, 'latency-budget.json'),
    JSON.stringify(
      {
        repo: 'repostitch',
        passed: violations.length === 0,
        maxApiP95Ms,
        results,
        violations,
        timestamp: new Date().toISOString(),
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  if (violations.length > 0) {
    console.error('[verify-latency-budget] Latency budget regression detected:');
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log('[verify-latency-budget] OK — all API preview routes are within p95 latency budget.');
}

main().catch((err) => {
  console.error('[verify-latency-budget] Failed:', err);
  process.exit(1);
});
