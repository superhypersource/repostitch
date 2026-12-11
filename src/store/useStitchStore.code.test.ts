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
  location: { origin: 'http://localhost:5173', hash: '' },
  history: { replaceState: () => {} },
});

const { useStitchStore } = await import('./useStitchStore');

describe('useStitchStore code workbench actions', () => {
  beforeEach(async () => {
    delete globalThis.__REPOSTITCH_WC_INSTANCE__;
    await useStitchStore.getState().ensureWorkspaceInitialized();
    useStitchStore.setState({
      viewMode: 'split',
      manualFileEdits: {},
      generatedFileBaselines: {},
      seededCodeFiles: {},
      activeCodeFilePath: null,
      isDirtyStitchConfirmOpen: false,
      inspectedRepoId: null,
    });
  });

  it('switches to code mode and focuses the requested file via openFileInCode', () => {
    useStitchStore.setState({ inspectedRepoId: 'repo-1' });
    useStitchStore.getState().openFileInCode('src/stitched/Hero.tsx', 'export const Hero = () => <h1 />;');

    const state = useStitchStore.getState();
    expect(state.viewMode).toBe('code');
    expect(state.inspectedRepoId).toBeNull();
    expect(state.activeCodeFilePath).toBe('src/stitched/Hero.tsx');
    expect(state.seededCodeFiles['src/stitched/Hero.tsx']).toContain('Hero');
  });

  it('saves and resets AI Stitch surface HTML files and refreshes previewRefreshKey', async () => {
    const before = useStitchStore.getState();
    const initialRefreshKey = before.previewRefreshKey;
    const activeIdx = before.activeHtmlVersionIndex.landing ?? 0;
    const originalHtml = before.htmlVersions.landing[activeIdx]?.html ?? '';
    expect(originalHtml.length).toBeGreaterThan(50);

    const editedHtml = '<!doctype html><html><body><h1>Manually Edited Landing</h1></body></html>';
    const saveResult = await useStitchStore
      .getState()
      .saveManualFileEdit('screens/landing.html', editedHtml);

    expect(saveResult.updatedSurface).toBe('landing');
    expect(saveResult.writtenToWebContainer).toBe(false);

    const afterSave = useStitchStore.getState();
    expect(afterSave.surfaceMode).toBe('landing');
    expect(afterSave.previewRefreshKey).toBeGreaterThan(initialRefreshKey);
    expect(afterSave.manualFileEdits['screens/landing.html']).toBe(editedHtml);
    expect(afterSave.htmlVersions.landing[activeIdx]?.html).toBe(editedHtml);

    const restored = await useStitchStore.getState().resetManualFileEdit('screens/landing.html');
    expect(restored).toBe(originalHtml);

    const afterReset = useStitchStore.getState();
    expect(afterReset.manualFileEdits['screens/landing.html']).toBeUndefined();
    expect(afterReset.htmlVersions.landing[activeIdx]?.html).toBe(originalHtml);
  });

  it('pauses runStitch with dirty-file warning when manual edits exist', async () => {
    await useStitchStore
      .getState()
      .saveManualFileEdit('src/App.tsx', 'export default function App() { return <main />; }', 'orig');

    const beforeStitch = useStitchStore.getState().lastStitchActionAt;
    useStitchStore.getState().runStitch();

    const afterAttempt = useStitchStore.getState();
    expect(afterAttempt.isDirtyStitchConfirmOpen).toBe(true);
    expect(afterAttempt.lastStitchActionAt).toBe(beforeStitch);
  });
});
