/**
 * Local HTTP service lifecycle and error handling helpers for RepoStitch.
 * Zero external dependencies; uses Node.js built-ins only.
 */

export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;

export function resolvePositiveTimeoutMs(value, fallbackMs) {
  if (value !== undefined && value !== null && value !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallbackMs;
}

export function formatServerBindError(err, { host = '0.0.0.0', port, serviceName = 'repostitch' } = {}) {
  const target = port !== undefined ? `http://${host}:${port}` : host;
  if (err && typeof err === 'object') {
    if (err.code === 'EADDRINUSE') {
      return `[${serviceName}] Failed to bind ${target}: port is already in use (EADDRINUSE).`;
    }
    if (err.code === 'EACCES') {
      return `[${serviceName}] Failed to bind ${target}: permission denied (EACCES).`;
    }
    if (err.code === 'EADDRNOTAVAIL') {
      return `[${serviceName}] Failed to bind ${target}: address not available (EADDRNOTAVAIL).`;
    }
    if (typeof err.message === 'string' && err.message.length > 0) {
      return `[${serviceName}] Server error on ${target}: ${err.message}`;
    }
  }
  return `[${serviceName}] Server error on ${target}: ${String(err)}`;
}

/**
 * Attach a startup/runtime error listener to an HTTP server so bind errors like
 * EADDRINUSE emit a concise diagnostic to stderr and exit cleanly without a stack trace.
 *
 * @param {import('node:http').Server} server
 * @param {{
 *   host?: string;
 *   port?: number;
 *   serviceName?: string;
 *   stderr?: { write: (chunk: string) => unknown };
 *   onError?: (err: unknown, message: string) => void;
 * }} [options]
 */
export function attachServerErrorHandler(
  server,
  { host = '0.0.0.0', port, serviceName = 'repostitch', stderr = process.stderr, onError } = {}
) {
  const handleError = (err) => {
    const message = formatServerBindError(err, { host, port, serviceName });
    stderr.write(`${message}\n`);
    if (typeof onError === 'function') {
      onError(err, message);
    } else {
      process.exitCode = 1;
    }
  };

  server.on('error', handleError);
  return () => {
    server.off('error', handleError);
  };
}

/**
 * Create a bounded SIGINT/SIGTERM lifecycle controller for an HTTP server.
 * Flips draining state, stops accepting new connections, closes idle keep-alive
 * sockets, and enforces a fixed shutdown deadline before forcing socket teardown.
 */
export function createHttpLifecycle(server, options = {}) {
  const serviceName = options.serviceName || 'repostitch';
  const shutdownTimeoutMs = resolvePositiveTimeoutMs(
    options.shutdownTimeoutMs ?? process.env.REPOSTITCH_SHUTDOWN_TIMEOUT_MS,
    DEFAULT_SHUTDOWN_TIMEOUT_MS
  );
  const signals = options.signals || ['SIGINT', 'SIGTERM'];
  const processRef = options.processRef || process;
  const stderr = options.stderr || process.stderr;
  const onShutdownComplete = options.onShutdownComplete;

  let draining = false;
  let shutdownPromise = null;
  const signalHandlers = new Map();

  function isDraining() {
    return draining;
  }

  function detachSignals() {
    for (const [signal, handler] of signalHandlers.entries()) {
      processRef.off(signal, handler);
    }
    signalHandlers.clear();
  }

  function shutdown(reason = 'shutdown') {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    draining = true;
    detachSignals();
    stderr.write(`[${serviceName}] Received ${reason}; draining connections (timeout: ${shutdownTimeoutMs}ms)...\n`);

    shutdownPromise = new Promise((resolve) => {
      let settled = false;
      let forced = false;

      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err && err.code !== 'ERR_SERVER_NOT_RUNNING') {
          stderr.write(`[${serviceName}] Error during server close: ${err.message || String(err)}\n`);
        }
        const result = { reason, forced, error: err || null };
        if (typeof onShutdownComplete === 'function') {
          onShutdownComplete(result);
        }
        resolve(result);
      };

      const timer = setTimeout(() => {
        forced = true;
        stderr.write(
          `[${serviceName}] Shutdown deadline (${shutdownTimeoutMs}ms) reached; forcing remaining connections closed.\n`
        );
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        finish(null);
      }, shutdownTimeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }

      if (!server.listening) {
        finish(null);
        return;
      }

      server.close((err) => {
        finish(err || null);
      });

      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    });

    return shutdownPromise;
  }

  function attachSignals() {
    if (signalHandlers.size > 0) {
      return detachSignals;
    }
    for (const signal of signals) {
      const handler = () => {
        void shutdown(signal);
      };
      signalHandlers.set(signal, handler);
      processRef.on(signal, handler);
    }
    return detachSignals;
  }

  return {
    isDraining,
    shutdown,
    attachSignals,
    detachSignals,
    shutdownTimeoutMs,
  };
}
