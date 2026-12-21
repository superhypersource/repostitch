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
vi.stubGlobal('window', { localStorage: localStorageStub });

const {
  encodeWorkspaceSnapshot,
  decodeWorkspaceSnapshot,
  saveLocalWorkspaceSnapshot,
  loadLocalWorkspaceSnapshot,
} = await import('./shareState');

beforeEach(() => {
  memory.clear();
});

describe('shareState URL snapshot encoding', () => {
  it('round-trips a workspace snapshot including UTF-8 characters', () => {
    const token = encodeWorkspaceSnapshot({
      v: 1,
      projectTitle: 'AI Studio — v1',
      repoSlugs: ['shadcn/ui', 'open-webui'],
      designPresetId: 'framer',
      surfaceMode: 'dashboard',
    });

    const decoded = decodeWorkspaceSnapshot(`#s=${token}`);
    expect(decoded).toEqual({
      v: 1,
      projectTitle: 'AI Studio — v1',
      repoSlugs: ['shadcn/ui', 'open-webui'],
      externalContextUrls: [],
      designPresetId: 'framer',
      surfaceMode: 'dashboard',
      productBrief: undefined,
      allowRemix: true,
    });
  });

  it('serializes allowRemix: false and defaults legacy v1 snapshots without allowRemix to true', () => {
    const lockedToken = encodeWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Read-Only Showcase',
      repoSlugs: ['shadcn/ui'],
      designPresetId: 'obsidian',
      surfaceMode: 'landing',
      allowRemix: false,
    });

    const decodedLocked = decodeWorkspaceSnapshot(`#s=${lockedToken}`);
    expect(decodedLocked?.allowRemix).toBe(false);

    // Simulate a legacy v: 1 snapshot encoded before allowRemix existed
    const legacyPayload = btoa(
      JSON.stringify({
        v: 1,
        projectTitle: 'Legacy Link',
        repoSlugs: ['shadcn/ui'],
        designPresetId: 'framer',
        surfaceMode: 'dashboard',
      })
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const decodedLegacy = decodeWorkspaceSnapshot(`#s=${legacyPayload}`);
    expect(decodedLegacy?.projectTitle).toBe('Legacy Link');
    expect(decodedLegacy?.allowRemix).toBe(true);
  });

  it('returns null for empty or invalid tokens', () => {
    expect(decodeWorkspaceSnapshot('')).toBeNull();
    expect(decodeWorkspaceSnapshot('#s=not-valid-base64!!!')).toBeNull();
  });

  it('saves and loads snapshots including allowRemix from localStorage', () => {
    saveLocalWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Saved Stitch',
      repoSlugs: ['excalidraw'],
      designPresetId: 'obsidian',
      surfaceMode: 'landing',
      allowRemix: false,
    });

    const loaded = loadLocalWorkspaceSnapshot();
    expect(loaded?.projectTitle).toBe('Saved Stitch');
    expect(loaded?.repoSlugs).toEqual(['excalidraw']);
    expect(loaded?.allowRemix).toBe(false);
  });
});
