import { describe, expect, it } from 'vitest';
import type { RepoItem } from '../types/repostitch';
import {
  analyzeStitchPossibilities,
  buildContainerBundleFiles,
} from './containerBundler';

function makeRepo(overrides: Partial<RepoItem>): RepoItem {
  return {
    id: 'r1',
    slug: 'owner/repo',
    owner: 'owner',
    repo: 'repo',
    url: 'https://github.com/owner/repo',
    stars: 100,
    starsFormatted: '100',
    defaultBranch: 'main',
    branches: ['main'],
    selectedBranch: 'main',
    versionLabel: 'main',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React', 'Tailwind CSS'],
    accent: 'primary',
    isPublic: true,
    description: 'Sample UI repo',
    components: [],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: true,
    fetchStatus: 'preset',
    ...overrides,
  };
}

describe('containerBundler', () => {
  it('generates Possibility Engine suggestions tailored to detected repo layers', () => {
    const apiRepo = makeRepo({
      id: 'api',
      slug: 'acme/fastapi-orders',
      framework: 'Python',
      architectureLayer: 'API & Routing',
      detectedStacks: ['FastAPI', 'Python'],
      description: 'FastAPI orders backend',
    });

    const suggestions = analyzeStitchPossibilities([apiRepo]);
    expect(suggestions.some((s) => s.id === 'admin-dashboard')).toBe(true);
    expect(suggestions.some((s) => s.id === 'local-ai-copilot')).toBe(true);
    expect(suggestions.some((s) => s.id === 'docker-devcontainer-pack')).toBe(true);
  });

  it('builds Dockerfile, nginx.conf, docker-compose.yml, and DevContainer for stitched apps', () => {
    const uiRepo = makeRepo({
      id: 'ui',
      slug: 'shadcn/ui',
      framework: 'React',
      architectureLayer: 'UI / Edge',
    });
    const aiRepo = makeRepo({
      id: 'ai',
      slug: 'open-webui/open-webui',
      framework: 'Python',
      architectureLayer: 'AI Agents',
      detectedStacks: ['Python', 'AI Agents'],
      description: 'Local LLM chat interface with ollama',
    });

    const files = buildContainerBundleFiles({
      projectName: 'Smart AI Studio',
      slugifiedTitle: 'smart-ai-studio',
      repos: [uiRepo, aiRepo],
    });

    const map = Object.fromEntries(files.map((f) => [f.path, f.content]));
    expect(map['Dockerfile']).toContain('FROM nginx:1.27-alpine');
    expect(map['nginx.conf']).not.toMatch(/^\s*add_header\s+Cross-Origin-Opener-Policy/m);
    expect(map['nginx.conf']).not.toMatch(/^\s*add_header\s+Cross-Origin-Embedder-Policy/m);
    expect(map['docker-compose.yml']).toContain('smart-ai-studio-web');
    expect(map['docker-compose.yml']).toContain('ollama/ollama:latest');
    expect(map['docker-compose.yml']).toContain('postgres:16-alpine');
    expect(map['docker-compose.yml']).toContain(
      'test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-repostitch} -d ${POSTGRES_DB:-smart_ai_studio}"]'
    );
    expect(map['docker-compose.yml']).toMatch(
      /depends_on:\s*\n\s+postgres:\s*\n\s+condition: service_healthy/
    );
    expect(map['docker-compose.yml']).toContain(
      'DATABASE_URL: ${DATABASE_URL:-postgresql://repostitch:repostitch@postgres:5432/smart_ai_studio}'
    );

    expect(map['.env.example']).toBeDefined();
    expect(map['.env.example']).toContain('POSTGRES_USER=repostitch');
    expect(map['.env.example']).toContain('POSTGRES_PASSWORD=repostitch');
    expect(map['.env.example']).toContain('POSTGRES_DB=smart_ai_studio');
    expect(map['.env.example']).toContain(
      'DATABASE_URL=postgresql://repostitch:repostitch@postgres:5432/smart_ai_studio'
    );

    const optInFiles = buildContainerBundleFiles({
      projectName: 'Smart AI Studio',
      slugifiedTitle: 'smart-ai-studio',
      repos: [uiRepo, aiRepo],
      enableWebContainerHeaders: true,
    });
    const optInMap = Object.fromEntries(optInFiles.map((f) => [f.path, f.content]));
    expect(optInMap['nginx.conf']).toMatch(/^\s*add_header\s+Cross-Origin-Opener-Policy/m);
    expect(optInMap['nginx.conf']).toMatch(/^\s*add_header\s+Cross-Origin-Embedder-Policy/m);

    const devcontainer = JSON.parse(map['.devcontainer/devcontainer.json']);
    expect(devcontainer.customizations.vscode.extensions).toContain(
      'ms-azuretools.vscode-docker'
    );
  });

  it('omits postgres, depends_on, DATABASE_URL, and .env.example for UI-only bundles', () => {
    const uiRepo = makeRepo({
      id: 'ui-only',
      slug: 'acme/landing-ui',
      framework: 'React',
      architectureLayer: 'UI / Edge',
      detectedStacks: ['React', 'Tailwind CSS'],
      description: 'Static marketing landing page',
    });

    const files = buildContainerBundleFiles({
      projectName: 'Landing UI',
      slugifiedTitle: 'landing-ui',
      repos: [uiRepo],
    });

    const map = Object.fromEntries(files.map((f) => [f.path, f.content]));
    expect(map['docker-compose.yml']).toContain('landing-ui-web');
    expect(map['docker-compose.yml']).not.toContain('postgres:');
    expect(map['docker-compose.yml']).not.toContain('depends_on:');
    expect(map['docker-compose.yml']).not.toContain('DATABASE_URL');
    expect(map['.env.example']).toBeUndefined();
  });
});
