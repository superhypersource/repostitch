import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { analyzeStitchPossibilities } from '../../services/containerBundler';
import { fetchRepoComponentSource } from '../../services/github';
import { useStitchStore } from '../../store/useStitchStore';

export function InspectorModal() {
  const {
    inspectedRepoId,
    workspaceRepos,
    githubToken,
    closeInspector,
    toggleComponentSelection,
    setRepoBranch,
    updateRepoSettings,
    refreshRepoFromGitHub,
    openGitHubModal,
    runStitch,
  } = useStitchStore(
    useShallow((s) => ({
      inspectedRepoId: s.inspectedRepoId,
      workspaceRepos: s.workspaceRepos,
      githubToken: s.githubToken,
      closeInspector: s.closeInspector,
      toggleComponentSelection: s.toggleComponentSelection,
      setRepoBranch: s.setRepoBranch,
      updateRepoSettings: s.updateRepoSettings,
      refreshRepoFromGitHub: s.refreshRepoFromGitHub,
      openGitHubModal: s.openGitHubModal,
      runStitch: s.runStitch,
    })),
  );

  const repo = useMemo(
    () => workspaceRepos.find((r) => r.id === inspectedRepoId) ?? null,
    [workspaceRepos, inspectedRepoId],
  );

  const [filterQuery, setFilterQuery] = useState('');
  const [previewComponentId, setPreviewComponentId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'render' | 'source'>('render');
  const [copiedSource, setCopiedSource] = useState(false);
  const [fetchedSources, setFetchedSources] = useState<Record<string, string>>({});
  const [loadingSource, setLoadingSource] = useState(false);

  const repoId = repo?.id;
  const firstComponentId = repo?.components[0]?.id ?? null;

  useEffect(() => {
    if (repoId) {
      setFilterQuery('');
      setPreviewComponentId(firstComponentId);
      setPreviewTab('render');
      setCopiedSource(false);
    }
  }, [repoId, firstComponentId]);

  useEffect(() => {
    if (!repo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeInspector();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [repo, closeInspector]);

  const activePreviewComponent =
    repo?.components.find((c) => c.id === previewComponentId) ?? repo?.components[0];

  const sourceCacheKey =
    repo && activePreviewComponent
      ? `${repo.owner}/${repo.repo}@${repo.selectedBranch}:${activePreviewComponent.filePath}`
      : '';

  useEffect(() => {
    if (
      !repo ||
      !activePreviewComponent ||
      previewTab !== 'source' ||
      repo.fetchStatus !== 'live' ||
      activePreviewComponent.isPlaceholder ||
      activePreviewComponent.filePath.startsWith('README.md#') ||
      fetchedSources[sourceCacheKey]
    ) {
      return;
    }

    let cancelled = false;
    setLoadingSource(true);
    void fetchRepoComponentSource(
      repo.owner,
      repo.repo,
      repo.selectedBranch,
      activePreviewComponent.filePath,
      githubToken,
    )
      .then((code) => {
        if (!cancelled) {
          setFetchedSources((prev) => ({ ...prev, [sourceCacheKey]: code }));
        }
      })
      .catch(() => {
        // Keep typed scaffold fallback when source fetch is unavailable
      })
      .finally(() => {
        if (!cancelled) setLoadingSource(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repo, activePreviewComponent, previewTab, sourceCacheKey, fetchedSources, githubToken]);

  if (!repo) return null;

  const filteredComponents = repo.components.filter(
    (c) =>
      c.name.toLowerCase().includes(filterQuery.trim().toLowerCase()) ||
      c.filePath.toLowerCase().includes(filterQuery.trim().toLowerCase()),
  );

  const componentIdentifier =
    (activePreviewComponent?.name ?? 'Module').replace(/[^a-zA-Z0-9]/g, '') || 'Module';
  const activeSourceCode =
    fetchedSources[sourceCacheKey] ||
    [
      `// Adapted from ${repo.slug} (${activePreviewComponent?.filePath ?? 'src/index.tsx'})`,
      `export interface ${componentIdentifier}Props {`,
      Object.entries(activePreviewComponent?.propsContract ?? {})
        .map(([k, v]) => `  ${k}?: ${JSON.stringify(v)};`)
        .join('\n') || '  children?: React.ReactNode;',
      '}',
      '',
      `export function ${componentIdentifier}(props: ${componentIdentifier}Props) {`,
      `  return <div data-repo="${repo.slug}">{JSON.stringify(props)}</div>;`,
      '}',
    ].join('\n');

  const selectedCount =
    repo.components.filter((c) => c.selected).length +
    (repo.inheritTailwindTokens ? 1 : 0) +
    (repo.overrideDarkTheme ? 1 : 0);

  const possibilities = analyzeStitchPossibilities([repo]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-repo-title"
      className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm flex items-center justify-center p-gutter-md sm:p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeInspector();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') closeInspector();
      }}
    >
      <section className="w-full max-w-[960px] max-h-[92vh] rounded-lg bg-surface-muted/95 backdrop-blur-xl border border-outline shadow-[0_24px_80px_rgba(0,0,0,0.8),0_0_48px_rgba(139,92,246,0.14)] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <header className="px-gutter-lg py-4 border-b border-outline bg-surface/60 flex flex-wrap items-center justify-between gap-gutter-md shrink-0">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span
              className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[18px] text-secondary">
                folder_code
              </span>
            </span>
            <h1
              id="inspector-repo-title"
              className="font-mono text-title-md text-on-background truncate"
            >
              {repo.slug}
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-surface border border-outline font-mono text-mono-sm text-on-surface-muted shrink-0">
              {repo.isPublic ? 'Public' : 'Private'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface border border-outline font-mono text-mono-sm text-on-surface-muted tabular-nums shrink-0">
              ★ {repo.starsFormatted}
            </span>

            {/* Branch Selector Dropdown */}
            <div className="relative inline-flex items-center">
              <span
                className="material-symbols-outlined text-[15px] text-on-surface-muted absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              >
                fork_right
              </span>
              <select
                aria-label="Select branch"
                value={repo.selectedBranch}
                onChange={(e) => void setRepoBranch(repo.id, e.target.value)}
                className="pl-7 pr-7 py-1 rounded bg-surface border border-outline font-mono text-mono-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              >
                {repo.branches.map((branch) => (
                  <option key={branch} value={branch}>
                    {branch}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshRepoFromGitHub(repo.id)}
              title="Sync live file tree from GitHub"
              className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline transition-colors duration-state-change ease-state-change hover:text-on-surface hover:border-outline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                sync
              </span>
            </button>
            <button
              type="button"
              onClick={closeInspector}
              aria-label="Close inspector"
              className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface text-on-surface-muted border border-outline transition-colors duration-state-change ease-state-change hover:text-on-surface hover:border-outline-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </header>

        {/* Modal Body (2 Columns) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-outline overflow-y-auto">
          {/* Left Column: Detected Components & Features */}
          <div className="lg:col-span-6 p-gutter-lg flex flex-col gap-5">
            {/* Search Filter */}
            <div className="relative flex items-center">
              <span
                className="absolute left-3 text-on-surface-muted pointer-events-none"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-[17px]">search</span>
              </span>
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                aria-label="Filter detected components"
                placeholder="Filter components..."
                className="w-full pl-9 pr-3 py-2 rounded bg-surface text-on-surface placeholder-on-surface-muted border border-outline font-mono text-mono-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>

            {/* Category 1: Detected Polyglot Modules */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-label text-label-md text-on-surface-muted">
                  Detected Modules ({repo.framework} · {repo.architectureLayer})
                </h2>
                <span className="font-mono text-mono-sm text-secondary truncate">
                  {repo.detectedStacks.slice(0, 3).join(', ') || 'Polyglot'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                {filteredComponents.map((comp) => {
                  const isPreviewing = activePreviewComponent?.id === comp.id;
                  return (
                    <div
                      key={comp.id}
                      role="option"
                      aria-selected={isPreviewing}
                      tabIndex={0}
                      onClick={() => setPreviewComponentId(comp.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPreviewComponentId(comp.id);
                        }
                      }}
                      className={`flex items-center justify-between gap-3 px-3 py-2 rounded cursor-pointer transition-colors duration-state-change ease-state-change border ${
                        isPreviewing
                          ? 'bg-surface-elevated border-primary/60'
                          : 'bg-surface border-outline hover:border-outline-strong'
                      }`}
                    >
                      <label
                        className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={comp.selected}
                          onChange={() => toggleComponentSelection(repo.id, comp.id)}
                          className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-primary focus:ring-primary"
                        />
                        <div className="flex flex-col min-w-0">
                          <span
                            className={`font-label text-label-md truncate ${
                              isPreviewing ? 'text-on-background' : 'text-on-surface'
                            }`}
                          >
                            {comp.name}
                          </span>
                          <span className="font-mono text-[11px] text-on-surface-muted truncate">
                            {comp.filePath}
                          </span>
                        </div>
                      </label>
                      <span
                        className={`font-mono text-mono-sm shrink-0 ${
                          isPreviewing ? 'text-on-primary-soft' : 'text-on-surface-muted'
                        }`}
                      >
                        {isPreviewing
                          ? 'Previewing'
                          : `${comp.category.toUpperCase()} · ${comp.sizeKb}kb`}
                      </span>
                    </div>
                  );
                })}
                {filteredComponents.length === 0 && (
                  <div className="px-3 py-4 rounded bg-surface border border-outline font-mono text-mono-sm text-on-surface-muted text-center flex flex-col items-center gap-2">
                    <span>
                      {filterQuery.trim()
                        ? `No components match "${filterQuery}"`
                        : repo.statusNotice || 'No .tsx / .jsx UI components found'}
                    </span>
                    {repo.isRateLimited && !filterQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          closeInspector();
                          openGitHubModal();
                        }}
                        className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors"
                      >
                        Connect GitHub PAT
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Category 2: Styling & Theme */}
            <div className="flex flex-col gap-2">
              <h2 className="font-label text-label-md text-on-surface-muted">
                Styling &amp; Theme
              </h2>
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-surface border border-outline hover:border-outline-strong cursor-pointer">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={repo.inheritTailwindTokens}
                      onChange={(e) =>
                        updateRepoSettings(repo.id, { inheritTailwindTokens: e.target.checked })
                      }
                      className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-primary focus:ring-primary"
                    />
                    <span className="font-label text-label-md text-on-surface">
                      Inherit Tailwind Tokens
                    </span>
                  </span>
                  <span className="font-mono text-mono-sm text-secondary">Recommended</span>
                </label>

                <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-surface border border-outline hover:border-outline-strong cursor-pointer">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={repo.overrideDarkTheme}
                      onChange={(e) =>
                        updateRepoSettings(repo.id, { overrideDarkTheme: e.target.checked })
                      }
                      className="w-4 h-4 rounded-sm bg-surface border-outline-strong text-primary focus:ring-primary"
                    />
                    <span className="font-label text-label-md text-on-surface">
                      Override Global Dark Theme
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* Category 3: Mock Data Mode */}
            <div className="p-3 rounded-md bg-surface border border-outline flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-md text-on-surface">Mock Data Mode</span>
                <span className="text-body-md text-on-surface-muted">
                  Run Frontend without Backend using Auto-Mocked APIs
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={repo.mockDataMode}
                aria-label="Run Frontend without Backend using Auto-Mocked APIs"
                onClick={() => updateRepoSettings(repo.id, { mockDataMode: !repo.mockDataMode })}
                className={`relative inline-flex items-center p-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full border border-outline-strong transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                  repo.mockDataMode ? 'bg-primary' : 'bg-surface-elevated'
                }`}
              >
                <span
                  className={`${
                    repo.mockDataMode ? 'translate-x-5' : 'translate-x-0'
                  } pointer-events-none inline-block h-4 w-4 transform rounded-full bg-on-primary shadow transition-transform duration-state-change ease-state-change`}
                />
              </button>
            </div>
          </div>

          {/* Right Column: Isolated Mini-Preview & Props Contract */}
          <div className="lg:col-span-6 p-gutter-lg bg-background/50 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-2 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-on-surface truncate">
                  {activePreviewComponent?.name ?? 'Component'} ·{' '}
                  {activePreviewComponent?.category ?? 'ui'}
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded bg-surface border border-outline">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('render')}
                    className={`px-2 py-0.5 rounded-sm font-mono text-[11px] transition-colors ${
                      previewTab === 'render'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    Live Render
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('source')}
                    className={`px-2 py-0.5 rounded-sm font-mono text-[11px] transition-colors ${
                      previewTab === 'source'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    Source
                  </button>
                </div>
              </div>

              {previewTab === 'source' ? (
                <div className="flex-1 rounded-md bg-background border border-outline-strong flex flex-col min-h-[240px] max-h-[280px] overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-outline bg-surface/60 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-on-surface-muted truncate">
                      {activePreviewComponent?.filePath ?? 'src/components/Component.tsx'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeSourceCode);
                        setCopiedSource(true);
                        window.setTimeout(() => setCopiedSource(false), 1500);
                      }}
                      className="px-2 py-0.5 rounded bg-surface-elevated border border-outline font-mono text-[11px] text-secondary hover:border-secondary"
                    >
                      {copiedSource ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <pre className="p-3 font-mono text-[11px] text-on-surface overflow-auto leading-relaxed flex-1">
                    {loadingSource ? '// Fetching live source from GitHub...' : activeSourceCode}
                  </pre>
                </div>
              ) : (
                <div className="flex-1 rounded-md bg-background border border-outline-strong p-4 flex flex-col justify-between gap-3 min-h-[240px]">
                  {activePreviewComponent?.category === 'agent' ? (
                    <>
                      <div className="flex justify-end">
                        <div className="max-w-[82%] px-3 py-2 rounded-md bg-surface-elevated border border-outline-strong text-body-md text-on-surface">
                          Wire{' '}
                          <span className="font-mono text-mono-sm text-primary">
                            {activePreviewComponent.name}
                          </span>{' '}
                          from{' '}
                          <span className="font-mono text-mono-sm text-secondary">{repo.slug}</span>{' '}
                          into the canvas state.
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <span
                          className="w-6 h-6 rounded bg-primary-soft border border-primary/50 flex items-center justify-center shrink-0 mt-0.5"
                          aria-hidden="true"
                        >
                          <span className="material-symbols-outlined text-[14px] text-on-primary-soft">
                            smart_toy
                          </span>
                        </span>
                        <div className="flex-1 rounded-md bg-surface border border-outline p-3 flex flex-col gap-2">
                          <p className="text-body-md text-on-surface">
                            Connected{' '}
                            <span className="font-mono text-mono-sm text-secondary">
                              {activePreviewComponent.filePath}
                            </span>{' '}
                            to your agent stream.
                          </p>
                          <div className="flex items-center gap-2 pt-1">
                            <span className="px-2 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface-muted">
                              {repo.mockDataMode ? 'auto-mocked-sse' : 'live-endpoint'}
                            </span>
                            <span className="font-mono text-mono-sm text-success tabular-nums">
                              42 tok/s
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : activePreviewComponent?.category === 'tool' ? (
                    <div className="flex-1 rounded border border-outline bg-surface/60 p-3 flex flex-col justify-between gap-3 canvas-dot-grid">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] text-secondary">
                          {activePreviewComponent.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-surface border border-outline font-mono text-[10px] text-on-surface-muted">
                          Tool / MCP Node
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 my-auto">
                        <div className="p-2.5 rounded bg-surface-elevated border border-primary/50 font-mono text-[11px] text-on-surface">
                          Input Schema
                        </div>
                        <div className="p-2.5 rounded bg-surface border border-outline-strong font-mono text-[11px] text-on-surface-muted">
                          Invoke
                        </div>
                        <div className="p-2.5 rounded bg-surface-elevated border border-secondary/50 font-mono text-[11px] text-secondary">
                          Result
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-on-surface-muted truncate">
                        {activePreviewComponent.filePath}
                      </span>
                    </div>
                  ) : activePreviewComponent?.category === 'api' ? (
                    <div className="flex-1 rounded border border-outline bg-surface/60 p-3 flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-label text-label-md text-on-surface">
                          {activePreviewComponent.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-success/15 text-success font-mono text-[10px]">
                          200 OK · Mocked
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2 rounded bg-background border border-outline">
                          <div className="font-mono text-[10px] text-on-surface-muted">
                            Transport
                          </div>
                          <div className="font-mono text-mono-sm text-on-surface">
                            {repo.mockDataMode ? 'In-Browser Shim' : 'REST / SSE'}
                          </div>
                        </div>
                        <div className="p-2 rounded bg-background border border-outline">
                          <div className="font-mono text-[10px] text-on-surface-muted">Layer</div>
                          <div className="font-mono text-mono-sm text-secondary">
                            {repo.architectureLayer}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-on-surface-muted truncate">
                        {activePreviewComponent.filePath}
                      </span>
                    </div>
                  ) : activePreviewComponent?.category === 'theme' ? (
                    <div className="flex-1 rounded border border-outline bg-surface/60 p-3 flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-label text-label-md text-on-surface">
                          {activePreviewComponent.name}
                        </span>
                        <span className="font-mono text-[11px] text-secondary">Design Tokens</span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 my-auto">
                        <div
                          className="h-10 rounded bg-background border border-outline"
                          title="#09090B"
                        />
                        <div
                          className="h-10 rounded bg-surface border border-outline-strong"
                          title="#18181B"
                        />
                        <div className="h-10 rounded bg-primary" title="#8B5CF6" />
                        <div className="h-10 rounded bg-secondary" title="#06B6D4" />
                      </div>
                      <span className="font-mono text-[11px] text-on-surface-muted truncate">
                        {activePreviewComponent.filePath}
                      </span>
                    </div>
                  ) : (
                    <div className="flex-1 rounded border border-outline bg-surface/60 p-3 flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-label-md text-on-surface truncate">
                          {activePreviewComponent?.name ?? 'Module'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-primary-soft text-on-primary-soft font-mono text-[10px] uppercase">
                          {repo.framework}
                        </span>
                      </div>
                      <p className="text-body-md text-on-surface-muted">
                        Isolated sandbox wrapper for{' '}
                        <span className="font-mono text-mono-sm text-secondary">
                          {activePreviewComponent?.filePath ?? 'src/index.tsx'}
                        </span>
                        .
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="px-2 py-0.5 rounded-sm bg-background border border-outline font-mono text-[11px] text-on-surface-muted">
                          {repo.inheritTailwindTokens ? 'Tailwind Tokens' : 'Isolated CSS'}
                        </span>
                        <span className="px-2 py-0.5 rounded-sm bg-background border border-outline font-mono text-[11px] text-secondary">
                          {repo.mockDataMode ? 'Auto-Mocked API' : 'Live Endpoint'}
                        </span>
                        <span className="px-2 py-0.5 rounded-sm bg-background border border-outline font-mono text-[11px] text-success">
                          {repo.fetchStatus === 'live' ? 'GitHub Synced' : 'Preset Ready'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Props & Data Contract JSON Snippet */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-on-surface-muted">
                  Props &amp; Data Contract
                </span>
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  stitch.contract.json
                </span>
              </div>
              <pre className="p-3 rounded-md bg-background border border-outline font-mono text-mono-sm text-on-surface overflow-x-auto leading-relaxed">
                {JSON.stringify(
                  {
                    component: activePreviewComponent?.name.replace(/\s+/g, '') ?? 'Component',
                    source: activePreviewComponent?.filePath ?? 'src/components',
                    props: activePreviewComponent?.propsContract ?? {},
                    mockProvider: repo.mockDataMode ? 'auto-mocked-sse' : 'disabled',
                  },
                  null,
                  2,
                )}
              </pre>
            </div>

            {/* Possibility Engine */}
            {possibilities.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-on-surface-muted">
                    Possibility Engine
                  </span>
                  <span className="font-mono text-mono-sm text-secondary">
                    Stack &amp; Container Ideas
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {possibilities.slice(0, 2).map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded bg-background border border-outline flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-label-sm text-on-surface truncate">
                          {item.title}
                        </span>
                        <span className="font-mono text-[10px] text-secondary shrink-0">
                          {item.recommendedStack}
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-muted leading-snug">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <footer className="px-gutter-lg py-3.5 border-t border-outline bg-surface/60 flex flex-wrap items-center justify-between gap-gutter-md shrink-0">
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {selectedCount} components selected ·{' '}
            {repo.fetchStatus === 'live' && repo.fileTreeCount
              ? `${repo.fileTreeCount} files scanned`
              : '0 backend dependencies required'}
          </span>

          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={closeInspector}
              className="inline-flex items-center justify-center px-4 py-2 rounded bg-surface text-on-surface border border-outline font-label text-label-md transition-colors duration-state-change ease-state-change hover:border-outline-strong hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={() => {
                runStitch();
                closeInspector();
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded bg-primary text-on-primary font-label text-label-md transition-colors duration-state-change ease-state-change hover:bg-on-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary shadow-[0_0_24px_rgba(139,92,246,0.45)]"
            >
              Apply to Canvas
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
