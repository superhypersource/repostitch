/**
 * EmptyState Primitive
 * Structured zero-data state with icon, title, description, and optional action slots.
 * Open Design Principle: Actionable, scannable empty panels with consistent spacing.
 */

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type EmptyStateSize = 'sm' | 'md' | 'lg';

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Optional decorative icon */
  icon?: ReactNode;
  /** Primary empty-state heading */
  title: ReactNode;
  /** Supporting explanation */
  description?: ReactNode;
  /** Primary CTA slot */
  action?: ReactNode;
  /** Optional secondary CTA slot */
  secondaryAction?: ReactNode;
  /** Padding and typography scale */
  size?: EmptyStateSize;
}

const sizeStyles: Record<EmptyStateSize, { container: string; title: string }> = {
  sm: {
    container: 'p-4 gap-2',
    title: 'text-label-lg',
  },
  md: {
    container: 'p-6 gap-3',
    title: 'text-title-md',
  },
  lg: {
    container: 'p-8 gap-4',
    title: 'text-headline-md',
  },
};

export const EmptyState = forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      icon,
      title,
      description,
      action,
      secondaryAction,
      size = 'md',
      className = '',
      ...props
    },
    ref
  ) => {
    const styles = sizeStyles[size];

    return (
      <div
        ref={ref}
        className={cn(
          'flex flex-col items-center justify-center text-center rounded-md border border-dashed border-outline-strong bg-surface/60',
          styles.container,
          className
        )}
        {...props}
      >
        {icon && (
          <div
            className="w-10 h-10 rounded-md bg-surface-elevated border border-outline flex items-center justify-center text-on-surface-muted"
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="flex flex-col gap-1 max-w-md">
          <h3 className={cn('font-headline text-on-surface', styles.title)}>{title}</h3>
          {description && (
            <p className="font-body text-body-md text-on-surface-muted">{description}</p>
          )}
        </div>
        {(action || secondaryAction) && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {action}
            {secondaryAction}
          </div>
        )}
      </div>
    );
  }
);

EmptyState.displayName = 'EmptyState';
