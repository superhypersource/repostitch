#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { RepoStitchDb } from '../server/db.mjs';
import { generateUxProposals } from '../server/uxProposals.mjs';

function parseArgs(argv) {
  const args = {
    db: null,
    summary: null,
    url: null,
    token: process.env.REPOSTITCH_API_TOKEN || '',
    days: 7,
    out: null,
    seedDemo: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--db' && argv[i + 1]) args.db = argv[++i];
    else if (a === '--summary' && argv[i + 1]) args.summary = argv[++i];
    else if (a === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (a === '--token' && argv[i + 1]) args.token = argv[++i];
    else if (a === '--days' && argv[i + 1]) args.days = Number(argv[++i]);
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (a === '--seed-demo') args.seedDemo = true;
  }
  return args;
}

function buildSeedDemoSummary(nowMs = Date.now()) {
  const db = new RepoStitchDb({ inMemory: true, demoMode: false });
  const events = [];
  for (let i = 0; i < 40; i += 1) {
    events.push({ type: 'funnel', event: 'landing_view', route: '/', ts: nowMs - 86_400_000 });
  }
  for (let i = 0; i < 4; i += 1) {
    events.push({ type: 'funnel', event: 'landing_launch_workspace', route: '/', ts: nowMs - 86_400_000 });
  }
  for (let i = 0; i < 20; i += 1) {
    events.push({ type: 'funnel', event: 'pricing_view', route: '/pricing', ts: nowMs - 86_400_000 });
  }
  for (let i = 0; i < 2; i += 1) {
    events.push({ type: 'funnel', event: 'pricing_plan_select', route: '/pricing', ts: nowMs - 86_400_000 });
  }
  for (let i = 0; i < 8; i += 1) {
    events.push({ type: 'vital', metric: 'LCP', value: 3400, route: '/', ts: nowMs - 3_600_000 });
    events.push({ type: 'vital', metric: 'CLS', value: 0.18, route: '/workspace', ts: nowMs - 3_600_000 });
  }
  for (let i = 0; i < 5; i += 1) {
    events.push({
      type: 'error',
      name: 'TypeError',
      message: 'Cannot read properties of undefined (reading "edges")',
      componentStack: 'at StitchCanvas\n at WorkspacePage',
      route: '/workspace',
      ts: nowMs - 1_800_000,
    });
  }
  db.recordTelemetryEvents(events, nowMs);
  return db.getTelemetrySummary({ days: 7, nowMs });
}

async function loadSummary(args) {
  if (args.seedDemo) {
    return buildSeedDemoSummary();
  }
  if (args.summary) {
    const raw = fs.readFileSync(path.resolve(args.summary), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed.data ?? parsed;
  }
  if (args.url) {
    const headers = {};
    if (args.token) headers.Authorization = `Bearer ${args.token}`;
    const res = await fetch(args.url, { headers });
    if (!res.ok) {
      throw new Error(`Failed to fetch telemetry summary (${res.status} ${res.statusText})`);
    }
    const parsed = await res.json();
    return parsed.data ?? parsed;
  }
  const dbPath = args.db
    ? path.resolve(args.db)
    : process.env.REPOSTITCH_DATA_FILE || path.resolve(process.cwd(), 'data', 'repostitch.db.json');
  const db = new RepoStitchDb({ filePath: dbPath, demoMode: false });
  return db.getTelemetrySummary({ days: args.days });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const summary = await loadSummary(args);
  const report = generateUxProposals(summary);
  const output = JSON.stringify(report, null, 2);

  if (args.out) {
    const target = path.resolve(args.out);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${output}\n`, 'utf8');
    console.log(`[ux-proposals] Wrote ${report.proposalCount} proposals to ${target}`);
  } else {
    process.stdout.write(`${output}\n`);
  }
}

main().catch((err) => {
  console.error('[ux-proposals] Error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
