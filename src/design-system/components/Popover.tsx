/**
 * Portal & Popover Primitives
 * Renders floating overlays into document.body using canonical z-index layers
 * so dropdowns, popovers, and modals are never trapped by ancestor stacking contexts.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEventHandler,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface PortalProps {
  children: ReactNode;
  /** Optional target element; defaults to document.body */
  container?: Element | null;
}

/**
 * Portal renders children into document.body in browser environments and falls
 * back to inline rendering during SSR / static markup rendering.
 */
export function Portal({ children, container }: PortalProps) {
  if (typeof document === 'undefined') {
    return <>{children}</>;
  }
  return createPortal(children, container ?? document.body);
}

export type PopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export interface PopoverProps {
  /** Whether the popover is visible */
  open: boolean;
  /** Called when the popover requests to close (outside click or Escape) */
  onClose: () => void;
  /** Anchor element used to compute viewport-clamped fixed coordinates */
  anchorRef: RefObject<HTMLElement | null>;
  /** Preferred placement relative to anchor */
  placement?: PopoverPlacement;
  /** Distance in pixels between anchor and popover panel */
  offset?: number;
  /** Canonical z-index utility class (defaults to z-dropdown) */
  zIndexClass?: string;
  /** Optional HTML id on the popover container */
  id?: string;
  /** Optional ARIA role (e.g. "menu" or "dialog") */
  role?: string;
  /** Optional accessible label */
  ariaLabel?: string;
  /** Additional classes for the popover surface */
  className?: string;
  /** Optional ref forwarded to the floating panel element */
  panelRef?: RefObject<HTMLDivElement | null>;
  /** Dismiss when clicking outside both the popover and its anchor */
  closeOnOutsideClick?: boolean;
  /** Dismiss when pressing Escape */
  closeOnEscape?: boolean;
  /** Restore focus to anchorRef on Escape dismissal */
  restoreFocusOnEscape?: boolean;
  /** Optional keydown handler on the floating panel */
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  children: ReactNode;
}

const VIEWPORT_PADDING = 8;

export function Popover({
  open,
  onClose,
  anchorRef,
  placement = 'bottom-end',
  offset = 8,
  zIndexClass = 'z-dropdown',
  id,
  role,
  ariaLabel,
  className = '',
  panelRef,
  closeOnOutsideClick = true,
  closeOnEscape = true,
  restoreFocusOnEscape = true,
  onKeyDown,
  children,
}: PopoverProps) {
  const internalRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const setMergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalRef.current = node;
      if (panelRef) {
        (panelRef as MutableRefObject<HTMLDivElement | null>).current = node;
      }
    },
    [panelRef]
  );

  const updatePosition = useCallback(() => {
    const anchorEl = anchorRef.current;
    const panelEl = internalRef.current;
    if (!anchorEl || !panelEl || typeof window === 'undefined') return;

    const anchorRect = anchorEl.getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();

    const isEnd = placement.endsWith('end');
    const isTop = placement.startsWith('top');

    const rawLeft = isEnd ? anchorRect.right - panelRect.width : anchorRect.left;
    const rawTop = isTop ? anchorRect.top - panelRect.height - offset : anchorRect.bottom + offset;

    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - panelRect.width - VIEWPORT_PADDING);
    const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - panelRect.height - VIEWPORT_PADDING);

    const left = Math.max(VIEWPORT_PADDING, Math.min(rawLeft, maxLeft));
    const top = Math.max(VIEWPORT_PADDING, Math.min(rawTop, maxTop));

    setCoords({ top, left });
  }, [anchorRef, offset, placement]);

  useIsomorphicLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, { capture: true });
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (!closeOnOutsideClick) return;
      const target = event.target as Node | null;
      if (!target) return;
      if (internalRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!closeOnEscape || event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
      if (restoreFocusOnEscape) {
        anchorRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, anchorRef, closeOnOutsideClick, closeOnEscape, restoreFocusOnEscape]);

  if (!open) return null;

  const style: CSSProperties = coords
    ? { top: `${coords.top}px`, left: `${coords.left}px` }
    : { top: 0, left: 0, opacity: 0 };

  return (
    <Portal>
      <div
        id={id}
        ref={setMergedRef}
        role={role}
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        style={style}
        className={cn('fixed', zIndexClass, className)}
      >
        {children}
      </div>
    </Portal>
  );
}
