import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductBlueprint, StitchHtmlVersion, SurfaceMode } from '../types/repostitch';
import {
  capHtmlVersionsForStorage,
  DEFAULT_DRAFT_KEY,
  deleteWorkspaceDraft,
  getProjectDraftKey,
  loadWorkspaceDraft,
  loadWorkspaceDraftOrLegacy,
  MAX_STORED_HTML_VERSIONS_PER_SURFACE,
  resetWorkspaceDraftStorageForTests,
  saveWorkspaceDraft,
  type WorkspaceDraft,
} from './workspaceDraftStorage';
import { saveLocalWorkspaceSnapshot } from './shareState';

const memoryStorage = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, value: string) => void memoryStorage.set(key, String(value)),
  removeItem: (key: string) => void memoryStorage.delete(key),
  clear: () => memoryStorage.clear(),
  key: (index: number) => [...memoryStorage.keys()][index] ?? null,
  get length() {
    return memoryStorage.size;
  },
};

function createFakeIndexedDb() {
  const databases = new Map<string, Map<string, Map<string, unknown>>>();

  const fakeIdb = {
    open(dbName: string) {
      const request: Record<string, unknown> = {
        result: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        let stores = databases.get(dbName);
        const isNew = !stores;
        if (!stores) {
          stores = new Map<string, Map<string, unknown>>();
          databases.set(dbName, stores);
        }

        const db = {
          objectStoreNames: {
            contains: (name: string) => stores!.has(name),
          },
          createObjectStore: (name: string) => {
            if (!stores!.has(name)) {
              stores!.set(name, new Map<string, unknown>());
            }
            return {};
          },
          transaction: (storeName: string) => {
            const tx: Record<string, unknown> = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: (name: string) => {
                const map = stores!.get(name) ?? new Map<string, unknown>();
                stores!.set(name, map);
                return {
                  put: (value: { key: string }) => {
                    map.set(value.key, structuredClone(value));
                    queueMicrotask(() => {
                      if (typeof tx.oncomplete === 'function') tx.oncomplete();
                    });
                    return {};
                  },
                  get: (key: string) => {
                    const getReq: Record<string, unknown> = {
                      result: undefined,
                      onsuccess: null,
                      onerror: null,
                    };
                    queueMicrotask(() => {
                      const val = map.get(key);
                      getReq.result = val !== undefined ? structuredClone(val) : undefined;
                      if (typeof getReq.onsuccess === 'function') getReq.onsuccess();
                    });
                    return getReq;
                  },
                  delete: (key: string) => {
                    map.delete(key);
                    queueMicrotask(() => {
                      if (typeof tx.oncomplete === 'function') tx.oncomplete();
                    });
                    return {};
                  },
                };
              },
            };
            void storeName;
            return tx;
          },
          onclose: null,
        };

        request.result = db;
        if (isNew && typeof request.onupgradeneeded === 'function') {
          request.onupgradeneeded();
        }
        if (typeof request.onsuccess === 'function') {
          request.onsuccess();
        }
      });

      return request;
    },
  };

  return { fakeIdb, databases };
}

function makeBlueprint(name: string): ProductBlueprint {
  return {
    productName: name,
    tagline: `Tagline for ${name}`,
    targetAudience: 'Builders',
    coreProblemSolved: 'Testing persistence',
    synthesizedBy: 'local',
    generatedAt: '2026-12-11T00:00:00.000Z',
    repoRoleMap: [],
    landing: {
      heroHeadline: name,
      heroSubheadline: 'Subheadline',
      primaryCta: 'Start',
      secondaryCta: 'Docs',
      features: [],
      pricingTiers: [],
    },
    dashboard: {
      navItems: ['Overview'],
      kpis: [],
      primaryActionLabel: 'Run',
      modules: [],
    },
    mobile: {
      tabs: ['Home'],
      greeting: name,
      quickActions: ['Preview'],
      cards: [],
    },
  };
}

function makeHtmlVersion(surface: SurfaceMode, index: number): StitchHtmlVersion {
  return {
    id: `v${index}-${surface}`,
    versionLabel: `v${index}`,
    html: `<html><body>${surface} v${index}</body></html>`,
    prompt: `Prompt ${index}`,
    presetId: 'framer',
    source: 'local',
    timestamp: '12:00:00',
  };
}

function makeDraft(overrides: Partial<WorkspaceDraft> = {}): WorkspaceDraft {
  return {
    v: 1,
    projectId: 'proj_alpha',
    updatedAt: '2026-12-11T00:00:00.000Z',
    projectTitle: 'Alpha Workspace',
    repoSlugs: ['shadcn/ui', 'open-webui'],
    externalContextUrls: [],
    designPresetId: 'framer',
    surfaceMode: 'dashboard',
    connections: [
      { id: 'edge-shadcn/ui-to-master', source: 'shadcn/ui', target: 'stitched-frontend', accent: 'primary' },
    ],
    nodePositions: {
      'shadcn/ui': { x: 120, y: 240 },
      'stitched-frontend': { x: 520, y: 180 },
    },
    htmlVersions: {
      landing: [makeHtmlVersion('landing', 1)],
      dashboard: [makeHtmlVersion('dashboard', 1), makeHtmlVersion('dashboard', 2)],
      mobile: [],
      onboarding: [],
      pricing: [],
    },
    activeHtmlVersionIndex: {
      landing: 0,
      dashboard: 1,
      mobile: 0,
      onboarding: 0,
      pricing: 0,
    },
    productBlueprint: makeBlueprint('Alpha Workspace'),
    swarmSteps: [
      {
        id: 'step-1',
        stage: 'architect',
        agentName: 'Product Architect',
        summary: 'Mapped 2 repositories',
        status: 'done',
        timestamp: '12:00:01',
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  memoryStorage.clear();
  resetWorkspaceDraftStorageForTests();
  vi.stubGlobal('localStorage', localStorageStub);
  vi.stubGlobal('window', { localStorage: localStorageStub });
});

afterEach(() => {
  resetWorkspaceDraftStorageForTests();
  vi.unstubAllGlobals();
});

describe('workspaceDraftStorage', () => {
  it('round-trips full per-project drafts in IndexedDB and isolates projects', async () => {
    const { fakeIdb } = createFakeIndexedDb();
    vi.stubGlobal('indexedDB', fakeIdb);

    const alphaDraft = makeDraft({ projectId: 'proj_alpha', projectTitle: 'Alpha Studio' });
    const betaDraft = makeDraft({
      projectId: 'proj_beta',
      projectTitle: 'Beta Console',
      repoSlugs: ['excalidraw'],
      nodePositions: { excalidraw: { x: 99, y: 199 } },
    });

    await saveWorkspaceDraft(getProjectDraftKey('proj_alpha'), alphaDraft);
    await saveWorkspaceDraft(getProjectDraftKey('proj_beta'), betaDraft);

    const loadedAlpha = await loadWorkspaceDraft(getProjectDraftKey('proj_alpha'));
    const loadedBeta = await loadWorkspaceDraft(getProjectDraftKey('proj_beta'));

    expect(loadedAlpha?.projectTitle).toBe('Alpha Studio');
    expect(loadedAlpha?.nodePositions).toEqual(alphaDraft.nodePositions);
    expect(loadedAlpha?.connections).toEqual(alphaDraft.connections);
    expect(loadedAlpha?.swarmSteps).toEqual(alphaDraft.swarmSteps);
    expect(loadedAlpha?.htmlVersions.dashboard).toHaveLength(2);
    expect(loadedAlpha?.activeHtmlVersionIndex.dashboard).toBe(1);

    expect(loadedBeta?.projectTitle).toBe('Beta Console');
    expect(loadedBeta?.repoSlugs).toEqual(['excalidraw']);
    expect(loadedBeta?.nodePositions).toEqual({ excalidraw: { x: 99, y: 199 } });

    await deleteWorkspaceDraft(getProjectDraftKey('proj_alpha'));
    expect(await loadWorkspaceDraft(getProjectDraftKey('proj_alpha'))).toBeNull();
    expect((await loadWorkspaceDraft(getProjectDraftKey('proj_beta')))?.projectTitle).toBe('Beta Console');
  });

  it('caps stored htmlVersions per surface at 10 and adjusts activeHtmlVersionIndex', () => {
    const fifteenDashboard = Array.from({ length: 15 }, (_, idx) =>
      makeHtmlVersion('dashboard', idx + 1)
    );
    const capped = capHtmlVersionsForStorage(
      {
        landing: [],
        dashboard: fifteenDashboard,
        mobile: [],
        onboarding: [],
        pricing: [],
      },
      {
        landing: 0,
        dashboard: 12,
        mobile: 0,
        onboarding: 0,
        pricing: 0,
      }
    );

    expect(capped.htmlVersions.dashboard).toHaveLength(MAX_STORED_HTML_VERSIONS_PER_SURFACE);
    expect(capped.htmlVersions.dashboard[0].versionLabel).toBe('v6');
    expect(capped.htmlVersions.dashboard[9].versionLabel).toBe('v15');
    // Original index 12 (v13) shifted down by 5 dropped versions -> index 7 (v13)
    expect(capped.activeHtmlVersionIndex.dashboard).toBe(7);
    expect(capped.htmlVersions.dashboard[capped.activeHtmlVersionIndex.dashboard].versionLabel).toBe(
      'v13'
    );
  });

  it('migrates legacy repostitch_workspace_snapshot_v1 on first default load', async () => {
    const { fakeIdb } = createFakeIndexedDb();
    vi.stubGlobal('indexedDB', fakeIdb);

    saveLocalWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Legacy Workspace',
      repoSlugs: ['shadcn/ui', 'excalidraw'],
      designPresetId: 'obsidian',
      surfaceMode: 'landing',
    });

    const loaded = await loadWorkspaceDraftOrLegacy(DEFAULT_DRAFT_KEY);
    expect(loaded?.kind).toBe('legacy');
    if (loaded?.kind === 'legacy') {
      expect(loaded.snapshot.projectTitle).toBe('Legacy Workspace');
      expect(loaded.snapshot.repoSlugs).toEqual(['shadcn/ui', 'excalidraw']);
      expect(loaded.snapshot.designPresetId).toBe('obsidian');
    }
  });

  it('falls back gracefully to localStorage when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);

    const draft = makeDraft({ projectId: 'proj_fallback', projectTitle: 'Fallback Studio' });
    await saveWorkspaceDraft(getProjectDraftKey('proj_fallback'), draft);

    const loaded = await loadWorkspaceDraft(getProjectDraftKey('proj_fallback'));
    expect(loaded?.projectTitle).toBe('Fallback Studio');
    expect(loaded?.connections).toEqual(draft.connections);
    expect(loaded?.swarmSteps).toEqual(draft.swarmSteps);
  });
});
