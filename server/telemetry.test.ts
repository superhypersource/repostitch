import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createRequestListener, dispatchApiRequest } from './app.mjs';
import { RepoStitchDb } from './db.mjs';
import {
  TELEMETRY_MAX_BATCH_EVENTS,
  createTelemetryRateLimiter,
} from './telemetry.mjs';
import { generateUxProposals } from './uxProposals.mjs';

async function withHttpServer(
  listener: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

async function getOwnerToken(db: RepoStitchDb) {
  const login = await dispatchApiRequest(
    {
      method: 'POST',
      url: '/api/v1/auth/login',
      body: JSON.stringify({ email: 'demo@repostitch.dev', password: 'demo1234' }),
    },
    db
  );
  return JSON.parse(login.body as string).token as string;
}

describe('Backend telemetry ingestion, bounded storage, and UX proposals', () => {
  it('ingests valid funnel, Web Vitals, and error batches and strips PII/secrets on ingestion', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const nowMs = Date.parse('2026-12-11T12:00:00.000Z');

    const fakeGithubToken = ['ghp', '1234567890abcdef1234567890'].join('_');
    const fakeAiKey = ['AIza', 'Sy1234567890abcdef1234567890'].join('');

    const ingest = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/telemetry',
        body: JSON.stringify({
          events: [
            { type: 'funnel', event: 'landing_view', route: '/?utm=abc', ts: nowMs },
            { type: 'funnel', event: 'pricing_view', route: '/pricing?ref=1', ts: nowMs },
            { type: 'funnel', event: 'signup_view', route: '/signup?plan=pro', ts: nowMs },
            { type: 'funnel', event: 'login_view', route: '/login', ts: nowMs },
            { type: 'funnel', event: 'export_modal_open', route: '/workspace#s=secret', ts: nowMs },
            { type: 'vital', metric: 'LCP', value: 2150, route: '/', ts: nowMs },
            { type: 'vital', metric: 'INP', value: 140, route: '/', ts: nowMs },
            { type: 'vital', metric: 'CLS', value: 0.06, route: '/', ts: nowMs },
            {
              type: 'error',
              name: 'TypeError',
              message: `Crash for user@acme.dev token ${fakeGithubToken} key ${fakeAiKey}`,
              componentStack: 'at StitchCanvas (https://repostitch.dev/workspace?token=abc)',
              route: '/workspace?token=abc',
              ts: nowMs,
            },
          ],
        }),
      },
      db,
      { nowMs }
    );

    expect(ingest.status).toBe(202);
    expect(JSON.parse(ingest.body as string)).toEqual({ accepted: 9, dropped: 0 });

    // Stored records contain zero PII, query params, GitHub tokens, or AI keys
    const serialized = JSON.stringify(db.data.telemetry);
    expect(serialized).not.toContain('user@acme.dev');
    expect(serialized).not.toContain(fakeGithubToken);
    expect(serialized).not.toContain(fakeAiKey);
    expect(serialized).not.toContain('?utm=abc');
    expect(serialized).not.toContain('?token=abc');
    expect(serialized).not.toContain('#s=secret');

    // Summary endpoint requires audit:read
    const unauthSummary = await dispatchApiRequest(
      { method: 'GET', url: '/api/v1/telemetry/summary?days=7' },
      db,
      { nowMs }
    );
    expect(unauthSummary.status).toBe(401);

    const token = await getOwnerToken(db);
    const summaryRes = await dispatchApiRequest(
      {
        method: 'GET',
        url: '/api/v1/telemetry/summary?days=7',
        headers: { Authorization: `Bearer ${token}` },
      },
      db,
      { nowMs }
    );
    expect(summaryRes.status).toBe(200);
    const summary = JSON.parse(summaryRes.body as string).data;
    expect(summary.funnel.counts.landing_view).toBe(1);
    expect(summary.funnel.counts.pricing_view).toBe(1);
    expect(summary.funnel.counts.signup_view).toBe(1);
    expect(summary.funnel.counts.login_view).toBe(1);
    expect(summary.funnel.counts.export_modal_open).toBe(1);
    expect(summary.vitals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ route: '/', metric: 'LCP', p75: 2500 }),
        expect.objectContaining({ route: '/', metric: 'INP', p75: 150 }),
        expect.objectContaining({ route: '/', metric: 'CLS', p75: 0.1 }),
      ])
    );
    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0].route).toBe('/workspace');
    expect(summary.errors[0].count).toBe(1);
  });

  it('returns structured 400 and 413 errors for malformed payloads, disallowed fields, and oversized batches', async () => {
    const db = new RepoStitchDb({ inMemory: true });

    // Malformed JSON
    const badJson = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/telemetry', body: '{not-json' },
      db
    );
    expect(badJson.status).toBe(400);
    expect(JSON.parse(badJson.body as string).error.code).toBe('invalid_json');

    // Disallowed top-level field
    const badTop = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/telemetry',
        body: JSON.stringify({
          events: [{ type: 'funnel', event: 'landing_view', route: '/' }],
          email: 'leak@example.com',
        }),
      },
      db
    );
    expect(badTop.status).toBe(400);
    expect(JSON.parse(badTop.body as string).error.code).toBe('validation_error');

    // Disallowed event field
    const badField = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/telemetry',
        body: JSON.stringify({
          events: [{ type: 'funnel', event: 'landing_view', route: '/', authHeader: 'Bearer abc' }],
        }),
      },
      db
    );
    expect(badField.status).toBe(400);
    expect(JSON.parse(badField.body as string).error.code).toBe('validation_error');

    // Disallowed meta field
    const badMeta = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/telemetry',
        body: JSON.stringify({
          events: [
            { type: 'funnel', event: 'signup_submit', route: '/signup', meta: { email: 'a@b.com' } },
          ],
        }),
      },
      db
    );
    expect(badMeta.status).toBe(400);
    expect(JSON.parse(badMeta.body as string).error.code).toBe('validation_error');

    // Oversized batch (> 50 events) -> 413
    const tooManyEvents = Array.from({ length: TELEMETRY_MAX_BATCH_EVENTS + 1 }, () => ({
      type: 'funnel',
      event: 'landing_view',
      route: '/',
    }));
    const overBatch = await dispatchApiRequest(
      {
        method: 'POST',
        url: '/api/v1/telemetry',
        body: JSON.stringify({ events: tooManyEvents }),
      },
      db
    );
    expect(overBatch.status).toBe(413);
    expect(JSON.parse(overBatch.body as string).error.code).toBe('payload_too_large');

    // Oversized HTTP byte payload (> 32 KiB) -> 413
    const listener = createRequestListener({ inMemory: true, serveStatic: false });
    await withHttpServer(listener, async (baseUrl) => {
      const hugePayload = JSON.stringify({
        events: [
          {
            type: 'error',
            name: 'Error',
            message: 'x'.repeat(36 * 1024),
            componentStack: '',
            route: '/',
          },
        ],
      });
      const res = await fetch(`${baseUrl}/api/v1/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: hugePayload,
      });
      expect(res.status).toBe(413);
      const body = await res.json();
      expect(body.error.code).toBe('payload_too_large');
    });
  });

  it('enforces per-client rate limiting on POST /api/v1/telemetry', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const limiter = createTelemetryRateLimiter({ maxRequests: 2, windowMs: 60_000 });
    const nowMs = Date.parse('2026-12-11T12:00:00.000Z');
    const payload = JSON.stringify({
      events: [{ type: 'funnel', event: 'landing_view', route: '/', ts: nowMs }],
    });

    const r1 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/telemetry', body: payload },
      db,
      { telemetryRateLimiter: limiter, clientIp: '198.51.100.10', nowMs }
    );
    const r2 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/telemetry', body: payload },
      db,
      { telemetryRateLimiter: limiter, clientIp: '198.51.100.10', nowMs }
    );
    const r3 = await dispatchApiRequest(
      { method: 'POST', url: '/api/v1/telemetry', body: payload },
      db,
      { telemetryRateLimiter: limiter, clientIp: '198.51.100.10', nowMs }
    );

    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(r3.status).toBe(429);
    expect(JSON.parse(r3.body as string).error.code).toBe('rate_limited');
    expect(Number(r3.headers['Retry-After'])).toBeGreaterThanOrEqual(1);
  });

  it('prunes telemetry records older than 30 days and enforces bounded error signature caps', () => {
    const db = new RepoStitchDb({ inMemory: true });
    const baseMs = Date.parse('2026-12-11T12:00:00.000Z');
    const oldMs = baseMs - 35 * 86_400_000;

    // Seed old records directly and recent records via API
    db.recordTelemetryEvents(
      [
        { type: 'funnel', event: 'landing_view', route: '/', ts: oldMs },
        { type: 'vital', metric: 'LCP', value: 1800, route: '/', ts: oldMs },
        {
          type: 'error',
          name: 'OldError',
          message: 'Expired failure',
          componentStack: 'at Legacy',
          route: '/',
          ts: oldMs,
        },
      ],
      oldMs
    );

    // Record fresh event 35 days later -> triggers 30-day rolling prune
    db.recordTelemetryEvents(
      [{ type: 'funnel', event: 'pricing_view', route: '/pricing', ts: baseMs }],
      baseMs
    );

    expect(db.data.telemetry.funnel).toHaveLength(1);
    expect(db.data.telemetry.funnel[0].event).toBe('pricing_view');
    expect(db.data.telemetry.vitals).toHaveLength(0);
    expect(db.data.telemetry.errors).toHaveLength(0);

    // Bounded cap: inserting >200 unique error signatures keeps storage capped at 200
    const manyErrors = Array.from({ length: 225 }, (_, idx) => ({
      type: 'error',
      name: 'RenderError',
      message: `Unique crash #${idx}`,
      componentStack: `at Comp${idx}`,
      route: '/workspace',
      ts: baseMs + idx * 1000,
    }));
    db.recordTelemetryEvents(manyErrors, baseMs + 300_000);
    expect(db.data.telemetry.errors.length).toBeLessThanOrEqual(200);
  });

  it('generates deterministic, ranked UX proposals citing observed drop-off, vitals, and error spikes', () => {
    const db = new RepoStitchDb({ inMemory: true });
    const nowMs = Date.parse('2026-12-11T12:00:00.000Z');

    const events = [];
    // Low landing -> workspace conversion (10% vs 25% target)
    for (let i = 0; i < 30; i += 1) {
      events.push({ type: 'funnel', event: 'landing_view', route: '/', ts: nowMs });
    }
    for (let i = 0; i < 3; i += 1) {
      events.push({ type: 'funnel', event: 'landing_launch_workspace', route: '/', ts: nowMs });
    }
    // Critical LCP regression on /workspace (p75 > 4000ms)
    for (let i = 0; i < 6; i += 1) {
      events.push({ type: 'vital', metric: 'LCP', value: 4800, route: '/workspace', ts: nowMs });
    }
    // Error spike (12 occurrences -> critical)
    for (let i = 0; i < 12; i += 1) {
      events.push({
        type: 'error',
        name: 'TypeError',
        message: 'Cannot read properties of undefined (reading "edges")',
        componentStack: 'at StitchCanvas',
        route: '/workspace',
        ts: nowMs,
      });
    }

    db.recordTelemetryEvents(events, nowMs);
    const summary = db.getTelemetrySummary({ days: 7, nowMs });

    const run1 = generateUxProposals(summary);
    const run2 = generateUxProposals(summary);

    expect(run1).toEqual(run2);
    expect(run1.proposalCount).toBe(3);

    // Verify deterministic priority ranking (descending)
    for (let i = 1; i < run1.proposals.length; i += 1) {
      expect(run1.proposals[i - 1].priorityScore).toBeGreaterThanOrEqual(
        run1.proposals[i].priorityScore
      );
    }

    const categories = run1.proposals.map((p) => p.category);
    expect(categories).toEqual(
      expect.arrayContaining(['render_error_spike', 'web_vitals_regression', 'conversion_dropoff'])
    );

    const dropoff = run1.proposals.find((p) => p.category === 'conversion_dropoff');
    expect(dropoff?.evidence.observedRate).toBe(0.1);
    expect(dropoff?.evidence.sampleCount).toBe(30);

    const vital = run1.proposals.find((p) => p.category === 'web_vitals_regression');
    expect(vital?.severity).toBe('critical');
    expect(vital?.evidence.p75).toBeGreaterThan(4000);

    const errProp = run1.proposals.find((p) => p.category === 'render_error_spike');
    expect(errProp?.severity).toBe('critical');
    expect(errProp?.evidence.count).toBe(12);
  });
});
