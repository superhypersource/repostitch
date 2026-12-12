export interface FetchResilienceOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryNonIdempotent?: boolean;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 5_000;
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function readEnvTimeoutMs(): number | undefined {
  const maybeProcess = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process;
  const raw = maybeProcess?.env?.REPOSTITCH_HTTP_TIMEOUT_MS;
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : undefined;
}

function resolveTimeoutMs(explicit?: number): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return Math.floor(explicit);
  }
  return readEnvTimeoutMs() ?? DEFAULT_TIMEOUT_MS;
}

function isTransientStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  return name === 'AbortError' || name === 'TimeoutError';
}

export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  maxDelayMs: number,
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1000), maxDelayMs);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    return Math.min(Math.max(0, delta), maxDelayMs);
  }

  return null;
}

function combineSignals(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }

  if (typeof AbortSignal.any === 'function') {
    return { signal: AbortSignal.any([callerSignal, timeoutSignal]), cleanup: () => {} };
  }

  const controller = new AbortController();
  if (callerSignal.aborted) {
    controller.abort(callerSignal.reason);
    return { signal: controller.signal, cleanup: () => {} };
  }
  if (timeoutSignal.aborted) {
    controller.abort(timeoutSignal.reason);
    return { signal: controller.signal, cleanup: () => {} };
  }

  const onCallerAbort = () => controller.abort(callerSignal.reason);
  const onTimeoutAbort = () => controller.abort(timeoutSignal.reason);
  callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  timeoutSignal.addEventListener('abort', onTimeoutAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      callerSignal.removeEventListener('abort', onCallerAbort);
      timeoutSignal.removeEventListener('abort', onTimeoutAbort);
    },
  };
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  randomFn: () => number,
  retryAfterHeader?: string | null,
): number {
  const retryAfter = parseRetryAfterMs(retryAfterHeader, maxDelayMs);
  if (retryAfter !== null) {
    return retryAfter;
  }
  const expCap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  return Math.floor(randomFn() * expCap);
}

/**
 * Resilient fetch wrapper with per-request AbortSignal.timeout (composed with caller signals
 * via AbortSignal.any) and bounded exponential backoff with full jitter + Retry-After support.
 * Only idempotent methods retry by default; non-idempotent POST/PUT writes require explicit opt-in.
 */
export async function fetchWithResilience(
  input: string | URL | Request,
  init: RequestInit = {},
  options: FetchResilienceOptions = {},
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = resolveTimeoutMs(options.timeoutMs);
  const method = (init.method ?? 'GET').toUpperCase();
  const canRetryMethod = options.retryNonIdempotent === true || IDEMPOTENT_METHODS.has(method);
  const maxRetries = canRetryMethod ? Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES) : 0;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const sleepFn = options.sleep ?? defaultSleep;
  const randomFn = options.random ?? Math.random;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (init.signal?.aborted) {
      throw init.signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const { signal, cleanup } = combineSignals(init.signal, timeoutMs);
    try {
      const res = await fetchImpl(input, {
        ...init,
        signal,
      });

      const status = typeof res.status === 'number' ? res.status : res.ok ? 200 : 0;
      if (attempt < maxRetries && isTransientStatus(status)) {
        const retryAfter = res.headers?.get?.('retry-after');
        void res.body?.cancel?.().catch(() => {});
        const delayMs = computeBackoffDelayMs(
          attempt,
          baseDelayMs,
          maxDelayMs,
          randomFn,
          retryAfter,
        );
        await sleepFn(delayMs, init.signal ?? undefined);
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (init.signal?.aborted || isAbortLikeError(err) || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs, randomFn);
      await sleepFn(delayMs, init.signal ?? undefined);
    } finally {
      cleanup();
    }
  }

  throw lastError;
}
