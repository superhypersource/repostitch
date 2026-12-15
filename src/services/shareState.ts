import type {
  DesignPresetId,
  ExternalContextUrl,
  ProductScreenBrief,
  SurfaceMode,
} from '../types/repostitch';

export interface WorkspaceShareSnapshot {
  v: 1;
  projectTitle: string;
  repoSlugs: string[];
  externalContextUrls?: ExternalContextUrl[];
  designPresetId: DesignPresetId;
  surfaceMode: SurfaceMode;
  productBrief?: ProductScreenBrief;
  allowRemix?: boolean;
}

const WORKSPACE_STORAGE_KEY = 'repostitch_workspace_snapshot_v1';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeWorkspaceSnapshot(snapshot: WorkspaceShareSnapshot): string {
  return toBase64Url(JSON.stringify(snapshot));
}

export function decodeWorkspaceSnapshot(rawHashOrToken: string): WorkspaceShareSnapshot | null {
  try {
    const clean = rawHashOrToken.trim().replace(/^#?s=/, '');
    if (!clean) return null;
    const json = JSON.parse(fromBase64Url(clean)) as Partial<WorkspaceShareSnapshot>;
    if (!json || typeof json.projectTitle !== 'string' || !Array.isArray(json.repoSlugs)) {
      return null;
    }
    return {
      v: 1,
      projectTitle: json.projectTitle,
      repoSlugs: json.repoSlugs.filter((s): s is string => typeof s === 'string').slice(0, 12),
      externalContextUrls: Array.isArray(json.externalContextUrls) ? json.externalContextUrls : [],
      designPresetId: json.designPresetId || 'auto',
      surfaceMode: json.surfaceMode || 'dashboard',
      productBrief: json.productBrief,
      allowRemix: typeof json.allowRemix === 'boolean' ? json.allowRemix : true,
    };
  } catch {
    return null;
  }
}

export function saveLocalWorkspaceSnapshot(snapshot: WorkspaceShareSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota issues
  }
}

export function loadLocalWorkspaceSnapshot(): WorkspaceShareSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceShareSnapshot>;
    if (!parsed || !Array.isArray(parsed.repoSlugs) || parsed.repoSlugs.length === 0) {
      return null;
    }
    return {
      v: 1,
      projectTitle: parsed.projectTitle || 'My AI Workspace Stitch',
      repoSlugs: parsed.repoSlugs.filter((s): s is string => typeof s === 'string').slice(0, 12),
      externalContextUrls: Array.isArray(parsed.externalContextUrls) ? parsed.externalContextUrls : [],
      designPresetId: parsed.designPresetId || 'auto',
      surfaceMode: parsed.surfaceMode || 'dashboard',
      productBrief: parsed.productBrief,
      allowRemix: typeof parsed.allowRemix === 'boolean' ? parsed.allowRemix : true,
    };
  } catch {
    return null;
  }
}
