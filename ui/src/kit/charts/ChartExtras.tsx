/*
 * ChartExtras: composable pieces shared by the cartesian charts (and usable on their own):
 *  - ZoomSlider      overview track with a draggable / keyboard-operable window and an optional preview of the data
 *  - ChartToolbar    WAI-ARIA toolbar (zoom in/out/reset, range buttons, export), roving tabindex
 *  - BrushOverlay    the selection rectangle for brush interactions
 *  - LiveRegion      visually hidden aria-live text (focused-item announcements)
 *  - useStreamingData  real-time data helper (ring buffers, windowing, rAF-batched flush, pause/resume)
 *  - seriesFromDataset / rangeBarSeries / ohlcSeries   data-shape helpers
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useChartLocale } from './chartLocale';
import type { ChartTheme } from './chartTheme';
import { activeRange, sliderKey } from './zoomLogic';
import type { RangeButton } from './zoomLogic';
import { StreamStore } from './realtime';
import type { TimedPoint } from './realtime';
import type { CartesianSeries } from './CartesianChart';

/* ---------------------------------------------------------------- LiveRegion */

const SR_ONLY = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 } as const;
export function LiveRegion({ text }: { text: string }) {
  return <div role="status" aria-live="polite" aria-atomic="true" style={SR_ONLY}>{text}</div>;
}

/* ---------------------------------------------------------------- BrushOverlay */

export function BrushOverlay({ rect, theme, label }: { rect: { x: number; y: number; w: number; h: number } | null; theme: ChartTheme; label?: string }) {
  if (!rect || rect.w < 1 || rect.h < 1) return null;
  return (
    <g pointerEvents="none" data-hide-on-export="false">
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={theme.focus} opacity={0.14} />
      <rect x={rect.x + 0.5} y={rect.y + 0.5} width={Math.max(0, rect.w - 1)} height={Math.max(0, rect.h - 1)} fill="none" stroke={theme.focus} strokeWidth={1.25} strokeDasharray="4 3" />
      {label && rect.w > 40 && <text x={rect.x + rect.w / 2} y={rect.y + 12} textAnchor="middle" fontSize={11} fontFamily={theme.font} fill={theme.text} fontWeight={500}>{label}</text>}
    </g>
  );
}

/* ---------------------------------------------------------------- ZoomSlider */

export interface ZoomSliderProps {
  /** Placement inside the chart svg. */
  x: number; y: number; width: number; height: number;
  /** Full data extent and the current window (null = everything), in axis units. */
  extent: [number, number];
  value: [number, number] | null;
  onChange: (w: [number, number] | null) => void;
  theme: ChartTheme;
  /** Mini series drawn inside the track: path `d` strings already normalised to (width x height). */
  preview?: { d: string; color: string }[];
  /** Formats the handle tooltip / aria value text. */
  format?: (v: number) => string;
  showTooltip?: boolean | 'hover';
  /** Smallest / largest allowed window in axis units. */
  minSpan?: number; maxSpan?: number;
  /** Keyboard step in percent (use 100 / categories for band axes). */
  stepPct?: number;
  disabled?: boolean;
  /** Called after a keyboard change with the new window (null = full), for screen reader announcements. */
  onAnnounce?: (w: [number, number] | null) => void;
}

export function ZoomSlider(p: ZoomSliderProps) {
  const loc = useChartLocale();
  const { theme } = p;
  const [e0, e1] = p.extent;
  const span = e1 - e0 || 1;
  const w = p.value || [e0, e1];
  const [hover, setHover] = useState<'start' | 'end' | 'move' | null>(null);
  const [active, setActive] = useState<'start' | 'end' | 'move' | null>(null);
  const drag = useRef<{ mode: 'start' | 'end' | 'move'; x0: number; w0: [number, number] } | null>(null);
  const minSpan = p.minSpan ?? span / 200;
  const maxSpan = p.maxSpan ?? span;
  const px = (v: number) => ((v - e0) / span) * p.width;
  const toV = (pxv: number) => e0 + (pxv / (p.width || 1)) * span;
  const commit = (a: number, b: number) => {
    let lo = Math.max(e0, a), hi = Math.min(e1, b);
    if (hi - lo < minSpan) { if (drag.current?.mode === 'start') lo = hi - minSpan; else hi = lo + minSpan; }
    if (hi - lo > maxSpan) { if (drag.current?.mode === 'start') lo = hi - maxSpan; else hi = lo + maxSpan; }
    lo = Math.max(e0, lo); hi = Math.min(e1, hi);
    p.onChange(lo <= e0 + 1e-9 && hi >= e1 - 1e-9 ? null : [lo, hi]);
  };
  const down = (mode: 'start' | 'end' | 'move') => (e: React.PointerEvent) => {
    if (p.disabled) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const r = ((e.currentTarget as unknown as SVGElement).ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    drag.current = { mode, x0: e.clientX - r.left, w0: [w[0], w[1]] }; setActive(mode);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    e.stopPropagation();
    const r = ((e.currentTarget as unknown as SVGElement).ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const dv = toV(e.clientX - r.left - p.x) - toV(d.x0 - p.x);
    if (d.mode === 'start') commit(d.w0[0] + dv, d.w0[1]);
    else if (d.mode === 'end') commit(d.w0[0], d.w0[1] + dv);
    else { const s = d.w0[1] - d.w0[0]; let a = d.w0[0] + dv; a = Math.max(e0, Math.min(e1 - s, a)); commit(a, a + s); }
  };
  const up = (e: React.PointerEvent) => { if (drag.current) e.stopPropagation(); drag.current = null; setActive(null); };
  const key = (handle: 'start' | 'end') => (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const pct: [number, number] = [((w[0] - e0) / span) * 100, ((w[1] - e0) / span) * 100];
    const next = sliderKey(pct, handle, e.key, p.stepPct ?? 1, Math.max(0.2, (minSpan / span) * 100));
    drag.current = { mode: handle, x0: 0, w0: w };
    commit(e0 + (next[0] / 100) * span, e0 + (next[1] / 100) * span);
    drag.current = null;
    p.onAnnounce?.(next[0] <= 0 && next[1] >= 100 ? null : [e0 + (next[0] / 100) * span, e0 + (next[1] / 100) * span]);
  };
  const fmt = p.format || ((v: number) => String(+v.toFixed(2)));
  const x0 = px(w[0]), x1 = px(w[1]);
  const showTip = (h: 'start' | 'end') => p.showTooltip !== false && (p.showTooltip === true || hover === h || active === h);
  const hh = Math.min(p.height, 22);
  const Handle = ({ at, which }: { at: number; which: 'start' | 'end' }) => (
    <g transform={`translate(${at} 0)`}>
      <rect x={-6} y={-2} width={12} height={p.height + 4} fill="transparent" style={{ cursor: 'ew-resize', touchAction: 'none' }} onPointerDown={down(which)} onPointerMove={move} onPointerUp={up}
        onPointerEnter={() => setHover(which)} onPointerLeave={() => setHover(null)} />
      <rect x={-3.5} y={p.height / 2 - hh / 2} width={7} height={hh} rx={3.5} fill={theme.surface} stroke={theme.axis} strokeWidth={1.25} pointerEvents="none" />
      <line x1={0} x2={0} y1={p.height / 2 - 4} y2={p.height / 2 + 4} stroke={theme.axis} strokeWidth={1.25} pointerEvents="none" />
      <rect role="slider" tabIndex={p.disabled ? -1 : 0} aria-label={which === 'start' ? loc.text.zoomSliderStart : loc.text.zoomSliderEnd} aria-valuemin={e0} aria-valuemax={e1} aria-valuenow={which === 'start' ? w[0] : w[1]} aria-valuetext={fmt(which === 'start' ? w[0] : w[1])}
        x={-3.5} y={p.height / 2 - hh / 2} width={7} height={hh} rx={3.5} fill="none" stroke="none" pointerEvents="none" onKeyDown={key(which)}
        onFocus={(e) => { e.currentTarget.setAttribute('stroke', theme.focus); e.currentTarget.setAttribute('stroke-width', '2'); setHover(which); }}
        onBlur={(e) => { e.currentTarget.setAttribute('stroke', 'none'); setHover(null); }} style={{ outline: 'none' }} />
      {showTip(which) && (
        <g pointerEvents="none">
          <rect x={-(fmt(which === 'start' ? w[0] : w[1]).length * 3.4 + 6)} y={-22} width={fmt(which === 'start' ? w[0] : w[1]).length * 6.8 + 12} height={18} rx={4} fill={theme.mode === 'dark' ? '#303030' : '#fff'} stroke={theme.divider} />
          <text x={0} y={-10} textAnchor="middle" fontSize={11} fontFamily={theme.font} fill={theme.text}>{fmt(which === 'start' ? w[0] : w[1])}</text>
        </g>
      )}
    </g>
  );
  return (
    <g transform={`translate(${p.x} ${p.y})`} data-zoom-slider="">
      <rect x={0} y={0} width={p.width} height={p.height} rx={4} fill={theme.statusSoft.neutral} stroke={theme.divider} />
      {p.preview?.map((s, i) => <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={1} opacity={0.7} pointerEvents="none" />)}
      <rect x={0} y={0} width={Math.max(0, x0)} height={p.height} rx={4} fill={theme.surface} opacity={0.55} pointerEvents="none" />
      <rect x={x1} y={0} width={Math.max(0, p.width - x1)} height={p.height} rx={4} fill={theme.surface} opacity={0.55} pointerEvents="none" />
      <rect x={x0} y={0} width={Math.max(0, x1 - x0)} height={p.height} fill={theme.focus} opacity={active === 'move' || hover === 'move' ? 0.22 : 0.13} stroke={theme.focus} strokeOpacity={0.7}
        style={{ cursor: p.value ? 'grab' : 'default', touchAction: 'none' }} onPointerDown={p.value ? down('move') : undefined} onPointerMove={move} onPointerUp={up}
        onPointerEnter={() => setHover('move')} onPointerLeave={() => setHover(null)} />
      <Handle at={x0} which="start" />
      <Handle at={x1} which="end" />
    </g>
  );
}

/* ---------------------------------------------------------------- ChartToolbar */

export type ToolbarIcon = 'zoomIn' | 'zoomOut' | 'reset' | 'image' | 'print' | 'csv';
export interface ToolbarAction { id: string; label: string; icon?: ToolbarIcon; text?: string; onClick: () => void; disabled?: boolean; pressed?: boolean; }

const ICON_PATH: Record<ToolbarIcon, ReactNode> = {
  zoomIn: <><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14M7 5v4M5 7h4" /></>,
  zoomOut: <><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14M5 7h4" /></>,
  reset: <><path d="M3 8a5 5 0 1 0 1.8-3.8" /><path d="M3 2.5v3h3" /></>,
  image: <><rect x="2" y="3" width="12" height="10" rx="1.5" /><circle cx="6" cy="7" r="1.2" /><path d="m3 12 3.5-3 2.5 2 2-1.5 2.5 2.5" /></>,
  print: <><path d="M4 6V2.5h8V6M4 11H2.5V6h11v5H12" /><rect x="4" y="9" width="8" height="4.5" /></>,
  csv: <><path d="M4 2h5l3 3v9H4z" /><path d="M9 2v3h3M6 9h4M6 11.5h4" /></>,
};

export function ChartToolbar({ actions, theme, label = 'Chart tools' }: { actions: ToolbarAction[]; theme: ChartTheme; label?: string }) {
  const [focusIdx, setFocusIdx] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = actions.map((a, i) => (a.disabled ? -1 : i)).filter((i) => i >= 0);
  const onKey = (e: React.KeyboardEvent) => {
    if (!enabled.length) return;
    const pos = Math.max(0, enabled.indexOf(focusIdx));
    let to = -1;
    if (e.key === 'ArrowRight') to = enabled[(pos + 1) % enabled.length];
    else if (e.key === 'ArrowLeft') to = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === 'Home') to = enabled[0];
    else if (e.key === 'End') to = enabled[enabled.length - 1];
    if (to >= 0) { e.preventDefault(); setFocusIdx(to); refs.current[to]?.focus(); }
  };
  return (
    <div role="toolbar" aria-label={label} aria-orientation="horizontal" onKeyDown={onKey} data-hide-on-export="" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, borderRadius: 6, border: `1px solid ${theme.divider}`, background: theme.surface, flexWrap: 'wrap' }}>
      {actions.map((a, i) => (
        <button key={a.id} ref={(el) => { refs.current[i] = el; }} type="button" aria-label={a.label} title={a.label} aria-pressed={a.pressed === undefined ? undefined : a.pressed} disabled={a.disabled}
          tabIndex={i === focusIdx || (a.disabled ? false : enabled.length === 1) ? 0 : -1} onFocus={() => setFocusIdx(i)} onClick={a.onClick}
          style={{ all: 'unset', boxSizing: 'border-box', cursor: a.disabled ? 'default' : 'pointer', minWidth: 26, height: 26, padding: a.text ? '0 8px' : 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 4, fontSize: 12, fontFamily: theme.font, fontWeight: a.pressed ? 600 : 400,
            color: a.disabled ? theme.axis : a.pressed ? theme.focus : theme.label, background: a.pressed ? theme.statusSoft.info : 'transparent', opacity: a.disabled ? 0.45 : 1, outlineOffset: 1 }}
          onMouseEnter={(e) => { if (!a.disabled && !a.pressed) e.currentTarget.style.background = theme.statusSoft.neutral; }} onMouseLeave={(e) => { e.currentTarget.style.background = a.pressed ? theme.statusSoft.info : 'transparent'; }}
          onFocusCapture={(e) => { e.currentTarget.style.outline = `2px solid ${theme.focus}`; }} onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}>
          {a.icon ? <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON_PATH[a.icon]}</svg> : null}
          {a.text}
        </button>
      ))}
    </div>
  );
}

/** Builds range-button toolbar actions that mark the active range as pressed. */
export function rangeActions(buttons: RangeButton[], win: [number, number] | null, extent: [number, number], apply: (b: RangeButton) => void, kind = 'time'): ToolbarAction[] {
  const act = activeRange(buttons, win, extent, kind);
  return buttons.map((b, i) => ({ id: `range-${i}`, label: b.label, text: b.label, pressed: act === i, onClick: () => apply(b) }));
}

/* ---------------------------------------------------------------- real-time helper */

export interface StreamingOptions {
  /** Series ids (more can be pushed later). */
  ids: string[];
  /** Per-series ring capacity (default 2000). */
  capacity?: number;
  /** Keep only the last windowMs milliseconds. */
  windowMs?: number;
  /** Minimum ms between React updates (default 100: pushes are batched). */
  flushMs?: number;
  /** Freeze the view while the pointer is over the element that receives `hoverProps` (data keeps buffering). Default false. */
  pauseOnHover?: boolean;
}

export interface StreamingApi {
  /** One entry per id, ready for CartesianChart ({ id, data, x: 't', y: 'v' }). */
  series: CartesianSeries<TimedPoint>[];
  push: (id: string, point: { t: number | Date; v: number | null } | { t: number | Date; v: number | null }[]) => void;
  clear: () => void;
  paused: boolean;
  pause: () => void;
  resume: () => void;
  /** Total points currently held. */
  size: number;
  /** Spread on the chart's wrapper element so `pauseOnHover` can see the pointer. */
  hoverProps: { onPointerEnter: () => void; onPointerLeave: () => void };
}

/** Real-time data: push points from anywhere; the chart updates at most every flushMs. Pause freezes the view while data keeps buffering. */
export function useStreamingData(o: StreamingOptions): StreamingApi {
  const key = o.ids.join('|');
  const store = useMemo(() => new StreamStore({ ids: o.ids, capacity: o.capacity, windowMs: o.windowMs }), [key, o.capacity, o.windowMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tick, setTick] = useState(0);
  const [pausedManual, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const paused = pausedManual || (!!o.pauseOnHover && hovered);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => { if (!paused) setTick((t) => t + 1); }, [paused]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushMs = o.flushMs ?? 100;
  const schedule = useCallback(() => {
    if (timer.current || pausedRef.current) return;
    timer.current = setTimeout(() => { timer.current = null; if (!pausedRef.current) setTick((t) => t + 1); }, flushMs);
  }, [flushMs]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); timer.current = null; }, []);
  const push = useCallback((id: string, pt: { t: number | Date; v: number | null } | { t: number | Date; v: number | null }[]) => {
    const norm = (q: { t: number | Date; v: number | null }): TimedPoint => ({ t: q.t instanceof Date ? q.t.getTime() : q.t, v: q.v });
    store.push(id, Array.isArray(pt) ? pt.map(norm) : norm(pt));
    schedule();
  }, [store, schedule]);
  const clear = useCallback(() => { store.clear(); setTick((t) => t + 1); }, [store]);
  const pause = useCallback(() => setPaused(true), []);
  const resume = useCallback(() => { setPaused(false); setTick((t) => t + 1); }, []);
  const frozen = useRef<CartesianSeries<TimedPoint>[] | null>(null);
  const series = useMemo(() => {
    if (paused && frozen.current) return frozen.current;
    const s = store.ids().map((id) => ({ id, data: store.get(id), x: 't', y: 'v' } as CartesianSeries<TimedPoint>));
    frozen.current = s;
    return s;
  }, [store, tick, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  const size = store.ids().reduce((a, id) => a + store.size(id), 0);
  const hoverProps = useMemo(() => ({ onPointerEnter: () => setHovered(true), onPointerLeave: () => setHovered(false) }), []);
  return { series, push, clear, paused, pause, resume, size, hoverProps };
}

/* ---------------------------------------------------------------- data-shape helpers */

export interface DatasetSeriesSpec { key: string; id?: string; name?: string; color?: string; type?: CartesianSeries['type']; axis?: string; stack?: string; [more: string]: unknown; }

/** Cartesian series from a row dataset (MUI `dataset` + `dataKey`): one series per key, sharing the x key. */
export function seriesFromDataset<R extends Record<string, any>>(dataset: R[], xKey: keyof R & string, specs: (string | DatasetSeriesSpec)[], defaults: Partial<CartesianSeries> = {}): CartesianSeries<R>[] {
  return specs.map((sp) => {
    const s: DatasetSeriesSpec = typeof sp === 'string' ? { key: sp } : sp;
    const { key, id, name, ...rest } = s;
    return { ...defaults, ...rest, id: id || key, name: name || key, data: dataset, x: xKey, y: key } as CartesianSeries<R>;
  });
}

/** A range bar series from rows with a start and an end value. */
export function rangeBarSeries<R extends Record<string, any>>(id: string, rows: R[], keys: { x: keyof R & string; start: keyof R & string; end: keyof R & string }, extra: Partial<CartesianSeries> = {}): CartesianSeries<R> {
  return { ...extra, id, type: 'rangeBar', data: rows, x: keys.x, y: keys.end, y0: keys.start } as CartesianSeries<R>;
}

/** An OHLC / candlestick series from rows with open, high, low, close fields. */
export function ohlcSeries<R extends Record<string, any>>(id: string, rows: R[], keys: { x: keyof R & string; open: keyof R & string; high: keyof R & string; low: keyof R & string; close: keyof R & string }, extra: Partial<CartesianSeries> = {}): CartesianSeries<R> {
  return { ...extra, id, type: extra.type === 'ohlc' ? 'ohlc' : 'candlestick', data: rows, x: keys.x, ohlc: (d: R) => [d[keys.open], d[keys.high], d[keys.low], d[keys.close]] } as CartesianSeries<R>;
}
