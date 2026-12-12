import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RepoStitchDb } from './db.mjs';
import {
  REPOSTITCH_MCP_TOOLS,
  createMcpContext,
  handleMcpMessage,
} from './mcp.mjs';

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

function createMockFetch() {
  const files: Record<string, Record<string, string>> = {
    'shadcn-ui/ui': {
      'package.json': JSON.stringify({
        name: 'shadcn-ui',
        dependencies: { react: '^18.3.1', tailwindcss: '^3.4.0' },
      }),
      'README.md': '# shadcn/ui\n\nAccessible UI components.',
      'src/components/Card.tsx': 'export function Card() { return <div />; }\n',
    },
    'acme/api-service': {
      'pyproject.toml': '[project]\nname = "api-service"\ndependencies = ["fastapi"]\n',
      'README.md': '# API Service\n\nFastAPI backend.',
      'api/health.py': 'def health(): return {"ok": True}\n',
    },
  };

  return async (input: string | URL) => {
    const url = String(input);
    const repoMatch = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/?]+)$/);
    if (repoMatch) {
      const key = `${repoMatch[1]}/${repoMatch[2]}`;
      if (!files[key]) return new Response('Not Found', { status: 404 });
      return new Response(
        JSON.stringify({
          full_name: key,
          default_branch: 'main',
          language: key.includes('api') ? 'Python' : 'TypeScript',
          description: `Mock repository ${key}`,
          stargazers_count: 500,
          html_url: `https://github.com/${key}`,
          license: { spdx_id: 'MIT' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const treeMatch = url.match(
      /^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/git\/trees\/([^?]+)\?recursive=1$/
    );
    if (treeMatch) {
      const key = `${treeMatch[1]}/${treeMatch[2]}`;
      const repoFiles = files[key];
      if (!repoFiles) return new Response('Not Found', { status: 404 });
      return new Response(
        JSON.stringify({
          tree: Object.entries(repoFiles).map(([filePath, content]) => ({
            path: filePath,
            type: 'blob',
            size: Buffer.byteLength(content, 'utf8'),
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const contentMatch = url.match(
      /^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/contents\/(.+)\?ref=/
    );
    if (contentMatch) {
      const key = `${contentMatch[1]}/${contentMatch[2]}`;
      const filePath = contentMatch[3]
        .split('/')
        .map((s) => decodeURIComponent(s))
        .join('/');
      const content = files[key]?.[filePath];
      if (content === undefined) return new Response('Not Found', { status: 404 });
      return new Response(content, { status: 200 });
    }

    return new Response('Not Found', { status: 404 });
  };
}

describe('RepoStitch native stdio MCP server', () => {
  it('handles initialize, ping, notifications, tools/list, and strict JSON-RPC errors', async () => {
    const ctx = createMcpContext({
      mode: 'local',
      db: new RepoStitchDb({ inMemory: true }),
      fetchImpl: createMockFetch(),
    });

    const init = await handleMcpMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      ctx
    );
    expect(init?.result?.serverInfo?.name).toBe('repostitch');
    expect(init?.result?.capabilities?.tools).toEqual({});

    const notif = await handleMcpMessage(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      ctx
    );
    expect(notif).toBeNull();

    const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }, ctx);
    expect(ping?.result).toEqual({});

    const list = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, ctx);
    const toolNames = list?.result?.tools.map((t: { name: string }) => t.name);
    expect(toolNames).toEqual(REPOSTITCH_MCP_TOOLS.map((t) => t.name));
    expect(toolNames).toContain('repostitch_list_projects');
    expect(toolNames).toContain('repostitch_create_project');
    expect(toolNames).toContain('repostitch_analyze_repos');
    expect(toolNames).toContain('repostitch_stitch');
    expect(toolNames).toContain('repostitch_export_build');

    // Unknown method
    const unknownMethod = await handleMcpMessage(
      { jsonrpc: '2.0', id: 4, method: 'unknown/method' },
      ctx
    );
    expect(unknownMethod?.error?.code).toBe(-32601);

    // Strict schema validation rejects extra properties & missing required fields
    const extraProp = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'repostitch_list_projects', arguments: { unexpected: true } },
      },
      ctx
    );
    expect(extraProp?.error?.code).toBe(-32602);

    const missingRequired = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'repostitch_create_project', arguments: {} },
      },
      ctx
    );
    expect(missingRequired?.error?.code).toBe(-32602);

    const invalidPreset = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'repostitch_stitch',
          arguments: { repos: ['shadcn/ui'], preset: 'not-a-preset' },
        },
      },
      ctx
    );
    expect(invalidPreset?.error?.code).toBe(-32602);
  });

  it('executes create, list, analyze, stitch, and export tools end-to-end with mocked repos', async () => {
    const outDir = createTempDir('repostitch-mcp-out-');
    const exportDir = createTempDir('repostitch-mcp-export-');
    const ctx = createMcpContext({
      mode: 'local',
      db: new RepoStitchDb({ inMemory: true }),
      fetchImpl: createMockFetch(),
      cwd: outDir,
    });

    const createRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'repostitch_create_project',
          arguments: {
            name: 'MCP Composed App',
            repos: ['shadcn/ui', 'acme/api-service'],
            preset: 'obsidian',
          },
        },
      },
      ctx
    );
    expect(createRes?.result?.isError).toBe(false);
    const createdPayload = JSON.parse(createRes?.result?.content[0].text);
    expect(createdPayload.ok).toBe(true);
    const projectId = createdPayload.project.id;

    const listRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'repostitch_list_projects', arguments: {} },
      },
      ctx
    );
    const listPayload = JSON.parse(listRes?.result?.content[0].text);
    expect(listPayload.projects.some((p: { id: string }) => p.id === projectId)).toBe(true);

    const analyzeRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: {
          name: 'repostitch_analyze_repos',
          arguments: { repos: ['shadcn/ui', 'acme/api-service'] },
        },
      },
      ctx
    );
    const analyzePayload = JSON.parse(analyzeRes?.result?.content[0].text);
    expect(analyzePayload.ok).toBe(true);
    expect(analyzePayload.repos).toHaveLength(2);
    expect(analyzePayload.possibilities.length).toBeGreaterThan(0);

    const stitchRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'repostitch_stitch',
          arguments: {
            projectId,
            outDir,
          },
        },
      },
      ctx
    );
    expect(stitchRes?.result?.isError).toBe(false);
    const stitchPayload = JSON.parse(stitchRes?.result?.content[0].text);
    expect(stitchPayload.build.status).toBe('ready');
    expect(stitchPayload.filePaths).toContain('repos/shadcn-ui-ui/src/components/Card.tsx');
    expect(stitchPayload.filePaths).toContain('repos/acme-api-service/api/health.py');
    expect(stitchPayload.filePaths).toContain('Dockerfile');
    expect(fs.existsSync(path.join(outDir, 'repos/shadcn-ui-ui/src/components/Card.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'repostitch.manifest.json'))).toBe(true);

    const exportRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: {
          name: 'repostitch_export_build',
          arguments: {
            buildId: stitchPayload.build.id,
            outDir: exportDir,
            includeBase64: true,
          },
        },
      },
      ctx
    );
    expect(exportRes?.result?.isError).toBe(false);
    const exportPayload = JSON.parse(exportRes?.result?.content[0].text);
    expect(exportPayload.zipBytes).toBeGreaterThan(100);
    expect(typeof exportPayload.zipBase64).toBe('string');
    expect(fs.existsSync(path.join(exportDir, 'docker-compose.yml'))).toBe(true);
  });

  it('returns structured MCP tool error and marks build failed when GitHub rate limits', async () => {
    const db = new RepoStitchDb({ inMemory: true });
    const ctx = createMcpContext({
      mode: 'local',
      db,
      fetchImpl: async () => new Response('Rate limited', { status: 429 }),
    });

    const stitchRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 15,
        method: 'tools/call',
        params: {
          name: 'repostitch_stitch',
          arguments: { repos: ['shadcn/ui'] },
        },
      },
      ctx
    );

    expect(stitchRes?.result?.isError).toBe(true);
    const payload = JSON.parse(stitchRes?.result?.content[0].text);
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe('rate_limited');
    expect(db.data.builds[0].status).toBe('failed');
  });

  it('runs `repostitch mcp` over stdio with strictly valid JSON-RPC frames on stdout', async () => {
    const dataFile = path.join(createTempDir('repostitch-mcp-stdio-'), 'db.json');
    const cliPath = path.resolve(process.cwd(), 'bin', 'repostitch.mjs');

    const child = spawn(process.execPath, [cliPath, 'mcp', '--mode', 'local', '--data-file', dataFile], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'repostitch_list_projects', arguments: {} },
      })}\n`
    );
    child.stdin.end();

    const exitCode = await new Promise<number | null>((resolve) => {
      child.on('close', resolve);
    });

    expect(exitCode).toBe(0);
    expect(stderr).toBe('');
    const lines = stdout.trim().split('\n').filter(Boolean);
    expect(lines).toHaveLength(3);
    const frames = lines.map((line) => JSON.parse(line));
    expect(frames[0].id).toBe(1);
    expect(frames[0].result.serverInfo.name).toBe('repostitch');
    expect(frames[1].id).toBe(2);
    expect(frames[1].result.tools.length).toBe(REPOSTITCH_MCP_TOOLS.length);
    expect(frames[2].id).toBe(3);
    expect(frames[2].result.isError).toBe(false);
  });
});
