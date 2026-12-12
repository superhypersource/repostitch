import http from 'node:http';
import { createRequestListener } from './app.mjs';
import { RepoStitchDb, uid } from './db.mjs';

function resolveTimeoutMs(envValue, fallbackMs) {
  if (envValue !== undefined && envValue !== '') {
    const parsed = Number(envValue);
    if (Number.isFinite(parsed) && Math.floor(parsed) > 0) {
      return Math.floor(parsed);
    }
  }
  return fallbackMs;
}

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const db = new RepoStitchDb();
const sessionSweepIntervalMs = resolveTimeoutMs(
  process.env.REPOSTITCH_SESSION_SWEEP_INTERVAL_MS,
  15 * 60 * 1000
);
const sessionSweepTimer = setInterval(() => {
  db.pruneExpiredSessions();
}, sessionSweepIntervalMs);
sessionSweepTimer.unref();

const listener = createRequestListener({ db });

const server = http.createServer((req, res) => {
  listener(req, res).catch((err) => {
    console.error('[repostitch] Unhandled listener rejection:', err);
    if (!res.headersSent && !res.writableEnded && !res.destroyed) {
      const body = JSON.stringify({
        error: {
          code: 'internal_error',
          message: 'An unexpected error occurred.',
          request_id: uid('req'),
        },
      });
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(body);
    } else if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  });
});

const requestTimeout = resolveTimeoutMs(process.env.REPOSTITCH_REQUEST_TIMEOUT_MS, 30_000);
const headersTimeout = Math.min(
  resolveTimeoutMs(process.env.REPOSTITCH_HEADERS_TIMEOUT_MS, 15_000),
  requestTimeout
);
server.headersTimeout = headersTimeout;
server.requestTimeout = requestTimeout;
server.on('close', () => {
  clearInterval(sessionSweepTimer);
});

server.listen(port, host, () => {
  console.log(`RepoStitch full-stack server listening on http://${host}:${port}`);
  console.log(`Database file: ${db.filePath}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    db.flush();
  } catch (err) {
    console.error(`[repostitch] Failed to flush database on ${signal}:`, err);
  }
  server.close(() => {
    try {
      db.flush();
    } catch (err) {
      console.error(`[repostitch] Failed to flush database on ${signal} close:`, err);
    }
    process.exit(0);
  });
  const forceExitTimer = setTimeout(() => process.exit(0), 5_000);
  if (typeof forceExitTimer.unref === 'function') {
    forceExitTimer.unref();
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
