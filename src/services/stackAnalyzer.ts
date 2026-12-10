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

function toHumanModuleName(rawPathOrHeading: string): string {
  const fileName = rawPathOrHeading.split('/').pop() ?? rawPathOrHeading;
  const base = fileName.replace(/\.(tsx|jsx|vue|svelte|astro|mjs|js|ts|py|rs|go|html)$/i, '');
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

  const paths = blobs.map((b) => b.path);
  const lowerPaths = paths.map((p) => p.toLowerCase());
  const combinedText = `${repoName} ${description} ${packageJsonText} ${pyprojectText} ${cargoTomlText} ${goModText} ${readmeText.slice(
    0,
    1800
  )}`.toLowerCase();

  const detectedStacks: string[] = [];

  // Detect frontend / JS frameworks
  const hasNext =
    /"next"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.includes('next.config.'));
  const hasAstro =
    /"astro"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.endsWith('.astro'));
  const hasSvelte =
    /"svelte"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.endsWith('.svelte'));
  const hasVue =
    /"vue"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.endsWith('.vue'));
  const hasReact =
    /"react"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.endsWith('.tsx') || p.endsWith('.jsx'));
  const hasTailwind =
    /"tailwindcss"\s*:/.test(packageJsonText) ||
    lowerPaths.some((p) => p.includes('tailwind.config.'));
  const hasVanillaHtmlJs =
    !hasReact &&
    !hasVue &&
    !hasSvelte &&
    !hasAstro &&
    (lowerPaths.some((p) => p.endsWith('.html')) ||
      (packageJsonText.length > 0 && lowerPaths.some((p) => p.endsWith('.js') || p.endsWith('.mjs'))));

  // Detect Python / Rust / Go / MCP / Docker
  const hasPython =
    Boolean(pyprojectText) ||
    language === 'Python' ||
    lowerPaths.some((p) => p.endsWith('.py') || p === 'requirements.txt');
  const hasFastApi = /fastapi/.test(combinedText);
  const hasStreamlit = /streamlit/.test(combinedText);
  const hasRust = Boolean(cargoTomlText) || language === 'Rust' || lowerPaths.some((p) => p.endsWith('.rs'));
  const hasGo = Boolean(goModText) || language === 'Go' || lowerPaths.some((p) => p.endsWith('.go'));
  const hasMcp =
    /@modelcontextprotocol|fastmcp|mcp-server|\bmcp\b/.test(combinedText) ||
    lowerPaths.some((p) => p.includes('mcp'));
  const hasDocker = lowerPaths.some((p) => p.endsWith('dockerfile') || p.includes('docker-compose'));
  const hasAgents =
    /langchain|langgraph|crewai|autogen|openai|anthropic|agent/.test(combinedText) ||
    lowerPaths.some((p) => /(^|\/)(agents?|prompts?|llm)\//.test(p));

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
    (hasFastApi || hasGo || hasRust || lowerPaths.some((p) => /(^|\/)(routes?|api|endpoints?)\//.test(p))) &&
    !hasReact &&
    !hasVue &&
    !hasSvelte
  ) {
    architectureLayer = 'API & Routing';
  } else if (hasDocker && !hasReact && !hasVue && !hasSvelte && !hasPython) {
    architectureLayer = 'Data & Infra';
  } else if (!hasReact && !hasVue && !hasSvelte && !hasAstro && !hasVanillaHtmlJs && (hasPython || hasRust || hasGo)) {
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
    customName?: string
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

  // 1. UI modules across React, Vue, Svelte, Astro, Vanilla JS/HTML
  const uiFoldersRegex = /(^|\/)(src|components|pages|app|ui|widgets)\/.*\.(tsx|jsx|vue|svelte|astro|js|mjs|html)$/i;
  const uiFiles = blobs.filter(
    (b) =>
      uiFoldersRegex.test(b.path) &&
      !/(\.test\.|\.spec\.|\.stories\.|tailwind\.config|vite\.config|postcss\.config)/i.test(b.path)
  );
  // Prioritize component/widget files over generic utils
  const prioritizedUi = [
    ...uiFiles.filter((f) => /\.(tsx|jsx|vue|svelte|astro)$/i.test(f.path)),
    ...uiFiles.filter((f) => /\.(js|mjs|html)$/i.test(f.path)),
  ];
  for (const f of prioritizedUi.slice(0, 6)) {
    const ext = f.path.split('.').pop()?.toUpperCase() || 'UI';
    pushModule(f.path, 'ui', ext, f.size);
  }

  // Fallback root HTML/JS if a Vanilla repo keeps files in root
  if (modules.length === 0) {
    const rootVanilla = blobs.filter((b) => /^(index\.html|app\.js|main\.js|script\.js)$/i.test(b.path));
    for (const f of rootVanilla.slice(0, 4)) {
      pushModule(f.path, 'ui', 'Vanilla', f.size);
    }
  }

  // 2. Backend / API / Agent / MCP / CLI capability files
  const capabilityFolders: Array<{ regex: RegExp; kind: ModuleKind; badge: string }> = [
    { regex: /(^|\/)(agents?|prompts?|chains?|workflows?)\/.*\.(py|ts|js|rs|go)$/i, kind: 'agent', badge: 'Agent' },
    { regex: /(^|\/)(tools?|mcp|plugins?)\/.*\.(py|ts|js|rs|go)$/i, kind: 'tool', badge: 'Tool' },
    { regex: /(^|\/)(routes?|api|endpoints?|server|handlers?|controllers?)\/.*\.(py|ts|js|rs|go)$/i, kind: 'api', badge: 'API' },
    { regex: /(^|\/)(cmd|cli|src)\/.*\.(py|rs|go)$/i, kind: 'tool', badge: language || 'Core' },
  ];

  for (const group of capabilityFolders) {
    const matches = blobs.filter(
      (b) =>
        group.regex.test(b.path) &&
        !/(^|\/)(__init__\.py|test_|tests\/|spec)/i.test(b.path)
    );
    for (const f of matches.slice(0, 3)) {
      pushModule(f.path, group.kind, group.badge, f.size);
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
        heading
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
