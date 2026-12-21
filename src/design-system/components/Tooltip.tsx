/**
 * Tooltip Primitive
 * Accessible hover and keyboard-focus tooltip with Escape dismissal and aria-describedby linking.
 * Open Design Principle: Keyboard-accessible hints without relying on native HTML title attributes.
 */

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  /** Tooltip text or content */
  content: ReactNode;
  /** Trigger element (must be focusable for keyboard access) */
  children: ReactNode;
  /** Tooltip position relative to the trigger */
  placement?: TooltipPlacement;
  /** Optional open delay in milliseconds */
  delay?: number;
  /** Disable tooltip rendering and ARIA wiring */
  disabled?: boolean;
  /** Initial open state (useful for previews and documentation) */
  defaultOpen?: boolean;
  /** Additional classes for the tooltip bubble */
  className?: string;
  /** Additional classes for the trigger wrapper */
  wrapperClassName?: string;
}

const placementStyles: Record<TooltipPlacement, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
  left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
  right: 'left-full top-1/2 -translate-y-1/2 ml-1.5',
};

type TriggerElementProps = {
  onMouseEnter?: (event: MouseEvent) => void;
  onMouseLeave?: (event: MouseEvent) => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: FocusEvent) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  'aria-describedby'?: string;
};

export function Tooltip({
  content,
  children,
  placement = 'top',
  delay = 0,
  disabled = false,
  defaultOpen = false,
  className = '',
  wrapperClassName = '',
}: TooltipProps) {
  const tooltipId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const show = useCallback(() => {
    clearTimer();
    if (delay > 0) {
      timerRef.current = window.setTimeout(() => {
        setOpen(true);
      }, delay);
    } else {
      setOpen(true);
    }
  }, [clearTimer, delay]);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        hide();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [open, hide]);

  if (disabled || content === null || content === undefined || content === '') {
    return <>{children}</>;
  }

  let trigger: ReactNode = children;
  if (isValidElement<TriggerElementProps>(children)) {
    const child = children as ReactElement<TriggerElementProps>;
    const existingDescribedBy = child.props['aria-describedby'];
    const describedBy = existingDescribedBy
      ? `${existingDescribedBy} ${tooltipId}`
      : tooltipId;

    trigger = cloneElement(child, {
      'aria-describedby': describedBy,
      onMouseEnter: (event: MouseEvent) => {
        child.props.onMouseEnter?.(event);
        show();
      },
      onMouseLeave: (event: MouseEvent) => {
        child.props.onMouseLeave?.(event);
        hide();
      },
      onFocus: (event: FocusEvent) => {
        child.props.onFocus?.(event);
        show();
      },
      onBlur: (event: FocusEvent) => {
        child.props.onBlur?.(event);
        hide();
      },
      onKeyDown: (event: KeyboardEvent) => {
        child.props.onKeyDown?.(event);
        if (event.key === 'Escape') {
          hide();
        }
      },
    });
  } else {
    trigger = (
      <span
        tabIndex={0}
        aria-describedby={tooltipId}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(event) => {
          if (event.key === 'Escape') hide();
        }}
        className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {children}
      </span>
    );
  }

  return (
    <span className={cn('relative inline-flex items-center', wrapperClassName)}>
      {trigger}
      <span
        id={tooltipId}
        role="tooltip"
        aria-hidden={!open}
        data-state={open ? 'open' : 'closed'}
        className={cn(
          'pointer-events-none absolute z-[var(--shs-z-index-tooltip,60)] w-max max-w-xs px-2 py-1 rounded-sm bg-surface-elevated border border-outline-strong text-on-surface font-mono text-mono-sm shadow-lg transition-opacity duration-state-change ease-state-change',
          placementStyles[placement],
          open ? 'opacity-100 visible' : 'opacity-0 invisible',
          className
        )}
      >
        {content}
      </span>
    </span>
  );
}
