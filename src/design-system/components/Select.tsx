/**
 * Select Component
 * Accessible native <select> control styled with RepoStitch design tokens.
 * Open Design Principle: Always labeled or aria-labeled, visible focus-visible rings.
 */

import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react';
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
  /** Optional icon on the left inside the select wrapper */
  startIcon?: ReactNode;
  /** Visual density */
  controlSize?: 'sm' | 'md';
  /** Declarative options list (alternative to children) */
  options?: SelectOption[];
  /** Additional classes for the outer wrapper */
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      startIcon,
      controlSize = 'md',
      options,
      children,
      className = '',
      wrapperClassName = '',
      id,
      'aria-describedby': ariaDescribedBy,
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
      sm: startIcon ? 'pl-7 pr-7 py-1 text-[11px]' : 'pl-2.5 pr-7 py-1 text-[11px]',
      md: startIcon ? 'pl-8 pr-8 py-2 text-mono-sm' : 'pl-3 pr-8 py-2 text-mono-sm',
    };

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        {label && (
          <label htmlFor={selectId} className="font-label text-label-md text-on-surface">
            {label}
          </label>
        )}
        <div className="relative inline-flex items-center w-full">
          {startIcon && (
            <span
              className="absolute left-2.5 text-on-surface-muted pointer-events-none inline-flex items-center"
              aria-hidden="true"
            >
              {startIcon}
            </span>
          )}
          <select
            ref={ref}
            id={selectId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'w-full rounded bg-surface border font-mono text-on-surface transition-colors duration-[150ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed',
              error
                ? 'border-error focus-visible:ring-error'
                : 'border-outline-strong focus:border-primary',
              sizeStyles[controlSize],
              className
            )}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
        </div>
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
