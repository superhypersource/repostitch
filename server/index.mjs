import http from 'node:http';
import { createRequestListener, createServerLogger } from './app.mjs';
import { RepoStitchDb, uid } from './db.mjs';

function resolveTimeoutMs(envValue, fallbackMs) {
  if (envValue !== undefined && envValue !== '') {
    const parsed = Number(envValue);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }
  return fallbackMs;
}

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const logger = createServerLogger(process.env.REPOSTITCH_LOG_LEVEL);
const db = new RepoStitchDb();
const listener = createRequestListener({
  db,
  logger,
  allowedOrigins: process.env.REPOSTITCH_ALLOWED_ORIGINS,
});

const server = http.createServer((req, res) => {
  listener(req, res).catch((err) => {
    logger.error('[repostitch] Unhandled listener rejection:', err);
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

server.listen(port, host, () => {
  logger.info(`RepoStitch full-stack server listening on http://${host}:${port}`);
  logger.info(`Database file: ${db.filePath}`);
  logger.debug(`Log level: ${logger.level}`);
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
