import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RepoItem, SwarmStepEntry } from '../types/repostitch';
import { clearGitHubClientCache, PRESET_REPOS } from './github';
import { synthesizeProductBlueprint } from './productSynthesizer';

afterEach(() => {
  clearGitHubClientCache();
  vi.unstubAllGlobals();
});

function makeCustomRepo(overrides: Partial<RepoItem> = {}): RepoItem {
  return {
    id: 'acme/custom-app',
    slug: 'acme/custom-app',
    owner: 'acme',
    repo: 'custom-app',
    url: 'https://github.com/acme/custom-app',
    stars: 42,
    starsFormatted: '42',
    defaultBranch: 'main',
    branches: ['main'],
    selectedBranch: 'main',
    versionLabel: 'main',
    framework: 'React',
    architectureLayer: 'UI / Edge',
    detectedStacks: ['React', 'TypeScript'],
    accent: 'primary',
    isPublic: true,
    description: 'Custom application repository',
    topics: ['react'],
    readmeSummary: 'Existing local readme summary',
    components: [
      {
        id: 'acme/custom-app::Dashboard',
        name: 'Dashboard',
        filePath: 'src/Dashboard.tsx',
        sizeKb: 10,
        selected: true,
        category: 'ui',
        propsContract: { component: 'Dashboard' },
      },
    ],
    mockDataMode: true,
    inheritTailwindTokens: true,
    overrideDarkTheme: false,
    fetchStatus: 'error',
    ...overrides,
  };
}

describe('synthesizeProductBlueprint STAGE 1: SCOUT', () => {
  it('skips GitHub fetches for bundled presets when unauthenticated', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const steps: SwarmStepEntry[] = [];
    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'Preset Demo',
      repos: [
        PRESET_REPOS['shadcn/ui'],
        PRESET_REPOS['vercel/ai-chatbot'],
        PRESET_REPOS['tldraw/tldraw'],
      ],
      githubToken: null,
      onSwarmStep: (step) => steps.push(step),
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(blueprint.productName).toBeTruthy();
    const scoutStep = steps.find((s) => s.stage === 'scout');
    expect(scoutStep?.status).toBe('done');
  });

  it('reuses existing metadata for live repos without re-fetching GitHub', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const liveRepo = makeCustomRepo({ fetchStatus: 'live' });
    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'Live Reuse Demo',
      repos: [liveRepo],
      githubToken: null,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(blueprint.productName).toBeTruthy();
    const scoutStep = blueprint.swarmLog?.find((s) => s.stage === 'scout');
    expect(scoutStep?.status).toBe('done');
  });

  it('records a Scout warning status and completes local synthesis on HTTP 403/429 rate limits', async () => {
    const futureResetSeconds = Math.floor(Date.now() / 1000) + 900;
    const fetchSpy = vi.fn(async () => {
      return new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: {
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(futureResetSeconds),
        },
      });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const customRepo = makeCustomRepo({ fetchStatus: 'error' });
    const steps: SwarmStepEntry[] = [];
    const blueprint = await synthesizeProductBlueprint({
      projectTitle: 'Rate Limited Demo',
      repos: [customRepo],
      githubToken: null,
      onSwarmStep: (step) => steps.push(step),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(blueprint.productName).toBeTruthy();
    const scoutStep = steps.find((s) => s.stage === 'scout');
    expect(scoutStep?.status).toBe('warning');
    expect(scoutStep?.rateLimited).toBe(true);
    expect(scoutStep?.resetAt).toBe(futureResetSeconds * 1000);
    expect(scoutStep?.summary).toMatch(/rate limit/i);
  });

  it('sends only one pair of GitHub requests across repeated synthesis runs on the same custom repo within TTL', async () => {
    const fetchSpy = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/readme')) {
        return new Response('# Custom App\nDetailed documentation.', { status: 200 });
      }
      return new Response(
        JSON.stringify({
          full_name: 'acme/custom-app',
          description: 'Live description from GitHub',
          topics: ['react', 'dashboard'],
          stargazers_count: 42,
          default_branch: 'main',
          private: false,
          language: 'TypeScript',
          html_url: 'https://github.com/acme/custom-app',
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const customRepo = makeCustomRepo({ fetchStatus: 'error' });

    await synthesizeProductBlueprint({
      projectTitle: 'Cache Run 1',
      repos: [customRepo],
      githubToken: null,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    await synthesizeProductBlueprint({
      projectTitle: 'Cache Run 2',
      repos: [customRepo],
      githubToken: null,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
