/**
 * Textarea Component
 * Token-styled multiline text control with programmatic label, hint, error, and merged aria-describedby.
 */

import { forwardRef, type TextareaHTMLAttributes, useId } from 'react';
import { cn } from '../../lib/cn';
import { mergeDescribedBy, resolveFieldIds } from '../formContract';
import { FormField } from './FormField';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Optional visible label */
  label?: string;
  /** Helper text below textarea */
  hint?: string;
  /** Validation error message */
  error?: string;
  /** Additional class for the outer field wrapper */
  wrapperClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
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
      <FormField
        htmlFor={controlId}
        label={label}
        hint={hint}
        hintId={hintId}
        error={error}
        errorId={errorId}
        className={wrapperClassName}
      >
        <textarea
          ref={ref}
          id={controlId}
          aria-invalid={error ? true : ariaInvalid}
          aria-describedby={describedBy}
          className={cn(
            'w-full rounded bg-background/70 border text-body-md text-on-surface placeholder-on-surface-muted px-3 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-0 resize-y',
            error
              ? 'border-error ring-2 ring-error/25 focus:border-error focus:ring-error/40'
              : 'border-outline focus:border-outline-strong focus:ring-primary/30',
            className
          )}
          {...props}
        />
      </FormField>
    );
  }
);

Textarea.displayName = 'Textarea';
