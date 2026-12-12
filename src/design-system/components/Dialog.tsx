/**
 * Dialog / Modal Primitive
 * Accessible modal built with a WAI-ARIA role="dialog" panel:
 * focus management, Escape-to-close, scroll lock, and backdrop.
 * Open Design Principle: WAI-ARIA compliant, keyboard first.
 */

import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';
import { IconButton } from './Button';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
export type DialogPresentation = 'modal' | 'fullscreen' | 'drawer';

export interface DialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Called when the dialog requests to close (Escape, backdrop, close button) */
  onClose: () => void;
  /** Dialog title (used for aria-labelledby) */
  title?: ReactNode;
  /** Dialog description (used for aria-describedby) */
  description?: ReactNode;
  /** Optional leading icon or visual element rendered before the title stack */
  headerLeading?: ReactNode;
  /** Custom header badges, selectors, or secondary actions rendered alongside the title and close button */
  headerSlot?: ReactNode;
  /** Content */
  children?: ReactNode;
  /** Standard right-aligned footer actions */
  footer?: ReactNode;
  /** Full-control sticky footer bar (takes precedence over footer when provided) */
  footerSlot?: ReactNode;
  /** Width preset */
  size?: DialogSize;
  /** Custom max-width (Tailwind `max-w-*` class or CSS width value such as `'760px'`) */
  maxWidth?: string;
  /** Presentation layout mode */
  presentation?: DialogPresentation;
  /** Whether to show the built-in close button */
  showClose?: boolean;
  /** Accessible label for the built-in close button */
  closeLabel?: string;
  /** Additional className for the panel */
  className?: string;
  /** Additional className for the scrollable body container */
  bodyClassName?: string;
}

const sizeStyles: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  full: 'max-w-full',
};

const wrapperPresentationStyles: Record<DialogPresentation, string> = {
  modal: 'items-center justify-center p-4 sm:p-6',
  fullscreen: 'items-stretch justify-stretch p-0',
  drawer: 'items-stretch justify-end p-0',
};

const panelPresentationStyles: Record<DialogPresentation, string> = {
  modal: 'rounded-lg max-h-[90vh] animate-[modalIn_250ms_cubic-bezier(0.2,0,0,1)]',
  fullscreen: 'w-screen h-screen max-h-screen max-w-none rounded-none border-0',
  drawer: 'h-full max-h-screen rounded-none rounded-l-lg border-y-0 border-r-0',
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  headerLeading,
  headerSlot,
  children,
  footer,
  footerSlot,
  size = 'md',
  maxWidth,
  presentation = 'modal',
  showClose = true,
  closeLabel = 'Close dialog',
  className = '',
  bodyClassName = '',
}: DialogProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Updated during render so the focus tracker knows not to record elements
  // that belong to the dialog, even before its effects have run.
  const openRef = useRef(open);
  openRef.current = open;

  // Continuously remember the last focused element that lives outside the
  // dialog. Capturing it in an effect on `open` is too late: React's
  // `autoFocus` has already moved focus into the panel by then.
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (openRef.current) return;
      if (!target || target === document.body || target === document.documentElement) return;
      if (panelRef.current?.contains(target)) return;
      previouslyFocused.current = target;
    };
    document.addEventListener('focusin', handleFocusIn);
    return () => document.removeEventListener('focusin', handleFocusIn);
  }, []);

  // Scroll lock + focus management
  useEffect(() => {
    if (!open) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Respect an input that already claimed focus (e.g. React autoFocus);
    // otherwise focus the first focusable element inside the panel.
    const timer = window.setTimeout(() => {
      if (panelRef.current?.contains(document.activeElement)) return;
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button, [href], [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
      const restoreTo = previouslyFocused.current;
      if (restoreTo && restoreTo.isConnected) {
        restoreTo.focus?.();
      }
    };
  }, [open]);

  // Escape to close + basic focus trap
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key !== 'Tab' || !panelRef.current) return;

      const focusables = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isTailwindMaxWidth = Boolean(maxWidth && maxWidth.startsWith('max-w-'));
  const panelStyle: CSSProperties | undefined =
    presentation !== 'fullscreen' && maxWidth && !isTailwindMaxWidth
      ? { maxWidth }
      : undefined;
  const widthClass =
    presentation === 'fullscreen'
      ? undefined
      : maxWidth
        ? isTailwindMaxWidth
          ? maxWidth
          : undefined
        : sizeStyles[size];

  const hasHeader = Boolean(title || description || headerLeading || headerSlot || showClose);

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex',
        wrapperPresentationStyles[presentation]
      )}
      role="presentation"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-background/80 backdrop-blur-sm animate-[fadeIn_150ms_ease-out]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        data-presentation={presentation}
        style={panelStyle}
        className={cn(
          'relative w-full bg-surface border border-outline-strong shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_48px_rgba(6,182,212,0.12)] flex flex-col overflow-hidden',
          panelPresentationStyles[presentation],
          widthClass,
          className
        )}
      >
        {hasHeader && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-outline shrink-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {headerLeading && <div className="shrink-0">{headerLeading}</div>}
              {(title || description) && (
                <div className="flex flex-col gap-0.5 min-w-0">
                  {title && (
                    <h2 id={titleId} className="font-headline text-headline-md text-on-surface truncate">
                      {title}
                    </h2>
                  )}
                  {description && (
                    <p id={descriptionId} className="text-body-md text-on-surface-muted truncate">
                      {description}
                    </p>
                  )}
                </div>
              )}
            </div>
            {(headerSlot || showClose) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {headerSlot}
                {showClose && (
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onClose}
                    aria-label={closeLabel}
                    className="shrink-0"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                    </svg>
                  </IconButton>
                )}
              </div>
            )}
          </div>
        )}

        <div
          className={cn(
            'flex-1 overflow-y-auto',
            /\bp[xytrbl]?-/.test(bodyClassName) ? undefined : 'p-5',
            bodyClassName
          )}
        >
          {children}
        </div>

        {footerSlot ? (
          <div className="px-5 py-3.5 border-t border-outline bg-surface/60 shrink-0">
            {footerSlot}
          </div>
        ) : footer ? (
          <div className="flex items-center justify-end gap-2 p-5 border-t border-outline shrink-0">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * DialogSection - Consistent inner section for dialog content
 */
export interface DialogSectionProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

export const DialogSection = forwardRef<HTMLDivElement, DialogSectionProps>(
  ({ children, className = '', ...props }, ref) => (
    <div ref={ref} className={cn('flex flex-col gap-3', className)} {...props}>
      {children}
    </div>
  )
);

DialogSection.displayName = 'DialogSection';
