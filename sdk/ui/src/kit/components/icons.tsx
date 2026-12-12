/* Inline SVG icon set (no @mui/icons-material in the sandbox). One `Icon` component + the `ICONS` map of 24x24 paths.
 * Stroke icons by default (round caps/joins, currentColor); `f` marks filled glyphs; `w` overrides stroke width (dots). */
import IconButton from '@mui/material@5.18.0/IconButton';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import type { ReactNode } from 'react';

interface Glyph { d: string; f?: boolean; w?: number }
const g = (d: string, o: Omit<Glyph, 'd'> = {}): Glyph => ({ d, ...o });
const CIRCLE = 'M12 3a9 9 0 100 18 9 9 0 000-18z';
const TRI = 'M12 4l9.5 16.5h-19L12 4z';

export const ICONS = {
  add: g('M12 5v14M5 12h14'), minus: g('M5 12h14'),
  edit: g('M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'),
  delete: g('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'),
  close: g('M6 6l12 12M18 6L6 18'),
  check: g('M5 12.5l4.5 4.5L19 7.5'),
  'check-circle': g(`${CIRCLE}M8 12.5l3 3 5-6`),
  warning: g(`${TRI}M12 10v4M12 17.2v.3`),
  'alert-triangle': g(`${TRI}M12 10v4M12 17.2v.3`),
  error: g(`${CIRCLE}M9 9l6 6M15 9l-6 6`),
  info: g(`${CIRCLE}M12 11v5.5M12 7.8v.3`),
  help: g(`${CIRCLE}M9.6 9.6a2.5 2.5 0 114.6 1.3c-.8 1-2.2 1.4-2.2 3M12 17v.3`),
  search: g('M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20'),
  filter: g('M4 5h16l-6 8v6l-4-2v-4L4 5z'),
  sort: g('M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4'),
  refresh: g('M20 12a8 8 0 11-2.4-5.7M20 4v5h-5'),
  download: g('M12 4v11M7 11l5 5 5-5M5 20h14'),
  upload: g('M12 16V5M7 9l5-5 5 5M5 20h14'),
  copy: g('M9 9h11v11H9zM5 15V4h11'),
  link: g('M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1'),
  external: g('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'),
  'chevron-up': g('M6 15l6-6 6 6'), 'chevron-down': g('M6 9l6 6 6-6'), 'chevron-left': g('M15 6l-6 6 6 6'), 'chevron-right': g('M9 6l6 6-6 6'),
  'chevrons-left': g('M11 6l-6 6 6 6M18 6l-6 6 6 6'), 'chevrons-right': g('M13 6l6 6-6 6M6 6l6 6-6 6'),
  expand: g('M7 9l5-5 5 5M7 15l5 5 5-5'), collapse: g('M7 4l5 5 5-5M7 20l5-5 5 5'),
  menu: g('M4 6h16M4 12h16M4 18h16'),
  'more-horiz': g('M5 12h.01M12 12h.01M19 12h.01', { w: 3 }), 'more-vert': g('M12 5h.01M12 12h.01M12 19h.01', { w: 3 }),
  settings: g('M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6'),
  user: g('M12 4a4 4 0 100 8 4 4 0 000-8zM4.5 20c0-3.8 3.4-6 7.5-6s7.5 2.2 7.5 6'),
  users: g('M9 5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM2.5 19c0-3.5 3-5 6.5-5s6.5 1.5 6.5 5M16 5.2a3.5 3.5 0 010 6.6M18 14.3c2 .7 3.5 2 3.5 4.7'),
  calendar: g('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'),
  clock: g(`${CIRCLE}M12 7v5l3 2`),
  bell: g('M6 17v-6a6 6 0 0112 0v6l2 2H4l2-2zM10 21h4'),
  star: g('M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8L12 3.5z'),
  'star-filled': g('M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8L12 3.5z', { f: true }),
  pin: g('M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 15v6'),
  eye: g('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z'),
  'eye-off': g('M3 3l18 18M10.6 6.1A9.6 9.6 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.5 7.5A17 17 0 002 12s4 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 004.2 4.2'),
  lock: g('M6 11h12v9H6zM8 11V8a4 4 0 018 0v3'),
  unlock: g('M6 11h12v9H6zM8 11V8a4 4 0 017.5-1.5'),
  play: g('M7 4.5l12 7.5-12 7.5v-15z', { f: true }),
  pause: g('M6 5h4v14H6zM14 5h4v14h-4z', { f: true }),
  stop: g('M6 6h12v12H6z', { f: true }),
  'drag-handle': g('M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', { w: 3 }),
  send: g('M21 3L10 14M21 3l-7 18-4-8-8-4 19-6z'),
  attach: g('M20 11l-8 8a5 5 0 01-7-7l9-9a3.5 3.5 0 015 5l-9 9a2 2 0 01-3-3l8-8'),
  image: g('M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 8.5h.01'),
  file: g('M6 3h8l5 5v13H6zM14 3v5h5'),
  folder: g('M3 6h6l2 2h10v11H3z'),
  home: g('M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6'),
  dashboard: g('M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z'),
  chart: g('M4 4v16h16M8 16v-4M12 16V8M16 16v-6'),
  table: g('M3 5h18v14H3zM3 10h18M3 15h18M9 5v14'),
  list: g('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', { w: 2.5 }),
  grid: g('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'),
  factory: g('M3 20V11l6 3v-3l6 3V5h4v15H3zM7 17h2M12 17h2'),
  machine: g('M6 6h12v12H6zM9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4'),
  box: g('M3 8l9-5 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8'),
  wrench: g('M14.5 6a4 4 0 005.2 5.2L10 21a2.2 2.2 0 01-3-3l9.7-9.7A4 4 0 0014.5 6z'),
  bolt: g('M13 3L5 14h6l-1 7 8-11h-6l1-7z'),
  tag: g('M3 12V4h8l10 10-8 8L3 12zM7.5 8h.01', { w: 2.5 }),
  undo: g('M9 7L4 12l5 5M4 12h10a6 6 0 010 8h-3'),
  redo: g('M15 7l5 5-5 5M20 12H10a6 6 0 000 8h3'),
  save: g('M5 4h12l2 2v14H5zM8 4v5h8M8 20v-6h8v6'),
  sun: g('M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1'),
  moon: g('M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z'),
  'arrow-up': g('M12 19V5M6 11l6-6 6 6'), 'arrow-down': g('M12 5v14M6 13l6 6 6-6'), 'arrow-left': g('M19 12H5M11 6l-6 6 6 6'), 'arrow-right': g('M5 12h14M13 6l6 6-6 6'),
  'trending-up': g('M3 17l6-6 4 4 8-8M15 7h6v6'), 'trending-down': g('M3 7l6 6 4-4 8 8M15 17h6v-6'),
  'panel-left': g('M3 5h18v14H3zM9 5v14'), 'panel-right': g('M3 5h18v14H3zM15 5v14'),
  maximize: g('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  command: g('M9 9V6.5A2.5 2.5 0 106.5 9H9zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1117.5 9H15zm0 0v6m0 0h2.5a2.5 2.5 0 11-2.5 2.5V15zm0 0H9m0 0H6.5A2.5 2.5 0 109 17.5V15z'),
  history: g('M3 12a9 9 0 109-9 9 9 0 00-7 3.5M3 4v4h4M12 7v5l3 2'),
  flag: g('M5 21V4M5 4h11l-2 4 2 4H5'),
  building: g('M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18'),
  truck: g('M2 6h11v10H2zM13 9h4l4 4v3h-8M6.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z'),
  thermometer: g('M10 14V5a2 2 0 114 0v9a4 4 0 11-4 0z'),
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconProps {
  name: IconName;
  size?: number | string;
  /** Any CSS color; defaults to currentColor. */
  color?: string;
  /** Accessible name. Omit for decorative icons (aria-hidden). */
  title?: string;
  strokeWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function Icon({ name, size = 20, color, title, strokeWidth = 2, className, style }: IconProps) {
  const glyph: Glyph = ICONS[name] || ICONS.help;
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} className={className}
      fill={glyph.f ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={glyph.w ?? strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title} focusable="false"
      style={{ flex: 'none', display: 'inline-block', verticalAlign: 'middle', color, ...style }}
    >
      {title ? <title>{title}</title> : null}
      <path d={glyph.d} />
    </svg>
  );
}

export interface IconActionProps {
  icon: IconName;
  /** Required: icon-only buttons need a name (also the tooltip text). */
  label: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'small' | 'medium' | 'large';
  disabled?: boolean;
  /** Tooltip override (e.g. a disabled reason). Pass false to skip the tooltip. */
  tooltip?: ReactNode | false;
  iconSize?: number;
  color?: 'default' | 'primary' | 'error' | 'inherit';
  sx?: SxProps<Theme>;
  'aria-pressed'?: boolean;
  'aria-expanded'?: boolean;
  'aria-haspopup'?: boolean | 'menu' | 'dialog' | 'listbox';
  'aria-controls'?: string;
  id?: string;
}

/** Icon-only button with tooltip, theme-sized per density (touch = 56px). */
export function IconAction({ icon, label, onClick, size, disabled, tooltip, iconSize = 20, color = 'default', sx, ...aria }: IconActionProps) {
  const btn = (
    <IconButton aria-label={label} onClick={onClick} size={size} disabled={disabled} color={color === 'default' ? undefined : (color as any)} sx={sx} {...aria}>
      <Icon name={icon} size={iconSize} />
    </IconButton>
  );
  if (tooltip === false) return btn;
  return <Tooltip title={tooltip ?? label} describeChild>{disabled ? <span style={{ display: 'inline-flex' }}>{btn}</span> : btn}</Tooltip>;
}
