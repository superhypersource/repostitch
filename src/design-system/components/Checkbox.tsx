/**
 * Checkbox Primitive
 * Accessible checkbox following the Input label, hint, error, aria-invalid, and aria-describedby contract.
 * Open Design Principle: Native checkbox semantics with semantic tokens and visible focus rings.
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import { cn } from '../../lib/cn';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Visible label next to the checkbox */
  label?: ReactNode;
  /** Helper text below the label */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Additional class for the wrapper */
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
      disabled,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const checkboxId = id ?? generatedId;
    const hintId = `${checkboxId}-hint`;
    const errorId = `${checkboxId}-error`;
    const describedBy = error ? errorId : hint ? hintId : ariaDescribedBy;

    return (
      <div className={cn('flex flex-col gap-1', wrapperClassName)}>
        <div className="flex items-start gap-2.5">
          <input
            ref={ref}
            id={checkboxId}
            type="checkbox"
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0 rounded-sm border bg-background/70 text-primary accent-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed',
              error
                ? 'border-error focus-visible:ring-error/60'
                : 'border-outline-strong focus-visible:ring-primary',
              className
            )}
            {...props}
          />
          {label && (
            <label
              htmlFor={checkboxId}
              className={cn(
                'font-label text-label-md text-on-surface select-none',
                disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              )}
            >
              {label}
            </label>
          )}
        </div>
        {error ? (
          <p id={errorId} className="font-label text-label-md text-error pl-6">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="font-label text-label-md text-on-surface-muted pl-6">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';
