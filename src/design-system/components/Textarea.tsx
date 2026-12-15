/**
 * Textarea Primitive
 * Multi-line text input following the Input label, hint, error, aria-invalid, and aria-describedby contract.
 * Open Design Principle: Consistent labels, helper copy, and focus-visible rings.
 */

import { forwardRef, type TextareaHTMLAttributes, useId } from 'react';
import { cn } from '../../lib/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Optional visible label */
  label?: string;
  /** Helper text below textarea */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Visual size of the control */
  controlSize?: 'sm' | 'md';
  /** Additional class for the wrapper */
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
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
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const hintId = `${textareaId}-hint`;
    const errorId = `${textareaId}-error`;
    const describedBy = error ? errorId : hint ? hintId : ariaDescribedBy;

    const sizeStyles = {
      sm: 'px-2.5 py-1.5 text-mono-sm',
      md: 'px-3 py-2 text-body-md',
    };

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        {label && (
          <label htmlFor={textareaId} className="font-label text-label-md text-on-surface-muted">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'w-full rounded bg-background/70 border text-on-surface placeholder-on-surface-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed',
            error
              ? 'border-error focus-visible:ring-error/40'
              : 'border-outline focus-visible:border-outline-strong focus-visible:ring-primary/30',
            sizeStyles[controlSize],
            className
          )}
          {...props}
        />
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

Textarea.displayName = 'Textarea';
