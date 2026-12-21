/**
 * First-party, zero-dependency funnel telemetry SDK for RepoStitch.
 *
 * - Generates a persistent anonymous session ID in localStorage (with in-memory fallback).
 * - Captures and persists UTM attribution parameters and sanitized document referrer per session.
 * - Respects browser Do Not Track (navigator.doNotTrack) and explicit opt-out.
 * - Strips PII keys and redacts email/token strings before queueing.
 * - Batches events asynchronously to POST /api/v1/events with navigator.sendBeacon on unload.
 * - Gracefully no-ops in static-only deployments without producing unhandled errors.
 */

export const TELEMETRY_EVENTS = {
  PAGE_VIEW: 'page_view',
  LANDING_CTA_CLICK: 'landing_cta_click',
  TEMPLATE_REMIX: 'template_remix',
  WORKSPACE_LAUNCHED: 'workspace_launched',
  PRICING_PLAN_SELECTED: 'pricing_plan_selected',
  SIGNUP_COMPLETED: 'signup_completed',
  LOGIN_COMPLETED: 'login_completed',
  PROJECT_CREATED: 'project_created',
  BILLING_PLAN_UPGRADED: 'billing_plan_upgraded',
  CONTACT_SUBMITTED: 'contact_submitted',
  RENDER_ERROR: 'render_error',
} as const;

export type TelemetryEventName = (typeof TELEMETRY_EVENTS)[keyof typeof TELEMETRY_EVENTS];

export type TelemetryPropertyValue = string | number | boolean;
export type TelemetryProperties = Record<string, TelemetryPropertyValue>;

export interface UtmParameters {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
}

export interface TelemetryEventPayload {
  name: TelemetryEventName;
  sessionId: string;
  path: string;
  referrer?: string;
  utm?: UtmParameters;
  properties: TelemetryProperties;
  timestamp: string;
}

const SESSION_ID_STORAGE_KEY = 'repostitch_telemetry_session_v1';
const OPT_OUT_STORAGE_KEY = 'repostitch_telemetry_opt_out_v1';
const UTM_STORAGE_KEY = 'repostitch_telemetry_utm_v1';
const REFERRER_STORAGE_KEY = 'repostitch_telemetry_referrer_v1';
const API_TOKEN_STORAGE_KEY = 'repostitch_api_token_v1';

const TELEMETRY_ENDPOINT = '/api/v1/events';
const MAX_BATCH_SIZE = 10;
const MAX_QUEUE_SIZE = 100;
const FLUSH_DELAY_MS = 2000;
const MAX_STRING_LEN = 256;
const MAX_PROPS_KEYS = 20;

const UTM_KEYS: Array<keyof UtmParameters> = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
];

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'password',
  'passwd',
  'secret',
  'token',
  'auth',
  'authorization',
  'apikey',
  'api_key',
  'cookie',
  'message',
  'free_text',
  'phone',
  'ssn',
  'credit_card',
  'card_number',
  'address',
  'fullname',
  'full_name',
]);

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SECRET_TOKEN_PATTERN =
  /\b(?:rsk_[a-z0-9_]+|rs_sess_[a-z0-9_]+|gh[pous]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._~+/-]+=*)/gi;

let memorySessionId: string | null = null;
let memoryUtm: UtmParameters = {};
let memoryReferrer: string | null = null;
let eventQueue: TelemetryEventPayload[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleBound = false;

function redactString(value: string, maxLen = MAX_STRING_LEN): string {
  const cleaned = value
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(SECRET_TOKEN_PATTERN, '[redacted-token]')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rs_anon_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `rs_anon_${hex}`;
  }
  return `rs_anon_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function isDoNotTrackEnabled(): boolean {
  if (typeof navigator !== 'undefined') {
    const dnt = String(navigator.doNotTrack ?? '').trim().toLowerCase();
    if (dnt === '1' || dnt === 'yes') return true;
  }
  if (typeof window !== 'undefined') {
    const winDnt = String((window as unknown as { doNotTrack?: string }).doNotTrack ?? '')
      .trim()
      .toLowerCase();
    if (winDnt === '1' || winDnt === 'yes') return true;
  }
  return false;
}

export function isTelemetryOptedOut(): boolean {
  if (isDoNotTrackEnabled()) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(OPT_OUT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTelemetryOptOut(optOut: boolean): void {
  if (optOut) {
    eventQueue = [];
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }
  if (typeof window === 'undefined') return;
  try {
    if (optOut) {
      window.localStorage.setItem(OPT_OUT_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(OPT_OUT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getTelemetrySessionId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(SESSION_ID_STORAGE_KEY);
      if (existing && existing.trim()) {
        memorySessionId = existing.trim();
        return memorySessionId;
      }
      const created = memorySessionId ?? generateSessionId();
      memorySessionId = created;
      window.localStorage.setItem(SESSION_ID_STORAGE_KEY, created);
      return created;
    } catch {
      // fall through to in-memory session ID
    }
  }
  if (!memorySessionId) {
    memorySessionId = generateSessionId();
  }
  return memorySessionId;
}

function sanitizeReferrerUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return redactString(`${parsed.origin}${parsed.pathname}`, 512) || undefined;
  } catch {
    return redactString(trimmed.split('?')[0].split('#')[0], 512) || undefined;
  }
}

export function getCapturedReferrer(): string | undefined {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(REFERRER_STORAGE_KEY);
      if (stored) {
        memoryReferrer = stored;
        return stored;
      }
    } catch {
      // ignore storage errors
    }
  }

  if (memoryReferrer) return memoryReferrer;

  if (typeof document !== 'undefined' && document.referrer) {
    const sanitized = sanitizeReferrerUrl(document.referrer);
    if (sanitized) {
      memoryReferrer = sanitized;
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(REFERRER_STORAGE_KEY, sanitized);
        } catch {
          // ignore storage errors
        }
      }
      return sanitized;
    }
  }
  return undefined;
}

export function captureAttributionFromUrl(search?: string): UtmParameters {
  const queryStr =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  const found: UtmParameters = {};
  if (queryStr) {
    const params = new URLSearchParams(queryStr);
    for (const key of UTM_KEYS) {
      const val = params.get(key);
      if (val && val.trim()) {
        found[key] = redactString(val, 128);
      }
    }
  }

  if (Object.keys(found).length > 0) {
    const merged: UtmParameters = { ...getCapturedUtm(), ...found };
    memoryUtm = merged;
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
    }
    return merged;
  }

  return getCapturedUtm();
}

export function getCapturedUtm(): UtmParameters {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UtmParameters;
        if (parsed && typeof parsed === 'object') {
          const clean: UtmParameters = {};
          for (const key of UTM_KEYS) {
            if (typeof parsed[key] === 'string' && parsed[key]?.trim()) {
              clean[key] = redactString(parsed[key] as string, 128);
            }
          }
          memoryUtm = clean;
          return clean;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return { ...memoryUtm };
}

export function sanitizeTelemetryProperties(
  raw?: Record<string, unknown>
): TelemetryProperties {
  if (!raw || typeof raw !== 'object') return {};
  const result: TelemetryProperties = {};
  let count = 0;
  for (const [rawKey, value] of Object.entries(raw)) {
    if (count >= MAX_PROPS_KEYS) break;
    const key = rawKey.trim().slice(0, 64);
    if (!key) continue;
    const lower = key.toLowerCase();
    if (
      FORBIDDEN_PII_KEYS.has(lower) ||
      lower.includes('password') ||
      lower.includes('secret')
    ) {
      continue;
    }
    if (typeof value === 'string') {
      result[key] = redactString(value, MAX_STRING_LEN);
      count += 1;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = value;
      count += 1;
    } else if (typeof value === 'boolean') {
      result[key] = value;
      count += 1;
    }
  }
  return result;
}

function getCurrentPath(overridePath?: string): string {
  const raw =
    overridePath ??
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const withoutQuery = raw.split('?')[0].split('#')[0] || '/';
  const normalized = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return redactString(normalized, MAX_STRING_LEN) || '/';
}

function getAuthTokenSilently(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(API_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function bindLifecycleFlush(): void {
  if (lifecycleBound || typeof window === 'undefined') return;
  lifecycleBound = true;

  const flushOnUnload = () => {
    void flushTelemetry({ useBeacon: true });
  };

  window.addEventListener('pagehide', flushOnUnload);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushOnUnload();
      }
    });
  }
}

function scheduleFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushTelemetry();
  }, FLUSH_DELAY_MS);
}

export async function flushTelemetry(options: { useBeacon?: boolean } = {}): Promise<boolean> {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  if (eventQueue.length === 0) return true;
  if (isTelemetryOptedOut()) {
    eventQueue = [];
    return false;
  }

  const batch = eventQueue.splice(0, MAX_BATCH_SIZE);
  const body = JSON.stringify({ events: batch });

  if (
    options.useBeacon &&
    typeof navigator !== 'undefined' &&
    typeof navigator.sendBeacon === 'function'
  ) {
    try {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon(TELEMETRY_ENDPOINT, blob);
      if (queued) {
        if (eventQueue.length > 0) {
          void flushTelemetry({ useBeacon: true });
        }
        return true;
      }
    } catch {
      // fall back to keepalive fetch
    }
  }

  if (typeof fetch !== 'function') return false;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-RepoStitch-Session-Id': getTelemetrySessionId(),
    };
    const token = getAuthTokenSilently();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers,
      body,
      keepalive: Boolean(options.useBeacon),
    });
    if (eventQueue.length > 0 && res.ok) {
      scheduleFlush();
    }
    return res.ok;
  } catch {
    // Silent non-blocking fallback for static-only deployments
    return false;
  }
}

export function trackEvent(
  name: TelemetryEventName,
  properties?: Record<string, unknown>,
  options: { path?: string; search?: string } = {}
): TelemetryEventPayload | null {
  if (isTelemetryOptedOut()) return null;

  bindLifecycleFlush();
  const utm = captureAttributionFromUrl(options.search);
  const referrer = getCapturedReferrer();
  const event: TelemetryEventPayload = {
    name,
    sessionId: getTelemetrySessionId(),
    path: getCurrentPath(options.path),
    ...(referrer ? { referrer } : {}),
    ...(Object.keys(utm).length > 0 ? { utm } : {}),
    properties: sanitizeTelemetryProperties(properties),
    timestamp: new Date().toISOString(),
  };

  if (eventQueue.length >= MAX_QUEUE_SIZE) {
    eventQueue.shift();
  }
  eventQueue.push(event);

  if (eventQueue.length >= MAX_BATCH_SIZE) {
    void flushTelemetry();
  } else {
    scheduleFlush();
  }

  return event;
}

export function trackPageView(pathname: string, search?: string): TelemetryEventPayload | null {
  const route = getCurrentPath(pathname);
  return trackEvent(
    TELEMETRY_EVENTS.PAGE_VIEW,
    { route },
    { path: route, search }
  );
}

export function trackRenderError(
  error: Error,
  componentStack?: string | null
): TelemetryEventPayload | null {
  const stackSnippet = componentStack
    ? componentStack
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(' | ')
    : '';
  return trackEvent(TELEMETRY_EVENTS.RENDER_ERROR, {
    errorName: error?.name || 'Error',
    errorMessage: error?.message || 'Unknown render error',
    ...(stackSnippet ? { componentStack: stackSnippet } : {}),
  });
}

export function getQueuedTelemetryCount(): number {
  return eventQueue.length;
}

export function resetTelemetryForTests(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  eventQueue = [];
  memorySessionId = null;
  memoryUtm = {};
  memoryReferrer = null;
  lifecycleBound = false;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SESSION_ID_STORAGE_KEY);
      window.localStorage.removeItem(OPT_OUT_STORAGE_KEY);
      window.sessionStorage.removeItem(UTM_STORAGE_KEY);
      window.sessionStorage.removeItem(REFERRER_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
}
