import type { GitHubRecoveryNotice } from '../../store/useStitchStore';

export interface GitHubRecoveryBannerProps {
  notice: GitHubRecoveryNotice;
  onRetry: () => void;
  onReconnect: () => void;
  onDismiss: () => void;
  compact?: boolean;
}

export function GitHubRecoveryBanner({
  notice,
  onRetry,
  onReconnect,
  onDismiss,
  compact = false,
}: GitHubRecoveryBannerProps) {
  return (
    <div
      role="alert"
      className={`border-b border-warning/40 bg-warning/10 flex flex-wrap items-center justify-between gap-2.5 ${
        compact ? 'px-4 py-2.5' : 'px-gutter-md py-2'
      }`}
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        <span
          className="material-symbols-outlined text-[18px] text-warning shrink-0 mt-0.5"
          aria-hidden="true"
        >
          warning
        </span>
        <div className="min-w-0">
          <span className="font-label text-label-md text-on-surface mr-2">{notice.title}</span>
          <span className="text-body-sm text-on-surface-muted">{notice.message}</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {notice.canRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-2.5 py-1 rounded bg-surface text-on-surface border border-outline-strong font-label text-label-md hover:border-secondary transition-colors"
          >
            Retry
          </button>
        )}
        {notice.canReconnect && (
          <button
            type="button"
            onClick={onReconnect}
            className="px-2.5 py-1 rounded bg-primary text-on-primary font-label text-label-md hover:bg-on-primary-soft transition-colors"
          >
            Reconnect GitHub
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss GitHub notice"
          className="inline-flex items-center justify-center w-7 h-7 rounded text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            close
          </span>
        </button>
      </div>
    </div>
  );
}
