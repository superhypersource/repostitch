/**
 * Badge Component
 * Status badges and numeric counts.
 * Open Design Principle: Small, documented, accessible via roles.
 */

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type BadgeVariant = 'numeric' | 'dot' | 'soft' | 'outline';
export type BadgeTone = 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** Visual variant */
  variant?: BadgeVariant;
  /** Color tone */
  tone?: BadgeTone;
  /** Icon displayed before content */
  icon?: ReactNode;
  /** Content */
  children?: ReactNode;
  /** Whether to show a pulsing dot (for dot variant) */
  pulse?: boolean;
  className?: string;
}

const toneStyles: Record<BadgeTone, { soft: string; dot: string; text: string }> = {
  primary: {
    soft: 'bg-primary-soft text-on-primary-soft border-primary/40',
    dot: 'bg-primary',
    text: 'text-primary',
  },
  secondary: {
    soft: 'bg-secondary-soft text-on-secondary-soft border-secondary/40',
    dot: 'bg-secondary',
    text: 'text-secondary',
  },
  success: {
    soft: 'bg-success/10 text-success border-success/40',
    dot: 'bg-success',
    text: 'text-success',
  },
  warning: {
    soft: 'bg-warning/10 text-warning border-warning/40',
    dot: 'bg-warning',
    text: 'text-warning',
  },
  error: { soft: 'bg-error/10 text-error border-error/40', dot: 'bg-error', text: 'text-error' },
  neutral: {
    soft: 'bg-surface text-on-surface border-outline',
    dot: 'bg-on-surface-muted',
    text: 'text-on-surface-muted',
  },
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  (
    {
      variant = 'numeric',
      tone = 'neutral',
      icon,
      children,
      pulse = false,
      className = '',
      ...props
    },
    ref,
  ) => {
    const tones = toneStyles[tone];

    if (variant === 'dot') {
      return (
        <span
          ref={ref}
          role="status"
          aria-label={typeof children === 'string' ? children : undefined}
          className={cn(
            'inline-block w-2 h-2 rounded-full',
            tones.dot,
            tone === 'secondary' && 'shadow-[0_0_8px_rgba(6,182,212,0.8)]',
            pulse && 'animate-pulse',
            className,
          )}
          {...props}
        >
          {!children ? null : <span className="sr-only">{children}</span>}
        </span>
      );
    }

    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-mono text-mono-sm tabular-nums',
          variant === 'soft' && tones.soft,
          variant === 'numeric' && 'bg-surface border-outline text-on-surface',
          variant === 'outline' && cn('bg-transparent border-outline-strong', tones.text),
          className,
        )}
        {...props}
      >
        {icon && (
          <span className="shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        {children}
      </span>
    );
  },
);

Badge.displayName = 'Badge';

/**
 * StatusDot - Standalone status indicator
 */
export interface StatusDotProps {
  tone?: BadgeTone;
  pulse?: boolean;
  label?: string;
  className?: string;
}

export function StatusDot({
  tone = 'secondary',
  pulse = false,
  label,
  className = '',
}: StatusDotProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block w-2 h-2 rounded-full',
        toneStyles[tone].dot,
        tone === 'secondary' && 'shadow-[0_0_8px_rgba(6,182,212,0.8)]',
        pulse && 'animate-pulse',
        className,
      )}
    />
  );
}
