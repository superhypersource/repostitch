import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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
  location: { origin: 'http://localhost:5173', hash: '', pathname: '/workspace' },
  history: { replaceState: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
});

const mockStoreState = {
  isExportModalOpen: true,
  closeExportModal: () => {},
  workspaceRepos: [
    {
      id: 'repo-1',
      slug: 'superhypersource/repostitch',
      selectedBranch: 'main',
      framework: 'React',
      architectureLayer: 'frontend',
      detectedStacks: ['react', 'vite'],
      components: [],
      mockDataMode: false,
    },
  ],
  projectTitle: 'Demo Stitch',
  productBlueprint: {
    productName: 'Demo Stitch',
    tagline: 'Stitched demo product',
    architectureSummary: 'Summary',
    keyFeatures: [],
  },
  surfaceMode: 'desktop',
  htmlVersions: [],
  activeHtmlVersionIndex: 0,
  allowRemix: true,
  setAllowRemix: () => {},
  appendLog: () => {},
  buildShareableUrl: () => 'http://localhost:5173/workspace#s=demo',
  githubUser: null,
  githubToken: null,
  openGitHubModal: () => {},
};

vi.mock('../../store/useStitchStore', () => ({
  useStitchStore: (selector?: (state: typeof mockStoreState) => unknown) =>
    selector ? selector(mockStoreState) : mockStoreState,
}));

const { ExportShareModal } = await import('./ExportShareModal');

function computeAccessibleTextFromHtml(fragment: string): string {
  // Remove elements hidden from assistive technology via aria-hidden="true"
  const withoutHidden = fragment.replace(
    /<([a-z0-9-]+)\b[^>]*\baria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi,
    ' '
  );
  return withoutHidden
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('ExportShareModal accessibility', () => {
  it('hides Material Symbols ligature spans inside export buttons so accessible names omit raw ligatures', () => {
    const html = renderToStaticMarkup(<ExportShareModal />);

    const buttons = Array.from(html.matchAll(/<button\b[\s\S]*?<\/button>/gi), (m) => m[0]);
    const findButtonByHeading = (heading: string) =>
      buttons.find((btn) => btn.includes(`>${heading}<`));

    const deployBtn = findButtonByHeading('Deploy Live');
    const zipBtn = findButtonByHeading('Download Standalone ZIP');
    const embedBtn = findButtonByHeading('Embed Iframe');

    expect(deployBtn).toBeDefined();
    expect(zipBtn).toBeDefined();
    expect(embedBtn).toBeDefined();

    expect(deployBtn).toContain('aria-hidden="true"');
    expect(zipBtn).toContain('aria-hidden="true"');
    expect(embedBtn).toContain('aria-hidden="true"');

    const deployAccessibleName = computeAccessibleTextFromHtml(deployBtn!);
    const zipAccessibleName = computeAccessibleTextFromHtml(zipBtn!);
    const embedAccessibleName = computeAccessibleTextFromHtml(embedBtn!);

    expect(deployAccessibleName).toContain('Deploy Live');
    expect(deployAccessibleName).not.toContain('rocket_launch');

    expect(zipAccessibleName).toContain('Download Standalone ZIP');
    expect(zipAccessibleName).not.toContain('folder_zip');

    expect(embedAccessibleName).toBe('Embed Iframe Copy embed code for docs or portfolios.');
    expect(embedAccessibleName.startsWith('code ')).toBe(false);
  });
});
