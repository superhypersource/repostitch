/**
 * Toast Primitive
 * Transient elevated notification surface with tone, action, and dismiss support.
 * Open Design Principle: Non-blocking live announcements with accessible controls.
 */

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { AlertTone } from './Alert';

export type ToastTone = AlertTone;

export interface ToastProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Semantic color tone */
  tone?: ToastTone;
  /** Toast heading */
  title?: ReactNode;
  /** Optional supporting message */
  description?: ReactNode;
  /** Optional body content (alternative to description) */
  children?: ReactNode;
  /** Optional action slot (e.g. Undo button) */
  action?: ReactNode;
  /** Called when the dismiss button is clicked */
  onDismiss?: () => void;
  /** Accessible label for the dismiss button */
  dismissLabel?: string;
  /** Controls visibility (defaults to true) */
  open?: boolean;
  /** Override ARIA role (defaults to "alert" for error/warning, "status" for info/success) */
  role?: 'alert' | 'status';
}

const toneAccentStyles: Record<ToastTone, { border: string; indicator: string; title: string }> = {
  info: {
    border: 'border-secondary/50',
    indicator: 'bg-secondary',
    title: 'text-secondary',
  },
  success: {
    border: 'border-success/50',
    indicator: 'bg-success',
    title: 'text-success',
  },
  warning: {
    border: 'border-warning/50',
    indicator: 'bg-warning',
    title: 'text-warning',
  },
  error: {
    border: 'border-error/50',
    indicator: 'bg-error',
    title: 'text-error',
  },
};

export const Toast = forwardRef<HTMLDivElement, ToastProps>(
  (
    {
      tone = 'info',
      title,
      description,
      children,
      action,
      onDismiss,
      dismissLabel = 'Dismiss notification',
      open = true,
      role,
      className = '',
      ...props
    },
    ref
  ) => {
    if (!open) return null;

    const resolvedRole = role ?? (tone === 'error' || tone === 'warning' ? 'alert' : 'status');
    const accent = toneAccentStyles[tone];
    const body = description ?? children;

    return (
      <div
        ref={ref}
        role={resolvedRole}
        aria-live={resolvedRole === 'alert' ? 'assertive' : 'polite'}
        aria-atomic="true"
        className={cn(
          'relative z-[var(--shs-z-index-toast,70)] flex items-start gap-3 w-full max-w-sm px-3.5 py-3 rounded-md bg-surface-elevated border shadow-lg text-on-surface',
          accent.border,
          className
        )}
        {...props}
      >
        <span
          className={cn('w-2 h-2 rounded-full shrink-0 mt-1.5', accent.indicator)}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          {title && (
            <div className={cn('font-label text-label-md font-semibold', accent.title)}>
              {title}
            </div>
          )}
          {body && (
            <div className="text-body-md text-on-surface-muted break-words">
              {body}
            </div>
          )}
          {action && <div className="flex items-center gap-2 pt-1.5">{action}</div>}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel}
            className="shrink-0 w-6 h-6 rounded-sm inline-flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background"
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

Toast.displayName = 'Toast';
