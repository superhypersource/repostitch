import type {
  ArchitectureLayer,
  FrameworkType,
  ModuleKind,
  RepoComponent,
} from '../types/repostitch';

export interface PolyglotTreeBlob {
  path: string;
  size?: number;
}

export interface StackAnalysisResult {
  framework: FrameworkType;
  architectureLayer: ArchitectureLayer;
  detectedStacks: string[];
  readmeSummary: string;
  modules: RepoComponent[];
}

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

const UI_FOLDERS_RE =
  /(^|\/)(src|components|pages|app|ui|widgets)\/.*\.(tsx|jsx|vue|svelte|astro|js|mjs|html)$/i;
const UI_IGNORE_RE =
  /(\.test\.|\.spec\.|\.stories\.|tailwind\.config|vite\.config|postcss\.config)/i;
const PRIMARY_UI_EXT_RE = /\.(tsx|jsx|vue|svelte|astro)$/i;
const SECONDARY_UI_EXT_RE = /\.(js|mjs|html)$/i;
const ROOT_VANILLA_RE = /^(index\.html|app\.js|main\.js|script\.js)$/i;
const CAPABILITY_IGNORE_RE = /(^|\/)(__init__\.py|test_|tests\/|spec)/i;

const CAPABILITY_GROUPS: ReadonlyArray<{
  regex: RegExp;
  kind: ModuleKind;
  badge: string | null;
}> = [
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

function toHumanModuleName(rawPathOrHeading: string): string {
  const fileName = rawPathOrHeading.split('/').pop() ?? rawPathOrHeading;
  const base = fileName.replace(MODULE_EXT_RE, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function cleanReadmeSummary(readmeText: string): string {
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

function extractReadmeCapabilityHeadings(readmeText: string): string[] {
  if (!readmeText) return [];
  const lines = readmeText.slice(0, 2500).split(/\r?\n/);
  const ignored = new Set([
    'table of contents',
    'installation',
    'install',
    'setup',
    'license',
    'contributing',
    'acknowledgements',
    'changelog',
    'requirements',
    'prerequisites',
    'getting started',
    'usage',
    'documentation',
    'support',
    'sponsors',
  ]);
  const headings: string[] = [];
  for (const line of lines) {
    const match = line.match(/^#{2,3}\s+(.+)$/);
    if (!match) continue;
    const clean = match[1]
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .replace(/^[^\w]+/, '')
      .trim();
    if (clean.length < 3 || clean.length > 48) continue;
    if (ignored.has(clean.toLowerCase())) continue;
    if (!headings.includes(clean)) {
      headings.push(clean);
    }
  }
  return headings.slice(0, 6);
}

export function analyzeRepoStack(params: {
  repoName: string;
  repoSlug: string;
  language: string | null;
  description: string;
  blobs: PolyglotTreeBlob[];
  packageJsonText?: string;
  pyprojectText?: string;
  cargoTomlText?: string;
  goModText?: string;
  readmeText?: string;
}): StackAnalysisResult {
  const {
    repoName,
    repoSlug,
    language,
    description,
    blobs,
    packageJsonText = '',
    pyprojectText = '',
    cargoTomlText = '',
    goModText = '',
    readmeText = '',
  } = params;

  const combinedText =
    `${repoName} ${description} ${packageJsonText} ${pyprojectText} ${cargoTomlText} ${goModText} ${readmeText.slice(
      0,
      1800,
    )}`.toLowerCase();

  const detectedStacks: string[] = [];

  // Initialize stack detection flags from manifest text & metadata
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

  // Bounded collectors for selectable modules
  const primaryUi: PolyglotTreeBlob[] = [];
  const secondaryUi: PolyglotTreeBlob[] = [];
  const rootVanilla: PolyglotTreeBlob[] = [];
  const capabilityBuckets: PolyglotTreeBlob[][] = [[], [], [], []];

  // Single pass over blobs for stack flags and bounded module buckets
  for (const b of blobs) {
    const { path } = b;
    const lower = path.toLowerCase();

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
    if (!hasDocker && (lower.endsWith('dockerfile') || lower.includes('docker-compose')))
      hasDocker = true;
    if (!hasAgents && AGENTS_PATH_RE.test(lower)) hasAgents = true;
    if (!hasApiRoutePath && API_ROUTE_PATH_RE.test(lower)) hasApiRoutePath = true;

    // 1. UI modules across React, Vue, Svelte, Astro, Vanilla JS/HTML (primary cap 6, secondary cap 6)
    if (primaryUi.length < 6 && UI_FOLDERS_RE.test(path) && !UI_IGNORE_RE.test(path)) {
      if (PRIMARY_UI_EXT_RE.test(path)) {
        primaryUi.push(b);
      } else if (secondaryUi.length < 6 && SECONDARY_UI_EXT_RE.test(path)) {
        secondaryUi.push(b);
      }
    }

    // Fallback root HTML/JS if a Vanilla repo keeps files in root (cap 4)
    if (
      rootVanilla.length < 4 &&
      primaryUi.length === 0 &&
      secondaryUi.length === 0 &&
      ROOT_VANILLA_RE.test(path)
    ) {
      rootVanilla.push(b);
    }

    // 2. Backend / API / Agent / MCP / CLI capability files (cap 3 per group)
    const needAnyCapability =
      capabilityBuckets[0].length < 3 ||
      capabilityBuckets[1].length < 3 ||
      capabilityBuckets[2].length < 3 ||
      capabilityBuckets[3].length < 3;
    if (needAnyCapability) {
      let capabilityIgnored: boolean | undefined;
      for (let i = 0; i < CAPABILITY_GROUPS.length; i++) {
        if (capabilityBuckets[i].length < 3 && CAPABILITY_GROUPS[i].regex.test(path)) {
          if (capabilityIgnored === undefined) {
            capabilityIgnored = CAPABILITY_IGNORE_RE.test(path);
          }
          if (capabilityIgnored) break;
          capabilityBuckets[i].push(b);
        }
      }
    }
  }

  // Gate Vanilla JS after the loop because later blobs can set framework flags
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

  // Primary stack badge
  let framework: FrameworkType = 'TypeScript';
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

  // Architecture layer classification
  let architectureLayer: ArchitectureLayer = 'UI / Edge';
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

  // Extract polyglot selectable modules
  const modules: RepoComponent[] = [];
  const seenIds = new Set<string>();

  const pushModule = (
    filePath: string,
    kind: ModuleKind,
    badgeText: string,
    sizeBytes?: number,
    customName?: string,
  ) => {
    const id = `${repoSlug}::${filePath}`;
    if (seenIds.has(id) || modules.length >= 10) return;
    seenIds.add(id);
    const name = customName || toHumanModuleName(filePath);
    const sizeKb = Math.max(1, Math.round((sizeBytes ?? 3072) / 1024));
    modules.push({
      id,
      name,
      filePath,
      sizeKb,
      selected: modules.length < 3,
      category: kind,
      badgeText: modules.length === 0 ? 'Primary' : badgeText,
      propsContract: {
        module: name.replace(/\s+/g, ''),
        kind,
        source: filePath,
        stack: framework,
      },
    });
  };

  // 1. Prioritize component/widget UI files over generic JS/HTML utils (max 6)
  const prioritizedUi = [...primaryUi, ...secondaryUi].slice(0, 6);
  for (const f of prioritizedUi) {
    const ext = f.path.split('.').pop()?.toUpperCase() || 'UI';
    pushModule(f.path, 'ui', ext, f.size);
  }

  // Fallback root HTML/JS if a Vanilla repo keeps files in root
  if (modules.length === 0) {
    for (const f of rootVanilla) {
      pushModule(f.path, 'ui', 'Vanilla', f.size);
    }
  }

  // 2. Backend / API / Agent / MCP / CLI capability files in priority order
  for (let i = 0; i < CAPABILITY_GROUPS.length; i++) {
    const group = CAPABILITY_GROUPS[i];
    const badge = group.badge ?? (language || 'Core');
    for (const f of capabilityBuckets[i]) {
      pushModule(f.path, group.kind, badge, f.size);
    }
  }

  // 3. README capability headings when repo is backend/CLI/Rust/Python or sparse file tree
  if (modules.length < 3 && readmeText) {
    const headings = extractReadmeCapabilityHeadings(readmeText);
    for (const heading of headings) {
      const slugHeading = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      pushModule(
        `README.md#${slugHeading}`,
        hasMcp ? 'tool' : hasAgents ? 'agent' : 'api',
        'Capability',
        2048,
        heading,
      );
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
