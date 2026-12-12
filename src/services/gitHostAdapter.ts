import type { GitHubUser } from '../types/repostitch';

export type GitHostProvider = 'github' | 'gitlab' | 'forgejo' | 'gitea';

export interface ParsedGitRepo {
  provider: GitHostProvider;
  host: string;
  origin: string;
  owner: string;
  repo: string;
  namespacePath: string;
  fullPath: string;
  displaySlug: string;
  webUrl: string;
}

export interface NormalizedRepoMetadata {
  fullName: string;
  owner: string;
  name: string;
  description: string | null;
  stars: number;
  defaultBranch: string;
  isPrivate: boolean;
  language: string | null;
  htmlUrl: string;
  topics: string[];
  licenseSpdx: string | null;
}

export interface NormalizedTreeEntry {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
}

export interface NormalizedCommit {
  sha: string;
  message: string;
  authorName: string;
  authorHandle: string;
  date: string;
  parents: string[];
}

export interface NormalizedDiffFile {
  filename: string;
  previousFilename?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  patch: string;
}

export interface NormalizedPullRequest {
  number: number;
  title: string;
  body: string | null;
  baseRef: string;
  headRef: string;
  author: string;
  webUrl?: string;
}

export interface GitHostAdapter {
  provider: GitHostProvider;
  host: string;
  origin: string;
  getAuthHeaders(token?: string | null, accept?: string): Record<string, string>;
  fetchRepoMetadata(parsed: ParsedGitRepo, token?: string | null): Promise<NormalizedRepoMetadata>;
  fetchBranches(parsed: ParsedGitRepo, token?: string | null): Promise<string[]>;
  fetchTree(parsed: ParsedGitRepo, branch: string, token?: string | null): Promise<NormalizedTreeEntry[]>;
  fetchFileContent(parsed: ParsedGitRepo, branch: string, filePath: string, token?: string | null): Promise<string>;
  fetchCommits(parsed: ParsedGitRepo, branch?: string, token?: string | null): Promise<NormalizedCommit[]>;
  fetchCommitDiff(parsed: ParsedGitRepo, sha: string, token?: string | null): Promise<NormalizedDiffFile[]>;
  fetchPullRequests(parsed: ParsedGitRepo, token?: string | null): Promise<NormalizedPullRequest[]>;
  fetchReadme(parsed: ParsedGitRepo, token?: string | null): Promise<string>;
  validateToken(token: string): Promise<GitHubUser>;
  fetchUserPrivateRepos(token?: string | null): Promise<NormalizedRepoMetadata[]>;
  createRepoAndPushFiles(params: {
    token: string;
    repoName: string;
    description: string;
    isPrivate: boolean;
    files: Array<{ path: string; content: string }>;
  }): Promise<{ htmlUrl: string; fullName: string }>;
}

export const GITHUB_ORIGIN = 'https://github.com';
export const LEGACY_GITHUB_TOKEN_KEY = 'repostitch_github_token';
export const HOST_TOKENS_STORAGE_KEY = 'repostitch_git_host_tokens';

const SCP_SSH_RE = /^([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+):\/?(.+)$/;

const KNOWN_ALIASES: Record<string, { owner: string; repo: string; displaySlug: string }> = {
  'shadcn/ui': { owner: 'shadcn-ui', repo: 'ui', displaySlug: 'shadcn/ui' },
  'open-webui': { owner: 'open-webui', repo: 'open-webui', displaySlug: 'open-webui' },
  excalidraw: { owner: 'excalidraw', repo: 'excalidraw', displaySlug: 'excalidraw' },
  fumadocs: { owner: 'fuma-nama', repo: 'fumadocs', displaySlug: 'fumadocs' },
  'better-auth': { owner: 'better-auth', repo: 'better-auth', displaySlug: 'better-auth' },
  'radix-ui': { owner: 'radix-ui', repo: 'primitives', displaySlug: 'radix-ui' },
  tailwindcss: { owner: 'tailwindlabs', repo: 'tailwindcss', displaySlug: 'tailwindcss' },
};

export function normalizeHostOrigin(hostOrUrl?: string | null): string {
  const raw = (hostOrUrl || GITHUB_ORIGIN).trim();
  if (!raw) return GITHUB_ORIGIN;
  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(withScheme);
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return GITHUB_ORIGIN;
  }
}

export function detectGitHostProvider(
  hostOrOrigin: string,
  explicitProvider?: GitHostProvider
): GitHostProvider {
  if (explicitProvider) return explicitProvider;
  const lower = hostOrOrigin.toLowerCase();
  if (lower.includes('github.com') || lower.includes('github.')) return 'github';
  if (lower.includes('gitlab')) return 'gitlab';
  if (lower.includes('gitea')) return 'gitea';
  if (lower.includes('forgejo') || lower.includes('codeberg.org')) return 'forgejo';
  // Default self-hosted unknown hosts to Forgejo/Gitea-compatible v1 API unless specified
  return 'forgejo';
}

function readHostTokenMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(HOST_TOKENS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        out[normalizeHostOrigin(k)] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeHostTokenMap(map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(HOST_TOKENS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(HOST_TOKENS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota or private mode failures
  }
}

/**
 * Retrieve a token strictly scoped to the given host origin.
 * Never returns a github.com token for a third-party forge origin.
 */
export function getStoredHostToken(hostOrOrigin: string = GITHUB_ORIGIN): string | null {
  if (typeof window === 'undefined') return null;
  const origin = normalizeHostOrigin(hostOrOrigin);
  const map = readHostTokenMap();
  if (map[origin]) return map[origin];

  if (origin === GITHUB_ORIGIN) {
    try {
      const legacy = window.localStorage.getItem(LEGACY_GITHUB_TOKEN_KEY);
      return legacy && legacy.trim().length > 0 ? legacy.trim() : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function setStoredHostToken(hostOrOrigin: string, token: string | null): void {
  if (typeof window === 'undefined') return;
  const origin = normalizeHostOrigin(hostOrOrigin);
  const map = readHostTokenMap();
  const clean = token && token.trim().length > 0 ? token.trim() : null;

  if (clean) {
    map[origin] = clean;
  } else {
    delete map[origin];
  }
  writeHostTokenMap(map);

  if (origin === GITHUB_ORIGIN) {
    try {
      if (clean) {
        window.localStorage.setItem(LEGACY_GITHUB_TOKEN_KEY, clean);
      } else {
        window.localStorage.removeItem(LEGACY_GITHUB_TOKEN_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }
}

export function listStoredHostOrigins(): string[] {
  const origins = new Set<string>(Object.keys(readHostTokenMap()));
  if (getStoredHostToken(GITHUB_ORIGIN)) {
    origins.add(GITHUB_ORIGIN);
  }
  return Array.from(origins).sort();
}

export function parseGitRepoUrl(
  input: string,
  options?: { defaultHost?: string; provider?: GitHostProvider }
): ParsedGitRepo | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalizedKey = trimmed.toLowerCase();
  if (KNOWN_ALIASES[normalizedKey]) {
    const alias = KNOWN_ALIASES[normalizedKey];
    return {
      provider: 'github',
      host: 'github.com',
      origin: GITHUB_ORIGIN,
      owner: alias.owner,
      repo: alias.repo,
      namespacePath: alias.owner,
      fullPath: `${alias.owner}/${alias.repo}`,
      displaySlug: alias.displaySlug,
      webUrl: `${GITHUB_ORIGIN}/${alias.owner}/${alias.repo}`,
    };
  }

  let origin = normalizeHostOrigin(options?.defaultHost || GITHUB_ORIGIN);
  let host = new URL(origin).host.toLowerCase();
  let rawPath = '';

  const scpMatch = SCP_SSH_RE.exec(trimmed);
  if (scpMatch) {
    host = scpMatch[2].toLowerCase();
    origin = `https://${host}`;
    rawPath = scpMatch[3];
  } else if (/^(https?|ssh):\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      host = parsed.host.toLowerCase();
      origin = parsed.protocol === 'http:' ? `http://${host}` : `https://${host}`;
      rawPath = parsed.pathname;
    } catch {
      return null;
    }
  } else if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?::\d+)?\/.+/.test(trimmed)) {
    const slashIdx = trimmed.indexOf('/');
    host = trimmed.slice(0, slashIdx).toLowerCase();
    origin = `https://${host}`;
    rawPath = trimmed.slice(slashIdx + 1);
  } else {
    rawPath = trimmed;
  }

  // Strip GitLab /-/... or GitHub /tree/... /blob/... suffixes
  const cleanedPath = rawPath
    .replace(/^\/+/, '')
    .replace(/\/-\/.*$/, '')
    .replace(/\/(tree|blob|commits|src|pulls|merge_requests)\/.*$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');

  const parts = cleanedPath.split('/').filter(Boolean);
  if (parts.length === 1 && KNOWN_ALIASES[parts[0].toLowerCase()]) {
    const alias = KNOWN_ALIASES[parts[0].toLowerCase()];
    return {
      provider: 'github',
      host: 'github.com',
      origin: GITHUB_ORIGIN,
      owner: alias.owner,
      repo: alias.repo,
      namespacePath: alias.owner,
      fullPath: `${alias.owner}/${alias.repo}`,
      displaySlug: alias.displaySlug,
      webUrl: `${GITHUB_ORIGIN}/${alias.owner}/${alias.repo}`,
    };
  }

  if (parts.length < 2) return null;

  const provider = detectGitHostProvider(host, options?.provider);
  const repo = parts[parts.length - 1];
  const namespaceParts = provider === 'gitlab' ? parts.slice(0, -1) : [parts[0]];
  const namespacePath = namespaceParts.join('/');
  const owner = namespacePath;
  const fullPath = `${namespacePath}/${repo}`;
  const isGitHub = host === 'github.com' || host === 'www.github.com';
  const normalizedHost = isGitHub ? 'github.com' : host;
  const normalizedOrigin = isGitHub ? GITHUB_ORIGIN : origin;

  return {
    provider: isGitHub ? 'github' : provider,
    host: normalizedHost,
    origin: normalizedOrigin,
    owner,
    repo,
    namespacePath,
    fullPath,
    displaySlug: isGitHub ? `${owner}/${repo}` : `${normalizedHost}/${fullPath}`,
    webUrl: `${normalizedOrigin}/${fullPath}`,
  };
}

function isLikelyCorsOrNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('cors')
  );
}

async function safeFetch(
  url: string,
  init: RequestInit,
  origin: string,
  provider: GitHostProvider
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (isLikelyCorsOrNetworkError(err)) {
      throw new Error(
        `Cross-origin browser request (CORS) or network connection to ${origin} (${provider}) was blocked. ` +
          `Enable CORS headers (Access-Control-Allow-Origin) on your self-hosted ${provider} server, ` +
          `or use a local reverse proxy / CLI workflow.`
      );
    }
    throw err;
  }
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeBase64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function createGitHubAdapter(origin: string): GitHostAdapter {
  const host = new URL(origin).host.toLowerCase();
  const apiBase = origin === GITHUB_ORIGIN ? 'https://api.github.com' : `${origin}/api/v3`;

  const getAuthHeaders = (
    token?: string | null,
    accept = 'application/vnd.github+json'
  ): Record<string, string> => {
    const activeToken = token !== undefined ? token : getStoredHostToken(origin);
    const headers: Record<string, string> = { Accept: accept };
    if (activeToken && activeToken.trim()) {
      headers.Authorization = `Bearer ${activeToken.trim()}`;
    }
    return headers;
  };

  return {
    provider: 'github',
    host,
    origin,
    getAuthHeaders,
    async fetchRepoMetadata(parsed, token) {
      const headers = getAuthHeaders(token);
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}`,
        { headers },
        origin,
        'github'
      );
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(
            `Repository "${parsed.owner}/${parsed.repo}" was not found (or is private—connect a GitHub PAT to access private repos).`
          );
        }
        if (res.status === 403 || res.status === 429) {
          throw new Error(
            `GitHub API rate limit reached while fetching "${parsed.owner}/${parsed.repo}". Connect a GitHub PAT for 5,000 req/hr.`
          );
        }
        throw new Error(`GitHub API returned ${res.status} for "${parsed.owner}/${parsed.repo}".`);
      }
      const json = (await res.json()) as {
        full_name: string;
        name?: string;
        owner?: { login: string };
        description: string | null;
        stargazers_count: number;
        default_branch: string;
        private: boolean;
        language: string | null;
        html_url: string;
        topics?: string[];
        license?: { spdx_id?: string | null; name?: string | null } | null;
      };
      return {
        fullName: json.full_name,
        owner: json.owner?.login ?? parsed.owner,
        name: json.name ?? parsed.repo,
        description: json.description,
        stars: json.stargazers_count ?? 0,
        defaultBranch: json.default_branch || 'main',
        isPrivate: Boolean(json.private),
        language: json.language ?? null,
        htmlUrl: json.html_url || parsed.webUrl,
        topics: Array.isArray(json.topics) ? json.topics : [],
        licenseSpdx: json.license?.spdx_id ?? json.license?.name ?? null,
      };
    },
    async fetchBranches(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}/branches?per_page=8`,
        { headers: getAuthHeaders(token) },
        origin,
        'github'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{ name: string }>;
      return Array.isArray(list) ? list.map((b) => b.name) : [];
    },
    async fetchTree(parsed, branch, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        { headers: getAuthHeaders(token) },
        origin,
        'github'
      );
      if (res.status === 403 || res.status === 429) {
        throw new Error(
          `GitHub API rate limit reached while reading tree for "${parsed.owner}/${parsed.repo}". Connect a GitHub PAT for 5,000 req/hr.`
        );
      }
      if (!res.ok) return [];
      const json = (await res.json()) as { tree?: NormalizedTreeEntry[] };
      return json.tree ?? [];
    },
    async fetchFileContent(parsed, branch, filePath, token) {
      const cleanPath = filePath.replace(/^\/+/, '');
      const encodedPath = cleanPath
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
      const contentsUrl = `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
        parsed.repo
      )}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;
      const res = await safeFetch(
        contentsUrl,
        { headers: getAuthHeaders(token, 'application/vnd.github.raw+json') },
        origin,
        'github'
      );
      if (res.ok) {
        return await res.text();
      }
      const activeToken = token !== undefined ? token : getStoredHostToken(origin);
      if (!activeToken && origin === GITHUB_ORIGIN) {
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
          parsed.repo
        )}/${encodeURIComponent(branch)}/${encodedPath}`;
        const rawRes = await safeFetch(rawUrl, {}, origin, 'github');
        if (rawRes.ok) {
          return await rawRes.text();
        }
      }
      throw new Error(`Unable to fetch ${cleanPath} from ${parsed.fullPath}@${branch} (${res.status})`);
    },
    async fetchCommits(parsed, branch, token) {
      const shaParam = branch ? `&sha=${encodeURIComponent(branch)}` : '';
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}/commits?per_page=14${shaParam}`,
        { headers: getAuthHeaders(token) },
        origin,
        'github'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        sha: string;
        parents: Array<{ sha: string }>;
        commit: { message: string; author: { name: string; date: string } };
        author?: { login?: string } | null;
      }>;
      return list.map((c) => ({
        sha: c.sha,
        message: c.commit.message,
        authorName: c.commit.author.name,
        authorHandle: c.author?.login ? `@${c.author.login}` : `@${c.commit.author.name.toLowerCase().replace(/\s+/g, '-')}`,
        date: c.commit.author.date,
        parents: c.parents.map((p) => p.sha),
      }));
    },
    async fetchCommitDiff(parsed, sha, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}/commits/${encodeURIComponent(sha)}`,
        { headers: getAuthHeaders(token) },
        origin,
        'github'
      );
      if (!res.ok) return [];
      const json = (await res.json()) as {
        files?: Array<{
          filename: string;
          previous_filename?: string;
          status: string;
          additions: number;
          deletions: number;
          patch?: string;
        }>;
      };
      return (json.files ?? []).map((f) => ({
        filename: f.filename,
        previousFilename: f.previous_filename,
        status:
          f.status === 'added'
            ? 'added'
            : f.status === 'removed'
              ? 'deleted'
              : f.status === 'renamed'
                ? 'renamed'
                : 'modified',
        additions: f.additions ?? 0,
        deletions: f.deletions ?? 0,
        patch: f.patch ?? '',
      }));
    },
    async fetchPullRequests(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${parsed.owner}/${parsed.repo}/pulls?state=open&per_page=5`,
        { headers: getAuthHeaders(token) },
        origin,
        'github'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        number: number;
        title: string;
        body: string | null;
        base: { ref: string };
        head: { ref: string };
        user?: { login?: string } | null;
        html_url?: string;
      }>;
      return list.map((pr) => ({
        number: pr.number,
        title: pr.title,
        body: pr.body,
        baseRef: pr.base.ref,
        headRef: pr.head.ref,
        author: pr.user?.login ?? 'contributor',
        webUrl: pr.html_url,
      }));
    },
    async fetchReadme(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/readme`,
        { headers: getAuthHeaders(token, 'application/vnd.github.raw+json') },
        origin,
        'github'
      );
      if (!res.ok) return '';
      return await res.text();
    },
    async validateToken(token) {
      const trimmed = token.trim();
      if (!trimmed) {
        throw new Error('Please enter a GitHub Personal Access Token.');
      }
      const res = await safeFetch(
        `${apiBase}/user`,
        { headers: getAuthHeaders(trimmed) },
        origin,
        'github'
      );
      if (!res.ok) {
        if (res.status === 401) {
          throw new Error('Invalid or expired GitHub token (401 Unauthorized).');
        }
        throw new Error(`GitHub authentication failed (${res.status}).`);
      }
      const data = (await res.json()) as { login: string; name: string | null; avatar_url: string };
      const remainingHeader = res.headers.get('X-RateLimit-Remaining');
      return {
        login: data.login,
        name: data.name,
        avatarUrl: data.avatar_url,
        rateLimitRemaining: remainingHeader ? Number(remainingHeader) : undefined,
      };
    },
    async fetchUserPrivateRepos(token) {
      const activeToken = token !== undefined ? token : getStoredHostToken(origin);
      if (!activeToken) return [];
      const res = await safeFetch(
        `${apiBase}/user/repos?visibility=private&affiliation=owner,collaborator&sort=updated&per_page=10`,
        { headers: getAuthHeaders(activeToken) },
        origin,
        'github'
      );
      if (!res.ok) {
        throw new Error(`Unable to load private repositories (${res.status}).`);
      }
      const list = (await res.json()) as Array<{
        full_name: string;
        name?: string;
        owner?: { login: string };
        description: string | null;
        stargazers_count: number;
        default_branch: string;
        private: boolean;
        language: string | null;
        html_url: string;
        topics?: string[];
        license?: { spdx_id?: string | null; name?: string | null } | null;
      }>;
      return list.map((item) => ({
        fullName: item.full_name,
        owner: item.owner?.login ?? item.full_name.split('/')[0],
        name: item.name ?? item.full_name.split('/')[1],
        description: item.description,
        stars: item.stargazers_count ?? 0,
        defaultBranch: item.default_branch || 'main',
        isPrivate: Boolean(item.private),
        language: item.language ?? null,
        htmlUrl: item.html_url,
        topics: Array.isArray(item.topics) ? item.topics : [],
        licenseSpdx: item.license?.spdx_id ?? item.license?.name ?? null,
      }));
    },
    async createRepoAndPushFiles({ token, repoName, description, isPrivate, files }) {
      const cleanName = repoName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!cleanName) {
        throw new Error('Enter a valid repository name.');
      }
      const createRes = await safeFetch(
        `${apiBase}/user/repos`,
        {
          method: 'POST',
          headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            description: description.slice(0, 300),
            private: isPrivate,
            auto_init: false,
          }),
        },
        origin,
        'github'
      );
      const created = (await createRes.json().catch(() => ({}))) as {
        html_url?: string;
        full_name?: string;
        message?: string;
      };
      if (!createRes.ok || !created.full_name || !created.html_url) {
        if (createRes.status === 401 || createRes.status === 403) {
          throw new Error(
            'GitHub token lacks repository creation permission (requires "repo" scope).'
          );
        }
        throw new Error(created.message || `GitHub repo creation failed (${createRes.status}).`);
      }
      for (const file of files) {
        const putRes = await safeFetch(
          `${apiBase}/repos/${created.full_name}/contents/${file.path}`,
          {
            method: 'PUT',
            headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `chore: scaffold ${file.path} from RepoStitch`,
              content: encodeUtf8ToBase64(file.content),
            }),
          },
          origin,
          'github'
        );
        if (!putRes.ok) {
          const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(errBody.message || `Failed pushing ${file.path} (${putRes.status}).`);
        }
      }
      return { htmlUrl: created.html_url, fullName: created.full_name };
    },
  };
}

function createGitLabAdapter(origin: string): GitHostAdapter {
  const host = new URL(origin).host.toLowerCase();
  const apiBase = `${origin}/api/v4`;

  const getAuthHeaders = (token?: string | null, accept = 'application/json'): Record<string, string> => {
    const activeToken = token !== undefined ? token : getStoredHostToken(origin);
    const headers: Record<string, string> = { Accept: accept };
    if (activeToken && activeToken.trim()) {
      headers['PRIVATE-TOKEN'] = activeToken.trim();
    }
    return headers;
  };

  return {
    provider: 'gitlab',
    host,
    origin,
    getAuthHeaders,
    async fetchRepoMetadata(parsed, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}?license=true`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(`GitLab project "${parsed.fullPath}" was not found or requires a token for ${origin}.`);
        }
        throw new Error(`GitLab API returned ${res.status} for "${parsed.fullPath}".`);
      }
      const json = (await res.json()) as {
        path_with_namespace: string;
        path?: string;
        name?: string;
        description: string | null;
        star_count?: number;
        default_branch?: string;
        visibility?: string;
        web_url?: string;
        topics?: string[];
        license?: { key?: string | null; name?: string | null } | null;
      };
      return {
        fullName: json.path_with_namespace || parsed.fullPath,
        owner: parsed.namespacePath,
        name: json.path || json.name || parsed.repo,
        description: json.description ?? null,
        stars: json.star_count ?? 0,
        defaultBranch: json.default_branch || 'main',
        isPrivate: json.visibility !== 'public',
        language: null,
        htmlUrl: json.web_url || parsed.webUrl,
        topics: Array.isArray(json.topics) ? json.topics : [],
        licenseSpdx: json.license?.key ?? json.license?.name ?? null,
      };
    },
    async fetchBranches(parsed, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/repository/branches?per_page=10`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{ name: string }>;
      return Array.isArray(list) ? list.map((b) => b.name) : [];
    },
    async fetchTree(parsed, branch, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/repository/tree?recursive=true&per_page=100&ref=${encodeURIComponent(branch)}`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{ path: string; type: 'blob' | 'tree' }>;
      return Array.isArray(list)
        ? list.map((item) => ({ path: item.path, type: item.type === 'tree' ? 'tree' : 'blob' }))
        : [];
    },
    async fetchFileContent(parsed, branch, filePath, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const cleanPath = filePath.replace(/^\/+/, '');
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/repository/files/${encodeURIComponent(cleanPath)}/raw?ref=${encodeURIComponent(branch)}`,
        { headers: getAuthHeaders(token, 'text/plain') },
        origin,
        'gitlab'
      );
      if (!res.ok) {
        throw new Error(`Unable to fetch ${cleanPath} from GitLab ${parsed.fullPath}@${branch} (${res.status})`);
      }
      return await res.text();
    },
    async fetchCommits(parsed, branch, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const refParam = branch ? `&ref_name=${encodeURIComponent(branch)}` : '';
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/repository/commits?per_page=14${refParam}`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        id: string;
        message: string;
        author_name: string;
        authored_date: string;
        parent_ids?: string[];
      }>;
      return list.map((c) => ({
        sha: c.id,
        message: c.message,
        authorName: c.author_name,
        authorHandle: `@${c.author_name.toLowerCase().replace(/\s+/g, '-')}`,
        date: c.authored_date,
        parents: c.parent_ids ?? [],
      }));
    },
    async fetchCommitDiff(parsed, sha, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/repository/commits/${encodeURIComponent(sha)}/diff`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        new_path: string;
        old_path: string;
        new_file?: boolean;
        deleted_file?: boolean;
        renamed_file?: boolean;
        diff?: string;
      }>;
      return list.map((d) => {
        const patch = d.diff ?? '';
        let additions = 0;
        let deletions = 0;
        for (const line of patch.split(/\r?\n/)) {
          if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
          else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
        }
        return {
          filename: d.new_path,
          previousFilename: d.renamed_file ? d.old_path : undefined,
          status: d.new_file
            ? 'added'
            : d.deleted_file
              ? 'deleted'
              : d.renamed_file
                ? 'renamed'
                : 'modified',
          additions,
          deletions,
          patch,
        };
      });
    },
    async fetchPullRequests(parsed, token) {
      const encodedId = encodeURIComponent(parsed.fullPath);
      const res = await safeFetch(
        `${apiBase}/projects/${encodedId}/merge_requests?state=opened&per_page=5`,
        { headers: getAuthHeaders(token) },
        origin,
        'gitlab'
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        iid: number;
        title: string;
        description: string | null;
        target_branch: string;
        source_branch: string;
        author?: { username?: string } | null;
        web_url?: string;
      }>;
      return list.map((mr) => ({
        number: mr.iid,
        title: mr.title,
        body: mr.description,
        baseRef: mr.target_branch,
        headRef: mr.source_branch,
        author: mr.author?.username ?? 'contributor',
        webUrl: mr.web_url,
      }));
    },
    async fetchReadme(parsed, token) {
      for (const candidate of ['README.md', 'readme.md', 'README.mdx']) {
        try {
          return await this.fetchFileContent(parsed, 'HEAD', candidate, token);
        } catch {
          // try next candidate
        }
      }
      return '';
    },
    async validateToken(token) {
      const trimmed = token.trim();
      if (!trimmed) throw new Error(`Please enter a GitLab Personal Access Token for ${origin}.`);
      const res = await safeFetch(
        `${apiBase}/user`,
        { headers: getAuthHeaders(trimmed) },
        origin,
        'gitlab'
      );
      if (!res.ok) {
        throw new Error(`GitLab authentication failed (${res.status}) for ${origin}.`);
      }
      const data = (await res.json()) as { username: string; name: string | null; avatar_url: string };
      return {
        login: data.username,
        name: data.name,
        avatarUrl: data.avatar_url || '',
      };
    },
    async fetchUserPrivateRepos(token) {
      const activeToken = token !== undefined ? token : getStoredHostToken(origin);
      if (!activeToken) return [];
      const res = await safeFetch(
        `${apiBase}/projects?membership=true&visibility=private&order_by=updated_at&per_page=10`,
        { headers: getAuthHeaders(activeToken) },
        origin,
        'gitlab'
      );
      if (!res.ok) throw new Error(`Unable to load private GitLab projects (${res.status}).`);
      const list = (await res.json()) as Array<{
        path_with_namespace: string;
        path?: string;
        description: string | null;
        star_count?: number;
        default_branch?: string;
        web_url?: string;
        topics?: string[];
      }>;
      return list.map((item) => {
        const parts = item.path_with_namespace.split('/');
        return {
          fullName: item.path_with_namespace,
          owner: parts.slice(0, -1).join('/'),
          name: item.path || parts[parts.length - 1],
          description: item.description,
          stars: item.star_count ?? 0,
          defaultBranch: item.default_branch || 'main',
          isPrivate: true,
          language: null,
          htmlUrl: item.web_url || `${origin}/${item.path_with_namespace}`,
          topics: Array.isArray(item.topics) ? item.topics : [],
          licenseSpdx: null,
        };
      });
    },
    async createRepoAndPushFiles({ token, repoName, description, isPrivate, files }) {
      const cleanName = repoName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!cleanName) throw new Error('Enter a valid repository name.');
      const createRes = await safeFetch(
        `${apiBase}/projects`,
        {
          method: 'POST',
          headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            path: cleanName,
            description: description.slice(0, 300),
            visibility: isPrivate ? 'private' : 'public',
          }),
        },
        origin,
        'gitlab'
      );
      const created = (await createRes.json().catch(() => ({}))) as {
        id?: number;
        web_url?: string;
        path_with_namespace?: string;
        message?: string;
      };
      if (!createRes.ok || !created.id || !created.web_url || !created.path_with_namespace) {
        throw new Error(String(created.message || `GitLab project creation failed (${createRes.status}).`));
      }
      const commitRes = await safeFetch(
        `${apiBase}/projects/${created.id}/repository/commits`,
        {
          method: 'POST',
          headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            branch: 'main',
            commit_message: 'chore: scaffold project from RepoStitch',
            actions: files.map((file) => ({
              action: 'create',
              file_path: file.path,
              content: file.content,
            })),
          }),
        },
        origin,
        'gitlab'
      );
      if (!commitRes.ok) {
        throw new Error(`Failed pushing files to GitLab (${commitRes.status}).`);
      }
      return { htmlUrl: created.web_url, fullName: created.path_with_namespace };
    },
  };
}

function createForgejoAdapter(origin: string, provider: 'forgejo' | 'gitea'): GitHostAdapter {
  const host = new URL(origin).host.toLowerCase();
  const apiBase = `${origin}/api/v1`;

  const getAuthHeaders = (token?: string | null, accept = 'application/json'): Record<string, string> => {
    const activeToken = token !== undefined ? token : getStoredHostToken(origin);
    const headers: Record<string, string> = { Accept: accept };
    if (activeToken && activeToken.trim()) {
      headers.Authorization = `token ${activeToken.trim()}`;
    }
    return headers;
  };

  return {
    provider,
    host,
    origin,
    getAuthHeaders,
    async fetchRepoMetadata(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(`Repository "${parsed.fullPath}" was not found on ${origin} or requires an access token.`);
        }
        throw new Error(`${provider} API returned ${res.status} for "${parsed.fullPath}".`);
      }
      const json = (await res.json()) as {
        full_name: string;
        name?: string;
        owner?: { login?: string; username?: string };
        description: string | null;
        stars_count?: number;
        default_branch?: string;
        private?: boolean;
        language?: string | null;
        html_url?: string;
        topics?: string[];
      };
      return {
        fullName: json.full_name || parsed.fullPath,
        owner: json.owner?.login ?? json.owner?.username ?? parsed.owner,
        name: json.name ?? parsed.repo,
        description: json.description ?? null,
        stars: json.stars_count ?? 0,
        defaultBranch: json.default_branch || 'main',
        isPrivate: Boolean(json.private),
        language: json.language ?? null,
        htmlUrl: json.html_url || parsed.webUrl,
        topics: Array.isArray(json.topics) ? json.topics : [],
        licenseSpdx: null,
      };
    },
    async fetchBranches(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/branches?limit=10`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{ name: string }>;
      return Array.isArray(list) ? list.map((b) => b.name) : [];
    },
    async fetchTree(parsed, branch, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=true`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) return [];
      const json = (await res.json()) as { tree?: NormalizedTreeEntry[] };
      return json.tree ?? [];
    },
    async fetchFileContent(parsed, branch, filePath, token) {
      const cleanPath = filePath.replace(/^\/+/, '');
      const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) {
        throw new Error(`Unable to fetch ${cleanPath} from ${parsed.fullPath}@${branch} (${res.status})`);
      }
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = (await res.json()) as { content?: string; encoding?: string };
        if (json.content && json.encoding === 'base64') {
          return decodeBase64ToUtf8(json.content);
        }
        return json.content ?? '';
      }
      return await res.text();
    },
    async fetchCommits(parsed, branch, token) {
      const shaParam = branch ? `&sha=${encodeURIComponent(branch)}` : '';
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/commits?limit=14${shaParam}`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        sha: string;
        parents?: Array<{ sha: string }>;
        commit: { message: string; author: { name: string; date: string } };
        author?: { login?: string; username?: string } | null;
      }>;
      return list.map((c) => {
        const handle = c.author?.login ?? c.author?.username;
        return {
          sha: c.sha,
          message: c.commit.message,
          authorName: c.commit.author.name,
          authorHandle: handle ? `@${handle}` : `@${c.commit.author.name.toLowerCase().replace(/\s+/g, '-')}`,
          date: c.commit.author.date,
          parents: (c.parents ?? []).map((p) => p.sha),
        };
      });
    },
    async fetchCommitDiff(parsed, sha, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/commits/${encodeURIComponent(sha)}.diff`,
        { headers: getAuthHeaders(token, 'text/plain') },
        origin,
        provider
      );
      if (!res.ok) return [];
      const rawDiff = await res.text();
      if (!rawDiff.trim()) return [];
      const chunks = rawDiff.split(/^diff --git /m).filter(Boolean);
      return chunks.map((chunk) => {
        const headerMatch = /^a\/(.+?)\s+b\/(.+?)\r?\n/.exec(chunk);
        const filename = headerMatch?.[2] ?? 'file';
        let additions = 0;
        let deletions = 0;
        for (const line of chunk.split(/\r?\n/)) {
          if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
          else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
        }
        return {
          filename,
          status: chunk.includes('new file mode')
            ? 'added'
            : chunk.includes('deleted file mode')
              ? 'deleted'
              : 'modified',
          additions,
          deletions,
          patch: chunk,
        };
      });
    },
    async fetchPullRequests(parsed, token) {
      const res = await safeFetch(
        `${apiBase}/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/pulls?state=open&limit=5`,
        { headers: getAuthHeaders(token) },
        origin,
        provider
      );
      if (!res.ok) return [];
      const list = (await res.json()) as Array<{
        number: number;
        title: string;
        body: string | null;
        base: { ref: string };
        head: { ref: string };
        user?: { login?: string; username?: string } | null;
        html_url?: string;
      }>;
      return list.map((pr) => ({
        number: pr.number,
        title: pr.title,
        body: pr.body,
        baseRef: pr.base.ref,
        headRef: pr.head.ref,
        author: pr.user?.login ?? pr.user?.username ?? 'contributor',
        webUrl: pr.html_url,
      }));
    },
    async fetchReadme(parsed, token) {
      for (const candidate of ['README.md', 'readme.md', 'README.mdx']) {
        try {
          return await this.fetchFileContent(parsed, 'main', candidate, token);
        } catch {
          // try next candidate
        }
      }
      return '';
    },
    async validateToken(token) {
      const trimmed = token.trim();
      if (!trimmed) throw new Error(`Please enter a ${provider} access token for ${origin}.`);
      const res = await safeFetch(
        `${apiBase}/user`,
        { headers: getAuthHeaders(trimmed) },
        origin,
        provider
      );
      if (!res.ok) {
        throw new Error(`${provider} authentication failed (${res.status}) for ${origin}.`);
      }
      const data = (await res.json()) as {
        login?: string;
        username?: string;
        full_name?: string | null;
        avatar_url?: string;
      };
      return {
        login: data.login ?? data.username ?? 'user',
        name: data.full_name ?? null,
        avatarUrl: data.avatar_url ?? '',
      };
    },
    async fetchUserPrivateRepos(token) {
      const activeToken = token !== undefined ? token : getStoredHostToken(origin);
      if (!activeToken) return [];
      const res = await safeFetch(
        `${apiBase}/user/repos?limit=10`,
        { headers: getAuthHeaders(activeToken) },
        origin,
        provider
      );
      if (!res.ok) throw new Error(`Unable to load ${provider} repositories (${res.status}).`);
      const list = (await res.json()) as Array<{
        full_name: string;
        name?: string;
        owner?: { login?: string; username?: string };
        description: string | null;
        stars_count?: number;
        default_branch?: string;
        private?: boolean;
        language?: string | null;
        html_url?: string;
      }>;
      return list
        .filter((item) => item.private)
        .map((item) => ({
          fullName: item.full_name,
          owner: item.owner?.login ?? item.owner?.username ?? item.full_name.split('/')[0],
          name: item.name ?? item.full_name.split('/')[1],
          description: item.description,
          stars: item.stars_count ?? 0,
          defaultBranch: item.default_branch || 'main',
          isPrivate: true,
          language: item.language ?? null,
          htmlUrl: item.html_url || `${origin}/${item.full_name}`,
          topics: [],
          licenseSpdx: null,
        }));
    },
    async createRepoAndPushFiles({ token, repoName, description, isPrivate, files }) {
      const cleanName = repoName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!cleanName) throw new Error('Enter a valid repository name.');
      const createRes = await safeFetch(
        `${apiBase}/user/repos`,
        {
          method: 'POST',
          headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            description: description.slice(0, 300),
            private: isPrivate,
            auto_init: false,
          }),
        },
        origin,
        provider
      );
      const created = (await createRes.json().catch(() => ({}))) as {
        html_url?: string;
        full_name?: string;
        message?: string;
      };
      if (!createRes.ok || !created.full_name || !created.html_url) {
        throw new Error(created.message || `${provider} repo creation failed (${createRes.status}).`);
      }
      for (const file of files) {
        const putRes = await safeFetch(
          `${apiBase}/repos/${created.full_name}/contents/${file.path}`,
          {
            method: 'POST',
            headers: { ...getAuthHeaders(token), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `chore: scaffold ${file.path} from RepoStitch`,
              content: encodeUtf8ToBase64(file.content),
            }),
          },
          origin,
          provider
        );
        if (!putRes.ok) {
          throw new Error(`Failed pushing ${file.path} to ${provider} (${putRes.status}).`);
        }
      }
      return { htmlUrl: created.html_url, fullName: created.full_name };
    },
  };
}

export function createGitHostAdapter(
  hostOrOrigin: string = GITHUB_ORIGIN,
  explicitProvider?: GitHostProvider
): GitHostAdapter {
  const origin = normalizeHostOrigin(hostOrOrigin);
  const provider = detectGitHostProvider(origin, explicitProvider);
  if (provider === 'github') return createGitHubAdapter(origin);
  if (provider === 'gitlab') return createGitLabAdapter(origin);
  return createForgejoAdapter(origin, provider);
}
