/**
 * Textarea Component
 * Accessible multi-line text input styled with RepoStitch design tokens.
 * Open Design Principle: Always labeled or aria-labeled, visible focus-visible rings.
 */

import { forwardRef, useId, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Optional visible label */
  label?: string;
  /** Optional action element rendered opposite the label */
  labelAction?: ReactNode;
  /** Helper text below textarea */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Visual density */
  controlSize?: 'sm' | 'md';
  /** Additional classes for the outer wrapper */
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      labelAction,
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
      md: 'px-3 py-2 text-mono-sm',
    };

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        {(label || labelAction) && (
          <div className="flex items-center justify-between gap-2">
            {label ? (
              <label htmlFor={textareaId} className="font-label text-label-md text-on-surface">
                {label}
              </label>
            ) : (
              <span />
            )}
            {labelAction}
          </div>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'w-full rounded bg-surface border font-mono text-on-surface placeholder-on-surface-muted transition-colors duration-[150ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed',
            error
              ? 'border-error focus-visible:ring-error'
              : 'border-outline-strong focus:border-primary',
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
