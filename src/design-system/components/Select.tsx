/**
 * Select Component
 * Token-styled native <select> with programmatic label, hint, error, and merged aria-describedby.
 */

import { forwardRef, type SelectHTMLAttributes, useId } from 'react';
import { cn } from '../../lib/cn';
import { mergeDescribedBy, resolveFieldIds } from '../formContract';
import { FormField } from './FormField';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Optional visible label */
  label?: string;
  /** Helper text below select */
  hint?: string;
  /** Validation error message */
  error?: string;
  /** Visual size of the control */
  controlSize?: 'sm' | 'md';
  /** Additional class for the outer field wrapper */
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      controlSize = 'md',
      className = '',
      wrapperClassName = '',
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      children,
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

    const sizeStyles = {
      sm: 'px-2 py-1 pr-8 text-mono-sm',
      md: 'px-3 py-2 pr-9 text-body-md',
    };

    return (
      <FormField
        htmlFor={controlId}
        label={label}
        hint={hint}
        hintId={hintId}
        error={error}
        errorId={errorId}
        className={wrapperClassName}
      >
        <div className="relative flex items-center">
          <select
            ref={ref}
            id={controlId}
            aria-invalid={error ? true : ariaInvalid}
            aria-describedby={describedBy}
            className={cn(
              'w-full appearance-none rounded bg-background/70 border text-on-surface transition-colors focus:outline-none focus:ring-2 focus:ring-offset-0',
              error
                ? 'border-error ring-2 ring-error/25 focus:border-error focus:ring-error/40'
                : 'border-outline focus:border-outline-strong focus:ring-primary/30',
              sizeStyles[controlSize],
              className
            )}
            {...props}
          >
            {children}
          </select>
          <svg
            className="w-4 h-4 text-on-surface-muted pointer-events-none absolute right-2.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </div>
      </FormField>
    );
  }
);

Select.displayName = 'Select';
