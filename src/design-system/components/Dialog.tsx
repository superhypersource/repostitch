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
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';
import { Icon } from './Icon';

export interface DialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Called when the dialog requests to close (Escape, backdrop, close button) */
  onClose: () => void;
  /** Dialog title (used for aria-labelledby) */
  title?: ReactNode;
  /** Dialog description */
  description?: ReactNode;
  /** Optional leading icon or badge rendered beside the title */
  headerIcon?: ReactNode;
  /** Optional action controls rendered in the header before the close button */
  headerActions?: ReactNode;
  /** Content */
  children?: ReactNode;
  /** Footer actions */
  footer?: ReactNode;
  /** Width preset */
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  /** Whether to show the built-in close button */
  showClose?: boolean;
  /** Accessible label for the close button */
  closeLabel?: string;
  /** Additional className for the panel */
  className?: string;
  /** Additional className for the scrollable body container */
  bodyClassName?: string;
  /** Additional className for the footer container */
  footerClassName?: string;
}

const sizeStyles = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-[960px]',
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  headerIcon,
  headerActions,
  children,
  footer,
  size = 'md',
  showClose = true,
  closeLabel = 'Close dialog',
  className = '',
  bodyClassName = '',
  footerClassName = '',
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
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
        className={cn(
          'relative w-full bg-surface border border-outline-strong rounded-lg shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_48px_rgba(6,182,212,0.12)] flex flex-col max-h-[90vh] overflow-hidden animate-[modalIn_250ms_cubic-bezier(0.2,0,0,1)]',
          sizeStyles[size],
          className
        )}
      >
        {(title || headerIcon || headerActions || showClose) && (
          <div className="flex items-start justify-between gap-4 p-5 border-b border-outline shrink-0">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {headerIcon && <div className="shrink-0">{headerIcon}</div>}
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                {title && (
                  <h2 id={titleId} className="font-headline text-title-md text-on-surface">
                    {title}
                  </h2>
                )}
                {description && (
                  <p id={descriptionId} className="text-body-md text-on-surface-muted">
                    {description}
                  </p>
                )}
              </div>
            </div>
            {(headerActions || showClose) && (
              <div className="flex items-center gap-2 shrink-0">
                {headerActions}
                {showClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={closeLabel}
                    className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Icon name="x" className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto p-5', bodyClassName)}>{children}</div>

        {footer && (
          <div className={cn('flex items-center justify-end gap-2 p-5 border-t border-outline shrink-0', footerClassName)}>
            {footer}
          </div>
        )}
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
