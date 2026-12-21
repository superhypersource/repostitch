import type { DesignPresetId } from '../types/repostitch';

const PENDING_STITCH_KEY = 'repostitch_pending_stitch_v1';

export interface PendingStitchPayload {
  name: string;
  description: string;
  repoSlugs: string[];
  presetId: DesignPresetId;
  status: 'draft' | 'live' | 'archived';
}

export function savePendingStitch(payload: PendingStitchPayload): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PENDING_STITCH_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function getPendingStitch(): PendingStitchPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PENDING_STITCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingStitchPayload>;
    if (!parsed || typeof parsed.name !== 'string') return null;
    return {
      name: parsed.name.trim() || 'Untitled Stitch',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      repoSlugs: Array.isArray(parsed.repoSlugs) ? parsed.repoSlugs.map(String) : [],
      presetId: (parsed.presetId as DesignPresetId) || 'framer',
      status: parsed.status === 'draft' || parsed.status === 'archived' ? parsed.status : 'live',
    };
  } catch {
    return null;
  }
}

export function clearPendingStitch(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_STITCH_KEY);
  } catch {
    // ignore storage errors
  }
}
