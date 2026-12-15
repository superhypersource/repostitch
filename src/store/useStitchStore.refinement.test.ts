import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStitchStore } from './useStitchStore';

describe('useStitchStore multi-turn refinement history & runtime error bridge', () => {
  beforeEach(() => {
    useStitchStore.setState({
      surfaceMode: 'dashboard',
      isGeneratingDesign: false,
      isSynthesizing: false,
      swarmSteps: [],
      consoleLogs: [],
      refinementHistory: {
        landing: [],
        dashboard: [],
        mobile: [],
        onboarding: [],
        pricing: [],
      },
      lastRuntimeError: null,
      runtimeRepairAttempts: {},
      geminiApiKey: null,
      openRouterApiKey: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retains multi-turn refinement history per surface and passes prior turns to refineStitchHtml', async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();

    const capturedBodies: Array<{ messages?: Array<{ role: string; content: string }> }> = [];
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      capturedBodies.push(body);
      const validHtml = `<!DOCTYPE html>
<html lang="en"><head><title>Refined</title></head>
<body>
  <main>
    <h1>Refined Dashboard</h1>
    <p>Uses shadcn/ui, vercel/ai-chatbot, and tldraw/tldraw</p>
    <button id="act" type="button">Action</button>
  </main>
  <script>document.getElementById('act').addEventListener('click', function(){});</script>
</body></html>`;
      return new Response(
        JSON.stringify({
          model: 'nvidia/nemotron-3-nano-30b-a3b:free',
          choices: [{ message: { content: validHtml } }],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    useStitchStore.setState({
      llmProvider: 'openrouter',
      openRouterApiKey: 'test-key',
      openRouterModel: 'nvidia/nemotron-3-nano-30b-a3b:free',
    });

    await useStitchStore.getState().refineDesign('Add compact sidebar filters');
    expect(useStitchStore.getState().refinementHistory.dashboard).toHaveLength(1);
    expect(useStitchStore.getState().refinementHistory.dashboard[0].instruction).toBe(
      'Add compact sidebar filters'
    );

    await useStitchStore.getState().refineDesign('Add dark telemetry badges');
    expect(useStitchStore.getState().refinementHistory.dashboard).toHaveLength(2);

    // Second turn must receive the first turn in its multi-turn messages array
    const secondCallMessages = capturedBodies[capturedBodies.length - 1]?.messages ?? [];
    expect(
      secondCallMessages.some((m) => m.content.includes('Add compact sidebar filters'))
    ).toBe(true);
    expect(
      secondCallMessages.some((m) => m.content.includes('Add dark telemetry badges'))
    ).toBe(true);
  });

  it('captures repostitch:runtime-error, logs it, and invokes bounded auto-repair with retry cap', async () => {
    await useStitchStore.getState().ensureWorkspaceInitialized();
    const initialVersionCount = useStitchStore.getState().htmlVersions.dashboard.length;

    await useStitchStore.getState().handlePreviewRuntimeError({
      message: 'TypeError: Cannot read properties of null (reading addEventListener)',
      stack: 'TypeError: Cannot read properties of null\n    at init (preview.html:42:10)',
      source: 'iframe',
      surface: 'dashboard',
      timestamp: '12:00:00',
    });

    const stateAfterRepair = useStitchStore.getState();
    expect(stateAfterRepair.lastRuntimeError?.message).toContain('Cannot read properties of null');
    expect(
      stateAfterRepair.consoleLogs.some(
        (l) => l.type === 'error' && l.message.includes('runtime-error:iframe')
      )
    ).toBe(true);
    expect(
      stateAfterRepair.swarmSteps.some((s) => s.agentName === 'Runtime Guard')
    ).toBe(true);
    expect(stateAfterRepair.htmlVersions.dashboard.length).toBe(initialVersionCount + 1);
    const repairedVersion =
      stateAfterRepair.htmlVersions.dashboard[stateAfterRepair.htmlVersions.dashboard.length - 1];
    expect(repairedVersion.prompt).toContain('Auto-repair:');

    // Verify retry cap stops runaway loops on the same version key
    const fixedVersionId = repairedVersion.id;
    useStitchStore.setState({
      runtimeRepairAttempts: { [`dashboard:${fixedVersionId}`]: 2 },
    });
    const countBeforeCap = useStitchStore.getState().htmlVersions.dashboard.length;

    await useStitchStore.getState().handlePreviewRuntimeError({
      message: 'Repeated crash',
      source: 'webcontainer',
      componentTitle: 'ChartPanel',
      repoSlug: 'shadcn/ui',
      surface: 'dashboard',
      timestamp: '12:00:05',
    });

    expect(useStitchStore.getState().htmlVersions.dashboard.length).toBe(countBeforeCap);
    expect(
      useStitchStore
        .getState()
        .consoleLogs.some((l) => l.message.includes('Reached auto-repair cap'))
    ).toBe(true);
  });

  it('persists refinement history and HTML versions to IndexedDB and restores them on reload without changing #s= share URLs', async () => {
    const localStorageMem = new Map<string, string>();
    const localStorageStub = {
      getItem: (key: string) => localStorageMem.get(key) ?? null,
      setItem: (key: string, value: string) => void localStorageMem.set(key, String(value)),
      removeItem: (key: string) => void localStorageMem.delete(key),
      clear: () => localStorageMem.clear(),
      key: (index: number) => [...localStorageMem.keys()][index] ?? null,
      get length() {
        return localStorageMem.size;
      },
    };
    const idbBacking = new Map<string, unknown>();
    const fakeIdb = {
      open: () => {
        const req: Record<string, unknown> = {
          result: null,
          onerror: null,
          onsuccess: null,
          onupgradeneeded: null,
          onblocked: null,
        };
        const fakeDb = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          close: () => {},
          transaction: () => {
            const tx: Record<string, unknown> = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: (value: { workspaceKey: string }) => {
                  const putReq: Record<string, unknown> = { onerror: null, onsuccess: null };
                  queueMicrotask(() => {
                    idbBacking.set(value.workspaceKey, structuredClone(value));
                    (putReq.onsuccess as (() => void) | null)?.();
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                  return putReq;
                },
                get: (key: string) => {
                  const getReq: Record<string, unknown> = {
                    result: undefined,
                    onerror: null,
                    onsuccess: null,
                  };
                  queueMicrotask(() => {
                    const found = idbBacking.get(key);
                    getReq.result = found ? structuredClone(found) : undefined;
                    (getReq.onsuccess as (() => void) | null)?.();
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                  return getReq;
                },
                delete: (key: string) => {
                  const delReq: Record<string, unknown> = { onerror: null, onsuccess: null };
                  queueMicrotask(() => {
                    idbBacking.delete(key);
                    (delReq.onsuccess as (() => void) | null)?.();
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                  return delReq;
                },
              }),
            };
            return tx;
          },
        };
        queueMicrotask(() => {
          req.result = fakeDb;
          (req.onsuccess as (() => void) | null)?.();
        });
        return req as unknown as IDBOpenDBRequest;
      },
    } as unknown as IDBFactory;

    vi.stubGlobal('localStorage', localStorageStub);
    vi.stubGlobal('indexedDB', fakeIdb);
    vi.stubGlobal('window', {
      localStorage: localStorageStub,
      indexedDB: fakeIdb,
      location: { origin: 'http://localhost:5173', hash: '', pathname: '/workspace' },
      history: { replaceState: () => {} },
    });

    vi.resetModules();
    const { useStitchStore: freshStore1 } = await import('./useStitchStore');
    const { decodeWorkspaceSnapshot } = await import('../services/shareState');

    await freshStore1.getState().ensureWorkspaceInitialized();
    await freshStore1.getState().refineDesign('Add compact telemetry cards');
    await freshStore1.getState().refineDesign('Switch header to monochrome');
    freshStore1.getState().selectHtmlVersion(1);

    // Allow microtask queue for IndexedDB writes to settle
    await new Promise((r) => setTimeout(r, 20));

    // Share URL must remain compact and unchanged (no refinementHistory or htmlVersions)
    const shareUrl = freshStore1.getState().buildShareableUrl();
    const hash = shareUrl.slice(shareUrl.indexOf('#s='));
    const decoded = decodeWorkspaceSnapshot(hash);
    expect(decoded).not.toBeNull();
    expect(Object.keys(decoded ?? {}).sort()).toEqual([
      'designPresetId',
      'externalContextUrls',
      'productBrief',
      'projectTitle',
      'repoSlugs',
      'surfaceMode',
      'v',
    ]);

    // Simulate full browser reload by resetting modules and calling restoreFromShareHashOrStorage
    vi.resetModules();
    const { useStitchStore: freshStore2 } = await import('./useStitchStore');
    const restored = await freshStore2.getState().restoreFromShareHashOrStorage();
    expect(restored).toBe(true);

    const restoredState = freshStore2.getState();
    expect(restoredState.refinementHistory.dashboard).toHaveLength(2);
    expect(restoredState.refinementHistory.dashboard[0].instruction).toBe(
      'Add compact telemetry cards'
    );
    expect(restoredState.refinementHistory.dashboard[1].instruction).toBe(
      'Switch header to monochrome'
    );
    expect(restoredState.htmlVersions.dashboard.length).toBeGreaterThanOrEqual(3);
    expect(restoredState.activeHtmlVersionIndex.dashboard).toBe(1);

    // Clearing history clears active surface turns and persists
    freshStore2.getState().clearRefinementHistory('dashboard');
    expect(freshStore2.getState().refinementHistory.dashboard).toHaveLength(0);

    // Starting a new workspace via inventProduct resets stored history cleanly
    await freshStore2.getState().refineDesign('Temporary turn before invent');
    await new Promise((r) => setTimeout(r, 20));
    expect(idbBacking.size).toBeGreaterThan(0);

    await freshStore2.getState().inventProduct();
    await new Promise((r) => setTimeout(r, 20));
    expect(freshStore2.getState().refinementHistory.dashboard).toHaveLength(0);
    expect(idbBacking.size).toBe(0);
  });

  it('continues refining normally in memory when IndexedDB throws errors', async () => {
    const brokenIdb = {
      open: () => {
        throw new Error('SecurityError: IndexedDB unavailable in private mode');
      },
    } as unknown as IDBFactory;

    vi.stubGlobal('indexedDB', brokenIdb);
    await useStitchStore.getState().ensureWorkspaceInitialized();
    await expect(
      useStitchStore.getState().refineDesign('Add rounded card borders')
    ).resolves.toBeUndefined();

    const turns = useStitchStore.getState().refinementHistory.dashboard;
    expect(turns.some((t) => t.instruction === 'Add rounded card borders')).toBe(true);
  });
});
