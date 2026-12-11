/**
 * Tabs Component
 * Accessible segmented tablist primitive with roving tabindex and arrow-key navigation.
 * Open Design Principle: WAI-ARIA tablist pattern, keyboard-first, visible focus rings.
 */

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type TabsVariant = 'default' | 'primary' | 'subtle';
export type TabsSize = 'sm' | 'md';

export interface TabOption<T extends string = string> {
  /** Unique tab value */
  value: T;
  /** Visible tab label */
  label: ReactNode;
  /** Optional leading icon or dot */
  icon?: ReactNode;
  /** Optional disabled state */
  disabled?: boolean;
  /** Optional native title tooltip */
  title?: string;
}

export interface TabsProps<T extends string = string> {
  /** Available tab options */
  options: TabOption<T>[];
  /** Currently active tab value */
  value: T;
  /** Called when the user selects a tab */
  onChange: (value: T) => void;
  /** Accessible name for the tablist */
  'aria-label': string;
  /** Visual variant for the active tab */
  variant?: TabsVariant;
  /** Control density */
  size?: TabsSize;
  /** Distribute tabs evenly across container width */
  fullWidth?: boolean;
  /** Optional trailing element rendered inside the container after the tabs */
  trailing?: ReactNode;
  /** Additional className for the tablist container */
  className?: string;
  /** Additional className for each tab button */
  tabClassName?: string;
}

const sizeStyles: Record<TabsSize, string> = {
  sm: 'px-2 py-1 text-[11px] gap-1',
  md: 'px-2.5 py-1 text-label-md gap-1.5',
};

const activeVariantStyles: Record<TabsVariant, string> = {
  default: 'bg-surface-elevated text-on-surface border border-outline-strong',
  primary: 'bg-primary-soft text-on-primary-soft border border-primary/50',
  subtle: 'bg-primary text-on-primary border border-transparent shadow-[0_0_16px_rgba(139,92,246,0.35)]',
};

export function Tabs<T extends string = string>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  variant = 'default',
  size = 'md',
  fullWidth = false,
  trailing,
  className = '',
  tabClassName = '',
}: TabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx !== -1);

    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(currentIndex);
    let nextIndex: number | null = null;

    if (e.key === 'ArrowRight') {
      nextIndex = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (e.key === 'ArrowLeft') {
      nextIndex = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      nextIndex = enabledIndices[0];
    } else if (e.key === 'End') {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex !== null) {
      e.preventDefault();
      onChange(options[nextIndex].value);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 p-0.5 rounded bg-surface border border-outline',
        fullWidth && 'flex w-full',
        className
      )}
    >
      {options.map((option, idx) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={option.disabled}
            title={option.title}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex items-center justify-center rounded-sm font-label whitespace-nowrap transition-colors duration-[150ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed',
              sizeStyles[size],
              fullWidth && 'flex-1 min-w-0',
              active
                ? activeVariantStyles[variant]
                : 'border border-transparent text-on-surface-muted hover:text-on-surface',
              tabClassName
            )}
          >
            {option.icon && (
              <span className="shrink-0 inline-flex items-center" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
      {trailing}
    </div>
  );
}
