/**
 * Card Component
 * Flexible card container with multiple elevation variants.
 * Open Design Principle: Composable, documented, accessible.
 */

import { type HTMLAttributes, forwardRef, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Tooltip } from './Tooltip';

export type CardVariant =
  | 'elevated'      // Standard elevated card with border
  | 'interactive'   // Hoverable card for clickable content
  | 'action'        // Card with action footer
  | 'preview'       // Preview window frame
  | 'minimal';      // Minimal card, just surface

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Visual variant of the card */
  variant?: CardVariant;
  /** Whether the card is interactive (adds hover/focus states) */
  interactive?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Content to render in the card header */
  header?: ReactNode;
  /** Main content of the card */
  children: ReactNode;
  /** Content to render in the card footer */
  footer?: ReactNode;
  /** Padding size */
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const cardFocusRingStyles =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const baseStyles = 'rounded-md bg-surface/85 backdrop-blur-md border border-outline transition-colors duration-[150ms] ease-out';

const variantStyles: Record<CardVariant, string> = {
  elevated: 'bg-surface/95 border-outline-strong shadow-[0_0_20px_rgba(139,92,246,0.1)]',
  interactive: 'bg-surface/85 hover:border-outline-strong hover:bg-surface/95',
  action: 'bg-surface/85 border-outline flex flex-col',
  preview: 'bg-background border-outline-strong overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_48px_rgba(6,182,212,0.12)]',
  minimal: 'bg-surface/50 border-outline/70',
};

const paddingStyles = {
  none: '',
  sm: 'p-3',
  md: 'p-4 lg:p-5',
  lg: 'p-5 lg:p-6',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      variant = 'elevated',
      interactive = false,
      className = '',
      header,
      children,
      footer,
      padding = 'md',
      ...props
    },
    ref
  ) => {
    const isInteractive = interactive || variant === 'interactive';

    return (
      <div
        ref={ref}
        className={cn(
          baseStyles,
          variantStyles[variant],
          paddingStyles[padding],
          isInteractive && 'hover:border-outline-strong',
          className
        )}
        {...props}
      >
        {header && (
          <div className="mb-3" data-card-part="header">
            {header}
          </div>
        )}
        <div data-card-part="content" className="flex-1">
          {children}
        </div>
        {footer && (
          <div className="mt-4 pt-3 border-t border-outline" data-card-part="footer">
            {footer}
          </div>
        )}
      </div>
    );
  }
);

Card.displayName = 'Card';

/**
 * InteractiveCard - Accessible card pattern with a native button primary trigger
 * and optional sibling leading/actions slots so interactive controls never nest.
 */
export interface InteractiveCardProps
  extends Omit<HTMLAttributes<HTMLElement>, 'onClick' | 'children'> {
  /** Primary activation handler wired to the native button trigger */
  onActivate: () => void;
  /** Accessible name for the primary native button trigger */
  ariaLabel?: string;
  /** Pressed state for toggleable/selectable card triggers */
  pressed?: boolean;
  /** Whether the primary button trigger is disabled */
  disabled?: boolean;
  /** Tooltip title applied to the primary button trigger */
  triggerTitle?: string;
  /** Additional CSS classes for the primary button trigger */
  triggerClassName?: string;
  /** Optional leading sibling control (e.g. checkbox) rendered outside the button */
  leading?: ReactNode;
  /** Optional trailing sibling actions (e.g. icon buttons) rendered outside the button */
  actions?: ReactNode;
  /** Semantic container element */
  as?: 'div' | 'article';
  /** Padding size applied to the card container */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Content rendered inside the primary native button trigger */
  children: ReactNode;
}

export const InteractiveCard = forwardRef<HTMLButtonElement, InteractiveCardProps>(
  (
    {
      onActivate,
      ariaLabel,
      pressed,
      disabled = false,
      triggerTitle,
      triggerClassName = '',
      leading,
      actions,
      as = 'div',
      padding = 'none',
      className = '',
      children,
      ...containerProps
    },
    ref
  ) => {
    const Container = as;

    const triggerButton = (
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-pressed={pressed}
        onClick={onActivate}
        className={cn(
          'min-w-0 flex-1 text-left rounded transition-colors duration-state-change ease-state-change',
          cardFocusRingStyles,
          'disabled:opacity-50 disabled:cursor-not-allowed',
          triggerClassName
        )}
      >
        {children}
      </button>
    );

    return (
      <Container
        className={cn(
          'rounded border transition-colors duration-state-change ease-state-change',
          !className && 'bg-surface border-outline',
          paddingStyles[padding],
          className
        )}
        {...containerProps}
      >
        {leading && (
          <div className="shrink-0 flex items-center" data-card-part="leading">
            {leading}
          </div>
        )}
        {triggerTitle ? (
          <Tooltip content={triggerTitle} wrapperClassName="min-w-0 flex-1">
            {triggerButton}
          </Tooltip>
        ) : (
          triggerButton
        )}
        {actions && (
          <div className="shrink-0 flex items-center gap-1" data-card-part="actions">
            {actions}
          </div>
        )}
      </Container>
    );
  }
);

InteractiveCard.displayName = 'InteractiveCard';

/**
 * CardHeader - Semantic header component
 */
export interface CardHeaderProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

export const CardHeader = forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ children, className = '', ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex items-center justify-between gap-2', className)}
      {...props}
    >
      {children}
    </div>
  )
);

CardHeader.displayName = 'CardHeader';

/**
 * CardTitle - Semantic title component
 */
export interface CardTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  children: ReactNode;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const CardTitle = forwardRef<HTMLHeadingElement, CardTitleProps>(
  ({ children, className = '', size = 'md', ...props }, ref) => {
    const sizeStyles = {
      sm: 'font-headline text-label-lg text-on-surface',
      md: 'font-headline text-title-md text-on-surface',
      lg: 'font-headline text-headline-md text-on-surface',
    };

    return (
      <h3
        ref={ref}
        className={cn(sizeStyles[size], className)}
        {...props}
      >
        {children}
      </h3>
    );
  }
);

CardTitle.displayName = 'CardTitle';

/**
 * CardSubtitle - Semantic subtitle component
 */
export interface CardSubtitleProps extends HTMLAttributes<HTMLParagraphElement> {
  children: ReactNode;
  className?: string;
  accent?: 'primary' | 'secondary' | 'muted';
}

export const CardSubtitle = forwardRef<HTMLParagraphElement, CardSubtitleProps>(
  ({ children, className = '', accent = 'muted', ...props }, ref) => {
    const accentStyles = {
      primary: 'font-mono text-mono-sm text-on-primary-soft',
      secondary: 'font-mono text-mono-sm text-secondary',
      muted: 'font-mono text-mono-sm text-on-surface-muted',
    };

    return (
      <p
        ref={ref}
        className={cn(accentStyles[accent], className)}
        {...props}
      >
        {children}
      </p>
    );
  }
);

CardSubtitle.displayName = 'CardSubtitle';

/**
 * CardDescription - Semantic description component
 */
export interface CardDescriptionProps extends HTMLAttributes<HTMLParagraphElement> {
  children: ReactNode;
  className?: string;
  lines?: number;
}

const lineClampStyles: Record<number, string> = {
  1: 'line-clamp-1',
  2: 'line-clamp-2',
  3: 'line-clamp-3',
  4: 'line-clamp-4',
  5: 'line-clamp-5',
  6: 'line-clamp-6',
};

export const CardDescription = forwardRef<HTMLParagraphElement, CardDescriptionProps>(
  ({ children, className = '', lines, ...props }, ref) => {
    const clampClass =
      lines && lines > 0 ? (lineClampStyles[lines] ?? 'line-clamp-6') : undefined;

    return (
      <p
        ref={ref}
        className={cn(
          'text-body-md text-on-surface-muted',
          clampClass,
          className
        )}
        {...props}
      >
        {children}
      </p>
    );
  }
);

CardDescription.displayName = 'CardDescription';

/**
 * CardFooter - Semantic footer component
 */
export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  divided?: boolean;
}

export const CardFooter = forwardRef<HTMLDivElement, CardFooterProps>(
  ({ children, className = '', divided = true, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex items-center justify-between gap-2',
        divided && 'pt-3 border-t border-outline',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
);

CardFooter.displayName = 'CardFooter';