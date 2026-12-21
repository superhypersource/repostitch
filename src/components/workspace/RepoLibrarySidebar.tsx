import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { InteractiveCard } from '../../design-system';
import { useStitchStore } from '../../store/useStitchStore';
import { PRESET_REPOS } from '../../services/github';
import type { RepoItem, RepoLibraryTab } from '../../types/repostitch';

export interface RepoLibrarySidebarProps {
  mode?: 'docked' | 'drawer';
  onClose?: () => void;
  headingId?: string;
  closeButtonRef?: RefObject<HTMLButtonElement | null>;
}

const TRENDING_REPOS: RepoItem[] = [
  PRESET_REPOS['open-webui'],
  PRESET_REPOS['excalidraw'],
  PRESET_REPOS['fumadocs'],
  PRESET_REPOS['better-auth'],
];

export function RepoLibrarySidebar({
  mode = 'docked',
  onClose,
  headingId,
  closeButtonRef,
}: RepoLibrarySidebarProps = {}) {
  const isDrawer = mode === 'drawer';
  const {
    libraryRepos,
    privateRepos,
    workspaceRepos,
    githubUser,
    repoLibraryTab,
    repoSearchQuery,
    setRepoLibraryTab,
    setRepoSearchQuery,
    addRepoToCanvas,
    clearCanvasRepos,
    removeInvalidCanvasRepos,
    openInspector,
    openGitHubModal,
    openImportSheetModal,
  } = useStitchStore(
    useShallow((s) => ({
      libraryRepos: s.libraryRepos,
      privateRepos: s.privateRepos,
      workspaceRepos: s.workspaceRepos,
      githubUser: s.githubUser,
      repoLibraryTab: s.repoLibraryTab,
      repoSearchQuery: s.repoSearchQuery,
      setRepoLibraryTab: s.setRepoLibraryTab,
      setRepoSearchQuery: s.setRepoSearchQuery,
      addRepoToCanvas: s.addRepoToCanvas,
      clearCanvasRepos: s.clearCanvasRepos,
      removeInvalidCanvasRepos: s.removeInvalidCanvasRepos,
      openInspector: s.openInspector,
      openGitHubModal: s.openGitHubModal,
      openImportSheetModal: s.openImportSheetModal,
    }))
  );

  const invalidCount = useMemo(
    () =>
      workspaceRepos.filter(
        (r) =>
          r.fetchStatus === 'error' ||
          (r.fetchStatus === 'live' && r.components.filter((c) => !c.isPlaceholder).length === 0)
      ).length,
    [workspaceRepos]
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const filteredRepos = useMemo(() => {
    const sourceList =
      repoLibraryTab === 'public'
        ? libraryRepos
        : repoLibraryTab === 'trending'
          ? TRENDING_REPOS
          : privateRepos;
    const q = repoSearchQuery.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (repo) =>
        repo.slug.toLowerCase().includes(q) ||
        repo.framework.toLowerCase().includes(q) ||
        repo.description.toLowerCase().includes(q)
    );
  }, [repoLibraryTab, libraryRepos, privateRepos, repoSearchQuery]);

  const handleImportQuery = async () => {
    const val = repoSearchQuery.trim();
    if (!val) {
      searchInputRef.current?.focus();
      return;
    }
    setImporting(true);
    try {
      await addRepoToCanvas(val);
      setRepoSearchQuery('');
    } finally {
      setImporting(false);
    }
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && repoSearchQuery.trim()) {
      e.preventDefault();
      if (repoSearchQuery.includes('/') || repoSearchQuery.includes('github.com')) {
        void handleImportQuery();
      } else if (filteredRepos.length > 0) {
        void addRepoToCanvas(filteredRepos[0].slug);
      }
    }
  };

  const handleDragStart = (e: DragEvent<HTMLElement>, slug: string) => {
    e.dataTransfer.setData('application/repostitch-repo', slug);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const tabs: { key: RepoLibraryTab; label: string }[] = [
    { key: 'public', label: 'Public' },
    { key: 'private', label: 'My Private' },
    { key: 'trending', label: 'Trending' },
  ];

  const getFrameworkColor = (fw: RepoItem['framework']) => {
    if (fw === 'React' || fw === 'Svelte') return 'text-secondary';
    if (fw === 'Next.js' || fw === 'Astro') return 'text-on-primary-soft';
    if (fw === 'Vue' || fw === 'Python') return 'text-success';
    if (fw === 'Rust' || fw === 'Go' || fw === 'MCP') return 'text-warning';
    return 'text-on-surface-muted';
  };

  const content = (
    <>
      <div className="p-3 flex-1 min-h-0 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 id={headingId} className="font-label text-label-md text-on-surface truncate">
              Repo Library
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums shrink-0">
              {libraryRepos.length + privateRepos.length + 14} indexed
            </span>
          </div>
          {isDrawer && onClose && (
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close Repo Library"
              className="w-8 h-8 shrink-0 rounded bg-surface hover:bg-surface-elevated border border-outline-strong flex items-center justify-center text-on-surface-muted hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>

        {/* Search Bar */}
        <div className="relative flex items-center">
          <span className="absolute left-2.5 text-on-surface-muted pointer-events-none" aria-hidden="true">
            <span className="material-symbols-outlined text-[16px]">search</span>
          </span>
          <input
            ref={searchInputRef}
            type="search"
            value={repoSearchQuery}
            onChange={(e) => setRepoSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            aria-label="Paste GitHub URL or search repositories"
            placeholder="Paste GitHub URL or search..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline font-mono text-mono-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
        </div>

        {/* Tabs: Public, My Private, Trending */}
        <div
          role="tablist"
          aria-label="Repository source"
          className="flex items-center gap-1 p-0.5 rounded bg-surface border border-outline"
        >
          {tabs.map((tab) => {
            const active = repoLibraryTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRepoLibraryTab(tab.key)}
                className={`flex-1 px-2 py-1 rounded-sm font-label text-label-md whitespace-nowrap transition-colors duration-state-change ease-state-change ${
                  active
                    ? 'bg-surface-elevated text-on-surface border border-outline-strong'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Private Tab Auth Prompt or Guidance */}
        {repoLibraryTab === 'private' && !githubUser && (
          <div className="p-3 rounded bg-surface border border-outline flex flex-col gap-2">
            <span className="font-label text-label-md text-on-surface">
              Connect GitHub PAT
            </span>
            <p className="font-mono text-mono-sm text-on-surface-muted">
              Add a Personal Access Token (<span className="text-on-surface">repo</span> scope) to browse &amp; stitch private repos like internal <span className="text-secondary">Tom-jerry.ai</span> swarms.
            </p>
            <button
              type="button"
              onClick={() => {
                if (isDrawer) onClose?.();
                openGitHubModal();
              }}
              className="px-2.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors"
            >
              Connect GitHub
            </button>
          </div>
        )}
        {repoLibraryTab === 'private' && githubUser && (
          <div className="p-2.5 rounded bg-surface border border-outline flex flex-col gap-1">
            <span className="font-mono text-[11px] text-success">
              ✓ Connected @{githubUser.login}
            </span>
            <span className="font-mono text-[10px] text-on-surface-muted">
              Click or drag any private repo below—or paste a private <code className="text-secondary">owner/repo</code> URL above to analyze with PAT.
            </span>
          </div>
        )}

        {/* Draggable Repository Cards */}
        <div
          className={`flex flex-col gap-2 flex-1 min-h-0 ${
            isDrawer ? '' : 'max-h-[360px] lg:max-h-none'
          } overflow-y-auto p-1 -m-1`}
        >
          {filteredRepos.map((repo) => {
            const isLinked = workspaceRepos.some((wr) => wr.id === repo.id);
            const dotClass =
              repo.framework === 'Vue'
                ? 'bg-on-surface-muted'
                : repo.accent === 'secondary'
                  ? 'bg-secondary'
                  : 'bg-primary';
            const actionLabel = isLinked
              ? `Inspect ${repo.slug} (${repo.framework}, linked on canvas)`
              : `Add ${repo.slug} (${repo.framework}) to canvas`;

            return (
              <InteractiveCard
                key={repo.id}
                draggable
                onDragStart={(e) => handleDragStart(e, repo.slug)}
                onActivate={() => {
                  if (isLinked) {
                    if (isDrawer) onClose?.();
                    openInspector(repo.id);
                  } else {
                    void addRepoToCanvas(repo.slug);
                  }
                }}
                ariaLabel={actionLabel}
                triggerTitle={isLinked ? 'Click to inspect linked components' : 'Drag onto canvas or click to add'}
                className={`flex cursor-grab active:cursor-grabbing ${
                  isLinked
                    ? 'border-outline-strong bg-surface-elevated/50'
                    : 'bg-surface border-outline hover:border-outline-strong'
                }`}
                triggerClassName="w-full p-2.5 flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing"
              >
                <span className="flex flex-col gap-1.5 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${dotClass} shrink-0`} aria-hidden="true" />
                    <span className="font-mono text-mono-sm text-on-surface truncate">
                      {repo.slug}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                      ★ {repo.starsFormatted}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-sm bg-surface-elevated border border-outline font-mono text-[11px] ${getFrameworkColor(
                        repo.framework
                      )}`}
                    >
                      {repo.framework}
                    </span>
                    <span className="font-mono text-[10px] text-on-surface-muted truncate">
                      {repo.architectureLayer}
                    </span>
                  </span>
                </span>
                <span
                  className="material-symbols-outlined text-[16px] text-on-surface-muted shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  {isLinked ? 'check_circle' : 'drag_indicator'}
                </span>
              </InteractiveCard>
            );
          })}

          {filteredRepos.length === 0 && repoSearchQuery.trim() && (
            <button
              type="button"
              onClick={() => void handleImportQuery()}
              className="p-2.5 rounded bg-surface border border-primary/50 text-left flex flex-col gap-1 hover:bg-surface-elevated transition-colors"
            >
              <span className="font-mono text-mono-sm text-on-primary-soft truncate">
                + Fetch {repoSearchQuery.trim()}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-muted">
                Press Enter to inspect GitHub repo
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Import & Cleanup Actions */}
      <div className="p-3 border-t border-outline flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={invalidCount === 0}
            onClick={removeInvalidCanvasRepos}
            title="Remove errored or empty repositories from canvas"
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-surface text-on-surface-muted border border-outline font-mono text-[11px] hover:text-warning hover:border-warning/60 transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              cleaning_services
            </span>
            <span className="truncate">
              Remove Invalid{invalidCount > 0 ? ` (${invalidCount})` : ''}
            </span>
          </button>

          {confirmClearAll && workspaceRepos.length > 0 ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  clearCanvasRepos();
                  setConfirmClearAll(false);
                }}
                title="Confirm clearing all repository nodes from canvas"
                className="flex-1 inline-flex items-center justify-center px-1.5 py-1.5 rounded bg-error/15 text-error border border-error/60 font-mono text-[11px] hover:bg-error/25 transition-colors"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                title="Cancel clear all"
                className="inline-flex items-center justify-center px-1.5 py-1.5 rounded bg-surface text-on-surface-muted border border-outline font-mono text-[11px] hover:text-on-surface transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={workspaceRepos.length === 0}
              onClick={() => setConfirmClearAll(true)}
              title="Clear all repository nodes from canvas"
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-surface text-on-surface-muted border border-outline font-mono text-[11px] hover:text-error hover:border-error/60 transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                delete_sweep
              </span>
              <span className="truncate">Clear All</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isDrawer) onClose?.();
            openImportSheetModal();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
        >
          <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">
            table_view
          </span>
          <span>Import Sheet / CSV</span>
        </button>

        <button
          type="button"
          disabled={importing}
          onClick={() => void handleImportQuery()}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-primary hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            add_link
          </span>
          <span>{importing ? 'Importing...' : 'Import from GitHub'}</span>
        </button>
      </div>
    </>
  );

  if (isDrawer) {
    return (
      <div className="w-full h-full overflow-hidden bg-surface-muted flex flex-col justify-between">
        {content}
      </div>
    );
  }

  return (
    <aside
      id="pane-sidebar"
      className="w-full lg:w-[260px] lg:h-full lg:overflow-hidden shrink-0 border-b lg:border-b-0 lg:border-r border-outline bg-surface-muted flex flex-col justify-between"
    >
      {content}
    </aside>
  );
}
