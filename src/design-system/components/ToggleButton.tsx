/**
 * ToggleButton Primitive
 * Wraps the design system Button with required pressed state mapped to aria-pressed.
 * Open Design Principle: Zero-dependency, WAI-ARIA compliant, backward-compatible styling.
 */

import { forwardRef, type MouseEvent } from 'react';
import { Button, type ButtonProps } from './Button';

export interface ToggleButtonProps extends Omit<ButtonProps, 'aria-pressed'> {
  /** Whether the toggle button is currently pressed */
  pressed: boolean;
  /** Optional callback fired with the toggled pressed state on click */
  onPressedChange?: (pressed: boolean) => void;
}

export const ToggleButton = forwardRef<HTMLButtonElement, ToggleButtonProps>(
  ({ pressed, onPressedChange, onClick, type = 'button', disabled, loading, ...props }, ref) => {
    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (!event.defaultPrevented && !disabled && !loading) {
        onPressedChange?.(!pressed);
      }
    };

    return (
      <Button
        ref={ref}
        type={type}
        disabled={disabled}
        loading={loading}
        aria-pressed={pressed}
        onClick={handleClick}
        {...props}
      />
    );
  }
);

ToggleButton.displayName = 'ToggleButton';
