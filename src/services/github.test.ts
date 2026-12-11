import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchGitHubRepo, formatStarCount, parseGitHubRepoUrl } from './github';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseGitHubRepoUrl', () => {
  it('resolves known aliases and full GitHub URLs', () => {
    expect(parseGitHubRepoUrl('shadcn/ui')).toEqual({
      owner: 'shadcn-ui',
      repo: 'ui',
      displaySlug: 'shadcn/ui',
    });
    expect(parseGitHubRepoUrl('https://github.com/vercel/ai-chatbot.git')).toEqual({
      owner: 'vercel',
      repo: 'ai-chatbot',
      displaySlug: 'vercel/ai-chatbot',
    });
    expect(parseGitHubRepoUrl('excalidraw')).toEqual({
      owner: 'excalidraw',
      repo: 'excalidraw',
      displaySlug: 'excalidraw',
    });
  });

  it('returns null for empty or single unknown tokens', () => {
    expect(parseGitHubRepoUrl('')).toBeNull();
    expect(parseGitHubRepoUrl('not-a-repo')).toBeNull();
  });
});

describe('formatStarCount', () => {
  it('formats star counts under and over 1000', () => {
    expect(formatStarCount(420)).toBe('420');
    expect(formatStarCount(4250)).toBe('4.3k');
  });
});

describe('fetchGitHubRepo', () => {
  it('extracts blobs, treePaths, and first-match manifests/schemas in a single pass', async () => {
    const requestedContents: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === 'https://api.github.com/repos/acme/demo') {
        return new Response(
          JSON.stringify({
            name: 'demo',
            full_name: 'acme/demo',
            html_url: 'https://github.com/acme/demo',
            description: 'Demo fullstack repo',
            stargazers_count: 1200,
            default_branch: 'main',
            language: 'TypeScript',
            private: false,
            topics: ['nextjs'],
            license: { spdx_id: 'MIT' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/branches?')) {
        return new Response(JSON.stringify([{ name: 'main' }]), { status: 200 });
      }
      if (url.includes('/git/trees/')) {
        return new Response(
          JSON.stringify({
            tree: [
              { path: 'src', type: 'tree' },
              { path: 'README.txt', type: 'blob', size: 120 },
              { path: 'README.md', type: 'blob', size: 240 },
              { path: '.env.sample', type: 'blob', size: 80 },
              { path: '.env.example', type: 'blob', size: 90 },
              { path: 'package.json', type: 'blob', size: 400 },
              { path: 'prisma/schema.prisma', type: 'blob', size: 300 },
              { path: 'docs/openapi.yaml', type: 'blob', size: 300 },
              { path: 'src/app/api/ping/route.ts', type: 'blob', size: 1024 },
              { path: 'src/components/Hero.tsx', type: 'blob', size: 2048 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/contents/')) {
        const pathMatch = url.match(/\/contents\/([^?]+)/);
        const filePath = pathMatch ? decodeURIComponent(pathMatch[1]) : '';
        requestedContents.push(filePath);
        if (filePath === 'package.json') {
          return new Response(
            JSON.stringify({ dependencies: { next: '15.0.0', react: '18.3.1' } }),
            { status: 200 },
          );
        }
        if (filePath === 'README.txt') {
          return new Response('Primary readme text from README.txt', { status: 200 });
        }
        if (filePath === '.env.sample') {
          return new Response('SAMPLE_API_KEY=abc123', { status: 200 });
        }
        if (filePath === 'prisma/schema.prisma') {
          return new Response('model Workspace { id String @id }', { status: 200 });
        }
        return new Response('', { status: 200 });
      }
      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', mockFetch);

    const repo = await fetchGitHubRepo('acme/demo');

    // Tree-order first-match precedence: README.txt before README.md, .env.sample before .env.example,
    // prisma/schema.prisma before docs/openapi.yaml
    expect(requestedContents).toContain('package.json');
    expect(requestedContents).toContain('README.txt');
    expect(requestedContents).not.toContain('README.md');
    expect(requestedContents).toContain('.env.sample');
    expect(requestedContents).not.toContain('.env.example');
    expect(requestedContents).toContain('prisma/schema.prisma');
    expect(requestedContents).not.toContain('docs/openapi.yaml');

    // Only blobs (not 'tree' entries) are counted
    expect(repo.fileTreeCount).toBe(9);
    expect(repo.framework).toBe('Next.js');
    expect(repo.readmeSummary).toContain('Primary readme text from README.txt');
    expect(repo.dossier?.routes).toContain('/api/ping');
    expect(repo.dossier?.schemas).toContain('schema.prisma');
    expect(repo.dossier?.schemas).toContain('Workspace');
    expect(repo.dossier?.envVars).toContain('SAMPLE_API_KEY');
  });
});
