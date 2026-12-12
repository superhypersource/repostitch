import { useEffect, useMemo, useState } from 'react';
import { fetchRepoComponentSource } from '../../services/github';
import { analyzeStitchPossibilities } from '../../services/containerBundler';
import { useShallow } from 'zustand/react/shallow';
import { useStitchStore } from '../../store/useStitchStore';
import {
  Badge,
  Button,
  cardFocusRingStyles,
  Dialog,
  Icon,
  IconButton,
  Input,
  InteractiveCard,
  Select,
  Tabs,
} from '../../design-system';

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
    }))
  );

  const repo = useMemo(
    () => workspaceRepos.find((r) => r.id === inspectedRepoId) ?? null,
    [workspaceRepos, inspectedRepoId]
  );

  const [filterQuery, setFilterQuery] = useState('');
  const [previewComponentId, setPreviewComponentId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'render' | 'source'>('render');
  const [copiedSource, setCopiedSource] = useState(false);
  const [fetchedSources, setFetchedSources] = useState<Record<string, string>>({});
  const [loadingSource, setLoadingSource] = useState(false);

  useEffect(() => {
    if (repo) {
      setFilterQuery('');
      setPreviewComponentId(repo.components[0]?.id ?? null);
      setPreviewTab('render');
      setCopiedSource(false);
    }
  }, [repo?.id]);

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
      githubToken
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

  if (!repo) {
    return <Dialog open={false} onClose={closeInspector} />;
  }

  const filteredComponents = repo.components.filter(
    (c) =>
      c.name.toLowerCase().includes(filterQuery.trim().toLowerCase()) ||
      c.filePath.toLowerCase().includes(filterQuery.trim().toLowerCase())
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
    <Dialog
      open={Boolean(repo)}
      onClose={closeInspector}
      size="2xl"
      closeLabel="Close inspector"
      bodyClassName="p-0"
      footerClassName="justify-between flex-wrap"
      headerIcon={
        <span
          className="w-8 h-8 rounded bg-surface-elevated border border-outline-strong flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <Icon name="folderCode" className="w-4 h-4 text-secondary" />
        </span>
      }
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-title-md text-on-background truncate">{repo.slug}</span>
          <Badge variant="numeric" className="py-0.5 px-2 text-on-surface-muted">
            {repo.isPublic ? 'Public' : 'Private'}
          </Badge>
          <Badge variant="numeric" className="py-0.5 px-2 text-on-surface-muted">
            ★ {repo.starsFormatted}
          </Badge>
          <Select
            aria-label="Select branch"
            controlSize="sm"
            startIcon={<Icon name="gitBranch" className="w-3.5 h-3.5" />}
            value={repo.selectedBranch}
            onChange={(e) => void setRepoBranch(repo.id, e.target.value)}
            options={repo.branches.map((branch) => ({ value: branch, label: branch }))}
            wrapperClassName="w-auto"
          />
        </span>
      }
      headerActions={
        <IconButton
          type="button"
          variant="outline"
          size="sm"
          aria-label="Sync live file tree from GitHub"
          title="Sync live file tree from GitHub"
          onClick={() => void refreshRepoFromGitHub(repo.id)}
        >
          <Icon name="refresh" className="w-4 h-4" />
        </IconButton>
      }
      footer={
        <>
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {selectedCount} components selected ·{' '}
            {repo.fetchStatus === 'live' && repo.fileTreeCount
              ? `${repo.fileTreeCount} files scanned`
              : '0 backend dependencies required'}
          </span>

          <div className="flex items-center gap-gutter-sm">
            <Button type="button" variant="outline" size="md" onClick={closeInspector}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => {
                runStitch();
                closeInspector();
              }}
            >
              Apply to Canvas
            </Button>
          </div>
        </>
      }
    >
      {/* Modal Body (2 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-outline">
        {/* Left Column: Detected Components & Features */}
        <div className="lg:col-span-6 p-gutter-lg flex flex-col gap-5">
          {/* Search Filter */}
          <Input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            aria-label="Filter detected components"
            placeholder="Filter components..."
            startIcon={<Icon name="search" className="w-4 h-4 text-on-surface-muted" />}
            className="font-mono text-mono-sm"
          />

          {/* Category 1: Detected Polyglot Modules */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-label text-label-md text-on-surface-muted">
                Detected Modules ({repo.framework} · {repo.architectureLayer})
              </h3>
              <span className="font-mono text-mono-sm text-secondary truncate">
                {repo.detectedStacks.slice(0, 3).join(', ') || 'Polyglot'}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto p-1 -m-1">
              {filteredComponents.map((comp) => {
                const isPreviewing = activePreviewComponent?.id === comp.id;
                return (
                  <InteractiveCard
                    key={comp.id}
                    onActivate={() => setPreviewComponentId(comp.id)}
                    pressed={isPreviewing}
                    ariaLabel={`Preview ${comp.name} (${comp.filePath})`}
                    className={`flex items-center gap-2.5 px-3 py-2 ${
                      isPreviewing
                        ? 'bg-surface-elevated border-primary/60'
                        : 'bg-surface-muted border-outline hover:border-outline-strong'
                    }`}
                    triggerClassName="flex items-center justify-between gap-3 py-0.5"
                    leading={
                      <input
                        type="checkbox"
                        checked={comp.selected}
                        onChange={() => toggleComponentSelection(repo.id, comp.id)}
                        aria-label={`Select ${comp.name} for stitching`}
                        className={`w-4 h-4 rounded-sm bg-surface border-outline-strong text-primary cursor-pointer ${cardFocusRingStyles}`}
                      />
                    }
                  >
                    <span className="flex flex-col min-w-0">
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
                    </span>
                    <span
                      className={`font-mono text-mono-sm shrink-0 ${
                        isPreviewing ? 'text-on-primary-soft' : 'text-on-surface-muted'
                      }`}
                    >
                      {isPreviewing
                        ? 'Previewing'
                        : `${comp.category.toUpperCase()} · ${comp.sizeKb}kb`}
                    </span>
                  </InteractiveCard>
                );
              })}
              {filteredComponents.length === 0 && (
                <div className="px-3 py-4 rounded bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface-muted text-center flex flex-col items-center gap-2">
                  <span>
                    {filterQuery.trim()
                      ? `No components match "${filterQuery}"`
                      : repo.statusNotice || 'No .tsx / .jsx UI components found'}
                  </span>
                  {repo.isRateLimited && !filterQuery.trim() && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        closeInspector();
                        openGitHubModal();
                      }}
                    >
                      Connect GitHub PAT
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Category 2: Styling & Theme */}
          <div className="flex flex-col gap-2">
            <h3 className="font-label text-label-md text-on-surface-muted">Styling &amp; Theme</h3>
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-surface-muted border border-outline hover:border-outline-strong cursor-pointer">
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

              <label className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-surface-muted border border-outline hover:border-outline-strong cursor-pointer">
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
          <div className="p-3 rounded-md bg-surface-muted border border-outline flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-md text-on-surface">Mock Data Mode</span>
              <span className="text-body-md text-on-surface-muted">
                Run Frontend without Backend using Auto-Mocked APIs
              </span>
            </div>
            <IconButton
              type="button"
              variant="ghost"
              size="sm"
              role="switch"
              aria-checked={repo.mockDataMode}
              aria-label="Run Frontend without Backend using Auto-Mocked APIs"
              onClick={() => updateRepoSettings(repo.id, { mockDataMode: !repo.mockDataMode })}
              className={`relative px-0.5 py-0.5 !h-6 !w-11 shrink-0 rounded-full border border-outline-strong justify-start ${
                repo.mockDataMode
                  ? 'bg-primary hover:bg-primary'
                  : 'bg-surface-elevated hover:bg-surface-elevated'
              }`}
            >
              <span
                className={`${
                  repo.mockDataMode ? 'translate-x-5' : 'translate-x-0.5'
                } pointer-events-none block h-4 w-4 transform rounded-full bg-on-surface shadow transition-transform duration-state-change ease-state-change`}
              />
            </IconButton>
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
              <Tabs<'render' | 'source'>
                aria-label="Component preview mode"
                value={previewTab}
                onChange={setPreviewTab}
                variant="subtle"
                size="sm"
                options={[
                  { value: 'render', label: 'Live Render' },
                  { value: 'source', label: 'Source' },
                ]}
              />
            </div>

            {previewTab === 'source' ? (
              <div className="flex-1 rounded-md bg-background border border-outline-strong flex flex-col min-h-[240px] max-h-[280px] overflow-hidden">
                <div className="px-3 py-1.5 border-b border-outline bg-surface/60 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-on-surface-muted truncate">
                    {activePreviewComponent?.filePath ?? 'src/components/Component.tsx'}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeSourceCode);
                      setCopiedSource(true);
                      window.setTimeout(() => setCopiedSource(false), 1500);
                    }}
                    className="px-2 py-0.5 font-mono text-[11px] text-secondary"
                  >
                    {copiedSource ? 'Copied!' : 'Copy'}
                  </Button>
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
                        <Icon name="bot" className="w-3.5 h-3.5 text-on-primary-soft" />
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
                          <Badge variant="numeric" className="py-0.5 px-2 text-on-surface-muted">
                            {repo.mockDataMode ? 'auto-mocked-sse' : 'live-endpoint'}
                          </Badge>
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
                      <Badge variant="numeric" className="py-0.5 px-2 text-[10px] text-on-surface-muted">
                        Tool / MCP Node
                      </Badge>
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
                      <Badge variant="soft" tone="success" className="py-0.5 px-2 text-[10px]">
                        200 OK · Mocked
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2 rounded bg-background border border-outline">
                        <div className="font-mono text-[10px] text-on-surface-muted">Transport</div>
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
                      <div className="h-10 rounded bg-background border border-outline" title="Background" />
                      <div className="h-10 rounded bg-surface border border-outline-strong" title="Surface" />
                      <div className="h-10 rounded bg-primary" title="Primary" />
                      <div className="h-10 rounded bg-secondary" title="Secondary" />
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
                      <Badge variant="soft" tone="primary" className="py-0.5 px-2 text-[10px] uppercase">
                        {repo.framework}
                      </Badge>
                    </div>
                    <p className="text-body-md text-on-surface-muted">
                      Isolated sandbox wrapper for{' '}
                      <span className="font-mono text-mono-sm text-secondary">
                        {activePreviewComponent?.filePath ?? 'src/index.tsx'}
                      </span>
                      .
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Badge variant="numeric" className="py-0.5 px-2 text-[11px] text-on-surface-muted">
                        {repo.inheritTailwindTokens ? 'Tailwind Tokens' : 'Isolated CSS'}
                      </Badge>
                      <Badge variant="outline" tone="secondary" className="py-0.5 px-2 text-[11px]">
                        {repo.mockDataMode ? 'Auto-Mocked API' : 'Live Endpoint'}
                      </Badge>
                      <Badge variant="soft" tone="success" className="py-0.5 px-2 text-[11px]">
                        {repo.fetchStatus === 'live' ? 'GitHub Synced' : 'Preset Ready'}
                      </Badge>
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
                2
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
                      <span className="font-label text-label-md text-on-surface truncate">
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
    </Dialog>
  );
}
