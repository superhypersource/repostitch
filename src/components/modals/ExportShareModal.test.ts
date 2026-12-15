import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const memory = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, String(value)),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
};

vi.stubGlobal('localStorage', localStorageStub);
vi.stubGlobal('window', {
  localStorage: localStorageStub,
  crossOriginIsolated: false,
  location: { origin: 'http://localhost:5173', hash: '', pathname: '/workspace', search: '' },
  history: { replaceState: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
});

vi.mock('@xyflow/react', () => ({
  Background: () => null,
  BackgroundVariant: { Dots: 'dots' },
  Handle: () => null,
  Position: { Right: 'right', Left: 'left', Top: 'top', Bottom: 'bottom' },
  ReactFlow: () => null,
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => children,
  useReactFlow: () => ({ zoomIn: vi.fn(), zoomOut: vi.fn(), fitView: vi.fn() }),
}));

vi.mock('../../store/useStitchStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useStitchStore')>();
  const wrapped = Object.assign(
    <T,>(selector?: (state: ReturnType<typeof actual.useStitchStore.getState>) => T) => {
      const state = actual.useStitchStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useStitchStore
  );
  return {
    ...actual,
    useStitchStore: wrapped,
  };
});

const {
  ExportShareModal,
  buildExportIndexHtml,
  buildIframeEmbedSnippet,
  buildNextBuildGoal,
  copyTextToClipboard,
  escapeHtml,
} = await import('./ExportShareModal');
const { WorkspacePage, buildEmbedReferralUrl } = await import('../../pages/WorkspacePage');
const { useStitchStore } = await import('../../store/useStitchStore');
const { encodeWorkspaceSnapshot } = await import('../../services/shareState');

beforeEach(() => {
  memory.clear();
  window.location.hash = '';
  useStitchStore.setState({
    projectTitle: 'My AI Workspace Stitch',
    isExportModalOpen: false,
    allowRemix: true,
    isSharedReadOnly: false,
    viewMode: 'split',
  });
});

describe('ExportShareModal HTML escaping', () => {
  it('escapes HTML special characters and handles null, undefined, and non-string values', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(404)).toBe('404');
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });

  it('escapes productName in exported index.html title while preserving Unicode', () => {
    const breakoutHtml = buildExportIndexHtml('Demo</title><meta name="canary" content="injected">');
    expect(breakoutHtml).not.toContain('</title><meta name="canary" content="injected">');
    expect(breakoutHtml).toContain(
      '<title>Demo&lt;/title&gt;&lt;meta name=&quot;canary&quot; content=&quot;injected&quot;&gt;</title>'
    );

    const unicodeHtml = buildExportIndexHtml(`Café & "Studio" '26 — 🚀`);
    expect(unicodeHtml).toContain('<title>Café &amp; &quot;Studio&quot; &#39;26 — 🚀</title>');
  });
});

describe('ExportShareModal clipboard failure fallback and Next Builds', () => {
  it('reports clipboard write failures truthfully instead of faking success', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('Permission denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const failedResult = await copyTextToClipboard('https://repostitch.app/workspace#s=abc');
    expect(failedResult.ok).toBe(false);
    expect(failedResult.error).toContain('Permission denied');

    writeText.mockResolvedValueOnce(undefined);
    const successResult = await copyTextToClipboard('https://repostitch.app/workspace#s=abc');
    expect(successResult).toEqual({ ok: true });
  });

  it('builds iframe embed snippets with ?embed=1 preserving #s= hash and formats Next Build goals', () => {
    const snippet = buildIframeEmbedSnippet('https://repostitch.app/workspace#s=token123');
    expect(snippet).toContain('src="https://repostitch.app/workspace?embed=1#s=token123"');
    expect(snippet).toContain('height="640"');

    const goal = buildNextBuildGoal({
      title: 'Companion FastAPI / Express Gateway',
      description: 'Pair your stitched UI components with a containerized REST/SSE backend.',
    });
    expect(goal).toBe(
      'Companion FastAPI / Express Gateway: Pair your stitched UI components with a containerized REST/SSE backend.'
    );
  });

  it('renders interactive button cards for Possibility Engine · Next Builds and remix switch', () => {
    useStitchStore.setState({ isExportModalOpen: true, allowRemix: true, isSharedReadOnly: false });
    const html = renderToStaticMarkup(React.createElement(ExportShareModal));

    expect(html).toContain('Possibility Engine · Next Builds');
    expect(html).toContain('Apply &amp; Synthesize');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    // Next Build cards are interactive native buttons, not static divs
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*?Apply &amp; Synthesize/);
  });
});

describe('WorkspacePage ?embed=1 chrome suppression and read-only enforcement', () => {
  it('replaces the full editor header with a compact attribution bar and Remix CTA on ?embed=1', () => {
    const token = encodeWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Embedded AI Cockpit',
      repoSlugs: ['shadcn/ui'],
      designPresetId: 'framer',
      surfaceMode: 'dashboard',
      allowRemix: true,
    });
    window.location.hash = `#s=${token}`;
    useStitchStore.setState({
      projectTitle: 'Embedded AI Cockpit',
      allowRemix: true,
      isSharedReadOnly: false,
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [`/workspace?embed=1#s=${token}`] },
        React.createElement(WorkspacePage)
      )
    );

    expect(html).toContain('data-testid="embed-attribution-bar"');
    expect(html).toContain('Embedded AI Cockpit');
    expect(html).toContain('Remix in RepoStitch');
    expect(html).toContain(`href="/workspace#s=${token}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    // Full editor chrome must be suppressed in embed mode
    expect(html).not.toContain('Auto-Stitch');
    expect(html).not.toContain('Share / Export');
    expect(html).not.toContain('aria-label="Project title"');
  });

  it('switches the embed referral CTA to "Open in RepoStitch" when allowRemix is false', () => {
    const token = encodeWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Locked Embed Demo',
      repoSlugs: ['shadcn/ui'],
      designPresetId: 'obsidian',
      surfaceMode: 'landing',
      allowRemix: false,
    });
    window.location.hash = `#s=${token}`;
    useStitchStore.setState({
      projectTitle: 'Locked Embed Demo',
      allowRemix: false,
      isSharedReadOnly: true,
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [`/workspace?embed=1#s=${token}`] },
        React.createElement(WorkspacePage)
      )
    );

    expect(html).toContain('Open in RepoStitch');
    expect(html).not.toContain('Remix in RepoStitch');
    expect(buildEmbedReferralUrl(`#s=${token}`)).toBe(`/workspace#s=${token}`);
  });

  it('shows View-only badge and disables editing controls when isSharedReadOnly is true in normal workspace', () => {
    useStitchStore.setState({
      projectTitle: 'View-Only Shared Canvas',
      allowRemix: false,
      isSharedReadOnly: true,
      viewMode: 'preview',
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/workspace'] },
        React.createElement(WorkspacePage)
      )
    );

    expect(html).toContain('data-testid="view-only-badge"');
    expect(html).toContain('View-only');
    expect(html).toContain('aria-label="Project title (view-only)"');
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*aria-label="Project title \(view-only\)"/);
  });
});
