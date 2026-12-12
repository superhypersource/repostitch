import type { RepoItem } from '../types/repostitch';

export interface PossibilitySuggestion {
  id: string;
  title: string;
  description: string;
  recommendedStack: string;
  category: 'ui' | 'api' | 'ai' | 'infra';
}

export interface ContainerBundleOptions {
  projectName: string;
  slugifiedTitle: string;
  repos: RepoItem[];
  enableWebContainerHeaders?: boolean;
}

export interface GeneratedBundleFile {
  path: string;
  content: string;
}

function collectSignals(repos: RepoItem[]): {
  hasApiOrBackend: boolean;
  hasAiAgents: boolean;
  hasMcpTools: boolean;
  hasDataOrDb: boolean;
  hasFrontendUi: boolean;
  stacksText: string;
} {
  const combined = repos
    .map(
      (r) =>
        `${r.slug} ${r.framework} ${r.architectureLayer} ${r.detectedStacks.join(' ')} ${r.description} ${(r.topics ?? []).join(' ')}`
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
    stacksText: combined,
  };
}

/**
 * Possibility Engine: inspects one or more stitched repositories and suggests
 * high-leverage dashboards, companion APIs, AI runtimes, and container modules.
 */
export function analyzeStitchPossibilities(repos: RepoItem[]): PossibilitySuggestion[] {
  if (repos.length === 0) return [];

  const signals = collectSignals(repos);
  const suggestions: PossibilitySuggestion[] = [];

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

/**
 * Generates production-ready Dockerfile, nginx config, docker-compose.yml,
 * and .devcontainer/devcontainer.json for any stitched RepoStitch export.
 */
export function buildContainerBundleFiles(
  options: ContainerBundleOptions
): GeneratedBundleFile[] {
  const { projectName, slugifiedTitle, repos, enableWebContainerHeaders = false } = options;
  const signals = collectSignals(repos);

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
    ...(enableWebContainerHeaders
      ? [
          '  add_header Cross-Origin-Opener-Policy "same-origin" always;',
          '  add_header Cross-Origin-Embedder-Policy "credentialless" always;',
          '',
        ]
      : [
          '  # Optional WebContainer isolation headers (only required if VITE_ENABLE_WEBCONTAINER=true):',
          '  # add_header Cross-Origin-Opener-Policy "same-origin" always;',
          '  # add_header Cross-Origin-Embedder-Policy "credentialless" always;',
          '',
        ]),
    '  location / {',
    '    try_files $uri $uri/ /index.html;',
    '  }',
    '}',
    '',
  ].join('\n');

  const includePostgres = signals.hasDataOrDb || signals.hasApiOrBackend;
  const dbName = slugifiedTitle.replace(/-/g, '_');

  const webServiceLines = [
    '  web:',
    '    build: .',
    `    container_name: ${slugifiedTitle}-web`,
    '    restart: unless-stopped',
    '    ports:',
    '      - "3000:80"',
  ];

  if (includePostgres) {
    webServiceLines.push(
      '    environment:',
      `      DATABASE_URL: \${DATABASE_URL:-postgresql://repostitch:repostitch@postgres:5432/${dbName}}`,
      '    depends_on:',
      '      postgres:',
      '        condition: service_healthy'
    );
  }

  webServiceLines.push('    networks:', '      - repostitch-net');

  const serviceBlocks: string[] = [webServiceLines.join('\n')];

  const volumes: string[] = [];
  const forwardPorts: number[] = [3000];

  if (includePostgres) {
    serviceBlocks.push(
      [
        '  postgres:',
        '    image: postgres:16-alpine',
        '    restart: unless-stopped',
        '    environment:',
        '      POSTGRES_USER: ${POSTGRES_USER:-repostitch}',
        '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-repostitch}',
        `      POSTGRES_DB: \${POSTGRES_DB:-${dbName}}`,
        '    ports:',
        '      - "5432:5432"',
        '    volumes:',
        '      - postgres_data:/var/lib/postgresql/data',
        '    healthcheck:',
        `      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-repostitch} -d \${POSTGRES_DB:-${dbName}}"]`,
        '      interval: 10s',
        '      timeout: 5s',
        '      retries: 5',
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

  const bundleFiles: GeneratedBundleFile[] = [
    { path: 'Dockerfile', content: dockerfile },
    { path: 'nginx.conf', content: nginxConf },
    { path: 'docker-compose.yml', content: composeParts.join('\n') + '\n' },
    {
      path: '.devcontainer/devcontainer.json',
      content: JSON.stringify(devcontainer, null, 2) + '\n',
    },
  ];

  if (includePostgres) {
    bundleFiles.push({
      path: '.env.example',
      content: [
        'POSTGRES_USER=repostitch',
        'POSTGRES_PASSWORD=repostitch',
        `POSTGRES_DB=${dbName}`,
        `DATABASE_URL=postgresql://repostitch:repostitch@postgres:5432/${dbName}`,
        '',
      ].join('\n'),
    });
  }

  return bundleFiles;
}
