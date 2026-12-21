import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MCP_PROTOCOL_VERSION,
  REPOSTITCH_MCP_TOOLS,
  handleMcpMessage,
  startMcpStdioServer,
} from './repostitch-mcp.mjs';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('repostitch MCP 2025-03-26 stdio server', () => {
  it('supports initialize (2025-03-26, tools+logging), ping, tools/list, and -32602 on unknown tools', async () => {
    expect(MCP_PROTOCOL_VERSION).toBe('2025-03-26');

    const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(init?.result?.protocolVersion).toBe('2025-03-26');
    expect(init?.result?.capabilities?.tools).toBeDefined();
    expect(init?.result?.capabilities?.logging).toBeDefined();

    const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' });
    expect(ping).toEqual({ jsonrpc: '2.0', id: 2, result: {} });

    const list = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    const names = list?.result?.tools?.map((t: { name: string }) => t.name) ?? [];
    expect(names).toEqual(
      expect.arrayContaining([
        'repostitch_status',
        'repostitch_whoami',
        'repostitch_projects_list',
        'repostitch_projects_create',
        'repostitch_stitch',
        'repostitch_export',
      ])
    );
    expect(REPOSTITCH_MCP_TOOLS.length).toBe(6);

    const unknown = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'repostitch_unknown', arguments: {} },
    });
    expect(unknown?.error?.code).toBe(-32602);
  });

  it('executes whoami, projects_list, projects_create, stitch, and export with progress notifications', async () => {
    const zip = new JSZip();
    zip.file('README.md', '# Stitched App\n');
    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

    const server = http.createServer((req, res) => {
      if (req.url === '/api/v1/auth/me' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ kind: 'token', user: { email: 'agent@superhypersource.dev' } }));
        return;
      }
      if (req.url === '/api/v1/projects' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'proj-1', name: 'Demo', repoSlugs: ['a/b'] }] }));
        return;
      }
      if (req.url === '/api/v1/projects' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: { id: 'proj-2', slug: 'mcp-stitch', repoSlugs: ['a/b'], presetId: 'framer' },
          })
        );
        return;
      }
      if (req.url === '/api/v1/projects/proj-2/stitch' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'build-9', status: 'ready' }));
        return;
      }
      if (req.url === '/api/v1/builds/build-9/export' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(zipBuffer);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Not found' } }));
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const apiUrl = `http://127.0.0.1:${port}`;
    const outDir = path.join(createTempDir('repostitch-mcp-out-'), 'exported');

    try {
      const notifications: Array<{ method?: string; params?: Record<string, unknown> }> = [];

      const whoamiRes = await handleMcpMessage(
        {
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: {
            name: 'repostitch_whoami',
            arguments: { apiUrl, token: 'test-token' },
            _meta: { progressToken: 'who-1' },
          },
        },
        { sendNotification: (frame: { method?: string; params?: Record<string, unknown> }) => notifications.push(frame) }
      );
      expect(whoamiRes?.result?.isError).toBe(false);
      expect(JSON.parse(whoamiRes?.result?.content[0].text).user.email).toBe('agent@superhypersource.dev');
      expect(notifications.some((n) => n.method === 'notifications/progress' && n.params?.progressToken === 'who-1')).toBe(
        true
      );

      const listRes = await handleMcpMessage({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'repostitch_projects_list', arguments: { apiUrl } },
      });
      expect(JSON.parse(listRes?.result?.content[0].text).data).toHaveLength(1);

      const stitchRes = await handleMcpMessage({
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: {
          name: 'repostitch_stitch',
          arguments: { apiUrl, name: 'MCP Test', repos: ['a/b'], outDir },
        },
      });
      expect(stitchRes?.result?.isError).toBe(false);
      expect(fs.readFileSync(path.join(outDir, 'README.md'), 'utf8')).toBe('# Stitched App\n');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('aborts in-flight requests on notifications/cancelled without blocking stdin', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let raw = '';
    output.setEncoding('utf8');
    output.on('data', (chunk) => {
      raw += chunk;
    });

    let aborted = false;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const done = startMcpStdioServer({
      input,
      output,
      requestFn: (_apiUrl: string, _token: string, _reqPath: string, opts: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          markStarted();
          const onAbort = () => {
            aborted = true;
            const err = new Error('Cancelled');
            err.name = 'AbortError';
            reject(err);
          };
          if (opts.signal?.aborted) {
            onAbort();
            return;
          }
          opts.signal?.addEventListener('abort', onAbort, { once: true });
        }),
    });

    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'repostitch_whoami', arguments: {} },
      })}\n`
    );
    await started;
    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/cancelled',
        params: { requestId: 99, reason: 'client_cancelled' },
      })}\n`
    );
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 100, method: 'ping' })}\n`);
    input.end();

    await done;

    const frames = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    expect(aborted).toBe(true);
    expect(frames.find((f) => f.id === 99)).toBeUndefined();
    expect(frames.find((f) => f.id === 100)?.result).toEqual({});
  });

  it('launches via `repostitch mcp` CLI subcommand over stdio', async () => {
    const cliPath = path.resolve(import.meta.dirname, 'repostitch.mjs');
    const child = spawn(process.execPath, [cliPath, 'mcp'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' })}\n`);
    child.stdin.end();

    const exitCode = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code));
    });

    expect(exitCode).toBe(0);
    expect(stderr).toBe('');
    const frames = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    expect(frames[0].result.protocolVersion).toBe('2025-03-26');
    expect(frames[1].result).toEqual({});
  });

  it('executes deterministic repostitch_status with progress events and enforces _meta.mesh deadlineMs', async () => {
    const notifications: Array<{ method?: string; params?: Record<string, unknown> }> = [];
    const statusRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 201,
        method: 'tools/call',
        params: {
          name: 'repostitch_status',
          arguments: {},
          _meta: {
            progressToken: 'status-1',
            mesh: {
              traceId: 'trace-rs-1',
              hopCount: 1,
              maxHops: 12,
              depth: 1,
              maxDepth: 4,
              deadlineMs: Date.now() + 5_000,
              visitedEdges: ['super-cli:super_mesh_run'],
            },
          },
        },
      },
      { sendNotification: (frame: { method?: string; params?: Record<string, unknown> }) => notifications.push(frame) }
    );
    expect(statusRes?.result?.isError).toBe(false);
    const parsed = JSON.parse(statusRes?.result?.content[0].text);
    expect(parsed.ok).toBe(true);
    expect(parsed.traceId).toBe('trace-rs-1');
    expect(
      notifications.filter(
        (n) => n.method === 'notifications/progress' && n.params?.progressToken === 'status-1'
      ).length
    ).toBeGreaterThanOrEqual(2);

    let called = false;
    const expiredRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 202,
        method: 'tools/call',
        params: {
          name: 'repostitch_whoami',
          arguments: {},
          _meta: {
            mesh: {
              traceId: 'trace-rs-expired',
              hopCount: 1,
              maxHops: 12,
              depth: 1,
              maxDepth: 4,
              deadlineMs: Date.now() - 1_000,
              visitedEdges: ['super-cli:super_mesh_run'],
            },
          },
        },
      },
      {
        requestFn: async () => {
          called = true;
          return {};
        },
      }
    );
    expect(called).toBe(false);
    expect(expiredRes?.result?.isError).toBe(true);
    const expiredPayload = JSON.parse(expiredRes?.result?.content[0].text);
    expect(expiredPayload.code).toBe('DEADLINE_EXCEEDED');
    expect(expiredPayload.traceId).toBe('trace-rs-expired');
  });
});
