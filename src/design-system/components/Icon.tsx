/**
 * Icon Primitive
 * Renders Material Symbols ligatures with accessible defaults.
 * Decorative icons are hidden from assistive technologies (aria-hidden="true");
 * semantic icons expose role="img" and aria-label.
 */

import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface IconProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Material Symbols ligature name (e.g., "close", "visibility", "folder_zip") */
  name: string;
  /** Optional accessible label; when provided, exposes role="img" and aria-label instead of aria-hidden */
  label?: string;
  /** Additional CSS classes (e.g., text-[17px], text-secondary) */
  className?: string;
}

export const Icon = forwardRef<HTMLSpanElement, IconProps>(
  ({ name, label, className = '', ...props }, ref) => {
    const isSemantic = Boolean(label && label.trim().length > 0);

    return (
      <span
        ref={ref}
        className={cn('material-symbols-outlined', className)}
        aria-hidden={isSemantic ? undefined : true}
        role={isSemantic ? 'img' : undefined}
        aria-label={isSemantic ? label : undefined}
        {...props}
      >
        {name}
      </span>
    );
  }
);

Icon.displayName = 'Icon';
