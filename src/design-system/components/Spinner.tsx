/**
 * Spinner Primitive
 * Accessible loading indicator with fixed size variants to prevent layout shift.
 * Open Design Principle: Always announces loading state to assistive technologies.
 */

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg';
export type SpinnerTone = 'primary' | 'secondary' | 'muted' | 'current';

export interface SpinnerProps extends HTMLAttributes<HTMLSpanElement> {
  /** Fixed size variant */
  size?: SpinnerSize;
  /** Semantic color tone */
  tone?: SpinnerTone;
  /** Accessible status label */
  label?: string;
  /** Whether to display the label visually alongside the spinner */
  showLabel?: boolean;
}

const sizeStyles: Record<SpinnerSize, string> = {
  xs: 'w-3 h-3 border-[1.5px]',
  sm: 'w-4 h-4 border-2',
  md: 'w-6 h-6 border-2',
  lg: 'w-8 h-8 border-2',
};

const toneStyles: Record<SpinnerTone, string> = {
  primary: 'border-primary/30 border-t-primary',
  secondary: 'border-secondary/30 border-t-secondary',
  muted: 'border-outline-strong border-t-on-surface-muted',
  current: 'border-current/30 border-t-current',
};

export const Spinner = forwardRef<HTMLSpanElement, SpinnerProps>(
  (
    {
      size = 'md',
      tone = 'primary',
      label = 'Loading…',
      showLabel = false,
      className = '',
      ...props
    },
    ref
  ) => {
    return (
      <span
        ref={ref}
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex items-center gap-2 shrink-0',
          className
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-block rounded-full animate-spin shrink-0',
            sizeStyles[size],
            toneStyles[tone]
          )}
        />
        {showLabel ? (
          <span className="font-mono text-mono-sm text-on-surface-muted">{label}</span>
        ) : (
          <span className="sr-only">{label}</span>
        )}
      </span>
    );
  }
);

Spinner.displayName = 'Spinner';
