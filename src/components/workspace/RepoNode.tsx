import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { RepoItem } from '../../types/repostitch';
import { useStitchStore } from '../../store/useStitchStore';
import { Badge, Button, cardFocusRingStyles, Icon, IconButton } from '../../design-system';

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
    ? 'bg-primary-soft border-primary/50 text-on-primary-soft hover:bg-primary-soft'
    : 'bg-secondary-soft border-secondary/50 text-on-secondary-soft hover:bg-secondary-soft';

  const realComponents = repo.components.filter((c) => !c.isPlaceholder);
  const visibleComponents = realComponents.slice(0, 4);

  return (
    <article
      className={`min-w-[248px] max-w-[272px] p-3 rounded-md bg-surface/95 border ${borderClass} ${glowShadow} flex flex-col gap-2 relative transition-colors duration-state-change ease-state-change cursor-grab active:cursor-grabbing`}
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 flex-1 font-mono text-mono-md text-on-surface">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openInspector(repo.id)}
            aria-label={`Inspect ${repo.slug} components`}
            title={`Inspect ${repo.slug} components`}
            startIcon={<span className={`w-2 h-2 rounded-full ${dotBg} shrink-0`} aria-hidden="true" />}
            className={`nodrag nopan w-full justify-start gap-1.5 min-w-0 rounded-sm px-1 -mx-1 py-0.5 font-mono text-mono-md text-on-surface text-left hover:bg-surface-elevated hover:text-on-background ${cardFocusRingStyles}`}
          >
            {repo.slug}
          </Button>
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          {repo.fetchStatus === 'loading' && (
            <span className="font-mono text-mono-sm text-secondary animate-pulse">sync</span>
          )}
          <span className="font-mono text-[11px] text-on-surface-muted">{repo.versionLabel}</span>
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Remove ${repo.slug} from canvas`}
            title={`Remove ${repo.slug}`}
            onClick={() => removeRepoFromCanvas(repo.id)}
            className={`nodrag nopan w-5 h-5 rounded-sm text-on-surface-muted hover:text-error ${cardFocusRingStyles}`}
          >
            <Icon name="x" className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </header>

      <div className="flex items-center gap-1.5 flex-wrap">
        <Badge variant="outline" tone="secondary" className="rounded-sm px-1.5 py-0 text-[10px]">
          {repo.framework}
        </Badge>
        <Badge variant="numeric" className="rounded-sm px-1.5 py-0 text-[10px] text-on-surface-muted">
          {repo.architectureLayer}
        </Badge>
        {repo.licensePolicy === 'unlicensed' && repo.fetchStatus === 'live' ? (
          <Badge
            variant="soft"
            tone="warning"
            title="No permissive OSS license detected — verify before copying source"
            className="rounded-sm px-1.5 py-0 text-[10px]"
          >
            No License
          </Badge>
        ) : repo.licenseSpdx ? (
          <Badge
            variant="soft"
            tone={repo.licensePolicy === 'copyleft' ? 'warning' : 'success'}
            title={`License: ${repo.licenseSpdx}`}
            className="rounded-sm px-1.5 py-0 text-[10px]"
          >
            {repo.licenseSpdx}
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {repo.fetchStatus === 'loading' ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-secondary animate-pulse">
            Analyzing stack &amp; modules...
          </span>
        ) : repo.isRateLimited ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              startIcon={<Icon name="key" className="w-3 h-3" />}
              onClick={openGitHubModal}
              className={`nodrag nopan px-2 py-0.5 rounded-sm bg-surface-muted border-warning/50 font-mono text-mono-sm text-warning hover:border-warning ${cardFocusRingStyles}`}
            >
              Rate limited — Connect GitHub
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              startIcon={<Icon name="refresh" className="w-3 h-3" />}
              onClick={() => void retryRepoFetch(repo.id)}
              className={`nodrag nopan px-2 py-0.5 rounded-sm bg-surface-elevated border-outline font-mono text-mono-sm text-on-surface hover:border-outline-strong ${cardFocusRingStyles}`}
            >
              Retry
            </Button>
          </div>
        ) : repo.fetchStatus === 'error' ? (
          <div className="w-full flex flex-col gap-1.5">
            <span
              title={repo.fetchError || repo.statusNotice || 'GitHub fetch failed'}
              className="inline-flex items-start gap-1 px-2 py-1 rounded-sm bg-error/10 border border-error/40 font-mono text-mono-sm text-error break-words"
            >
              <Icon name="alertCircle" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="line-clamp-2">
                {repo.fetchError || repo.statusNotice || 'GitHub fetch failed'}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                startIcon={<Icon name="refresh" className="w-3 h-3" />}
                onClick={() => void retryRepoFetch(repo.id)}
                className={`nodrag nopan px-2 py-0.5 rounded-sm bg-surface-elevated border-error/50 font-mono text-mono-sm text-on-surface hover:border-error ${cardFocusRingStyles}`}
              >
                Retry
              </Button>
              {!githubToken && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  startIcon={<Icon name="key" className="w-3 h-3" />}
                  onClick={openGitHubModal}
                  className={`nodrag nopan px-2 py-0.5 rounded-sm bg-surface-muted border-outline font-mono text-mono-sm text-secondary hover:border-secondary/60 ${cardFocusRingStyles}`}
                >
                  Connect GitHub
                </Button>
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
              <Button
                key={comp.id}
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={comp.selected}
                startIcon={
                  <Icon
                    name={comp.selected ? 'checkSquare' : 'square'}
                    className="w-3 h-3"
                  />
                }
                onClick={() => toggleComponentSelection(repo.id, comp.id)}
                className={`nodrag nopan px-2 py-0.5 rounded-sm font-mono text-mono-sm max-w-[140px] ${cardFocusRingStyles} ${
                  comp.selected
                    ? pillActiveClass
                    : 'bg-surface-muted border-outline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {comp.name}
              </Button>
            ))}
            {realComponents.length > 4 && (
              <Badge variant="numeric" className="rounded-sm px-1.5 py-0.5 text-on-surface-muted">
                +{realComponents.length - 4}
              </Badge>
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
