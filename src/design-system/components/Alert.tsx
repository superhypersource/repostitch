/**
 * Alert Primitive
 * Inline status and error feedback surface with accessible live-region roles.
 * Open Design Principle: High-contrast semantic tones, optional title, actions, and dismiss slot.
 */

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Semantic color tone */
  tone?: AlertTone;
  /** Optional alert heading */
  title?: ReactNode;
  /** Optional leading icon */
  icon?: ReactNode;
  /** Optional recovery or follow-up action slot */
  action?: ReactNode;
  /** Optional dismiss handler; renders a close button when provided */
  onDismiss?: () => void;
  /** Accessible label for the dismiss button */
  dismissLabel?: string;
  /** Override ARIA role (defaults to "alert" for error/warning, "status" for info/success) */
  role?: 'alert' | 'status';
  /** Main message content */
  children?: ReactNode;
}

const toneStyles: Record<AlertTone, { container: string; title: string; icon: string }> = {
  info: {
    container: 'bg-secondary/10 border-secondary/40 text-on-surface',
    title: 'text-secondary',
    icon: 'text-secondary',
  },
  success: {
    container: 'bg-success/10 border-success/40 text-on-surface',
    title: 'text-success',
    icon: 'text-success',
  },
  warning: {
    container: 'bg-warning/10 border-warning/40 text-on-surface',
    title: 'text-warning',
    icon: 'text-warning',
  },
  error: {
    container: 'bg-error/10 border-error/40 text-on-surface',
    title: 'text-error',
    icon: 'text-error',
  },
};

export const Alert = forwardRef<HTMLDivElement, AlertProps>(
  (
    {
      tone = 'info',
      title,
      icon,
      action,
      onDismiss,
      dismissLabel = 'Dismiss alert',
      role,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const resolvedRole = role ?? (tone === 'error' || tone === 'warning' ? 'alert' : 'status');
    const styles = toneStyles[tone];

    return (
      <div
        ref={ref}
        role={resolvedRole}
        aria-live={resolvedRole === 'alert' ? 'assertive' : 'polite'}
        className={cn(
          'flex items-start gap-2.5 px-3 py-2.5 rounded border text-body-md transition-colors duration-state-change ease-state-change',
          styles.container,
          className
        )}
        {...props}
      >
        {icon && (
          <span className={cn('shrink-0 mt-0.5', styles.icon)} aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          {title && (
            <div className={cn('font-label text-label-md font-semibold', styles.title)}>
              {title}
            </div>
          )}
          {children && (
            <div className="text-mono-sm font-mono text-on-surface break-words">
              {children}
            </div>
          )}
          {action && <div className="flex flex-wrap items-center gap-2 pt-1">{action}</div>}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel}
            className="shrink-0 w-6 h-6 rounded-sm inline-flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    );
  }
);

Alert.displayName = 'Alert';
