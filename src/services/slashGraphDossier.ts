import type {
  ArchitectureLayer,
  ExternalContextUrl,
  FourZoneArchitecture,
  FrameworkType,
  RepoArchitectureDossier,
  RepoItem,
} from '../types/repostitch';

function dedupeCap(items: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Extracts dense <600-token Architecture Dossier (routes, schemas, env vars, stack signals)
 * inspired by 1nsharma-labs/slashgraph & 1nsharma/SLASH.
 */
export function extractRepoDossierSignals(params: {
  slug: string;
  framework: FrameworkType;
  layer: ArchitectureLayer;
  detectedStacks: string[];
  treePaths: string[];
  envExampleText?: string;
  schemaText?: string;
  readmeText?: string;
}): RepoArchitectureDossier {
  const {
    slug,
    framework,
    layer,
    detectedStacks,
    treePaths,
    envExampleText = '',
    schemaText = '',
    readmeText = '',
  } = params;

  const combinedCode = `${envExampleText}\n${schemaText}\n${readmeText}`;

  // 1. Routes / Endpoints
  const routeCandidates: string[] = [];
  for (const p of treePaths) {
    if (/(^|\/)(app\/api|pages\/api|routes|routers|endpoints)\/.*\.(ts|tsx|js|py|go|rs)$/i.test(p)) {
      const normalized = '/' + p.replace(/^(src\/)?(app|pages)\//i, '').replace(/\/route\.(ts|js)$/i, '').replace(/\.(ts|tsx|js|py|go|rs)$/i, '');
      routeCandidates.push(normalized);
    } else if (/(^|\/)(src\/)?pages\/.*\.(tsx|jsx|vue|svelte|astro)$/i.test(p)) {
      const pageRoute = '/' + p.replace(/^.*pages\//i, '').replace(/\.(tsx|jsx|vue|svelte|astro)$/i, '').replace(/\/?index$/i, '');
      routeCandidates.push(pageRoute || '/');
    }
  }

  const endpointRegex = /['"`](\/api\/[a-zA-Z0-9_/{}:.-]+)['"`]/g;
  let epMatch: RegExpExecArray | null;
  while ((epMatch = endpointRegex.exec(combinedCode)) !== null) {
    routeCandidates.push(epMatch[1]);
  }

  const decoratorRouteRegex = /@(?:app|router)\.(?:get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/gi;
  let decMatch: RegExpExecArray | null;
  while ((decMatch = decoratorRouteRegex.exec(combinedCode)) !== null) {
    routeCandidates.push(decMatch[1]);
  }

  // 2. Schemas / Models
  const schemaCandidates: string[] = [];
  for (const p of treePaths) {
    if (/(schema|models?|entities|types|openapi|swagger)\.(prisma|ts|py|sql|json|ya?ml)$/i.test(p)) {
      const name = p.split('/').pop() ?? p;
      schemaCandidates.push(name);
    }
  }

  const prismaModelRegex = /\bmodel\s+([A-Z][A-Za-z0-9_]*)\s*\{/g;
  let pm: RegExpExecArray | null;
  while ((pm = prismaModelRegex.exec(schemaText)) !== null) {
    schemaCandidates.push(pm[1]);
  }

  const tsInterfaceRegex = /\b(?:interface|type)\s+([A-Z][A-Za-z0-9_]{2,})\b/g;
  let ti: RegExpExecArray | null;
  while ((ti = tsInterfaceRegex.exec(schemaText)) !== null) {
    schemaCandidates.push(ti[1]);
  }

  const pyModelRegex = /\bclass\s+([A-Z][A-Za-z0-9_]*)\s*\([^)]*(?:BaseModel|SQLModel|Model|Base)\)/g;
  let pym: RegExpExecArray | null;
  while ((pym = pyModelRegex.exec(schemaText)) !== null) {
    schemaCandidates.push(pym[1]);
  }

  // 3. Environment Variables
  const envCandidates: string[] = [];
  const envLineRegex = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]{2,})\s*=/gm;
  let el: RegExpExecArray | null;
  while ((el = envLineRegex.exec(envExampleText)) !== null) {
    envCandidates.push(el[1]);
  }

  const envUsageRegex = /(?:process\.env\.|import\.meta\.env\.|os\.getenv\(\s*['"]|os\.environ(?:\.get)?\[?\s*['"]|env::var\(\s*['"])([A-Z][A-Z0-9_]{2,})/g;
  let eu: RegExpExecArray | null;
  while ((eu = envUsageRegex.exec(combinedCode)) !== null) {
    envCandidates.push(eu[1]);
  }

  const routes = dedupeCap(routeCandidates, 8);
  const schemas = dedupeCap(schemaCandidates, 8);
  const envVars = dedupeCap(envCandidates, 10);
  const stackSignals = dedupeCap([framework, ...detectedStacks], 6);

  // Build concise <600 token summary (~1800 chars max)
  const parts = [
    `[${slug}] Stack: ${stackSignals.join(', ')} (${layer})`,
    routes.length > 0 ? `Routes: ${routes.join(', ')}` : '',
    schemas.length > 0 ? `Schemas: ${schemas.join(', ')}` : '',
    envVars.length > 0 ? `Env: ${envVars.join(', ')}` : '',
  ].filter(Boolean);

  return {
    slug,
    stack: framework,
    layer,
    routes,
    schemas,
    envVars,
    stackSignals,
    compactSummary: parts.join(' | ').slice(0, 1800),
  };
}

export function getOrBuildRepoDossier(repo: RepoItem): RepoArchitectureDossier {
  if (repo.dossier) return repo.dossier;

  const paths = repo.components.map((c) => c.filePath);
  const routes = dedupeCap(
    paths.filter((p) => /(api|route|page|endpoint|chat|canvas)/i.test(p)).slice(0, 4),
    6
  );
  const schemas = dedupeCap(
    repo.components.map((c) => c.propsContract?.component || c.name).filter(Boolean),
    6
  );
  const envVars = repo.framework === 'Next.js' || repo.architectureLayer === 'AI Agents'
    ? ['OPENAI_API_KEY', 'AUTH_SECRET']
    : [];

  return {
    slug: repo.slug,
    stack: repo.framework,
    layer: repo.architectureLayer,
    routes,
    schemas,
    envVars,
    stackSignals: dedupeCap([repo.framework, ...repo.detectedStacks], 5),
    compactSummary: `[${repo.slug}] Stack: ${repo.framework} (${repo.architectureLayer})${
      routes.length ? ` | Routes: ${routes.join(', ')}` : ''
    }${schemas.length ? ` | Schemas: ${schemas.join(', ')}` : ''}`,
  };
}

export function buildFourZoneArchitecture(
  repos: RepoItem[],
  externalUrls: ExternalContextUrl[] = []
): FourZoneArchitecture {
  const uiRepos = repos.filter((r) => r.architectureLayer === 'UI / Edge');
  const apiRepos = repos.filter((r) => r.architectureLayer === 'API & Routing');
  const agentRepos = repos.filter(
    (r) => r.architectureLayer === 'AI Agents' || r.architectureLayer === 'Tools / MCP'
  );
  const dataRepos = repos.filter((r) => r.architectureLayer === 'Data & Infra');

  const allDossiers = repos.map(getOrBuildRepoDossier);
  const allRoutes = dedupeCap(allDossiers.flatMap((d) => d.routes), 6);
  const allSchemas = dedupeCap(allDossiers.flatMap((d) => d.schemas), 6);
  const allEnvVars = dedupeCap(allDossiers.flatMap((d) => d.envVars), 6);

  const webSpecs = externalUrls.map((u) => `${u.hostname} (${u.kind})`);

  return {
    experienceUi: {
      title: '1. Experience & UI Surface',
      summary:
        uiRepos.length > 0
          ? `Powered by ${uiRepos.map((r) => r.slug).join(', ')} across Landing, Dashboard, and Mobile shells.`
          : `Synthesized responsive multi-surface shell unifying ${repos.map((r) => r.slug).join(', ')}.`,
      repos: uiRepos.length > 0 ? uiRepos.map((r) => r.slug) : repos.slice(0, 1).map((r) => r.slug),
      capabilities: dedupeCap(
        [
          ...uiRepos.flatMap((r) => r.components.filter((c) => c.selected).map((c) => c.name)),
          ...webSpecs.slice(0, 2),
        ],
        5
      ),
    },
    coreLogicApis: {
      title: '2. Core Logic & APIs',
      summary:
        apiRepos.length > 0 || allRoutes.length > 0
          ? `Exposes ${allRoutes.length || apiRepos.length} routes/endpoints with auto-mocked browser /api bridges.`
          : 'Client-orchestrated routing and service contracts bridged across linked modules.',
      repos: apiRepos.map((r) => r.slug),
      capabilities: dedupeCap(
        [...allRoutes, ...apiRepos.flatMap((r) => r.components.map((c) => c.name))],
        5
      ),
    },
    dataState: {
      title: '3. Data, Schemas & Env',
      summary:
        allSchemas.length > 0 || allEnvVars.length > 0
          ? `Tracks ${allSchemas.length} data schemas/models and ${allEnvVars.length} runtime env bindings.`
          : 'Unified Zustand client state + local mock storage synchronizing all stitched widgets.',
      repos: dataRepos.length > 0 ? dataRepos.map((r) => r.slug) : repos.slice(0, 2).map((r) => r.slug),
      capabilities: dedupeCap([...allSchemas, ...allEnvVars], 5),
    },
    agentsAutomation: {
      title: '4. Agents, Tools & MCP',
      summary:
        agentRepos.length > 0
          ? `Orchestrates ${agentRepos.map((r) => r.slug).join(', ')} for AI streaming, MCP tool calls, and automation.`
          : 'Backed by RepoStitch Scout -> Architect -> Inventor -> Tom/Jerry Retaker swarm pipeline.',
      repos: agentRepos.map((r) => r.slug),
      capabilities: dedupeCap(
        [
          ...agentRepos.flatMap((r) => r.components.filter((c) => c.selected).map((c) => c.name)),
          'Goal-Retaker Audit',
        ],
        5
      ),
    },
  };
}

export function buildCombinedArchitectureDossierSummary(
  repos: RepoItem[],
  externalUrls: ExternalContextUrl[] = []
): string {
  const repoLines = repos.map((r) => getOrBuildRepoDossier(r).compactSummary);
  const urlLines =
    externalUrls.length > 0
      ? [`External Specs: ${externalUrls.map((u) => `${u.url} (${u.kind})`).join(', ')}`]
      : [];
  return [...repoLines, ...urlLines].join('\n').slice(0, 3200);
}
