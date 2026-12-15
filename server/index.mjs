import http from 'node:http';
import { createRequestListener } from './app.mjs';
import { RepoStitchDb, uid } from './db.mjs';
import {
  attachServerErrorHandler,
  createHttpLifecycle,
  resolvePositiveTimeoutMs,
} from './lifecycle.mjs';
import { createWebhookDispatcher } from './webhookDispatcher.mjs';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const db = new RepoStitchDb();
const webhookDispatcher = createWebhookDispatcher();

let lifecycle = null;
const listener = createRequestListener({
  db,
  isDraining: () => Boolean(lifecycle?.isDraining()),
  webhookDispatcher,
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

lifecycle = createHttpLifecycle(server, {
  serviceName: 'repostitch',
  shutdownTimeoutMs: process.env.REPOSTITCH_SHUTDOWN_TIMEOUT_MS,
  onShutdownComplete: ({ remainingTimeoutMs } = {}) => {
    return webhookDispatcher
      .drain(remainingTimeoutMs)
      .catch((err) => {
        console.error('[repostitch] Failed to drain webhooks during shutdown:', err);
      })
      .then(() =>
        db.flush().catch((err) => {
          console.error('[repostitch] Failed to flush database during shutdown:', err);
        })
      )
      .finally(() => {
        process.exit(0);
      });
  },
});

attachServerErrorHandler(server, {
  host,
  port,
  serviceName: 'repostitch',
  onError: () => {
    lifecycle.detachSignals();
    process.exitCode = 1;
  },
});

lifecycle.attachSignals();

server.listen(port, host, () => {
  console.log(`RepoStitch full-stack server listening on http://${host}:${port}`);
  console.log(`Database file: ${db.filePath}`);
});
