import type {
  FrameworkType,
  GitHubUser,
  RepoAccent,
  RepoItem,
} from '../types/repostitch';
import { analyzeRepoStack } from './stackAnalyzer';
import { extractRepoDossierSignals } from './slashGraphDossier';
import { fetchWithResilience } from './httpResilience';

export const GITHUB_TOKEN_STORAGE_KEY = 'repostitch_github_token';
export const GITHUB_CACHE_TTL_MS = 15 * 60 * 1000;
const GITHUB_CACHE_STORAGE_KEY = 'repostitch_github_cache_v1';
const GITHUB_RATE_LIMIT_STORAGE_KEY = 'repostitch_github_rate_limit_v1';
const GITHUB_CACHE_MAX_ENTRIES = 40;
const GITHUB_CACHE_MAX_STORAGE_BYTES = 128 * 1024;

interface GitHubCacheEntry<T> {
  value: T;
  expiresAt: number;
  updatedAt: number;
}

export interface RepoSynthesisContextResult {
  description: string;
  topics: string[];
  readmeExcerpt: string;
  rateLimited: boolean;
  resetAt: number | null;
  fromCache: boolean;
}

interface CachedRepoSynthesisContext {
  description: string;
  topics: string[];
  readmeExcerpt: string;
}

const memoryCache = new Map<string, GitHubCacheEntry<unknown>>();
const inFlightRepoRequests = new Map<string, Promise<RepoItem>>();
const inFlightContextRequests = new Map<string, Promise<RepoSynthesisContextResult>>();
let memoryUnauthRateLimitResetAt: number | null = null;
let sessionHydrated = false;

function getSessionStorageSafe(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function hydrateCacheFromSession(): void {
  if (sessionHydrated) return;
  sessionHydrated = true;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    const raw = storage.getItem(GITHUB_CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, GitHubCacheEntry<unknown>>;
      const now = Date.now();
      for (const [key, entry] of Object.entries(parsed)) {
        if (
          entry &&
          typeof entry.expiresAt === 'number' &&
          entry.expiresAt > now &&
          !memoryCache.has(key)
        ) {
          memoryCache.set(key, entry);
        }
      }
    }
  } catch {
    // Ignore storage read/parse errors in private browsing or restricted contexts
  }

  try {
    const rawReset = storage.getItem(GITHUB_RATE_LIMIT_STORAGE_KEY);
    if (rawReset) {
      const parsedReset = Number(rawReset);
      if (Number.isFinite(parsedReset) && parsedReset > Date.now()) {
        memoryUnauthRateLimitResetAt = parsedReset;
      } else {
        storage.removeItem(GITHUB_RATE_LIMIT_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function persistCacheToSession(): void {
  const storage = getSessionStorageSafe();
  if (!storage) return;
  const now = Date.now();
  const entries: Array<[string, GitHubCacheEntry<unknown>]> = [];
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt > now) {
      entries.push([key, entry]);
    } else {
      memoryCache.delete(key);
    }
  }

  // Keep only the newest bounded set of entries
  while (entries.length > GITHUB_CACHE_MAX_ENTRIES) {
    const oldest = entries.shift();
    if (oldest) memoryCache.delete(oldest[0]);
  }

  try {
    while (entries.length > 0) {
      const payload = JSON.stringify(Object.fromEntries(entries));
      if (payload.length <= GITHUB_CACHE_MAX_STORAGE_BYTES) {
        storage.setItem(GITHUB_CACHE_STORAGE_KEY, payload);
        return;
      }
      const evicted = entries.shift();
      if (evicted) memoryCache.delete(evicted[0]);
    }
    storage.removeItem(GITHUB_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function getCachedValue<T>(key: string): T | null {
  hydrateCacheFromSession();
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    persistCacheToSession();
    return null;
  }
  return entry.value as T;
}

function setCachedValue<T>(key: string, value: T, ttlMs = GITHUB_CACHE_TTL_MS): void {
  hydrateCacheFromSession();
  const now = Date.now();
  // Delete first so re-insertion refreshes recency order
  memoryCache.delete(key);
  while (memoryCache.size >= GITHUB_CACHE_MAX_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: now + ttlMs,
    updatedAt: now,
  });
  persistCacheToSession();
}

function setUnauthenticatedRateLimitResetAt(resetAtMs: number | null): void {
  memoryUnauthRateLimitResetAt = resetAtMs;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    if (resetAtMs && resetAtMs > Date.now()) {
      storage.setItem(GITHUB_RATE_LIMIT_STORAGE_KEY, String(resetAtMs));
    } else {
      storage.removeItem(GITHUB_RATE_LIMIT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function getActiveUnauthenticatedRateLimitResetAt(): number | null {
  hydrateCacheFromSession();
  if (memoryUnauthRateLimitResetAt === null) return null;
  if (memoryUnauthRateLimitResetAt <= Date.now()) {
    setUnauthenticatedRateLimitResetAt(null);
    return null;
  }
  return memoryUnauthRateLimitResetAt;
}

function parseRateLimitResetMs(res: Response): number | null {
  const raw = res.headers?.get?.('X-RateLimit-Reset');
  if (!raw) return null;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return seconds * 1000;
}

function isRateLimitResponse(res: Response): boolean {
  if (res.status === 429) return true;
  if (res.status !== 403) return false;
  const remaining = res.headers?.get?.('X-RateLimit-Remaining');
  const reset = res.headers?.get?.('X-RateLimit-Reset');
  // Unauthenticated 403s from GitHub API are rate-limit rejections even when CORS hides headers
  return remaining === '0' || Boolean(reset) || remaining === null;
}

function recordRateLimitFromResponse(res: Response, isAuthenticated: boolean): number | null {
  const resetAtMs = parseRateLimitResetMs(res);
  const remaining = res.headers?.get?.('X-RateLimit-Remaining');
  if (isAuthenticated) {
    return isRateLimitResponse(res) ? resetAtMs : null;
  }

  if (isRateLimitResponse(res)) {
    const effectiveReset =
      resetAtMs && resetAtMs > Date.now() ? resetAtMs : Date.now() + 60_000;
    setUnauthenticatedRateLimitResetAt(effectiveReset);
    return effectiveReset;
  }

  if (remaining === '0' && resetAtMs && resetAtMs > Date.now()) {
    setUnauthenticatedRateLimitResetAt(resetAtMs);
    return resetAtMs;
  }

  return null;
}

export function clearGitHubClientCache(): void {
  memoryCache.clear();
  inFlightRepoRequests.clear();
  inFlightContextRequests.clear();
  memoryUnauthRateLimitResetAt = null;
  sessionHydrated = false;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(GITHUB_CACHE_STORAGE_KEY);
    storage.removeItem(GITHUB_RATE_LIMIT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getStoredGitHubToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = window.localStorage.getItem(GITHUB_TOKEN_STORAGE_KEY);
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredGitHubToken(token: string | null): void {
  if (token && token.trim().length > 0) {
    setUnauthenticatedRateLimitResetAt(null);
  }
  if (typeof window === 'undefined') return;
  try {
    if (token && token.trim().length > 0) {
      window.localStorage.setItem(GITHUB_TOKEN_STORAGE_KEY, token.trim());
    } else {
      window.localStorage.removeItem(GITHUB_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function buildGitHubHeaders(
  token?: string | null,
  accept = 'application/vnd.github+json'
): HeadersInit {
  const activeToken = token !== undefined ? token : getStoredGitHubToken();
  const headers: Record<string, string> = {
    Accept: accept,
  };
  if (activeToken && activeToken.trim()) {
    headers.Authorization = `Bearer ${activeToken.trim()}`;
  }
  return headers;
}

const KNOWN_ALIASES: Record<string, { owner: string; repo: string; displaySlug: string }> = {
  'shadcn/ui': { owner: 'shadcn-ui', repo: 'ui', displaySlug: 'shadcn/ui' },
  'open-webui': { owner: 'open-webui', repo: 'open-webui', displaySlug: 'open-webui' },
  excalidraw: { owner: 'excalidraw', repo: 'excalidraw', displaySlug: 'excalidraw' },
  fumadocs: { owner: 'fuma-nama', repo: 'fumadocs', displaySlug: 'fumadocs' },
  'better-auth': { owner: 'better-auth', repo: 'better-auth', displaySlug: 'better-auth' },
  'radix-ui': { owner: 'radix-ui', repo: 'primitives', displaySlug: 'radix-ui' },
  tailwindcss: { owner: 'tailwindlabs', repo: 'tailwindcss', displaySlug: 'tailwindcss' },
};

const README_CANDIDATES = new Set(['readme.md', 'readme.mdx', 'readme.txt']);
const ENV_EXAMPLE_CANDIDATES = new Set(['.env.example', '.env.sample', '.env.template']);
const SCHEMA_PATH_RE =
  /(^|\/)(prisma\/schema\.prisma|openapi\.(json|ya?ml)|swagger\.(json|ya?ml)|schema\.(ts|sql)|models\.py)$/i;

export function formatStarCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k`;
  }
  return String(count);
}

export function parseGitHubRepoUrl(input: string): {
  owner: string;
  repo: string;
  displaySlug: string;
} | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const normalizedKey = trimmed.toLowerCase();
  if (KNOWN_ALIASES[normalizedKey]) {
    return KNOWN_ALIASES[normalizedKey];
  }

  const cleaned = trimmed
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length >= 2) {
    const owner = parts[0];
    const repo = parts[1];
    return {
      owner,
      repo,
      displaySlug: `${owner}/${repo}`,
    };
  }

  if (parts.length === 1 && KNOWN_ALIASES[parts[0].toLowerCase()]) {
    return KNOWN_ALIASES[parts[0].toLowerCase()];
  }

  return null;
}

function toHumanComponentName(filePath: string): string {
  const fileName = filePath.split('/').pop() ?? filePath;
  const base = fileName.replace(/\.(tsx|jsx)$/i, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function inferFramework(repoName: string, language: string | null, treePaths: string[]): FrameworkType {
  const joined = `${repoName} ${treePaths.slice(0, 40).join(' ')}`.toLowerCase();
  if (joined.includes('next.config') || repoName.includes('ai-chatbot')) return 'Next.js';
  if (language === 'Vue' || repoName.includes('vue')) return 'Vue';
  if (language === 'Svelte' || joined.includes('.svelte')) return 'Svelte';
  if (language === 'Python') return 'Python';
  if (language === 'Rust') return 'Rust';
  if (language === 'Go') return 'Go';
  if (treePaths.some((p) => p.endsWith('.tsx') || p.endsWith('.jsx'))) return 'React';
  return 'TypeScript';
}

interface GitHubRepoApiResponse {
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
}

function classifyLicensePolicy(
  spdxRaw?: string | null
): { licenseSpdx: string | null; licensePolicy: 'permissive' | 'copyleft' | 'unlicensed' } {
  const spdx = spdxRaw?.trim() || null;
  if (!spdx || spdx.toUpperCase() === 'NOASSERTION') {
    return { licenseSpdx: null, licensePolicy: 'unlicensed' };
  }
  if (/^(MIT|Apache-2\.0|ISC|BSD-2-Clause|BSD-3-Clause|Unlicense|CC0-1\.0|MPL-2\.0)/i.test(spdx)) {
    return { licenseSpdx: spdx, licensePolicy: 'permissive' };
  }
  if (/GPL|AGPL/i.test(spdx)) {
    return { licenseSpdx: spdx, licensePolicy: 'copyleft' };
  }
  return { licenseSpdx: spdx, licensePolicy: 'permissive' };
}

interface GitHubTreeItem {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
}

interface GitHubTreeApiResponse {
  tree?: GitHubTreeItem[];
  truncated?: boolean;
}

interface GitHubBranchItem {
  name: string;
}

interface GitHubUserApiResponse {
  login: string;
  name: string | null;
  avatar_url: string;
}

export async function validateGitHubToken(token: string): Promise<GitHubUser> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Please enter a GitHub Personal Access Token.');
  }
  const res = await fetchWithResilience('https://api.github.com/user', {
    headers: buildGitHubHeaders(trimmed),
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Invalid or expired GitHub token (401 Unauthorized).');
    }
    throw new Error(`GitHub authentication failed (${res.status}).`);
  }
  const data = (await res.json()) as GitHubUserApiResponse;
  const remainingHeader = res.headers.get('X-RateLimit-Remaining');
  return {
    login: data.login,
    name: data.name,
    avatarUrl: data.avatar_url,
    rateLimitRemaining: remainingHeader ? Number(remainingHeader) : undefined,
  };
}

export async function fetchUserPrivateRepos(token?: string | null): Promise<RepoItem[]> {
  const activeToken = token !== undefined ? token : getStoredGitHubToken();
  if (!activeToken) return [];

  const res = await fetchWithResilience(
    'https://api.github.com/user/repos?visibility=private&affiliation=owner,collaborator&sort=updated&per_page=10',
    {
      headers: buildGitHubHeaders(activeToken),
    }
  );
  if (!res.ok) {
    throw new Error(`Unable to load private repositories (${res.status}).`);
  }

  const list = (await res.json()) as GitHubRepoApiResponse[];
  return list.map((item, idx) => {
    const owner = item.owner?.login ?? item.full_name.split('/')[0];
    const repo = item.name ?? item.full_name.split('/')[1];
    const accent: RepoAccent = idx % 2 === 0 ? 'primary' : 'secondary';
    return {
      id: item.full_name,
      slug: item.full_name,
      owner,
      repo,
      url: item.html_url,
      stars: item.stargazers_count ?? 0,
      starsFormatted: formatStarCount(item.stargazers_count ?? 0),
      defaultBranch: item.default_branch || 'main',
      branches: [item.default_branch || 'main'],
      selectedBranch: item.default_branch || 'main',
      versionLabel: item.default_branch || 'main',
      framework: inferFramework(repo, item.language, []),
      architectureLayer:
        item.language === 'Python' || item.language === 'Go' || item.language === 'Rust'
          ? 'API & Routing'
          : 'UI / Edge',
      detectedStacks: item.language ? [item.language] : ['TypeScript'],
      accent,
      isPublic: !item.private,
      description: item.description || 'Private GitHub repository.',
      components: [
        {
          id: `${item.full_name}::src/components/index.tsx`,
          name: `${toHumanComponentName(repo)} View`,
          filePath: 'src/components/index.tsx',
          sizeKb: 8,
          selected: true,
          category: 'ui',
          badgeText: 'Scan on Link',
          propsContract: {
            component: `${toHumanComponentName(repo).replace(/\s+/g, '')}View`,
            source: 'src/components/index.tsx',
          },
        },
      ],
      mockDataMode: true,
      inheritTailwindTokens: true,
      overrideDarkTheme: false,
      fetchStatus: 'preset',
    };
  });
}

export async function fetchGitHubRepo(
  input: string,
  options?: {
    branchOverride?: string;
    accent?: RepoAccent;
    existing?: RepoItem;
    token?: string | null;
    bypassCache?: boolean;
  }
): Promise<RepoItem> {
  const parsed = parseGitHubRepoUrl(input);
  if (!parsed) {
    throw new Error(`Invalid GitHub repository format: "${input}". Use owner/repo or a github.com URL.`);
  }

  const { owner, repo, displaySlug } = parsed;
  const activeToken = options?.token !== undefined ? options.token : getStoredGitHubToken();
  const isAuthenticated = Boolean(activeToken && activeToken.trim().length > 0);
  const authScope = isAuthenticated ? 'auth' : 'anon';
  const branchKey = (options?.branchOverride || '').trim().toLowerCase();
  const cacheKey = `repo:${authScope}:${owner.toLowerCase()}/${repo.toLowerCase()}@${branchKey}`;

  const hydrateCachedRepo = (cached: RepoItem): RepoItem => ({
    ...cached,
    accent: options?.accent ?? options?.existing?.accent ?? cached.accent,
    mockDataMode: options?.existing?.mockDataMode ?? cached.mockDataMode,
    inheritTailwindTokens:
      options?.existing?.inheritTailwindTokens ?? cached.inheritTailwindTokens,
    overrideDarkTheme: options?.existing?.overrideDarkTheme ?? cached.overrideDarkTheme,
  });

  if (!options?.bypassCache) {
    const cached = getCachedValue<RepoItem>(cacheKey);
    if (cached) {
      return hydrateCachedRepo(cached);
    }

    const inFlight = inFlightRepoRequests.get(cacheKey);
    if (inFlight) {
      return inFlight.then(hydrateCachedRepo);
    }
  }

  if (!isAuthenticated) {
    const activeResetAt = getActiveUnauthenticatedRateLimitResetAt();
    if (activeResetAt !== null) {
      const resetNote = ` Resets at ${new Date(activeResetAt).toLocaleTimeString()}.`;
      throw new Error(
        `GitHub API rate limit reached while fetching "${owner}/${repo}". Connect a GitHub PAT for 5,000 req/hr.${resetNote}`
      );
    }
  }

  const headers = buildGitHubHeaders(activeToken);

  const requestPromise = (async (): Promise<RepoItem> => {
    const repoRes = await fetchWithResilience(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
    });
    recordRateLimitFromResponse(repoRes, isAuthenticated);
    if (!repoRes.ok) {
      if (repoRes.status === 404) {
        throw new Error(
          `Repository "${owner}/${repo}" was not found (or is private—connect a GitHub PAT to access private repos).`
        );
      }
      if (repoRes.status === 403 || repoRes.status === 429) {
        throw new Error(
          `GitHub API rate limit reached while fetching "${owner}/${repo}". Connect a GitHub PAT for 5,000 req/hr.`
        );
      }
      throw new Error(`GitHub API returned ${repoRes.status} for "${owner}/${repo}".`);
    }

    const repoJson = (await repoRes.json()) as GitHubRepoApiResponse;
    const targetBranch = options?.branchOverride || repoJson.default_branch || 'main';

    const [branchesRes, treeRes] = await Promise.allSettled([
      fetchWithResilience(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=8`, {
        headers,
      }),
      fetchWithResilience(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
        { headers }
      ),
    ]);

    let branches: string[] = [repoJson.default_branch || 'main'];
    if (branchesRes.status === 'fulfilled') {
      recordRateLimitFromResponse(branchesRes.value, isAuthenticated);
      if (branchesRes.value.ok) {
        const branchList = (await branchesRes.value.json()) as GitHubBranchItem[];
        if (Array.isArray(branchList) && branchList.length > 0) {
          branches = branchList.map((b) => b.name);
          if (!branches.includes(targetBranch)) {
            branches = [targetBranch, ...branches];
          }
        }
      }
    }

    let treeItems: GitHubTreeItem[] = [];
    if (treeRes.status === 'fulfilled') {
      recordRateLimitFromResponse(treeRes.value, isAuthenticated);
      if (treeRes.value.status === 403 || treeRes.value.status === 429) {
        throw new Error(
          `GitHub API rate limit reached while reading tree for "${owner}/${repo}". Connect a GitHub PAT for 5,000 req/hr.`
        );
      }
      if (treeRes.value.ok) {
        const treeJson = (await treeRes.value.json()) as GitHubTreeApiResponse;
        treeItems = treeJson.tree ?? [];
      }
    }

    // Single pass over treeItems to collect blobs, treePaths, and manifest/schema paths
    const blobs: GitHubTreeItem[] = [];
    const treePaths: string[] = [];
    let pkgPath: string | undefined;
    let pyprojectPath: string | undefined;
    let cargoPath: string | undefined;
    let goModPath: string | undefined;
    let readmePath: string | undefined;
    let envExamplePath: string | undefined;
    let schemaPath: string | undefined;

    for (const item of treeItems) {
      if (item.type !== 'blob') continue;
      blobs.push(item);
      const { path } = item;
      treePaths.push(path);

      const lower = path.toLowerCase();
      if (!pkgPath && lower === 'package.json') {
        pkgPath = path;
      } else if (!pyprojectPath && lower === 'pyproject.toml') {
        pyprojectPath = path;
      } else if (!cargoPath && lower === 'cargo.toml') {
        cargoPath = path;
      } else if (!goModPath && lower === 'go.mod') {
        goModPath = path;
      } else if (!readmePath && README_CANDIDATES.has(lower)) {
        readmePath = path;
      } else if (!envExamplePath && ENV_EXAMPLE_CANDIDATES.has(lower)) {
        envExamplePath = path;
      }

      if (!schemaPath && SCHEMA_PATH_RE.test(path)) {
        schemaPath = path;
      }
    }

    const fetchOptionalText = async (filePath?: string): Promise<string> => {
      if (!filePath) return '';
      try {
        const txt = await fetchRepoComponentSource(owner, repo, targetBranch, filePath, activeToken);
        return txt.slice(0, 2500);
      } catch {
        return '';
      }
    };

    const [
      packageJsonText,
      pyprojectText,
      cargoTomlText,
      goModText,
      readmeText,
      envExampleText,
      schemaText,
    ] = await Promise.all([
      fetchOptionalText(pkgPath),
      fetchOptionalText(pyprojectPath),
      fetchOptionalText(cargoPath),
      fetchOptionalText(goModPath),
      fetchOptionalText(readmePath),
      fetchOptionalText(envExamplePath),
      fetchOptionalText(schemaPath),
    ]);

    const analysis = analyzeRepoStack({
      repoName: repo,
      repoSlug: displaySlug,
      language: repoJson.language,
      description: repoJson.description || '',
      blobs,
      packageJsonText,
      pyprojectText,
      cargoTomlText,
      goModText,
      readmeText,
    });

    const dossier = extractRepoDossierSignals({
      slug: displaySlug,
      framework: analysis.framework,
      layer: analysis.architectureLayer,
      detectedStacks: analysis.detectedStacks,
      treePaths,
      envExampleText,
      schemaText: `${schemaText}\n${packageJsonText}\n${pyprojectText}`,
      readmeText,
    });

    const accent: RepoAccent = options?.accent ?? options?.existing?.accent ?? 'primary';
    const licenseMeta = classifyLicensePolicy(
      repoJson.license?.spdx_id ?? repoJson.license?.name ?? null
    );

    const result: RepoItem = {
      id: displaySlug,
      slug: displaySlug,
      owner,
      repo,
      url: repoJson.html_url || `https://github.com/${owner}/${repo}`,
      stars: repoJson.stargazers_count ?? 0,
      starsFormatted: formatStarCount(repoJson.stargazers_count ?? 0),
      defaultBranch: repoJson.default_branch || 'main',
      branches,
      selectedBranch: targetBranch,
      versionLabel: targetBranch,
      framework: analysis.framework,
      architectureLayer: analysis.architectureLayer,
      detectedStacks: analysis.detectedStacks,
      licenseSpdx: licenseMeta.licenseSpdx,
      licensePolicy: licenseMeta.licensePolicy,
      readmeSummary: analysis.readmeSummary,
      dossier,
      accent,
      isPublic: !repoJson.private,
      description: repoJson.description || 'Open-source repository linked into RepoStitch canvas.',
      topics: Array.isArray(repoJson.topics) ? repoJson.topics : [],
      components: analysis.modules,
      mockDataMode: options?.existing?.mockDataMode ?? true,
      inheritTailwindTokens: options?.existing?.inheritTailwindTokens ?? true,
      overrideDarkTheme: options?.existing?.overrideDarkTheme ?? false,
      fetchStatus: 'live',
      statusNotice: analysis.modules.length === 0 ? 'No selectable modules found' : undefined,
      isRateLimited: false,
      fileTreeCount: blobs.length,
    };

    setCachedValue(cacheKey, result);
    return result;
  })();

  if (!options?.bypassCache) {
    inFlightRepoRequests.set(cacheKey, requestPromise);
  }
  try {
    return await requestPromise;
  } finally {
    if (inFlightRepoRequests.get(cacheKey) === requestPromise) {
      inFlightRepoRequests.delete(cacheKey);
    }
  }
}

/**
 * Fetches the raw .tsx / .jsx source code of a component from GitHub.
 * Uses GitHub Contents API with `Accept: application/vnd.github.raw+json` and optional Bearer token
 * so both public and private repositories are supported cleanly.
 */
export async function fetchRepoComponentSource(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  token?: string | null
): Promise<string> {
  const cleanPath = filePath.replace(/^\/+/, '');
  const encodedPath = cleanPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  const contentsUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;

  const res = await fetchWithResilience(contentsUrl, {
    headers: buildGitHubHeaders(token, 'application/vnd.github.raw+json'),
  });

  if (res.ok) {
    return await res.text();
  }

  // Fallback to raw.githubusercontent.com for unauthenticated public repos if Contents API fails
  const activeToken = token !== undefined ? token : getStoredGitHubToken();
  if (!activeToken) {
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/${encodeURIComponent(branch)}/${encodedPath}`;
    const rawRes = await fetchWithResilience(rawUrl);
    if (rawRes.ok) {
      return await rawRes.text();
    }
  }

  throw new Error(`Unable to fetch ${cleanPath} from ${owner}/${repo}@${branch} (${res.status})`);
}

export async function fetchRepoContextForSynthesis(
  owner: string,
  repo: string,
  token?: string | null
): Promise<RepoSynthesisContextResult> {
  const activeToken = token !== undefined ? token : getStoredGitHubToken();
  const isAuthenticated = Boolean(activeToken && activeToken.trim().length > 0);
  const authScope = isAuthenticated ? 'auth' : 'anon';
  const cacheKey = `ctx:${authScope}:${owner.toLowerCase()}/${repo.toLowerCase()}`;

  const cached = getCachedValue<CachedRepoSynthesisContext>(cacheKey);
  if (cached) {
    return {
      description: cached.description,
      topics: [...cached.topics],
      readmeExcerpt: cached.readmeExcerpt,
      rateLimited: false,
      resetAt: null,
      fromCache: true,
    };
  }

  const inFlight = inFlightContextRequests.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  if (!isAuthenticated) {
    const activeResetAt = getActiveUnauthenticatedRateLimitResetAt();
    if (activeResetAt !== null) {
      return {
        description: '',
        topics: [],
        readmeExcerpt: '',
        rateLimited: true,
        resetAt: activeResetAt,
        fromCache: false,
      };
    }
  }

  const requestPromise = (async (): Promise<RepoSynthesisContextResult> => {
    const [metaRes, readmeRes] = await Promise.allSettled([
      fetchWithResilience(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        {
          headers: buildGitHubHeaders(activeToken),
        },
        { maxRetries: 0 }
      ),
      fetchWithResilience(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
        {
          headers: buildGitHubHeaders(activeToken, 'application/vnd.github.raw+json'),
        },
        { maxRetries: 0 }
      ),
    ]);

    let description = '';
    let topics: string[] = [];
    let rateLimited = false;
    let resetAt: number | null = null;
    let metaOk = false;

    if (metaRes.status === 'fulfilled') {
      const recordedReset = recordRateLimitFromResponse(metaRes.value, isAuthenticated);
      if (isRateLimitResponse(metaRes.value)) {
        rateLimited = true;
        resetAt = recordedReset ?? parseRateLimitResetMs(metaRes.value);
      } else if (metaRes.value.ok) {
        metaOk = true;
        const json = (await metaRes.value.json()) as GitHubRepoApiResponse;
        description = json.description ?? '';
        topics = Array.isArray(json.topics) ? json.topics : [];
      }
    }

    let readmeExcerpt = '';
    if (readmeRes.status === 'fulfilled') {
      const recordedReset = recordRateLimitFromResponse(readmeRes.value, isAuthenticated);
      if (isRateLimitResponse(readmeRes.value)) {
        rateLimited = true;
        resetAt = resetAt ?? recordedReset ?? parseRateLimitResetMs(readmeRes.value);
      } else if (readmeRes.value.ok) {
        const raw = await readmeRes.value.text();
        readmeExcerpt = raw
          .replace(/```[\s\S]*?```/g, '')
          .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 900);
      }
    }

    if (!rateLimited && (metaOk || readmeExcerpt.length > 0)) {
      setCachedValue<CachedRepoSynthesisContext>(cacheKey, {
        description,
        topics,
        readmeExcerpt,
      });
    }

    return {
      description,
      topics,
      readmeExcerpt,
      rateLimited,
      resetAt,
      fromCache: false,
    };
  })();

  inFlightContextRequests.set(cacheKey, requestPromise);
  try {
    return await requestPromise;
  } finally {
    if (inFlightContextRequests.get(cacheKey) === requestPromise) {
      inFlightContextRequests.delete(cacheKey);
    }
  }
}

export const PRESET_REPOS: Record<string, RepoItem> = {
  'shadcn/ui': {
    id: 'shadcn/ui',
    slug: 'shadcn/ui',
    owner: 'shadcn-ui',
    repo: 'ui',
    url: 'https://github.com/shadcn-ui/ui',
    stars: 78400,
    starsFormatted: '78.4k',
    defaultBranch: 'main',
    branches: ['main', 'v4', 'canary'],
    selectedBranch: 'main',
    versionLabel: 'v2.3',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React', 'Tailwind CSS'],
    accent: 'primary',
    isPublic: true,
    description: 'Exports Command, Sidebar, and Dialog primitives.',
    topics: ['react', 'tailwindcss', 'radix-ui', 'components', 'design-system', 'accessibility'],
    readmeSummary:
      'Accessible, customizable React UI components built with Radix UI primitives and Tailwind CSS. Copy-and-paste registry architecture for sidebars, data tables, command palettes, dialogs, and form controls with full theme token ownership.',
    components: [
      {
        id: 'shadcn/ui::Sidebar',
        name: 'Sidebar',
        filePath: 'apps/www/registry/default/ui/sidebar.tsx',
        sizeKb: 14,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'Sidebar',
          variant: '"inset" | "floating"',
          collapsible: 'boolean',
        },
      },
      {
        id: 'shadcn/ui::DataTable',
        name: 'Data Table',
        filePath: 'apps/www/registry/default/ui/table.tsx',
        sizeKb: 12,
        selected: true,
        category: 'ui',
        badgeText: '12kb',
        propsContract: {
          component: 'DataTable',
          columns: 'ColumnDef<TData>[]',
          data: 'TData[]',
        },
      },
      {
        id: 'shadcn/ui::Command',
        name: 'Command Palette',
        filePath: 'apps/www/registry/default/ui/command.tsx',
        sizeKb: 9,
        selected: false,
        category: 'ui',
        badgeText: '9kb',
        propsContract: {
          component: 'CommandDialog',
          shortcut: '"⌘K"',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'vercel/ai-chatbot': {
    id: 'vercel/ai-chatbot',
    slug: 'vercel/ai-chatbot',
    owner: 'vercel',
    repo: 'ai-chatbot',
    url: 'https://github.com/vercel/ai-chatbot',
    stars: 14900,
    starsFormatted: '14.9k',
    defaultBranch: 'main',
    branches: ['main', 'canary', 'v3.1-beta'],
    selectedBranch: 'main',
    versionLabel: 'main',
    framework: 'Next.js',
    architectureLayer: 'AI Agents',
    detectedStacks: ['Next.js', 'React', 'Tailwind CSS'],
    accent: 'secondary',
    isPublic: true,
    description: 'Full-featured, hackable Next.js AI chatbot built by Vercel.',
    topics: ['nextjs', 'ai', 'chatbot', 'vercel-ai-sdk', 'streaming', 'react'],
    readmeSummary:
      'Open-source Next.js AI chatbot starter powered by the Vercel AI SDK. Provides streaming chat messages, multimodal prompt input, markdown rendering, model switching, and artifact side-by-side collaboration.',
    components: [
      {
        id: 'vercel/ai-chatbot::ChatStream',
        name: 'Chat Stream',
        filePath: 'components/messages.tsx',
        sizeKb: 18,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'ChatMessageList',
          messages: 'StreamMessage[]',
          onActionClick: 'tldraw/tldraw#syncCanvas',
          mockProvider: 'auto-mocked-sse',
        },
      },
      {
        id: 'vercel/ai-chatbot::PromptInput',
        name: 'Prompt Input',
        filePath: 'components/multimodal-input.tsx',
        sizeKb: 11,
        selected: true,
        category: 'ui',
        badgeText: '11kb',
        propsContract: {
          component: 'MultimodalInput',
          onSubmit: '(prompt: string) => void',
        },
      },
      {
        id: 'vercel/ai-chatbot::MarkdownRenderer',
        name: 'Markdown Renderer',
        filePath: 'components/markdown.tsx',
        sizeKb: 18,
        selected: false,
        category: 'ui',
        badgeText: '18kb',
        propsContract: {
          component: 'Markdown',
          content: 'string',
        },
      },
      {
        id: 'vercel/ai-chatbot::ModelSelector',
        name: 'Model Selector Dropdown',
        filePath: 'components/model-selector.tsx',
        sizeKb: 6,
        selected: false,
        category: 'ui',
        badgeText: '6kb',
        propsContract: {
          component: 'ModelSelector',
          selectedModelId: 'string',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'tldraw/tldraw': {
    id: 'tldraw/tldraw',
    slug: 'tldraw/tldraw',
    owner: 'tldraw',
    repo: 'tldraw',
    url: 'https://github.com/tldraw/tldraw',
    stars: 37200,
    starsFormatted: '37.2k',
    defaultBranch: 'main',
    branches: ['main', 'v3.5', 'canary'],
    selectedBranch: 'main',
    versionLabel: 'v3.5',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React', 'TypeScript'],
    accent: 'primary',
    isPublic: true,
    description: 'Whiteboard SDK for infinite canvas diagrams in React.',
    topics: ['canvas', 'whiteboard', 'react', 'typescript', 'diagrams', 'collaboration'],
    readmeSummary:
      'Infinite canvas and whiteboard SDK for React applications. Includes customizable shape tools, persistent document stores, multiplayer sync primitives, and extensible canvas toolbars for visual workflows.',
    components: [
      {
        id: 'tldraw/tldraw::MiniCanvas',
        name: 'Mini Canvas',
        filePath: 'packages/tldraw/src/lib/Tldraw.tsx',
        sizeKb: 24,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'TldrawCanvas',
          persistenceKey: '"repostitch-board"',
          autoFocus: 'false',
        },
      },
      {
        id: 'tldraw/tldraw::ShapeToolbar',
        name: 'Shape Toolbar',
        filePath: 'packages/tldraw/src/lib/ui/components/Toolbar/Toolbar.tsx',
        sizeKb: 7,
        selected: false,
        category: 'ui',
        badgeText: '7kb',
        propsContract: {
          component: 'ShapeToolbar',
          tools: 'ToolItem[]',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'vuejs/core': {
    id: 'vuejs/core',
    slug: 'vuejs/core',
    owner: 'vuejs',
    repo: 'core',
    url: 'https://github.com/vuejs/core',
    stars: 48100,
    starsFormatted: '48.1k',
    defaultBranch: 'main',
    branches: ['main', 'minor'],
    selectedBranch: 'main',
    versionLabel: 'v3.5',
    framework: 'Vue',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['Vue', 'TypeScript'],
    accent: 'secondary',
    isPublic: true,
    description: 'Progressive JavaScript framework core runtime and compiler.',
    topics: ['vue', 'javascript', 'typescript', 'reactivity', 'compiler', 'frontend'],
    readmeSummary:
      'Core runtime, fine-grained reactivity system, and SFC template compiler for Vue 3. Enables declarative reactive state inspection, composable hooks, and incremental frontend architecture.',
    components: [
      {
        id: 'vuejs/core::ReactivityInspector',
        name: 'Reactivity Inspector',
        filePath: 'src/components/ReactivityInspector.tsx',
        sizeKb: 10,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'ReactivityInspector',
          signals: 'RefSignal[]',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'open-webui': {
    id: 'open-webui',
    slug: 'open-webui',
    owner: 'open-webui',
    repo: 'open-webui',
    url: 'https://github.com/open-webui/open-webui',
    stars: 61200,
    starsFormatted: '61.2k',
    defaultBranch: 'main',
    branches: ['main', 'dev'],
    selectedBranch: 'main',
    versionLabel: 'main',
    framework: 'React',
    architectureLayer: 'AI Agents',
    detectedStacks: ['React', 'Python', 'FastAPI'],
    accent: 'secondary',
    isPublic: true,
    description: 'Streams prompt responses into local state.',
    topics: ['llm', 'ai-chat', 'ollama', 'openai', 'fastapi', 'self-hosted'],
    readmeSummary:
      'Extensible self-hosted AI chat interface supporting Ollama, OpenAI-compatible APIs, RAG document pipelines, prompt libraries, and streaming multi-model conversations.',
    components: [
      {
        id: 'open-webui::ChatCore',
        name: 'Chat Stream',
        filePath: 'src/components/ChatStream.tsx',
        sizeKb: 16,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'ChatStream',
          stream: 'ReadableStream',
        },
      },
      {
        id: 'open-webui::PromptBar',
        name: 'Prompt Input',
        filePath: 'src/components/PromptBar.tsx',
        sizeKb: 8,
        selected: true,
        category: 'ui',
        badgeText: '8kb',
        propsContract: {
          component: 'PromptBar',
          onSend: '(msg: string) => void',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  excalidraw: {
    id: 'excalidraw',
    slug: 'excalidraw',
    owner: 'excalidraw',
    repo: 'excalidraw',
    url: 'https://github.com/excalidraw/excalidraw',
    stars: 89300,
    starsFormatted: '89.3k',
    defaultBranch: 'master',
    branches: ['master', 'next'],
    selectedBranch: 'master',
    versionLabel: 'master',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React', 'TypeScript'],
    accent: 'primary',
    isPublic: true,
    description: 'Renders collaborative vector diagrams inline.',
    topics: ['excalidraw', 'diagramming', 'whiteboard', 'canvas', 'react', 'vector'],
    readmeSummary:
      'Virtual whiteboard for sketching hand-drawn architecture diagrams, wireframes, and flowcharts with end-to-end encrypted real-time collaboration and embeddable React canvas components.',
    components: [
      {
        id: 'excalidraw::Canvas',
        name: 'Vector Canvas',
        filePath: 'packages/excalidraw/components/App.tsx',
        sizeKb: 22,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'ExcalidrawCanvas',
          theme: '"dark"',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  fumadocs: {
    id: 'fumadocs',
    slug: 'fumadocs',
    owner: 'fuma-nama',
    repo: 'fumadocs',
    url: 'https://github.com/fuma-nama/fumadocs',
    stars: 5600,
    starsFormatted: '5.6k',
    defaultBranch: 'dev',
    branches: ['dev', 'main'],
    selectedBranch: 'dev',
    versionLabel: 'v14',
    framework: 'Next.js',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['Next.js', 'React'],
    accent: 'primary',
    isPublic: true,
    description: 'Interactive MDX documentation pane and sidebar.',
    topics: ['nextjs', 'mdx', 'documentation', 'search', 'react', 'typescript'],
    readmeSummary:
      'Fast, composable documentation framework for Next.js with MDX content pipelines, page tree navigation, built-in full-text search, and interactive API reference panes.',
    components: [
      {
        id: 'fumadocs::DocsPane',
        name: 'MDX Docs Pane',
        filePath: 'packages/ui/src/page.tsx',
        sizeKb: 14,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'DocsPane',
          tree: 'PageTree',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'better-auth': {
    id: 'better-auth',
    slug: 'better-auth',
    owner: 'better-auth',
    repo: 'better-auth',
    url: 'https://github.com/better-auth/better-auth',
    stars: 8200,
    starsFormatted: '8.2k',
    defaultBranch: 'main',
    branches: ['main', 'canary'],
    selectedBranch: 'main',
    versionLabel: 'v1.1',
    framework: 'TypeScript',
    architectureLayer: 'API & Routing',
    detectedStacks: ['TypeScript'],
    accent: 'secondary',
    isPublic: true,
    description: 'Client-side session and role switcher mocks.',
    topics: ['authentication', 'typescript', 'oauth', 'rbac', 'sessions', 'security'],
    readmeSummary:
      'Framework-agnostic TypeScript authentication and authorization library with email/password, OAuth providers, organization roles, session management, and plugin architecture.',
    components: [
      {
        id: 'better-auth::SessionSwitcher',
        name: 'Session Switcher',
        filePath: 'src/components/SessionSwitcher.tsx',
        sizeKb: 7,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'SessionSwitcher',
          roles: '["admin", "member"]',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  'radix-ui': {
    id: 'radix-ui',
    slug: 'radix-ui',
    owner: 'radix-ui',
    repo: 'primitives',
    url: 'https://github.com/radix-ui/primitives',
    stars: 16400,
    starsFormatted: '16.4k',
    defaultBranch: 'main',
    branches: ['main'],
    selectedBranch: 'main',
    versionLabel: 'v1.1',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React'],
    accent: 'primary',
    isPublic: true,
    description: 'Unstyled, accessible UI primitives for React.',
    topics: ['radix-ui', 'react', 'accessibility', 'wai-aria', 'primitives', 'headless-ui'],
    readmeSummary:
      'Low-level, unstyled, WAI-ARIA compliant React UI primitives including dialogs, popovers, dropdown menus, tabs, and tooltips designed for building accessible design systems.',
    components: [
      {
        id: 'radix-ui::DialogPrimitive',
        name: 'Dialog Primitive',
        filePath: 'packages/react/dialog/src/Dialog.tsx',
        sizeKb: 6,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'Dialog',
          modal: 'true',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
  tailwindcss: {
    id: 'tailwindcss',
    slug: 'tailwindcss',
    owner: 'tailwindlabs',
    repo: 'tailwindcss',
    url: 'https://github.com/tailwindlabs/tailwindcss',
    stars: 85100,
    starsFormatted: '85.1k',
    defaultBranch: 'main',
    branches: ['main', 'next'],
    selectedBranch: 'main',
    versionLabel: 'v3.4',
    framework: 'TypeScript',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['Tailwind CSS', 'TypeScript'],
    accent: 'secondary',
    isPublic: true,
    description: 'Live theme tokens and utility playground.',
    topics: ['tailwindcss', 'css', 'design-tokens', 'utility-first', 'styling', 'theming'],
    readmeSummary:
      'Utility-first CSS framework and design token engine for rapid UI composition, responsive layouts, dark mode theming, and customizable design system scales.',
    components: [
      {
        id: 'tailwindcss::TokenInspector',
        name: 'Token Inspector',
        filePath: 'src/components/TokenInspector.tsx',
        sizeKb: 9,
        selected: true,
        category: 'ui',
        badgeText: 'Previewing',
        propsContract: {
          component: 'TokenInspector',
          config: 'TailwindConfig',
        },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'preset',
  },
};

export function createPlaceholderRepo(input: string, accent: RepoAccent): RepoItem {
  const parsed = parseGitHubRepoUrl(input);
  const slug = parsed ? parsed.displaySlug : input.trim();
  const owner = parsed?.owner ?? slug.split('/')[0] ?? 'github';
  const repo = parsed?.repo ?? slug.split('/')[1] ?? slug;

  return {
    id: slug,
    slug,
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
    stars: 0,
    starsFormatted: '...',
    defaultBranch: 'main',
    branches: ['main'],
    selectedBranch: 'main',
    versionLabel: 'main',
    framework: 'TypeScript',
    architectureLayer: 'UI / Edge',
    detectedStacks: [],
    accent,
    isPublic: true,
    description: `Scanning stack & modules from ${owner}/${repo}...`,
    components: [],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'loading',
    statusNotice: 'Analyzing stack & modules...',
  };
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Create a new GitHub repository under the authenticated user's account and
 * commit the stitched project files via the GitHub Contents API.
 */
export async function pushProjectToNewGitHubRepo(params: {
  token: string;
  repoName: string;
  description: string;
  isPrivate: boolean;
  files: Array<{ path: string; content: string }>;
}): Promise<{ htmlUrl: string; fullName: string }> {
  const { token, repoName, description, isPrivate, files } = params;
  const cleanName = repoName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-|-$/g, '');
  if (!cleanName) {
    throw new Error('Enter a valid GitHub repository name.');
  }

  const createRes = await fetchWithResilience(
    'https://api.github.com/user/repos',
    {
      method: 'POST',
      headers: {
        ...buildGitHubHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: cleanName,
        description: description.slice(0, 300),
        private: isPrivate,
        auto_init: false,
      }),
    },
    { maxRetries: 0 }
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
    const putRes = await fetchWithResilience(
      `https://api.github.com/repos/${created.full_name}/contents/${file.path}`,
      {
        method: 'PUT',
        headers: {
          ...buildGitHubHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: `chore: scaffold ${file.path} from RepoStitch`,
          content: encodeUtf8ToBase64(file.content),
        }),
      },
      { maxRetries: 0 }
    );
    if (!putRes.ok) {
      const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
      throw new Error(
        errBody.message || `Failed pushing ${file.path} (${putRes.status}).`
      );
    }
  }

  return { htmlUrl: created.html_url, fullName: created.full_name };
}

export interface UserGitHubRepoOption {
  fullName: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  isPrivate: boolean;
  htmlUrl: string;
}

/**
 * Fetches repositories accessible to the authenticated GitHub user (owner or collaborator)
 * so they can select an existing repository when opening a pull request.
 */
export async function fetchUserRepos(token?: string | null): Promise<UserGitHubRepoOption[]> {
  const activeToken = token !== undefined ? token : getStoredGitHubToken();
  if (!activeToken) return [];

  const res = await fetch(
    'https://api.github.com/user/repos?affiliation=owner,collaborator&sort=updated&per_page=30',
    {
      headers: buildGitHubHeaders(activeToken),
    }
  );
  if (!res.ok) {
    throw formatGitHubPrError(res, await res.json().catch(() => ({})), 'load repositories');
  }

  const list = (await res.json()) as GitHubRepoApiResponse[];
  return list.map((item) => {
    const [fallbackOwner, fallbackRepo] = item.full_name.split('/');
    return {
      fullName: item.full_name,
      owner: item.owner?.login ?? fallbackOwner ?? '',
      repo: item.name ?? fallbackRepo ?? '',
      defaultBranch: item.default_branch || 'main',
      isPrivate: Boolean(item.private),
      htmlUrl: item.html_url,
    };
  });
}

function sanitizeGitBranchName(branch: string): string {
  return branch
    .trim()
    .replace(/^refs\/heads\//i, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._/-]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/\.{2,}/g, '-')
    .replace(/^[/.-]+|[/.-]+$/g, '');
}

function encodeBranchPath(branch: string): string {
  return branch
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function formatGitHubPrError(
  res: Response,
  body: { message?: string; errors?: Array<{ message?: string }> },
  action: string
): Error {
  const detail = body.errors?.[0]?.message || body.message || '';
  const remaining = res.headers.get('X-RateLimit-Remaining');
  if (
    res.status === 429 ||
    (res.status === 403 && (remaining === '0' || /rate limit/i.test(detail)))
  ) {
    const resetHeader = res.headers.get('X-RateLimit-Reset');
    const resetNote = resetHeader
      ? ` Resets at ${new Date(Number(resetHeader) * 1000).toLocaleTimeString()}.`
      : '';
    return new Error(`GitHub API rate limit exceeded while trying to ${action}.${resetNote}`);
  }
  if (res.status === 401) {
    return new Error(
      'GitHub token is invalid or expired (401 Unauthorized). Reconnect your PAT in Connect GitHub.'
    );
  }
  if (res.status === 403) {
    return new Error(
      `GitHub token lacks permission to ${action} (403 Forbidden). Ensure your PAT has "repo" scope (or "contents:write" and "pull_requests:write" for fine-grained tokens).`
    );
  }
  return new Error(detail || `GitHub API error (${res.status}) while trying to ${action}.`);
}

export interface PushPullRequestParams {
  token: string;
  owner: string;
  repo: string;
  baseBranch: string;
  branchName: string;
  title: string;
  body?: string;
  commitMessage?: string;
  files: Array<{ path: string; content: string }>;
}

export interface PushPullRequestResult {
  prUrl: string;
  prNumber: number;
  branchName: string;
  commitSha: string;
  fullName: string;
}

/**
 * Non-destructively creates a new feature branch from `baseBranch`, commits all
 * generated files in one atomic commit via the GitHub Git Data API, and opens
 * a Pull Request via the Pulls API.
 */
export async function pushProjectAsPullRequest(
  params: PushPullRequestParams
): Promise<PushPullRequestResult> {
  const { token, owner, repo, baseBranch, branchName, title, body, commitMessage, files } = params;

  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim();
  const cleanBase = baseBranch.trim() || 'main';
  const cleanBranch = sanitizeGitBranchName(branchName);
  const cleanTitle = title.trim();

  if (!token.trim()) {
    throw new Error('Connect a GitHub Personal Access Token before creating a pull request.');
  }
  if (!cleanOwner || !cleanRepo) {
    throw new Error('Select or enter a valid target repository in "owner/repo" format.');
  }
  if (!cleanBranch) {
    throw new Error('Enter a valid feature branch name (e.g. repostitch/my-app).');
  }
  if (cleanBranch === cleanBase) {
    throw new Error(
      `Feature branch name cannot match base branch "${cleanBase}". Choose a new branch name to keep the base branch untouched.`
    );
  }
  if (!cleanTitle) {
    throw new Error('Enter a title for the pull request.');
  }
  if (files.length === 0) {
    throw new Error('No project files were generated to include in the pull request.');
  }

  const fullName = `${cleanOwner}/${cleanRepo}`;
  const repoApiBase = `https://api.github.com/repos/${encodeURIComponent(cleanOwner)}/${encodeURIComponent(cleanRepo)}`;
  const jsonHeaders = {
    ...buildGitHubHeaders(token),
    'Content-Type': 'application/json',
  };

  // 1. Read the base branch ref SHA
  const refRes = await fetch(`${repoApiBase}/git/ref/heads/${encodeBranchPath(cleanBase)}`, {
    headers: buildGitHubHeaders(token),
  });
  const refBody = (await refRes.json().catch(() => ({}))) as {
    object?: { sha?: string };
    message?: string;
  };
  if (!refRes.ok || !refBody.object?.sha) {
    if (refRes.status === 404) {
      throw new Error(
        `Could not find branch "${cleanBase}" on ${fullName}. Verify the repository name and base branch.`
      );
    }
    throw formatGitHubPrError(refRes, refBody, `read base branch "${cleanBase}"`);
  }
  const baseCommitSha = refBody.object.sha;

  // 2. Read the base commit to obtain its tree SHA
  const baseCommitRes = await fetch(`${repoApiBase}/git/commits/${baseCommitSha}`, {
    headers: buildGitHubHeaders(token),
  });
  const baseCommitBody = (await baseCommitRes.json().catch(() => ({}))) as {
    tree?: { sha?: string };
    message?: string;
  };
  if (!baseCommitRes.ok || !baseCommitBody.tree?.sha) {
    throw formatGitHubPrError(baseCommitRes, baseCommitBody, 'read base commit tree');
  }
  const baseTreeSha = baseCommitBody.tree.sha;

  // 3. Create a single Git tree containing all generated files
  const treeRes = await fetch(`${repoApiBase}/git/trees`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: files.map((file) => ({
        path: file.path.replace(/^\/+/, ''),
        mode: '100644',
        type: 'blob',
        content: file.content,
      })),
    }),
  });
  const treeBody = (await treeRes.json().catch(() => ({}))) as {
    sha?: string;
    message?: string;
  };
  if (!treeRes.ok || !treeBody.sha) {
    throw formatGitHubPrError(treeRes, treeBody, 'create git tree');
  }

  // 4. Create one atomic commit on top of the base commit
  const commitRes = await fetch(`${repoApiBase}/git/commits`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      message: commitMessage?.trim() || `feat: ${cleanTitle}`,
      tree: treeBody.sha,
      parents: [baseCommitSha],
    }),
  });
  const commitBody = (await commitRes.json().catch(() => ({}))) as {
    sha?: string;
    message?: string;
  };
  if (!commitRes.ok || !commitBody.sha) {
    throw formatGitHubPrError(commitRes, commitBody, 'create commit');
  }
  const newCommitSha = commitBody.sha;

  // 5. Create the new feature branch ref pointing to the atomic commit
  const createRefRes = await fetch(`${repoApiBase}/git/refs`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      ref: `refs/heads/${cleanBranch}`,
      sha: newCommitSha,
    }),
  });
  const createRefBody = (await createRefRes.json().catch(() => ({}))) as {
    ref?: string;
    message?: string;
  };
  if (!createRefRes.ok) {
    if (createRefRes.status === 422 && /reference already exists/i.test(createRefBody.message || '')) {
      throw new Error(
        `Branch "${cleanBranch}" already exists on ${fullName}. Choose a different branch name.`
      );
    }
    throw formatGitHubPrError(createRefRes, createRefBody, `create branch "${cleanBranch}"`);
  }

  // 6. Open the Pull Request
  const prRes = await fetch(`${repoApiBase}/pulls`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: cleanTitle,
      head: cleanBranch,
      base: cleanBase,
      body:
        body?.trim() ||
        `Created from RepoStitch with ${files.length} stitched project files on branch \`${cleanBranch}\`.`,
    }),
  });
  const prBody = (await prRes.json().catch(() => ({}))) as {
    html_url?: string;
    number?: number;
    message?: string;
    errors?: Array<{ message?: string }>;
  };
  if (!prRes.ok || !prBody.html_url || !prBody.number) {
    throw formatGitHubPrError(prRes, prBody, 'open pull request');
  }

  return {
    prUrl: prBody.html_url,
    prNumber: prBody.number,
    branchName: cleanBranch,
    commitSha: newCommitSha,
    fullName,
  };
}

