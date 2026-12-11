import type { SurfaceMode } from '../types/repostitch';

const SURFACE_MODES: readonly SurfaceMode[] = [
  'landing',
  'dashboard',
  'mobile',
  'onboarding',
  'pricing',
];

const SKIPPED_DIRECTORY_NAMES = new Set(['node_modules', 'dist', 'build', 'coverage']);

/**
 * Validates and normalizes a relative path within the workspace root.
 * Rejects absolute paths, Windows drive prefixes, null bytes, and `..` traversal segments.
 */
export function normalizeWorkspacePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new Error('Workspace file path cannot be empty.');
  }
  if (trimmed.includes('\0')) {
    throw new Error(`Invalid workspace file path (null byte): ${rawPath}`);
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[a-zA-Z]:/.test(trimmed)) {
    throw new Error(`Workspace file path must be relative to workspace root: ${rawPath}`);
  }

  const unified = trimmed.replace(/\\/g, '/');
  const rawSegments = unified.split('/');
  const cleanSegments: string[] = [];

  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      throw new Error(`Path traversal ("..") is not allowed in workspace path: ${rawPath}`);
    }
    cleanSegments.push(seg);
  }

  if (cleanSegments.length === 0) {
    throw new Error(`Workspace file path resolves to root directory: ${rawPath}`);
  }

  return cleanSegments.join('/');
}

/**
 * Determines whether a directory entry should be excluded when listing WebContainer workspace files.
 */
export function shouldSkipWorkspaceEntry(name: string, isDirectory: boolean): boolean {
  if (!name) return true;
  if (isDirectory) {
    return SKIPPED_DIRECTORY_NAMES.has(name) || name.startsWith('.');
  }
  return false;
}

/**
 * Maps a `screens/<surface>.html` virtual file path to its corresponding SurfaceMode.
 */
export function parseSurfaceFromFilePath(filePath: string): SurfaceMode | null {
  let normalized: string;
  try {
    normalized = normalizeWorkspacePath(filePath);
  } catch {
    return null;
  }

  const match = /^screens\/([a-z]+)\.html$/i.exec(normalized);
  if (!match) return null;

  const candidate = match[1].toLowerCase() as SurfaceMode;
  return SURFACE_MODES.includes(candidate) ? candidate : null;
}

/**
 * Merges manually edited files into the exported project files list.
 * Existing paths are overwritten in place; new paths are appended in sorted order.
 */
export function mergeManualFileEdits(
  baseFiles: Array<{ path: string; content: string }>,
  manualFileEdits: Record<string, string>,
  activeSurfaceMode?: SurfaceMode
): Array<{ path: string; content: string }> {
  const editEntries = Object.entries(manualFileEdits);
  if (editEntries.length === 0) {
    return baseFiles;
  }

  const normalizedEdits = new Map<string, string>();
  for (const [rawPath, content] of editEntries) {
    try {
      const normalized = normalizeWorkspacePath(rawPath);
      normalizedEdits.set(normalized, content);
    } catch {
      // Ignore invalid paths defensively
    }
  }

  const activeSurfacePath = activeSurfaceMode ? `screens/${activeSurfaceMode}.html` : null;
  const activeSurfaceEdit = activeSurfacePath ? normalizedEdits.get(activeSurfacePath) : undefined;

  const seen = new Set<string>();
  const merged = baseFiles.map((file) => {
    const normalized = file.path.replace(/^\/+/, '');
    seen.add(normalized);

    if (normalizedEdits.has(normalized)) {
      return { path: file.path, content: normalizedEdits.get(normalized)! };
    }

    if (normalized === 'stitched-design.html' && activeSurfaceEdit !== undefined) {
      return { path: file.path, content: activeSurfaceEdit };
    }

    return file;
  });

  const extraPaths = [...normalizedEdits.keys()].filter((p) => !seen.has(p)).sort();
  for (const extraPath of extraPaths) {
    merged.push({ path: extraPath, content: normalizedEdits.get(extraPath)! });
  }

  return merged;
}

export interface WorkspaceTreeNode {
  name: string;
  path: string;
  kind: 'folder' | 'file';
  children?: WorkspaceTreeNode[];
}

/**
 * Converts a flat list of relative file paths into a sorted folder-first tree structure.
 */
export function buildFileTreeNodes(paths: string[]): WorkspaceTreeNode[] {
  const root: WorkspaceTreeNode[] = [];

  for (const rawPath of paths) {
    let normalized: string;
    try {
      normalized = normalizeWorkspacePath(rawPath);
    } catch {
      continue;
    }

    const parts = normalized.split('/');
    let currentLevel = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const currentPath = parts.slice(0, i + 1).join('/');
      const isLeaf = i === parts.length - 1;

      let existing = currentLevel.find((node) => node.name === part && node.kind === (isLeaf ? 'file' : 'folder'));
      if (!existing) {
        existing = isLeaf
          ? { name: part, path: currentPath, kind: 'file' }
          : { name: part, path: currentPath, kind: 'folder', children: [] };
        currentLevel.push(existing);
      }

      if (!isLeaf && existing.children) {
        currentLevel = existing.children;
      }
    }
  }

  const sortNodes = (nodes: WorkspaceTreeNode[]): WorkspaceTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children) {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  return sortNodes(root);
}
