import http from 'node:http';
import { createRequestListener } from './app.mjs';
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
const db = new RepoStitchDb();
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

server.listen(port, host, () => {
  console.log(`RepoStitch full-stack server listening on http://${host}:${port}`);
  console.log(`Database file: ${db.filePath}`);
});

const shutdown = () => {
  void listener.sandboxManager?.disposeAll().finally(() => {
    server.close(() => process.exit(0));
  });
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
