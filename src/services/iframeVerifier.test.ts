import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyDeterministicRuntimeRepair,
  injectVerificationProbe,
  isTrustedMessageSource,
  parsePreviewTelemetryMessage,
  parseSharedStateSyncMessage,
  runStaticRuntimePreflight,
  VERIFICATION_SANDBOX_FLAGS,
  verifySurfaceHtmlInIframe,
} from './iframeVerifier';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('iframeVerifier schema validation, probe injection, and sandboxed execution', () => {
  it('validates postMessage sources and rejects malformed or unsafe shared-state payloads', () => {
    const trustedWin = {} as Window;
    const untrustedWin = {} as Window;

    expect(isTrustedMessageSource(trustedWin, [trustedWin])).toBe(true);
    expect(isTrustedMessageSource(untrustedWin, [trustedWin])).toBe(false);
    expect(isTrustedMessageSource(null, [trustedWin])).toBe(false);

    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'landing',
        patch: { userEmail: 'dev@acme.io', seats: 12, annual: true },
      })
    ).toEqual({
      surface: 'landing',
      patch: { userEmail: 'dev@acme.io', seats: 12, annual: true },
    });

    // Reject invalid surface, nested objects, prototype keys, and empty patches
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'unknown-page',
        patch: { a: '1' },
      })
    ).toBeNull();
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'dashboard',
        patch: { nested: { bad: true } },
      })
    ).toBeNull();
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'dashboard',
        patch: JSON.parse('{"__proto__":"polluted"}'),
      })
    ).toBeNull();
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'dashboard',
        patch: { constructor: 'polluted' },
      })
    ).toBeNull();
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'dashboard',
        patch: { toString: 'polluted' },
      })
    ).toBeNull();
    expect(
      parseSharedStateSyncMessage({
        type: 'repostitch:state-sync',
        surface: 'dashboard',
        patch: {},
      })
    ).toBeNull();
  });

  it('validates structured repostitch:telemetry messages', () => {
    const parsed = parsePreviewTelemetryMessage({
      type: 'repostitch:telemetry',
      kind: 'broken-navigation',
      surface: 'pricing',
      targetSurface: 'nonexistent',
      message: 'Broken route',
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.kind).toBe('broken-navigation');
    expect(parsed?.surface).toBe('pricing');
    expect(parsed?.targetSurface).toBe('nonexistent');

    expect(
      parsePreviewTelemetryMessage({
        type: 'repostitch:telemetry',
        kind: 'invalid-kind',
        surface: 'landing',
      })
    ).toBeNull();
  });

  it('injects verification probe idempotently with error, console, handler, and navigation checks', () => {
    const base = '<!DOCTYPE html><html><head><title>App</title></head><body><button>Go</button></body></html>';
    const once = injectVerificationProbe(base, 'dashboard', 'vid-123');
    const twice = injectVerificationProbe(once, 'dashboard', 'vid-123');

    expect(once).toContain('id="repostitch-verification-probe"');
    expect(once).toContain('window.onerror');
    expect(once).toContain('unhandledrejection');
    expect(once).toContain('console.error');
    expect(once).toContain('broken-navigation');
    expect(once).toContain('missing-handlers');
    expect(once).toContain('verification-report');
    expect(twice.match(/id="repostitch-verification-probe"/g)?.length).toBe(1);
  });

  it('detects broken navigation targets and JS syntax/throw errors and repairs them deterministically', () => {
    const brokenHtml = `<!DOCTYPE html>
<html>
<head><title>Broken</title></head>
<body>
  <button data-route-surface="settings-404">Settings</button>
  <script>
    throw new Error('Boot failure');
    window.parent.postMessage({ type: 'repostitch:navigate', surface: 'ghost-route' }, '*');
  </script>
</body>
</html>`;

    const before = runStaticRuntimePreflight(brokenHtml, 'landing');
    expect(before.errors.some((e) => e.kind === 'broken-navigation' && e.targetSurface === 'settings-404')).toBe(
      true
    );
    expect(before.errors.some((e) => e.kind === 'broken-navigation' && e.targetSurface === 'ghost-route')).toBe(
      true
    );
    expect(before.errors.some((e) => e.kind === 'window.onerror')).toBe(true);

    const repaired = applyDeterministicRuntimeRepair({
      html: brokenHtml,
      surface: 'landing',
      errors: before.errors,
    });
    expect(repaired.notes.length).toBeGreaterThan(0);

    const after = runStaticRuntimePreflight(repaired.html, 'landing');
    expect(after.errors).toHaveLength(0);
  });

  it('mounts hidden iframe with strict sandbox="allow-scripts allow-forms", validates event.source, and cleans up on report or timeout', async () => {
    const listeners = new Set<(ev: MessageEvent) => void>();
    const fakeIframeWindow = { postMessage: vi.fn() } as unknown as Window;
    const untrustedWindow = { postMessage: vi.fn() } as unknown as Window;
    const createdIframes: Array<{
      attrs: Record<string, string>;
      removed: boolean;
      srcdoc: string;
      contentWindow: Window;
    }> = [];

    const fakeDocument = {
      body: {
        appendChild: vi.fn(),
      },
      createElement: vi.fn(() => {
        const record = {
          attrs: {} as Record<string, string>,
          removed: false,
          srcdoc: '',
          tabIndex: 0,
          style: {} as Record<string, string>,
          contentWindow: fakeIframeWindow,
          setAttribute(k: string, v: string) {
            record.attrs[k] = v;
          },
          remove() {
            record.removed = true;
          },
        };
        createdIframes.push(record);
        return record;
      }),
    };

    const fakeWindow = {
      addEventListener: vi.fn((type: string, fn: (ev: MessageEvent) => void) => {
        if (type === 'message') listeners.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: (ev: MessageEvent) => void) => {
        if (type === 'message') listeners.delete(fn);
      }),
    };

    vi.stubGlobal('document', fakeDocument);
    vi.stubGlobal('window', fakeWindow);

    const verifyPromise = verifySurfaceHtmlInIframe({
      html: '<!DOCTYPE html><html><head></head><body><button onclick="void 0">OK</button></body></html>',
      surface: 'dashboard',
      timeoutMs: 1000,
    });

    expect(createdIframes).toHaveLength(1);
    const frame = createdIframes[0];
    expect(frame.attrs.sandbox).toBe(VERIFICATION_SANDBOX_FLAGS);
    expect(frame.attrs.sandbox).toBe('allow-scripts allow-forms');
    const vid = frame.attrs['data-repostitch-verifier'];
    expect(vid).toBeTruthy();

    // Untrusted source message must be ignored
    for (const fn of listeners) {
      fn({
        source: untrustedWindow,
        data: {
          type: 'repostitch:telemetry',
          kind: 'window.onerror',
          surface: 'dashboard',
          verificationId: vid,
          message: 'Spoofed error',
        },
      } as unknown as MessageEvent);
    }

    // Trusted iframe reports a real runtime error and finishes report
    for (const fn of listeners) {
      fn({
        source: fakeIframeWindow,
        data: {
          type: 'repostitch:telemetry',
          kind: 'window.onerror',
          surface: 'dashboard',
          verificationId: vid,
          message: 'ReferenceError: foo is not defined',
        },
      } as unknown as MessageEvent);
      fn({
        source: fakeIframeWindow,
        data: {
          type: 'repostitch:telemetry',
          kind: 'verification-report',
          surface: 'dashboard',
          verificationId: vid,
          message: '1 runtime error(s) detected',
          details: { errorCount: 1, warningCount: 0, errors: [], warnings: [] },
        },
      } as unknown as MessageEvent);
    }

    const res = await verifyPromise;
    expect(res.passed).toBe(false);
    expect(res.timedOut).toBe(false);
    expect(res.errors.some((e) => e.message.includes('ReferenceError: foo is not defined'))).toBe(true);
    expect(res.errors.some((e) => e.message.includes('Spoofed error'))).toBe(false);
    expect(frame.removed).toBe(true);
    expect(listeners.size).toBe(0);

    // Timeout case: iframe never posts verification-report -> resolves after timeout and cleans up
    const timeoutRes = await verifySurfaceHtmlInIframe({
      html: '<!DOCTYPE html><html><head></head><body><button onclick="void 0">OK</button></body></html>',
      surface: 'mobile',
      timeoutMs: 60,
    });
    expect(timeoutRes.timedOut).toBe(true);
    expect(createdIframes[1].removed).toBe(true);
    expect(listeners.size).toBe(0);
  });
});
