import { describe, expect, it } from 'vitest';
import {
  computeWorkspaceHistoryKey,
  deleteWorkspaceHistory,
  loadWorkspaceHistory,
  MAX_HTML_VERSIONS_PER_SURFACE,
  MAX_REFINEMENT_TURNS_PER_SURFACE,
  REFINEMENT_HISTORY_STORE_NAME,
  saveWorkspaceHistory,
} from './refinementHistoryDb';
import type { RefinementTurn, StitchHtmlVersion, SurfaceMode } from '../types/repostitch';

function createEmptySurfaces<T>(factory: () => T): Record<SurfaceMode, T> {
  return {
    landing: factory(),
    dashboard: factory(),
    mobile: factory(),
    onboarding: factory(),
    pricing: factory(),
  };
}

function makeVersion(n: number): StitchHtmlVersion {
  return {
    id: `v${n}-dashboard`,
    versionLabel: `v${n}`,
    html: `<!DOCTYPE html><html><body><h1>Version ${n}</h1></body></html>`,
    prompt: `Prompt ${n}`,
    presetId: 'auto',
    source: 'local',
    timestamp: `12:00:0${n % 10}`,
  };
}

function makeTurn(n: number): RefinementTurn {
  return {
    id: `turn-${n}`,
    instruction: `Refine step ${n}`,
    summary: `v${n + 1} (local · passed)`,
    timestamp: `12:00:0${n % 10}`,
    versionLabel: `v${n + 1}`,
  };
}

function createFakeIndexedDb(options?: {
  failOpen?: 'throw' | 'error';
  failPut?: 'throw' | 'error';
  failGet?: 'throw' | 'error';
}): { factory: IDBFactory; backing: Map<string, unknown> } {
  const backing = new Map<string, unknown>();

  const factory = {
    open: () => {
      if (options?.failOpen === 'throw') {
        throw new Error('SecurityError: IndexedDB blocked');
      }
      const req: Record<string, unknown> = {
        result: null,
        onerror: null,
        onsuccess: null,
        onupgradeneeded: null,
        onblocked: null,
      };

      const fakeDb = {
        objectStoreNames: {
          contains: (name: string) => name === REFINEMENT_HISTORY_STORE_NAME,
        },
        createObjectStore: () => ({}),
        close: () => {},
        transaction: () => {
          const tx: Record<string, unknown> = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => ({
              put: (value: { workspaceKey: string }) => {
                if (options?.failPut === 'throw') {
                  throw new Error('QuotaExceededError');
                }
                const putReq: Record<string, unknown> = { onerror: null, onsuccess: null };
                queueMicrotask(() => {
                  if (options?.failPut === 'error') {
                    (putReq.onerror as (() => void) | null)?.();
                    (tx.onerror as (() => void) | null)?.();
                    return;
                  }
                  backing.set(value.workspaceKey, structuredClone(value));
                  (putReq.onsuccess as (() => void) | null)?.();
                  (tx.oncomplete as (() => void) | null)?.();
                });
                return putReq;
              },
              get: (key: string) => {
                if (options?.failGet === 'throw') {
                  throw new Error('Read failed');
                }
                const getReq: Record<string, unknown> = {
                  result: undefined,
                  onerror: null,
                  onsuccess: null,
                };
                queueMicrotask(() => {
                  if (options?.failGet === 'error') {
                    (getReq.onerror as (() => void) | null)?.();
                    (tx.onerror as (() => void) | null)?.();
                    return;
                  }
                  const found = backing.get(key);
                  getReq.result = found ? structuredClone(found) : undefined;
                  (getReq.onsuccess as (() => void) | null)?.();
                  (tx.oncomplete as (() => void) | null)?.();
                });
                return getReq;
              },
              delete: (key: string) => {
                const delReq: Record<string, unknown> = { onerror: null, onsuccess: null };
                queueMicrotask(() => {
                  backing.delete(key);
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
        if (options?.failOpen === 'error') {
          (req.onerror as (() => void) | null)?.();
          return;
        }
        req.result = fakeDb;
        (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });

      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return { factory, backing };
}

describe('refinementHistoryDb IndexedDB persistence', () => {
  it('computes stable normalized keys independent of surfaceMode', () => {
    const k1 = computeWorkspaceHistoryKey({
      projectTitle: '  My AI Workspace Stitch ',
      repoSlugs: ['shadcn/ui', 'Vercel/AI-Chatbot'],
    });
    const k2 = computeWorkspaceHistoryKey({
      projectTitle: 'my ai workspace stitch',
      repoSlugs: ['shadcn/ui', 'vercel/ai-chatbot'],
    });
    const k3 = computeWorkspaceHistoryKey({
      projectTitle: 'my ai workspace stitch',
      repoSlugs: ['shadcn/ui', 'excalidraw'],
    });

    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('saves, loads, and deletes workspace refinement history and HTML versions', async () => {
    const { factory } = createFakeIndexedDb();
    const key = computeWorkspaceHistoryKey({
      projectTitle: 'Demo Stitch',
      repoSlugs: ['shadcn/ui'],
    });

    const htmlVersions = createEmptySurfaces<StitchHtmlVersion[]>(() => []);
    htmlVersions.dashboard = [makeVersion(1), makeVersion(2), makeVersion(3)];
    const refinementHistory = createEmptySurfaces<RefinementTurn[]>(() => []);
    refinementHistory.dashboard = [makeTurn(1), makeTurn(2)];
    const activeHtmlVersionIndex = createEmptySurfaces<number>(() => 0);
    activeHtmlVersionIndex.dashboard = 1;

    const saved = await saveWorkspaceHistory(
      {
        workspaceKey: key,
        htmlVersions,
        refinementHistory,
        activeHtmlVersionIndex,
      },
      factory
    );
    expect(saved).toBe(true);

    const loaded = await loadWorkspaceHistory(key, factory);
    expect(loaded).not.toBeNull();
    expect(loaded?.htmlVersions.dashboard).toHaveLength(3);
    expect(loaded?.refinementHistory.dashboard).toHaveLength(2);
    expect(loaded?.activeHtmlVersionIndex.dashboard).toBe(1);

    const deleted = await deleteWorkspaceHistory(key, factory);
    expect(deleted).toBe(true);
    expect(await loadWorkspaceHistory(key, factory)).toBeNull();
  });

  it('caps stored turns and HTML versions per surface and clamps active index', async () => {
    const { factory } = createFakeIndexedDb();
    const key = 'ws::capped::shadcn/ui';

    const htmlVersions = createEmptySurfaces<StitchHtmlVersion[]>(() => []);
    htmlVersions.dashboard = Array.from({ length: 20 }, (_, i) => makeVersion(i + 1));
    const refinementHistory = createEmptySurfaces<RefinementTurn[]>(() => []);
    refinementHistory.dashboard = Array.from({ length: 20 }, (_, i) => makeTurn(i + 1));
    const activeHtmlVersionIndex = createEmptySurfaces<number>(() => 0);
    activeHtmlVersionIndex.dashboard = 999;

    await saveWorkspaceHistory(
      { workspaceKey: key, htmlVersions, refinementHistory, activeHtmlVersionIndex },
      factory
    );

    const loaded = await loadWorkspaceHistory(key, factory);
    expect(loaded?.htmlVersions.dashboard).toHaveLength(MAX_HTML_VERSIONS_PER_SURFACE);
    expect(loaded?.htmlVersions.dashboard[0].versionLabel).toBe(
      `v${20 - MAX_HTML_VERSIONS_PER_SURFACE + 1}`
    );
    expect(loaded?.refinementHistory.dashboard).toHaveLength(MAX_REFINEMENT_TURNS_PER_SURFACE);
    expect(loaded?.activeHtmlVersionIndex.dashboard).toBe(MAX_HTML_VERSIONS_PER_SURFACE - 1);
  });

  it('degrades gracefully when IndexedDB is unavailable, blocked, or exceeds quota', async () => {
    const emptyPayload = {
      workspaceKey: 'ws::fallback::repo',
      htmlVersions: createEmptySurfaces<StitchHtmlVersion[]>(() => []),
      refinementHistory: createEmptySurfaces<RefinementTurn[]>(() => []),
      activeHtmlVersionIndex: createEmptySurfaces<number>(() => 0),
    };

    // Unavailable (null)
    expect(await saveWorkspaceHistory(emptyPayload, null)).toBe(false);
    expect(await loadWorkspaceHistory('ws::fallback::repo', null)).toBeNull();
    expect(await deleteWorkspaceHistory('ws::fallback::repo', null)).toBe(false);

    // Synchronous open throw (private browsing SecurityError)
    const throwOpen = createFakeIndexedDb({ failOpen: 'throw' }).factory;
    expect(await saveWorkspaceHistory(emptyPayload, throwOpen)).toBe(false);
    expect(await loadWorkspaceHistory('ws::fallback::repo', throwOpen)).toBeNull();

    // Async open error
    const errOpen = createFakeIndexedDb({ failOpen: 'error' }).factory;
    expect(await saveWorkspaceHistory(emptyPayload, errOpen)).toBe(false);
    expect(await loadWorkspaceHistory('ws::fallback::repo', errOpen)).toBeNull();

    // QuotaExceededError on put
    const quotaPut = createFakeIndexedDb({ failPut: 'throw' }).factory;
    expect(await saveWorkspaceHistory(emptyPayload, quotaPut)).toBe(false);

    const errPut = createFakeIndexedDb({ failPut: 'error' }).factory;
    expect(await saveWorkspaceHistory(emptyPayload, errPut)).toBe(false);

    // Read failure
    const errGet = createFakeIndexedDb({ failGet: 'error' }).factory;
    expect(await loadWorkspaceHistory('ws::fallback::repo', errGet)).toBeNull();
  });
});
