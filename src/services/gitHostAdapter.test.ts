import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGitHostAdapter,
  getStoredHostToken,
  GITHUB_ORIGIN,
  HOST_TOKENS_STORAGE_KEY,
  LEGACY_GITHUB_TOKEN_KEY,
  parseGitRepoUrl,
  setStoredHostToken,
} from './gitHostAdapter';
import { fetchGitHubRepo, parseGitHubRepoUrl } from './github';

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('gitHostAdapter', () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mockStorage = createMockStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockStorage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('parses GitHub, GitLab (including nested groups), Forgejo, Gitea, SSH, and owner/repo inputs', () => {
    const gh = parseGitRepoUrl('superhypersource/repostitch');
    expect(gh).toMatchObject({
      provider: 'github',
      host: 'github.com',
      origin: 'https://github.com',
      owner: 'superhypersource',
      repo: 'repostitch',
      displaySlug: 'superhypersource/repostitch',
    });

    const gl = parseGitRepoUrl('https://gitlab.example.com/platform/web/dashboard.git');
    expect(gl).toMatchObject({
      provider: 'gitlab',
      host: 'gitlab.example.com',
      origin: 'https://gitlab.example.com',
      owner: 'platform/web',
      namespacePath: 'platform/web',
      repo: 'dashboard',
      fullPath: 'platform/web/dashboard',
      displaySlug: 'gitlab.example.com/platform/web/dashboard',
    });

    const fj = parseGitRepoUrl('https://codeberg.org/forgejo/forgejo');
    expect(fj).toMatchObject({
      provider: 'forgejo',
      host: 'codeberg.org',
      origin: 'https://codeberg.org',
      owner: 'forgejo',
      repo: 'forgejo',
    });

    const gt = parseGitRepoUrl('git@gitea.internal.local:infra/ui-kit.git');
    expect(gt).toMatchObject({
      provider: 'gitea',
      host: 'gitea.internal.local',
      origin: 'https://gitea.internal.local',
      owner: 'infra',
      repo: 'ui-kit',
    });

    // Backwards-compatible wrapper preserves owner/repo/displaySlug
    const legacy = parseGitHubRepoUrl('https://github.com/vitejs/vite');
    expect(legacy).toEqual({
      owner: 'vitejs',
      repo: 'vite',
      displaySlug: 'vitejs/vite',
    });
  });

  it('scopes tokens strictly per host origin and never leaks a GitHub token to third-party hosts', () => {
    setStoredHostToken(GITHUB_ORIGIN, 'ghp_github_only_token');
    setStoredHostToken('https://gitlab.corp.local', 'glpat_gitlab_only_token');
    setStoredHostToken('https://codeberg.org', 'fj_codeberg_only_token');

    expect(window.localStorage.getItem(LEGACY_GITHUB_TOKEN_KEY)).toBe('ghp_github_only_token');
    expect(window.localStorage.getItem(HOST_TOKENS_STORAGE_KEY)).toContain('gitlab.corp.local');

    expect(getStoredHostToken(GITHUB_ORIGIN)).toBe('ghp_github_only_token');
    expect(getStoredHostToken('https://gitlab.corp.local')).toBe('glpat_gitlab_only_token');
    expect(getStoredHostToken('https://codeberg.org')).toBe('fj_codeberg_only_token');
    expect(getStoredHostToken('https://unauthenticated.forge.local')).toBeNull();

    const ghHeaders = createGitHostAdapter(GITHUB_ORIGIN).getAuthHeaders();
    expect(ghHeaders.Authorization).toBe('Bearer ghp_github_only_token');

    const glHeaders = createGitHostAdapter('https://gitlab.corp.local', 'gitlab').getAuthHeaders();
    expect(glHeaders['PRIVATE-TOKEN']).toBe('glpat_gitlab_only_token');
    expect(glHeaders.Authorization).toBeUndefined();

    const fjHeaders = createGitHostAdapter('https://codeberg.org', 'forgejo').getAuthHeaders();
    expect(fjHeaders.Authorization).toBe('token fj_codeberg_only_token');

    // Unauthenticated self-hosted forge must NOT receive GitHub token
    const otherHeaders = createGitHostAdapter('https://gitea.other.local', 'gitea').getAuthHeaders();
    expect(otherHeaders.Authorization).toBeUndefined();
    expect(otherHeaders['PRIVATE-TOKEN']).toBeUndefined();
  });

  it('normalizes GitLab metadata, branches, tree, commits, diff, merge requests, and file contents', async () => {
    const requests: Array<{ url: string; headers: Record<string, string> }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url, headers });

      if (url.includes('/api/v4/projects/team%2Fsub%2Fportal?license=true')) {
        return new Response(
          JSON.stringify({
            path_with_namespace: 'team/sub/portal',
            path: 'portal',
            description: 'Self-hosted GitLab portal',
            star_count: 24,
            default_branch: 'main',
            visibility: 'public',
            web_url: 'https://gitlab.corp.local/team/sub/portal',
            topics: ['react'],
            license: { key: 'mit', name: 'MIT License' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/repository/branches')) {
        return new Response(JSON.stringify([{ name: 'main' }, { name: 'develop' }]), { status: 200 });
      }
      if (url.includes('/repository/tree')) {
        return new Response(
          JSON.stringify([
            { path: 'package.json', type: 'blob' },
            { path: 'src/components/Header.tsx', type: 'blob' },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/repository/files/package.json/raw')) {
        return new Response(JSON.stringify({ dependencies: { react: '^18.3.0' } }), { status: 200 });
      }
      if (url.includes('/repository/commits?')) {
        return new Response(
          JSON.stringify([
            {
              id: 'abc1234567890',
              message: 'feat: initial commit',
              author_name: 'Ada',
              authored_date: '2026-01-01T00:00:00Z',
              parent_ids: [],
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/repository/commits/abc1234567890/diff')) {
        return new Response(
          JSON.stringify([
            { new_path: 'src/App.tsx', old_path: 'src/App.tsx', new_file: true, diff: '+const x = 1;\n' },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/merge_requests')) {
        return new Response(
          JSON.stringify([
            {
              iid: 7,
              title: 'Add offline mode',
              description: 'Bundles local assets',
              target_branch: 'main',
              source_branch: 'feat/offline',
              author: { username: 'ada' },
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    setStoredHostToken(GITHUB_ORIGIN, 'ghp_must_not_leak');
    setStoredHostToken('https://gitlab.corp.local', 'glpat_secret');

    const repoItem = await fetchGitHubRepo('https://gitlab.corp.local/team/sub/portal');
    expect(repoItem.slug).toBe('gitlab.corp.local/team/sub/portal');
    expect(repoItem.branches).toEqual(['main', 'develop']);
    expect(repoItem.stars).toBe(24);
    expect(repoItem.licenseSpdx).toBe('mit');
    expect(requests.every((r) => r.headers['PRIVATE-TOKEN'] === 'glpat_secret')).toBe(true);
    expect(requests.every((r) => !r.headers.Authorization)).toBe(true);

    const parsed = parseGitRepoUrl('https://gitlab.corp.local/team/sub/portal')!;
    const adapter = createGitHostAdapter(parsed.origin, parsed.provider);
    const commits = await adapter.fetchCommits(parsed);
    expect(commits[0].sha).toBe('abc1234567890');
    const diff = await adapter.fetchCommitDiff(parsed, 'abc1234567890');
    expect(diff[0]).toMatchObject({ filename: 'src/App.tsx', status: 'added', additions: 1 });
    const prs = await adapter.fetchPullRequests(parsed);
    expect(prs[0]).toMatchObject({ number: 7, title: 'Add offline mode', baseRef: 'main', headRef: 'feat/offline' });
  });

  it('normalizes Forgejo/Gitea metadata, tree, base64 file content, and pulls', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/repos/acme/ui')) {
        return new Response(
          JSON.stringify({
            full_name: 'acme/ui',
            name: 'ui',
            owner: { username: 'acme' },
            description: 'Forgejo UI kit',
            stars_count: 12,
            default_branch: 'main',
            private: false,
            language: 'TypeScript',
            html_url: 'https://codeberg.org/acme/ui',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/branches')) {
        return new Response(JSON.stringify([{ name: 'main' }]), { status: 200 });
      }
      if (url.includes('/git/trees/main')) {
        return new Response(
          JSON.stringify({ tree: [{ path: 'src/Button.tsx', type: 'blob', size: 128 }] }),
          { status: 200 }
        );
      }
      if (url.includes('/contents/src/Button.tsx')) {
        return new Response(
          JSON.stringify({ encoding: 'base64', content: btoa('export const Button = () => null;') }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/pulls')) {
        return new Response(
          JSON.stringify([
            {
              number: 3,
              title: 'Polish button',
              body: 'Details',
              base: { ref: 'main' },
              head: { ref: 'feat/btn' },
              user: { username: 'linus' },
            },
          ]),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const parsed = parseGitRepoUrl('https://codeberg.org/acme/ui')!;
    const adapter = createGitHostAdapter(parsed.origin, parsed.provider);
    const meta = await adapter.fetchRepoMetadata(parsed);
    expect(meta.stars).toBe(12);
    const content = await adapter.fetchFileContent(parsed, 'main', 'src/Button.tsx');
    expect(content).toBe('export const Button = () => null;');
    const prs = await adapter.fetchPullRequests(parsed);
    expect(prs[0]).toMatchObject({ number: 3, author: 'linus' });
  });

  it('surfaces a clear actionable CORS error when a self-hosted forge blocks browser requests', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await expect(fetchGitHubRepo('https://gitlab.private.internal/team/app')).rejects.toThrow(
      /Cross-origin browser request \(CORS\).*gitlab\.private\.internal.*Access-Control-Allow-Origin/i
    );
  });
});
