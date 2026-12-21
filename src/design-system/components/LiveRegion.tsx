/**
 * LiveRegion Primitive
 * Mounted status container that announces asynchronous updates to assistive technology
 * without moving keyboard focus (WCAG 2.2 SC 4.1.3).
 */

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type LiveRegionPoliteness = 'polite' | 'assertive' | 'off';

export interface LiveRegionProps extends HTMLAttributes<HTMLDivElement> {
  /** Live region politeness setting (defaults to 'polite') */
  politeness?: LiveRegionPoliteness;
  /** Whether assistive technologies should announce the entire region on updates */
  atomic?: boolean;
  /** Render visually hidden while remaining accessible to screen readers */
  visuallyHidden?: boolean;
  children?: ReactNode;
  className?: string;
}

export const LiveRegion = forwardRef<HTMLDivElement, LiveRegionProps>(
  (
    {
      politeness = 'polite',
      atomic = true,
      visuallyHidden = false,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        role="status"
        aria-live={politeness}
        aria-atomic={atomic}
        className={cn(visuallyHidden && 'sr-only', className)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

LiveRegion.displayName = 'LiveRegion';
