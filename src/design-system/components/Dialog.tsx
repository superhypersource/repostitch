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

export interface DialogHeaderRenderProps {
  titleId: string;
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
  /** Custom header content rendered on the left of the header bar */
  header?: ReactNode | ((props: DialogHeaderRenderProps) => ReactNode);
  /** Extra action controls rendered beside the close button */
  headerActions?: ReactNode;
  /** Optional explicit ID for aria-labelledby (defaults to React useId()) */
  titleId?: string;
  /** Optional explicit ID for aria-describedby (defaults to React useId()) */
  descriptionId?: string;
  /** Content */
  children?: ReactNode;
  /** Footer actions */
  footer?: ReactNode;
  /** Width preset */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Override panel width classes instead of using size preset */
  panelWidthClassName?: string;
  /** Override header container classes */
  headerClassName?: string;
  /** Override body container classes */
  bodyClassName?: string;
  /** Override footer container classes */
  footerClassName?: string;
  /** Accessible label for the built-in close button */
  closeLabel?: string;
  /** Whether to show the built-in close button */
  showClose?: boolean;
  /** Additional className for the panel */
  className?: string;
}

const sizeStyles = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

let activeDialogScrollLocks = 0;
let savedBodyOverflow = '';

function acquireBodyScrollLock() {
  if (activeDialogScrollLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeDialogScrollLocks += 1;
}

function releaseBodyScrollLock() {
  activeDialogScrollLocks = Math.max(0, activeDialogScrollLocks - 1);
  if (activeDialogScrollLocks === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  header,
  headerActions,
  titleId,
  descriptionId,
  children,
  footer,
  size = 'md',
  panelWidthClassName,
  headerClassName,
  bodyClassName,
  footerClassName,
  closeLabel = 'Close dialog',
  showClose = true,
  className = '',
}: DialogProps) {
  const generatedId = useId();
  const resolvedTitleId = titleId ?? `${generatedId}-title`;
  const resolvedDescriptionId = descriptionId ?? `${generatedId}-description`;

  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Updated during render so the focus tracker knows not to record elements
  // that belong to the dialog, even before its effects have run.
  const openRef = useRef(open);
  if (open && !openRef.current && !previouslyFocused.current && typeof document !== 'undefined') {
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      active !== document.body &&
      active !== document.documentElement &&
      !panelRef.current?.contains(active)
    ) {
      previouslyFocused.current = active;
    }
  }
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

    acquireBodyScrollLock();

    // Respect an input that already claimed focus (e.g. React autoFocus);
    // otherwise focus the first focusable element inside the panel.
    const timer = window.setTimeout(() => {
      if (panelRef.current?.contains(document.activeElement)) return;
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      releaseBodyScrollLock();
      const restoreTo = previouslyFocused.current;
      if (restoreTo && restoreTo.isConnected) {
        restoreTo.focus?.();
      }
    };
  }, [open]);

  // Escape to close + focus trap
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

      if (!panelRef.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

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

  const hasTitleLabel = Boolean(title || titleId || typeof header === 'function');
  const hasDescriptionLabel = Boolean(description || descriptionId);
  const showHeader = Boolean(header || title || description || headerActions || showClose);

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
        aria-labelledby={hasTitleLabel ? resolvedTitleId : undefined}
        aria-describedby={hasDescriptionLabel ? resolvedDescriptionId : undefined}
        className={cn(
          'relative w-full bg-surface border border-outline-strong rounded-lg shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_48px_rgba(6,182,212,0.12)] flex flex-col max-h-[90vh] animate-[modalIn_250ms_cubic-bezier(0.2,0,0,1)]',
          panelWidthClassName ?? sizeStyles[size],
          className
        )}
      >
        {showHeader && (
          <div
            className={
              headerClassName ??
              'flex items-start justify-between gap-4 p-5 border-b border-outline'
            }
          >
            {header ? (
              typeof header === 'function' ? (
                header({ titleId: resolvedTitleId })
              ) : (
                header
              )
            ) : (
              <div className="flex flex-col gap-1 min-w-0">
                {title && (
                  <h2 id={resolvedTitleId} className="font-headline text-headline-md text-on-surface">
                    {title}
                  </h2>
                )}
                {description && (
                  <p id={resolvedDescriptionId} className="text-body-md text-on-surface-muted">
                    {description}
                  </p>
                )}
              </div>
            )}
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

        <div className={bodyClassName ?? 'flex-1 overflow-y-auto p-5'}>{children}</div>

        {footer && (
          <div
            className={
              footerClassName ??
              'flex items-center justify-end gap-2 p-5 border-t border-outline'
            }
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
