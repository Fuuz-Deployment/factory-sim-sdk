/*
 * Pill: the one standard pill/chip/badge for the kit. Tones follow the MES status palette (--mes-status-*), so a pill is
 * correct in light and dark, every density and every colour source. Variants: soft (default), solid, outline, dot.
 * Interactive (onClick), selectable, dismissible, truncating with a native tooltip, optional live pulse and count badge.
 * No MUI: one tiny stylesheet injected once. `StatusPill` maps free-text statuses (Running, ON_HOLD, Rejected...) to tones.
 */
import { forwardRef, useEffect, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { humanize, resolvePillFill, toneFor } from './pillLogic';
import type { PillTone } from './pillLogic';

export type { PillTone };
export type PillVariant = 'soft' | 'solid' | 'outline' | 'dot';
export type PillSize = 'sm' | 'md' | 'lg';

const TONES: Exclude<PillTone, 'custom' | 'primary'>[] = ['neutral', 'ok', 'warning', 'error', 'info', 'idle', 'stopped', 'setup', 'maintenance', 'offline'];
/* light fallbacks (used only when no --mes-* tokens exist); dark values come from the tokens */
const FB: Record<string, [string, string, string, string, string]> = {
  neutral: ['#4A4A4A', '#5E5E5E', '#E9E9E9', '#767676', '#FFFFFF'], ok: ['#096C2A', '#1B7A34', '#DDF3E3', '#2E8B47', '#FFFFFF'], warning: ['#914A03', '#FFC20E', '#FFF1C2', '#A87400', '#1F1F1F'],
  error: ['#BC1610', '#C62828', '#FBE3E1', '#C62828', '#FFFFFF'], info: ['#105BB7', '#1565C0', '#E1EEFB', '#1565C0', '#FFFFFF'], idle: ['#0A6871', '#00778A', '#D9F1F4', '#00778A', '#FFFFFF'],
  stopped: ['#B71063', '#AD1457', '#FBE0EC', '#AD1457', '#FFFFFF'], setup: ['#6A14EB', '#6A3FB5', '#ECE3FA', '#6A3FB5', '#FFFFFF'], maintenance: ['#A03E0E', '#B54700', '#FCE5D6', '#B54700', '#FFFFFF'], offline: ['#2B2B2B', '#2B2B2B', '#E4E4E4', '#6B6B6B', '#FFFFFF'],
};
const tone = (n: string) => { const f = FB[n]; const v = (k: string, i: number) => `var(--mes-status-${n}-${k},${f[i]})`; return `.fz-pill[data-tone="${n}"]{--p-fg:${v('fg', 0)};--p-bg:${v('bg', 1)};--p-soft:${v('soft', 2)};--p-bd:${v('border', 3)};--p-ink:${v('ink', 4)}}`; };

const CSS = `
${TONES.map(tone).join('\n')}
.fz-pill[data-tone="primary"]{--p-fg:color-mix(in srgb,var(--mes-primary-text,#633E00) 75%,var(--mes-text-primary,#141414));--p-bg:var(--mes-primary,#FF9804);--p-soft:var(--mes-bg-selected,#FFE9C2);--p-bd:var(--mes-primary-dark,#8A5600);--p-ink:var(--mes-primary-ink-ok,var(--mes-primary-ink,#1F1F1F))}
.fz-pill{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;max-width:100%;min-width:0;height:var(--p-h);padding:0 var(--p-px);border-radius:var(--p-r,999px);border:1px solid transparent;font:500 var(--p-fs)/1 var(--mes-font,Roboto,'Helvetica Neue',Arial,sans-serif);letter-spacing:.01em;white-space:nowrap;vertical-align:middle;text-decoration:none;cursor:default;user-select:none;font-variant-numeric:tabular-nums;transition:background-color var(--mes-dur-fast,120ms) var(--mes-ease,ease),border-color var(--mes-dur-fast,120ms) var(--mes-ease,ease),box-shadow var(--mes-dur-fast,120ms) var(--mes-ease,ease),filter var(--mes-dur-fast,120ms) var(--mes-ease,ease)}
.fz-pill[data-size="sm"]{--p-h:20px;--p-px:8px;--p-fs:11px}
.fz-pill[data-size="md"]{--p-h:24px;--p-px:10px;--p-fs:12px}
.fz-pill[data-size="lg"]{--p-h:32px;--p-px:14px;--p-fs:14px}
.fz-pill[data-touch="true"][data-clickable="true"]{min-height:44px;--p-px:16px;--p-fs:14px}
.fz-kit[data-density="touch"] .fz-pill[data-clickable="true"],.fz-kit[data-density="touch"] .fz-pill[data-dismiss="true"]{min-height:44px;--p-px:16px;--p-fs:14px}
.fz-kit[data-density="touch"] .fz-pill .fz-pill-x,.fz-pill[data-touch="true"] .fz-pill-x{width:44px;height:44px;margin:-12px -16px -12px -6px}
.fz-kit[data-density="comfortable"] .fz-pill[data-clickable="true"]{min-height:32px}
.fz-pill[data-variant="soft"]{background:var(--p-soft);color:var(--p-fg);border-color:color-mix(in srgb,var(--p-bd) 45%,transparent)}
.fz-pill[data-variant="solid"]{background:var(--p-bg);color:var(--p-ink);border-color:var(--p-bd)}
.fz-pill[data-variant="outline"]{background:transparent;color:var(--p-fg);border-color:var(--p-bd)}
.fz-pill[data-variant="dot"]{background:transparent;color:var(--mes-text-primary,#141414);border-color:var(--mes-divider,#BDBDBD)}
.fz-pill .fz-pill-dot{flex:none;width:.6em;height:.6em;border-radius:50%;background:var(--p-bg);box-shadow:0 0 0 1px color-mix(in srgb,var(--p-bd) 60%,transparent)}
.fz-pill[data-variant="solid"] .fz-pill-dot{background:var(--p-ink);box-shadow:none}
.fz-pill[data-variant="soft"] .fz-pill-dot,.fz-pill[data-variant="outline"] .fz-pill-dot{background:var(--p-fg);box-shadow:none}
.fz-pill[data-pulse="true"] .fz-pill-dot{animation:fz-pill-pulse 1.6s ease-out infinite}
@keyframes fz-pill-pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--p-bg) 55%,transparent)}100%{box-shadow:0 0 0 7px transparent}}
.fz-pill .fz-pill-label{overflow:hidden;text-overflow:ellipsis;min-width:0}
.fz-pill .fz-pill-icon{flex:none;display:inline-flex;width:1.15em;height:1.15em}
.fz-pill .fz-pill-icon svg{width:100%;height:100%;fill:currentColor}
.fz-pill .fz-pill-count{flex:none;min-width:1.6em;padding:0 .4em;height:1.5em;line-height:1.5em;text-align:center;border-radius:999px;background:color-mix(in srgb,currentColor 18%,transparent);font-size:.92em}
.fz-pill .fz-pill-x{all:unset;flex:none;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:1.5em;height:1.5em;margin-right:-.4em;border-radius:50%;cursor:pointer;opacity:.75}
.fz-pill .fz-pill-x:hover{opacity:1;background:color-mix(in srgb,currentColor 18%,transparent)}
.fz-pill .fz-pill-x:focus-visible{outline:2px solid var(--mes-focus,#0B3D91);outline-offset:1px}
.fz-pill .fz-pill-x svg{width:.8em;height:.8em;stroke:currentColor;stroke-width:2.2;fill:none}
.fz-pill[data-clickable="true"]{cursor:pointer}
@media (hover:hover) and (pointer:fine){
.fz-pill[data-clickable="true"][data-variant="soft"]:hover{border-color:var(--p-bd);filter:brightness(.97)}
.fz-pill[data-clickable="true"][data-variant="solid"]:hover{filter:brightness(1.08)}
.fz-pill[data-clickable="true"][data-variant="outline"]:hover,.fz-pill[data-clickable="true"][data-variant="dot"]:hover{background:var(--mes-bg-hover,#FFEBC2)}}
.fz-pill[data-clickable="true"]:active{filter:brightness(.92)}
.fz-pill[data-selected="true"]{box-shadow:0 0 0 2px var(--mes-bg-card,#fff),0 0 0 4px var(--p-bd)}
.fz-pill:focus-visible{outline:3px solid var(--mes-focus,#0B3D91);outline-offset:2px}
.fz-pill[data-disabled="true"],.fz-pill[data-disabled="true"][data-variant]{background:transparent;color:var(--mes-text-secondary,#3D3D3D);border:1px dashed var(--mes-border-control,#6B6B6B);cursor:not-allowed;pointer-events:none}.fz-pill[data-disabled="true"] .fz-pill-dot{background:var(--mes-text-secondary,#3D3D3D);box-shadow:none}
.fz-pill[data-caps="true"]{text-transform:uppercase;letter-spacing:.05em;font-weight:600}
.fz-pill-group{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
@media (prefers-reduced-motion:reduce){.fz-pill,.fz-pill[data-pulse="true"] .fz-pill-dot{animation:none;transition:none}}
`;

let injected = false;
function useStyle() {
  useEffect(() => {
    if (injected || typeof document === 'undefined') return;
    if (!document.getElementById('fz-pill-style')) { const s = document.createElement('style'); s.id = 'fz-pill-style'; s.textContent = CSS; document.head.appendChild(s); }
    injected = true;
  }, []);
}

export interface PillProps {
  children?: ReactNode;
  tone?: PillTone;
  variant?: PillVariant;
  size?: PillSize;
  /** Hex colour; implies tone 'custom'. */
  color?: string;
  /** Leading status dot (always shown for variant 'dot'). */
  dot?: boolean;
  /** Pulsing dot: use for LIVE / running. */
  pulse?: boolean;
  icon?: ReactNode;
  /** Small count badge inside the pill. */
  count?: number | string;
  onClick?: (e: React.MouseEvent | KeyboardEvent) => void;
  onDismiss?: () => void;
  selected?: boolean;
  disabled?: boolean;
  /** Max width in px before the label truncates (full text stays in the tooltip). */
  maxWidth?: number;
  uppercase?: boolean;
  /** 44px targets for interactive pills. */
  touch?: boolean;
  title?: string;
  style?: CSSProperties;
  className?: string;
  'aria-label'?: string;
}

const X = <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>;

export const Pill = forwardRef<HTMLSpanElement, PillProps>(function Pill(p, ref) {
  useStyle();
  const [, force] = useState(0);
  void force;
  const variant = p.variant || 'soft';
  const clickable = !!p.onClick && !p.disabled;
  const rf = p.color ? resolvePillFill(p.color) : null;
  const tone = p.color && !rf ? 'neutral' : p.color ? 'custom' : p.tone || 'neutral';
  const custom: CSSProperties | undefined = p.color && rf
    ? ({ ['--p-fg' as any]: `color-mix(in srgb, ${rf.fill} 62%, var(--mes-text-primary, #141414))`, ['--p-bg' as any]: rf.fill, ['--p-soft' as any]: `color-mix(in srgb, ${p.color} 16%, transparent)`, ['--p-bd' as any]: rf.fill, ['--p-ink' as any]: rf.ink } as CSSProperties)
    : undefined;
  const text = typeof p.children === 'string' ? p.children : undefined;
  const key = (e: KeyboardEvent) => { if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); p.onClick?.(e); } else if (p.onDismiss && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); p.onDismiss(); } };
  return (
    <span
      ref={ref}
      className={`fz-pill${p.className ? ' ' + p.className : ''}`}
      data-tone={tone} data-variant={variant} data-size={p.size || 'md'} data-clickable={clickable || undefined} data-dismiss={p.onDismiss ? true : undefined} data-selected={p.selected || undefined}
      data-disabled={p.disabled || undefined} data-pulse={p.pulse || undefined} data-caps={p.uppercase || undefined} data-touch={p.touch || undefined}
      role={clickable ? 'button' : undefined} tabIndex={clickable || p.onDismiss ? 0 : undefined} aria-pressed={clickable && p.selected !== undefined ? p.selected : undefined}
      aria-disabled={p.disabled || undefined} aria-label={p['aria-label']} title={p.title ?? text}
      onClick={clickable ? p.onClick : undefined} onKeyDown={clickable || p.onDismiss ? key : undefined}
      style={{ ...custom, ...(p.maxWidth ? { maxWidth: p.maxWidth } : null), ...p.style }}
    >
      {(p.dot || p.pulse || variant === 'dot') && <span className="fz-pill-dot" aria-hidden="true" />}
      {p.icon && <span className="fz-pill-icon" aria-hidden="true">{p.icon}</span>}
      <span className="fz-pill-label">{p.children}</span>
      {p.count !== undefined && <span className="fz-pill-count">{p.count}</span>}
      {p.onDismiss && <button type="button" className="fz-pill-x" aria-label={`Remove${text ? ' ' + text : ''}`} tabIndex={-1} onClick={(e) => { e.stopPropagation(); p.onDismiss?.(); }}>{X}</button>}
    </span>
  );
});

/** Status text -> tone automatically, dot on by default. `label` overrides the humanized text. */
export function StatusPill({ status, label, variant = 'soft', dot = true, ...rest }: Omit<PillProps, 'tone' | 'children'> & { status: unknown; label?: ReactNode }) {
  return <Pill tone={toneFor(status)} variant={variant} dot={dot} {...rest}>{label ?? humanize(status)}</Pill>;
}

export interface PillItem extends Omit<PillProps, 'children'> { id: string; label: ReactNode; }

/** Wrapping group; with `max` the overflow collapses into a "+N" pill that expands in place. */
export function PillGroup({ items, max, size, variant, onItemClick, gap, 'aria-label': aria }: { items: PillItem[]; max?: number; size?: PillSize; variant?: PillVariant; onItemClick?: (id: string) => void; gap?: number; 'aria-label'?: string }) {
  useStyle();
  const [open, setOpen] = useState(false);
  const shown = max && !open ? items.slice(0, max) : items;
  const hidden = items.length - shown.length;
  return (
    <div className="fz-pill-group" role="list" aria-label={aria} style={gap != null ? { gap } : undefined}>
      {shown.map((it) => { const { id, label, ...rest } = it; return <span role="listitem" key={id} style={{ display: 'inline-flex', minWidth: 0, maxWidth: '100%' }}><Pill size={size} variant={variant} {...rest} onClick={onItemClick ? () => onItemClick(id) : rest.onClick}>{label}</Pill></span>; })}
      {hidden > 0 && <Pill size={size} variant="outline" onClick={() => setOpen(true)} aria-label={`Show ${hidden} more`}>{`+${hidden}`}</Pill>}
      {open && max && items.length > max && <Pill size={size} variant="outline" onClick={() => setOpen(false)}>Show less</Pill>}
    </div>
  );
}

export default Pill;
