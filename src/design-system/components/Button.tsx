/**
 * Button Component
 * Reusable button with multiple variants following the RepoStitch design system.
 * Open Design Principle: Transparent API, documented props, accessible by default.
 */

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type ButtonVariant =
  | 'primary'      // Electric violet gradient, main CTA
  | 'secondary'    // Cyan border, secondary actions
  | 'outline'      // Surface elevated, border outline
  | 'ghost'        // Minimal, text only
  | 'danger';      // Error states

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual variant of the button */
  variant?: ButtonVariant;
  /** Size of the button */
  size?: ButtonSize;
  /** Icon to display before the label */
  startIcon?: ReactNode;
  /** Icon to display after the label */
  endIcon?: ReactNode;
  /** Whether the button is in a loading state */
  loading?: boolean;
  /** Whether the button should take full width */
  fullWidth?: boolean;
  /** Additional CSS classes */
  className?: string;
}

const baseStyles = 'inline-flex items-center justify-center gap-1.5 min-h-6 min-w-6 font-label transition-all duration-[150ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed';

const variantStyles: Record<ButtonVariant, string> = {
  primary: 'bg-gradient-to-r from-primary to-secondary text-on-primary border-none hover:opacity-90 focus-visible:ring-secondary shadow-[0_0_24px_rgba(139,92,246,0.45)]',
  secondary: 'bg-surface-elevated text-on-surface border border-outline-strong hover:border-secondary hover:bg-surface focus-visible:ring-secondary',
  outline: 'bg-surface-elevated text-on-surface border border-outline-strong hover:border-primary hover:bg-surface focus-visible:ring-primary',
  ghost: 'bg-transparent text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated focus-visible:ring-outline-strong',
  danger: 'bg-surface-elevated text-error border border-error/50 hover:border-error hover:bg-error/10 focus-visible:ring-error',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 rounded text-label-md gap-1',
  md: 'px-4 py-2 rounded text-label-lg gap-1.5',
  lg: 'px-5 py-2.5 rounded text-label-lg gap-2',
};

const iconSize: Record<ButtonSize, string> = {
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      startIcon,
      endIcon,
      loading = false,
      fullWidth = false,
      className = '',
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading}
        className={cn(
          baseStyles,
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      >
        {loading ? (
          <svg
            className="animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            style={{ width: iconSize[size], height: iconSize[size] }}
          >
            <circle
              className="text-current opacity-25"
              cx="12"
              cy="12"
              r="10"
              strokeWidth="3"
            />
            <path
              className="text-current"
              d="M12 2a10 10 0 0 1 10 10"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        ) : startIcon ? (
          <span className="shrink-0" style={{ width: iconSize[size], height: iconSize[size] }}>
            {startIcon}
          </span>
        ) : null}
        <span className="truncate">{children}</span>
        {!loading && endIcon && (
          <span className="shrink-0" style={{ width: iconSize[size], height: iconSize[size] }}>
            {endIcon}
          </span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';

/**
 * Icon-only button variant
 */
export type IconButtonSize = 'xs' | ButtonSize;

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'startIcon' | 'endIcon' | 'size'> {
  /** Accessible label for the icon button */
  'aria-label': string;
  /** Icon to display */
  children: ReactNode;
  /** Variant for icon button */
  variant?: Exclude<ButtonVariant, 'primary'>;
  /** Size of the icon button */
  size?: IconButtonSize;
}

const iconButtonSizeStyles: Record<IconButtonSize, string> = {
  xs: 'w-6 h-6 min-w-6 min-h-6 rounded-sm',
  sm: 'w-8 h-8 rounded',
  md: 'w-9 h-9 rounded',
  lg: 'w-10 h-10 rounded',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      'aria-label': ariaLabel,
      children,
      variant = 'outline',
      size = 'md',
      loading = false,
      fullWidth = false,
      disabled,
      className = '',
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-busy={loading}
        aria-label={ariaLabel}
        className={cn(
          baseStyles,
          variantStyles[variant],
          'p-0',
          iconButtonSizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      >
        {loading ? (
          <svg
            className={cn('animate-spin', iconSize[size === 'xs' ? 'sm' : size])}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle
              className="text-current opacity-25"
              cx="12"
              cy="12"
              r="10"
              strokeWidth="3"
            />
            <path
              className="text-current"
              d="M12 2a10 10 0 0 1 10 10"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          children
        )}
      </button>
    );
  }
);

IconButton.displayName = 'IconButton';