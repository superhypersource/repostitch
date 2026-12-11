import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  buildFileTreeNodes,
  parseSurfaceFromFilePath,
  type WorkspaceTreeNode,
} from '../../services/workspaceFiles';
import type { SurfaceMode } from '../../types/repostitch';
import { CodeMirrorEditor, getLanguageLabel } from './CodeMirrorEditor';

const ALL_SURFACES: readonly SurfaceMode[] = [
  'landing',
  'dashboard',
  'mobile',
  'onboarding',
  'pricing',
];

let webContainerModulePromise: Promise<typeof import('../../services/webcontainer')> | null = null;
function loadWebContainerModule() {
  if (!webContainerModulePromise) {
    webContainerModulePromise = import('../../services/webcontainer').catch((err) => {
      webContainerModulePromise = null;
      throw err;
    });
  }
  return webContainerModulePromise;
}

function getFileIcon(filePath: string): { icon: string; colorClass: string } {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) {
    return { icon: 'code', colorClass: 'text-secondary' };
  }
  if (lower.endsWith('.ts') || lower.endsWith('.js')) {
    return { icon: 'javascript', colorClass: 'text-warning' };
  }
  if (lower.endsWith('.css')) {
    return { icon: 'style', colorClass: 'text-primary' };
  }
  if (lower.endsWith('.html')) {
    return { icon: 'html', colorClass: 'text-success' };
  }
  if (lower.endsWith('.json')) {
    return { icon: 'data_object', colorClass: 'text-on-surface-muted' };
  }
  return { icon: 'description', colorClass: 'text-on-surface-muted' };
}

export function CodeWorkbenchPane() {
  const {
    projectTitle,
    workspaceRepos,
    productBlueprint,
    surfaceMode,
    htmlVersions,
    activeHtmlVersionIndex,
    webContainerPhase,
    webContainerStatus,
    lastStitchActionAt,
    manualFileEdits,
    generatedFileBaselines,
    seededCodeFiles,
    activeCodeFilePath,
    setActiveCodeFilePath,
    saveManualFileEdit,
    resetManualFileEdit,
  } = useStitchStore(
    useShallow((s) => ({
      projectTitle: s.projectTitle,
      workspaceRepos: s.workspaceRepos,
      productBlueprint: s.productBlueprint,
      surfaceMode: s.surfaceMode,
      htmlVersions: s.htmlVersions,
      activeHtmlVersionIndex: s.activeHtmlVersionIndex,
      webContainerPhase: s.webContainerPhase,
      webContainerStatus: s.webContainerStatus,
      lastStitchActionAt: s.lastStitchActionAt,
      manualFileEdits: s.manualFileEdits,
      generatedFileBaselines: s.generatedFileBaselines,
      seededCodeFiles: s.seededCodeFiles,
      activeCodeFilePath: s.activeCodeFilePath,
      setActiveCodeFilePath: s.setActiveCodeFilePath,
      saveManualFileEdit: s.saveManualFileEdit,
      resetManualFileEdit: s.resetManualFileEdit,
    }))
  );

  const [isTreeOpen, setIsTreeOpen] = useState(true);
  const [treeFilter, setTreeFilter] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [wcFiles, setWcFiles] = useState<string[]>([]);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Saved/loaded content cache and unsaved local editor drafts keyed by path
  const [loadedContents, setLoadedContents] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const openSearchRef = useRef<(() => void) | null>(null);

  const isWebContainerBooted =
    webContainerPhase === 'ready' || Boolean(globalThis.__REPOSTITCH_WC_INSTANCE__);

  // Refresh WebContainer file list when mounted or when WebContainer transitions to ready/stitched
  const refreshWorkspaceTree = useCallback(async () => {
    if (!globalThis.__REPOSTITCH_WC_INSTANCE__) {
      setWcFiles([]);
      return;
    }
    setIsLoadingTree(true);
    try {
      const { listWorkspaceFiles } = await loadWebContainerModule();
      const files = await listWorkspaceFiles();
      setWcFiles(files);
    } catch {
      setWcFiles([]);
    } finally {
      setIsLoadingTree(false);
    }
  }, []);

  useEffect(() => {
    void refreshWorkspaceTree();
  }, [refreshWorkspaceTree, webContainerPhase, webContainerStatus, lastStitchActionAt]);

  // Surface HTML files available in the store
  const surfaceFilePaths = useMemo(() => {
    const paths: string[] = [];
    for (const surface of ALL_SURFACES) {
      const versions = htmlVersions[surface] ?? [];
      if (versions.length > 0 || surface === surfaceMode) {
        paths.push(`screens/${surface}.html`);
      }
    }
    return paths;
  }, [htmlVersions, surfaceMode]);

  // Fallback virtual project files when WebContainer is not yet booted
  const fallbackProjectPaths = useMemo(() => {
    if (wcFiles.length > 0) return [];
    return [
      'src/App.tsx',
      'src/main.tsx',
      'src/index.css',
      'index.html',
      'package.json',
      'vite.config.js',
      'tailwind.config.js',
    ];
  }, [wcFiles.length]);

  const allFilePaths = useMemo(() => {
    const pathSet = new Set<string>([
      ...wcFiles,
      ...fallbackProjectPaths,
      ...surfaceFilePaths,
      ...Object.keys(manualFileEdits),
      ...Object.keys(seededCodeFiles),
    ]);
    if (activeCodeFilePath) {
      pathSet.add(activeCodeFilePath);
    }
    return [...pathSet].sort((a, b) => a.localeCompare(b));
  }, [
    wcFiles,
    fallbackProjectPaths,
    surfaceFilePaths,
    manualFileEdits,
    seededCodeFiles,
    activeCodeFilePath,
  ]);

  const filteredFilePaths = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    if (!q) return allFilePaths;
    return allFilePaths.filter((p) => p.toLowerCase().includes(q));
  }, [allFilePaths, treeFilter]);

  const fileTree = useMemo(() => buildFileTreeNodes(filteredFilePaths), [filteredFilePaths]);

  // Pick a sensible default active file when entering Code mode
  useEffect(() => {
    if (activeCodeFilePath) return;
    if (wcFiles.includes('src/App.tsx')) {
      setActiveCodeFilePath('src/App.tsx');
    } else if (surfaceFilePaths.includes(`screens/${surfaceMode}.html`)) {
      setActiveCodeFilePath(`screens/${surfaceMode}.html`);
    } else if (allFilePaths.length > 0) {
      setActiveCodeFilePath(allFilePaths[0]);
    }
  }, [activeCodeFilePath, wcFiles, surfaceFilePaths, surfaceMode, allFilePaths, setActiveCodeFilePath]);

  const getFallbackGeneratedContent = useCallback(
    async (filePath: string): Promise<string> => {
      if (filePath === 'src/App.tsx') {
        const { generateStandaloneThreeSurfaceAppTsx } = await loadWebContainerModule();
        return generateStandaloneThreeSurfaceAppTsx(projectTitle, workspaceRepos, productBlueprint);
      }
      if (filePath === 'src/main.tsx') {
        return "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\nimport './index.css';\n\ncreateRoot(document.getElementById('root')!).render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n";
      }
      if (filePath === 'src/index.css') {
        return '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';
      }
      if (filePath === 'index.html') {
        return `<!doctype html>\n<html lang="en" class="dark">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${productBlueprint.productName || projectTitle}</title>\n  </head>\n  <body class="bg-[#09090B] text-[#FAFAFA]">\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`;
      }
      if (filePath === 'package.json') {
        return JSON.stringify(
          {
            name: (projectTitle || 'repostitch-app').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            private: true,
            version: '0.1.0',
            type: 'module',
            scripts: { dev: 'vite', build: 'vite build' },
            dependencies: {
              'lucide-react': '^0.468.0',
              react: '^18.3.1',
              'react-dom': '^18.3.1',
            },
          },
          null,
          2
        );
      }
      if (filePath === 'vite.config.js') {
        return "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n});\n";
      }
      if (filePath === 'tailwind.config.js') {
        return "export default {\n  darkMode: 'class',\n  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],\n  theme: { extend: {} },\n  plugins: [],\n};\n";
      }
      return `// ${filePath}\n// Edit this file and press Ctrl+S / Cmd+S to save.\n`;
    },
    [projectTitle, workspaceRepos, productBlueprint]
  );

  // Load file content whenever activeCodeFilePath changes
  useEffect(() => {
    if (!activeCodeFilePath) return;
    let cancelled = false;
    setFileError(null);

    const loadFile = async () => {
      // 1. Surface HTML files come directly from htmlVersions in store
      const surface = parseSurfaceFromFilePath(activeCodeFilePath);
      if (surface) {
        const versions = htmlVersions[surface] ?? [];
        const idx = Math.min(
          activeHtmlVersionIndex[surface] ?? 0,
          Math.max(0, versions.length - 1)
        );
        const htmlContent = manualFileEdits[activeCodeFilePath] ?? versions[idx]?.html ?? '';
        if (!cancelled) {
          setLoadedContents((prev) => ({ ...prev, [activeCodeFilePath]: htmlContent }));
        }
        return;
      }

      // 2. If user already has a saved manual edit, use it
      if (manualFileEdits[activeCodeFilePath] !== undefined) {
        if (!cancelled) {
          setLoadedContents((prev) => ({
            ...prev,
            [activeCodeFilePath]: manualFileEdits[activeCodeFilePath],
          }));
        }
        return;
      }

      // 3. Try reading from live WebContainer FS when booted
      if (globalThis.__REPOSTITCH_WC_INSTANCE__) {
        setIsLoadingFile(true);
        try {
          const { readWorkspaceFile } = await loadWebContainerModule();
          const content = await readWorkspaceFile(activeCodeFilePath);
          if (!cancelled) {
            setLoadedContents((prev) => ({ ...prev, [activeCodeFilePath]: content }));
            setIsLoadingFile(false);
          }
          return;
        } catch {
          // File may not exist in WebContainer yet (e.g., opened from InspectorModal); fall through
        } finally {
          if (!cancelled) {
            setIsLoadingFile(false);
          }
        }
      }

      // 4. Seeded file content (e.g. from InspectorModal "Open in Code")
      if (seededCodeFiles[activeCodeFilePath] !== undefined) {
        if (!cancelled) {
          setLoadedContents((prev) => ({
            ...prev,
            [activeCodeFilePath]: seededCodeFiles[activeCodeFilePath],
          }));
        }
        return;
      }

      // 5. Fallback generated project file
      setIsLoadingFile(true);
      try {
        const fallback = await getFallbackGeneratedContent(activeCodeFilePath);
        if (!cancelled) {
          setLoadedContents((prev) => ({ ...prev, [activeCodeFilePath]: fallback }));
        }
      } catch (err) {
        if (!cancelled) {
          setFileError(err instanceof Error ? err.message : 'Unable to load file');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingFile(false);
        }
      }
    };

    void loadFile();
    return () => {
      cancelled = true;
    };
  }, [
    activeCodeFilePath,
    htmlVersions,
    activeHtmlVersionIndex,
    manualFileEdits,
    seededCodeFiles,
    getFallbackGeneratedContent,
    lastStitchActionAt,
  ]);

  const activeFile = activeCodeFilePath ?? '';
  const activeSavedContent = activeFile ? loadedContents[activeFile] ?? '' : '';
  const activeEditorValue =
    activeFile && drafts[activeFile] !== undefined ? drafts[activeFile] : activeSavedContent;

  const hasUnsavedDraft =
    Boolean(activeFile) &&
    drafts[activeFile] !== undefined &&
    drafts[activeFile] !== activeSavedContent;
  const hasManualEdit = Boolean(activeFile) && manualFileEdits[activeFile] !== undefined;
  const isActiveFileDirty = hasUnsavedDraft || hasManualEdit;

  const activeSurface = activeFile ? parseSurfaceFromFilePath(activeFile) : null;
  const targetBadgeLabel = activeSurface
    ? 'Stitch HTML'
    : isWebContainerBooted
      ? 'WebContainer HMR'
      : 'Export Draft';

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((current) => (current === msg ? null : current));
    }, 2200);
  };

  const handleSave = useCallback(async () => {
    if (!activeFile || isSaving) return;
    setIsSaving(true);
    setFileError(null);
    try {
      const contentToSave =
        drafts[activeFile] !== undefined ? drafts[activeFile] : loadedContents[activeFile] ?? '';
      const baseline = generatedFileBaselines[activeFile] ?? loadedContents[activeFile] ?? contentToSave;
      const result = await saveManualFileEdit(activeFile, contentToSave, baseline);

      setLoadedContents((prev) => ({ ...prev, [activeFile]: contentToSave }));
      setDrafts((prev) => {
        if (prev[activeFile] === undefined) return prev;
        const next = { ...prev };
        delete next[activeFile];
        return next;
      });

      if (result.writtenToWebContainer) {
        void refreshWorkspaceTree();
        flashNotice('Saved · Vite HMR updated');
      } else if (result.updatedSurface) {
        flashNotice(`Saved · ${result.updatedSurface} iframe refreshed`);
      } else {
        flashNotice('Saved to workspace edits');
      }
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to save file');
    } finally {
      setIsSaving(false);
    }
  }, [
    activeFile,
    isSaving,
    drafts,
    loadedContents,
    generatedFileBaselines,
    saveManualFileEdit,
    refreshWorkspaceTree,
  ]);

  const handleReset = useCallback(async () => {
    if (!activeFile) return;
    setFileError(null);
    try {
      let restored = await resetManualFileEdit(activeFile);
      if (restored === null) {
        restored = loadedContents[activeFile] ?? '';
      }
      setLoadedContents((prev) => ({ ...prev, [activeFile]: restored! }));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[activeFile];
        return next;
      });
      flashNotice('Restored last generated content');
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to reset file');
    }
  }, [activeFile, resetManualFileEdit, loadedContents]);

  const toggleFolder = (folderPath: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }));
  };

  const renderTreeNodes = (nodes: WorkspaceTreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.kind === 'folder') {
        const isCollapsed = Boolean(collapsedFolders[node.path]) && !treeFilter.trim();
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleFolder(node.path)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full py-1 pr-2 flex items-center gap-1.5 text-left font-mono text-[11px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated/60 rounded-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[14px] shrink-0" aria-hidden="true">
                {isCollapsed ? 'chevron_right' : 'expand_more'}
              </span>
              <span className="material-symbols-outlined text-[14px] text-primary/80 shrink-0" aria-hidden="true">
                {isCollapsed ? 'folder' : 'folder_open'}
              </span>
              <span className="truncate">{node.name}</span>
            </button>
            {!isCollapsed && node.children && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }

      const isSelected = node.path === activeFile;
      const isUnsaved = drafts[node.path] !== undefined && drafts[node.path] !== loadedContents[node.path];
      const isModified = manualFileEdits[node.path] !== undefined;
      const { icon, colorClass } = getFileIcon(node.path);

      return (
        <button
          key={node.path}
          type="button"
          onClick={() => setActiveCodeFilePath(node.path)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          className={`w-full py-1 pr-2 flex items-center justify-between gap-1.5 text-left font-mono text-[11px] rounded-sm transition-colors ${
            isSelected
              ? 'bg-primary/15 text-on-surface border-l-2 border-primary'
              : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated/60'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span className={`material-symbols-outlined text-[14px] shrink-0 ${colorClass}`} aria-hidden="true">
              {icon}
            </span>
            <span className="truncate">{node.name}</span>
          </span>
          {(isUnsaved || isModified) && (
            <span
              title={isUnsaved ? 'Unsaved changes' : 'Manually edited'}
              className={`w-2 h-2 rounded-full shrink-0 ${isUnsaved ? 'bg-warning' : 'bg-secondary'}`}
            />
          )}
        </button>
      );
    });

  return (
    <section
      id="pane-code"
      aria-label="Code Workbench"
      className="flex-[55] min-w-0 lg:h-full bg-background border-b lg:border-b-0 lg:border-r border-outline flex flex-col overflow-hidden"
    >
      {/* Top Code Workbench Toolbar */}
      <div className="h-11 px-3 border-b border-outline bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsTreeOpen((v) => !v)}
            aria-label={isTreeOpen ? 'Collapse file tree' : 'Expand file tree'}
            title={isTreeOpen ? 'Collapse file tree' : 'Expand file tree'}
            className="p-1 rounded bg-surface-muted border border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              {isTreeOpen ? 'left_panel_close' : 'left_panel_open'}
            </span>
          </button>

          <span className="font-mono text-mono-sm text-on-surface truncate" title={activeFile}>
            {activeFile || 'No file selected'}
          </span>

          {activeFile && (
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[10px] text-on-surface-muted shrink-0">
              {getLanguageLabel(activeFile)}
            </span>
          )}

          <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded bg-primary-soft/60 border border-primary/40 font-mono text-[10px] text-on-primary-soft shrink-0">
            {targetBadgeLabel}
          </span>

          {isActiveFileDirty && (
            <span
              data-testid="dirty-file-badge"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] shrink-0 ${
                hasUnsavedDraft
                  ? 'bg-warning/15 border border-warning/40 text-warning'
                  : 'bg-secondary/15 border border-secondary/40 text-secondary'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${hasUnsavedDraft ? 'bg-warning' : 'bg-secondary'}`}
                aria-hidden="true"
              />
              {hasUnsavedDraft ? 'Unsaved' : 'Modified'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {statusNotice && (
            <span className="hidden md:inline font-mono text-[11px] text-success">
              {statusNotice}
            </span>
          )}

          <button
            type="button"
            onClick={() => openSearchRef.current?.()}
            title="Find in file (Ctrl+F / Cmd+F)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-muted border border-outline font-mono text-[11px] text-on-surface-muted hover:text-on-surface hover:border-outline-strong transition-colors"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              search
            </span>
            <span className="hidden sm:inline">Find</span>
          </button>

          <button
            type="button"
            disabled={!isActiveFileDirty}
            onClick={() => void handleReset()}
            title="Restore last generated content for this file"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-muted border border-outline font-mono text-[11px] text-on-surface-muted hover:text-warning hover:border-warning/60 transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              restart_alt
            </span>
            <span>Reset</span>
          </button>

          <button
            type="button"
            disabled={!activeFile || isSaving}
            onClick={() => void handleSave()}
            title="Save file (Ctrl+S / Cmd+S)"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              save
            </span>
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Collapsible File Tree + CodeMirror 6 Editor */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {isTreeOpen && (
          <aside
            aria-label="Workspace File Tree"
            className="w-56 xl:w-64 shrink-0 border-r border-outline bg-surface-muted/70 flex flex-col overflow-hidden"
          >
            <div className="p-2 border-b border-outline flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="Filter files..."
                  aria-label="Filter workspace files"
                  className="w-full px-2 py-1 rounded bg-background border border-outline font-mono text-[11px] text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => void refreshWorkspaceTree()}
                title="Refresh WebContainer file tree"
                aria-label="Refresh workspace files"
                className="p-1 rounded bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong shrink-0"
              >
                <span
                  className={`material-symbols-outlined text-[14px] ${isLoadingTree ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                >
                  refresh
                </span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-1.5 px-1 space-y-0.5">
              {fileTree.length > 0 ? (
                renderTreeNodes(fileTree)
              ) : (
                <div className="px-3 py-4 font-mono text-[11px] text-on-surface-muted text-center">
                  No matching files
                </div>
              )}
            </div>

            <div className="px-2.5 py-1.5 border-t border-outline bg-surface/60 font-mono text-[10px] text-on-surface-muted flex items-center justify-between gap-2">
              <span>{allFilePaths.length} files</span>
              <span>{Object.keys(manualFileEdits).length} edited</span>
            </div>
          </aside>
        )}

        {/* Editor Area */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-background">
          {fileError && (
            <div className="px-3 py-1.5 bg-error/15 border-b border-error/40 font-mono text-[11px] text-error">
              {fileError}
            </div>
          )}

          {isLoadingFile ? (
            <div className="flex-1 flex items-center justify-center font-mono text-mono-sm text-on-surface-muted">
              Loading {activeFile}...
            </div>
          ) : activeFile ? (
            <CodeMirrorEditor
              filePath={activeFile}
              value={activeEditorValue}
              onChange={(nextValue) => {
                setDrafts((prev) => ({ ...prev, [activeFile]: nextValue }));
              }}
              onSave={() => void handleSave()}
              openSearchRef={openSearchRef}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center font-mono text-mono-sm text-on-surface-muted">
              Select a file from the explorer to begin editing.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
