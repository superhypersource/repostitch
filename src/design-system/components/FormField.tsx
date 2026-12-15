/**
 * FormField Component
 * Composable wrapper associating a visible label, helper hint, and FieldError
 * with any form control via deterministic IDs (WCAG 2.2 SC 1.3.1, SC 3.3.1, SC 3.3.2).
 */

import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { FieldError } from './FieldError';

export interface FormFieldProps {
  /** ID of the associated form control */
  htmlFor: string;
  /** Optional visible label */
  label?: ReactNode;
  /** Optional right-aligned label metadata or status badge */
  labelEnd?: ReactNode;
  /** Helper text shown below the control */
  hint?: ReactNode;
  /** Deterministic ID for the helper text */
  hintId?: string;
  /** Validation error message */
  error?: ReactNode;
  /** Deterministic ID for the validation error */
  errorId?: string;
  /** Additional classes for the field container */
  className?: string;
  /** The form control element */
  children: ReactNode;
}

export function FormField({
  htmlFor,
  label,
  labelEnd,
  hint,
  hintId,
  error,
  errorId,
  className = '',
  children,
}: FormFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {(label || labelEnd) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label htmlFor={htmlFor} className="font-label text-label-md text-on-surface-muted">
              {label}
            </label>
          ) : (
            <span />
          )}
          {labelEnd}
        </div>
      )}
      {children}
      {hint && (
        <p id={hintId} className="font-label text-label-md text-on-surface-muted">
          {hint}
        </p>
      )}
      <FieldError id={errorId} message={error} />
    </div>
  );
}
