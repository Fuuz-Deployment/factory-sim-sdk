/* Status + identity + chronology: StatusBadge/StatusDot/StatusPill, Tag/LabelChip, PriorityIndicator, Avatar/AvatarGroup/PresenceDot,
 * Timeline, AuditTrail, Stepper/ProgressSteps, Breadcrumbs, KeyValueList, DefinitionGrid. Colors come from --mes-status-* variables. */
/* Limits (scale): timeline. Recommended / hard maximum, what happens beyond, and the pattern for bigger data are in limits.ts and LIMITS.md (measured with tools/scaleLab.cjs); the component warns once per instance and shows a small notice (onLimitExceeded) when data goes past the recommended size. */
import { relativeLuminance } from '../colorMath';
import { Fragment, useState } from 'react';
import { useVirtualList } from './useVirtualList';
import type { ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Collapse from '@mui/material@5.18.0/Collapse';
import Typography from '@mui/material@5.18.0/Typography';
import { keyframes } from '@mui/material@5.18.0/styles';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import type { MesStatus } from '../theme/DenseTheme';
import { useMes } from '../theme/DenseTheme';
import { Icon } from './icons';
import type { IconName } from './icons';
import { copyText, focusRing, hashString, sv, toStatus, useElementSize, useSizes, visuallyHidden } from './hooks';
import type { Tone } from './hooks';
import { RelativeTime } from './Data';
import { Pill } from './Pill';
import { useScaleCheck, ScaleNotice } from '../scaleNotice';
import type { ScaleResult } from '../limits';

export const STATUS_LABEL: Record<MesStatus, string> = { ok: 'Running', warning: 'Warning', error: 'Fault', info: 'Info', neutral: 'Neutral', idle: 'Idle', stopped: 'Stopped', setup: 'Setup', maintenance: 'Maintenance', offline: 'Offline' };
export const STATUS_ICON: Record<MesStatus, IconName> = { ok: 'check-circle', warning: 'warning', error: 'error', info: 'info', neutral: 'minus', idle: 'clock', stopped: 'stop', setup: 'settings', maintenance: 'wrench', offline: 'close' };
export const STATUS_ORDER = Object.keys(STATUS_LABEL) as MesStatus[];

const pulseKf = keyframes`0%{box-shadow:0 0 0 0 var(--pulse-c)}70%{box-shadow:0 0 0 7px transparent}100%{box-shadow:0 0 0 0 transparent}`;

/* ------------------------------------------------------------------ StatusDot / Badge / Pill */
export interface StatusDotProps { status: Tone; size?: number; /** Live indicator: soft expanding ring. Disabled automatically under prefers-reduced-motion. */ pulse?: boolean; label?: string }
export function StatusDot({ status, size = 10, pulse, label }: StatusDotProps) {
  const s = toStatus(status);
  const c = sv(s);
  return (
    <Box component="span" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      sx={{ '--pulse-c': c.graphic, display: 'inline-block', flex: 'none', width: size, height: size, borderRadius: '50%', backgroundColor: c.graphic, ...(pulse ? { animation: `${pulseKf} 1.6s ease-out infinite`, '@media (prefers-reduced-motion: reduce)': { animation: 'none' } } : null) } as any} />
  );
}

export interface StatusBadgeProps { status: Tone; label?: string; variant?: 'soft' | 'solid' | 'outline'; size?: 'sm' | 'md'; dot?: boolean; pulse?: boolean; icon?: boolean; style?: React.CSSProperties }
/** Compact status chip built on the shared Pill: soft (default), solid, or outline. Always carries text so color is never the only signal. */
export function StatusBadge({ status, label, variant = 'soft', size = 'md', dot = true, pulse, icon, style }: StatusBadgeProps) {
  const s = toStatus(status);
  return <Pill tone={s} variant={variant} size={size} dot={!icon && dot} pulse={pulse} icon={icon ? <Icon name={STATUS_ICON[s]} size={size === 'sm' ? 12 : 14} /> : undefined} style={style}>{label ?? STATUS_LABEL[s]}</Pill>;
}

export interface StatusPillProps { status: Tone; label?: string; detail?: ReactNode; pulse?: boolean; size?: 'md' | 'lg'; onClick?: () => void }
/** Large status pill with icon + label (+ detail); HMI/floor friendly (lg = 48px). Built on Pill. Clickable when onClick is set. */
export function StatusPill({ status, label, detail, pulse, size = 'md', onClick }: StatusPillProps) {
  const s = toStatus(status);
  const { touch } = useSizes();
  const big = size === 'lg' || touch;
  return (
    <Pill tone={s} size="lg" touch={big} dot={!!pulse} pulse={pulse} icon={pulse ? undefined : <Icon name={STATUS_ICON[s]} size={big ? 22 : 18} />} onClick={onClick ? () => onClick() : undefined}
      style={big ? { height: 48, fontSize: 16, padding: '0 20px' } : undefined}>
      {label ?? STATUS_LABEL[s]}{detail ? <span style={{ fontWeight: 400, marginLeft: 8 }}>{detail}</span> : null}
    </Pill>
  );
}

/* ------------------------------------------------------------------ Tag / LabelChip */
export interface TagProps {
  label: ReactNode;
  /** A status tone, a chart series index (0-7), or any CSS color. Omit for neutral. */
  color?: Tone | number | string;
  icon?: IconName;
  onClick?: () => void;
  onDelete?: () => void;
  selected?: boolean;
  size?: 'sm' | 'md';
}
const TONES = new Set(['ok', 'warning', 'error', 'info', 'neutral', 'idle', 'stopped', 'setup', 'maintenance', 'offline', 'success', 'warn', 'danger']);
/** Tag / label chip on the shared Pill (outline variant; selectable, removable). */
export function Tag({ label, color, icon, onClick, onDelete, selected, size = 'md' }: TagProps) {
  const { touch } = useSizes();
  const tone = typeof color === 'string' && TONES.has(color) ? toStatus(color as Tone) : undefined;
  const css = typeof color === 'number' ? `var(--mes-chart-${(color % 8) + 1})` : typeof color === 'string' && !tone ? color : undefined;
  return (
    <Pill tone={tone || 'neutral'} color={css} variant={selected ? 'soft' : 'outline'} size={size} dot={!icon} icon={icon ? <Icon name={icon} size={13} /> : undefined} selected={onClick ? !!selected : undefined} onClick={onClick ? () => onClick() : undefined} onDismiss={onDelete} touch={touch && !!(onClick || onDelete)}>{label}</Pill>
  );
}
export const LabelChip = Tag;

/* ------------------------------------------------------------------ PriorityIndicator */
export type Priority = 'critical' | 'high' | 'medium' | 'low' | 'none';
const PRIORITY: Record<Priority, { label: string; status: MesStatus; bars: number }> = { critical: { label: 'Critical', status: 'error', bars: 4 }, high: { label: 'High', status: 'maintenance', bars: 3 }, medium: { label: 'Medium', status: 'warning', bars: 2 }, low: { label: 'Low', status: 'info', bars: 1 }, none: { label: 'None', status: 'neutral', bars: 0 } };
export function PriorityIndicator({ level, showLabel = true, size = 16 }: { level: Priority; showLabel?: boolean; size?: number }) {
  const p = PRIORITY[level];
  const c = sv(p.status);
  const bars = (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 4} y={12 - i * 3.5} width={3} height={4 + i * 3.5} rx={0.8} fill={i < p.bars ? c.graphic : 'var(--mes-border-strong)'} opacity={i < p.bars ? 1 : 0.45} />)}
    </svg>
  );
  return showLabel ? <Pill tone={p.status} variant={p.bars >= 3 ? 'soft' : 'outline'} icon={bars} aria-label={`Priority ${p.label}`}>{p.label}</Pill> : <span role="img" aria-label={`Priority ${p.label}`} style={{ display: 'inline-flex' }}>{bars}</span>;
}

/* ------------------------------------------------------------------ Avatar / AvatarGroup / PresenceDot */
export type Presence = 'online' | 'away' | 'busy' | 'offline';
const PRESENCE: Record<Presence, MesStatus> = { online: 'ok', away: 'warning', busy: 'error', offline: 'offline' };
export function PresenceDot({ state, size = 10, ring = true }: { state: Presence; size?: number; ring?: boolean }) {
  return <Box component="span" role="img" aria-label={state} sx={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', backgroundColor: sv(PRESENCE[state]).graphic, boxShadow: ring ? '0 0 0 2px var(--mes-bg-card)' : 'none', flex: 'none' }} />;
}
export const initialsOf = (name: string) => { const p = name.trim().split(/\s+/).filter(Boolean); return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?'; };

export interface AvatarProps { name: string; src?: string; size?: number; presence?: Presence; sx?: SxProps<Theme> }
const lumHex = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(h); if (!m) return 0.5; const n = parseInt(m[1], 16); return relativeLuminance(n >> 16, (n >> 8) & 255, n & 255); };
export function Avatar({ name, src, size = 32, presence, sx }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const mes = useMes();
  const idx = hashString(name) % 8;
  const bg = `var(--mes-chart-${idx + 1})`;
  const hex: string = mes.chart.series[idx];
  const L = lumHex(hex);
  const ink = 1.05 / (L + 0.05) >= (L + 0.05) / 0.0552 ? '#FFFFFF' : '#101010'; // better of white / near-black
  return (
    <Box component="span" role="img" aria-label={name} title={name} sx={{ position: 'relative', display: 'inline-grid', placeItems: 'center', flex: 'none', width: size, height: size, borderRadius: '50%', backgroundColor: bg, color: ink, fontSize: Math.round(size * 0.4), fontWeight: 700, lineHeight: 1, userSelect: 'none', ...(sx as object) }}>
      {src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : initialsOf(name)}
      {presence ? <Box sx={{ position: 'absolute', right: -1, bottom: -1 }}><PresenceDot state={presence} size={Math.max(8, Math.round(size * 0.3))} /></Box> : null}
    </Box>
  );
}
export function AvatarGroup({ people, max = 4, size = 32 }: { people: { name: string; src?: string }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <Box role="group" aria-label={`${people.length} people: ${people.map((p) => p.name).join(', ')}`} sx={{ display: 'inline-flex', alignItems: 'center' }}>
      {shown.map((p, i) => <Avatar key={p.name + i} name={p.name} src={p.src} size={size} sx={{ ml: i ? `${-Math.round(size * 0.28)}px` : 0, boxShadow: '0 0 0 2px var(--mes-bg-card)' }} />)}
      {extra > 0 ? <Box component="span" title={people.slice(max).map((p) => p.name).join(', ')} sx={{ ml: `${-Math.round(size * 0.28)}px`, width: size, height: size, borderRadius: '50%', display: 'inline-grid', placeItems: 'center', fontSize: Math.round(size * 0.36), fontWeight: 600, backgroundColor: 'var(--mes-bg-table-header)', color: 'text.primary', boxShadow: '0 0 0 2px var(--mes-bg-card)' }}>+{extra}</Box> : null}
    </Box>
  );
}

/* ------------------------------------------------------------------ Timeline */
export interface TimelineItem { id: string; title: ReactNode; time?: Date | number | string; status?: Tone; description?: ReactNode; /** Shown when expanded. */ detail?: ReactNode; icon?: IconName; actor?: string }
/** Timelines with more items than this are windowed inside a scroller of `height` px (variable item heights are measured). */
export const TIMELINE_VIRTUAL_MIN = 300;
export function Timeline({ items, expandable = true, live = true, onLimitExceeded, virtualize = 'auto', height = 560 }: { items: TimelineItem[]; expandable?: boolean; /** Keep relative times ticking. */ live?: boolean; /** Called once per instance when the item count is beyond the measured recommended size (see limits.ts, LIMITS.md). */ onLimitExceeded?: (r: ScaleResult) => void; /** 'auto' = window above 300 items; true / false forces it. */ virtualize?: 'auto' | boolean; /** Scroller height in px when windowed. */ height?: number }) {
  const { touch } = useSizes();
  const scaleRes = useScaleCheck('timeline', items.length, onLimitExceeded);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const win = virtualize === true || (virtualize === 'auto' && items.length > TIMELINE_VIRTUAL_MIN);
  const v = useVirtualList({ count: items.length, estimate: 64, height, keyOf: (i) => items[i]?.id, enabled: win, overscan: 6 });
  const row = (it: TimelineItem, i: number) => {
    const s = toStatus(it.status);
    const c = sv(s);
    const canOpen = expandable && !!it.detail;
    const isOpen = open.has(it.id);
    const last = i === items.length - 1;
    return (
      <>
        <Box sx={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
          {!last ? <Box aria-hidden sx={{ position: 'absolute', top: 26, bottom: -4, width: 2, backgroundColor: 'var(--mes-divider)' }} /> : null}
          <Box sx={{ width: 24, height: 24, borderRadius: '50%', display: 'grid', placeItems: 'center', backgroundColor: c.soft, border: `2px solid ${c.graphic}`, color: c.fg }}>
            {it.icon ? <Icon name={it.icon} size={13} strokeWidth={2.4} /> : <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: c.graphic }} />}
          </Box>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
            {canOpen ? (
              <Box component="button" type="button" aria-expanded={isOpen} onClick={() => toggle(it.id)} sx={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 600, fontSize: 14, borderRadius: 0.5, minHeight: touch ? 48 : 0, ...focusRing, '&:hover': { color: 'var(--mes-primary-text)' } }}>
                <Icon name="chevron-right" size={14} style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />{it.title}
              </Box>
            ) : <Typography variant="subtitle2" component="span">{it.title}</Typography>}
            {it.actor ? <Typography variant="caption" color="text.secondary">by {it.actor}</Typography> : null}
            {it.time != null ? <Typography variant="caption" color="text.secondary" component="span" sx={{ ml: 'auto' }}><RelativeTime date={it.time} live={live} /></Typography> : null}
          </Box>
          {it.description ? <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{it.description}</Typography> : null}
          {canOpen ? <Collapse in={isOpen}><Box sx={{ mt: 1, p: 1.5, border: '1px solid var(--mes-divider)', borderRadius: 1, backgroundColor: 'var(--mes-bg-row-alt)', fontSize: 13 }}>{it.detail}</Box></Collapse> : null}
        </Box>
      </>
    );
  };
  const rowSx = (last: boolean) => ({ display: 'grid', gridTemplateColumns: '28px 1fr', columnGap: 1.5, position: 'relative', pb: last ? 0 : 2 });
  return (
    <>
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 0.5, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
      {win ? (
        <Box ref={v.scrollRef} onScroll={v.onScroll} data-virtual="true" tabIndex={0} aria-label={`Timeline, ${items.length} items`} role="region" sx={{ height, overflow: 'auto', position: 'relative', ...focusRing }}>
          <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, height: v.total, position: 'relative' }}>
            {v.indices.map((i) => (
              <Box component="li" key={items[i].id} ref={v.measure(i)} aria-posinset={i + 1} aria-setsize={items.length} sx={{ ...rowSx(i === items.length - 1), position: 'absolute', top: v.offsetOf(i), left: 0, right: 0 }}>{row(items[i], i)}</Box>
            ))}
          </Box>
        </Box>
      ) : (
        <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {items.map((it, i) => <Box component="li" key={it.id} sx={rowSx(i === items.length - 1)}>{row(it, i)}</Box>)}
        </Box>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ AuditTrail */
export interface AuditChange { field: string; from?: ReactNode; to?: ReactNode }
export interface AuditEntry { id: string; who: string; action: string; at: Date | number | string; target?: ReactNode; changes?: AuditChange[]; reason?: string }
export function AuditTrail({ entries, defaultOpen = false }: { entries: AuditEntry[]; defaultOpen?: boolean }) {
  const { touch } = useSizes();
  const [open, setOpen] = useState<Set<string>>(() => new Set(defaultOpen ? entries.map((e) => e.id) : []));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid' }}>
      {entries.map((e) => {
        const n = e.changes?.length || 0;
        const isOpen = open.has(e.id);
        return (
          <Box component="li" key={e.id} sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 1.25, py: 1.25, borderBottom: '1px solid var(--mes-divider)', '&:last-of-type': { borderBottom: 0 } }}>
            <Avatar name={e.who} size={28} />
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <Typography variant="subtitle2" component="span">{e.who}</Typography>
                <Typography variant="body2" component="span">{e.action}</Typography>
                {e.target ? <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>{e.target}</Typography> : null}
                <Typography variant="caption" color="text.secondary" component="span" sx={{ ml: 'auto' }}><RelativeTime date={e.at} /></Typography>
              </Box>
              {e.reason ? <Typography variant="caption" color="text.secondary" component="div">Reason: {e.reason}</Typography> : null}
              {n ? (
                <>
                  <Box component="button" type="button" aria-expanded={isOpen} onClick={() => toggle(e.id)} sx={{ all: 'unset', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.5, fontSize: 12, color: 'var(--mes-text-primary)', textDecoration: 'underline', borderRadius: 0.5, minHeight: touch ? 48 : 0, ...focusRing }}>
                    <Icon name="chevron-right" size={12} style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />{n} field{n === 1 ? '' : 's'} changed
                  </Box>
                  <Collapse in={isOpen}>
                    <Box component="table" sx={{ mt: 0.75, borderCollapse: 'collapse', fontSize: 13, width: '100%', maxWidth: 520 }}>
                      <thead><tr><Box component="th" sx={thSx}>Field</Box><Box component="th" sx={thSx}>Before</Box><Box component="th" sx={thSx}>After</Box></tr></thead>
                      <tbody>
                        {e.changes!.map((c) => (
                          <tr key={c.field}>
                            <Box component="td" sx={{ ...tdSx, fontWeight: 600 }}>{c.field}</Box>
                            <Box component="td" sx={{ ...tdSx, color: 'var(--mes-status-error-fg)', backgroundColor: 'var(--mes-status-error-soft)' }}>{c.from == null || c.from === '' ? <i>empty</i> : <del>{c.from}</del>}</Box>
                            <Box component="td" sx={{ ...tdSx, color: 'var(--mes-status-ok-fg)', backgroundColor: 'var(--mes-status-ok-soft)' }}>{c.to == null || c.to === '' ? <i>empty</i> : <ins style={{ textDecoration: 'none' }}>{c.to}</ins>}</Box>
                          </tr>
                        ))}
                      </tbody>
                    </Box>
                  </Collapse>
                </>
              ) : null}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
const thSx = { textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'text.secondary', p: '4px 8px', borderBottom: '1px solid var(--mes-divider)' } as const;
const tdSx = { p: '4px 8px', borderBottom: '1px solid var(--mes-divider)', verticalAlign: 'top' } as const;

/* ------------------------------------------------------------------ Stepper */
export interface StepDef { label: ReactNode; description?: ReactNode; error?: boolean; optional?: boolean; disabled?: boolean }
export interface StepperProps { steps: StepDef[]; active: number; orientation?: 'horizontal' | 'vertical'; onStepClick?: (index: number) => void; /** Only completed/active steps are clickable unless true. */ freeNavigation?: boolean }
export function Stepper({ steps, active, orientation = 'horizontal', onStepClick, freeNavigation }: StepperProps) {
  const { touch } = useSizes();
  const [wrapRef, wrapSize] = useElementSize<HTMLDivElement>();
  // horizontal steppers fall back to vertical when they cannot fit (about 150px per step)
  const horizontal = orientation === 'horizontal' && (wrapSize.width === 0 || wrapSize.width >= steps.length * 150);
  const dia = touch ? 40 : 28;
  return (
    <div ref={wrapRef}>
    <Box component="ol" aria-label="Progress" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: horizontal ? 'row' : 'column', gap: horizontal ? 0 : 0 }}>
      {steps.map((st, i) => {
        const done = i < active && !st.error;
        const isActive = i === active;
        const clickable = !!onStepClick && !st.disabled && (freeNavigation || i <= active);
        const fill = st.error ? 'var(--mes-status-error-bg)' : done || isActive ? 'var(--mes-primary-dark)' : 'transparent';
        const fg = st.error ? 'var(--mes-status-error-ink)' : done || isActive ? 'var(--mes-bg-card)' : 'var(--mes-text-secondary)';
        const circle = (
          <Box sx={{ width: dia, height: dia, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', backgroundColor: fill, color: fg, border: '2px solid', borderColor: st.error ? 'var(--mes-status-error-border)' : done || isActive ? 'var(--mes-primary-dark)' : 'var(--mes-border-control)', fontWeight: 700, fontSize: touch ? 16 : 13 }}>
            {st.error ? <Icon name="close" size={touch ? 20 : 16} strokeWidth={3} /> : done ? <Icon name="check" size={touch ? 20 : 16} strokeWidth={3} /> : i + 1}
          </Box>
        );
        const text = (
          <Box sx={{ textAlign: 'left', minWidth: 0 }}>
            <Typography variant="body2" component="div" sx={{ fontWeight: isActive ? 700 : 500, color: st.error ? 'var(--mes-status-error-fg)' : 'text.primary' }}>{st.label}{st.optional ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> (optional)</Box> : null}</Typography>
            {st.description ? <Typography variant="caption" color="text.secondary" component="div">{st.description}</Typography> : null}
          </Box>
        );
        const inner = <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>{circle}{text}</Box>;
        return (
          <Box component="li" key={i} aria-current={isActive ? 'step' : undefined} sx={{ display: 'flex', flexDirection: horizontal ? 'row' : 'column', alignItems: horizontal ? 'center' : 'stretch', flex: horizontal && i < steps.length - 1 ? 1 : 'none', minWidth: 0 }}>
            {clickable ? (
              <Box component="button" type="button" onClick={() => onStepClick!(i)} sx={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', minHeight: touch ? 48 : 32, borderRadius: 1, p: 0.5, ...focusRing, '&:hover': { backgroundColor: 'var(--mes-state-hover)' } }}>{inner}</Box>
            ) : <Box sx={{ p: 0.5, opacity: st.disabled ? 0.55 : 1 }}>{inner}</Box>}
            {i < steps.length - 1 ? <Box aria-hidden sx={horizontal ? { flex: 1, minWidth: 16, height: 2, mx: 1, backgroundColor: i < active ? 'var(--mes-primary-dark)' : 'var(--mes-divider)' } : { width: 2, height: 20, ml: `${dia / 2 + 3}px`, backgroundColor: i < active ? 'var(--mes-primary-dark)' : 'var(--mes-divider)' }} /> : null}
          </Box>
        );
      })}
    </Box>
    </div>
  );
}
export const ProgressSteps = Stepper;

/* ------------------------------------------------------------------ Breadcrumbs */
export interface Crumb { label: ReactNode; href?: string; onClick?: () => void }
export function Breadcrumbs({ items, maxItems = 5 }: { items: Crumb[]; maxItems?: number }) {
  const { touch } = useSizes();
  const [expanded, setExpanded] = useState(false);
  const collapse = !expanded && items.length > maxItems;
  const list: (Crumb | 'more')[] = collapse ? [items[0], 'more', ...items.slice(-(maxItems - 2))] : items;
  const linkSx = { all: 'unset', cursor: 'pointer', color: 'var(--mes-text-primary)', textDecoration: 'underline', fontSize: 13, borderRadius: 0.5, ...(touch ? { display: 'inline-flex', alignItems: 'center', minHeight: 48, minWidth: 40, justifyContent: 'center' } : null), ...focusRing, '&:hover': { color: 'var(--mes-text-primary)' } } as const;
  return (
    <Box component="nav" aria-label="Breadcrumb">
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>
        {list.map((c, i) => {
          const last = i === list.length - 1;
          return (
            <Box component="li" key={i} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
              {c === 'more' ? <Box component="button" type="button" aria-label="Show all breadcrumbs" onClick={() => setExpanded(true)} sx={linkSx}>…</Box>
                : last ? <Typography variant="body2" aria-current="page" component="span" sx={{ fontWeight: 600, fontSize: 13 }} noWrap>{c.label}</Typography>
                : c.href ? <Box component="a" href={c.href} onClick={c.onClick} sx={{ ...linkSx }}>{c.label}</Box>
                : <Box component="button" type="button" onClick={c.onClick} sx={linkSx}>{c.label}</Box>}
              {!last ? <Icon name="chevron-right" size={14} color="var(--mes-text-secondary)" /> : null}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ KeyValueList / DefinitionGrid */
export interface KvItem { label: ReactNode; value: ReactNode; /** Click the value to copy this text (defaults to the value when it is a string/number). */ copy?: boolean | string; hint?: string }
function CopyValue({ item }: { item: KvItem }) {
  const { touch } = useSizes();
  const [done, setDone] = useState(false);
  const text = typeof item.copy === 'string' ? item.copy : typeof item.value === 'string' || typeof item.value === 'number' ? String(item.value) : '';
  if (!item.copy || !text) return <>{item.value}</>;
  return (
    <Box component="button" type="button" title="Click to copy" aria-label={`Copy ${text}`} onClick={async () => { if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1200); } }}
      sx={{ all: 'unset', cursor: 'copy', display: 'inline-flex', alignItems: 'center', gap: 0.5, borderRadius: 0.5, minHeight: touch ? 48 : 0, ...focusRing, '& .kv-ic': { opacity: 0 }, '&:hover .kv-ic, &:focus-visible .kv-ic': { opacity: 1 }, '&:hover': { color: 'var(--mes-primary-text)' } }}>
      {item.value}
      <Box component="span" className="kv-ic" sx={{ display: 'inline-flex', color: done ? 'var(--mes-status-ok-fg)' : 'text.secondary', opacity: done ? '1 !important' : undefined }}><Icon name={done ? 'check' : 'copy'} size={14} /></Box>
      <span role="status" style={visuallyHidden}>{done ? 'Copied' : ''}</span>
    </Box>
  );
}
export function KeyValueList({ items, columns = 1, dense }: { items: KvItem[]; columns?: 1 | 2 | 3; dense?: boolean }) {
  return (
    <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: `repeat(${columns}, minmax(0, 1fr))` }, columnGap: 4 }}>
      {items.map((it, i) => (
        <Box key={i} sx={{ display: 'grid', gridTemplateColumns: 'minmax(96px, 40%) 1fr', gap: 1.5, py: dense ? 0.5 : 0.875, borderBottom: '1px solid var(--mes-divider)', alignItems: 'baseline' }}>
          <Typography component="dt" variant="body2" color="text.secondary" title={it.hint}>{it.label}</Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere', fontWeight: 500 }}><CopyValue item={it} /></Typography>
        </Box>
      ))}
    </Box>
  );
}
/** Label-over-value grid (read-only detail headers). */
export function DefinitionGrid({ items, columns = 3 }: { items: KvItem[]; columns?: 1 | 2 | 3 | 4 }) {
  return (
    <Box component="dl" sx={{ m: 0, display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(1, minmax(0,1fr))', sm: `repeat(${Math.min(columns, 2)}, minmax(0,1fr))`, md: `repeat(${columns}, minmax(0,1fr))` } }}>
      {items.map((it, i) => (
        <Fragment key={i}>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="dt" variant="overline" color="text.secondary" sx={{ display: 'block' }} title={it.hint}>{it.label}</Typography>
            <Typography component="dd" variant="body1" sx={{ m: 0, overflowWrap: 'anywhere' }}><CopyValue item={it} /></Typography>
          </Box>
        </Fragment>
      ))}
    </Box>
  );
}
