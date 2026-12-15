/**
 * Skeleton Primitive
 * Dimension-reserving loading placeholder to prevent cumulative layout shift (CLS).
 * Open Design Principle: Explicit size presets and decorative aria-hidden semantics.
 */

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type SkeletonVariant = 'rect' | 'text' | 'circle';
export type SkeletonSize = 'sm' | 'md' | 'lg';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Visual shape */
  variant?: SkeletonVariant;
  /** Size preset */
  size?: SkeletonSize;
  /** Number of stacked lines (for text variant) */
  lines?: number;
}

const rectSizeStyles: Record<SkeletonSize, string> = {
  sm: 'h-8 w-full rounded-sm',
  md: 'h-16 w-full rounded',
  lg: 'h-28 w-full rounded-md',
};

const textSizeStyles: Record<SkeletonSize, string> = {
  sm: 'h-3 rounded-sm',
  md: 'h-4 rounded-sm',
  lg: 'h-5 rounded-sm',
};

const circleSizeStyles: Record<SkeletonSize, string> = {
  sm: 'w-6 h-6 rounded-full',
  md: 'w-10 h-10 rounded-full',
  lg: 'w-14 h-14 rounded-full',
};

export const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(
  (
    {
      variant = 'rect',
      size = 'md',
      lines = 1,
      className = '',
      ...props
    },
    ref
  ) => {
    if (variant === 'text' && lines > 1) {
      return (
        <div
          ref={ref}
          aria-hidden="true"
          className={cn('flex flex-col gap-2 w-full', className)}
          {...props}
        >
          {Array.from({ length: lines }, (_, index) => (
            <span
              key={index}
              className={cn(
                'block animate-pulse bg-surface-elevated border border-outline/40',
                textSizeStyles[size],
                index === lines - 1 ? 'w-3/4' : 'w-full'
              )}
            />
          ))}
        </div>
      );
    }

    const shapeClass =
      variant === 'circle'
        ? circleSizeStyles[size]
        : variant === 'text'
          ? cn('w-full', textSizeStyles[size])
          : rectSizeStyles[size];

    return (
      <div
        ref={ref}
        aria-hidden="true"
        className={cn(
          'animate-pulse bg-surface-elevated border border-outline/40 shrink-0',
          shapeClass,
          className
        )}
        {...props}
      />
    );
  }
);

Skeleton.displayName = 'Skeleton';
