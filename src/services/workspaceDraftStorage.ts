import type {
  DesignPresetId,
  ExternalContextUrl,
  ProductBlueprint,
  ProductScreenBrief,
  RepoAccent,
  StitchHtmlVersion,
  SurfaceMode,
  SwarmStepEntry,
} from '../types/repostitch';
import { loadLocalWorkspaceSnapshot, type WorkspaceShareSnapshot } from './shareState';

export interface WorkspaceDraftConnection {
  id: string;
  source: string;
  target: string;
  accent: RepoAccent;
}

export interface WorkspaceDraft {
  v: 1;
  projectId: string | null;
  updatedAt: string;
  projectTitle: string;
  repoSlugs: string[];
  externalContextUrls: ExternalContextUrl[];
  designPresetId: DesignPresetId;
  surfaceMode: SurfaceMode;
  productBrief?: ProductScreenBrief;
  connections: WorkspaceDraftConnection[];
  nodePositions: Record<string, { x: number; y: number }>;
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>;
  activeHtmlVersionIndex: Record<SurfaceMode, number>;
  productBlueprint: ProductBlueprint;
  swarmSteps: SwarmStepEntry[];
}

export type LoadedWorkspaceDraftResult =
  | { kind: 'draft'; draft: WorkspaceDraft }
  | { kind: 'legacy'; snapshot: WorkspaceShareSnapshot }
  | null;

interface StoredDraftEnvelope {
  key: string;
  draft: WorkspaceDraft;
}

const IDB_DATABASE_NAME = 'repostitch_workspaces_v1';
const IDB_DATABASE_VERSION = 1;
const IDB_STORE_NAME = 'drafts';
const FALLBACK_STORAGE_PREFIX = 'repostitch_workspace_draft_v1:';

export const DEFAULT_DRAFT_KEY = 'default';
export const MAX_STORED_HTML_VERSIONS_PER_SURFACE = 10;

const ALL_SURFACES: readonly SurfaceMode[] = [
  'landing',
  'dashboard',
  'mobile',
  'onboarding',
  'pricing',
];

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function getProjectDraftKey(projectId: string | null | undefined): string {
  const trimmed = projectId?.trim();
  return trimmed ? `project:${trimmed}` : DEFAULT_DRAFT_KEY;
}

export function capHtmlVersionsForStorage(
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>,
  activeHtmlVersionIndex: Record<SurfaceMode, number>,
  maxPerSurface = MAX_STORED_HTML_VERSIONS_PER_SURFACE
): {
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>;
  activeHtmlVersionIndex: Record<SurfaceMode, number>;
} {
  const cappedVersions = {} as Record<SurfaceMode, StitchHtmlVersion[]>;
  const cappedIndices = {} as Record<SurfaceMode, number>;
  const limit = Math.max(1, maxPerSurface);

  for (const surface of ALL_SURFACES) {
    const list = Array.isArray(htmlVersions?.[surface]) ? htmlVersions[surface] : [];
    const currentIndex =
      typeof activeHtmlVersionIndex?.[surface] === 'number' &&
      Number.isFinite(activeHtmlVersionIndex[surface])
        ? activeHtmlVersionIndex[surface]
        : 0;

    if (list.length > limit) {
      const removedCount = list.length - limit;
      const sliced = list.slice(removedCount);
      cappedVersions[surface] = sliced;
      cappedIndices[surface] = Math.max(0, Math.min(sliced.length - 1, currentIndex - removedCount));
    } else {
      cappedVersions[surface] = list;
      cappedIndices[surface] =
        list.length === 0 ? 0 : Math.max(0, Math.min(list.length - 1, currentIndex));
    }
  }

  return {
    htmlVersions: cappedVersions,
    activeHtmlVersionIndex: cappedIndices,
  };
}

function normalizeDraft(draft: WorkspaceDraft): WorkspaceDraft {
  const { htmlVersions, activeHtmlVersionIndex } = capHtmlVersionsForStorage(
    draft.htmlVersions,
    draft.activeHtmlVersionIndex
  );
  return {
    v: 1,
    projectId: draft.projectId ?? null,
    updatedAt: draft.updatedAt || new Date().toISOString(),
    projectTitle: draft.projectTitle || 'My AI Workspace Stitch',
    repoSlugs: Array.isArray(draft.repoSlugs)
      ? draft.repoSlugs.filter((s): s is string => typeof s === 'string').slice(0, 24)
      : [],
    externalContextUrls: Array.isArray(draft.externalContextUrls) ? draft.externalContextUrls : [],
    designPresetId: draft.designPresetId || 'auto',
    surfaceMode: draft.surfaceMode || 'dashboard',
    productBrief: draft.productBrief,
    connections: Array.isArray(draft.connections) ? draft.connections : [],
    nodePositions:
      draft.nodePositions && typeof draft.nodePositions === 'object' ? draft.nodePositions : {},
    htmlVersions,
    activeHtmlVersionIndex,
    productBlueprint: draft.productBlueprint,
    swarmSteps: Array.isArray(draft.swarmSteps) ? draft.swarmSteps : [],
  };
}

function isValidDraft(value: unknown): value is WorkspaceDraft {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WorkspaceDraft>;
  return (
    candidate.v === 1 &&
    typeof candidate.projectTitle === 'string' &&
    Array.isArray(candidate.repoSlugs) &&
    candidate.productBlueprint !== undefined &&
    typeof candidate.productBlueprint === 'object' &&
    candidate.htmlVersions !== undefined &&
    typeof candidate.htmlVersions === 'object'
  );
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof globalThis === 'undefined') return null;
  try {
    const factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (factory && typeof factory.open === 'function') {
      return factory;
    }
  } catch {
    // Accessing indexedDB can throw SecurityError in restricted contexts
  }
  return null;
}

function openDraftDatabase(): Promise<IDBDatabase | null> {
  const idb = getIndexedDbFactory();
  if (!idb) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = idb.open(IDB_DATABASE_NAME, IDB_DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function saveFallbackDraft(key: string, draft: WorkspaceDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${FALLBACK_STORAGE_PREFIX}${key}`, JSON.stringify(draft));
  } catch {
    // ignore quota/storage errors
  }
}

function loadFallbackDraft(key: string): WorkspaceDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${FALLBACK_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidDraft(parsed) ? normalizeDraft(parsed) : null;
  } catch {
    return null;
  }
}

function deleteFallbackDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${FALLBACK_STORAGE_PREFIX}${key}`);
  } catch {
    // ignore storage errors
  }
}

export async function saveWorkspaceDraft(key: string, draft: WorkspaceDraft): Promise<void> {
  const normalized = normalizeDraft(draft);
  const db = await openDraftDatabase();
  if (!db) {
    saveFallbackDraft(key, normalized);
    return;
  }

  const savedToIdb = await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const envelope: StoredDraftEnvelope = { key, draft: normalized };
      store.put(envelope);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });

  if (!savedToIdb) {
    saveFallbackDraft(key, normalized);
  }
}

export async function loadWorkspaceDraft(key: string): Promise<WorkspaceDraft | null> {
  const db = await openDraftDatabase();
  if (db) {
    const fromIdb = await new Promise<WorkspaceDraft | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readonly');
        const store = tx.objectStore(IDB_STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const envelope = req.result as StoredDraftEnvelope | undefined;
          if (envelope && isValidDraft(envelope.draft)) {
            resolve(normalizeDraft(envelope.draft));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) return fromIdb;
  }

  const fallback = loadFallbackDraft(key);
  if (fallback) {
    // Migrate localStorage fallback draft into IndexedDB when IndexedDB becomes available
    if (db) {
      await saveWorkspaceDraft(key, fallback);
    }
    return fallback;
  }

  return null;
}

export async function loadWorkspaceDraftOrLegacy(key: string): Promise<LoadedWorkspaceDraftResult> {
  const draft = await loadWorkspaceDraft(key);
  if (draft) {
    return { kind: 'draft', draft };
  }

  if (key === DEFAULT_DRAFT_KEY) {
    const legacy = loadLocalWorkspaceSnapshot();
    if (legacy && legacy.repoSlugs.length > 0) {
      return { kind: 'legacy', snapshot: legacy };
    }
  }

  return null;
}

export async function deleteWorkspaceDraft(key: string): Promise<void> {
  deleteFallbackDraft(key);
  const db = await openDraftDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function resetWorkspaceDraftStorageForTests(): void {
  dbPromise = null;
}
