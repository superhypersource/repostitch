/**
 * Bounded-concurrency in-process background webhook dispatcher.
 * Zero external dependencies; uses Node.js built-ins only.
 */

export const DEFAULT_WEBHOOK_CONCURRENCY = 5;
export const DEFAULT_WEBHOOK_MAX_PENDING = 100;

export function resolvePositiveInt(value, fallback) {
  if (value !== undefined && value !== null && value !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

export function resolveNonNegativeInt(value, fallback) {
  if (value !== undefined && value !== null && value !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.floor(parsed);
    }
  }
  return fallback;
}

/**
 * Create a bounded-concurrency background dispatcher with FIFO drop-oldest
 * backpressure and bounded shutdown draining.
 */
export function createWebhookDispatcher(options = {}) {
  const concurrency = resolvePositiveInt(
    options.concurrency ?? process.env.REPOSTITCH_WEBHOOK_CONCURRENCY,
    DEFAULT_WEBHOOK_CONCURRENCY
  );
  const maxPending = resolveNonNegativeInt(
    options.maxPending ?? process.env.REPOSTITCH_WEBHOOK_MAX_PENDING,
    DEFAULT_WEBHOOK_MAX_PENDING
  );
  const onError =
    typeof options.onError === 'function'
      ? options.onError
      : (err) => {
          console.error('[repostitch] Unhandled webhook dispatcher error:', err);
        };

  let inFlight = 0;
  let droppedCount = 0;
  const queue = [];
  const drainWaiters = new Set();

  function notifyIdleIfDone() {
    if (inFlight !== 0 || queue.length !== 0) {
      return;
    }
    for (const waiter of Array.from(drainWaiters)) {
      drainWaiters.delete(waiter);
      waiter.resolveIdle();
    }
  }

  function invokeOnDrop(entry) {
    droppedCount += 1;
    let dropResult = { status: 'dropped', reason: 'Webhook delivery queue capacity exceeded.' };
    if (typeof entry.onDrop === 'function') {
      try {
        const custom = entry.onDrop();
        if (custom !== undefined) {
          dropResult = custom;
        }
      } catch (err) {
        onError(err);
      }
    }
    entry.resolve(dropResult);
  }

  async function runEntry(entry) {
    try {
      const value = await entry.taskFn();
      entry.resolve(value);
    } catch (err) {
      onError(err);
      entry.resolve({
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        errorName: err instanceof Error ? err.name : 'Error',
      });
    } finally {
      inFlight -= 1;
      pump();
      notifyIdleIfDone();
    }
  }

  function pump() {
    while (inFlight < concurrency && queue.length > 0) {
      const next = queue.shift();
      inFlight += 1;
      void runEntry(next);
    }
  }

  function enqueue(taskFn, { onDrop } = {}) {
    return new Promise((resolve) => {
      const entry = { taskFn, onDrop, resolve };

      if (inFlight < concurrency) {
        inFlight += 1;
        void runEntry(entry);
        return;
      }

      if (maxPending === 0) {
        invokeOnDrop(entry);
        notifyIdleIfDone();
        return;
      }

      while (queue.length >= maxPending) {
        const oldest = queue.shift();
        if (oldest) {
          invokeOnDrop(oldest);
        }
      }

      queue.push(entry);
    });
  }

  function drain(timeoutMs = 5_000) {
    if (inFlight === 0 && queue.length === 0) {
      return Promise.resolve({ drained: true, inFlight: 0, pending: 0 });
    }

    const boundedTimeout = Number.isFinite(Number(timeoutMs)) ? Math.max(0, Math.floor(Number(timeoutMs))) : 0;
    if (boundedTimeout === 0) {
      return Promise.resolve({ drained: false, inFlight, pending: queue.length });
    }

    return new Promise((resolve) => {
      let settled = false;
      const waiter = {
        resolveIdle() {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ drained: true, inFlight: 0, pending: 0 });
        },
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        drainWaiters.delete(waiter);
        resolve({ drained: false, inFlight, pending: queue.length });
      }, boundedTimeout);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }

      drainWaiters.add(waiter);
    });
  }

  function getStats() {
    return {
      concurrency,
      maxPending,
      inFlight,
      pending: queue.length,
      dropped: droppedCount,
    };
  }

  return {
    enqueue,
    drain,
    getStats,
    concurrency,
    maxPending,
  };
}
