import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TELEMETRY_EVENTS,
  captureAttributionFromUrl,
  flushTelemetry,
  getCapturedUtm,
  getQueuedTelemetryCount,
  getTelemetrySessionId,
  isTelemetryOptedOut,
  resetTelemetryForTests,
  sanitizeTelemetryProperties,
  setTelemetryOptOut,
  trackEvent,
  trackPageView,
  trackRenderError,
} from './telemetry';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function setupBrowserEnv(options: {
  pathname?: string;
  search?: string;
  referrer?: string;
  doNotTrack?: string | null;
} = {}) {
  const localStorage = createMemoryStorage();
  const sessionStorage = createMemoryStorage();
  const listeners = new Map<string, Array<() => void>>();

  vi.stubGlobal('window', {
    localStorage,
    sessionStorage,
    location: {
      pathname: options.pathname ?? '/',
      search: options.search ?? '',
    },
    addEventListener: (event: string, cb: () => void) => {
      const list = listeners.get(event) ?? [];
      list.push(cb);
      listeners.set(event, list);
    },
  });

  vi.stubGlobal('document', {
    referrer: options.referrer ?? '',
    visibilityState: 'visible',
    addEventListener: vi.fn(),
  });

  vi.stubGlobal('navigator', {
    doNotTrack: options.doNotTrack ?? null,
    sendBeacon: vi.fn().mockReturnValue(true),
  });

  return { localStorage, sessionStorage, listeners };
}

beforeEach(() => {
  setupBrowserEnv();
  resetTelemetryForTests();
});

afterEach(() => {
  resetTelemetryForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('first-party client telemetry SDK', () => {
  it('generates and persists a stable anonymous session ID', () => {
    const first = getTelemetrySessionId();
    const second = getTelemetrySessionId();
    expect(first).toMatch(/^rs_anon_[a-z0-9]+$/i);
    expect(second).toBe(first);
  });

  it('captures UTM parameters and referrer on first entry and preserves them across navigations', async () => {
    setupBrowserEnv({
      pathname: '/',
      search: '?utm_source=hackernews&utm_medium=social&utm_campaign=launch_v1',
      referrer: 'https://news.ycombinator.com/item?id=12345&secret=abc',
    });
    resetTelemetryForTests();

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    vi.stubGlobal('fetch', fetchMock);

    const landingView = trackPageView('/', '?utm_source=hackernews&utm_medium=social&utm_campaign=launch_v1');
    const pricingView = trackPageView('/pricing', '');
    const signupEvt = trackEvent(TELEMETRY_EVENTS.SIGNUP_COMPLETED, { method: 'email', plan: 'pro' }, { path: '/signup' });

    expect(landingView?.utm).toEqual({
      utm_source: 'hackernews',
      utm_medium: 'social',
      utm_campaign: 'launch_v1',
    });
    expect(landingView?.referrer).toBe('https://news.ycombinator.com/item');
    expect(pricingView?.utm).toEqual(landingView?.utm);
    expect(signupEvt?.utm).toEqual(landingView?.utm);
    expect(signupEvt?.sessionId).toBe(landingView?.sessionId);
    expect(getCapturedUtm()).toEqual(landingView?.utm);

    const ok = await flushTelemetry();
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/events');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-RepoStitch-Session-Id']).toBe(landingView?.sessionId);
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.events).toHaveLength(3);
    expect(getQueuedTelemetryCount()).toBe(0);
  });

  it('strips forbidden PII keys and redacts emails and secret tokens from properties', () => {
    const clean = sanitizeTelemetryProperties({
      cta: 'stitch_and_preview',
      email: 'ada@acme.dev',
      password: 'supersecretpassword',
      token: 'rs_sess_demo_placeholder',
      message: 'Private inquiry text',
      note: 'Contact ada@acme.dev with token rsk_live_abcdef123456',
      repoCount: 3,
      authenticated: false,
    });

    expect(clean).toEqual({
      cta: 'stitch_and_preview',
      note: 'Contact [redacted-email] with token [redacted-token]',
      repoCount: 3,
      authenticated: false,
    });
  });

  it('respects navigator.doNotTrack and explicit opt-out without sending requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    vi.stubGlobal('fetch', fetchMock);

    // Explicit opt-out
    setTelemetryOptOut(true);
    expect(isTelemetryOptedOut()).toBe(true);
    expect(trackPageView('/pricing')).toBeNull();
    expect(getQueuedTelemetryCount()).toBe(0);
    await flushTelemetry();
    expect(fetchMock).not.toHaveBeenCalled();

    // Re-enable, then test navigator.doNotTrack
    setTelemetryOptOut(false);
    setupBrowserEnv({ doNotTrack: '1' });
    expect(isTelemetryOptedOut()).toBe(true);
    expect(trackEvent(TELEMETRY_EVENTS.LANDING_CTA_CLICK, { cta: 'open_canvas' })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses navigator.sendBeacon on unload flush and falls back silently in static-only mode', async () => {
    const beaconMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { doNotTrack: null, sendBeacon: beaconMock });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    trackPageView('/templates');
    const sent = await flushTelemetry({ useBeacon: true });
    expect(sent).toBe(true);
    expect(beaconMock).toHaveBeenCalledTimes(1);
    expect(beaconMock.mock.calls[0][0]).toBe('/api/v1/events');

    // Static-only fallback without sendBeacon when fetch rejects
    vi.stubGlobal('navigator', { doNotTrack: null });
    trackEvent(TELEMETRY_EVENTS.CONTACT_SUBMITTED, { intent: 'enterprise' });
    const staticResult = await flushTelemetry();
    expect(staticResult).toBe(false);
  });

  it('emits validated typed events for all 10 core funnel touchpoints plus render_error', () => {
    captureAttributionFromUrl('?utm_source=docs');
    const emitted = [
      trackPageView('/'),
      trackEvent(TELEMETRY_EVENTS.LANDING_CTA_CLICK, { cta: 'stitch_and_preview', repoCount: 2 }),
      trackEvent(TELEMETRY_EVENTS.TEMPLATE_REMIX, { templateId: 'ai-agent-studio', repoCount: 3 }),
      trackEvent(TELEMETRY_EVENTS.WORKSPACE_LAUNCHED, { presetId: 'framer', repoCount: 3 }),
      trackEvent(TELEMETRY_EVENTS.PRICING_PLAN_SELECTED, { planId: 'pro', billingCycle: 'annual' }),
      trackEvent(TELEMETRY_EVENTS.SIGNUP_COMPLETED, { method: 'email', plan: 'pro' }),
      trackEvent(TELEMETRY_EVENTS.LOGIN_COMPLETED, { method: 'email' }),
      trackEvent(TELEMETRY_EVENTS.PROJECT_CREATED, { source: 'dashboard', repoCount: 2 }),
      trackEvent(TELEMETRY_EVENTS.BILLING_PLAN_UPGRADED, { fromPlan: 'pro', toPlan: 'team' }),
      trackEvent(TELEMETRY_EVENTS.CONTACT_SUBMITTED, { intent: 'enterprise', teamSize: '51-200' }),
      trackRenderError(new TypeError('Cannot read properties of undefined'), '\n  at StitchCanvas\n  at WorkspacePage'),
    ];

    expect(emitted.every((e) => e !== null)).toBe(true);
    expect(emitted.map((e) => e!.name)).toEqual([
      'page_view',
      'landing_cta_click',
      'template_remix',
      'workspace_launched',
      'pricing_plan_selected',
      'signup_completed',
      'login_completed',
      'project_created',
      'billing_plan_upgraded',
      'contact_submitted',
      'render_error',
    ]);
    expect(emitted[10]?.properties.errorName).toBe('TypeError');
    expect(emitted[10]?.properties.componentStack).toBe('at StitchCanvas | at WorkspacePage');
  });
});
