import type { SVGProps } from 'react';

/**
 * Self-contained local SVG icon subset replacing Google Fonts Material Symbols
 * so RepoStitch renders crisp icons offline with zero external CDN requests.
 */
const ICON_PATHS: Record<string, string> = {
  account_tree: 'M5 5h4v4H5zM15 4h4v4h-4zM15 16h4v4h-4zM9 7h6M12 7v11h3',
  add: 'M12 5v14M5 12h14',
  add_link: 'M10 13a4 4 0 0 1 0-6l2-2a4 4 0 0 1 5.66 5.66l-1.5 1.5M14 11a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-5.66-5.66l1.5-1.5M18 16v6M15 19h6',
  auto_awesome: 'M12 3l1.8 4.8L19 9.5l-5.2 1.7L12 16l-1.8-4.8L5 9.5l5.2-1.7L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z',
  auto_fix_high: 'M4 20L15 9M12 6l3 3M17 3l.8 2.2L20 6l-2.2.8L17 9l-.8-2.2L14 6l2.2-.8L17 3zM7 4l.6 1.4L9 6l-1.4.6L7 8l-.6-1.4L5 6l1.4-.6L7 4z',
  bookmark_add: 'M6 4h10a2 2 0 0 1 2 2v14l-7-4-7 4V6a2 2 0 0 1 2-2zM11 8v4M9 10h4',
  check: 'M5 13l4 4L19 7',
  check_box: 'M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5zM8 12l3 3 5-6',
  check_box_outline_blank: 'M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5z',
  check_circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 12.5l2.5 2.5 4.5-5',
  cleaning_services: 'M15 3l3 3-6 6-3-3 6-6zM9 9l-5 5v6h10l3-3',
  close: 'M6 6l12 12M18 6L6 18',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  content_copy: 'M9 9h10v11H9zM5 15H4V4h11v1',
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  dataset: 'M4 5h16v14H4zM8 9h3v3H8zM13 9h3v3h-3zM8 14h3v2H8zM13 14h3v2h-3z',
  delete_sweep: 'M4 7h11M6 7l1 12h6l1-12M9 4h3M16 11h5M16 15h4M16 19h3',
  design_services: 'M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3',
  desktop_windows: 'M3 5h18v12H3zM9 20h6M12 17v3',
  download: 'M12 4v11M7 11l5 5 5-5M5 19h14',
  drag_indicator: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01',
  error_outline: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16h.01',
  expand_less: 'M6 15l6-6 6 6',
  expand_more: 'M6 9l6 6 6-6',
  fit_screen: 'M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3M8 9h8v6H8z',
  folder_code: 'M3 6h6l2 2h10v10H3V6zM10 12l-2 2 2 2M14 12l2 2-2 2',
  folder_zip: 'M3 6h6l2 2h10v10H3V6zM12 8v10M11 11h2M11 14h2',
  fork_right: 'M8 5v14M8 14c0-3 3-4 7-4h3M15 7l3 3-3 3',
  ios_share: 'M12 3v12M8 7l4-4 4 4M5 11v9h14v-9',
  key: 'M7.5 15a4.5 4.5 0 1 1 3.9-6.7L21 8.3V12h-2v2h-3v-2h-4.6A4.5 4.5 0 0 1 7.5 15z',
  link: 'M10 13a4 4 0 0 1 0-6l2-2a4 4 0 0 1 5.66 5.66l-1.5 1.5M14 11a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-5.66-5.66l1.5-1.5',
  neurology: 'M9 5a4 4 0 0 0-4 4v4a4 4 0 0 0 4 4h1V5H9zM15 5a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-1V5h1zM10 9h4M10 13h4',
  notes: 'M4 6h16M4 11h16M4 16h10',
  open_in_new: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  palette: 'M12 3a9 9 0 0 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5 4 4 0 0 0-4-4h-5z',
  payments: 'M3 7h15v10H3zM6 12h.01M10.5 12a1.5 1.5 0 1 0 0 .01M21 9v10H7',
  play_arrow: 'M7 5l12 7-12 7V5z',
  progress_activity: 'M12 3a9 9 0 1 1-9 9',
  refresh: 'M20 11a8 8 0 1 0-2 5.3M20 4v7h-7',
  remove: 'M5 12h14',
  replay: 'M4 12a8 8 0 1 0 2.3-5.6L4 9M4 4v5h5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2',
  smart_toy: 'M12 3v3M5 9h14v10H5zM9 13h.01M15 13h.01M9 16h6',
  smartphone: 'M7 3h10v18H7zM11 18h2',
  stop_circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9h6v6H9z',
  sync: 'M17 8l3 3-3 3M20 11H9a4 4 0 0 0-3.5 2M7 16l-3-3 3-3M4 13h11a4 4 0 0 0 3.5-2',
  table_view: 'M4 5h16v14H4zM4 10h16M10 10v9M15 10v9',
  tablet_mac: 'M5 3h14v18H5zM11.5 18h1',
  terminal: 'M4 5h16v14H4zM8 10l3 2.5L8 15M13 15h4',
  tune: 'M4 7h16M4 17h16M9 5v4M15 15v4M4 12h16M12 10v4',
  undo: 'M9 7L4 12l5 5M4 12h11a4 4 0 0 1 0 8h-2',
  upload_file: 'M6 3h8l4 4v14H6V3zM12 16v-5M9.5 13.5L12 11l2.5 2.5',
  verified_user: 'M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3zM9 12l2 2 4-4',
  visibility: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  visibility_off: 'M3 3l18 18M10.5 6.2A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3.2 4M6.5 6.8C4 8.5 2.5 12 2.5 12s3.5 6 9.5 6c1.5 0 2.8-.3 4-.9',
  web: 'M3 5h18v14H3zM3 9h18M9 9v10',
};

interface MaterialIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  name: string;
}

export function MaterialIcon({ name, className = '', ...rest }: MaterialIconProps) {
  const path = ICON_PATHS[name] ?? 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
      className={`inline-block w-[1em] h-[1em] align-middle shrink-0 ${className}`.trim()}
      {...rest}
    >
      <path d={path} />
    </svg>
  );
}
