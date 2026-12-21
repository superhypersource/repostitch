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
      'aria-pressed': ariaPressed,
      'aria-label': ariaLabel,
      ...props
    },
    ref
  ) => {
    const isFilter = variant === 'filter';
    const resolvedAriaPressed = ariaPressed ?? (isFilter ? Boolean(active) : undefined);

    const content = (
      <>
        {variant === 'repo' && dot !== 'none' && (
          <span className={cn('w-2 h-2 rounded-full shrink-0', dotStyles[dot])} aria-hidden="true" />
        )}
        {icon && (
          <span className="shrink-0" aria-hidden="true">
            {icon}
          </span>
        )}
        <span>{children}</span>
      </>
    );

    const buttonPaddingClass =
      variant === 'repo'
        ? onRemove
          ? 'pl-2.5 pr-1 py-1 rounded'
          : 'pl-2.5 pr-1.5 py-1 rounded'
        : isFilter
          ? onRemove
            ? 'pl-2.5 pr-1 py-1 rounded-full'
            : 'px-2.5 py-1 rounded-full'
          : onRemove
            ? 'pl-2 pr-1 py-1 rounded-full'
            : 'px-2 py-1 rounded-full';

    return (
      <span
        ref={ref}
        aria-label={!onClick ? ariaLabel : undefined}
        className={cn(
          'inline-flex items-center min-h-[24px] font-mono text-mono-sm transition-colors duration-[150ms] ease-out',
          onClick ? (onRemove ? 'gap-1 pr-1' : '') : 'gap-2',
          variant === 'repo' &&
            cn(
              'rounded bg-surface-elevated text-on-surface border border-outline-strong',
              !onClick && 'pl-2.5 pr-1.5 py-1'
            ),
          isFilter && cn('rounded-full border', !onClick && 'px-2.5 py-1'),
          variant === 'action' &&
            cn(
              'rounded-full bg-surface border border-outline text-on-surface-muted hover:text-on-surface hover:border-secondary',
              !onClick && 'min-h-[24px] px-2 py-1'
            ),
          isFilter && active
            ? 'bg-primary-soft border-primary text-on-primary-soft shadow-[0_0_14px_rgba(139,92,246,0.28)]'
            : isFilter
              ? 'bg-background/60 border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-strong'
              : '',
          className
        )}
        {...props}
      >
        {onClick ? (
          <button
            type="button"
            onClick={(e) => onClick(e as unknown as MouseEvent<HTMLSpanElement>)}
            aria-pressed={resolvedAriaPressed}
            aria-label={ariaLabel}
            className={cn(
              'inline-flex items-center gap-2 min-h-[24px] min-w-[24px] cursor-pointer text-inherit transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              buttonPaddingClass
            )}
          >
            {content}
          </button>
        ) : (
          content
        )}
        {onRemove && (
          <button
            type="button"
            aria-label={removeLabel}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="inline-flex items-center justify-center w-6 h-6 rounded-sm text-on-surface-muted hover:text-on-surface hover:bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </span>
    );
  }
);

Chip.displayName = 'Chip';
