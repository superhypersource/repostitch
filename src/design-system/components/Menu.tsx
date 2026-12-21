/**
 * Menu Primitive
 * WAI-ARIA compliant menu button and dropdown menu with keyboard navigation
 * (ArrowDown, ArrowUp, Home, End, Escape), outside-click dismissal, focus restoration,
 * and a header slot rendered outside role="menu" to preserve valid ARIA children.
 */

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentPropsWithoutRef,
  type ElementType,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../lib/cn';

type InitialFocusTarget = 'first' | 'last';

interface MenuContextValue {
  open: boolean;
  setOpen: (nextOpen: boolean, options?: { restoreFocus?: boolean; focusTarget?: InitialFocusTarget }) => void;
  triggerId: string;
  menuId: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  initialFocusRef: RefObject<InitialFocusTarget>;
}

const MenuContext = createContext<MenuContextValue | null>(null);

function useMenuContext(componentName: string): MenuContextValue {
  const ctx = useContext(MenuContext);
  if (!ctx) {
    throw new Error(`${componentName} must be used within a <Menu> component.`);
  }
  return ctx;
}

function getEnabledMenuItems(menuEl: HTMLElement | null): HTMLElement[] {
  if (!menuEl) return [];
  return Array.from(
    menuEl.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])'
    )
  );
}

export interface MenuProps {
  /** Controlled open state */
  open?: boolean;
  /** Controlled open change callback */
  onOpenChange?: (open: boolean) => void;
  /** Initial open state for uncontrolled usage */
  defaultOpen?: boolean;
  /** Optional className for the relative positioning wrapper */
  className?: string;
  children: ReactNode;
}

export function Menu({
  open: controlledOpen,
  onOpenChange,
  defaultOpen = false,
  className = '',
  children,
}: MenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const baseId = useId();
  const triggerId = `${baseId}-trigger`;
  const menuId = `${baseId}-menu`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const initialFocusRef = useRef<InitialFocusTarget>('first');

  const setOpen = useCallback(
    (
      nextOpen: boolean,
      options?: { restoreFocus?: boolean; focusTarget?: InitialFocusTarget }
    ) => {
      if (nextOpen && options?.focusTarget) {
        initialFocusRef.current = options.focusTarget;
      } else if (nextOpen) {
        initialFocusRef.current = 'first';
      }

      if (!isControlled) {
        setUncontrolledOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);

      if (!nextOpen && options?.restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [isControlled, onOpenChange]
  );

  // Move focus into menu when opened
  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      const items = getEnabledMenuItems(menuRef.current);
      if (items.length === 0) return;
      const target =
        initialFocusRef.current === 'last' ? items[items.length - 1] : items[0];
      target?.focus();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [open]);

  // Outside click & Escape dismissal
  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false, { restoreFocus: true });
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, setOpen]);

  const contextValue = useMemo<MenuContextValue>(
    () => ({
      open,
      setOpen,
      triggerId,
      menuId,
      triggerRef,
      menuRef,
      initialFocusRef,
    }),
    [open, setOpen, triggerId, menuId]
  );

  return (
    <MenuContext.Provider value={contextValue}>
      <div ref={containerRef} className={cn('relative', className)}>
        {children}
      </div>
    </MenuContext.Provider>
  );
}

export interface MenuTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export const MenuTrigger = forwardRef<HTMLButtonElement, MenuTriggerProps>(
  ({ onClick, onKeyDown, className = '', children, ...props }, ref) => {
    const { open, setOpen, triggerId, menuId, triggerRef } = useMenuContext('MenuTrigger');

    const setRefs = useCallback(
      (node: HTMLButtonElement | null) => {
        (triggerRef as { current: HTMLButtonElement | null }).current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref, triggerRef]
    );

    const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true, { focusTarget: 'first' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true, { focusTarget: 'last' });
      }
    };

    return (
      <button
        ref={setRefs}
        id={triggerId}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          setOpen(!open, { focusTarget: 'first' });
          onClick?.(e);
        }}
        onKeyDown={handleKeyDown}
        className={className}
        {...props}
      >
        {children}
      </button>
    );
  }
);

MenuTrigger.displayName = 'MenuTrigger';

export interface MenuContentProps extends HTMLAttributes<HTMLDivElement> {
  /** Optional non-interactive header content rendered outside role="menu" */
  header?: ReactNode;
  /** Optional className for the inner role="menu" container */
  menuClassName?: string;
  children: ReactNode;
}

export const MenuContent = forwardRef<HTMLDivElement, MenuContentProps>(
  ({ header, className = '', menuClassName = '', onKeyDown, children, ...props }, ref) => {
    const { open, setOpen, triggerId, menuId, menuRef } = useMenuContext('MenuContent');

    const setMenuRefs = useCallback(
      (node: HTMLDivElement | null) => {
        (menuRef as { current: HTMLDivElement | null }).current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref, menuRef]
    );

    if (!open) return null;

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;

      const items = getEnabledMenuItems(menuRef.current);
      if (items.length === 0) return;

      const activeIndex = items.findIndex((item) => item === document.activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIndex = activeIndex === -1 ? 0 : (activeIndex + 1) % items.length;
        items[nextIndex]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIndex =
          activeIndex === -1 ? items.length - 1 : (activeIndex - 1 + items.length) % items.length;
        items[prevIndex]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false, { restoreFocus: true });
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };

    if (header) {
      return (
        <div className={className} {...props}>
          <div role="presentation">{header}</div>
          <div
            ref={setMenuRefs}
            id={menuId}
            role="menu"
            aria-labelledby={triggerId}
            onKeyDown={handleKeyDown}
            className={menuClassName}
          >
            {children}
          </div>
        </div>
      );
    }

    return (
      <div
        ref={setMenuRefs}
        id={menuId}
        role="menu"
        aria-labelledby={triggerId}
        onKeyDown={handleKeyDown}
        className={cn(className, menuClassName)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

MenuContent.displayName = 'MenuContent';

export type MenuItemProps<T extends ElementType = 'button'> = {
  /** Element or component to render (e.g., "button", "a", or React Router Link) */
  as?: T;
  /** Whether clicking the item should close the menu (default: true) */
  closeOnSelect?: boolean;
  /** Tab index for the menu item (default: -1 for roving/managed menu focus) */
  tabIndex?: number;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'role' | 'tabIndex'>;

export function MenuItem<T extends ElementType = 'button'>({
  as,
  closeOnSelect = true,
  onClick,
  tabIndex = -1,
  children,
  ...props
}: MenuItemProps<T>) {
  const { setOpen } = useMenuContext('MenuItem');
  const Component = (as ?? 'button') as ElementType;
  const extraProps =
    Component === 'button' && !('type' in props) ? { type: 'button' } : {};

  return (
    <Component
      role="menuitem"
      tabIndex={tabIndex}
      {...extraProps}
      {...props}
      onClick={(e: unknown) => {
        if (typeof onClick === 'function') {
          onClick(e);
        }
        if (closeOnSelect) {
          setOpen(false);
        }
      }}
    >
      {children}
    </Component>
  );
}
