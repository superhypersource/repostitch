import http from 'node:http';
import { createRequestListener } from './app.mjs';
import { RepoStitchDb } from './db.mjs';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const db = new RepoStitchDb();
const listener = createRequestListener({ db });

const server = http.createServer((req, res) => {
  void listener(req, res);
});

server.listen(port, host, () => {
  console.log(`RepoStitch full-stack server listening on http://${host}:${port}`);
  console.log(`Database file: ${db.filePath}`);
});
