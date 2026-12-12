import http from 'node:http';
import { createRequestListener, startMaintenanceScheduler } from './app.mjs';
import { RepoStitchDb, uid } from './db.mjs';
import {
  attachServerErrorHandler,
  createHttpLifecycle,
  resolvePositiveTimeoutMs,
} from './lifecycle.mjs';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const db = new RepoStitchDb();

let lifecycle = null;
const listener = createRequestListener({
  db,
  isDraining: () => Boolean(lifecycle?.isDraining()),
});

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

const requestTimeout = resolvePositiveTimeoutMs(process.env.REPOSTITCH_REQUEST_TIMEOUT_MS, 30_000);
const headersTimeout = Math.min(
  resolvePositiveTimeoutMs(process.env.REPOSTITCH_HEADERS_TIMEOUT_MS, 15_000),
  requestTimeout
);
server.headersTimeout = headersTimeout;
server.requestTimeout = requestTimeout;

const scheduler = startMaintenanceScheduler(db);

lifecycle = createHttpLifecycle(server, {
  serviceName: 'repostitch',
  shutdownTimeoutMs: process.env.REPOSTITCH_SHUTDOWN_TIMEOUT_MS,
});

attachServerErrorHandler(server, {
  host,
  port,
  serviceName: 'repostitch',
  onError: () => {
    lifecycle.detachSignals();
    void scheduler.stop();
    process.exitCode = 1;
  },
});

server.listen(port, host, () => {
  console.log(`RepoStitch full-stack server listening on http://${host}:${port}`);
  console.log(`Database file: ${db.filePath}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    db.flush();
  } catch (err) {
    console.error(`[repostitch] Failed to flush database on ${signal}:`, err);
  }
  try {
    await Promise.all([lifecycle.shutdown(signal), scheduler.stop()]);
  } catch (err) {
    console.error('[repostitch] Error during graceful shutdown:', err);
  }
  try {
    db.flush();
  } catch (err) {
    console.error(`[repostitch] Failed to flush database on ${signal} close:`, err);
  }
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
