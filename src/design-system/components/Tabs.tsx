/**
 * Tabs Primitive
 * WAI-ARIA compliant tablist, tab, and tabpanel primitives with roving tabIndex,
 * ArrowLeft / ArrowRight / Home / End keyboard navigation, and optional trailing action slot.
 */

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';

export interface TabsRenderApi<T extends string = string> {
  value: T;
  getTabId: (tabValue: T) => string;
  getPanelId: (tabValue: T) => string;
  getPanelProps: (tabValue: T) => {
    role: 'tabpanel';
    id: string;
    'aria-labelledby': string;
  };
}

interface TabsContextValue {
  value: string;
  onChange: (nextValue: string) => void;
  getTabId: (tabValue: string) => string;
  getPanelId: (tabValue: string) => string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext(componentName: string): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error(`${componentName} must be used within a <Tabs> component.`);
  }
  return ctx;
}

export interface TabsProps<T extends string = string> {
  /** Currently active tab value */
  value: T;
  /** Called when the active tab changes via click or keyboard navigation */
  onChange: (value: T) => void;
  /** Optional custom ID prefix; defaults to React useId() */
  idPrefix?: string;
  /** Children or render function receiving tab/panel ID helpers */
  children: ReactNode | ((api: TabsRenderApi<T>) => ReactNode);
}

export function Tabs<T extends string = string>({
  value,
  onChange,
  idPrefix,
  children,
}: TabsProps<T>) {
  const reactId = useId();
  const baseId = idPrefix ?? reactId;

  const getTabId = useCallback(
    (tabValue: string) => `${baseId}-tab-${tabValue}`,
    [baseId]
  );

  const getPanelId = useCallback(
    (tabValue: string) => `${baseId}-panel-${tabValue}`,
    [baseId]
  );

  const handleChange = useCallback(
    (nextValue: string) => {
      onChange(nextValue as T);
    },
    [onChange]
  );

  const contextValue = useMemo<TabsContextValue>(
    () => ({
      value,
      onChange: handleChange,
      getTabId,
      getPanelId,
    }),
    [value, handleChange, getTabId, getPanelId]
  );

  const renderApi = useMemo<TabsRenderApi<T>>(
    () => ({
      value,
      getTabId: (tabValue: T) => getTabId(tabValue),
      getPanelId: (tabValue: T) => getPanelId(tabValue),
      getPanelProps: (tabValue: T) => ({
        role: 'tabpanel',
        id: getPanelId(tabValue),
        'aria-labelledby': getTabId(tabValue),
      }),
    }),
    [value, getTabId, getPanelId]
  );

  return (
    <TabsContext.Provider value={contextValue}>
      {typeof children === 'function' ? children(renderApi) : children}
    </TabsContext.Provider>
  );
}

export interface TabListProps extends HTMLAttributes<HTMLDivElement> {
  /** Accessible label for the tablist (required unless aria-labelledby is provided) */
  'aria-label'?: string;
  /** Optional auxiliary action rendered outside role="tablist" to preserve valid ARIA children */
  trailingAction?: ReactNode;
  /** Optional classes for the outer flex container when trailingAction is provided */
  containerClassName?: string;
  /** Classes applied to the role="tablist" element */
  className?: string;
  children: ReactNode;
}

export const TabList = forwardRef<HTMLDivElement, TabListProps>(
  (
    {
      trailingAction,
      containerClassName = '',
      className = '',
      onKeyDown,
      children,
      ...props
    },
    ref
  ) => {
    const { onChange } = useTabsContext('TabList');
    const internalRef = useRef<HTMLDivElement | null>(null);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        internalRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;

      const listEl = internalRef.current;
      if (!listEl) return;

      const tabs = Array.from(
        listEl.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')
      );
      if (tabs.length === 0) return;

      const focusedIndex = tabs.findIndex((tab) => tab === document.activeElement);
      const selectedIndex =
        focusedIndex !== -1
          ? focusedIndex
          : tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
      const startIndex = selectedIndex === -1 ? 0 : selectedIndex;

      let nextIndex: number | null = null;
      if (e.key === 'ArrowRight') {
        nextIndex = (startIndex + 1) % tabs.length;
      } else if (e.key === 'ArrowLeft') {
        nextIndex = (startIndex - 1 + tabs.length) % tabs.length;
      } else if (e.key === 'Home') {
        nextIndex = 0;
      } else if (e.key === 'End') {
        nextIndex = tabs.length - 1;
      }

      if (nextIndex === null) return;

      e.preventDefault();
      const nextTab = tabs[nextIndex];
      const nextValue = nextTab.dataset.tabValue;
      if (nextValue !== undefined) {
        onChange(nextValue);
      }
      nextTab.focus();
    };

    const tabListElement = (
      <div
        ref={setRefs}
        role="tablist"
        onKeyDown={handleKeyDown}
        className={className}
        {...props}
      >
        {children}
      </div>
    );

    if (!trailingAction) {
      return tabListElement;
    }

    return (
      <div className={cn('flex items-center', containerClassName)}>
        {tabListElement}
        {trailingAction}
      </div>
    );
  }
);

TabList.displayName = 'TabList';

export interface TabProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value'> {
  /** Unique value identifying this tab */
  value: string;
  children: ReactNode;
}

export const Tab = forwardRef<HTMLButtonElement, TabProps>(
  ({ value, onClick, className = '', children, ...props }, ref) => {
    const ctx = useTabsContext('Tab');
    const isSelected = ctx.value === value;

    return (
      <button
        ref={ref}
        type="button"
        role="tab"
        id={ctx.getTabId(value)}
        aria-selected={isSelected}
        aria-controls={ctx.getPanelId(value)}
        tabIndex={isSelected ? 0 : -1}
        data-tab-value={value}
        onClick={(e) => {
          ctx.onChange(value);
          onClick?.(e);
        }}
        className={className}
        {...props}
      >
        {children}
      </button>
    );
  }
);

Tab.displayName = 'Tab';

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  /** Tab value that owns this panel */
  value: string;
  /** Keep panel mounted in DOM with hidden attribute when inactive (default: false) */
  keepMounted?: boolean;
  children: ReactNode;
}

export const TabPanel = forwardRef<HTMLDivElement, TabPanelProps>(
  ({ value, keepMounted = false, className = '', children, ...props }, ref) => {
    const ctx = useTabsContext('TabPanel');
    const isSelected = ctx.value === value;

    if (!isSelected && !keepMounted) {
      return null;
    }

    return (
      <div
        ref={ref}
        role="tabpanel"
        id={ctx.getPanelId(value)}
        aria-labelledby={ctx.getTabId(value)}
        hidden={!isSelected}
        className={className}
        {...props}
      >
        {children}
      </div>
    );
  }
);

TabPanel.displayName = 'TabPanel';
