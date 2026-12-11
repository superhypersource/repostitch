/**
 * Dialog / Modal Primitive
 * Accessible modal built on the native <dialog> element pattern:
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

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let activeScrollLocks = 0;
let savedBodyOverflow: string | null = null;

function lockBodyScroll(): void {
  if (activeScrollLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeScrollLocks += 1;
}

function unlockBodyScroll(): void {
  activeScrollLocks = Math.max(0, activeScrollLocks - 1);
  if (activeScrollLocks === 0) {
    document.body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
  }
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

export interface DialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Called when the dialog requests to close (Escape, backdrop, close button) */
  onClose: () => void;
  /** Dialog title (used for aria-labelledby) */
  title?: ReactNode;
  /** Dialog description */
  description?: ReactNode;
  /** Optional leading element rendered before the title (e.g. icon badge) */
  headerLeading?: ReactNode;
  /** Optional metadata rendered alongside the title (e.g. badges, branch selector) */
  headerMeta?: ReactNode;
  /** Optional actions rendered beside the close button */
  headerActions?: ReactNode;
  /** Content */
  children?: ReactNode;
  /** Footer actions */
  footer?: ReactNode;
  /** Width preset */
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  /** Whether to show the built-in close button */
  showClose?: boolean;
  /** Accessible label for the built-in close button */
  closeLabel?: string;
  /** Additional className for the panel */
  className?: string;
  /** Additional or overriding className for the scrollable body wrapper */
  bodyClassName?: string;
  /** Additional or overriding className for the footer wrapper */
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
  headerLeading,
  headerMeta,
  headerActions,
  children,
  footer,
  size = 'md',
  showClose = true,
  closeLabel = 'Close dialog',
  className = '',
  bodyClassName,
  footerClassName,
}: DialogProps) {
  const dialogId = useId();
  const titleId = `${dialogId}-title`;
  const descriptionId = `${dialogId}-description`;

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

  // Reference-counted scroll lock + focus management
  useEffect(() => {
    if (!open) return;

    // If the recorded trigger element was detached (e.g. modal-to-modal handoff
    // where the previous modal unmounted and restored focus to its own trigger),
    // fall back to the currently focused element outside this dialog.
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      (!previouslyFocused.current || !previouslyFocused.current.isConnected) &&
      activeEl &&
      activeEl !== document.body &&
      activeEl !== document.documentElement &&
      !panelRef.current?.contains(activeEl)
    ) {
      previouslyFocused.current = activeEl;
    }

    lockBodyScroll();

    // Respect an input that already claimed focus (e.g. React autoFocus);
    // otherwise focus the first focusable element inside the panel, falling back
    // to the panel itself when no focusable descendants exist.
    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const focusables = getFocusableElements(panel);
      (focusables[0] ?? panel).focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      unlockBodyScroll();
      const restoreTo = previouslyFocused.current;
      if (restoreTo && restoreTo.isConnected) {
        restoreTo.focus?.();
      }
    };
  }, [open]);

  // Escape to close + focus containment
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key !== 'Tab' || !panelRef.current) return;

      const panel = panelRef.current;
      const focusables = getFocusableElements(panel);
      if (focusables.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !panel.contains(active) || active === panel) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasHeader = Boolean(
    title || description || headerLeading || headerMeta || headerActions || showClose
  );

  const hasCustomMaxWidth = /\bmax-w-/.test(className);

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
        tabIndex={-1}
        className={cn(
          'relative w-full bg-surface border border-outline-strong rounded-lg shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_48px_rgba(6,182,212,0.12)] flex flex-col max-h-[90vh] overflow-hidden focus:outline-none animate-[modalIn_250ms_cubic-bezier(0.2,0,0,1)]',
          !hasCustomMaxWidth && sizeStyles[size],
          className
        )}
      >
        {hasHeader && (
          <div className="flex items-start justify-between gap-4 p-5 border-b border-outline shrink-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {headerLeading && <div className="shrink-0">{headerLeading}</div>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0 flex-1">
                {(title || description) && (
                  <div className="flex flex-col gap-1 min-w-0">
                    {title && (
                      <h2 id={titleId} className="font-headline text-headline-md text-on-surface">
                        {title}
                      </h2>
                    )}
                    {description && (
                      <p id={descriptionId} className="text-body-md text-on-surface-muted">
                        {description}
                      </p>
                    )}
                  </div>
                )}
                {headerMeta}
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
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto', bodyClassName ?? 'p-5')}>{children}</div>

        {footer && (
          <div
            className={cn(
              'flex items-center gap-2 border-t border-outline shrink-0',
              footerClassName ?? 'justify-end p-5'
            )}
          >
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
