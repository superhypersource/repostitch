import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { slugify } from './db.mjs';

export const KNOWN_REPO_ALIASES = {
  'shadcn/ui': { owner: 'shadcn-ui', repo: 'ui', displaySlug: 'shadcn/ui' },
  'open-webui': { owner: 'open-webui', repo: 'open-webui', displaySlug: 'open-webui' },
  excalidraw: { owner: 'excalidraw', repo: 'excalidraw', displaySlug: 'excalidraw' },
  fumadocs: { owner: 'fuma-nama', repo: 'fumadocs', displaySlug: 'fumadocs' },
  'better-auth': { owner: 'better-auth', repo: 'better-auth', displaySlug: 'better-auth' },
  'radix-ui': { owner: 'radix-ui', repo: 'primitives', displaySlug: 'radix-ui' },
  tailwindcss: { owner: 'tailwindlabs', repo: 'tailwindcss', displaySlug: 'tailwindcss' },
};

export const DEFAULT_STITCH_LIMITS = {
  timeoutMs: 10_000,
  maxRepos: 6,
  maxFilesPerRepo: 10,
  maxTotalFiles: 40,
  maxFileBytes: 64 * 1024,
  maxTotalBytes: 768 * 1024,
};

const DEFAULT_CONFIG_PATH = path.join(os.homedir(), '.config', 'repostitch', 'config.json');

const README_CANDIDATES = new Set(['readme.md', 'readme.mdx', 'readme.txt']);
const ENV_EXAMPLE_CANDIDATES = new Set(['.env.example', '.env.sample', '.env.template']);
const MANIFEST_FILES = new Set([
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'cargo.toml',
  'go.mod',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'tsconfig.json',
  'vite.config.ts',
  'vite.config.js',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
]);

const IGNORED_PATH_RE =
  /(^|\/)(node_modules|dist|build|\.git|vendor|target|__pycache__|\.next|coverage|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|cargo\.lock)(\/|$)/i;
const TEXT_SOURCE_EXT_RE =
  /\.(tsx|jsx|ts|js|mjs|cjs|vue|svelte|astro|py|rs|go|html|css|scss|json|md|mdx|toml|ya?ml|sql|prisma|sh|txt)$/i;
const MODULE_EXT_RE = /\.(tsx|jsx|vue|svelte|astro|mjs|js|ts|py|rs|go|html)$/i;

const PKG_NEXT_RE = /"next"\s*:/;
const PKG_ASTRO_RE = /"astro"\s*:/;
const PKG_SVELTE_RE = /"svelte"\s*:/;
const PKG_VUE_RE = /"vue"\s*:/;
const PKG_REACT_RE = /"react"\s*:/;
const PKG_TAILWIND_RE = /"tailwindcss"\s*:/;

const FASTAPI_RE = /fastapi/;
const STREAMLIT_RE = /streamlit/;
const MCP_TEXT_RE = /@modelcontextprotocol|fastmcp|mcp-server|\bmcp\b/;
const AGENTS_TEXT_RE = /langchain|langgraph|crewai|autogen|openai|anthropic|agent/;
const AGENTS_PATH_RE = /(^|\/)(agents?|prompts?|llm)\//;
const API_ROUTE_PATH_RE = /(^|\/)(routes?|api|endpoints?)\//;
const UI_FOLDERS_RE = /(^|\/)(src|components|pages|app|ui|widgets)\/.*\.(tsx|jsx|vue|svelte|astro|js|mjs|html)$/i;
const UI_IGNORE_RE = /(\.test\.|\.spec\.|\.stories\.|tailwind\.config|vite\.config|postcss\.config)/i;
const PRIMARY_UI_EXT_RE = /\.(tsx|jsx|vue|svelte|astro)$/i;
const SECONDARY_UI_EXT_RE = /\.(js|mjs|html)$/i;
const ROOT_VANILLA_RE = /^(index\.html|app\.js|main\.js|script\.js)$/i;
const CAPABILITY_IGNORE_RE = /(^|\/)(__init__\.py|test_|tests\/|spec)/i;

const CAPABILITY_GROUPS = [
  {
    regex: /(^|\/)(agents?|prompts?|chains?|workflows?)\/.*\.(py|ts|js|rs|go)$/i,
    kind: 'agent',
    badge: 'Agent',
  },
  {
    regex: /(^|\/)(tools?|mcp|plugins?)\/.*\.(py|ts|js|rs|go)$/i,
    kind: 'tool',
    badge: 'Tool',
  },
  {
    regex: /(^|\/)(routes?|api|endpoints?|server|handlers?|controllers?)\/.*\.(py|ts|js|rs|go)$/i,
    kind: 'api',
    badge: 'API',
  },
  {
    regex: /(^|\/)(cmd|cli|src)\/.*\.(py|rs|go)$/i,
    kind: 'tool',
    badge: null,
  },
];

export class StitchEngineError extends Error {
  constructor(code, message, { status = 502, repo = null, details = undefined } = {}) {
    super(message);
    this.name = 'StitchEngineError';
    this.code = code;
    this.status = status;
    this.repo = repo;
    if (details !== undefined) {
      this.details = details;
    }
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      status: this.status,
      ...(this.repo ? { repo: this.repo } : {}),
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export function resolveGitHubToken(explicitToken, configPath = DEFAULT_CONFIG_PATH) {
  if (typeof explicitToken === 'string' && explicitToken.trim()) {
    return explicitToken.trim();
  }
  const envToken =
    process.env.REPOSTITCH_GITHUB_TOKEN ||
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    '';
  if (envToken.trim()) {
    return envToken.trim();
  }
  try {
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const fileToken = parsed?.github_token || parsed?.githubToken || '';
      if (typeof fileToken === 'string' && fileToken.trim()) {
        return fileToken.trim();
      }
    }
  } catch {
    // Ignore unreadable or malformed config file
  }
  return null;
}

export function parseGitHubRepoRef(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  const normalizedKey = trimmed.toLowerCase();
  if (KNOWN_REPO_ALIASES[normalizedKey]) {
    return { ...KNOWN_REPO_ALIASES[normalizedKey] };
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
    if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
      return null;
    }
    return {
      owner,
      repo,
      displaySlug: `${owner}/${repo}`,
    };
  }

  if (parts.length === 1 && KNOWN_REPO_ALIASES[parts[0].toLowerCase()]) {
    return { ...KNOWN_REPO_ALIASES[parts[0].toLowerCase()] };
  }

  return null;
}

export function sanitizeRepoRelativePath(rawPath) {
  const normalized = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0')) return null;
  const segments = normalized.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      return null;
    }
  }
  return segments.join('/');
}

function classifyLicensePolicy(spdxRaw) {
  const spdx = typeof spdxRaw === 'string' ? spdxRaw.trim() : '';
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

function toHumanModuleName(rawPath) {
  const fileName = rawPath.split('/').pop() ?? rawPath;
  const base = fileName.replace(MODULE_EXT_RE, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function cleanReadmeSummary(readmeText) {
  if (!readmeText) return '';
  return readmeText
    .slice(0, 2500)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

export function analyzeRepoStackNode({
  repoName,
  repoSlug,
  language,
  description = '',
  blobs = [],
  packageJsonText = '',
  pyprojectText = '',
  cargoTomlText = '',
  goModText = '',
  readmeText = '',
}) {
  const combinedText = `${repoName} ${description} ${packageJsonText} ${pyprojectText} ${cargoTomlText} ${goModText} ${readmeText.slice(
    0,
    1800
  )}`.toLowerCase();

  const detectedStacks = [];

  let hasNext = PKG_NEXT_RE.test(packageJsonText);
  let hasAstro = PKG_ASTRO_RE.test(packageJsonText);
  let hasSvelte = PKG_SVELTE_RE.test(packageJsonText);
  let hasVue = PKG_VUE_RE.test(packageJsonText);
  let hasReact = PKG_REACT_RE.test(packageJsonText);
  let hasTailwind = PKG_TAILWIND_RE.test(packageJsonText);
  let hasHtmlFile = false;
  let hasJsOrMjsFile = false;
  const hasPackageJson = packageJsonText.length > 0;

  let hasPython = Boolean(pyprojectText) || language === 'Python';
  const hasFastApi = FASTAPI_RE.test(combinedText);
  const hasStreamlit = STREAMLIT_RE.test(combinedText);
  let hasRust = Boolean(cargoTomlText) || language === 'Rust';
  let hasGo = Boolean(goModText) || language === 'Go';
  let hasMcp = MCP_TEXT_RE.test(combinedText);
  let hasDocker = false;
  let hasAgents = AGENTS_TEXT_RE.test(combinedText);
  let hasApiRoutePath = false;

  const primaryUi = [];
  const secondaryUi = [];
  const rootVanilla = [];
  const capabilityBuckets = [[], [], [], []];

  for (const b of blobs) {
    const filePath = b.path;
    const lower = filePath.toLowerCase();

    if (!hasNext && lower.includes('next.config.')) hasNext = true;
    if (!hasAstro && lower.endsWith('.astro')) hasAstro = true;
    if (!hasSvelte && lower.endsWith('.svelte')) hasSvelte = true;
    if (!hasVue && lower.endsWith('.vue')) hasVue = true;
    if (!hasReact && (lower.endsWith('.tsx') || lower.endsWith('.jsx'))) hasReact = true;
    if (!hasTailwind && lower.includes('tailwind.config.')) hasTailwind = true;
    if (!hasHtmlFile && lower.endsWith('.html')) hasHtmlFile = true;
    if (!hasJsOrMjsFile && hasPackageJson && (lower.endsWith('.js') || lower.endsWith('.mjs'))) {
      hasJsOrMjsFile = true;
    }
    if (!hasPython && (lower.endsWith('.py') || lower === 'requirements.txt')) hasPython = true;
    if (!hasRust && lower.endsWith('.rs')) hasRust = true;
    if (!hasGo && lower.endsWith('.go')) hasGo = true;
    if (!hasMcp && lower.includes('mcp')) hasMcp = true;
    if (!hasDocker && (lower.endsWith('dockerfile') || lower.includes('docker-compose'))) hasDocker = true;
    if (!hasAgents && AGENTS_PATH_RE.test(lower)) hasAgents = true;
    if (!hasApiRoutePath && API_ROUTE_PATH_RE.test(lower)) hasApiRoutePath = true;

    if (primaryUi.length < 6 && UI_FOLDERS_RE.test(filePath) && !UI_IGNORE_RE.test(filePath)) {
      if (PRIMARY_UI_EXT_RE.test(filePath)) {
        primaryUi.push(b);
      } else if (secondaryUi.length < 6 && SECONDARY_UI_EXT_RE.test(filePath)) {
        secondaryUi.push(b);
      }
    }

    if (
      rootVanilla.length < 4 &&
      primaryUi.length === 0 &&
      secondaryUi.length === 0 &&
      ROOT_VANILLA_RE.test(filePath)
    ) {
      rootVanilla.push(b);
    }

    const needAnyCapability =
      capabilityBuckets[0].length < 3 ||
      capabilityBuckets[1].length < 3 ||
      capabilityBuckets[2].length < 3 ||
      capabilityBuckets[3].length < 3;
    if (needAnyCapability) {
      let capabilityIgnored;
      for (let i = 0; i < CAPABILITY_GROUPS.length; i += 1) {
        if (capabilityBuckets[i].length < 3 && CAPABILITY_GROUPS[i].regex.test(filePath)) {
          if (capabilityIgnored === undefined) {
            capabilityIgnored = CAPABILITY_IGNORE_RE.test(filePath);
          }
          if (capabilityIgnored) break;
          capabilityBuckets[i].push(b);
        }
      }
    }
  }

  const hasVanillaHtmlJs =
    !hasReact && !hasVue && !hasSvelte && !hasAstro && (hasHtmlFile || hasJsOrMjsFile);

  if (hasNext) detectedStacks.push('Next.js');
  if (hasReact) detectedStacks.push('React');
  if (hasVue) detectedStacks.push('Vue');
  if (hasSvelte) detectedStacks.push('Svelte');
  if (hasAstro) detectedStacks.push('Astro');
  if (hasVanillaHtmlJs) detectedStacks.push('Vanilla JS');
  if (hasTailwind) detectedStacks.push('Tailwind CSS');
  if (hasPython) {
    if (hasFastApi) detectedStacks.push('FastAPI');
    else if (hasStreamlit) detectedStacks.push('Streamlit');
    else detectedStacks.push('Python');
  }
  if (hasRust) detectedStacks.push('Rust');
  if (hasGo) detectedStacks.push('Go');
  if (hasMcp) detectedStacks.push('MCP');
  if (hasDocker) detectedStacks.push('Docker');
  if (hasAgents) detectedStacks.push('AI Agents');

  if (detectedStacks.length === 0 && language) {
    detectedStacks.push(language);
  }

  let framework = 'TypeScript';
  if (hasMcp && !hasReact && !hasVue && !hasSvelte) framework = 'MCP';
  else if (hasNext) framework = 'Next.js';
  else if (hasReact) framework = 'React';
  else if (hasVue) framework = 'Vue';
  else if (hasSvelte) framework = 'Svelte';
  else if (hasAstro) framework = 'Astro';
  else if (hasPython) framework = 'Python';
  else if (hasRust) framework = 'Rust';
  else if (hasGo) framework = 'Go';
  else if (hasVanillaHtmlJs) framework = 'Vanilla JS';

  let architectureLayer = 'UI / Edge';
  if (hasMcp) {
    architectureLayer = 'Tools / MCP';
  } else if (hasAgents && !hasReact && !hasVue && !hasSvelte) {
    architectureLayer = 'AI Agents';
  } else if (
    (hasFastApi || hasGo || hasRust || hasApiRoutePath) &&
    !hasReact &&
    !hasVue &&
    !hasSvelte
  ) {
    architectureLayer = 'API & Routing';
  } else if (hasDocker && !hasReact && !hasVue && !hasSvelte && !hasPython) {
    architectureLayer = 'Data & Infra';
  } else if (
    !hasReact &&
    !hasVue &&
    !hasSvelte &&
    !hasAstro &&
    !hasVanillaHtmlJs &&
    (hasPython || hasRust || hasGo)
  ) {
    architectureLayer = hasAgents ? 'AI Agents' : 'API & Routing';
  }

  const modules = [];
  const seenIds = new Set();

  const pushModule = (filePath, kind, badgeText, sizeBytes) => {
    const id = `${repoSlug}::${filePath}`;
    if (seenIds.has(id) || modules.length >= 10) return;
    seenIds.add(id);
    const name = toHumanModuleName(filePath);
    const sizeKb = Math.max(1, Math.round((sizeBytes ?? 3072) / 1024));
    modules.push({
      id,
      name,
      filePath,
      sizeKb,
      selected: modules.length < 3,
      category: kind,
      badgeText: modules.length === 0 ? 'Primary' : badgeText,
    });
  };

  for (const f of [...primaryUi, ...secondaryUi].slice(0, 6)) {
    const ext = f.path.split('.').pop()?.toUpperCase() || 'UI';
    pushModule(f.path, 'ui', ext, f.size);
  }
  if (modules.length === 0) {
    for (const f of rootVanilla) {
      pushModule(f.path, 'ui', 'Vanilla', f.size);
    }
  }
  for (let i = 0; i < CAPABILITY_GROUPS.length; i += 1) {
    const group = CAPABILITY_GROUPS[i];
    const badge = group.badge ?? (language || 'Core');
    for (const f of capabilityBuckets[i]) {
      pushModule(f.path, group.kind, badge, f.size);
    }
  }

  return {
    framework,
    architectureLayer,
    detectedStacks: detectedStacks.slice(0, 5),
    readmeSummary: cleanReadmeSummary(readmeText),
    modules,
  };
}

function collectContainerSignals(repos) {
  const combined = repos
    .map(
      (r) =>
        `${r.slug} ${r.framework} ${r.architectureLayer} ${(r.detectedStacks || []).join(' ')} ${r.description || ''} ${(r.topics || []).join(' ')}`
    )
    .join(' ')
    .toLowerCase();

  return {
    hasApiOrBackend:
      repos.some((r) => r.architectureLayer === 'API & Routing') ||
      /\b(fastapi|express|gin|rust|go|python|api|backend)\b/.test(combined),
    hasAiAgents:
      repos.some((r) => r.architectureLayer === 'AI Agents') ||
      /\b(ai|agent|llm|langchain|langgraph|openai|anthropic|ollama|rag|chat)\b/.test(combined),
    hasMcpTools:
      repos.some((r) => r.architectureLayer === 'Tools / MCP' || r.framework === 'MCP') ||
      /\bmcp\b/.test(combined),
    hasDataOrDb:
      repos.some((r) => r.architectureLayer === 'Data & Infra') ||
      /\b(postgres|postgresql|mongo|mongodb|redis|sql|chroma|vector|database)\b/.test(combined),
    hasFrontendUi:
      repos.some((r) => r.architectureLayer === 'UI / Edge') ||
      /\b(react|next|vue|svelte|astro|tailwind|bootstrap)\b/.test(combined),
  };
}

export function analyzeStitchPossibilitiesNode(repos) {
  if (!Array.isArray(repos) || repos.length === 0) return [];
  const signals = collectContainerSignals(repos);
  const suggestions = [];

  if (signals.hasApiOrBackend && !signals.hasFrontendUi) {
    suggestions.push({
      id: 'admin-dashboard',
      title: 'Auto-Generated Admin & Telemetry Dashboard',
      description:
        'Attach a dark-mode React + Tailwind operator console over your detected backend endpoints.',
      recommendedStack: 'React + Tailwind + Vite',
      category: 'ui',
    });
  }
  if (signals.hasFrontendUi && !signals.hasApiOrBackend) {
    suggestions.push({
      id: 'companion-api',
      title: 'Companion FastAPI / Express Gateway',
      description:
        'Pair your stitched UI components with a containerized REST/SSE backend for real persistence.',
      recommendedStack: 'FastAPI + PostgreSQL',
      category: 'api',
    });
  }
  if (!signals.hasAiAgents) {
    suggestions.push({
      id: 'local-ai-copilot',
      title: 'Private Local AI Copilot (Ollama)',
      description:
        'Add an offline Ollama LLM container so users can query app workflows without external API leaks.',
      recommendedStack: 'Ollama + FastAPI',
      category: 'ai',
    });
  } else {
    suggestions.push({
      id: 'vector-memory-rag',
      title: 'RAG Vector Memory Layer (ChromaDB)',
      description:
        'Give your detected AI/agent modules persistent document retrieval via a sidecar vector store.',
      recommendedStack: 'ChromaDB + Ollama',
      category: 'ai',
    });
  }
  if (signals.hasMcpTools) {
    suggestions.push({
      id: 'mcp-tool-workbench',
      title: 'Interactive MCP Tool Inspector & Runner',
      description:
        'Expose detected MCP tool contracts as executable actions inside a unified operator workspace.',
      recommendedStack: 'MCP Bridge + WebContainer',
      category: 'api',
    });
  }
  suggestions.push({
    id: 'docker-devcontainer-pack',
    title: 'Zero-Setup Docker & DevContainer Bundle',
    description:
      'Export a turnkey Dockerfile, docker-compose.yml, and .devcontainer for local or Codespaces execution.',
    recommendedStack: 'Docker Compose + DevContainer',
    category: 'infra',
  });

  return suggestions.slice(0, 4);
}

export function buildContainerBundleFilesNode({ projectName, slugifiedTitle, repos }) {
  const signals = collectContainerSignals(repos);

  const dockerfile = [
    'FROM node:22-alpine AS builder',
    'WORKDIR /app',
    'COPY package*.json ./',
    'RUN npm install',
    'COPY . .',
    'RUN npm run build',
    '',
    'FROM nginx:1.27-alpine',
    'COPY nginx.conf /etc/nginx/conf.d/default.conf',
    'COPY --from=builder /app/dist /usr/share/nginx/html',
    'EXPOSE 80',
    'CMD ["nginx", "-g", "daemon off;"]',
    '',
  ].join('\n');

  const nginxConf = [
    'server {',
    '  listen 80;',
    '  server_name _;',
    '  root /usr/share/nginx/html;',
    '  index index.html;',
    '',
    '  add_header Cross-Origin-Opener-Policy "same-origin" always;',
    '  add_header Cross-Origin-Embedder-Policy "credentialless" always;',
    '',
    '  location / {',
    '    try_files $uri $uri/ /index.html;',
    '  }',
    '}',
    '',
  ].join('\n');

  const serviceBlocks = [
    [
      '  web:',
      '    build: .',
      `    container_name: ${slugifiedTitle}-web`,
      '    restart: unless-stopped',
      '    ports:',
      '      - "3000:80"',
      '    networks:',
      '      - repostitch-net',
    ].join('\n'),
  ];

  const volumes = [];
  const forwardPorts = [3000];

  if (signals.hasDataOrDb || signals.hasApiOrBackend) {
    serviceBlocks.push(
      [
        '  postgres:',
        '    image: postgres:16-alpine',
        '    restart: unless-stopped',
        '    environment:',
        '      POSTGRES_USER: ${POSTGRES_USER:-repostitch}',
        '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-repostitch}',
        `      POSTGRES_DB: \${POSTGRES_DB:-${slugifiedTitle.replace(/-/g, '_')}}`,
        '    ports:',
        '      - "5432:5432"',
        '    volumes:',
        '      - postgres_data:/var/lib/postgresql/data',
        '    networks:',
        '      - repostitch-net',
      ].join('\n')
    );
    volumes.push('  postgres_data:');
    forwardPorts.push(5432);
  }

  if (signals.hasAiAgents) {
    serviceBlocks.push(
      [
        '  ollama:',
        '    image: ollama/ollama:latest',
        '    restart: unless-stopped',
        '    ports:',
        '      - "11434:11434"',
        '    volumes:',
        '      - ollama_data:/root/.ollama',
        '    networks:',
        '      - repostitch-net',
      ].join('\n')
    );
    volumes.push('  ollama_data:');
    forwardPorts.push(11434);
  }

  const composeParts = [
    'services:',
    serviceBlocks.join('\n\n'),
    '',
    'networks:',
    '  repostitch-net:',
    '    driver: bridge',
  ];

  if (volumes.length > 0) {
    composeParts.push('', 'volumes:', ...volumes);
  }

  const devcontainer = {
    name: `${projectName} (RepoStitch Container)`,
    image: 'mcr.microsoft.com/devcontainers/javascript-node:22',
    forwardPorts: [...new Set([5173, ...forwardPorts])],
    postCreateCommand: 'npm install',
    customizations: {
      vscode: {
        extensions: [
          'dbaeumer.vscode-eslint',
          'bradlc.vscode-tailwindcss',
          'ms-azuretools.vscode-docker',
        ],
      },
    },
  };

  return [
    { path: 'Dockerfile', content: dockerfile },
    { path: 'nginx.conf', content: nginxConf },
    { path: 'docker-compose.yml', content: `${composeParts.join('\n')}\n` },
    {
      path: '.devcontainer/devcontainer.json',
      content: `${JSON.stringify(devcontainer, null, 2)}\n`,
    },
  ];
}

function buildGitHubHeaders(token, accept = 'application/vnd.github+json') {
  const headers = {
    Accept: accept,
    'User-Agent': 'RepoStitch-Engine/1.0',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs, repoSlug) {
  try {
    return await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new StitchEngineError(
        'fetch_timeout',
        `Timed out after ${timeoutMs}ms while fetching "${repoSlug}".`,
        { status: 504, repo: repoSlug }
      );
    }
    throw new StitchEngineError(
      'fetch_failed',
      `Network error while fetching "${repoSlug}": ${err instanceof Error ? err.message : String(err)}`,
      { status: 502, repo: repoSlug }
    );
  }
}

async function fetchRawFileContent({
  owner,
  repo,
  branch,
  filePath,
  token,
  fetchImpl,
  timeoutMs,
  maxFileBytes,
  repoSlug,
}) {
  const safePath = sanitizeRepoRelativePath(filePath);
  if (!safePath) return null;

  const encodedPath = safePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  const contentsUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`;

  const res = await fetchWithTimeout(
    fetchImpl,
    contentsUrl,
    { headers: buildGitHubHeaders(token, 'application/vnd.github.raw+json') },
    timeoutMs,
    repoSlug
  );

  if (res.status === 403 || res.status === 429) {
    throw new StitchEngineError(
      'rate_limited',
      `GitHub API rate limit reached while fetching "${safePath}" from "${repoSlug}". Set GITHUB_TOKEN for higher limits.`,
      { status: 429, repo: repoSlug }
    );
  }

  let text = null;
  if (res.ok) {
    text = await res.text();
  } else if (!token) {
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/${encodeURIComponent(branch)}/${encodedPath}`;
    const rawRes = await fetchWithTimeout(
      fetchImpl,
      rawUrl,
      { headers: { 'User-Agent': 'RepoStitch-Engine/1.0' } },
      timeoutMs,
      repoSlug
    );
    if (rawRes.ok) {
      text = await rawRes.text();
    }
  }

  if (text === null) return null;
  const byteLength = Buffer.byteLength(text, 'utf8');
  if (byteLength > maxFileBytes) {
    return null;
  }
  return { path: safePath, content: text, bytes: byteLength };
}

function selectFilesToFetch(blobs, modules, maxFilesPerRepo, maxFileBytes) {
  const selected = [];
  const seen = new Set();

  const tryAdd = (blobPath, size) => {
    if (selected.length >= maxFilesPerRepo) return;
    const safe = sanitizeRepoRelativePath(blobPath);
    if (!safe || seen.has(safe)) return;
    if (IGNORED_PATH_RE.test(safe)) return;
    if (typeof size === 'number' && size > maxFileBytes) return;
    const lower = safe.toLowerCase();
    const baseName = lower.split('/').pop() || '';
    if (!MANIFEST_FILES.has(baseName) && !README_CANDIDATES.has(lower) && !TEXT_SOURCE_EXT_RE.test(safe)) {
      return;
    }
    seen.add(safe);
    selected.push(safe);
  };

  // 1. Key root manifests & README first
  for (const b of blobs) {
    const lower = b.path.toLowerCase();
    if (
      lower === 'package.json' ||
      lower === 'pyproject.toml' ||
      lower === 'requirements.txt' ||
      lower === 'cargo.toml' ||
      lower === 'go.mod' ||
      README_CANDIDATES.has(lower) ||
      ENV_EXAMPLE_CANDIDATES.has(lower)
    ) {
      tryAdd(b.path, b.size);
    }
  }

  // 2. Detected primary modules (UI components, API routes, agent/MCP tools)
  const blobSizeByPath = new Map(blobs.map((b) => [b.path, b.size]));
  for (const mod of modules) {
    if (!mod.filePath.includes('#')) {
      tryAdd(mod.filePath, blobSizeByPath.get(mod.filePath));
    }
  }

  // 3. Remaining relevant source files up to maxFilesPerRepo
  for (const b of blobs) {
    if (selected.length >= maxFilesPerRepo) break;
    tryAdd(b.path, b.size);
  }

  return selected;
}

export async function fetchAndAnalyzeRepository(input, options = {}) {
  const parsed = parseGitHubRepoRef(input);
  if (!parsed) {
    throw new StitchEngineError(
      'invalid_repo',
      `Invalid GitHub repository format: "${input}". Use owner/repo, a known alias, or a github.com URL.`,
      { status: 422, repo: String(input || '') }
    );
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new StitchEngineError('fetch_failed', 'Global fetch implementation is unavailable.', {
      status: 500,
      repo: parsed.displaySlug,
    });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_STITCH_LIMITS.timeoutMs;
  const maxFilesPerRepo = options.maxFilesPerRepo ?? DEFAULT_STITCH_LIMITS.maxFilesPerRepo;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_STITCH_LIMITS.maxFileBytes;
  const token = resolveGitHubToken(options.githubToken, options.configPath);
  const headers = buildGitHubHeaders(token);

  const { owner, repo, displaySlug } = parsed;
  const repoRes = await fetchWithTimeout(
    fetchImpl,
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { headers },
    timeoutMs,
    displaySlug
  );

  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      throw new StitchEngineError(
        'repo_not_found',
        `Repository "${owner}/${repo}" was not found (or is private; set GITHUB_TOKEN for private access).`,
        { status: 404, repo: displaySlug }
      );
    }
    if (repoRes.status === 403 || repoRes.status === 429) {
      throw new StitchEngineError(
        'rate_limited',
        `GitHub API rate limit reached while fetching "${owner}/${repo}". Set GITHUB_TOKEN for higher limits.`,
        { status: 429, repo: displaySlug }
      );
    }
    throw new StitchEngineError(
      'fetch_failed',
      `GitHub API returned HTTP ${repoRes.status} for "${owner}/${repo}".`,
      { status: 502, repo: displaySlug }
    );
  }

  const repoJson = await repoRes.json();
  const branch = options.branch || repoJson.default_branch || 'main';

  const treeRes = await fetchWithTimeout(
    fetchImpl,
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers },
    timeoutMs,
    displaySlug
  );

  if (!treeRes.ok) {
    if (treeRes.status === 403 || treeRes.status === 429) {
      throw new StitchEngineError(
        'rate_limited',
        `GitHub API rate limit reached while reading tree for "${owner}/${repo}".`,
        { status: 429, repo: displaySlug }
      );
    }
    if (treeRes.status === 404) {
      throw new StitchEngineError(
        'repo_not_found',
        `Branch "${branch}" or git tree not found for "${owner}/${repo}".`,
        { status: 404, repo: displaySlug }
      );
    }
    throw new StitchEngineError(
      'fetch_failed',
      `GitHub tree API returned HTTP ${treeRes.status} for "${owner}/${repo}".`,
      { status: 502, repo: displaySlug }
    );
  }

  const treeJson = await treeRes.json();
  const blobs = Array.isArray(treeJson.tree)
    ? treeJson.tree.filter((item) => item && item.type === 'blob' && typeof item.path === 'string')
    : [];

  let pkgPath;
  let pyprojectPath;
  let cargoPath;
  let goModPath;
  let readmePath;

  for (const item of blobs) {
    const lower = item.path.toLowerCase();
    if (!pkgPath && lower === 'package.json') pkgPath = item.path;
    else if (!pyprojectPath && lower === 'pyproject.toml') pyprojectPath = item.path;
    else if (!cargoPath && lower === 'cargo.toml') cargoPath = item.path;
    else if (!goModPath && lower === 'go.mod') goModPath = item.path;
    else if (!readmePath && README_CANDIDATES.has(lower)) readmePath = item.path;
  }

  const manifestCache = new Map();
  const fetchManifest = async (filePath) => {
    if (!filePath) return '';
    const fetched = await fetchRawFileContent({
      owner,
      repo,
      branch,
      filePath,
      token,
      fetchImpl,
      timeoutMs,
      maxFileBytes,
      repoSlug: displaySlug,
    });
    if (fetched) {
      manifestCache.set(fetched.path, fetched);
      return fetched.content;
    }
    return '';
  };

  const [packageJsonText, pyprojectText, cargoTomlText, goModText, readmeText] = await Promise.all([
    fetchManifest(pkgPath),
    fetchManifest(pyprojectPath),
    fetchManifest(cargoPath),
    fetchManifest(goModPath),
    fetchManifest(readmePath),
  ]);

  const analysis = analyzeRepoStackNode({
    repoName: repo,
    repoSlug: displaySlug,
    language: repoJson.language || null,
    description: repoJson.description || '',
    blobs,
    packageJsonText,
    pyprojectText,
    cargoTomlText,
    goModText,
    readmeText,
  });

  const licenseMeta = classifyLicensePolicy(
    repoJson.license?.spdx_id ?? repoJson.license?.name ?? null
  );

  const selectedPaths = selectFilesToFetch(blobs, analysis.modules, maxFilesPerRepo, maxFileBytes);
  const fetchedFiles = [];

  if (options.includeFiles !== false) {
    for (const filePath of selectedPaths) {
      if (manifestCache.has(filePath)) {
        fetchedFiles.push(manifestCache.get(filePath));
        continue;
      }
      const fetched = await fetchRawFileContent({
        owner,
        repo,
        branch,
        filePath,
        token,
        fetchImpl,
        timeoutMs,
        maxFileBytes,
        repoSlug: displaySlug,
      });
      if (fetched) {
        fetchedFiles.push(fetched);
      }
    }
  }

  return {
    slug: displaySlug,
    owner,
    repo,
    url: repoJson.html_url || `https://github.com/${owner}/${repo}`,
    branch,
    stars: repoJson.stargazers_count ?? 0,
    language: repoJson.language || null,
    description: repoJson.description || '',
    topics: Array.isArray(repoJson.topics) ? repoJson.topics : [],
    licenseSpdx: licenseMeta.licenseSpdx,
    licensePolicy: licenseMeta.licensePolicy,
    framework: analysis.framework,
    architectureLayer: analysis.architectureLayer,
    detectedStacks: analysis.detectedStacks,
    readmeSummary: analysis.readmeSummary,
    modules: analysis.modules,
    fileTreeCount: blobs.length,
    fetchedFiles,
  };
}

export async function analyzeRepositories(repoInputs, options = {}) {
  const startedAt = Date.now();
  const normalizedInputs = Array.isArray(repoInputs)
    ? repoInputs.map((r) => String(r || '').trim()).filter(Boolean)
    : [];

  if (normalizedInputs.length === 0) {
    throw new StitchEngineError('invalid_repo', 'At least one repository slug or URL is required.', {
      status: 422,
    });
  }

  const maxRepos = options.maxRepos ?? DEFAULT_STITCH_LIMITS.maxRepos;
  if (normalizedInputs.length > maxRepos) {
    throw new StitchEngineError(
      'limits_exceeded',
      `Too many repositories requested (${normalizedInputs.length}); maximum is ${maxRepos}.`,
      { status: 422 }
    );
  }

  const repos = [];
  for (const input of normalizedInputs) {
    const repoResult = await fetchAndAnalyzeRepository(input, {
      ...options,
      includeFiles: false,
    });
    repos.push(repoResult);
  }

  const possibilities = analyzeStitchPossibilitiesNode(repos);
  return {
    repos,
    possibilities,
    durationMs: Math.max(1, Date.now() - startedAt),
  };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function serializeJsValue(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export async function stitchRepositories(
  {
    projectName = 'RepoStitch App',
    projectId = 'local',
    buildId = 'bld_local',
    repos: repoInputs = [],
    preset = 'framer',
    description = '',
  },
  options = {}
) {
  const startedAt = Date.now();
  const normalizedInputs = Array.isArray(repoInputs)
    ? repoInputs.map((r) => String(r || '').trim()).filter(Boolean)
    : [];

  if (normalizedInputs.length === 0) {
    throw new StitchEngineError('invalid_repo', 'At least one repository slug or URL is required.', {
      status: 422,
    });
  }

  const maxRepos = options.maxRepos ?? DEFAULT_STITCH_LIMITS.maxRepos;
  const maxTotalFiles = options.maxTotalFiles ?? DEFAULT_STITCH_LIMITS.maxTotalFiles;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_STITCH_LIMITS.maxTotalBytes;

  if (normalizedInputs.length > maxRepos) {
    throw new StitchEngineError(
      'limits_exceeded',
      `Too many repositories requested (${normalizedInputs.length}); maximum is ${maxRepos}.`,
      { status: 422 }
    );
  }

  const analyzedRepos = [];
  const stitchedRepoFiles = [];
  let totalFetchedBytes = 0;
  let totalFetchedFiles = 0;

  for (const input of normalizedInputs) {
    const repoData = await fetchAndAnalyzeRepository(input, {
      ...options,
      includeFiles: true,
    });

    const repoDir = slugify(`${repoData.owner}-${repoData.repo}`);
    const keptFiles = [];

    for (const file of repoData.fetchedFiles) {
      if (totalFetchedFiles >= maxTotalFiles) break;
      if (totalFetchedBytes + file.bytes > maxTotalBytes) continue;
      const targetPath = `repos/${repoDir}/${file.path}`;
      stitchedRepoFiles.push({ path: targetPath, content: file.content });
      keptFiles.push({
        sourcePath: file.path,
        bundlePath: targetPath,
        bytes: file.bytes,
      });
      totalFetchedFiles += 1;
      totalFetchedBytes += file.bytes;
    }

    analyzedRepos.push({
      slug: repoData.slug,
      owner: repoData.owner,
      repo: repoData.repo,
      url: repoData.url,
      branch: repoData.branch,
      stars: repoData.stars,
      language: repoData.language,
      description: repoData.description,
      topics: repoData.topics,
      licenseSpdx: repoData.licenseSpdx,
      licensePolicy: repoData.licensePolicy,
      framework: repoData.framework,
      architectureLayer: repoData.architectureLayer,
      detectedStacks: repoData.detectedStacks,
      readmeSummary: repoData.readmeSummary,
      modules: repoData.modules,
      fileTreeCount: repoData.fileTreeCount,
      fetchedFiles: keptFiles,
    });
  }

  const slugifiedTitle = slugify(projectName);
  const possibilities = analyzeStitchPossibilitiesNode(analyzedRepos);
  const containerFiles = buildContainerBundleFilesNode({
    projectName,
    slugifiedTitle,
    repos: analyzedRepos,
  });

  const allStacks = [...new Set(analyzedRepos.flatMap((r) => r.detectedStacks))];

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    projectId,
    projectName,
    buildId,
    preset,
    description,
    detectedStacks: allStacks,
    repos: analyzedRepos,
    possibilities,
    stats: {
      repoCount: analyzedRepos.length,
      fetchedFileCount: totalFetchedFiles,
      fetchedBytes: totalFetchedBytes,
    },
  };

  const pkg = {
    name: slugifiedTitle,
    private: true,
    version: '0.1.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
    dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
    devDependencies: { '@vitejs/plugin-react': '^4.3.4', vite: '^6.0.11' },
    repostitch: {
      buildId,
      projectId,
      preset,
      repos: analyzedRepos.map((r) => r.slug),
      detectedStacks: allStacks,
      fetchedFileCount: totalFetchedFiles,
    },
  };

  const appCode = `import React from 'react';
import manifest from '../repostitch.manifest.json';

export default function App() {
  const title = ${serializeJsValue(projectName)};
  const preset = ${serializeJsValue(preset)};
  const buildId = ${serializeJsValue(buildId)};
  return (
    <main style={{ minHeight: '100vh', background: '#09090B', color: '#FAFAFA', padding: '48px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>{title}</h1>
      <p style={{ color: '#A1A1AA', marginBottom: '8px' }}>Preset: {preset} · Build {buildId}</p>
      <p style={{ color: '#71717A', marginBottom: '24px', fontSize: '0.85rem' }}>
        {manifest.stats.fetchedFileCount} fetched source files
      </p>
      <section style={{ display: 'grid', gap: '16px', maxWidth: '880px' }}>
        {manifest.repos.map((repo) => (
          <article key={repo.slug} style={{ padding: '18px', border: '1px solid #27272A', borderRadius: '10px', background: '#18181B' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <strong style={{ color: '#8B5CF6', fontSize: '1.05rem' }}>{repo.slug}</strong>
              <span style={{ color: '#A1A1AA', fontSize: '0.85rem' }}>{repo.framework} · {repo.architectureLayer}</span>
            </div>
            {repo.description ? <p style={{ color: '#D4D4D8', margin: '0 0 10px' }}>{repo.description}</p> : null}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {repo.detectedStacks.map((stack) => (
                <span key={stack} style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '999px', background: '#27272A', color: '#E4E4E7' }}>
                  {stack}
                </span>
              ))}
            </div>
            <p style={{ color: '#A1A1AA', fontSize: '0.8rem', margin: 0 }}>
              Bundled files: {repo.fetchedFiles.map((f) => f.bundlePath).join(', ') || 'metadata only'}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
`;

  const readmeLines = [
    `# ${projectName}`,
    '',
    `Generated by RepoStitch (\`${buildId}\`) with preset \`${preset}\`.`,
    '',
    '## Stitched Repositories',
    '',
    ...analyzedRepos.map(
      (r) =>
        `- **${r.slug}** (\`${r.owner}/${r.repo}@${r.branch}\`) — ${r.framework} · ${r.architectureLayer} · Stacks: ${r.detectedStacks.join(', ') || 'N/A'} · Bundled files: ${r.fetchedFiles.length}`
    ),
    '',
    '## Possibility Engine Recommendations',
    '',
    ...possibilities.map((p) => `- **${p.title}** (${p.recommendedStack}): ${p.description}`),
    '',
    '## Quick Start',
    '',
    '```bash',
    'npm install',
    'npm run dev',
    '# or run containerized:',
    'docker compose up --build',
    '```',
    '',
  ];

  const coreFiles = [
    { path: 'package.json', content: `${JSON.stringify(pkg, null, 2)}\n` },
    {
      path: 'vite.config.js',
      content:
        "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
    },
    {
      path: 'index.html',
      content: `<!doctype html><html lang="en" class="dark"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(projectName)}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n`,
    },
    {
      path: 'src/main.tsx',
      content:
        "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);\n",
    },
    { path: 'src/App.tsx', content: appCode },
    { path: 'repostitch.manifest.json', content: `${JSON.stringify(manifest, null, 2)}\n` },
    { path: 'README.md', content: readmeLines.join('\n') },
  ];

  const files = [...coreFiles, ...containerFiles, ...stitchedRepoFiles];
  const durationMs = Math.max(1, Date.now() - startedAt);

  return {
    manifest,
    repos: analyzedRepos,
    possibilities,
    files,
    filePaths: files.map((f) => f.path),
    stats: {
      repoCount: analyzedRepos.length,
      fetchedFileCount: totalFetchedFiles,
      fetchedBytes: totalFetchedBytes,
      totalBundleFiles: files.length,
    },
    durationMs,
  };
}

export async function createZipBuffer(files) {
  const zip = new JSZip();
  for (const file of files) {
    const safePath = sanitizeRepoRelativePath(file.path);
    if (!safePath) {
      throw new StitchEngineError('invalid_path', `Unsafe bundle file path: ${file.path}`, {
        status: 500,
      });
    }
    zip.file(safePath, file.content);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function extractZipBufferSafe(buffer, outDir) {
  const zip = await JSZip.loadAsync(buffer);
  const resolvedRoot = path.resolve(outDir);
  const filesToWrite = [];

  for (const [relPath, entry] of Object.entries(zip.files)) {
    if (relPath.includes('\0')) {
      throw new Error(`Unsafe archive entry path: ${relPath}`);
    }
    if (
      path.isAbsolute(relPath) ||
      relPath.startsWith('/') ||
      relPath.startsWith('\\') ||
      /^[a-zA-Z]:/.test(relPath)
    ) {
      throw new Error(`Archive entry escapes output directory: ${relPath}`);
    }
    const normalizedRelPath = relPath.replace(/\\/g, '/');
    const dest = path.resolve(resolvedRoot, normalizedRelPath);
    const relative = path.relative(resolvedRoot, dest);
    if (
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      relative.startsWith('../') ||
      relative.startsWith('..\\') ||
      path.isAbsolute(relative) ||
      relative.includes('\0')
    ) {
      throw new Error(`Archive entry escapes output directory: ${relPath}`);
    }
    if (entry.dir) continue;
    if (relative === '') {
      throw new Error(`Unsafe archive entry path: ${relPath}`);
    }
    filesToWrite.push({ dest, entry });
  }

  fs.mkdirSync(resolvedRoot, { recursive: true });
  for (const { dest, entry } of filesToWrite) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, await entry.async('nodebuffer'));
  }
}
