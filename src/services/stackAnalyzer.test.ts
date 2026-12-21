import { describe, expect, it } from 'vitest';
import { analyzeRepoStack } from './stackAnalyzer';

describe('analyzeRepoStack', () => {
  it('detects Next.js, React, Tailwind, and UI modules', () => {
    const result = analyzeRepoStack({
      repoName: 'ai-chatbot',
      repoSlug: 'vercel/ai-chatbot',
      language: 'TypeScript',
      description: 'Next.js AI chatbot starter',
      packageJsonText: JSON.stringify({
        dependencies: { next: '15.0.0', react: '18.3.1' },
        devDependencies: { tailwindcss: '3.4.0' },
      }),
      blobs: [
        { path: 'next.config.mjs', size: 420 },
        { path: 'src/components/ChatMessage.tsx', size: 4096 },
        { path: 'src/components/PromptInput.tsx', size: 2048 },
        { path: 'src/components/ChatMessage.test.tsx', size: 1024 },
      ],
    });

    expect(result.framework).toBe('Next.js');
    expect(result.detectedStacks).toContain('Next.js');
    expect(result.detectedStacks).toContain('React');
    expect(result.detectedStacks).toContain('Tailwind CSS');
    expect(result.modules.map((m) => m.filePath)).toEqual([
      'src/components/ChatMessage.tsx',
      'src/components/PromptInput.tsx',
    ]);
  });

  it('detects Python MCP servers and extracts README capability headings', () => {
    const result = analyzeRepoStack({
      repoName: 'fastmcp-tools',
      repoSlug: 'acme/fastmcp-tools',
      language: 'Python',
      description: 'FastMCP server with agent tools',
      pyprojectText: '[project]\ndependencies = ["fastmcp", "fastapi"]',
      blobs: [{ path: 'src/server.py', size: 3000 }],
      readmeText: [
        '# FastMCP Tools',
        '## Installation',
        'pip install fastmcp-tools',
        '## Semantic Search Tool',
        'Runs vector search.',
        '## Webhook Router',
        'Dispatches events.',
      ].join('\n'),
    });

    expect(result.framework).toBe('MCP');
    expect(result.architectureLayer).toBe('Tools / MCP');
    expect(result.modules.some((m) => m.name === 'Semantic Search Tool')).toBe(true);
    expect(result.modules.some((m) => m.name === 'Webhook Router')).toBe(true);
  });

  it('detects root vanilla HTML/JS fallback and gates hasVanillaHtmlJs on late framework blobs', () => {
    const vanillaResult = analyzeRepoStack({
      repoName: 'simple-site',
      repoSlug: 'acme/simple-site',
      language: 'JavaScript',
      description: 'Plain static HTML and JS app',
      packageJsonText: '{"name":"simple-site"}',
      blobs: [
        { path: 'index.html', size: 2048 },
        { path: 'app.js', size: 3072 },
        { path: 'main.js', size: 1500 },
        { path: 'script.js', size: 1200 },
        { path: 'README.md', size: 512 },
      ],
    });

    expect(vanillaResult.framework).toBe('Vanilla JS');
    expect(vanillaResult.detectedStacks).toEqual(['Vanilla JS']);
    expect(vanillaResult.architectureLayer).toBe('UI / Edge');
    expect(vanillaResult.modules.map((m) => m.filePath)).toEqual([
      'index.html',
      'app.js',
      'main.js',
      'script.js',
    ]);
    expect(vanillaResult.modules.map((m) => m.badgeText)).toEqual([
      'Primary',
      'Vanilla',
      'Vanilla',
      'Vanilla',
    ]);
    expect(vanillaResult.modules.map((m) => m.selected)).toEqual([true, true, true, false]);

    // Later React blob must suppress Vanilla JS even though index.html appears first
    const lateReactResult = analyzeRepoStack({
      repoName: 'hybrid-site',
      repoSlug: 'acme/hybrid-site',
      language: 'TypeScript',
      description: 'HTML entry with React component later in tree',
      blobs: [
        { path: 'index.html', size: 2048 },
        { path: 'src/components/App.tsx', size: 4096 },
      ],
    });

    expect(lateReactResult.framework).toBe('React');
    expect(lateReactResult.detectedStacks).toContain('React');
    expect(lateReactResult.detectedStacks).not.toContain('Vanilla JS');
    expect(lateReactResult.modules.map((m) => m.filePath)).toEqual(['src/components/App.tsx']);
  });

  it('preserves module priority order, caps at 10 modules, and classifies backend stacks', () => {
    const result = analyzeRepoStack({
      repoName: 'polyglot-monorepo',
      repoSlug: 'acme/polyglot-monorepo',
      language: 'Go',
      description: 'Polyglot workspace with UI, agents, tools, and APIs',
      blobs: [
        // Secondary UI appears before primary UI to verify primary-first ordering
        { path: 'src/utilA.js', size: 1024 },
        { path: 'src/utilB.mjs', size: 1024 },
        { path: 'src/components/Button.tsx', size: 2048 },
        { path: 'src/components/Modal.vue', size: 2048 },
        { path: 'src/components/Tabs.svelte', size: 2048 },
        { path: 'src/components/Hero.astro', size: 2048 },
        { path: 'src/components/Ignored.test.tsx', size: 1024 },
        { path: 'src/components/Ignored.stories.tsx', size: 1024 },
        // Capability groups (more than 3 per group)
        { path: 'agents/planner.py', size: 3000 },
        { path: 'agents/reviewer.py', size: 3000 },
        { path: 'agents/__init__.py', size: 100 },
        { path: 'agents/executor.py', size: 3000 },
        { path: 'agents/fourth_agent.py', size: 3000 },
        { path: 'tools/search.ts', size: 2500 },
        { path: 'tools/fetch.ts', size: 2500 },
        { path: 'routes/health.go', size: 1800 },
        { path: 'cmd/server.go', size: 4096 },
      ],
    });

    expect(result.framework).toBe('React');
    expect(result.architectureLayer).toBe('UI / Edge');
    expect(result.modules).toHaveLength(10);
    expect(result.modules.map((m) => m.filePath)).toEqual([
      // 4 primary UI + 2 secondary UI = 6 UI modules
      'src/components/Button.tsx',
      'src/components/Modal.vue',
      'src/components/Tabs.svelte',
      'src/components/Hero.astro',
      'src/utilA.js',
      'src/utilB.mjs',
      // 3 agent capability modules (cap 3, __init__.py ignored)
      'agents/planner.py',
      'agents/reviewer.py',
      'agents/executor.py',
      // 1 tool capability module (hits 10-module cap)
      'tools/search.ts',
    ]);
    expect(result.modules[0].badgeText).toBe('Primary');
    expect(result.modules[6].badgeText).toBe('Agent');
    expect(result.modules[9].badgeText).toBe('Tool');
    expect(result.modules.filter((m) => m.selected)).toHaveLength(3);
  });

  it('classifies backend API and Docker infra repositories accurately', () => {
    const apiRepo = analyzeRepoStack({
      repoName: 'go-gateway',
      repoSlug: 'acme/go-gateway',
      language: 'Go',
      description: 'HTTP API gateway',
      goModText: 'module github.com/acme/go-gateway',
      blobs: [
        { path: 'routes/users.go', size: 3072 },
        { path: 'cmd/gateway.go', size: 4096 },
        { path: 'Dockerfile', size: 512 },
      ],
    });

    expect(apiRepo.framework).toBe('Go');
    expect(apiRepo.architectureLayer).toBe('API & Routing');
    expect(apiRepo.detectedStacks).toEqual(['Go', 'Docker']);
    expect(apiRepo.modules.map((m) => m.filePath)).toEqual(['routes/users.go', 'cmd/gateway.go']);

    const infraRepo = analyzeRepoStack({
      repoName: 'infra-compose',
      repoSlug: 'acme/infra-compose',
      language: null,
      description: 'Containerized data stack',
      blobs: [{ path: 'docker-compose.yml', size: 1024 }],
    });

    expect(infraRepo.framework).toBe('TypeScript');
    expect(infraRepo.architectureLayer).toBe('Data & Infra');
    expect(infraRepo.detectedStacks).toEqual(['Docker']);
  });

  it('handles a 20,000-blob synthetic monorepo tree efficiently within bounded caps', () => {
    const blobs = Array.from({ length: 20_000 }, (_, i) => {
      const pkg = i % 40;
      if (i % 500 === 0)
        return { path: `packages/pkg-${pkg}/src/components/Widget${i}.tsx`, size: 4096 };
      if (i % 700 === 0) return { path: `packages/pkg-${pkg}/routes/endpoint${i}.ts`, size: 2048 };
      if (i % 1100 === 0) return { path: `packages/pkg-${pkg}/agents/planner${i}.py`, size: 2500 };
      if (i % 1300 === 0) return { path: `packages/pkg-${pkg}/tools/tool${i}.ts`, size: 2200 };
      return { path: `packages/pkg-${pkg}/docs/notes/file-${i}.md`, size: 1024 };
    });

    const start = performance.now();
    const result = analyzeRepoStack({
      repoName: 'mega-monorepo',
      repoSlug: 'acme/mega-monorepo',
      language: 'TypeScript',
      description: 'Large synthetic monorepo',
      blobs,
    });
    const elapsedMs = performance.now() - start;

    expect(result.framework).toBe('React');
    expect(result.modules).toHaveLength(10);
    expect(result.modules[0].badgeText).toBe('Primary');
    expect(result.modules.filter((m) => m.selected)).toHaveLength(3);
    expect(elapsedMs).toBeLessThan(500);
  });
});
