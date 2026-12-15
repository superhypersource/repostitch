import type {
  RefinementTurn,
  StitchHtmlVersion,
  SurfaceMode,
} from '../types/repostitch';
import type { WorkspaceShareSnapshot } from './shareState';

export const REFINEMENT_HISTORY_DB_NAME = 'repostitch_workspace_history_v1';
export const REFINEMENT_HISTORY_DB_VERSION = 1;
export const REFINEMENT_HISTORY_STORE_NAME = 'workspace_refinement_history';

export const MAX_REFINEMENT_TURNS_PER_SURFACE = 12;
export const MAX_HTML_VERSIONS_PER_SURFACE = 13;

const ALL_SURFACES: readonly SurfaceMode[] = [
  'landing',
  'dashboard',
  'mobile',
  'onboarding',
  'pricing',
];

export interface PersistedWorkspaceHistory {
  workspaceKey: string;
  updatedAt: number;
  refinementHistory: Record<SurfaceMode, RefinementTurn[]>;
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>;
  activeHtmlVersionIndex: Record<SurfaceMode, number>;
}

export interface PersistedWorkspaceHistoryInput {
  workspaceKey: string;
  refinementHistory: Record<SurfaceMode, RefinementTurn[]>;
  htmlVersions: Record<SurfaceMode, StitchHtmlVersion[]>;
  activeHtmlVersionIndex: Record<SurfaceMode, number>;
  updatedAt?: number;
}

export function computeWorkspaceHistoryKey(
  snapshot: Pick<WorkspaceShareSnapshot, 'projectTitle' | 'repoSlugs'>
): string {
  const title = (snapshot.projectTitle || 'untitled').trim().toLowerCase();
  const slugs = (snapshot.repoSlugs ?? [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12)
    .join(',');
  return `ws::${title}::${slugs}`;
}

function getIndexedDbFactory(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;
  try {
    if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
      return globalThis.indexedDB;
    }
  } catch {
    // Accessing indexedDB can throw SecurityError in restricted/private contexts
  }
  return null;
}

function sanitizeHistoryRecord(
  input: Partial<PersistedWorkspaceHistory> & { workspaceKey: string }
): PersistedWorkspaceHistory {
  const refinementHistory = {} as Record<SurfaceMode, RefinementTurn[]>;
  const htmlVersions = {} as Record<SurfaceMode, StitchHtmlVersion[]>;
  const activeHtmlVersionIndex = {} as Record<SurfaceMode, number>;

  for (const surface of ALL_SURFACES) {
    const rawTurns = Array.isArray(input.refinementHistory?.[surface])
      ? input.refinementHistory[surface]
      : [];
    refinementHistory[surface] = rawTurns
      .filter(
        (t): t is RefinementTurn =>
          Boolean(t) &&
          typeof t.id === 'string' &&
          typeof t.instruction === 'string' &&
          typeof t.summary === 'string' &&
          typeof t.timestamp === 'string'
      )
      .slice(-MAX_REFINEMENT_TURNS_PER_SURFACE);

    const rawVersions = Array.isArray(input.htmlVersions?.[surface])
      ? input.htmlVersions[surface]
      : [];
    const trimmedVersions = rawVersions
      .filter(
        (v): v is StitchHtmlVersion =>
          Boolean(v) &&
          typeof v.id === 'string' &&
          typeof v.versionLabel === 'string' &&
          typeof v.html === 'string' &&
          typeof v.prompt === 'string'
      )
      .slice(-MAX_HTML_VERSIONS_PER_SURFACE);
    htmlVersions[surface] = trimmedVersions;

    const rawIdx = input.activeHtmlVersionIndex?.[surface];
    const maxIdx = Math.max(0, trimmedVersions.length - 1);
    const normalizedIdx =
      typeof rawIdx === 'number' && Number.isFinite(rawIdx) ? Math.floor(rawIdx) : maxIdx;
    activeHtmlVersionIndex[surface] = Math.min(Math.max(0, normalizedIdx), maxIdx);
  }

  return {
    workspaceKey: input.workspaceKey,
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : Date.now(),
    refinementHistory,
    htmlVersions,
    activeHtmlVersionIndex,
  };
}

function openHistoryDatabase(idb: IDBFactory): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = idb.open(REFINEMENT_HISTORY_DB_NAME, REFINEMENT_HISTORY_DB_VERSION);
      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(REFINEMENT_HISTORY_STORE_NAME)) {
            db.createObjectStore(REFINEMENT_HISTORY_STORE_NAME, { keyPath: 'workspaceKey' });
          }
        } catch {
          // handled by onerror
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveWorkspaceHistory(
  input: PersistedWorkspaceHistoryInput,
  idbFactory?: IDBFactory | null
): Promise<boolean> {
  const idb = getIndexedDbFactory(idbFactory);
  if (!idb || !input.workspaceKey) return false;

  const db = await openHistoryDatabase(idb);
  if (!db) return false;

  const record = sanitizeHistoryRecord(input);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve(ok);
    };

    try {
      const tx = db.transaction(REFINEMENT_HISTORY_STORE_NAME, 'readwrite');
      const store = tx.objectStore(REFINEMENT_HISTORY_STORE_NAME);
      const req = store.put(record);
      req.onerror = () => finish(false);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function loadWorkspaceHistory(
  workspaceKey: string,
  idbFactory?: IDBFactory | null
): Promise<PersistedWorkspaceHistory | null> {
  const idb = getIndexedDbFactory(idbFactory);
  if (!idb || !workspaceKey) return null;

  const db = await openHistoryDatabase(idb);
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: PersistedWorkspaceHistory | null) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve(value);
    };

    try {
      const tx = db.transaction(REFINEMENT_HISTORY_STORE_NAME, 'readonly');
      const store = tx.objectStore(REFINEMENT_HISTORY_STORE_NAME);
      const req = store.get(workspaceKey);
      req.onsuccess = () => {
        const result = req.result as Partial<PersistedWorkspaceHistory> | undefined;
        if (!result || typeof result.workspaceKey !== 'string') {
          finish(null);
          return;
        }
        finish(sanitizeHistoryRecord({ ...result, workspaceKey: result.workspaceKey }));
      };
      req.onerror = () => finish(null);
      tx.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function deleteWorkspaceHistory(
  workspaceKey: string,
  idbFactory?: IDBFactory | null
): Promise<boolean> {
  const idb = getIndexedDbFactory(idbFactory);
  if (!idb || !workspaceKey) return false;

  const db = await openHistoryDatabase(idb);
  if (!db) return false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      resolve(ok);
    };

    try {
      const tx = db.transaction(REFINEMENT_HISTORY_STORE_NAME, 'readwrite');
      const store = tx.objectStore(REFINEMENT_HISTORY_STORE_NAME);
      const req = store.delete(workspaceKey);
      req.onerror = () => finish(false);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}
