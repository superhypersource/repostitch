/**
 * Input Component
 * Text inputs and input groups with consistent styling.
 * Open Design Principle: Always labeled or aria-labeled, focus-visible rings.
 */

import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import { cn } from '../../lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Optional visible label */
  label?: string;
  /** Helper text below input */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Icon on the left */
  startIcon?: ReactNode;
  /** Icon on the right */
  endIcon?: ReactNode;
  /** Visual size */
  size?: never;
  /** Visual size of the control */
  controlSize?: 'sm' | 'md';
  /** Additional class for the wrapper */
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      startIcon,
      endIcon,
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
    const inputId = id ?? generatedId;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    const describedBy = error ? errorId : hint ? hintId : ariaDescribedBy;

    const sizeStyles = {
      sm: 'px-2 py-1 text-mono-sm',
      md: 'px-3 py-2 text-body-md',
    };

    return (
      <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
        {label && (
          <label htmlFor={inputId} className="font-label text-label-md text-on-surface-muted">
            {label}
          </label>
        )}
        <div
          className={cn(
            'flex items-center gap-2 rounded bg-background/70 border transition-colors focus-within:ring-2 focus-within:ring-offset-0 focus-within:outline focus-within:outline-2 focus-within:outline-transparent',
            error ? 'border-error focus-within:ring-error' : 'border-outline focus-within:border-primary focus-within:ring-primary',
            sizeStyles[controlSize],
            className
          )}
        >
          {startIcon && <span className="shrink-0 text-primary" aria-hidden="true">{startIcon}</span>}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'flex-1 min-w-0 bg-transparent border-none focus:ring-0 focus-visible:outline-none text-on-surface placeholder-on-surface-muted',
              props.type === 'text' || !props.type ? 'font-body' : ''
            )}
            {...props}
          />
          {endIcon && <span className="shrink-0 text-on-surface-muted" aria-hidden="true">{endIcon}</span>}
        </div>
        {error ? (
          <p id={errorId} className="font-label text-label-md text-error">{error}</p>
        ) : hint ? (
          <p id={hintId} className="font-label text-label-md text-on-surface-muted">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';

/**
 * InputBar - Compound input container (e.g. repo URL bar)
 */
export interface InputBarProps {
  children: ReactNode;
  className?: string;
}

export function InputBar({ children, className = '' }: InputBarProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 px-2 py-1 rounded bg-background/50 border border-outline/70 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary focus-within:outline focus-within:outline-2 focus-within:outline-transparent',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * BareInput - Borderless input for use inside a chip container
 */
export interface BareInputProps extends InputHTMLAttributes<HTMLInputElement> {
  placeholder: string;
}

export const BareInput = forwardRef<HTMLInputElement, BareInputProps>(
  ({ className = '', ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex-1 min-w-[180px] bg-transparent border-none text-on-surface placeholder-on-surface-muted font-mono text-mono-md focus:ring-0 focus-visible:outline-none px-1 py-1',
        className
      )}
      {...props}
    />
  )
);

BareInput.displayName = 'BareInput';
