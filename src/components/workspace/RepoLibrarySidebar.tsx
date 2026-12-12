import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import { PRESET_REPOS } from '../../services/github';
import type { RepoItem, RepoLibraryTab } from '../../types/repostitch';
import {
  Badge,
  Button,
  Card,
  Icon,
  Input,
  InteractiveCard,
  Tabs,
  type BadgeTone,
} from '../../design-system';

const TRENDING_REPOS: RepoItem[] = [
  PRESET_REPOS['open-webui'],
  PRESET_REPOS['excalidraw'],
  PRESET_REPOS['fumadocs'],
  PRESET_REPOS['better-auth'],
];

export function RepoLibrarySidebar() {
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

  const tabs: { value: RepoLibraryTab; label: string }[] = [
    { value: 'public', label: 'Public' },
    { value: 'private', label: 'My Private' },
    { value: 'trending', label: 'Trending' },
  ];

  const getFrameworkTone = (fw: RepoItem['framework']): BadgeTone => {
    if (fw === 'React' || fw === 'Svelte') return 'secondary';
    if (fw === 'Next.js' || fw === 'Astro') return 'primary';
    if (fw === 'Vue' || fw === 'Python') return 'success';
    if (fw === 'Rust' || fw === 'Go' || fw === 'MCP') return 'warning';
    return 'neutral';
  };

  return (
    <aside
      id="pane-sidebar"
      className="w-full lg:w-[260px] lg:h-full lg:overflow-hidden shrink-0 border-b lg:border-b-0 lg:border-r border-outline bg-surface-muted flex flex-col justify-between"
    >
      <div className="p-3 flex-1 min-h-0 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-label text-label-md text-on-surface">Repo Library</h2>
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {libraryRepos.length + privateRepos.length + 14} indexed
          </span>
        </div>

        {/* Search Bar */}
        <Input
          ref={searchInputRef}
          type="search"
          controlSize="sm"
          value={repoSearchQuery}
          onChange={(e) => setRepoSearchQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          aria-label="Paste GitHub URL or search repositories"
          placeholder="Paste GitHub URL or search..."
          startIcon={<Icon name="search" className="w-3.5 h-3.5 text-on-surface-muted" />}
          className="font-mono text-mono-sm bg-surface"
        />

        {/* Tabs: Public, My Private, Trending */}
        <Tabs<RepoLibraryTab>
          aria-label="Repository source"
          value={repoLibraryTab}
          onChange={setRepoLibraryTab}
          options={tabs}
          fullWidth
          tabClassName="px-1.5 text-[11px]"
        />

        {/* Private Tab Auth Prompt or Guidance */}
        {repoLibraryTab === 'private' && !githubUser && (
          <div className="p-3 rounded bg-surface border border-outline flex flex-col gap-2">
            <span className="font-label text-label-md text-on-surface">Connect GitHub PAT</span>
            <p className="font-mono text-mono-sm text-on-surface-muted">
              Add a Personal Access Token (<span className="text-on-surface">repo</span> scope) to
              browse &amp; stitch private repos like internal{' '}
              <span className="text-secondary">Tom-jerry.ai</span> swarms.
            </p>
            <Button type="button" variant="primary" size="sm" fullWidth onClick={openGitHubModal}>
              Connect GitHub
            </Button>
          </div>
        )}
        {repoLibraryTab === 'private' && githubUser && (
          <div className="p-2.5 rounded bg-surface border border-outline flex flex-col gap-1">
            <span className="font-mono text-[11px] text-success">
              ✓ Connected @{githubUser.login}
            </span>
            <span className="font-mono text-[10px] text-on-surface-muted">
              Click or drag any private repo below—or paste a private{' '}
              <code className="text-secondary">owner/repo</code> URL above to analyze with PAT.
            </span>
          </div>
        )}

        {/* Draggable Repository Cards */}
        <div className="flex flex-col gap-2 flex-1 min-h-0 max-h-[360px] lg:max-h-none overflow-y-auto p-1 -m-1">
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
                  if (isLinked) openInspector(repo.id);
                  else void addRepoToCanvas(repo.slug);
                }}
                ariaLabel={actionLabel}
                triggerTitle={
                  isLinked
                    ? 'Click to inspect linked components'
                    : 'Drag onto canvas or click to add'
                }
                className={`flex cursor-grab active:cursor-grabbing ${
                  isLinked
                    ? 'border-outline-strong bg-surface-elevated/50'
                    : 'bg-surface border-outline hover:border-outline-strong'
                }`}
                triggerClassName="w-full p-2.5 flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing"
              >
                <span className="flex flex-col gap-1.5 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${dotClass} shrink-0`}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-mono-sm text-on-surface truncate">
                      {repo.slug}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                      ★ {repo.starsFormatted}
                    </span>
                    <Badge
                      variant="outline"
                      tone={getFrameworkTone(repo.framework)}
                      className="rounded-sm px-1.5 py-0 text-[11px]"
                    >
                      {repo.framework}
                    </Badge>
                    <span className="font-mono text-[10px] text-on-surface-muted truncate">
                      {repo.architectureLayer}
                    </span>
                  </span>
                </span>
                <Icon
                  name={isLinked ? 'checkCircle' : 'gripVertical'}
                  className="w-4 h-4 text-on-surface-muted shrink-0 mt-0.5"
                />
              </InteractiveCard>
            );
          })}

          {filteredRepos.length === 0 && repoSearchQuery.trim() && (
            <Card
              variant="interactive"
              padding="none"
              onClick={() => void handleImportQuery()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void handleImportQuery();
                }
              }}
              className="p-2.5 rounded border-primary/50 text-left flex flex-col gap-1"
            >
              <span className="font-mono text-mono-sm text-on-primary-soft truncate block">
                + Fetch {repoSearchQuery.trim()}
              </span>
              <span className="font-mono text-mono-sm text-on-surface-muted block">
                Press Enter to inspect GitHub repo
              </span>
            </Card>
          )}
        </div>
      </div>

      {/* Bottom Import & Cleanup Actions */}
      <div className="p-3 border-t border-outline flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={invalidCount === 0}
            onClick={removeInvalidCanvasRepos}
            title="Remove errored or empty repositories from canvas"
            startIcon={<Icon name="eraser" className="w-3.5 h-3.5" />}
            className="px-1.5 gap-1 font-mono text-[11px] text-on-surface-muted hover:text-warning hover:border-warning/60"
          >
            {invalidCount > 0 ? `Invalid (${invalidCount})` : 'Clean'}
          </Button>

          {confirmClearAll && workspaceRepos.length > 0 ? (
            <div className="inline-flex items-center gap-1">
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  clearCanvasRepos();
                  setConfirmClearAll(false);
                }}
                title="Confirm clearing all repository nodes from canvas"
                className="flex-1 px-1.5 font-mono text-[11px]"
              >
                Confirm
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmClearAll(false)}
                title="Cancel clear all"
                className="px-1.5 font-mono text-[11px]"
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={workspaceRepos.length === 0}
              onClick={() => setConfirmClearAll(true)}
              title="Clear all repository nodes from canvas"
              startIcon={<Icon name="trash" className="w-3.5 h-3.5" />}
              className="px-1.5 gap-1 font-mono text-[11px]"
            >
              Clear All
            </Button>
          )}
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          fullWidth
          onClick={openImportSheetModal}
          startIcon={<Icon name="table" className="w-4 h-4 text-secondary" />}
        >
          Import Sheet / CSV
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          fullWidth
          loading={importing}
          onClick={() => void handleImportQuery()}
          startIcon={<Icon name="link" className="w-4 h-4" />}
        >
          {importing ? 'Importing...' : 'Import from GitHub'}
        </Button>
      </div>
    </aside>
  );
}
