/**
 * Icon Component
 * Lightweight, dependency-free stroke-based SVG icon primitive.
 *
 * Open Design Principle: Accessible by default (decorative unless `label` is provided),
 * uniform 1.75 stroke weight on a 24x24 viewBox, and standardized size scale tokens.
 */

import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

const PATHS = {
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  canvas: (
    <>
      <path d="M4 6h5l2 4h5l2-4h2" />
      <circle cx="6" cy="17" r="2" />
      <circle cx="18" cy="17" r="2" />
      <path d="M8 17h8" />
    </>
  ),
  layers: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>,
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0112 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M15 20a5 5 0 015-4" />
    </>
  ),
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>,
  shield: <><path d="M12 3l7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></>,
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13" />
      <circle cx="3.5" cy="6" r="1" />
      <circle cx="3.5" cy="12" r="1" />
      <circle cx="3.5" cy="18" r="1" />
    </>
  ),
  key: <><circle cx="8" cy="15" r="3.5" /><path d="M10.5 12.5L20 3M16 7l2 2M13 10l2 2" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M4 21a8 8 0 0116 0" /></>,
  book: <><path d="M4 5a2 2 0 012-2h13v18H6a2 2 0 01-2-2V5z" /><path d="M8 3v18" /></>,
  check: <path d="M20 6L9 17l-5-5" />,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  plus: <path d="M12 5v14M5 12h14" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUpRight: <path d="M7 17L17 7M9 7h8v8" />,
  external: <><path d="M14 4h6v6" /><path d="M20 4L10 14" /><path d="M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 010 18M12 3a15 15 0 000 18" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 118 0v3" /></>,
  zap: <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />,
  terminal: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9l3 3-3 3M13 15h4" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M10 21v-3h4v3" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  mapPin: <><path d="M12 21s7-5.5 7-12a7 7 0 10-14 0c0 6.5 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" /></>,
  star: <path d="M12 3l2.9 5.9 6.1.9-4.5 4.3 1.1 6.4L12 17.8 6.4 20.4l1.1-6.4L3 9.7l6.1-.9L12 3z" />,
  gitBranch: <><circle cx="6" cy="5" r="2.5" /><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="7" r="2.5" /><path d="M6 7.5v9M18 9.5c0 4-4 4.5-8 4.5-2 0-3 .5-4 1.5" /></>,
  code: <><path d="M8 8l-4 4 4 4M16 8l4 4-4 4" /></>,
  scale: <><path d="M12 3v18M5 21h14M7 7h10M7 7l-3 6a3 3 0 006 0L7 7zM17 7l-3 6a3 3 0 006 0l-3-6z" /></>,
  file: <><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3l9 16H3L12 3z" /><path d="M12 9v5M12 17v.5" /></>,
  activity: <path d="M3 12h4l3 8 4-16 3 8h4" />,
  server: <><rect x="3" y="4" width="18" height="7" rx="1.5" /><rect x="3" y="13" width="18" height="7" rx="1.5" /><path d="M7 7.5h.01M7 16.5h.01" /></>,
  sparkles: <><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" /></>,
  download: <><path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 19h16" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 012-2h10" /></>,
  trash: <><path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M6 7l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13" /></>,
  play: <path d="M7 4l13 8-13 8V4z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  refresh: <><path d="M3 12a9 9 0 0115.5-6.2L21 8" /><path d="M21 3v5h-5M21 12a9 9 0 01-15.5 6.2L3 16" /><path d="M3 21v-5h5" /></>,
  link: <><path d="M10 13a5 5 0 007 0l2-2a5 5 0 00-7-7l-1 1" /><path d="M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l1-1" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
export type IconSize = 'sm' | 'md' | 'lg';

export const ICON_SIZES: Record<IconSize, number> = {
  sm: 14,
  md: 16,
  lg: 20,
};

const SIZE_CLASSES: Record<IconSize, string> = {
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
};

const EXPLICIT_DIMENSION_CLASS = /\b(?:w|h|size)-/;

export interface IconProps {
  /** Icon glyph identifier */
  name: IconName | (string & {});
  /** Standardized size token: sm (14px), md (16px), lg (20px) */
  size?: IconSize;
  /** Accessible label for standalone semantic icons; omit for decorative icons */
  label?: string;
  /** Additional CSS classes */
  className?: string;
  /** SVG stroke width (defaults to 1.75) */
  strokeWidth?: number;
}

export function Icon({
  name,
  size,
  label,
  className,
  strokeWidth = 1.75,
}: IconProps) {
  const resolvedSize: IconSize = size ?? 'md';
  const px = ICON_SIZES[resolvedSize];
  const trimmedLabel = label?.trim();
  const isSemantic = Boolean(trimmedLabel);
  const applySizeClass = size !== undefined || !className || !EXPLICIT_DIMENSION_CLASS.test(className);
  const pathNode = (PATHS as Record<string, ReactNode>)[name] ?? PATHS.grid;

  return (
    <svg
      width={px}
      height={px}
      className={cn(applySizeClass && SIZE_CLASSES[resolvedSize], className)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(isSemantic
        ? { role: 'img' as const, 'aria-label': trimmedLabel }
        : { 'aria-hidden': true as const })}
    >
      {pathNode}
    </svg>
  );
}
