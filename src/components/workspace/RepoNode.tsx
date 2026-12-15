import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Alert, Spinner, Tooltip, cardFocusRingStyles } from '../../design-system';
import type { RepoItem } from '../../types/repostitch';
import { useStitchStore } from '../../store/useStitchStore';

export type RepoNodeData = {
  repo: RepoItem;
};

export type RepoFlowNode = Node<RepoNodeData, 'repoNode'>;

export function RepoNode({ data, selected }: NodeProps<RepoFlowNode>) {
  const { repo } = data;
  const toggleComponentSelection = useStitchStore((s) => s.toggleComponentSelection);
  const removeRepoFromCanvas = useStitchStore((s) => s.removeRepoFromCanvas);
  const retryRepoFetch = useStitchStore((s) => s.retryRepoFetch);
  const githubToken = useStitchStore((s) => s.githubToken);
  const openInspector = useStitchStore((s) => s.openInspector);
  const openGitHubModal = useStitchStore((s) => s.openGitHubModal);

  const isPrimary = repo.accent === 'primary';
  const isError = repo.fetchStatus === 'error' && !repo.isRateLimited;
  const dotBg = isError ? 'bg-error' : isPrimary ? 'bg-primary' : 'bg-secondary';
  const glowShadow = isError
    ? 'shadow-[0_0_20px_rgba(239,68,68,0.16)]'
    : isPrimary
      ? 'shadow-[0_0_20px_rgba(139,92,246,0.12)]'
      : 'shadow-[0_0_20px_rgba(6,182,212,0.12)]';
  const borderClass = isError
    ? selected
      ? 'border-error'
      : 'border-error/60 hover:border-error'
    : selected
      ? isPrimary
        ? 'border-primary'
        : 'border-secondary'
      : 'border-outline-strong hover:border-primary/70';

  const pillActiveClass = isPrimary
    ? 'bg-primary-soft border-primary/50 text-on-primary-soft'
    : 'bg-secondary-soft border-secondary/50 text-on-secondary-soft';

  const realComponents = repo.components.filter((c) => !c.isPlaceholder);
  const visibleComponents = realComponents.slice(0, 4);

  return (
    <article
      className={`min-w-[248px] max-w-[272px] p-3 rounded-md bg-surface/95 border ${borderClass} ${glowShadow} flex flex-col gap-2 relative transition-colors duration-state-change ease-state-change cursor-grab active:cursor-grabbing`}
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 flex-1 font-mono text-mono-md text-on-surface">
          <Tooltip content={`Inspect ${repo.slug} components`} wrapperClassName="w-full min-w-0">
            <button
              type="button"
              onClick={() => openInspector(repo.id)}
              aria-label={`Inspect ${repo.slug} components`}
              className={`nodrag nopan w-full flex items-center gap-1.5 min-w-0 rounded-sm px-1 -mx-1 py-0.5 text-left transition-colors duration-state-change ease-state-change hover:bg-surface-elevated hover:text-on-background ${cardFocusRingStyles}`}
            >
              <span className={`w-2 h-2 rounded-full ${dotBg} shrink-0`} aria-hidden="true" />
              <span className="truncate">{repo.slug}</span>
            </button>
          </Tooltip>
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          {repo.fetchStatus === 'loading' && (
            <Spinner size="xs" tone="secondary" label={`Syncing ${repo.slug}`} />
          )}
          <span className="font-mono text-[11px] text-on-surface-muted">{repo.versionLabel}</span>
          <Tooltip content={`Remove ${repo.slug}`}>
            <button
              type="button"
              aria-label={`Remove ${repo.slug} from canvas`}
              onClick={() => removeRepoFromCanvas(repo.id)}
              className={`nodrag nopan w-5 h-5 rounded-sm flex items-center justify-center text-on-surface-muted hover:text-error hover:bg-surface-elevated transition-colors ${cardFocusRingStyles}`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                close
              </span>
            </button>
          </Tooltip>
        </div>
      </header>

      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="px-1.5 py-0.5 rounded-sm bg-surface-elevated border border-outline font-mono text-[10px] text-secondary">
          {repo.framework}
        </span>
        <span className="px-1.5 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-[10px] text-on-surface-muted">
          {repo.architectureLayer}
        </span>
        {repo.licensePolicy === 'unlicensed' && repo.fetchStatus === 'live' ? (
          <Tooltip content="No permissive OSS license detected — verify before copying source">
            <span
              tabIndex={0}
              className={`px-1.5 py-0.5 rounded-sm bg-warning/15 border border-warning/40 font-mono text-[10px] text-warning ${cardFocusRingStyles}`}
            >
              No License
            </span>
          </Tooltip>
        ) : repo.licenseSpdx ? (
          <Tooltip content={`License: ${repo.licenseSpdx}`}>
            <span
              tabIndex={0}
              className={`px-1.5 py-0.5 rounded-sm border font-mono text-[10px] ${cardFocusRingStyles} ${
                repo.licensePolicy === 'copyleft'
                  ? 'bg-warning/15 border-warning/40 text-warning'
                  : 'bg-success/10 border-success/40 text-success'
              }`}
            >
              {repo.licenseSpdx}
            </span>
          </Tooltip>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {repo.fetchStatus === 'loading' ? (
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-surface-muted border border-outline">
            <Spinner size="xs" tone="secondary" label="Analyzing stack & modules…" showLabel />
          </div>
        ) : repo.isRateLimited ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={openGitHubModal}
              className={`nodrag nopan inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-muted border border-warning/50 font-mono text-mono-sm text-warning hover:bg-surface-elevated transition-colors ${cardFocusRingStyles}`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                key
              </span>
              <span>Rate limited — Connect GitHub</span>
            </button>
            <button
              type="button"
              onClick={() => void retryRepoFetch(repo.id)}
              className={`nodrag nopan inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-elevated border border-outline font-mono text-mono-sm text-on-surface hover:border-outline-strong transition-colors ${cardFocusRingStyles}`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                refresh
              </span>
              <span>Retry</span>
            </button>
          </div>
        ) : repo.fetchStatus === 'error' ? (
          <div className="w-full flex flex-col gap-1.5">
            <Alert
              tone="error"
              className="px-2 py-1.5 rounded-sm"
              icon={
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  error
                </span>
              }
            >
              <span className="line-clamp-2">
                {repo.fetchError || repo.statusNotice || 'GitHub fetch failed'}
              </span>
            </Alert>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void retryRepoFetch(repo.id)}
                className={`nodrag nopan inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-elevated border border-error/50 font-mono text-mono-sm text-on-surface hover:border-error transition-colors ${cardFocusRingStyles}`}
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  refresh
                </span>
                <span>Retry</span>
              </button>
              {!githubToken && (
                <button
                  type="button"
                  onClick={openGitHubModal}
                  className={`nodrag nopan inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-secondary hover:border-secondary/60 transition-colors ${cardFocusRingStyles}`}
                >
                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                    key
                  </span>
                  <span>Connect GitHub</span>
                </button>
              )}
            </div>
          </div>
        ) : visibleComponents.length === 0 ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface-muted">
            {repo.statusNotice || 'No UI components found'}
          </span>
        ) : (
          <>
            {visibleComponents.map((comp) => (
              <button
                key={comp.id}
                type="button"
                aria-pressed={comp.selected}
                onClick={() => toggleComponentSelection(repo.id, comp.id)}
                className={`nodrag nopan inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border font-mono text-mono-sm transition-colors duration-state-change ease-state-change ${cardFocusRingStyles} ${
                  comp.selected
                    ? pillActiveClass
                    : 'bg-surface-muted border-outline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  {comp.selected ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span className="truncate max-w-[110px]">{comp.name}</span>
              </button>
            ))}
            {realComponents.length > 4 && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface-muted">
                +{realComponents.length - 4}
              </span>
            )}
          </>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className={`!w-3 !h-3 !rounded-full !border-2 !border-background ${
          isPrimary ? '!bg-primary' : '!bg-secondary'
        }`}
      />
    </article>
  );
}
