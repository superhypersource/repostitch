import { beforeEach, describe, expect, it } from 'vitest';

const {
  encodeWorkspaceSnapshot,
  decodeWorkspaceSnapshot,
  saveLocalWorkspaceSnapshot,
  loadLocalWorkspaceSnapshot,
} = await import('./shareState');

beforeEach(() => {
  localStorage.clear();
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
    });
  });

  it('returns null for empty or invalid tokens', () => {
    expect(decodeWorkspaceSnapshot('')).toBeNull();
    expect(decodeWorkspaceSnapshot('#s=not-valid-base64!!!')).toBeNull();
  });

  it('saves and loads snapshots from localStorage', () => {
    saveLocalWorkspaceSnapshot({
      v: 1,
      projectTitle: 'Saved Stitch',
      repoSlugs: ['excalidraw'],
      designPresetId: 'obsidian',
      surfaceMode: 'landing',
    });

    const loaded = loadLocalWorkspaceSnapshot();
    expect(loaded?.projectTitle).toBe('Saved Stitch');
    expect(loaded?.repoSlugs).toEqual(['excalidraw']);
  });
});
