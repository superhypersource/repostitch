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
        'repostitch_whoami',
        'repostitch_projects_list',
        'repostitch_projects_create',
        'repostitch_stitch',
        'repostitch_export',
      ])
    );
    expect(REPOSTITCH_MCP_TOOLS.length).toBe(5);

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
    const workspaceRoot = createTempDir('repostitch-mcp-out-');
    const outDir = path.join(workspaceRoot, 'exported');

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

      const listRes = await handleMcpMessage(
        {
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: { name: 'repostitch_projects_list', arguments: { apiUrl } },
        },
        { defaults: { apiUrl, workspaceRoot } }
      );
      expect(JSON.parse(listRes?.result?.content[0].text).data).toHaveLength(1);

      const stitchRes = await handleMcpMessage(
        {
          jsonrpc: '2.0',
          id: 12,
          method: 'tools/call',
          params: {
            name: 'repostitch_stitch',
            arguments: { apiUrl, name: 'MCP Test', repos: ['a/b'], outDir },
          },
        },
        { defaults: { apiUrl, workspaceRoot } }
      );
      expect(stitchRes?.result?.isError).toBe(false);
      const stitchPayload = JSON.parse(stitchRes?.result?.content[0].text);
      expect(stitchPayload.manifest).toEqual({
        fileCount: 1,
        totalBytes: Buffer.byteLength('# Stitched App\n'),
        files: ['README.md'],
      });
      expect(fs.readFileSync(path.join(outDir, 'README.md'), 'utf8')).toBe('# Stitched App\n');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('exposes MCP 2025-03-26 annotations on all five tools and validates new parameters strictly', async () => {
    const list = await handleMcpMessage({ jsonrpc: '2.0', id: 20, method: 'tools/list' });
    const tools = list?.result?.tools as Array<{
      name: string;
      annotations?: Record<string, boolean>;
      inputSchema: { properties: Record<string, { type: string }>; additionalProperties: boolean };
    }>;

    expect(tools).toHaveLength(5);
    for (const tool of tools) {
      expect(tool.annotations).toBeDefined();
      expect(typeof tool.annotations?.readOnlyHint).toBe('boolean');
      expect(typeof tool.annotations?.destructiveHint).toBe('boolean');
      expect(typeof tool.annotations?.idempotentHint).toBe('boolean');
      expect(typeof tool.annotations?.openWorldHint).toBe('boolean');
      expect(tool.inputSchema.additionalProperties).toBe(false);
    }

    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(byName.get('repostitch_whoami')?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get('repostitch_projects_list')?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get('repostitch_projects_create')?.annotations?.readOnlyHint).toBe(false);
    expect(byName.get('repostitch_stitch')?.annotations?.destructiveHint).toBe(true);
    expect(byName.get('repostitch_export')?.annotations?.destructiveHint).toBe(true);

    for (const mutating of ['repostitch_projects_create', 'repostitch_stitch', 'repostitch_export']) {
      const props = byName.get(mutating)?.inputSchema.properties;
      expect(props?.dryRun?.type).toBe('boolean');
      expect(props?.confirm?.type).toBe('string');
      expect(props?.allowOverwrite?.type).toBe('boolean');
    }

    const unexpectedArg = await handleMcpMessage({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: { name: 'repostitch_export', arguments: { buildId: 'b1', bogus: true } },
    });
    expect(unexpectedArg?.error?.code).toBe(-32602);
  });

  it('binds stored Bearer tokens to the configured API origin and blocks mismatched apiUrl with zero HTTP requests', async () => {
    let requestsIssued = 0;
    const seenTokens: string[] = [];
    const spyRequest = async (_apiUrl: string, token: string) => {
      requestsIssued += 1;
      seenTokens.push(token);
      return { ok: true };
    };

    // Mismatched origin with defaults.token -> fails with origin mismatch and zero requests
    const mismatchRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 30,
        method: 'tools/call',
        params: {
          name: 'repostitch_whoami',
          arguments: { apiUrl: 'https://untrusted.example.com' },
        },
      },
      {
        requestFn: spyRequest,
        defaults: { apiUrl: 'https://api.repostitch.dev', token: 'stored-tok' },
      }
    );
    expect(mismatchRes?.result?.isError).toBe(true);
    expect(JSON.parse(mismatchRes?.result?.content[0].text).error).toMatch(/origin mismatch/i);
    expect(requestsIssued).toBe(0);

    // Mismatched origin with config.token -> fails with zero requests
    const configMismatch = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: {
          name: 'repostitch_projects_list',
          arguments: { apiUrl: 'https://other.example.com' },
        },
      },
      {
        requestFn: spyRequest,
        defaults: {
          config: { api_url: 'https://api.repostitch.dev', token: 'cfg-tok' },
        },
      }
    );
    expect(configMismatch?.result?.isError).toBe(true);
    expect(JSON.parse(configMismatch?.result?.content[0].text).error).toMatch(/origin mismatch/i);
    expect(requestsIssued).toBe(0);

    // Matching origin attaches stored token
    const matchedRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 32,
        method: 'tools/call',
        params: {
          name: 'repostitch_whoami',
          arguments: { apiUrl: 'https://api.repostitch.dev/' },
        },
      },
      {
        requestFn: spyRequest,
        defaults: { apiUrl: 'https://api.repostitch.dev', token: 'stored-tok' },
      }
    );
    expect(matchedRes?.result?.isError).toBe(false);
    expect(requestsIssued).toBe(1);
    expect(seenTokens).toEqual(['stored-tok']);

    // Explicit token on allowlisted https URL uses explicit token, never stored token
    const explicitRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 33,
        method: 'tools/call',
        params: {
          name: 'repostitch_whoami',
          arguments: { apiUrl: 'https://staging.repostitch.dev', token: 'explicit-tok' },
        },
      },
      {
        requestFn: spyRequest,
        defaults: { apiUrl: 'https://api.repostitch.dev', token: 'stored-tok' },
      }
    );
    expect(explicitRes?.result?.isError).toBe(false);
    expect(seenTokens).toEqual(['stored-tok', 'explicit-tok']);
  });

  it('supports dryRun previews, confirmation tokens, workspace containment, symlink rejection, and overwrite gating', async () => {
    const workspaceRoot = createTempDir('repostitch-mcp-guard-ws-');
    const outsideDir = createTempDir('repostitch-mcp-guard-outside-');
    const targetDir = path.join(workspaceRoot, 'out-app');
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'README.md'), 'old');

    const symlinkOut = path.join(workspaceRoot, 'symlink-out');
    fs.symlinkSync(outsideDir, symlinkOut);

    const zip = new JSZip();
    zip.file('README.md', '# New Export\n');
    zip.file('src/app.ts', 'export const app = 1;\n');
    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

    let httpCalls = 0;
    const mockRequest = async (_apiUrl: string, _token: string, reqPath: string) => {
      httpCalls += 1;
      if (reqPath === '/api/v1/projects') {
        return { data: { id: 'proj-9', slug: 'demo', repoSlugs: ['a/b'], presetId: 'framer' } };
      }
      if (reqPath === '/api/v1/builds/build-1/export') {
        return zipBuffer;
      }
      return { id: 'build-1' };
    };

    const defaults = { apiUrl: 'http://127.0.0.1:8787', workspaceRoot };

    // 1. dryRun on repostitch_projects_create issues zero HTTP requests
    const createPreview = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 40,
        method: 'tools/call',
        params: {
          name: 'repostitch_projects_create',
          arguments: { name: 'Preview Proj', repos: ['a/b'], dryRun: true },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(createPreview?.result?.isError).toBe(false);
    const createPreviewData = JSON.parse(createPreview?.result?.content[0].text);
    expect(createPreviewData.dryRun).toBe(true);
    expect(createPreviewData.confirmationToken).toMatch(/^confirm-[0-9a-f]{16}$/);
    expect(httpCalls).toBe(0);

    // 2. dryRun on repostitch_export reports resolved outDir, conflictCount, and confirmationToken
    const exportPreview = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 41,
        method: 'tools/call',
        params: {
          name: 'repostitch_export',
          arguments: { buildId: 'build-1', outDir: './out-app', allowOverwrite: true, dryRun: true },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(exportPreview?.result?.isError).toBe(false);
    const exportPreviewData = JSON.parse(exportPreview?.result?.content[0].text);
    expect(exportPreviewData.dryRun).toBe(true);
    expect(exportPreviewData.conflictCount).toBe(1);
    expect(exportPreviewData.outDir).toBe(fs.realpathSync(targetDir));
    expect(httpCalls).toBe(0);

    // 3. Mismatched confirm token is rejected with zero HTTP requests
    const badConfirm = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 42,
        method: 'tools/call',
        params: {
          name: 'repostitch_export',
          arguments: {
            buildId: 'build-1',
            outDir: './out-app',
            allowOverwrite: true,
            confirm: 'confirm-0000000000000000',
          },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(badConfirm?.result?.isError).toBe(true);
    expect(JSON.parse(badConfirm?.result?.content[0].text).error).toMatch(/invalid confirmation token/i);
    expect(httpCalls).toBe(0);

    // 4. outDir outside workspace root fails before any HTTP call or filesystem write
    const outsideExport = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 43,
        method: 'tools/call',
        params: {
          name: 'repostitch_export',
          arguments: { buildId: 'build-1', outDir: path.join(outsideDir, 'escaped') },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(outsideExport?.result?.isError).toBe(true);
    expect(JSON.parse(outsideExport?.result?.content[0].text).error).toMatch(/escapes workspace root/i);
    expect(httpCalls).toBe(0);
    expect(fs.existsSync(path.join(outsideDir, 'escaped'))).toBe(false);

    // 5. Symlinked outDir fails before any HTTP call or filesystem write
    const symlinkStitch = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 44,
        method: 'tools/call',
        params: {
          name: 'repostitch_stitch',
          arguments: { name: 'Symlink Test', outDir: symlinkOut },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(symlinkStitch?.result?.isError).toBe(true);
    expect(JSON.parse(symlinkStitch?.result?.content[0].text).error).toMatch(/symbolic link/i);
    expect(httpCalls).toBe(0);

    // 6. Export without allowOverwrite fails on existing file without modifying disk
    const conflictExport = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 45,
        method: 'tools/call',
        params: {
          name: 'repostitch_export',
          arguments: { buildId: 'build-1', outDir: './out-app' },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(conflictExport?.result?.isError).toBe(true);
    expect(JSON.parse(conflictExport?.result?.content[0].text).error).toMatch(/refusing to overwrite/i);
    expect(fs.readFileSync(path.join(targetDir, 'README.md'), 'utf8')).toBe('old');
    expect(fs.existsSync(path.join(targetDir, 'src', 'app.ts'))).toBe(false);

    // 7. Real call with matching confirm token and allowOverwrite: true succeeds and returns manifest
    const realExport = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 46,
        method: 'tools/call',
        params: {
          name: 'repostitch_export',
          arguments: {
            buildId: 'build-1',
            outDir: './out-app',
            allowOverwrite: true,
            confirm: exportPreviewData.confirmationToken,
          },
        },
      },
      { requestFn: mockRequest, defaults }
    );
    expect(realExport?.result?.isError).toBe(false);
    const realPayload = JSON.parse(realExport?.result?.content[0].text);
    expect(realPayload.manifest).toEqual({
      fileCount: 2,
      totalBytes: Buffer.byteLength('# New Export\n') + Buffer.byteLength('export const app = 1;\n'),
      files: ['README.md', 'src/app.ts'],
    });
    expect(fs.readFileSync(path.join(targetDir, 'README.md'), 'utf8')).toBe('# New Export\n');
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
});
