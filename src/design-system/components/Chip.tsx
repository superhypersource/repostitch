/**
 * Chip Component
 * Repo chips, filter chips, and removable tags.
 * Open Design Principle: Keyboard accessible removal, clear labels.
 */

import { forwardRef, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type ChipVariant = 'repo' | 'filter' | 'action';

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  /** Visual variant */
  variant?: ChipVariant;
  /** Dot accent color */
  dot?: 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'none';
  /** Whether the chip is currently selected/active */
  active?: boolean;
  /** Optional icon */
  icon?: ReactNode;
  /** Callback when remove button is clicked */
  onRemove?: () => void;
  /** Accessible label for the remove action */
  removeLabel?: string;
  children: ReactNode;
  className?: string;
}

const dotStyles = {
  primary: 'bg-primary',
  secondary: 'bg-secondary',
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-error',
  none: 'hidden',
};

export const Chip = forwardRef<HTMLSpanElement, ChipProps>(
  (
    {
      variant = 'repo',
      dot = 'primary',
      active = false,
      icon,
      onRemove,
      removeLabel = 'Remove',
      children,
      className = '',
      onClick,
      ...props
    },
    ref,
  ) => {
    const isFilter = variant === 'filter';
    const chipClassName = cn(
      'inline-flex items-center gap-2 font-mono text-mono-sm transition-colors duration-[150ms] ease-out',
      onClick &&
        'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
      variant === 'repo' &&
        'pl-2.5 pr-1.5 py-1 rounded bg-surface-elevated text-on-surface border border-outline-strong',
      isFilter && 'px-2.5 py-1 rounded-full border',
      variant === 'action' &&
        'px-2 py-0.5 rounded-full bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-secondary',
      isFilter && active
        ? 'bg-primary-soft border-primary text-on-primary-soft shadow-[0_0_14px_rgba(139,92,246,0.28)]'
        : isFilter
          ? 'bg-background/60 border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
          : '',
      className,
    );

    const content = (
      <>
        {variant === 'repo' && dot !== 'none' && (
          <span
            className={cn('w-2 h-2 rounded-full shrink-0', dotStyles[dot])}
            aria-hidden="true"
          />
        )}
        {icon && (
          <span className="shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        <span>{children}</span>
        {onRemove && (
          <button
            type="button"
            aria-label={removeLabel}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="inline-flex items-center justify-center w-5 h-5 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg
              className="w-3 h-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </>
    );

    if (onClick) {
      return (
        // biome-ignore lint/a11y/useSemanticElements: Chip can contain a nested remove button and preserves role="button" contract
        <span
          ref={ref}
          onClick={onClick}
          role="button"
          aria-pressed={isFilter ? Boolean(active) : undefined}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick(e as unknown as MouseEvent<HTMLSpanElement>);
            }
          }}
          className={chipClassName}
          {...props}
        >
          {content}
        </span>
      );
    }

    return (
      <span ref={ref} className={chipClassName} {...props}>
        {content}
      </span>
    );
  },
);

Chip.displayName = 'Chip';
