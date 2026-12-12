/**
 * Lightweight, privacy-first, first-party telemetry for RepoStitch.
 * Collects only aggregate funnel milestones, route-level Core Web Vitals,
 * and sanitized render error diagnostics. Zero third-party dependencies.
 */

export type FunnelEventName =
  | 'landing_view'
  | 'landing_template_select'
  | 'landing_launch_workspace'
  | 'pricing_view'
  | 'pricing_cycle_toggle'
  | 'pricing_plan_select'
  | 'signup_view'
  | 'signup_submit'
  | 'signup_success'
  | 'signup_error'
  | 'signup_oauth'
  | 'login_view'
  | 'login_submit'
  | 'login_success'
  | 'login_error'
  | 'login_demo'
  | 'login_oauth'
  | 'export_modal_open'
  | 'export_copy_link'
  | 'export_download_zip'
  | 'export_copy_iframe'
  | 'export_github_push'
  | 'export_github_pr'
  | 'export_cloud_deploy'
  | 'export_git_handoff';

export type WebVitalMetric = 'LCP' | 'INP' | 'CLS';

export interface TelemetryMeta {
  autoBuild?: boolean;
  cycle?: string;
  outcome?: 'success' | 'error';
  planId?: string;
  presetId?: string;
  provider?: string;
  repoCount?: number;
}

export type TelemetryEvent =
  | {
      type: 'funnel';
      event: FunnelEventName;
      route: string;
      ts: number;
      meta?: TelemetryMeta;
    }
  | {
      type: 'vital';
      metric: WebVitalMetric;
      value: number;
      route: string;
      ts: number;
    }
  | {
      type: 'error';
      name: string;
      message: string;
      componentStack: string;
      route: string;
      ts: number;
    };

export const TELEMETRY_OPT_OUT_KEY = 'repostitch.telemetry.optOut.v1';
const TELEMETRY_ENDPOINT = '/api/v1/telemetry';
const MAX_BATCH_SIZE = 10;
const MAX_QUEUE_SIZE = 50;
const FLUSH_INTERVAL_MS = 5_000;

const SECRET_REGEXES: RegExp[] = [
  /(?:authorization\s*[:=]\s*)?bearer\s+[a-z0-9._~+/-]+=*/gi,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bsk-(?:or-v1-|proj-|ant-)?[A-Za-z0-9_-]{16,}\b/g,
  /\brsk_(?:live|test)_[A-Za-z0-9_-]{8,}\b/g,
  /\bwhsec_[A-Za-z0-9_-]{8,}\b/g,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
];

export function sanitizeTelemetryString(input: unknown, maxLen = 240): string {
  let out = String(input ?? '');
  out = out.replace(/(https?:\/\/[^\s?#]+)[?#][^\s)"']*/gi, '$1');
  for (const rx of SECRET_REGEXES) {
    out = out.replace(rx, '[REDACTED]');
  }
  out = out.replace(/[\r\t]+/g, ' ').trim();
  return out.length > maxLen ? `${out.slice(0, maxLen - 1)}…` : out;
}

export function sanitizeRoute(rawRoute?: string): string {
  const source =
    rawRoute ??
    (typeof window !== 'undefined' && window.location ? window.location.pathname : '/');
  let pathname = String(source || '/').trim();
  const protoMatch = pathname.match(/^https?:\/\/[^/?#]+(.*)$/i);
  if (protoMatch) pathname = protoMatch[1] || '/';
  pathname = pathname.split(/[?#]/)[0] || '/';
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  pathname = pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
  pathname = sanitizeTelemetryString(pathname, 120);
  return pathname.startsWith('/') ? pathname : '/';
}

export function isDoNotTrackEnabled(): boolean {
  if (typeof navigator !== 'undefined') {
    const dnt =
      navigator.doNotTrack ??
      (navigator as Navigator & { msDoNotTrack?: string }).msDoNotTrack;
    if (dnt === '1' || dnt === 'yes') return true;
  }
  if (typeof window !== 'undefined') {
    const winDnt = (window as Window & { doNotTrack?: string }).doNotTrack;
    if (winDnt === '1' || winDnt === 'yes') return true;
  }
  return false;
}

export function isTelemetryOptedOut(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TELEMETRY_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function isTelemetryDisabled(): boolean {
  return isDoNotTrackEnabled() || isTelemetryOptedOut();
}

let queue: TelemetryEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleBound = false;
let currentRoute = '/';

function clearFlushTimer(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function setTelemetryOptOut(optOut: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      if (optOut) {
        window.localStorage.setItem(TELEMETRY_OPT_OUT_KEY, '1');
      } else {
        window.localStorage.removeItem(TELEMETRY_OPT_OUT_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }
  if (optOut) {
    queue = [];
    clearFlushTimer();
    resetPendingVitals();
  }
}

function sendPayload(events: TelemetryEvent[]): void {
  if (events.length === 0 || isTelemetryDisabled()) return;
  const payload = JSON.stringify({ events });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const body =
        typeof Blob !== 'undefined'
          ? new Blob([payload], { type: 'application/json' })
          : payload;
      const queued = navigator.sendBeacon(TELEMETRY_ENDPOINT, body);
      if (queued) return;
    }
  } catch {
    // Fall through to fetch
  }

  try {
    if (typeof fetch === 'function') {
      void fetch(TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {
        // Non-blocking: never surface telemetry network errors to the user
      });
    }
  } catch {
    // Never block caller
  }
}

export function flushTelemetry(): void {
  clearFlushTimer();
  if (queue.length === 0) return;
  if (isTelemetryDisabled()) {
    queue = [];
    return;
  }
  const batch = queue.splice(0, MAX_QUEUE_SIZE);
  sendPayload(batch);
}

function bindLifecycleFlush(): void {
  if (lifecycleBound || typeof window === 'undefined') return;
  lifecycleBound = true;
  const flushAll = () => {
    flushPendingVitals();
    flushTelemetry();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushAll();
    });
  }
  window.addEventListener('pagehide', flushAll);
}

function enqueue(event: TelemetryEvent): void {
  if (isTelemetryDisabled()) return;
  bindLifecycleFlush();
  if (queue.length >= MAX_QUEUE_SIZE) {
    queue.shift();
  }
  queue.push(event);
  if (queue.length >= MAX_BATCH_SIZE) {
    flushTelemetry();
  } else if (flushTimer === null) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushTelemetry();
    }, FLUSH_INTERVAL_MS);
  }
}

function sanitizeMeta(meta?: TelemetryMeta): TelemetryMeta | undefined {
  if (!meta) return undefined;
  const out: TelemetryMeta = {};
  if (typeof meta.autoBuild === 'boolean') out.autoBuild = meta.autoBuild;
  if (typeof meta.cycle === 'string') out.cycle = sanitizeTelemetryString(meta.cycle, 24);
  if (meta.outcome === 'success' || meta.outcome === 'error') out.outcome = meta.outcome;
  if (typeof meta.planId === 'string') out.planId = sanitizeTelemetryString(meta.planId, 24);
  if (typeof meta.presetId === 'string') out.presetId = sanitizeTelemetryString(meta.presetId, 24);
  if (typeof meta.provider === 'string') out.provider = sanitizeTelemetryString(meta.provider, 24);
  if (typeof meta.repoCount === 'number' && Number.isFinite(meta.repoCount)) {
    out.repoCount = Math.max(0, Math.min(1000, Math.round(meta.repoCount)));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function trackFunnelEvent(
  event: FunnelEventName,
  meta?: TelemetryMeta,
  route?: string
): void {
  if (isTelemetryDisabled()) return;
  const cleanMeta = sanitizeMeta(meta);
  enqueue({
    type: 'funnel',
    event,
    route: sanitizeRoute(route ?? currentRoute),
    ts: Date.now(),
    ...(cleanMeta ? { meta: cleanMeta } : {}),
  });
}

export function recordWebVital(metric: WebVitalMetric, value: number, route?: string): void {
  if (isTelemetryDisabled() || !Number.isFinite(value) || value < 0) return;
  enqueue({
    type: 'vital',
    metric,
    value: Number(value.toFixed(metric === 'CLS' ? 4 : 1)),
    route: sanitizeRoute(route ?? currentRoute),
    ts: Date.now(),
  });
}

export function reportRenderError(
  error: Error,
  componentStack?: string | null,
  route?: string
): void {
  if (isTelemetryDisabled()) return;
  const name = sanitizeTelemetryString(error?.name || 'Error', 64) || 'Error';
  const message = sanitizeTelemetryString(error?.message || 'Unknown render error', 240);
  const stack = sanitizeTelemetryString(componentStack || '', 600);
  enqueue({
    type: 'error',
    name,
    message,
    componentStack: stack,
    route: sanitizeRoute(route ?? currentRoute),
    ts: Date.now(),
  });
  flushTelemetry();
}

/* --------------------- Route-level Core Web Vitals ------------------------ */
interface PendingVitals {
  route: string;
  lcp: number | null;
  inp: number | null;
  cls: number;
  hasCls: boolean;
}

let pendingVitals: PendingVitals = {
  route: '/',
  lcp: null,
  inp: null,
  cls: 0,
  hasCls: false,
};
let vitalsObservers: PerformanceObserver[] = [];
let vitalsStarted = false;

function resetPendingVitals(route = currentRoute): void {
  pendingVitals = { route: sanitizeRoute(route), lcp: null, inp: null, cls: 0, hasCls: false };
}

export function flushPendingVitals(): void {
  if (isTelemetryDisabled()) {
    resetPendingVitals();
    return;
  }
  const { route, lcp, inp, cls, hasCls } = pendingVitals;
  if (lcp !== null) recordWebVital('LCP', lcp, route);
  if (inp !== null) recordWebVital('INP', inp, route);
  if (hasCls) recordWebVital('CLS', cls, route);
  resetPendingVitals();
}

export function setTelemetryRoute(route: string): void {
  const nextRoute = sanitizeRoute(route);
  if (nextRoute !== currentRoute) {
    flushPendingVitals();
    currentRoute = nextRoute;
    pendingVitals.route = nextRoute;
  }
}

export function startWebVitalsObserver(initialRoute?: string): void {
  if (initialRoute) {
    currentRoute = sanitizeRoute(initialRoute);
    pendingVitals.route = currentRoute;
  }
  if (vitalsStarted || typeof PerformanceObserver === 'undefined') return;
  vitalsStarted = true;
  bindLifecycleFlush();

  const supported = Array.isArray(PerformanceObserver.supportedEntryTypes)
    ? PerformanceObserver.supportedEntryTypes
    : [];

  const observe = (
    type: string,
    options: PerformanceObserverInit,
    handler: (entries: PerformanceEntry[]) => void
  ) => {
    if (supported.length > 0 && !supported.includes(type)) return;
    try {
      const obs = new PerformanceObserver((list) => {
        if (isTelemetryDisabled()) return;
        handler(list.getEntries());
      });
      obs.observe(options);
      vitalsObservers.push(obs);
    } catch {
      // Unsupported observer type or options in current browser
    }
  };

  observe('largest-contentful-paint', { type: 'largest-contentful-paint', buffered: true }, (entries) => {
    const last = entries[entries.length - 1];
    if (last && Number.isFinite(last.startTime)) {
      pendingVitals.lcp = last.startTime;
    }
  });

  observe('layout-shift', { type: 'layout-shift', buffered: true }, (entries) => {
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
      if (!shift.hadRecentInput && typeof shift.value === 'number' && Number.isFinite(shift.value)) {
        pendingVitals.cls += shift.value;
        pendingVitals.hasCls = true;
      }
    }
  });

  observe(
    'event',
    { type: 'event', buffered: true, durationThreshold: 40 } as PerformanceObserverInit,
    (entries) => {
      for (const entry of entries) {
        const evt = entry as PerformanceEntry & { interactionId?: number };
        if (
          typeof evt.duration === 'number' &&
          Number.isFinite(evt.duration) &&
          (evt.interactionId === undefined || evt.interactionId > 0)
        ) {
          pendingVitals.inp =
            pendingVitals.inp === null ? evt.duration : Math.max(pendingVitals.inp, evt.duration);
        }
      }
    }
  );
}

/**
 * Reset internal telemetry state (used in unit tests).
 */
export function _resetTelemetryForTests(): void {
  clearFlushTimer();
  queue = [];
  currentRoute = '/';
  lifecycleBound = false;
  vitalsStarted = false;
  for (const obs of vitalsObservers) {
    try {
      obs.disconnect();
    } catch {
      // ignore
    }
  }
  vitalsObservers = [];
  resetPendingVitals('/');
}
