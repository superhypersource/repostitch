import { describe, expect, it } from 'vitest';
import {
  StitchEngineError,
  analyzeRepositories,
  createZipBuffer,
  parseGitHubRepoRef,
  stitchRepositories,
} from './stitchEngine.mjs';

interface MockRepoFixture {
  owner: string;
  repo: string;
  defaultBranch?: string;
  language?: string | null;
  description?: string;
  licenseSpdx?: string | null;
  topics?: string[];
  files: Record<string, string>;
}

function createMockGitHubFetch(fixtures: Record<string, MockRepoFixture>) {
  return async (input: string | URL) => {
    const url = String(input);
    const repoMatch = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/?]+)$/);
    if (repoMatch) {
      const key = `${repoMatch[1]}/${repoMatch[2]}`;
      const fx = fixtures[key];
      if (!fx) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          full_name: key,
          name: fx.repo,
          owner: { login: fx.owner },
          default_branch: fx.defaultBranch || 'main',
          language: fx.language ?? 'TypeScript',
          description: fx.description ?? 'Fixture repo',
          stargazers_count: 1200,
          html_url: `https://github.com/${key}`,
          topics: fx.topics ?? [],
          license: fx.licenseSpdx ? { spdx_id: fx.licenseSpdx } : null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const treeMatch = url.match(
      /^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/git\/trees\/([^?]+)\?recursive=1$/
    );
    if (treeMatch) {
      const key = `${treeMatch[1]}/${treeMatch[2]}`;
      const fx = fixtures[key];
      if (!fx) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      const tree = Object.entries(fx.files).map(([filePath, content]) => ({
        path: filePath,
        type: 'blob',
        size: Buffer.byteLength(content, 'utf8'),
      }));
      return new Response(JSON.stringify({ tree, truncated: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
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
      const fx = fixtures[key];
      if (!fx || !(filePath in fx.files)) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(fx.files[filePath], { status: 200 });
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  };
}

describe('shared stitchEngine', () => {
  it('resolves aliases, owner/repo slugs, and GitHub URLs while rejecting invalid inputs', () => {
    expect(parseGitHubRepoRef('shadcn/ui')).toEqual({
      owner: 'shadcn-ui',
      repo: 'ui',
      displaySlug: 'shadcn/ui',
    });
    expect(parseGitHubRepoRef('open-webui')).toEqual({
      owner: 'open-webui',
      repo: 'open-webui',
      displaySlug: 'open-webui',
    });
    expect(parseGitHubRepoRef('https://github.com/acme/demo-app.git')).toEqual({
      owner: 'acme',
      repo: 'demo-app',
      displaySlug: 'acme/demo-app',
    });
    expect(parseGitHubRepoRef('not-a-valid-slug')).toBeNull();
    expect(parseGitHubRepoRef('bad owner/repo')).toBeNull();
  });

  it('fetches real repo trees and source files, analyzes stacks, and generates container configs', async () => {
    const fetchImpl = createMockGitHubFetch({
      'shadcn-ui/ui': {
        owner: 'shadcn-ui',
        repo: 'ui',
        language: 'TypeScript',
        description: 'Accessible React and Tailwind CSS component primitives',
        licenseSpdx: 'MIT',
        files: {
          'package.json': JSON.stringify({
            name: 'shadcn-ui',
            dependencies: { react: '^18.3.1', tailwindcss: '^3.4.0' },
          }),
          'README.md': '# shadcn/ui\n\nBeautifully designed components.',
          'src/components/Button.tsx': 'export function Button() { return <button>Click</button>; }\n',
        },
      },
      'open-webui/open-webui': {
        owner: 'open-webui',
        repo: 'open-webui',
        language: 'Python',
        description: 'Self-hosted AI agent chat interface with FastAPI backend',
        licenseSpdx: 'MIT',
        files: {
          'pyproject.toml': '[project]\nname = "open-webui"\ndependencies = ["fastapi", "langchain"]\n',
          'README.md': '# Open WebUI\n\nLocal AI chat workspace.',
          'api/chat.py': 'from fastapi import APIRouter\nrouter = APIRouter()\n',
        },
      },
    });

    const result = await stitchRepositories(
      {
        projectName: 'Unified AI Studio',
        projectId: 'proj_test',
        buildId: 'bld_test',
        repos: ['shadcn/ui', 'open-webui'],
        preset: 'obsidian',
      },
      { fetchImpl }
    );

    expect(result.durationMs).toBeGreaterThanOrEqual(1);
    expect(result.repos).toHaveLength(2);
    expect(result.repos[0].detectedStacks).toContain('React');
    expect(result.repos[1].detectedStacks).toContain('FastAPI');
    expect(result.filePaths).toContain('repos/shadcn-ui-ui/src/components/Button.tsx');
    expect(result.filePaths).toContain('repos/open-webui-open-webui/api/chat.py');
    expect(result.filePaths).toContain('repostitch.manifest.json');
    expect(result.filePaths).toContain('Dockerfile');
    expect(result.filePaths).toContain('nginx.conf');
    expect(result.filePaths).toContain('docker-compose.yml');
    expect(result.filePaths).toContain('.devcontainer/devcontainer.json');

    const compose = result.files.find((f) => f.path === 'docker-compose.yml')?.content || '';
    expect(compose).toContain('postgres:');
    expect(compose).toContain('ollama:');

    const buttonFile = result.files.find(
      (f) => f.path === 'repos/shadcn-ui-ui/src/components/Button.tsx'
    );
    expect(buttonFile?.content).toContain('export function Button()');

    const zipBuf = await createZipBuffer(result.files);
    expect(zipBuf.length).toBeGreaterThan(200);
  });

  it('enforces file count and byte size caps', async () => {
    const fetchImpl = createMockGitHubFetch({
      'acme/many-files': {
        owner: 'acme',
        repo: 'many-files',
        files: {
          'package.json': '{"name":"many","dependencies":{"react":"^18.0.0"}}',
          'src/a.tsx': 'export const A = 1;',
          'src/b.tsx': 'export const B = 2;',
          'src/c.tsx': 'export const C = 3;',
          'src/huge.tsx': 'x'.repeat(2048),
        },
      },
    });

    const result = await stitchRepositories(
      {
        projectName: 'Capped App',
        repos: ['acme/many-files'],
      },
      {
        fetchImpl,
        maxFilesPerRepo: 2,
        maxFileBytes: 512,
      }
    );

    expect(result.stats.fetchedFileCount).toBeLessThanOrEqual(2);
    expect(result.filePaths).not.toContain('repos/acme-many-files/src/huge.tsx');
  });

  it('throws structured StitchEngineError on rate limits, 404s, and timeouts', async () => {
    const rateLimitedFetch = async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), { status: 429 });

    await expect(
      analyzeRepositories(['acme/demo'], { fetchImpl: rateLimitedFetch })
    ).rejects.toMatchObject({
      name: 'StitchEngineError',
      code: 'rate_limited',
      status: 429,
      repo: 'acme/demo',
    });

    const notFoundFetch = async () => new Response('Not Found', { status: 404 });
    await expect(
      analyzeRepositories(['acme/missing'], { fetchImpl: notFoundFetch })
    ).rejects.toMatchObject({
      name: 'StitchEngineError',
      code: 'repo_not_found',
      status: 404,
      repo: 'acme/missing',
    });

    const timeoutFetch = async (_url: string | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted due to timeout');
          err.name = 'TimeoutError';
          reject(err);
        });
      });

    await expect(
      analyzeRepositories(['acme/slow'], { fetchImpl: timeoutFetch, timeoutMs: 40 })
    ).rejects.toBeInstanceOf(StitchEngineError);
    await expect(
      analyzeRepositories(['acme/slow'], { fetchImpl: timeoutFetch, timeoutMs: 40 })
    ).rejects.toMatchObject({
      code: 'fetch_timeout',
      status: 504,
    });
  });
});
