/**
 * Checkbox Component
 * Token-styled checkbox with explicit label association, field-bound error, and merged aria-describedby.
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import { cn } from '../../lib/cn';
import { mergeDescribedBy, resolveFieldIds } from '../formContract';
import { FieldError } from './FieldError';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Visible label content (text or rich nodes such as policy links) */
  label: ReactNode;
  /** Optional helper text below the checkbox */
  hint?: string;
  /** Validation error message bound directly to this checkbox */
  error?: string;
  /** Additional class for the outer wrapper */
  wrapperClassName?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  (
    {
      label,
      hint,
      error,
      className = '',
      wrapperClassName = '',
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const { controlId, hintId, errorId } = resolveFieldIds(id ?? generatedId);
    const describedBy = mergeDescribedBy(
      ariaDescribedBy,
      error ? errorId : undefined,
      hint ? hintId : undefined
    );

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        <label
          htmlFor={controlId}
          className="flex items-start gap-2.5 text-body-md text-on-surface-muted cursor-pointer"
        >
          <input
            ref={ref}
            id={controlId}
            type="checkbox"
            aria-invalid={error ? true : ariaInvalid}
            aria-describedby={describedBy}
            className={cn(
              'mt-1 w-4 h-4 rounded bg-surface text-primary transition-colors focus:ring-2 focus:ring-offset-0',
              error
                ? 'border-error ring-2 ring-error/25 focus:ring-error/40'
                : 'border-outline focus:ring-primary/40',
              className
            )}
            {...props}
          />
          <span>{label}</span>
        </label>
        {hint && (
          <p id={hintId} className="font-label text-label-md text-on-surface-muted pl-6">
            {hint}
          </p>
        )}
        <FieldError id={errorId} message={error} className="pl-6" />
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';
