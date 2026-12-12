import crypto from 'node:crypto';

export const TELEMETRY_RETENTION_DAYS = 30;
export const TELEMETRY_MAX_BATCH_EVENTS = 50;
export const TELEMETRY_MAX_BODY_BYTES = 32 * 1024; // 32 KiB
export const TELEMETRY_MAX_FUNNEL_BUCKETS = 500;
export const TELEMETRY_MAX_VITAL_HISTOGRAMS = 500;
export const TELEMETRY_MAX_ERROR_SIGNATURES = 200;
export const TELEMETRY_RATE_LIMIT_MAX = 60;
export const TELEMETRY_RATE_LIMIT_WINDOW_MS = 60_000;

export const ALLOWED_VITAL_METRICS = new Set(['LCP', 'INP', 'CLS']);

export const ALLOWED_FUNNEL_EVENTS = new Set([
  'landing_view',
  'landing_template_select',
  'landing_launch_workspace',
  'pricing_view',
  'pricing_cycle_toggle',
  'pricing_plan_select',
  'signup_view',
  'signup_submit',
  'signup_success',
  'signup_error',
  'signup_oauth',
  'login_view',
  'login_submit',
  'login_success',
  'login_error',
  'login_demo',
  'login_oauth',
  'export_modal_open',
  'export_copy_link',
  'export_download_zip',
  'export_copy_iframe',
  'export_github_push',
  'export_github_pr',
  'export_cloud_deploy',
  'export_git_handoff',
]);

const ALLOWED_TOP_LEVEL_KEYS = new Set(['events']);
const ALLOWED_EVENT_KEYS = {
  funnel: new Set(['type', 'event', 'route', 'ts', 'meta']),
  vital: new Set(['type', 'metric', 'value', 'route', 'ts']),
  error: new Set(['type', 'name', 'message', 'componentStack', 'route', 'ts']),
};
const ALLOWED_META_KEYS = new Set([
  'autoBuild',
  'cycle',
  'outcome',
  'planId',
  'presetId',
  'provider',
  'repoCount',
]);

/**
 * Histogram upper-bound buckets for Web Vitals (deterministic p75 calculation).
 */
export const VITAL_BUCKETS = {
  LCP: [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 12000],
  INP: [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2500],
  CLS: [0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.5, 0.75, 1.0],
};

const SECRET_PATTERNS = [
  // Authorization headers & bearer tokens
  /(?:authorization\s*[:=]\s*)?bearer\s+[a-z0-9._~+/-]+=*/gi,
  // GitHub personal access / OAuth / App tokens
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  // Google Gemini / Google API keys
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  // OpenAI / OpenRouter / Anthropic style keys
  /\bsk-(?:or-v1-|proj-|ant-)?[A-Za-z0-9_-]{16,}\b/g,
  // RepoStitch API keys & webhook secrets
  /\brsk_(?:live|test)_[A-Za-z0-9_-]{8,}\b/g,
  /\bwhsec_[A-Za-z0-9_-]{8,}\b/g,
  // Email addresses
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  // Query strings & fragments inside embedded URLs
  /(https?:\/\/[^\s?#]+)[?#][^\s)"']*/gi,
];

/**
 * Strip PII, credentials, emails, auth headers, and URL query strings from any string.
 */
export function sanitizeTelemetryString(input, maxLen = 240) {
  let out = String(input ?? '');
  // Replace embedded URL query/hash first while preserving origin+path
  out = out.replace(/(https?:\/\/[^\s?#]+)[?#][^\s)"']*/gi, '$1');
  for (let i = 0; i < SECRET_PATTERNS.length - 1; i += 1) {
    out = out.replace(SECRET_PATTERNS[i], '[REDACTED]');
  }
  out = out.replace(/[\r\t]+/g, ' ').trim();
  if (out.length > maxLen) {
    out = `${out.slice(0, maxLen - 1)}…`;
  }
  return out;
}

/**
 * Normalize a route path so query params, hashes, and PII are never stored.
 */
export function sanitizeRoute(rawRoute) {
  const raw = String(rawRoute ?? '/').trim();
  if (!raw) return '/';
  let pathname = raw;
  // Strip protocol/host if a full URL was passed
  const protoMatch = pathname.match(/^https?:\/\/[^/?#]+(.*)$/i);
  if (protoMatch) {
    pathname = protoMatch[1] || '/';
  }
  // Strip query string and hash fragment
  pathname = pathname.split(/[?#]/)[0] || '/';
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  // Collapse multiple slashes and strip trailing slash (except root)
  pathname = pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  pathname = sanitizeTelemetryString(pathname, 120);
  return pathname.startsWith('/') ? pathname : '/';
}

export function createEmptyTelemetryState() {
  return {
    retentionDays: TELEMETRY_RETENTION_DAYS,
    funnel: [],
    vitals: [],
    errors: [],
  };
}

export function ensureTelemetryState(state) {
  if (!state.telemetry || typeof state.telemetry !== 'object') {
    state.telemetry = createEmptyTelemetryState();
  }
  if (!Number.isFinite(state.telemetry.retentionDays)) {
    state.telemetry.retentionDays = TELEMETRY_RETENTION_DAYS;
  }
  if (!Array.isArray(state.telemetry.funnel)) state.telemetry.funnel = [];
  if (!Array.isArray(state.telemetry.vitals)) state.telemetry.vitals = [];
  if (!Array.isArray(state.telemetry.errors)) state.telemetry.errors = [];
  return state.telemetry;
}

function toUtcDateKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function sanitizeMeta(rawMeta) {
  if (rawMeta === undefined) return { ok: true, value: undefined };
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return { ok: false, error: 'Event meta must be a plain object.' };
  }
  const clean = {};
  for (const [key, val] of Object.entries(rawMeta)) {
    if (!ALLOWED_META_KEYS.has(key)) {
      return { ok: false, error: `Disallowed telemetry meta field: ${key}` };
    }
    if (typeof val === 'boolean') {
      clean[key] = val;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[key] = Math.max(0, Math.min(1000, Math.round(val)));
    } else if (typeof val === 'string') {
      clean[key] = sanitizeTelemetryString(val, 40);
    } else {
      return { ok: false, error: `Invalid value type for meta.${key}` };
    }
  }
  return { ok: true, value: Object.keys(clean).length > 0 ? clean : undefined };
}

/**
 * Strictly validate and sanitize a telemetry batch payload.
 * Returns { ok: true, events } or { ok: false, status: 400|413, code, message }.
 */
export function validateTelemetryPayload(payload, nowMs = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      ok: false,
      status: 400,
      code: 'validation_error',
      message: 'Telemetry payload must be a JSON object with an events array.',
    };
  }

  for (const key of Object.keys(payload)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      return {
        ok: false,
        status: 400,
        code: 'validation_error',
        message: `Disallowed top-level telemetry field: ${key}`,
      };
    }
  }

  if (!Array.isArray(payload.events) || payload.events.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'validation_error',
      message: 'Telemetry payload must contain a non-empty events array.',
    };
  }

  if (payload.events.length > TELEMETRY_MAX_BATCH_EVENTS) {
    return {
      ok: false,
      status: 413,
      code: 'payload_too_large',
      message: `Telemetry batch exceeds the maximum of ${TELEMETRY_MAX_BATCH_EVENTS} events.`,
    };
  }

  const sanitized = [];
  const minTs = nowMs - TELEMETRY_RETENTION_DAYS * 86_400_000;
  const maxTs = nowMs + 5 * 60_000;

  for (let i = 0; i < payload.events.length; i += 1) {
    const raw = payload.events[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        ok: false,
        status: 400,
        code: 'validation_error',
        message: `Event at index ${i} must be an object.`,
      };
    }

    const type = raw.type;
    if (type !== 'funnel' && type !== 'vital' && type !== 'error') {
      return {
        ok: false,
        status: 400,
        code: 'validation_error',
        message: `Event at index ${i} has unsupported type.`,
      };
    }

    const allowedKeys = ALLOWED_EVENT_KEYS[type];
    for (const key of Object.keys(raw)) {
      if (!allowedKeys.has(key)) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Disallowed field "${key}" on ${type} event at index ${i}.`,
        };
      }
    }

    let ts = nowMs;
    if (raw.ts !== undefined) {
      const parsedTs = typeof raw.ts === 'number' ? raw.ts : Date.parse(String(raw.ts));
      if (!Number.isFinite(parsedTs)) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Invalid timestamp on event at index ${i}.`,
        };
      }
      ts = Math.min(maxTs, Math.max(minTs, parsedTs));
    }

    const route = sanitizeRoute(raw.route);

    if (type === 'funnel') {
      if (typeof raw.event !== 'string' || !ALLOWED_FUNNEL_EVENTS.has(raw.event)) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Unsupported funnel event name at index ${i}.`,
        };
      }
      const metaCheck = sanitizeMeta(raw.meta);
      if (!metaCheck.ok) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: metaCheck.error,
        };
      }
      sanitized.push({
        type: 'funnel',
        event: raw.event,
        route,
        ts,
        ...(metaCheck.value ? { meta: metaCheck.value } : {}),
      });
    } else if (type === 'vital') {
      if (typeof raw.metric !== 'string' || !ALLOWED_VITAL_METRICS.has(raw.metric)) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Unsupported Web Vital metric at index ${i}.`,
        };
      }
      if (typeof raw.value !== 'number' || !Number.isFinite(raw.value) || raw.value < 0) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Web Vital value at index ${i} must be a non-negative finite number.`,
        };
      }
      const maxAllowed = raw.metric === 'CLS' ? 20 : 120_000;
      const clampedValue = Math.min(maxAllowed, raw.value);
      sanitized.push({
        type: 'vital',
        metric: raw.metric,
        value: Number(clampedValue.toFixed(raw.metric === 'CLS' ? 4 : 1)),
        route,
        ts,
      });
    } else if (type === 'error') {
      if (typeof raw.message !== 'string' || !raw.message.trim()) {
        return {
          ok: false,
          status: 400,
          code: 'validation_error',
          message: `Error event at index ${i} must include a non-empty message.`,
        };
      }
      const name = sanitizeTelemetryString(raw.name || 'Error', 64) || 'Error';
      const message = sanitizeTelemetryString(raw.message, 240);
      const componentStack = sanitizeTelemetryString(raw.componentStack || '', 600);
      sanitized.push({
        type: 'error',
        name,
        message,
        componentStack,
        route,
        ts,
      });
    }
  }

  return { ok: true, events: sanitized };
}

function getBucketKey(metric, value) {
  const bounds = VITAL_BUCKETS[metric];
  for (const bound of bounds) {
    if (value <= bound) return String(bound);
  }
  return '+Inf';
}

/**
 * Compute deterministic p75 from a fixed-boundary histogram.
 */
export function computeHistogramPercentile(metric, buckets, totalCount, percentile = 0.75) {
  if (!totalCount || totalCount <= 0) return 0;
  const bounds = VITAL_BUCKETS[metric];
  const target = Math.ceil(totalCount * percentile);
  let cumulative = 0;
  for (const bound of bounds) {
    cumulative += Number(buckets[String(bound)] || 0);
    if (cumulative >= target) {
      return bound;
    }
  }
  // Overflow bucket: return the top boundary * 1.25 as conservative upper estimate
  const top = bounds[bounds.length - 1];
  return Number((top * 1.25).toFixed(metric === 'CLS' ? 3 : 0));
}

function buildErrorSignature(ev) {
  const topFrame = String(ev.componentStack || '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean) || '';
  const basis = `${ev.name}|${ev.message}|${topFrame}|${ev.route}`;
  return `err_${crypto.createHash('sha256').update(basis).digest('hex').slice(0, 12)}`;
}

/**
 * Prune telemetry records older than 30 days and enforce hard bounded caps.
 */
export function pruneTelemetryState(telemetry, nowMs = Date.now()) {
  const retentionDays = Math.max(1, Math.min(30, Number(telemetry.retentionDays) || TELEMETRY_RETENTION_DAYS));
  const cutoffMs = nowMs - retentionDays * 86_400_000;
  const cutoffDate = toUtcDateKey(cutoffMs);

  telemetry.funnel = telemetry.funnel
    .filter((entry) => typeof entry?.date === 'string' && entry.date >= cutoffDate)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.count - a.count));
  if (telemetry.funnel.length > TELEMETRY_MAX_FUNNEL_BUCKETS) {
    telemetry.funnel.length = TELEMETRY_MAX_FUNNEL_BUCKETS;
  }

  telemetry.vitals = telemetry.vitals
    .filter((entry) => typeof entry?.date === 'string' && entry.date >= cutoffDate)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.count - a.count));
  if (telemetry.vitals.length > TELEMETRY_MAX_VITAL_HISTOGRAMS) {
    telemetry.vitals.length = TELEMETRY_MAX_VITAL_HISTOGRAMS;
  }

  telemetry.errors = telemetry.errors
    .filter((entry) => {
      const lastMs = Date.parse(entry?.lastSeenAt || '');
      return Number.isFinite(lastMs) && lastMs >= cutoffMs;
    })
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
  if (telemetry.errors.length > TELEMETRY_MAX_ERROR_SIGNATURES) {
    telemetry.errors.length = TELEMETRY_MAX_ERROR_SIGNATURES;
  }
}

/**
 * Record validated events into bounded telemetry storage and prune.
 */
export function applyTelemetryEvents(telemetry, events, nowMs = Date.now()) {
  for (const ev of events) {
    const evMs = Number.isFinite(ev.ts) ? ev.ts : nowMs;
    const date = toUtcDateKey(evMs);

    if (ev.type === 'funnel') {
      const existing = telemetry.funnel.find(
        (b) => b.date === date && b.event === ev.event && b.route === ev.route
      );
      if (existing) {
        existing.count += 1;
      } else {
        telemetry.funnel.push({
          date,
          event: ev.event,
          route: ev.route,
          count: 1,
        });
      }
    } else if (ev.type === 'vital') {
      let hist = telemetry.vitals.find(
        (h) => h.date === date && h.route === ev.route && h.metric === ev.metric
      );
      if (!hist) {
        hist = {
          date,
          route: ev.route,
          metric: ev.metric,
          count: 0,
          sum: 0,
          min: ev.value,
          max: ev.value,
          buckets: {},
        };
        telemetry.vitals.push(hist);
      }
      hist.count += 1;
      hist.sum = Number((hist.sum + ev.value).toFixed(4));
      hist.min = Math.min(hist.min, ev.value);
      hist.max = Math.max(hist.max, ev.value);
      const bKey = getBucketKey(ev.metric, ev.value);
      hist.buckets[bKey] = (hist.buckets[bKey] || 0) + 1;
    } else if (ev.type === 'error') {
      const signature = buildErrorSignature(ev);
      const iso = new Date(evMs).toISOString();
      const existing = telemetry.errors.find((e) => e.signature === signature);
      if (existing) {
        existing.count += 1;
        if (iso > existing.lastSeenAt) existing.lastSeenAt = iso;
        if (iso < existing.firstSeenAt) existing.firstSeenAt = iso;
      } else {
        telemetry.errors.push({
          signature,
          name: ev.name,
          message: ev.message,
          componentStack: ev.componentStack,
          route: ev.route,
          count: 1,
          firstSeenAt: iso,
          lastSeenAt: iso,
        });
      }
    }
  }

  pruneTelemetryState(telemetry, nowMs);
}

/**
 * Build a read-only summary over the requested window (1..30 days).
 */
export function buildTelemetrySummary(telemetry, { days = 7, nowMs = Date.now() } = {}) {
  const windowDays = Math.max(1, Math.min(TELEMETRY_RETENTION_DAYS, Math.floor(Number(days) || 7)));
  const cutoffMs = nowMs - windowDays * 86_400_000;
  const cutoffDate = toUtcDateKey(cutoffMs);

  // Aggregate funnel counts
  const funnelCounts = {};
  for (const bucket of telemetry.funnel) {
    if (bucket.date < cutoffDate) continue;
    funnelCounts[bucket.event] = (funnelCounts[bucket.event] || 0) + bucket.count;
  }

  const ratio = (num, den) => (den > 0 ? Number((num / den).toFixed(4)) : null);
  const exportCompletions =
    (funnelCounts.export_copy_link || 0) +
    (funnelCounts.export_download_zip || 0) +
    (funnelCounts.export_copy_iframe || 0) +
    (funnelCounts.export_github_push || 0) +
    (funnelCounts.export_github_pr || 0) +
    (funnelCounts.export_cloud_deploy || 0) +
    (funnelCounts.export_git_handoff || 0);

  const conversions = {
    landingToWorkspace: ratio(funnelCounts.landing_launch_workspace || 0, funnelCounts.landing_view || 0),
    pricingToPlanSelect: ratio(funnelCounts.pricing_plan_select || 0, funnelCounts.pricing_view || 0),
    signupCompletion: ratio(funnelCounts.signup_success || 0, funnelCounts.signup_view || 0),
    loginCompletion: ratio(funnelCounts.login_success || 0, funnelCounts.login_view || 0),
    exportCompletion: ratio(exportCompletions, funnelCounts.export_modal_open || 0),
  };

  // Aggregate vitals by route + metric
  const vitalMap = new Map();
  for (const hist of telemetry.vitals) {
    if (hist.date < cutoffDate) continue;
    const key = `${hist.route}|${hist.metric}`;
    let agg = vitalMap.get(key);
    if (!agg) {
      agg = {
        route: hist.route,
        metric: hist.metric,
        count: 0,
        sum: 0,
        min: hist.min,
        max: hist.max,
        buckets: {},
      };
      vitalMap.set(key, agg);
    }
    agg.count += hist.count;
    agg.sum = Number((agg.sum + hist.sum).toFixed(4));
    agg.min = Math.min(agg.min, hist.min);
    agg.max = Math.max(agg.max, hist.max);
    for (const [bKey, bCount] of Object.entries(hist.buckets || {})) {
      agg.buckets[bKey] = (agg.buckets[bKey] || 0) + bCount;
    }
  }

  const vitals = Array.from(vitalMap.values())
    .map((agg) => ({
      route: agg.route,
      metric: agg.metric,
      count: agg.count,
      p75: computeHistogramPercentile(agg.metric, agg.buckets, agg.count, 0.75),
      avg: agg.count > 0 ? Number((agg.sum / agg.count).toFixed(agg.metric === 'CLS' ? 4 : 1)) : 0,
      min: agg.min,
      max: agg.max,
    }))
    .sort((a, b) => a.route.localeCompare(b.route) || a.metric.localeCompare(b.metric));

  // Top deduplicated errors within window
  const errors = telemetry.errors
    .filter((e) => Date.parse(e.lastSeenAt) >= cutoffMs)
    .sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature))
    .slice(0, 50)
    .map((e) => ({
      signature: e.signature,
      name: e.name,
      message: e.message,
      componentStack: e.componentStack,
      route: e.route,
      count: e.count,
      firstSeenAt: e.firstSeenAt,
      lastSeenAt: e.lastSeenAt,
    }));

  return {
    windowDays,
    generatedAt: new Date(nowMs).toISOString(),
    retentionDays: telemetry.retentionDays || TELEMETRY_RETENTION_DAYS,
    funnel: {
      counts: funnelCounts,
      conversions,
    },
    vitals,
    errors,
  };
}

/**
 * Simple bounded per-IP fixed-window rate limiter for telemetry ingestion.
 */
export function createTelemetryRateLimiter({
  maxRequests = TELEMETRY_RATE_LIMIT_MAX,
  windowMs = TELEMETRY_RATE_LIMIT_WINDOW_MS,
} = {}) {
  const buckets = new Map();

  return function check(clientKey, nowMs = Date.now()) {
    const key = String(clientKey || 'local');
    if (buckets.size > 1000) {
      for (const [k, entry] of buckets.entries()) {
        if (nowMs >= entry.resetAt) buckets.delete(k);
      }
      if (buckets.size > 1000) buckets.clear();
    }
    let entry = buckets.get(key);
    if (!entry || nowMs >= entry.resetAt) {
      entry = { count: 0, resetAt: nowMs + windowMs };
      buckets.set(key, entry);
    }
    if (entry.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}
