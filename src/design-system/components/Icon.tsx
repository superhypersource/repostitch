import type { ReactNode, SVGProps } from 'react';

const BASE_PATHS = {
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
  layers: (
    <>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 13l9 5 9-5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0112 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M15 20a5 5 0 015-4" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13" />
      <circle cx="3.5" cy="6" r="1" />
      <circle cx="3.5" cy="12" r="1" />
      <circle cx="3.5" cy="18" r="1" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="3.5" />
      <path d="M10.5 12.5L20 3M16 7l2 2M13 10l2 2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4 21a8 8 0 0116 0" />
    </>
  ),
  book: (
    <>
      <path d="M4 5a2 2 0 012-2h13v18H6a2 2 0 01-2-2V5z" />
      <path d="M8 3v18" />
    </>
  ),
  check: <path d="M20 6L9 17l-5-5" />,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  plus: <path d="M12 5v14M5 12h14" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUpRight: <path d="M7 17L17 7M9 7h8v8" />,
  external: (
    <>
      <path d="M14 4h6v6" />
      <path d="M20 4L10 14" />
      <path d="M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 010 18M12 3a15 15 0 000 18" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 118 0v3" />
    </>
  ),
  zap: <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />,
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9l3 3-3 3M13 15h4" />
    </>
  ),
  building: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2M10 21v-3h4v3" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </>
  ),
  mapPin: (
    <>
      <path d="M12 21s7-5.5 7-12a7 7 0 10-14 0c0 6.5 7 12 7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" />
    </>
  ),
  star: <path d="M12 3l2.9 5.9 6.1.9-4.5 4.3 1.1 6.4L12 17.8 6.4 20.4l1.1-6.4L3 9.7l6.1-.9L12 3z" />,
  gitBranch: (
    <>
      <circle cx="6" cy="5" r="2.5" />
      <circle cx="6" cy="19" r="2.5" />
      <circle cx="18" cy="7" r="2.5" />
      <path d="M6 7.5v9M18 9.5c0 4-4 4.5-8 4.5-2 0-3 .5-4 1.5" />
    </>
  ),
  code: <path d="M8 8l-4 4 4 4M16 8l4 4-4 4" />,
  scale: (
    <path d="M12 3v18M5 21h14M7 7h10M7 7l-3 6a3 3 0 006 0L7 7zM17 7l-3 6a3 3 0 006 0l-3-6z" />
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
      <path d="M14 3v5h5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3l9 16H3L12 3z" />
      <path d="M12 9v5M12 17v.5" />
    </>
  ),
  activity: <path d="M3 12h4l3 8 4-16 3 8h4" />,
  server: (
    <>
      <rect x="3" y="4" width="18" height="7" rx="1.5" />
      <rect x="3" y="13" width="18" height="7" rx="1.5" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 19h16" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 012-2h10" />
    </>
  ),
  trash: (
    <path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M6 7l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13" />
  ),
  play: <path d="M7 4l13 8-13 8V4z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  refresh: (
    <>
      <path d="M3 12a9 9 0 0115.5-6.2L21 8" />
      <path d="M21 3v5h-5M21 12a9 9 0 01-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 007 0l2-2a5 5 0 00-7-7l-1 1" />
      <path d="M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l1-1" />
    </>
  ),
  account_tree: (
    <>
      <rect x="3" y="4" width="6" height="5" rx="1" />
      <rect x="15" y="4" width="6" height="5" rx="1" />
      <rect x="15" y="15" width="6" height="5" rx="1" />
      <path d="M9 6.5h6M12 6.5V17.5h3" />
    </>
  ),
  add_link: (
    <>
      <path d="M9 17H7a5 5 0 010-10h2" />
      <path d="M15 7h2a5 5 0 014.6 7" />
      <path d="M8 12h6" />
      <path d="M18 15v6M15 18h6" />
    </>
  ),
  auto_fix_high: (
    <>
      <path d="M15 4l5 5-11 11-5-5L15 4z" />
      <path d="M12.5 6.5l5 5" />
      <path d="M5 4v3M3.5 5.5h3M19 14v3M17.5 15.5h3" />
    </>
  ),
  bookmark_add: (
    <>
      <path d="M19 21l-7-4-7 4V5a2 2 0 012-2h6" />
      <path d="M18 3v6M15 6h6" />
    </>
  ),
  check_box: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M8 12l2.8 2.8L16.5 9" />
    </>
  ),
  check_box_outline_blank: <rect x="3" y="3" width="18" height="18" rx="3" />,
  check_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.2l2.3 2.3 4.7-4.8" />
    </>
  ),
  cleaning_services: (
    <>
      <path d="M14 3v5" />
      <path d="M9 8h10a2 2 0 012 2v1H7v-1a2 2 0 012-2z" />
      <path d="M7 11l-2 10h14l-2-10" />
      <path d="M10 15v6M14 15v6" />
    </>
  ),
  dataset: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <rect x="7" y="7" width="3.5" height="3.5" rx="0.5" />
      <rect x="13.5" y="7" width="3.5" height="3.5" rx="0.5" />
      <rect x="7" y="13.5" width="3.5" height="3.5" rx="0.5" />
      <rect x="13.5" y="13.5" width="3.5" height="3.5" rx="0.5" />
    </>
  ),
  delete_sweep: (
    <>
      <path d="M3 6h10M5 6l1 13a1 1 0 001 1h4a1 1 0 001-1l1-13M6.5 6V4.5a1 1 0 011-1h1a1 1 0 011 1V6" />
      <path d="M15 10h6M15 14h5M15 18h3" />
    </>
  ),
  design_services: (
    <>
      <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l2.6-2.6a1 1 0 000-1.4l-1.6-1.6a1 1 0 00-1.4 0l-2.6 2.6z" />
      <path d="M14.7 6.3L4 17v3h3L17.7 9.3" />
      <path d="M3 7l4-4 3 3-4 4-3-3zM14 18l3-3 4 4-3 3-4-4z" />
    </>
  ),
  desktop_windows: (
    <>
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  drag_indicator: (
    <>
      <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16v.5" />
    </>
  ),
  expand_less: <path d="M6 15l6-6 6 6" />,
  expand_more: <path d="M6 9l6 6 6-6" />,
  fit_screen: (
    <>
      <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3" />
      <rect x="8" y="8" width="8" height="8" rx="1" />
    </>
  ),
  folder_code: (
    <>
      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      <path d="M10 11.5L8 13.5l2 2M14 11.5l2 2-2 2" />
    </>
  ),
  folder_zip: (
    <>
      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      <path d="M14 9v10M12.5 11h1.5M14 13h1.5M12.5 15h1.5M14 17h1.5" />
    </>
  ),
  ios_share: (
    <>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
    </>
  ),
  neurology: (
    <>
      <path d="M9.5 4a3.5 3.5 0 00-3.3 4.6A3.5 3.5 0 005 15a3.5 3.5 0 004.5 4.8V4z" />
      <path d="M14.5 4a3.5 3.5 0 013.3 4.6A3.5 3.5 0 0119 15a3.5 3.5 0 01-4.5 4.8V4z" />
      <path d="M9.5 9.5h5M9.5 14.5h5" />
    </>
  ),
  notes: <path d="M4 6h16M4 12h16M4 18h10" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 000 18h1.5a2.5 2.5 0 002.5-2.5c0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6a2 2 0 012-2H19a2 2 0 002-2 8.3 8.3 0 00-9-8.3z" />
      <circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  progress_activity: <path d="M12 3a9 9 0 109 9" />,
  redo: (
    <>
      <path d="M21 7v6h-6" />
      <path d="M3 17a9 9 0 0115-6.7L21 13" />
    </>
  ),
  remove: <path d="M5 12h14" />,
  replay: (
    <>
      <path d="M3 7v5h5" />
      <path d="M3.5 12a8.5 8.5 0 102.5-6l-3 3" />
    </>
  ),
  rocket_launch: (
    <>
      <path d="M4.5 16.5c-1.5 1.3-2 3.5-2 3.5s2.2-.5 3.5-2a2.5 2.5 0 10-1.5-1.5z" />
      <path d="M12 15l-3-3a22 22 0 012-3.9A12.8 12.8 0 0121 3a12.8 12.8 0 01-5.1 10A22 22 0 0112 15z" />
      <path d="M9 12H4s.6-3 2-4c1.6-1.1 4-1 4-1M12 15v5s3-.6 4-2c1.1-1.6 1-4 1-4" />
    </>
  ),
  smart_toy: (
    <>
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M12 4v4M2 14h2M20 14h2" />
      <circle cx="9.5" cy="13.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="13.5" r="1.2" fill="currentColor" stroke="none" />
      <path d="M9.5 17h5" />
    </>
  ),
  smartphone: (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  stop_circle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
    </>
  ),
  table_view: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 10v10M15 10v10" />
    </>
  ),
  tablet_mac: (
    <>
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
      <path d="M11.5 18h1" />
    </>
  ),
  tune: (
    <>
      <path d="M4 6h7M15 6h5M4 12h11M19 12h1M4 18h4M12 18h8" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="17" cy="12" r="2" />
      <circle cx="10" cy="18" r="2" />
    </>
  ),
  undo: (
    <>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 00-15-6.7L3 13" />
    </>
  ),
  upload_file: (
    <>
      <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M12 17v-6M9.5 13.5L12 11l2.5 2.5" />
    </>
  ),
  visibility: (
    <>
      <path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  visibility_off: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6A3 3 0 0014.8 14.8" />
      <path d="M9.9 5.2A10.7 10.7 0 0112 5c6.2 0 10 7 10 7a17.7 17.7 0 01-3.3 4.2" />
      <path d="M6.6 6.6A17.7 17.7 0 002 12s3.8 7 10 7a10.4 10.4 0 004.5-1" />
    </>
  ),
  web: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M9 9v11" />
    </>
  ),
} as const satisfies Record<string, ReactNode>;

/**
 * Lightweight, dependency-free icon set used across the product.
 * Stroke-based, 24x24, currentColor — matches the design system.
 */
const PATHS: Record<string, ReactNode> = {
  ...BASE_PATHS,
  add: BASE_PATHS.plus,
  auto_awesome: BASE_PATHS.sparkles,
  close: BASE_PATHS.x,
  content_copy: BASE_PATHS.copy,
  dashboard: BASE_PATHS.grid,
  error_outline: BASE_PATHS.error,
  fork_right: BASE_PATHS.gitBranch,
  open_in_new: BASE_PATHS.external,
  payments: BASE_PATHS.card,
  play_arrow: BASE_PATHS.play,
  public: BASE_PATHS.globe,
  sync: BASE_PATHS.refresh,
  verified_user: BASE_PATHS.shield,
};

export type IconName = keyof typeof BASE_PATHS
  | 'add'
  | 'auto_awesome'
  | 'close'
  | 'content_copy'
  | 'dashboard'
  | 'error_outline'
  | 'fork_right'
  | 'open_in_new'
  | 'payments'
  | 'play_arrow'
  | 'public'
  | 'sync'
  | 'verified_user';

export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  name: IconName | (string & {});
  className?: string;
  strokeWidth?: number;
  /** Accessible label for informative icons. Omit for decorative icons (`aria-hidden="true"`). */
  label?: string;
}

export function Icon({
  name,
  className = 'w-4 h-4',
  strokeWidth = 1.7,
  label,
  ...rest
}: IconProps) {
  const accessibilityProps = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...accessibilityProps}
      {...rest}
    >
      {PATHS[name] ?? PATHS.grid}
    </svg>
  );
}
