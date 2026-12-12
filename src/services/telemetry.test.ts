import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  _resetTelemetryForTests,
  flushPendingVitals,
  flushTelemetry,
  isTelemetryDisabled,
  recordWebVital,
  reportRenderError,
  sanitizeRoute,
  sanitizeTelemetryString,
  setTelemetryOptOut,
  setTelemetryRoute,
  startWebVitalsObserver,
  TELEMETRY_OPT_OUT_KEY,
  trackFunnelEvent,
} from './telemetry';

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

describe('Client first-party telemetry', () => {
  let mockStorage: ReturnType<typeof createMockStorage>;
  let sendBeaconMock: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    _resetTelemetryForTests();
    mockStorage = createMockStorage();
    sendBeaconMock = vi.fn().mockReturnValue(true);
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });

    vi.stubGlobal('window', {
      localStorage: mockStorage,
      location: { pathname: '/workspace', search: '?token=secret', hash: '#s=abc' },
      addEventListener: vi.fn(),
      doNotTrack: null,
    });
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', {
      doNotTrack: null,
      sendBeacon: sendBeaconMock,
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    _resetTelemetryForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('strips query parameters, emails, auth headers, GitHub tokens, and AI keys', () => {
    const fakeGithubClassic = ['ghp', '1234567890abcdef1234567890'].join('_');
    const fakeGithubPat = ['github', 'pat', '1234567890abcdef1234567890'].join('_');
    const fakeAiKey = ['AIza', 'SyA1234567890abcdef1234567890'].join('');
    const fakeOpenRouterKey = ['sk', 'or', 'v1', 'abcdef1234567890abcdef'].join('-');
    const dirty = `Failed for user alice@example.com with Authorization: Bearer eyJhbGciOi.payload.sig ${fakeGithubClassic} ${fakeGithubPat} ${fakeAiKey} ${fakeOpenRouterKey} at https://repostitch.dev/workspace?secret=1#s=private`;
    const clean = sanitizeTelemetryString(dirty, 500);

    expect(clean).not.toContain('alice@example.com');
    expect(clean).not.toContain('eyJhbGciOi');
    expect(clean).not.toContain(fakeGithubClassic);
    expect(clean).not.toContain(fakeGithubPat);
    expect(clean).not.toContain(fakeAiKey);
    expect(clean).not.toContain(fakeOpenRouterKey);
    expect(clean).not.toContain('?secret=1');
    expect(clean).not.toContain('#s=private');
    expect(clean).toContain('https://repostitch.dev/workspace');
    expect(clean).toContain('[REDACTED]');

    expect(sanitizeRoute('/signup?plan=pro&email=a@b.com#hash')).toBe('/signup');
    expect(sanitizeRoute('https://repostitch.dev/pricing/?utm=1')).toBe('/pricing');
  });

  it('buffers funnel events and flushes via navigator.sendBeacon with fetch fallback', async () => {
    trackFunnelEvent('landing_view', undefined, '/');
    trackFunnelEvent('pricing_plan_select', { planId: 'pro', cycle: 'annual' }, '/pricing');
    expect(sendBeaconMock).not.toHaveBeenCalled();

    flushTelemetry();
    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [url, blob] = sendBeaconMock.mock.calls[0];
    expect(url).toBe('/api/v1/telemetry');
    const text = typeof blob === 'string' ? blob : await blob.text();
    const parsed = JSON.parse(text);
    expect(parsed.events).toHaveLength(2);
    expect(parsed.events[0]).toMatchObject({ type: 'funnel', event: 'landing_view', route: '/' });
    expect(parsed.events[1]).toMatchObject({
      type: 'funnel',
      event: 'pricing_plan_select',
      route: '/pricing',
      meta: { planId: 'pro', cycle: 'annual' },
    });

    // When sendBeacon returns false, fall back to fetch with keepalive
    sendBeaconMock.mockReturnValue(false);
    trackFunnelEvent('export_download_zip', { outcome: 'success', repoCount: 2 }, '/workspace');
    flushTelemetry();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/telemetry');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      keepalive: true,
    });
  });

  it('emits zero network requests when Do Not Track is active or user opts out', () => {
    // Do Not Track active
    vi.stubGlobal('navigator', { doNotTrack: '1', sendBeacon: sendBeaconMock });
    expect(isTelemetryDisabled()).toBe(true);
    trackFunnelEvent('landing_view', undefined, '/');
    recordWebVital('LCP', 1800, '/');
    reportRenderError(new Error('Boom'), 'at App', '/');
    flushTelemetry();
    expect(sendBeaconMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    // Disable DNT, enable opt-out preference
    vi.stubGlobal('navigator', { doNotTrack: null, sendBeacon: sendBeaconMock });
    setTelemetryOptOut(true);
    expect(mockStorage.getItem(TELEMETRY_OPT_OUT_KEY)).toBe('1');
    expect(isTelemetryDisabled()).toBe(true);
    trackFunnelEvent('pricing_view', undefined, '/pricing');
    flushTelemetry();
    expect(sendBeaconMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    // Re-enable telemetry
    setTelemetryOptOut(false);
    expect(isTelemetryDisabled()).toBe(false);
    trackFunnelEvent('pricing_view', undefined, '/pricing');
    flushTelemetry();
    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
  });

  it('captures route-level Web Vitals via PerformanceObserver without third-party packages', async () => {
    const callbacks = new Map<string, (list: { getEntries: () => unknown[] }) => void>();
    class MockPerformanceObserver {
      static supportedEntryTypes = ['largest-contentful-paint', 'layout-shift', 'event'];
      private cb: (list: { getEntries: () => unknown[] }) => void;
      constructor(cb: (list: { getEntries: () => unknown[] }) => void) {
        this.cb = cb;
      }
      observe(opts: { type?: string }) {
        if (opts.type) callbacks.set(opts.type, this.cb);
      }
      disconnect() {}
    }
    vi.stubGlobal('PerformanceObserver', MockPerformanceObserver);

    startWebVitalsObserver('/');
    callbacks.get('largest-contentful-paint')?.({ getEntries: () => [{ startTime: 1920.4 }] });
    callbacks.get('layout-shift')?.({
      getEntries: () => [
        { value: 0.04, hadRecentInput: false },
        { value: 0.2, hadRecentInput: true }, // ignored
        { value: 0.03, hadRecentInput: false },
      ],
    });
    callbacks.get('event')?.({
      getEntries: () => [
        { duration: 85, interactionId: 1 },
        { duration: 140, interactionId: 2 },
      ],
    });

    // Changing route flushes pending vitals for '/'
    setTelemetryRoute('/pricing');
    flushPendingVitals();
    flushTelemetry();

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [, blob] = sendBeaconMock.mock.calls[0];
    const parsed = JSON.parse(typeof blob === 'string' ? blob : await blob.text());
    expect(parsed.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'vital', metric: 'LCP', value: 1920.4, route: '/' }),
        expect.objectContaining({ type: 'vital', metric: 'CLS', value: 0.07, route: '/' }),
        expect.objectContaining({ type: 'vital', metric: 'INP', value: 140, route: '/' }),
      ])
    );
  });

  it('reports sanitized render errors from ErrorBoundary.componentDidCatch without exposing tokens', async () => {
    const boundary = new ErrorBoundary({ children: null });
    const fakeGithubToken = ['ghp', 'secret1234567890abcdef'].join('_');
    const fakeAiKey = ['AIza', 'SySecretKey1234567890abcdef'].join('');
    const err = new TypeError(
      `Failed for bob@acme.dev using token ${fakeGithubToken} and key ${fakeAiKey}`
    );
    boundary.componentDidCatch(err, {
      componentStack: '\n    at ExportShareModal (https://repostitch.dev/workspace?key=123)\n    at WorkspacePage',
    });

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [, blob] = sendBeaconMock.mock.calls[0];
    const parsed = JSON.parse(typeof blob === 'string' ? blob : await blob.text());
    expect(parsed.events).toHaveLength(1);
    const ev = parsed.events[0];
    expect(ev.type).toBe('error');
    expect(ev.name).toBe('TypeError');
    expect(ev.message).not.toContain('bob@acme.dev');
    expect(ev.message).not.toContain(fakeGithubToken);
    expect(ev.message).not.toContain(fakeAiKey);
    expect(ev.componentStack).not.toContain('?key=123');
    expect(ev.componentStack).toContain('ExportShareModal');
  });
});
