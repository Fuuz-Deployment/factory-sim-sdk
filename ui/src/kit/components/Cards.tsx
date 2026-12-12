/* Cards: SurfaceCard, InteractiveCard, KpiTile, StatCard, MetricGrid, EntityCard, ImageCard, CalloutBanner (+ tiny Sparkline).
 * Built on the .fz-card / .fz-interactive utility classes from KitTheme and --mes-* variables, so light/dark and density come for free. */
import { useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Collapse from '@mui/material@5.18.0/Collapse';
import Typography from '@mui/material@5.18.0/Typography';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import { Icon, IconAction } from './icons';
import type { IconName } from './icons';
import { focusRing, sv, toStatus, useControllable, useSizes } from './hooks';
import type { Tone } from './hooks';
import { StatusBadge } from './Status';
import { Avatar } from './Status';
import type { MesStatus } from '../theme/DenseTheme';
import { minOf, maxOf } from '../safeMath';

/* ------------------------------------------------------------------ SurfaceCard */
export interface SurfaceCardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: IconName;
  /** Header right side (buttons, menus). */
  actions?: ReactNode;
  footer?: ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (c: boolean) => void;
  /** Shows a skeleton body. */
  loading?: boolean;
  /** Shows an error body with optional retry. */
  error?: ReactNode;
  onRetry?: () => void;
  /** Remove body padding (tables, lists). */
  flush?: boolean;
  children?: ReactNode;
  sx?: SxProps<Theme>;
  id?: string;
}

export function SurfaceCard({ title, subtitle, icon, actions, footer, collapsible, defaultCollapsed = false, collapsed, onCollapsedChange, loading, error, onRetry, flush, children, sx, id }: SurfaceCardProps) {
  const [isCollapsed, setCollapsed] = useControllable(collapsed, defaultCollapsed, onCollapsedChange);
  const { touch } = useSizes();
  const hasHeader = title || subtitle || actions || collapsible;
  const bodyId = `${id || 'sc'}-body-${String(title).replace(/\W+/g, '')}`;
  const headerInner = (
    <>
      {icon ? <Icon name={icon} size={20} color="var(--mes-primary-graphic)" /> : null}
      <Box sx={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
        {title ? <Typography variant="subtitle1" component="h3" sx={{ lineHeight: 1.3 }} noWrap>{title}</Typography> : null}
        {subtitle ? <Typography variant="caption" color="text.secondary" component="div" noWrap>{subtitle}</Typography> : null}
      </Box>
    </>
  );
  return (
    <Box id={id} className="fz-card" sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, ...(sx as object) }}>
      {hasHeader ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1, minHeight: touch ? 64 : 48, borderBottom: isCollapsed ? 'none' : '1px solid var(--mes-divider)' }}>
          {collapsible ? (
            <Box component="button" type="button" onClick={() => setCollapsed(!isCollapsed)} aria-expanded={!isCollapsed} aria-controls={bodyId}
              sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0, minHeight: touch ? 48 : 32, cursor: 'pointer', borderRadius: 1, ...focusRing, '&:hover': { color: 'var(--mes-primary-text)' } }}>
              <Icon name="chevron-down" size={18} style={{ transform: isCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />
              {headerInner}
            </Box>
          ) : <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0 }}>{headerInner}</Box>}
          {actions ? <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flex: 'none' }}>{actions}</Box> : null}
        </Box>
      ) : null}
      <Collapse in={!isCollapsed} unmountOnExit={false} id={bodyId}>
        <Box sx={{ p: flush ? 0 : 2, flex: 1, minWidth: 0 }} aria-busy={loading || undefined}>
          {error ? (
            <Box role="alert" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: 'var(--mes-status-error-fg)', p: flush ? 2 : 0 }}>
              <Icon name="error" size={22} />
              <Typography variant="body2" sx={{ flex: 1, color: 'text.primary' }}>{error}</Typography>
              {onRetry ? <Button size="small" variant="outlined" onClick={onRetry} startIcon={<Icon name="refresh" size={16} />}>Retry</Button> : null}
            </Box>
          ) : loading ? (
            <Box sx={{ display: 'grid', gap: 1.25, p: flush ? 2 : 0 }} aria-label="Loading">
              <Box className="fz-skeleton" sx={{ height: 16, width: '55%' }} /><Box className="fz-skeleton" sx={{ height: 14 }} /><Box className="fz-skeleton" sx={{ height: 14, width: '80%' }} />
            </Box>
          ) : children}
        </Box>
        {footer ? <Box sx={{ px: 2, py: 1, borderTop: '1px solid var(--mes-divider)', display: 'flex', alignItems: 'center', gap: 1, justifyContent: 'flex-end', backgroundColor: 'var(--mes-bg-row-alt)', borderRadius: '0 0 var(--mes-radius-card) var(--mes-radius-card)' }}>{footer}</Box> : null}
      </Collapse>
    </Box>
  );
}

/* ------------------------------------------------------------------ InteractiveCard */
export interface InteractiveCardProps {
  onClick?: (e: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => void;
  selected?: boolean;
  disabled?: boolean;
  /** 'button' (default) activates; 'option' announces selection (use inside a listbox) ; 'radio' for single-choice card pickers. */
  role?: 'button' | 'option' | 'radio' | 'checkbox';
  children?: ReactNode;
  sx?: SxProps<Theme>;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

export function InteractiveCard({ onClick, selected, disabled, role = 'button', children, sx, ...aria }: InteractiveCardProps) {
  const selectable = role !== 'button';
  const key = (e: KeyboardEvent<HTMLElement>) => {
    if (disabled || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(e); }
  };
  return (
    <Box
      className="fz-card fz-interactive" role={role} tabIndex={disabled ? -1 : 0}
      aria-pressed={role === 'button' && selected !== undefined ? selected : undefined}
      aria-selected={role === 'option' ? !!selected : undefined}
      aria-checked={role === 'radio' || role === 'checkbox' ? !!selected : undefined}
      aria-disabled={disabled || undefined}
      onClick={(e: MouseEvent<HTMLElement>) => { if (!disabled) onClick?.(e); }} onKeyDown={key}
      sx={{
        p: 2, minWidth: 0, position: 'relative', textAlign: 'left',
        ...(selected ? { borderColor: 'var(--mes-indicator)', backgroundColor: 'var(--mes-bg-selected) !important', boxShadow: 'inset 4px 0 0 var(--mes-indicator)' } : null),
        ...(disabled ? { opacity: 0.55, cursor: 'not-allowed', pointerEvents: 'none' } : null),
        ...(selectable && selected ? { '&::after': { content: '""', position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--mes-indicator)' } } : null),
        ...(sx as object),
      }}
      {...aria}
    >{children}</Box>
  );
}

/* ------------------------------------------------------------------ Sparkline + KpiTile */
export function Sparkline({ data, width = 96, height = 28, color = 'var(--mes-chart-1)', fill = true, label }: { data: number[]; width?: number; height?: number; color?: string; fill?: boolean; label?: string }) {
  if (data.length < 2) return null;
  const lo = minOf(data), hi = maxOf(data), span = hi - lo || 1, pad = 2;
  const pts = data.map((v, i) => [pad + (i / (data.length - 1)) * (width - pad * 2), height - pad - ((v - lo) / span) * (height - pad * 2)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ display: 'block', overflow: 'visible' }}>
      {fill ? <path d={`${line}L${pts[pts.length - 1][0]} ${height}L${pts[0][0]} ${height}Z`} fill={color} opacity={0.14} /> : null}
      <path d={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}

export type KpiSize = 'sm' | 'md' | 'lg' | 'hmi';
export interface KpiTileProps {
  label: ReactNode;
  value?: ReactNode;
  unit?: ReactNode;
  /** Change vs. previous period, in percent (or any unit via deltaSuffix). Sign decides the arrow. */
  delta?: number;
  deltaSuffix?: string;
  deltaLabel?: string;
  /** Which direction is good: 'up' (OEE, throughput) or 'down' (scrap, downtime). Colors the delta. */
  goodDirection?: 'up' | 'down';
  /** Accent color of the left rail + value. */
  status?: Tone;
  /** Colors the value itself with the status (default false: keep text neutral, rail only). */
  colorValue?: boolean;
  sparkline?: ReactNode;
  loading?: boolean;
  size?: KpiSize;
  /** Footer text, e.g. target. */
  caption?: ReactNode;
  onClick?: () => void;
  sx?: SxProps<Theme>;
}
const KPI_VARIANT: Record<KpiSize, string> = { sm: 'kpiSm', md: 'kpiMd', lg: 'kpiLg', hmi: 'kpiHmi' };

export function KpiTile({ label, value, unit, delta, deltaSuffix = '%', deltaLabel, goodDirection = 'up', status, colorValue, sparkline, loading, size = 'md', caption, onClick, sx }: KpiTileProps) {
  const st = status ? toStatus(status) : undefined;
  const dir = delta == null || delta === 0 ? 'flat' : delta > 0 ? 'up' : 'down';
  const good = dir === 'flat' ? 'neutral' : dir === goodDirection ? 'ok' : 'error';
  const dc = sv(good as MesStatus);
  const body = (
    <>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', mb: size === 'hmi' ? 1 : 0.5 }} noWrap>{label}</Typography>
      {loading ? (
        <Box aria-label="Loading" role="status"><Box className="fz-skeleton" sx={{ height: size === 'hmi' ? 80 : size === 'lg' ? 52 : size === 'md' ? 36 : 24, width: '60%', my: 0.5 }} /></Box>
      ) : (
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}>
          <Typography component="div" variant={KPI_VARIANT[size] as any} sx={{ color: colorValue && st ? sv(st).fg : 'text.primary', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{value ?? '-'}</Typography>
          {unit ? <Typography component="span" variant={size === 'sm' ? 'body2' : size === 'hmi' ? 'h4' : 'body1'} sx={{ color: 'text.secondary' }}>{unit}</Typography> : null}
        </Box>
      )}
      {(delta != null || sparkline || caption) && !loading ? (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mt: 0.75, minHeight: 24 }}>
          <Box sx={{ minWidth: 0 }}>
            {delta != null ? (
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: dc.fg, fontWeight: 600, fontSize: size === 'hmi' ? 24 : 13 }} aria-label={`${delta > 0 ? 'Up' : delta < 0 ? 'Down' : 'No change'} ${Math.abs(delta)}${deltaSuffix}${deltaLabel ? ' ' + deltaLabel : ''}, ${good === 'ok' ? 'favorable' : good === 'error' ? 'unfavorable' : 'neutral'}`}>
                {dir !== 'flat' ? <Icon name={dir === 'up' ? 'arrow-up' : 'arrow-down'} size={size === 'hmi' ? 28 : 14} strokeWidth={2.5} /> : <Icon name="minus" size={14} />}
                <span aria-hidden>{Math.abs(delta)}{deltaSuffix}</span>
                {deltaLabel ? <Box component="span" aria-hidden sx={{ color: 'text.secondary', fontWeight: 400 }}>{deltaLabel}</Box> : null}
              </Box>
            ) : null}
            {caption ? <Typography variant="caption" color="text.secondary" component="div" noWrap>{caption}</Typography> : null}
          </Box>
          {sparkline ? <Box sx={{ flex: 'none' }}>{sparkline}</Box> : null}
        </Box>
      ) : null}
    </>
  );
  const rail = st ? { boxShadow: `inset 5px 0 0 ${sv(st).graphic}` } : null;
  const pad = size === 'hmi' ? 3 : size === 'sm' ? 1.5 : 2;
  if (onClick) return <InteractiveCard onClick={() => onClick()} sx={{ p: pad, pl: st ? pad + 0.75 : pad, ...rail, ...(sx as object) }}>{body}</InteractiveCard>;
  return <Box className="fz-card" role="group" aria-label={typeof label === 'string' ? label : undefined} sx={{ p: pad, pl: st ? pad + 0.75 : pad, minWidth: 0, ...rail, ...(sx as object) }}>{body}</Box>;
}

/* ------------------------------------------------------------------ StatCard */
export interface StatCardProps { icon?: IconName; label: ReactNode; value: ReactNode; caption?: ReactNode; tone?: Tone; onClick?: () => void; sx?: SxProps<Theme> }
/** Compact icon + number card (counts: "12 open orders"). */
export function StatCard({ icon, label, value, caption, tone = 'info', onClick, sx }: StatCardProps) {
  const c = sv(toStatus(tone));
  const inner = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      {icon ? <Box sx={{ width: 44, height: 44, flex: 'none', borderRadius: 1.5, display: 'grid', placeItems: 'center', backgroundColor: c.soft, color: c.fg, border: `1px solid ${c.border}` }}><Icon name={icon} size={24} /></Box> : null}
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h5" component="div" sx={{ lineHeight: 1.1 }}>{value}</Typography>
        <Typography variant="body2" color="text.secondary" noWrap>{label}</Typography>
        {caption ? <Typography variant="caption" color="text.secondary" component="div" noWrap>{caption}</Typography> : null}
      </Box>
    </Box>
  );
  return onClick ? <InteractiveCard onClick={() => onClick()} sx={sx}>{inner}</InteractiveCard> : <Box className="fz-card" sx={{ p: 2, minWidth: 0, ...(sx as object) }}>{inner}</Box>;
}

/* ------------------------------------------------------------------ MetricGrid */
/** Responsive auto-fit grid for tiles. `minWidth` is the narrowest a tile may get before wrapping. */
export function MetricGrid({ children, minWidth = 220, gap = 2, sx }: { children: ReactNode; minWidth?: number; gap?: number; sx?: SxProps<Theme> }) {
  return <Box sx={{ display: 'grid', gap, gridTemplateColumns: `repeat(auto-fit, minmax(min(${minWidth}px, 100%), 1fr))`, ...(sx as object) }}>{children}</Box>;
}

/* ------------------------------------------------------------------ EntityCard */
export interface EntityCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Avatar: name -> initials; src for an image; or pass an icon. */
  avatarName?: string;
  avatarSrc?: string;
  icon?: IconName;
  status?: MesStatus;
  statusLabel?: string;
  /** Label/value rows. */
  meta?: { label: string; value: ReactNode }[];
  actions?: ReactNode;
  onClick?: () => void;
  selected?: boolean;
  sx?: SxProps<Theme>;
}
export function EntityCard({ title, subtitle, avatarName, avatarSrc, icon, status, statusLabel, meta, actions, onClick, selected, sx }: EntityCardProps) {
  const inner = (
    <Box sx={{ display: 'grid', gap: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
        {icon ? <Box sx={{ width: 40, height: 40, flex: 'none', borderRadius: 1.5, display: 'grid', placeItems: 'center', backgroundColor: 'var(--mes-bg-table-header)', border: '1px solid var(--mes-divider)' }}><Icon name={icon} size={22} /></Box>
          : avatarName || avatarSrc ? <Avatar name={avatarName || String(title)} src={avatarSrc} size={40} /> : null}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle1" noWrap sx={{ lineHeight: 1.3 }}>{title}</Typography>
          {subtitle ? <Typography variant="body2" color="text.secondary" noWrap>{subtitle}</Typography> : null}
        </Box>
        {status ? <StatusBadge status={status} label={statusLabel} /> : null}
      </Box>
      {meta?.length ? (
        <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.5 }}>
          {meta.map((m) => (<Box key={m.label} sx={{ display: 'contents' }}><Typography component="dt" variant="caption" color="text.secondary">{m.label}</Typography><Typography component="dd" variant="body2" sx={{ m: 0, textAlign: 'right' }} noWrap>{m.value}</Typography></Box>))}
        </Box>
      ) : null}
      {actions ? <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', pt: 0.5, borderTop: '1px solid var(--mes-divider)' }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{actions}</Box> : null}
    </Box>
  );
  return onClick ? <InteractiveCard onClick={() => onClick()} selected={selected} sx={sx}>{inner}</InteractiveCard> : <Box className="fz-card" sx={{ p: 2, minWidth: 0, ...(selected ? { borderColor: 'var(--mes-indicator)' } : null), ...(sx as object) }}>{inner}</Box>;
}

/* ------------------------------------------------------------------ ImageCard */
export interface ImageCardProps { src?: string; alt: string; title?: ReactNode; subtitle?: ReactNode; aspectRatio?: string; footer?: ReactNode; badge?: ReactNode; onClick?: () => void; sx?: SxProps<Theme> }
export function ImageCard({ src, alt, title, subtitle, aspectRatio = '16 / 9', footer, badge, onClick, sx }: ImageCardProps) {
  const [failed, setFailed] = useState(false);
  const media = (
    <Box sx={{ position: 'relative', aspectRatio, backgroundColor: 'var(--mes-bg-table-header)', overflow: 'hidden', borderRadius: 'var(--mes-radius-card) var(--mes-radius-card) 0 0', display: 'grid', placeItems: 'center' }}>
      {src && !failed ? <img src={src} alt={alt} onError={() => setFailed(true)} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <Box role="img" aria-label={alt} sx={{ color: 'text.disabled' }}><Icon name="image" size={40} /></Box>}
      {badge ? <Box sx={{ position: 'absolute', top: 8, left: 8 }}>{badge}</Box> : null}
    </Box>
  );
  const text = (title || subtitle || footer) ? (
    <Box sx={{ p: 1.5, display: 'grid', gap: 0.25 }}>
      {title ? <Typography variant="subtitle2" noWrap>{title}</Typography> : null}
      {subtitle ? <Typography variant="caption" color="text.secondary" noWrap>{subtitle}</Typography> : null}
      {footer}
    </Box>
  ) : null;
  return onClick ? <InteractiveCard onClick={() => onClick()} sx={{ p: 0, overflow: 'hidden', ...(sx as object) }}>{media}{text}</InteractiveCard> : <Box className="fz-card" sx={{ overflow: 'hidden', minWidth: 0, ...(sx as object) }}>{media}{text}</Box>;
}

/* ------------------------------------------------------------------ CalloutBanner */
export interface CalloutBannerProps {
  tone?: 'info' | 'warning' | 'error' | 'success';
  title?: ReactNode;
  children?: ReactNode;
  action?: { label: string; onClick: () => void };
  onDismiss?: () => void;
  icon?: IconName;
  sx?: SxProps<Theme>;
}
const CALLOUT_ICON: Record<string, IconName> = { info: 'info', warning: 'warning', error: 'error', success: 'check-circle' };
export function CalloutBanner({ tone = 'info', title, children, action, onDismiss, icon, sx }: CalloutBannerProps) {
  const c = sv(toStatus(tone));
  return (
    <Box role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, p: 1.5, pr: 1, backgroundColor: c.soft, border: `1px solid ${c.border}`, borderLeft: `6px solid ${c.border}`, borderRadius: 'var(--mes-radius-card)', ...(sx as object) }}>
      <Box sx={{ color: c.fg, display: 'flex', pt: '2px' }}><Icon name={icon || CALLOUT_ICON[tone]} size={22} /></Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {title ? <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>{title}</Typography> : null}
        {children ? <Typography variant="body2" component="div" sx={{ color: 'text.primary' }}>{children}</Typography> : null}
      </Box>
      {action ? <Button size="small" variant="outlined" color={tone === 'success' ? 'success' : tone === 'info' ? 'info' : tone === 'warning' ? 'warning' : 'error'} onClick={action.onClick} sx={{ flex: 'none', alignSelf: 'center' }}>{action.label}</Button> : null}
      {onDismiss ? <IconAction icon="close" label="Dismiss" onClick={onDismiss} sx={{ flex: 'none', alignSelf: 'flex-start' }} /> : null}
    </Box>
  );
}
