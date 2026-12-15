/**
 * Select Primitive
 * Accessible select control following the Input label, hint, error, aria-invalid, and aria-describedby contract.
 * Open Design Principle: Consistent labels, helper copy, and focus-visible rings.
 */

import { forwardRef, type SelectHTMLAttributes, useId } from 'react';
import { cn } from '../../lib/cn';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  /** Optional visible label */
  label?: string;
  /** Helper text below select */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Visual size of the control */
  controlSize?: 'sm' | 'md';
  /** Optional list of options (alternative to passing <option> children) */
  options?: SelectOption[];
  /** Optional placeholder option */
  placeholder?: string;
  /** Additional class for the wrapper */
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      controlSize = 'md',
      options,
      placeholder,
      className = '',
      wrapperClassName = '',
      id,
      'aria-describedby': ariaDescribedBy,
      children,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const hintId = `${selectId}-hint`;
    const errorId = `${selectId}-error`;
    const describedBy = error ? errorId : hint ? hintId : ariaDescribedBy;

    const sizeStyles = {
      sm: 'px-2.5 py-1.5 text-mono-sm',
      md: 'px-3 py-2 text-body-md',
    };

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        {label && (
          <label htmlFor={selectId} className="font-label text-label-md text-on-surface-muted">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'w-full rounded bg-background/70 border text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed',
            error
              ? 'border-error focus-visible:ring-error/40'
              : 'border-outline focus-visible:border-outline-strong focus-visible:ring-primary/30',
            sizeStyles[controlSize],
            className
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options
            ? options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))
            : children}
        </select>
        {error ? (
          <p id={errorId} className="font-label text-label-md text-error">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="font-label text-label-md text-on-surface-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = 'Select';
