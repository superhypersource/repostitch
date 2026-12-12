import type {
  FrameworkType,
  GitHubUser,
  RepoAccent,
  RepoItem,
} from '../types/repostitch';
import { analyzeRepoStack } from './stackAnalyzer';
import { extractRepoDossierSignals } from './slashGraphDossier';
import {
  createGitHostAdapter,
  getStoredHostToken,
  GITHUB_ORIGIN,
  LEGACY_GITHUB_TOKEN_KEY,
  parseGitRepoUrl,
  setStoredHostToken,
  type GitHostProvider,
  type ParsedGitRepo,
} from './gitHostAdapter';

export {
  createGitHostAdapter,
  detectGitHostProvider,
  getStoredHostToken,
  GITHUB_ORIGIN,
  HOST_TOKENS_STORAGE_KEY,
  listStoredHostOrigins,
  normalizeHostOrigin,
  parseGitRepoUrl,
  setStoredHostToken,
  type GitHostAdapter,
  type GitHostProvider,
  type NormalizedCommit,
  type NormalizedDiffFile,
  type NormalizedPullRequest,
  type NormalizedRepoMetadata,
  type NormalizedTreeEntry,
  type ParsedGitRepo,
} from './gitHostAdapter';

export const GITHUB_TOKEN_STORAGE_KEY = LEGACY_GITHUB_TOKEN_KEY;

export function getStoredGitHubToken(): string | null {
  return getStoredHostToken(GITHUB_ORIGIN);
}

export function setStoredGitHubToken(token: string | null): void {
  setStoredHostToken(GITHUB_ORIGIN, token);
}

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
  const parsed = parseGitRepoUrl(input);
  if (!parsed) return null;
  return {
    owner: parsed.owner,
    repo: parsed.repo,
    displaySlug: parsed.displaySlug,
  };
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

export async function validateGitHubToken(
  token: string,
  hostOrigin: string = GITHUB_ORIGIN,
  provider?: GitHostProvider
): Promise<GitHubUser> {
  const adapter = createGitHostAdapter(hostOrigin, provider);
  return adapter.validateToken(token);
}

export async function fetchUserPrivateRepos(
  token?: string | null,
  hostOrigin: string = GITHUB_ORIGIN,
  provider?: GitHostProvider
): Promise<RepoItem[]> {
  const adapter = createGitHostAdapter(hostOrigin, provider);
  const list = await adapter.fetchUserPrivateRepos(token);
  return list.map((item, idx) => {
    const accent: RepoAccent = idx % 2 === 0 ? 'primary' : 'secondary';
    const displaySlug =
      adapter.origin === GITHUB_ORIGIN ? item.fullName : `${adapter.host}/${item.fullName}`;
    return {
      id: displaySlug,
      slug: displaySlug,
      owner: item.owner,
      repo: item.name,
      url: item.htmlUrl,
      stars: item.stars,
      starsFormatted: formatStarCount(item.stars),
      defaultBranch: item.defaultBranch,
      branches: [item.defaultBranch],
      selectedBranch: item.defaultBranch,
      versionLabel: item.defaultBranch,
      framework: inferFramework(item.name, item.language, []),
      architectureLayer:
        item.language === 'Python' || item.language === 'Go' || item.language === 'Rust'
          ? 'API & Routing'
          : 'UI / Edge',
      detectedStacks: item.language ? [item.language] : ['TypeScript'],
      accent,
      isPublic: !item.isPrivate,
      description: item.description || `Private ${adapter.provider} repository.`,
      components: [
        {
          id: `${displaySlug}::src/components/index.tsx`,
          name: `${toHumanComponentName(item.name)} View`,
          filePath: 'src/components/index.tsx',
          sizeKb: 8,
          selected: true,
          category: 'ui',
          badgeText: 'Scan on Link',
          propsContract: {
            component: `${toHumanComponentName(item.name).replace(/\s+/g, '')}View`,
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
    provider?: GitHostProvider;
  }
): Promise<RepoItem> {
  const parsed = parseGitRepoUrl(input, { provider: options?.provider });
  if (!parsed) {
    throw new Error(
      `Invalid Git repository format: "${input}". Use owner/repo or a GitHub, GitLab, Forgejo, or Gitea URL.`
    );
  }

  const { owner, repo, displaySlug } = parsed;
  const adapter = createGitHostAdapter(parsed.origin, parsed.provider);
  const meta = await adapter.fetchRepoMetadata(parsed, options?.token);
  const targetBranch = options?.branchOverride || meta.defaultBranch || 'main';

  const [branchesRes, treeRes] = await Promise.allSettled([
    adapter.fetchBranches(parsed, options?.token),
    adapter.fetchTree(parsed, targetBranch, options?.token),
  ]);

  let branches: string[] = [meta.defaultBranch || 'main'];
  if (branchesRes.status === 'fulfilled' && branchesRes.value.length > 0) {
    branches = branchesRes.value;
    if (!branches.includes(targetBranch)) {
      branches = [targetBranch, ...branches];
    }
  }

  let treeItems: Array<{ path: string; type: 'blob' | 'tree'; size?: number }> = [];
  if (treeRes.status === 'rejected') {
    throw treeRes.reason;
  }
  treeItems = treeRes.value;

  // Single pass over treeItems to collect blobs, treePaths, and manifest/schema paths
  const blobs: Array<{ path: string; type: 'blob' | 'tree'; size?: number }> = [];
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
      const txt = await adapter.fetchFileContent(parsed, targetBranch, filePath, options?.token);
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
    language: meta.language,
    description: meta.description || '',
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
  const licenseMeta = classifyLicensePolicy(meta.licenseSpdx);

  return {
    id: displaySlug,
    slug: displaySlug,
    owner,
    repo,
    url: meta.htmlUrl || parsed.webUrl,
    stars: meta.stars,
    starsFormatted: formatStarCount(meta.stars),
    defaultBranch: meta.defaultBranch || 'main',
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
    isPublic: !meta.isPrivate,
    description: meta.description || 'Open-source repository linked into RepoStitch canvas.',
    topics: meta.topics,
    components: analysis.modules,
    mockDataMode: options?.existing?.mockDataMode ?? true,
    inheritTailwindTokens: options?.existing?.inheritTailwindTokens ?? true,
    overrideDarkTheme: options?.existing?.overrideDarkTheme ?? false,
    fetchStatus: 'live',
    statusNotice: analysis.modules.length === 0 ? 'No selectable modules found' : undefined,
    isRateLimited: false,
    fileTreeCount: blobs.length,
  };
}

function buildParsedFromOwnerRepo(
  owner: string,
  repo: string,
  hostOrigin?: string,
  provider?: GitHostProvider
): ParsedGitRepo {
  const input = hostOrigin ? `${hostOrigin.replace(/\/+$/, '')}/${owner}/${repo}` : `${owner}/${repo}`;
  return (
    parseGitRepoUrl(input, { provider }) ?? {
      provider: provider ?? 'github',
      host: 'github.com',
      origin: GITHUB_ORIGIN,
      owner,
      repo,
      namespacePath: owner,
      fullPath: `${owner}/${repo}`,
      displaySlug: `${owner}/${repo}`,
      webUrl: `${GITHUB_ORIGIN}/${owner}/${repo}`,
    }
  );
}

/**
 * Fetches the raw source code of a component from GitHub, GitLab, Forgejo, or Gitea.
 */
export async function fetchRepoComponentSource(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  token?: string | null,
  hostOrigin?: string,
  provider?: GitHostProvider
): Promise<string> {
  const parsed = buildParsedFromOwnerRepo(owner, repo, hostOrigin, provider);
  const adapter = createGitHostAdapter(parsed.origin, parsed.provider);
  return adapter.fetchFileContent(parsed, branch, filePath, token);
}

export async function fetchRepoContextForSynthesis(
  owner: string,
  repo: string,
  token?: string | null,
  hostOrigin?: string,
  provider?: GitHostProvider
): Promise<{ description: string; topics: string[]; readmeExcerpt: string }> {
  const parsed = buildParsedFromOwnerRepo(owner, repo, hostOrigin, provider);
  const adapter = createGitHostAdapter(parsed.origin, parsed.provider);

  const [metaRes, readmeRes] = await Promise.allSettled([
    adapter.fetchRepoMetadata(parsed, token),
    adapter.fetchReadme(parsed, token),
  ]);

  let description = '';
  let topics: string[] = [];
  if (metaRes.status === 'fulfilled') {
    description = metaRes.value.description ?? '';
    topics = metaRes.value.topics;
  }

  let readmeExcerpt = '';
  if (readmeRes.status === 'fulfilled' && readmeRes.value) {
    readmeExcerpt = readmeRes.value
      .replace(/```[\s\S]*?```/g, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);
  }

  return { description, topics, readmeExcerpt };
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
  const parsed = parseGitRepoUrl(input);
  const slug = parsed ? parsed.displaySlug : input.trim();
  const owner = parsed?.owner ?? slug.split('/')[0] ?? 'git';
  const repo = parsed?.repo ?? slug.split('/')[1] ?? slug;

  return {
    id: slug,
    slug,
    owner,
    repo,
    url: parsed?.webUrl ?? `https://github.com/${owner}/${repo}`,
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
    description: `Scanning stack & modules from ${slug}...`,
    components: [],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'loading',
    statusNotice: 'Analyzing stack & modules...',
  };
}

/**
 * Create a new repository on the target Git forge (defaults to GitHub) under the
 * authenticated user's account and commit the stitched project files.
 */
export async function pushProjectToNewGitHubRepo(params: {
  token: string;
  repoName: string;
  description: string;
  isPrivate: boolean;
  files: Array<{ path: string; content: string }>;
  hostOrigin?: string;
  provider?: GitHostProvider;
}): Promise<{ htmlUrl: string; fullName: string }> {
  const adapter = createGitHostAdapter(params.hostOrigin ?? GITHUB_ORIGIN, params.provider);
  return adapter.createRepoAndPushFiles(params);
}
