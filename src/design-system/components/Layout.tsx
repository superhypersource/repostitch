/**
 * Layout Primitives
 * Container, Section, and Typography helpers for consistent page rhythm.
 * Open Design Principle: Fixed max-width grid, responsive by default.
 */

import { forwardRef, type ElementType, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

/**
 * Container - Centers content with max-width and page margins.
 */
export interface ContainerProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  /** Max width preset */
  maxWidth?: 'sm' | 'md' | 'lg' | '4xl' | '6xl' | '7xl' | 'screen';
}

const containerWidths = {
  sm: 'max-w-3xl',
  md: 'max-w-4xl',
  lg: 'max-w-[1200px]',
  '4xl': 'max-w-4xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
  screen: 'max-w-screen-2xl',
};

export const Container = forwardRef<HTMLDivElement, ContainerProps>(
  ({ children, className = '', maxWidth = 'lg', ...props }, ref) => (
    <div
      ref={ref}
      className={cn('mx-auto px-gutter-lg w-full', containerWidths[maxWidth], className)}
      {...props}
    >
      {children}
    </div>
  )
);

Container.displayName = 'Container';

/**
 * Section - Vertical rhythm wrapper.
 */
export interface SectionProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  className?: string;
  /** Optional id for anchor navigation */
  id?: string;
}

export const Section = forwardRef<HTMLElement, SectionProps>(
  ({ children, className = '', ...props }, ref) => (
    <section ref={ref} className={cn('py-gutter-xl lg:py-section', className)} {...props}>
      {children}
    </section>
  )
);

Section.displayName = 'Section';

/**
 * Eyebrow - Uppercase Mona Sans Mono label with 9x14px solid green block cursor.
 */
export interface EyebrowProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  className?: string;
}

export function Eyebrow({ children, className = '', ...props }: EyebrowProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-mono text-mono-sm text-on-surface-muted uppercase tracking-[0.08em]',
        className
      )}
      {...props}
    >
      <span
        className="inline-block w-[9px] h-[14px] bg-eyebrow-cursor shrink-0"
        aria-hidden="true"
      />
      <span>{children}</span>
    </span>
  );
}

/**
 * SectionHeader - Title + eyebrow + optional action.
 */
export interface SectionHeaderProps {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ eyebrow, title, description, action, className = '' }: SectionHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-3 mb-gutter-lg', className)}>
      <div className="flex items-end justify-between gap-gutter-md flex-wrap">
        <div className="flex flex-col gap-2 min-w-0">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-background">
            {title}
          </h2>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {description && (
        <p className="text-body-md text-on-surface-muted max-w-2xl text-pretty">{description}</p>
      )}
    </div>
  );
}

/**
 * Typography components for semantic, consistent text.
 */
export interface TypographyProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  className?: string;
  as?: ElementType;
}

export function Display({ children, className = '', as: Tag = 'h1', ...props }: TypographyProps) {
  return (
    <Tag
      className={cn('font-display text-display-lg-mobile md:text-display-lg text-on-background text-balance', className)}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function Headline({ children, className = '', as: Tag = 'h2', ...props }: TypographyProps) {
  return (
    <Tag
      className={cn('font-headline text-headline-lg-mobile md:text-headline-lg text-on-background', className)}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function Title({ children, className = '', as: Tag = 'h3', ...props }: TypographyProps) {
  return (
    <Tag
      className={cn('font-headline text-title-md text-on-surface', className)}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function Body({ children, className = '', as: Tag = 'p', ...props }: TypographyProps) {
  return (
    <Tag className={cn('font-body text-body-md text-on-surface-muted', className)} {...props}>
      {children}
    </Tag>
  );
}

export function Mono({ children, className = '', as: Tag = 'span', ...props }: TypographyProps) {
  return (
    <Tag className={cn('font-mono text-mono-sm text-on-surface-muted', className)} {...props}>
      {children}
    </Tag>
  );
}
