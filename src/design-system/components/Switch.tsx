/**
 * Switch Primitive
 * Accessible WAI-ARIA role="switch" toggle control with label, hint, and error wiring.
 * Open Design Principle: Keyboard-navigable binary toggle with visible focus rings.
 */

import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';

export type SwitchSize = 'sm' | 'md';

export interface SwitchProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role'> {
  /** Controlled checked state */
  checked?: boolean;
  /** Uncontrolled initial checked state */
  defaultChecked?: boolean;
  /** Called when toggled */
  onCheckedChange?: (checked: boolean) => void;
  /** Optional visible label */
  label?: ReactNode;
  /** Helper text below the control */
  hint?: string;
  /** Error message (overrides hint) */
  error?: string;
  /** Visual size */
  size?: SwitchSize;
  /** Additional class for the wrapper */
  wrapperClassName?: string;
}

const trackSizeStyles: Record<SwitchSize, string> = {
  sm: 'w-8 h-4',
  md: 'w-10 h-5',
};

const thumbSizeStyles: Record<SwitchSize, { base: string; checked: string }> = {
  sm: { base: 'w-3 h-3 translate-x-0.5', checked: 'translate-x-4' },
  md: { base: 'w-4 h-4 translate-x-0.5', checked: 'translate-x-5' },
};

export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(
  (
    {
      checked,
      defaultChecked = false,
      onCheckedChange,
      label,
      hint,
      error,
      size = 'md',
      disabled = false,
      className = '',
      wrapperClassName = '',
      id,
      'aria-describedby': ariaDescribedBy,
      onClick,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const switchId = id ?? generatedId;
    const labelId = `${switchId}-label`;
    const hintId = `${switchId}-hint`;
    const errorId = `${switchId}-error`;
    const describedBy = error ? errorId : hint ? hintId : ariaDescribedBy;

    const [uncontrolledChecked, setUncontrolledChecked] = useState(defaultChecked);
    const isControlled = checked !== undefined;
    const isChecked = isControlled ? checked : uncontrolledChecked;

    const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || disabled) return;
      const next = !isChecked;
      if (!isControlled) {
        setUncontrolledChecked(next);
      }
      onCheckedChange?.(next);
    };

    const thumb = thumbSizeStyles[size];

    return (
      <div className={cn('flex flex-col gap-1', wrapperClassName)}>
        <div className="flex items-center gap-2.5">
          <button
            ref={ref}
            id={switchId}
            type="button"
            role="switch"
            aria-checked={isChecked}
            aria-labelledby={label ? labelId : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            disabled={disabled}
            onClick={toggle}
            className={cn(
              'relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed',
              trackSizeStyles[size],
              isChecked
                ? 'bg-primary border-primary'
                : 'bg-surface-elevated border-outline-strong',
              error ? 'border-error focus-visible:ring-error/60' : 'focus-visible:ring-primary',
              className
            )}
            {...props}
          >
            <span
              aria-hidden="true"
              className={cn(
                'inline-block rounded-full bg-on-background transition-transform duration-state-change ease-state-change',
                thumb.base,
                isChecked && thumb.checked
              )}
            />
          </button>
          {label && (
            <label
              id={labelId}
              htmlFor={switchId}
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

Switch.displayName = 'Switch';
