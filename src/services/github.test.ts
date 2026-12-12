import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchGitHubRepo,
  fetchUserRepos,
  formatStarCount,
  parseGitHubRepoUrl,
  pushProjectAsPullRequest,
} from './github';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseGitHubRepoUrl', () => {
  it('resolves known aliases and full GitHub URLs', () => {
    expect(parseGitHubRepoUrl('shadcn/ui')).toEqual({
      owner: 'shadcn-ui',
      repo: 'ui',
      displaySlug: 'shadcn/ui',
    });
    expect(parseGitHubRepoUrl('https://github.com/vercel/ai-chatbot.git')).toEqual({
      owner: 'vercel',
      repo: 'ai-chatbot',
      displaySlug: 'vercel/ai-chatbot',
    });
    expect(parseGitHubRepoUrl('excalidraw')).toEqual({
      owner: 'excalidraw',
      repo: 'excalidraw',
      displaySlug: 'excalidraw',
    });
  });

  it('returns null for empty or single unknown tokens', () => {
    expect(parseGitHubRepoUrl('')).toBeNull();
    expect(parseGitHubRepoUrl('not-a-repo')).toBeNull();
  });
});

describe('formatStarCount', () => {
  it('formats star counts under and over 1000', () => {
    expect(formatStarCount(420)).toBe('420');
    expect(formatStarCount(4250)).toBe('4.3k');
  });
});

describe('fetchGitHubRepo', () => {
  it('extracts blobs, treePaths, and first-match manifests/schemas in a single pass', async () => {
    const requestedContents: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === 'https://api.github.com/repos/acme/demo') {
        return new Response(
          JSON.stringify({
            name: 'demo',
            full_name: 'acme/demo',
            html_url: 'https://github.com/acme/demo',
            description: 'Demo fullstack repo',
            stargazers_count: 1200,
            default_branch: 'main',
            language: 'TypeScript',
            private: false,
            topics: ['nextjs'],
            license: { spdx_id: 'MIT' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/branches?')) {
        return new Response(JSON.stringify([{ name: 'main' }]), { status: 200 });
      }
      if (url.includes('/git/trees/')) {
        return new Response(
          JSON.stringify({
            tree: [
              { path: 'src', type: 'tree' },
              { path: 'README.txt', type: 'blob', size: 120 },
              { path: 'README.md', type: 'blob', size: 240 },
              { path: '.env.sample', type: 'blob', size: 80 },
              { path: '.env.example', type: 'blob', size: 90 },
              { path: 'package.json', type: 'blob', size: 400 },
              { path: 'prisma/schema.prisma', type: 'blob', size: 300 },
              { path: 'docs/openapi.yaml', type: 'blob', size: 300 },
              { path: 'src/app/api/ping/route.ts', type: 'blob', size: 1024 },
              { path: 'src/components/Hero.tsx', type: 'blob', size: 2048 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/contents/')) {
        const pathMatch = url.match(/\/contents\/([^?]+)/);
        const filePath = pathMatch ? decodeURIComponent(pathMatch[1]) : '';
        requestedContents.push(filePath);
        if (filePath === 'package.json') {
          return new Response(
            JSON.stringify({ dependencies: { next: '15.0.0', react: '18.3.1' } }),
            { status: 200 },
          );
        }
        if (filePath === 'README.txt') {
          return new Response('Primary readme text from README.txt', { status: 200 });
        }
        if (filePath === '.env.sample') {
          return new Response('SAMPLE_API_KEY=abc123', { status: 200 });
        }
        if (filePath === 'prisma/schema.prisma') {
          return new Response('model Workspace { id String @id }', { status: 200 });
        }
        return new Response('', { status: 200 });
      }
      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const repo = await fetchGitHubRepo('acme/demo');

    // Tree-order first-match precedence: README.txt before README.md, .env.sample before .env.example,
    // prisma/schema.prisma before docs/openapi.yaml
    expect(requestedContents).toContain('package.json');
    expect(requestedContents).toContain('README.txt');
    expect(requestedContents).not.toContain('README.md');
    expect(requestedContents).toContain('.env.sample');
    expect(requestedContents).not.toContain('.env.example');
    expect(requestedContents).toContain('prisma/schema.prisma');
    expect(requestedContents).not.toContain('docs/openapi.yaml');

    // Only blobs (not 'tree' entries) are counted
    expect(repo.fileTreeCount).toBe(9);
    expect(repo.framework).toBe('Next.js');
    expect(repo.readmeSummary).toContain('Primary readme text from README.txt');
    expect(repo.dossier?.routes).toContain('/api/ping');
    expect(repo.dossier?.schemas).toContain('schema.prisma');
    expect(repo.dossier?.schemas).toContain('Workspace');
    expect(repo.dossier?.envVars).toContain('SAMPLE_API_KEY');
  });
});

describe('fetchUserRepos', () => {
  it('loads and normalizes accessible user repositories', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        expect(String(input)).toContain('https://api.github.com/user/repos');
        return new Response(
          JSON.stringify([
            {
              full_name: 'acme/web-app',
              name: 'web-app',
              owner: { login: 'acme' },
              default_branch: 'develop',
              private: true,
              html_url: 'https://github.com/acme/web-app',
            },
          ]),
          { status: 200 },
        );
      }),
    );

    const repos = await fetchUserRepos('ghp_test_token');
    expect(repos).toEqual([
      {
        fullName: 'acme/web-app',
        owner: 'acme',
        repo: 'web-app',
        defaultBranch: 'develop',
        isPrivate: true,
        htmlUrl: 'https://github.com/acme/web-app',
      },
    ]);
  });
});

describe('pushProjectAsPullRequest', () => {
  it('creates a new feature branch with one atomic commit and opens a PR via Git Data & Pulls APIs', async () => {
    const steps: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      steps.push(`${method} ${url}`);

      if (url === 'https://api.github.com/repos/acme/app/git/ref/heads/main' && method === 'GET') {
        return new Response(JSON.stringify({ object: { sha: 'base_commit_sha_1' } }), {
          status: 200,
        });
      }
      if (url === 'https://api.github.com/repos/acme/app/git/commits/base_commit_sha_1') {
        return new Response(JSON.stringify({ tree: { sha: 'base_tree_sha_1' } }), { status: 200 });
      }
      if (url === 'https://api.github.com/repos/acme/app/git/trees' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        expect(body.base_tree).toBe('base_tree_sha_1');
        expect(body.tree).toHaveLength(2);
        expect(body.tree[0]).toEqual({
          path: 'src/App.tsx',
          mode: '100644',
          type: 'blob',
          content: 'export default function App() {}',
        });
        return new Response(JSON.stringify({ sha: 'new_tree_sha_2' }), { status: 201 });
      }
      if (url === 'https://api.github.com/repos/acme/app/git/commits' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        expect(body.tree).toBe('new_tree_sha_2');
        expect(body.parents).toEqual(['base_commit_sha_1']);
        return new Response(JSON.stringify({ sha: 'new_commit_sha_2' }), { status: 201 });
      }
      if (url === 'https://api.github.com/repos/acme/app/git/refs' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        expect(body).toEqual({
          ref: 'refs/heads/repostitch/stitched-ui',
          sha: 'new_commit_sha_2',
        });
        return new Response(JSON.stringify({ ref: 'refs/heads/repostitch/stitched-ui' }), {
          status: 201,
        });
      }
      if (url === 'https://api.github.com/repos/acme/app/pulls' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        expect(body.head).toBe('repostitch/stitched-ui');
        expect(body.base).toBe('main');
        expect(body.title).toBe('feat: add stitched UI');
        return new Response(
          JSON.stringify({
            number: 42,
            html_url: 'https://github.com/acme/app/pull/42',
          }),
          { status: 201 },
        );
      }
      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const result = await pushProjectAsPullRequest({
      token: 'ghp_valid',
      owner: 'acme',
      repo: 'app',
      baseBranch: 'main',
      branchName: 'repostitch/stitched-ui',
      title: 'feat: add stitched UI',
      files: [
        { path: 'src/App.tsx', content: 'export default function App() {}' },
        { path: 'README.md', content: '# Stitched' },
      ],
    });

    expect(result).toEqual({
      prUrl: 'https://github.com/acme/app/pull/42',
      prNumber: 42,
      branchName: 'repostitch/stitched-ui',
      commitSha: 'new_commit_sha_2',
      fullName: 'acme/app',
    });
    expect(steps).toHaveLength(6);
  });

  it('prevents committing directly to the base branch', async () => {
    await expect(
      pushProjectAsPullRequest({
        token: 'ghp_valid',
        owner: 'acme',
        repo: 'app',
        baseBranch: 'main',
        branchName: 'main',
        title: 'Direct commit attempt',
        files: [{ path: 'README.md', content: '# hi' }],
      }),
    ).rejects.toThrow(/cannot match base branch/i);
  });

  it('surfaces actionable errors for branch collisions, missing scopes, and rate limits', async () => {
    // 1. Branch collision (422 Reference already exists)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/git/ref/heads/main')) {
          return new Response(JSON.stringify({ object: { sha: 'c1' } }), { status: 200 });
        }
        if (url.endsWith('/git/commits/c1')) {
          return new Response(JSON.stringify({ tree: { sha: 't1' } }), { status: 200 });
        }
        if (url.endsWith('/git/trees')) {
          return new Response(JSON.stringify({ sha: 't2' }), { status: 201 });
        }
        if (url.endsWith('/git/commits') && init?.method === 'POST') {
          return new Response(JSON.stringify({ sha: 'c2' }), { status: 201 });
        }
        if (url.endsWith('/git/refs') && init?.method === 'POST') {
          return new Response(JSON.stringify({ message: 'Reference already exists' }), {
            status: 422,
          });
        }
        return new Response('', { status: 404 });
      }),
    );

    await expect(
      pushProjectAsPullRequest({
        token: 'ghp_valid',
        owner: 'acme',
        repo: 'app',
        baseBranch: 'main',
        branchName: 'repostitch/existing',
        title: 'feat: test',
        files: [{ path: 'README.md', content: 'hi' }],
      }),
    ).rejects.toThrow(/already exists/i);

    // 2. Missing PAT scope (403)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ message: 'Resource not accessible by personal access token' }),
            {
              status: 403,
            },
          ),
      ),
    );

    await expect(
      pushProjectAsPullRequest({
        token: 'ghp_limited',
        owner: 'acme',
        repo: 'app',
        baseBranch: 'main',
        branchName: 'repostitch/new',
        title: 'feat: test',
        files: [{ path: 'README.md', content: 'hi' }],
      }),
    ).rejects.toThrow(/lacks permission.*"repo" scope/i);

    // 3. Rate limit (403 with X-RateLimit-Remaining: 0)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
            status: 403,
            headers: { 'X-RateLimit-Remaining': '0' },
          }),
      ),
    );

    await expect(
      pushProjectAsPullRequest({
        token: 'ghp_limited',
        owner: 'acme',
        repo: 'app',
        baseBranch: 'main',
        branchName: 'repostitch/new',
        title: 'feat: test',
        files: [{ path: 'README.md', content: 'hi' }],
      }),
    ).rejects.toThrow(/rate limit exceeded/i);
  });
});
