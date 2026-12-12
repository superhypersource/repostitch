import { nowTime } from '../lib/format';
import type {
  PreviewTelemetryEvent,
  PreviewTelemetryKind,
  SharedSurfaceState,
  SharedSurfaceStateValue,
  SurfaceMode,
  SurfaceVerificationResult,
} from '../types/repostitch';
import { extractHtmlTagBlocks, stripScriptElementsById } from './recursiveRefinementEngine';

export const VALID_SURFACES: readonly SurfaceMode[] = [
  'landing',
  'dashboard',
  'mobile',
  'onboarding',
  'pricing',
] as const;

export const DEFAULT_VERIFICATION_TIMEOUT_MS = 2500;
export const VERIFICATION_SANDBOX_FLAGS = 'allow-scripts allow-forms';

const VALID_SURFACE_SET = new Set<string>(VALID_SURFACES);

const VALID_TELEMETRY_KINDS = new Set<PreviewTelemetryKind>([
  'window.onerror',
  'unhandledrejection',
  'console.error',
  'broken-navigation',
  'missing-handlers',
  'verification-report',
]);

const MAX_SHARED_STATE_KEYS = 64;
const MAX_SHARED_STATE_KEY_LEN = 80;
const MAX_SHARED_STATE_STR_LEN = 2000;

export function isValidSurfaceMode(value: unknown): value is SurfaceMode {
  return typeof value === 'string' && VALID_SURFACE_SET.has(value);
}

export function isTrustedMessageSource(
  source: MessageEventSource | null,
  allowedWindows: Iterable<Window | null | undefined>
): boolean {
  if (!source) return false;
  for (const win of allowedWindows) {
    if (win && source === win) {
      return true;
    }
  }
  return false;
}

export function parsePreviewTelemetryMessage(
  raw: unknown,
  fallbackSurface: SurfaceMode = 'dashboard'
): PreviewTelemetryEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type !== 'repostitch:telemetry') return null;
  if (typeof obj.kind !== 'string' || !VALID_TELEMETRY_KINDS.has(obj.kind as PreviewTelemetryKind)) {
    return null;
  }
  const message =
    typeof obj.message === 'string' ? obj.message.slice(0, 500) : `${obj.kind} telemetry event`;
  const surface = isValidSurfaceMode(obj.surface) ? obj.surface : fallbackSurface;
  const stack = typeof obj.stack === 'string' ? obj.stack.slice(0, 1200) : undefined;
  const targetSurface =
    typeof obj.targetSurface === 'string' ? obj.targetSurface.slice(0, 80) : undefined;
  const verificationId =
    typeof obj.verificationId === 'string' ? obj.verificationId.slice(0, 120) : undefined;
  const details =
    obj.details && typeof obj.details === 'object' && !Array.isArray(obj.details)
      ? (obj.details as Record<string, unknown>)
      : undefined;

  return {
    type: 'repostitch:telemetry',
    kind: obj.kind as PreviewTelemetryKind,
    surface,
    message,
    stack,
    targetSurface,
    verificationId,
    details,
    timestamp: typeof obj.timestamp === 'string' ? obj.timestamp : nowTime(),
  };
}

function isValidSharedStateValue(value: unknown): value is SharedSurfaceStateValue {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.length <= MAX_SHARED_STATE_STR_LEN;
  return false;
}

export function parseSharedStateSyncMessage(
  raw: unknown
): { surface: SurfaceMode; patch: SharedSurfaceState } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type !== 'repostitch:state-sync') return null;
  if (!isValidSurfaceMode(obj.surface)) return null;
  if (!obj.patch || typeof obj.patch !== 'object' || Array.isArray(obj.patch)) return null;

  const rawPatch = obj.patch as Record<string, unknown>;
  const entries = Object.entries(rawPatch);
  if (entries.length === 0 || entries.length > MAX_SHARED_STATE_KEYS) return null;

  const safeEntries = new Map<string, SharedSurfaceStateValue>();
  for (const [key, value] of entries) {
    if (
      !key ||
      key.length > MAX_SHARED_STATE_KEY_LEN ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype' ||
      Object.prototype.hasOwnProperty.call(Object.prototype, key)
    ) {
      return null;
    }
    if (!isValidSharedStateValue(value)) {
      return null;
    }
    safeEntries.set(key, value);
  }

  return {
    surface: obj.surface,
    patch: Object.fromEntries(safeEntries) as SharedSurfaceState,
  };
}

/**
 * Idempotently injects a lightweight runtime verification probe at the top of <head>
 * so hidden verification iframes report runtime exceptions, console.error calls,
 * missing interactive handlers, and unresolved repostitch:navigate targets.
 */
export function injectVerificationProbe(
  html: string,
  surface: SurfaceMode,
  verificationId: string,
  validSurfaces: readonly SurfaceMode[] = VALID_SURFACES
): string {
  const stripped = stripScriptElementsById(html, 'repostitch-verification-probe', true);
  const safeSurface = surface.replace(/[^a-z0-9_-]/gi, '');
  const safeId = verificationId.replace(/[^a-zA-Z0-9_-]/g, '');
  const allowedListJson = JSON.stringify(validSurfaces);

  const probeScript = `<script id="repostitch-verification-probe">
(function () {
  var VID = '${safeId}';
  var SURFACE = '${safeSurface}';
  var VALID = ${allowedListJson};
  var validSet = Object.create(null);
  for (var i = 0; i < VALID.length; i++) validSet[VALID[i]] = true;

  var errors = [];
  var warnings = [];
  var seenKeys = Object.create(null);
  var boundTargets = typeof WeakSet === 'function' ? new WeakSet() : null;

  function record(list, kind, message, stack, targetSurface) {
    var msg = String(message || kind).slice(0, 400);
    var key = kind + ':' + msg.slice(0, 120) + ':' + (targetSurface || '');
    if (seenKeys[key]) return;
    seenKeys[key] = true;
    var payload = {
      type: 'repostitch:telemetry',
      kind: kind,
      surface: SURFACE,
      verificationId: VID,
      message: msg,
      stack: stack ? String(stack).slice(0, 1200) : undefined,
      targetSurface: targetSurface || undefined
    };
    list.push(payload);
    try {
      window.parent.postMessage(payload, '*');
    } catch (_) {}
  }

  // Track real addEventListener bindings before user scripts run
  try {
    var origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (boundTargets && (type === 'click' || type === 'submit' || type === 'input' || type === 'change')) {
        try { boundTargets.add(this); } catch (_) {}
      }
      return origAdd.call(this, type, listener, options);
    };
  } catch (_) {}

  window.addEventListener('error', function (ev) {
    var msg = ev && ev.error && ev.error.message ? ev.error.message : (ev && ev.message) || 'Uncaught script error';
    var stack = ev && ev.error && ev.error.stack ? ev.error.stack : undefined;
    record(errors, 'window.onerror', msg, stack);
  });

  window.onerror = function (msg, _src, _line, _col, err) {
    record(errors, 'window.onerror', err && err.message ? err.message : msg, err && err.stack);
  };

  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev && ev.reason;
    record(
      errors,
      'unhandledrejection',
      reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection'),
      reason && reason.stack
    );
  });

  if (typeof console !== 'undefined' && typeof console.error === 'function') {
    var origConsoleError = console.error.bind(console);
    console.error = function () {
      try {
        var parts = [];
        for (var j = 0; j < arguments.length; j++) {
          var a = arguments[j];
          parts.push(a instanceof Error ? a.message : String(a));
        }
        record(errors, 'console.error', parts.join(' ') || 'console.error invoked');
      } catch (_) {}
      return origConsoleError.apply(console, arguments);
    };
  }

  function finishAudit() {
    try {
      // 1. Audit [data-route-surface] navigation targets
      var routeEls = document.querySelectorAll('[data-route-surface]');
      for (var r = 0; r < routeEls.length; r++) {
        var target = (routeEls[r].getAttribute('data-route-surface') || '').trim();
        if (!target || !validSet[target]) {
          record(
            errors,
            'broken-navigation',
            'Unresolved navigation target "' + target + '" on element ' + (routeEls[r].tagName || 'EL'),
            undefined,
            target || 'empty'
          );
        }
      }

      // 2. Audit interactive elements for missing handlers
      var buttons = document.querySelectorAll('button');
      var unboundButtons = 0;
      for (var b = 0; b < buttons.length; b++) {
        var btn = buttons[b];
        var hasInline = Boolean(btn.getAttribute('onclick') || btn.getAttribute('data-route-surface'));
        var isFormSubmit = btn.type === 'submit' && Boolean(btn.closest('form'));
        var hasBound = boundTargets ? boundTargets.has(btn) : true;
        if (!hasInline && !isFormSubmit && !hasBound) {
          unboundButtons += 1;
        }
      }
      if (buttons.length > 0 && unboundButtons === buttons.length) {
        record(
          warnings,
          'missing-handlers',
          'All ' + buttons.length + ' <button> elements lack interactive click handlers'
        );
      }
    } catch (auditErr) {
      record(errors, 'window.onerror', auditErr && auditErr.message ? auditErr.message : String(auditErr));
    }

    try {
      window.parent.postMessage({
        type: 'repostitch:telemetry',
        kind: 'verification-report',
        surface: SURFACE,
        verificationId: VID,
        message: errors.length === 0 ? 'Verification passed' : errors.length + ' runtime error(s) detected',
        details: {
          errorCount: errors.length,
          warningCount: warnings.length,
          errors: errors,
          warnings: warnings
        }
      }, '*');
    } catch (_) {}
  }

  if (document.readyState === 'complete') {
    setTimeout(finishAudit, 30);
  } else {
    window.addEventListener('load', function () {
      setTimeout(finishAudit, 30);
    });
  }
})();
</script>`;

  if (/<head[\s>]/i.test(stripped)) {
    return stripped.replace(/<head([^>]*)>/i, `<head$1>\n${probeScript}`);
  }
  if (/<html[\s>]/i.test(stripped)) {
    return stripped.replace(/<html([^>]*)>/i, `<html$1>\n<head>${probeScript}</head>`);
  }
  return `${probeScript}\n${stripped}`;
}

/**
 * Deterministic static preflight that catches script syntax errors and unresolved
 * repostitch:navigate / data-route-surface targets even in headless or non-DOM runtimes.
 */
export function runStaticRuntimePreflight(
  html: string,
  surface: SurfaceMode,
  validSurfaces: readonly SurfaceMode[] = VALID_SURFACES
): { errors: PreviewTelemetryEvent[]; warnings: PreviewTelemetryEvent[] } {
  const errors: PreviewTelemetryEvent[] = [];
  const warnings: PreviewTelemetryEvent[] = [];
  const validSet = new Set<string>(validSurfaces);
  const ts = nowTime();

  // 1. Check data-route-surface attributes
  const routeAttrRegex = /data-route-surface\s*=\s*["']([^"']*)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = routeAttrRegex.exec(html)) !== null) {
    const target = match[1].trim();
    if (!target || !validSet.has(target)) {
      errors.push({
        type: 'repostitch:telemetry',
        kind: 'broken-navigation',
        surface,
        targetSurface: target || 'empty',
        message: `Unresolved data-route-surface target "${target || 'empty'}"`,
        timestamp: ts,
      });
    }
  }

  // 2. Check literal repostitch:navigate surface targets in inline scripts
  const cleanedHtml = stripScriptElementsById(
    stripScriptElementsById(html, 'repostitch-runtime-bridge'),
    'repostitch-verification-probe'
  );
  const scriptBlocks = extractHtmlTagBlocks(cleanedHtml, 'script');

  for (const block of scriptBlocks) {
    const openEnd = block.indexOf('>');
    const closeStart = block.lastIndexOf('</');
    if (openEnd === -1 || closeStart <= openEnd) continue;
    const code = block.slice(openEnd + 1, closeStart).trim();
    if (!code) continue;

    // Parse-only JS syntax check (never executes code)
    try {
      // eslint-disable-next-line no-new-func
      new Function(code);
    } catch (syntaxErr) {
      errors.push({
        type: 'repostitch:telemetry',
        kind: 'window.onerror',
        surface,
        message: `Script syntax error: ${syntaxErr instanceof Error ? syntaxErr.message : String(syntaxErr)}`,
        timestamp: ts,
      });
    }

    // Check literal repostitch:navigate surface strings
    const navLiteralRegex =
      /type\s*:\s*['"]repostitch:navigate['"][^}]*?surface\s*:\s*['"]([^'"]+)['"]/gi;
    let navMatch: RegExpExecArray | null;
    while ((navMatch = navLiteralRegex.exec(code)) !== null) {
      const target = navMatch[1].trim();
      if (!validSet.has(target)) {
        errors.push({
          type: 'repostitch:telemetry',
          kind: 'broken-navigation',
          surface,
          targetSurface: target,
          message: `Unresolved repostitch:navigate target "${target}"`,
          timestamp: ts,
        });
      }
    }

    // Detect explicit unhandled throw statements at top-level or immediate IIFE if obvious
    if (/^\s*throw\s+new\s+\w*Error\b/m.test(code)) {
      errors.push({
        type: 'repostitch:telemetry',
        kind: 'window.onerror',
        surface,
        message: 'Uncaught top-level Error throw detected in inline script',
        timestamp: ts,
      });
    }
  }

  // 3. Warn if interactive buttons exist without any inline or script handlers
  const hasButtons = /<button\b/i.test(cleanedHtml);
  const hasHandlers =
    /(addEventListener|onclick\s*=|onsubmit\s*=|oninput\s*=|onchange\s*=)/i.test(cleanedHtml);
  if (hasButtons && !hasHandlers) {
    warnings.push({
      type: 'repostitch:telemetry',
      kind: 'missing-handlers',
      surface,
      message: 'Interactive <button> elements found without detected event handlers',
      timestamp: ts,
    });
  }

  return { errors, warnings };
}

function dedupeTelemetryEvents(events: PreviewTelemetryEvent[]): PreviewTelemetryEvent[] {
  const seen = new Set<string>();
  const out: PreviewTelemetryEvent[] = [];
  for (const ev of events) {
    const key = `${ev.kind}:${ev.surface}:${ev.targetSurface ?? ''}:${ev.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
  }
  return out;
}

/**
 * Executes generated HTML inside a hidden strictly sandboxed iframe (`allow-scripts allow-forms`)
 * with a hard timeout, collecting runtime exceptions, console.error, missing handlers,
 * and broken navigation targets via validated `repostitch:telemetry` postMessage events.
 */
export async function verifySurfaceHtmlInIframe(params: {
  html: string;
  surface: SurfaceMode;
  timeoutMs?: number;
  validSurfaces?: readonly SurfaceMode[];
}): Promise<SurfaceVerificationResult> {
  const {
    html,
    surface,
    timeoutMs = DEFAULT_VERIFICATION_TIMEOUT_MS,
    validSurfaces = VALID_SURFACES,
  } = params;

  const preflight = runStaticRuntimePreflight(html, surface, validSurfaces);

  const canRunDomIframe =
    typeof document !== 'undefined' &&
    typeof document.createElement === 'function' &&
    Boolean(document.body) &&
    typeof window !== 'undefined' &&
    typeof window.addEventListener === 'function' &&
    typeof window.removeEventListener === 'function';

  if (!canRunDomIframe) {
    const errors = dedupeTelemetryEvents(preflight.errors);
    const warnings = dedupeTelemetryEvents(preflight.warnings);
    return {
      surface,
      passed: errors.length === 0,
      timedOut: false,
      errors,
      warnings,
      checkedAt: nowTime(),
    };
  }

  const verificationId = `verify-${surface}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const probedHtml = injectVerificationProbe(html, surface, verificationId, validSurfaces);

  return new Promise<SurfaceVerificationResult>((resolve) => {
    const liveErrors: PreviewTelemetryEvent[] = [];
    const liveWarnings: PreviewTelemetryEvent[] = [];
    let settled = false;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', VERIFICATION_SANDBOX_FLAGS);
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('data-repostitch-verifier', verificationId);
    iframe.tabIndex = -1;
    iframe.style.position = 'fixed';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.left = '-9999px';
    iframe.style.top = '-9999px';

    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupAndResolve = (timedOut: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      window.removeEventListener('message', handleMessage);
      try {
        iframe.remove();
      } catch {
        // Ignore if already detached
      }
      const mergedErrors = dedupeTelemetryEvents([...preflight.errors, ...liveErrors]);
      const mergedWarnings = dedupeTelemetryEvents([...preflight.warnings, ...liveWarnings]);
      if (timedOut) {
        mergedWarnings.push({
          type: 'repostitch:telemetry',
          kind: 'verification-report',
          surface,
          verificationId,
          message: `Sandboxed iframe verification timed out after ${timeoutMs}ms`,
          timestamp: nowTime(),
        });
      }
      resolve({
        surface,
        passed: mergedErrors.length === 0,
        timedOut,
        errors: mergedErrors,
        warnings: mergedWarnings,
        checkedAt: nowTime(),
      });
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const parsed = parsePreviewTelemetryMessage(event.data, surface);
      if (!parsed || parsed.verificationId !== verificationId) return;

      if (parsed.kind === 'verification-report') {
        const details = parsed.details;
        if (details && Array.isArray(details.errors)) {
          for (const item of details.errors) {
            const ev = parsePreviewTelemetryMessage(item, surface);
            if (ev) liveErrors.push(ev);
          }
        }
        if (details && Array.isArray(details.warnings)) {
          for (const item of details.warnings) {
            const ev = parsePreviewTelemetryMessage(item, surface);
            if (ev) liveWarnings.push(ev);
          }
        }
        cleanupAndResolve(false);
        return;
      }

      if (parsed.kind === 'missing-handlers') {
        liveWarnings.push(parsed);
      } else {
        liveErrors.push(parsed);
      }
    };

    window.addEventListener('message', handleMessage);
    timer = setTimeout(() => cleanupAndResolve(true), Math.max(50, timeoutMs));

    document.body.appendChild(iframe);
    iframe.srcdoc = probedHtml;
  });
}

/**
 * Deterministic runtime repair pass for local/offline mode or fallback:
 * fixes unresolved navigation targets and guards failing inline scripts.
 */
export function applyDeterministicRuntimeRepair(params: {
  html: string;
  surface: SurfaceMode;
  errors: PreviewTelemetryEvent[];
  validSurfaces?: readonly SurfaceMode[];
}): { html: string; notes: string[] } {
  const { surface, errors, validSurfaces = VALID_SURFACES } = params;
  const validSet = new Set<string>(validSurfaces);
  const fallbackTarget: SurfaceMode = surface === 'dashboard' ? 'landing' : 'dashboard';
  const notes: string[] = [];
  let updated = params.html;

  // 1. Repair invalid data-route-surface attributes
  const fixedAttrs = updated.replace(
    /data-route-surface\s*=\s*(["'])([^"']*)\1/gi,
    (full, quote: string, target: string) => {
      const trimmed = target.trim();
      if (trimmed && validSet.has(trimmed)) return full;
      notes.push(`Repaired invalid data-route-surface="${target}" -> "${fallbackTarget}"`);
      return `data-route-surface=${quote}${fallbackTarget}${quote}`;
    }
  );
  updated = fixedAttrs;

  // 2. Repair invalid literal repostitch:navigate targets in inline scripts
  const fixedNavLiterals = updated.replace(
    /(type\s*:\s*['"]repostitch:navigate['"][^}]*?surface\s*:\s*)(['"])([^'"]+)\2/gi,
    (full, prefix: string, quote: string, target: string) => {
      if (validSet.has(target.trim())) return full;
      notes.push(`Repaired invalid repostitch:navigate target "${target}" -> "${fallbackTarget}"`);
      return `${prefix}${quote}${fallbackTarget}${quote}`;
    }
  );
  updated = fixedNavLiterals;

  // 3. Guard or neutralize failing inline scripts when JS errors were captured
  const hasJsErrors = errors.some(
    (e) =>
      e.kind === 'window.onerror' ||
      e.kind === 'unhandledrejection' ||
      e.kind === 'console.error'
  );
  if (hasJsErrors) {
    const blocks = extractHtmlTagBlocks(updated, 'script');
    for (const block of blocks) {
      if (
        /id\s*=\s*["']repostitch-(runtime-bridge|verification-probe)["']/i.test(block)
      ) {
        continue;
      }
      const openEnd = block.indexOf('>');
      const closeStart = block.lastIndexOf('</');
      if (openEnd === -1 || closeStart <= openEnd) continue;
      const openTag = block.slice(0, openEnd + 1);
      const code = block.slice(openEnd + 1, closeStart);
      if (!code.trim()) continue;

      let isSyntaxBroken = false;
      try {
        // eslint-disable-next-line no-new-func
        new Function(code);
      } catch {
        isSyntaxBroken = true;
      }

      if (isSyntaxBroken) {
        updated = updated.replace(
          block,
          `${openTag}\n/* Repaired syntax-broken script block */\n</script>`
        );
        notes.push('Removed syntax-broken inline <script> block during deterministic repair');
      } else if (/^\s*throw\s+new\s+\w*Error\b/m.test(code) || !code.includes('/* rs-guarded */')) {
        const sanitizedCode = code.replace(
          /^\s*throw\s+new\s+\w*Error\([^)]*\);?/gm,
          '/* guarded runtime throw */'
        );
        const guarded = `${openTag}\ntry {\n/* rs-guarded */\n${sanitizedCode}\n} catch (_rsErr) {}\n</script>`;
        updated = updated.replace(block, guarded);
        notes.push('Wrapped inline <script> block in deterministic runtime try/catch guard');
      }
    }
  }

  return { html: updated, notes };
}
