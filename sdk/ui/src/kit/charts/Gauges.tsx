/*
 * Gauges: AngularGauge, RadialBar / CircularProgress, LinearGauge, BulletGraph, Thermometer, Cylinder, LedGauge, KpiGauge.
 * SVG via ChartFrame, themed (resolved colours only), animated value changes honor prefers-reduced-motion.
 * Every gauge takes { value, min, max, ranges?, target?, unit?, label?, format? }.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useMorphProgress, useTweenedArray, useTweenedNumber } from './animation';
import type { AnimationConfig } from './animation';
import type { ReactNode } from 'react';
import { ChartFrame, TipRows, compact, full } from './ChartFrame';
import type { FrameContext, LegendItem } from './ChartFrame';
import type { ChartTheme } from './chartTheme';
import { readableColor } from './chartTheme';
import { arcPath, clamp, ellipsize, localPoint, polarToXY, textWidth, valueToAngle } from './geometry';
import { linearTicks } from './scale';
import { maxOf } from './safeMath';

/* ---------------------------------------------------------------- shared types + helpers */

export interface GaugeRange { from: number; to: number; color?: string; label?: string }

export interface GaugeProps {
  value: number | null | undefined;
  min?: number;
  max?: number;
  /** Colored bands. A band without `color` takes ok / warning / error from the theme, in order. */
  ranges?: GaugeRange[];
  target?: number;
  unit?: string;
  label?: string;
  format?: (v: number) => string;
  title?: ReactNode;
  subtitle?: ReactNode;
  height?: number | string;
  loading?: boolean;
  error?: string | null;
  /** Animate value changes (skipped under prefers-reduced-motion). Default true. */
  animate?: boolean | AnimationConfig;
  sx?: React.CSSProperties;
}

interface RRange { from: number; to: number; color: string; label?: string }

export function resolveRanges(ranges: GaugeRange[] | undefined, theme: ChartTheme): RRange[] {
  if (!ranges?.length) return [];
  const cycle = [theme.status.ok, theme.status.warning, theme.status.error];
  return ranges.map((r, i) => ({ from: r.from, to: r.to, color: r.color || cycle[i % cycle.length], label: r.label }));
}

export function rangeAt(rs: RRange[], v: number): RRange | undefined {
  let hit: RRange | undefined;
  for (const r of rs) if (v >= r.from && v <= r.to) hit = r;
  return hit;
}

const defFmt = (v: number) => full(v, 2);

/** Eased tween toward `target` (interruptible; immediate under prefers-reduced-motion or when animation is off). Shared core: animation.ts. */
export function useAnimatedNumber(target: number, enabled: boolean | AnimationConfig | undefined = true, duration = 600): number {
  const cfg: boolean | AnimationConfig = enabled === false ? false : typeof enabled === 'object' ? { duration, ...enabled } : { duration };
  return useTweenedNumber(target, cfg);
}

/** 0 -> 1 eased progress on mount (1 immediately under prefers-reduced-motion). Use to scale marks in. Shared core: animation.ts. */
export function useEntryProgress(enabled: boolean | AnimationConfig | undefined = true, duration = 700): number {
  const cfg: boolean | AnimationConfig = enabled === false ? false : typeof enabled === 'object' ? { duration, ...enabled } : { duration };
  return useMorphProgress('entry', cfg, 1).t;
}

interface Derived {
  min: number; max: number; raw: number; v: number; rs: RRange[]; cur: RRange | undefined; color: string;
  fmt: (v: number) => string; text: string; aria: string;
}

function useDerived(p: GaugeProps, theme: ChartTheme, fallbackColor?: string): Derived {
  const min = p.min ?? 0;
  const max = p.max ?? 100;
  const raw = typeof p.value === 'number' && isFinite(p.value) ? p.value : min;
  const v = useAnimatedNumber(clamp(raw, min, max), p.animate);
  const rs = resolveRanges(p.ranges, theme);
  const cur = rangeAt(rs, raw);
  const fmt = p.format || defFmt;
  const text = fmt(raw) + (p.unit ? ` ${p.unit}` : '');
  const aria = `${p.label || 'Gauge'}: ${text}${cur?.label ? `, ${cur.label}` : ''}, range ${fmt(min)} to ${fmt(max)}${p.target != null ? `, target ${fmt(p.target)}` : ''}`;
  return { min, max, raw, v, rs, cur, color: cur?.color || fallbackColor || theme.series[0], fmt, text, aria };
}

function tipContent(p: GaugeProps, d: Derived): ReactNode {
  const rows: { color?: string; label: ReactNode; value: ReactNode }[] = [{ color: d.color, label: 'Value', value: d.text }];
  if (d.cur?.label) rows.push({ color: d.cur.color, label: 'Status', value: d.cur.label });
  if (p.target != null) rows.push({ label: 'Target', value: d.fmt(p.target) + (p.unit ? ` ${p.unit}` : '') });
  rows.push({ label: 'Range', value: `${d.fmt(d.min)} – ${d.fmt(d.max)}` });
  return <TipRows title={p.label} rows={rows} />;
}

/** Pointer + focus handlers that drive the frame tooltip. */
function tipProps(ctx: FrameContext, p: GaugeProps, d: Derived) {
  return {
    role: 'img' as const,
    'aria-label': d.aria,
    tabIndex: 0,
    style: { display: 'block', outline: 'none' } as React.CSSProperties,
    onMouseMove: (e: React.MouseEvent<SVGSVGElement>) => { const pt = localPoint(e, e.currentTarget); ctx.tooltip.show(pt.x, pt.y, tipContent(p, d)); },
    onMouseLeave: () => ctx.tooltip.hide(),
    onFocus: (e: React.FocusEvent<SVGSVGElement>) => { e.currentTarget.style.outline = `2px solid ${ctx.theme.focus}`; ctx.tooltip.show(ctx.width / 2, 12, tipContent(p, d)); },
    onBlur: (e: React.FocusEvent<SVGSVGElement>) => { e.currentTarget.style.outline = 'none'; ctx.tooltip.hide(); },
  };
}

function GaugeFrame({ p, legend, h, children }: { p: GaugeProps; legend?: LegendItem[]; h?: number; children: (ctx: FrameContext) => ReactNode }) {
  const empty = p.value == null || (typeof p.value === 'number' && !isFinite(p.value));
  return (
    <ChartFrame title={p.title} subtitle={p.subtitle} height={p.height ?? h ?? 200} noExport legend={legend} loading={p.loading} error={p.error} empty={empty} emptyText="No value" sx={p.sx}
      summary={empty ? undefined : `${p.label || (typeof p.title === 'string' ? p.title : 'Gauge')}: ${(p.format || defFmt)(p.value as number)}${p.unit ? ' ' + p.unit : ''}`}>
      {children}
    </ChartFrame>
  );
}

const txt = (theme: ChartTheme, size: number, fill: string, weight = 400): React.SVGProps<SVGTextElement> => ({ fontFamily: theme.font, fontSize: size, fill, fontWeight: weight });

/* ---------------------------------------------------------------- AngularGauge */

export interface AngularGaugeProps extends GaugeProps {
  /** 'semi' = 180 degrees, 'arc' = 270 degrees. Default 'semi'. */
  sweep?: 'semi' | 'arc';
  /** 'needle' (bands + pointer) or 'arc' (filled arc, bands as a thin outer ring). Default 'needle'. */
  style?: 'needle' | 'arc';
}

export function AngularGauge(p: AngularGaugeProps) {
  return <GaugeFrame p={p} h={p.sweep === 'arc' ? 240 : 210}>{(ctx) => <AngularBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function AngularBody({ p, ctx }: { p: AngularGaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme);
  const semi = (p.sweep ?? 'semi') === 'semi';
  const needle = (p.style ?? 'needle') === 'needle';
  const [a0, a1] = semi ? [-90, 90] : [-135, 135];
  const m = 8;
  const tickPad = needle ? 24 : 14;
  let r: number, cx = w / 2, cy: number;
  if (semi) {
    r = Math.min((w - 2 * m) / 2 - tickPad, h - m - tickPad - 78);
    cy = m + tickPad + r;
  } else {
    r = Math.min((w - 2 * m) / 2, (h - 2 * m) / 1.707) - tickPad;
    cy = m + tickPad + r;
  }
  r = Math.max(30, r);
  const t = clamp(r * 0.2, 8, 30);
  const ang = (v: number) => valueToAngle(v, d.min, d.max, a0, a1);
  const av = ang(d.v);
  const valueSize = clamp(r * 0.3, 16, 36);
  const ticks = linearTicks(d.min, d.max, semi ? 5 : 7);
  const showTickLabels = needle && r >= 70;
  const textY = semi ? cy + 24 + valueSize * 0.5 : cy + r * 0.42;
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      {/* value + caption sit on the plain surface (inside the dial), so they come first in paint order */}
      <text x={cx} y={textY} textAnchor="middle" dominantBaseline="middle" {...txt(theme, valueSize, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)} style={{ fontVariantNumeric: 'tabular-nums' }}>{d.fmt(d.raw)}{p.unit && <tspan fontSize={Math.max(11, valueSize * 0.5)} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan>}</text>
      {p.label && <text x={cx} y={textY + valueSize * 0.5 + 12} textAnchor="middle" {...txt(theme, 12, theme.label)}>{ellipsize(p.label, Math.max(40, 2 * Math.min(cx, w - cx) - 16), 12)}<title>{p.label}</title></text>}
      {showTickLabels && ticks.map((tv) => { const lp = polarToXY(cx, cy, r + 16, ang(tv)); return <text key={tv} x={lp.x} y={lp.y} textAnchor="middle" dominantBaseline="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text>; })}
      {/* track */}
      <path d={arcPath(cx, cy, r - t, r, a0, a1)} fill={theme.grid} opacity={needle && d.rs.length ? 0 : 0.7} />
      {needle
        ? d.rs.map((rg, i) => {
            const s = clamp(rg.from, d.min, d.max), e = clamp(rg.to, d.min, d.max);
            return <path key={i} d={arcPath(cx, cy, r - t, r, ang(s), ang(e))} fill={rg.color} stroke={theme.surface} strokeWidth={1}><title>{rg.label || `${d.fmt(rg.from)} – ${d.fmt(rg.to)}`}</title></path>;
          })
        : (
          <>
            {d.rs.map((rg, i) => <path key={i} d={arcPath(cx, cy, r + 3, r + 7, ang(clamp(rg.from, d.min, d.max)), ang(clamp(rg.to, d.min, d.max)))} fill={rg.color}><title>{rg.label || `${d.fmt(rg.from)} – ${d.fmt(rg.to)}`}</title></path>)}
            {av - a0 > 0.4 && <path d={arcPath(cx, cy, r - t, r, a0, av)} fill={d.color} />}
          </>
        )}
      {/* ticks */}
      {ticks.map((tv) => {
        const a = ang(tv);
        const p0 = polarToXY(cx, cy, r + (needle ? 1 : 9), a), p1 = polarToXY(cx, cy, r + (needle ? 6 : 12), a);
        return (
          <g key={tv}>
            {needle && <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={theme.axis} strokeWidth={1} />}
          </g>
        );
      })}
      {!showTickLabels && (
        <>
          <text x={polarToXY(cx, cy, r - t / 2, a0).x} y={cy + 14} textAnchor="middle" {...txt(theme, 11, theme.label)}>{compact(d.min)}</text>
          <text x={polarToXY(cx, cy, r - t / 2, a1).x} y={cy + 14} textAnchor="middle" {...txt(theme, 11, theme.label)}>{compact(d.max)}</text>
        </>
      )}
      {/* target */}
      {p.target != null && (() => {
        const a = ang(p.target);
        const q0 = polarToXY(cx, cy, r - t - 4, a), q1 = polarToXY(cx, cy, r + (needle ? 5 : 10), a);
        return <line x1={q0.x} y1={q0.y} x2={q1.x} y2={q1.y} stroke={theme.text} strokeWidth={3} strokeLinecap="round"><title>{`Target ${d.fmt(p.target)}`}</title></line>;
      })()}
      {/* needle */}
      {needle && (() => {
        const tip = polarToXY(cx, cy, r - t * 0.25, av);
        const b1 = polarToXY(cx, cy, 5, av + 90), b2 = polarToXY(cx, cy, 5, av - 90);
        return (
          <g>
            <polygon points={`${tip.x},${tip.y} ${b1.x},${b1.y} ${b2.x},${b2.y}`} fill={theme.text} />
            <circle cx={cx} cy={cy} r={7} fill={theme.text} stroke={theme.surface} strokeWidth={2} />
          </g>
        );
      })()}
    </svg>
  );
}

/* ---------------------------------------------------------------- RadialBar / CircularProgress */

export interface RadialRing { id?: string; label: string; value: number; min?: number; max?: number; color?: string; unit?: string; ranges?: GaugeRange[]; /** Target tick on the same scale as value. */ target?: number }

export interface RadialBarProps {
  rings: RadialRing[];
  /** 'full' = 360 degrees, 'arc' = 270. Default 'full'. */
  sweep?: 'full' | 'arc';
  format?: (v: number) => string;
  /** Center content: text for the single-ring case is automatic; pass a node/string to override. */
  center?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  height?: number | string;
  loading?: boolean;
  error?: string | null;
  animate?: boolean | AnimationConfig;
  sx?: React.CSSProperties;
}

export function RadialBar(p: RadialBarProps) {
  const [hidden, setHidden] = useState<string[]>([]);
  const idOf = (r: RadialRing, i: number) => r.id || `${i}`;
  return (
    <ChartFrame title={p.title} subtitle={p.subtitle} height={p.height ?? 240} noExport loading={p.loading} error={p.error} empty={!p.rings.length} sx={p.sx}
      legend={(th) => p.rings.length > 1 ? p.rings.map((r, i) => ({ id: idOf(r, i), name: r.label, color: r.color || th.series[i % th.series.length], hidden: hidden.includes(idOf(r, i)) })) : []}
      onLegendToggle={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
      summary={p.rings.map((r) => `${r.label} ${r.value}`).join(', ')}>
      {(ctx) => <RadialBody p={p} ctx={ctx} hidden={hidden} />}
    </ChartFrame>
  );
}

function RadialBody({ p, ctx, hidden }: { p: RadialBarProps; ctx: FrameContext; hidden: string[] }) {
  const { width: w, height: h, theme } = ctx;
  const fmt = p.format || defFmt;
  const rings = p.rings.map((r, i) => ({ r, i, id: r.id || `${i}` })).filter((x) => !hidden.includes(x.id));
  // Tween every ring's own value (indexed by original ring position so hiding a ring does not shift the others' tweens).
  const tweened = useTweenedArray(p.rings.map((r) => clamp(r.value, r.min ?? 0, r.max ?? 100)), p.animate);
  const arc = p.sweep === 'arc';
  const [a0, a1] = arc ? [-135, 135] : [0, 360];
  const n = Math.max(1, rings.length);
  const R = Math.min(w, h) / 2 - 8;
  const gap = 5;
  const th = clamp((R * (n === 1 ? 0.3 : 0.85) - (n - 1) * gap) / n, 6, 26);
  const cx = w / 2, cy = h / 2 + (arc ? R * 0.12 : 0);
  const single = rings.length === 1 ? rings[0] : null;
  const sd = single ? resolveRanges(single.r.ranges, theme) : [];
  const sCur = single ? rangeAt(sd, single.r.value) : undefined;
  return (
    <svg width={w} height={h} role="group" aria-label={p.rings.map((r) => `${r.label} ${fmt(r.value)}${r.unit || ''}`).join(', ')} style={{ display: 'block' }}>
      {single && p.center == null && (() => {
        // value + caption as one stacked block sized to the hole; caption is dropped when it cannot fit
        const inner = R - th - 4;
        const vSize = clamp(inner * 0.38, 14, 36);
        const showCap = inner >= 34;
        const H = vSize + (showCap ? 20 : 0);
        const top = cy - H / 2;
        return (
          <g>
            <text x={cx} y={top + vSize / 2} textAnchor="middle" dominantBaseline="middle" {...txt(theme, vSize, sCur ? readableColor(theme, sCur.color) : theme.text, 600)}>{fmt(single.r.value)}{single.r.unit ? <tspan fontSize={Math.max(11, vSize * 0.4)} fill={theme.label} fontWeight={400} dx={3}>{single.r.unit}</tspan> : null}</text>
            {showCap && <text x={cx} y={top + vSize + 13} textAnchor="middle" dominantBaseline="middle" {...txt(theme, 12, theme.label)}>{ellipsize(single.r.label, inner * 1.7, 12)}</text>}
          </g>
        );
      })()}
      {rings.map((x, j) => {
        const mn = x.r.min ?? 0, mx = x.r.max ?? 100;
        const frac = clamp(((tweened[x.i] ?? x.r.value) - mn) / (mx - mn || 1), 0, 1);
        const rs = resolveRanges(x.r.ranges, theme);
        const color = x.r.color || rangeAt(rs, x.r.value)?.color || theme.series[x.i % theme.series.length];
        const ro = R - j * (th + gap), ri = ro - th;
        const end = a0 + (a1 - a0) * frac;
        const label = `${x.r.label}: ${fmt(x.r.value)}${x.r.unit ? ' ' + x.r.unit : ''} (${Math.round(((x.r.value - mn) / (mx - mn || 1)) * 100)}%)`;
        return (
          <g key={x.id} tabIndex={0} role="img" aria-label={label} style={{ outline: 'none' }}
            onMouseMove={(e) => { const pt = localPoint(e, e.currentTarget.ownerSVGElement!); ctx.tooltip.show(pt.x, pt.y, <TipRows title={x.r.label} rows={[{ color, label: 'Value', value: fmt(x.r.value) + (x.r.unit ? ` ${x.r.unit}` : '') }, { label: 'Range', value: `${fmt(mn)} – ${fmt(mx)}` }, ...(x.r.target != null ? [{ label: 'Target', value: fmt(x.r.target) }] : [])]} />); }}
            onMouseLeave={() => ctx.tooltip.hide()}
            onFocus={(e) => { e.currentTarget.querySelector('.fz-focus')?.setAttribute('opacity', '1'); ctx.tooltip.show(cx, 12, <TipRows title={x.r.label} rows={[{ color, label: 'Value', value: fmt(x.r.value) }]} />); }}
            onBlur={(e) => { e.currentTarget.querySelector('.fz-focus')?.setAttribute('opacity', '0'); ctx.tooltip.hide(); }}>
            <path d={arcPath(cx, cy, ri, ro, a0, a1)} fill={theme.grid} opacity={0.6} />
            {end - a0 > 0.3 && <path d={arcPath(cx, cy, ri, ro, a0, end)} fill={color} />}
            {x.r.target != null && isFinite(x.r.target) && (() => {
              const ta = a0 + (a1 - a0) * clamp((x.r.target - mn) / (mx - mn || 1), 0, 1);
              const t0 = polarToXY(cx, cy, ri - 3, ta), t1 = polarToXY(cx, cy, ro + 3, ta);
              return (
                <g pointerEvents="none">
                  <line x1={t0.x} y1={t0.y} x2={t1.x} y2={t1.y} stroke={theme.surface} strokeWidth={5.5} strokeLinecap="round" />
                  <line x1={t0.x} y1={t0.y} x2={t1.x} y2={t1.y} stroke={theme.text} strokeWidth={2.5} strokeLinecap="round" />
                </g>
              );
            })()}
            <path className="fz-focus" d={arcPath(cx, cy, ri - 2, ro + 2, a0, a1)} fill="none" stroke={theme.focus} strokeWidth={2} opacity={0} />
          </g>
        );
      })}
      {p.center != null ? (
        <foreignObject x={cx - (R - th) * 0.8} y={cy - 24} width={(R - th) * 1.6} height={48}><div style={{ textAlign: 'center', fontFamily: theme.font, color: theme.text, fontSize: 18, fontWeight: 600 }}>{p.center}</div></foreignObject>
      ) : null}
    </svg>
  );
}

export interface CircularProgressProps extends GaugeProps { sweep?: 'full' | 'arc' }

/** Single-ring RadialBar with the standard gauge props. */
export function CircularProgress(p: CircularProgressProps) {
  return (
    <RadialBar
      rings={p.value == null ? [] : [{ label: p.label || 'Progress', value: p.value, min: p.min, max: p.max, unit: p.unit, ranges: p.ranges, target: p.target }]}
      sweep={p.sweep} format={p.format} title={p.title} subtitle={p.subtitle} height={p.height ?? 200} loading={p.loading} error={p.error} animate={p.animate} sx={p.sx}
    />
  );
}

/* ---------------------------------------------------------------- LinearGauge */

export interface LinearGaugeProps extends GaugeProps { orientation?: 'horizontal' | 'vertical' }

export function LinearGauge(p: LinearGaugeProps) {
  const vert = p.orientation === 'vertical';
  return <GaugeFrame p={p} h={vert ? 260 : 96}>{(ctx) => <LinearBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function LinearBody({ p, ctx }: { p: LinearGaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme);
  const vert = p.orientation === 'vertical';
  const t = 16;
  const ticks = linearTicks(d.min, d.max, vert ? 6 : clamp(Math.floor(w / 70), 3, 8));
  const header = 34;
  const x0 = vert ? 0 : 16, x1 = w - 16;
  const bx = vert ? w / 2 - t / 2 - 18 : 0;
  const by0 = header + 8, by1 = h - 14;
  const pos = (v: number) => (vert ? by1 - ((clamp(v, d.min, d.max) - d.min) / (d.max - d.min || 1)) * (by1 - by0) : x0 + ((clamp(v, d.min, d.max) - d.min) / (d.max - d.min || 1)) * (x1 - x0));
  const trackY = header + 14;
  const bands = d.rs.length ? d.rs : [{ from: d.min, to: d.max, color: theme.grid, label: undefined as string | undefined }];
  const pv = pos(d.v);
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      <text x={vert ? w / 2 : 16} y={header - 10} textAnchor={vert ? 'middle' : 'start'} {...txt(theme, 22, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)}>{d.fmt(d.raw)}{p.unit ? <tspan fontSize={12} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan> : null}</text>
      {p.label && !vert && (() => { const room = w - 48 - textWidth(d.fmt(d.raw) + (p.unit ? ' ' + p.unit : ''), 22); const t = room >= 36 ? ellipsize(p.label, room, 12) : ''; return t ? <text x={w - 16} y={header - 10} textAnchor="end" {...txt(theme, 12, theme.label)}>{t}<title>{p.label}</title></text> : null; })()}
      {bands.map((b, i) => {
        const a = pos(clamp(b.from, d.min, d.max)), c = pos(clamp(b.to, d.min, d.max));
        return vert
          ? <rect key={i} x={bx} y={Math.min(a, c)} width={t} height={Math.abs(a - c)} fill={b.color} opacity={d.rs.length ? 0.9 : 0.7}><title>{b.label || `${d.fmt(b.from)} – ${d.fmt(b.to)}`}</title></rect>
          : <rect key={i} x={Math.min(a, c)} y={trackY} width={Math.abs(a - c)} height={t} fill={b.color} opacity={d.rs.length ? 0.9 : 0.7}><title>{b.label || `${d.fmt(b.from)} – ${d.fmt(b.to)}`}</title></rect>;
      })}
      {ticks.map((tv) => vert
        ? <g key={tv}><line x1={bx + t} y1={pos(tv)} x2={bx + t + 5} y2={pos(tv)} stroke={theme.axis} /><text x={bx + t + 9} y={pos(tv)} dominantBaseline="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text></g>
        : <g key={tv}><line x1={pos(tv)} y1={trackY + t} x2={pos(tv)} y2={trackY + t + 5} stroke={theme.axis} /><text x={pos(tv)} y={trackY + t + 18} textAnchor="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text></g>)}
      {/* target */}
      {p.target != null && (vert
        ? <line x1={bx - 4} x2={bx + t + 4} y1={pos(p.target)} y2={pos(p.target)} stroke={theme.text} strokeWidth={3}><title>{`Target ${d.fmt(p.target)}`}</title></line>
        : <line y1={trackY - 4} y2={trackY + t + 4} x1={pos(p.target)} x2={pos(p.target)} stroke={theme.text} strokeWidth={3}><title>{`Target ${d.fmt(p.target)}`}</title></line>)}
      {/* pointer */}
      {vert
        ? <polygon points={`${bx - 3},${pv} ${bx - 13},${pv - 7} ${bx - 13},${pv + 7}`} fill={theme.text} />
        : <polygon points={`${pv},${trackY - 2} ${pv - 7},${trackY - 12} ${pv + 7},${trackY - 12}`} fill={theme.text} />}
    </svg>
  );
}

/* ---------------------------------------------------------------- BulletGraph */

export interface BulletItem { label?: string; value: number; min?: number; max?: number; ranges?: GaugeRange[]; target?: number; unit?: string; format?: (v: number) => string }
export interface BulletGraphProps extends Omit<GaugeProps, 'value'> { value?: number | null; items?: BulletItem[] }

export function BulletGraph(p: BulletGraphProps) {
  const items: BulletItem[] = p.items ?? (p.value == null ? [] : [{ label: p.label, value: p.value, min: p.min, max: p.max, ranges: p.ranges, target: p.target, unit: p.unit, format: p.format }]);
  const rowH = 38;
  return (
    <ChartFrame title={p.title} subtitle={p.subtitle} height={p.height ?? Math.max(70, items.length * rowH + 30)} noExport loading={p.loading} error={p.error} empty={!items.length} emptyText="No value" sx={p.sx}
      summary={items.map((i) => `${i.label || 'Value'} ${i.value}${i.target != null ? ` of target ${i.target}` : ''}`).join(', ')}>
      {(ctx) => <BulletBody items={items} ctx={ctx} animate={p.animate} />}
    </ChartFrame>
  );
}

function BulletBody({ items, ctx, animate }: { items: BulletItem[]; ctx: FrameContext; animate?: boolean | AnimationConfig }) {
  const { width: w, height: h, theme } = ctx;
  const labelW = items.some((i) => i.label) ? clamp(maxOf(items.map((i) => (i.label || '').length)) * 6.6 + 8, 50, w * 0.3) : 0;
  const valueW = 64;
  const x0 = labelW, x1 = w - valueW - 8;
  const rowH = Math.min(44, (h - 24) / items.length);
  const tweened = useTweenedArray(items.map((it) => it.value), animate); // per-bar tween (a shared sum scale cannot animate redistributions or decreases)
  // one axis under the chart is only truthful when every row uses the same scale; otherwise each row gets its own ticks
  const mn0 = items[0]?.min ?? 0, mx0 = items[0]?.max ?? 100;
  const shared = items.every((it) => (it.min ?? 0) === mn0 && (it.max ?? 100) === mx0);
  const shades = [0.5, 0.32, 0.17, 0.09];
  const axisTicks = (mn: number, mx: number, ty: number) => linearTicks(mn, mx, clamp(Math.floor((x1 - x0) / 70), 3, 8)).map((tv) => {
    const x = x0 + ((tv - mn) / (mx - mn || 1)) * (x1 - x0);
    return <g key={tv}><line x1={x} x2={x} y1={ty - 4} y2={ty} stroke={theme.axis} /><text x={x} y={ty + 11} textAnchor="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text></g>;
  });
  return (
    <svg width={w} height={h} role="group" aria-label="Bullet graph" style={{ display: 'block' }}>
      {items.map((it, i) => {
        const mn = it.min ?? 0, mx = it.max ?? 100;
        const sx = (v: number) => x0 + ((clamp(v, mn, mx) - mn) / (mx - mn || 1)) * (x1 - x0);
        const fmt = it.format || defFmt;
        const y = 8 + i * rowH, bh = Math.min(26, rowH - (shared ? 8 : 22));
        const rs = it.ranges?.length ? it.ranges : [{ from: mn, to: mx }];
        const label = `${it.label || 'Value'}: ${fmt(it.value)}${it.unit ? ' ' + it.unit : ''}${it.target != null ? `, target ${fmt(it.target)}` : ''}`;
        return (
          <g key={i} role="img" aria-label={label} tabIndex={0} style={{ outline: 'none' }}
            onMouseMove={(e) => { const pt = localPoint(e, e.currentTarget.ownerSVGElement!); ctx.tooltip.show(pt.x, pt.y, <TipRows title={it.label} rows={[{ label: 'Value', value: fmt(it.value) + (it.unit ? ` ${it.unit}` : '') }, ...(it.target != null ? [{ label: 'Target', value: fmt(it.target) }] : [])]} />); }}
            onMouseLeave={() => ctx.tooltip.hide()}
            onFocus={(e) => { e.currentTarget.style.outline = `2px solid ${theme.focus}`; }} onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}>
            {it.label && <text x={labelW - 8} y={y + bh / 2} textAnchor="end" dominantBaseline="middle" {...txt(theme, 12, theme.label)}>{ellipsize(it.label, Math.max(20, labelW - 12), 12)}<title>{it.label}</title></text>}
            {rs.map((r, j) => {
              const col = (r as GaugeRange).color;
              return <rect key={j} x={sx(r.from)} y={y} width={Math.max(0, sx(r.to) - sx(r.from))} height={bh} fill={col || theme.axis} opacity={col ? 0.35 : shades[Math.min(shades.length - 1, rs.length - 1 - j)]}><title>{(r as GaugeRange).label || `${fmt(r.from)} – ${fmt(r.to)}`}</title></rect>;
            })}
            <rect x={x0} y={y + bh / 3} width={Math.max(0, sx(tweened[i] ?? it.value) - x0)} height={bh / 3} fill={theme.text} />
            {it.target != null && <line x1={sx(it.target)} x2={sx(it.target)} y1={y + bh * 0.15} y2={y + bh * 0.85} stroke={theme.text} strokeWidth={3} />}
            <text x={w - 4} y={y + bh / 2} textAnchor="end" dominantBaseline="middle" {...txt(theme, 13, theme.text, 600)}>{fmt(it.value)}{it.unit ? <tspan fontSize={11} fill={theme.label} fontWeight={400} dx={2}>{it.unit}</tspan> : null}</text>
            {!shared && axisTicks(mn, mx, y + bh + 4)}
          </g>
        );
      })}
      {shared && items.length > 0 && axisTicks(mn0, mx0, 8 + items.length * rowH + 4)}
    </svg>
  );
}

/* ---------------------------------------------------------------- Thermometer */

export function Thermometer(p: GaugeProps) {
  return <GaugeFrame p={p} h={260}>{(ctx) => <ThermoBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function ThermoBody({ p, ctx }: { p: GaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme, theme.status.error);
  const header = 30;
  const bulbR = clamp(Math.min(w, h) * 0.11, 14, 26);
  const tw = bulbR * 0.8;
  const cx = w * 0.4;
  const top = header + 8, bulbCy = h - bulbR - 6;
  const bot = bulbCy - bulbR * 0.6;
  const y = (v: number) => bot - ((clamp(v, d.min, d.max) - d.min) / (d.max - d.min || 1)) * (bot - top - tw / 2);
  const ticks = linearTicks(d.min, d.max, 6);
  const yv = y(d.v);
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      <text x={w / 2} y={header - 8} textAnchor="middle" {...txt(theme, 22, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)}>{d.fmt(d.raw)}{p.unit ? <tspan fontSize={12} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan> : null}</text>
      <rect x={cx - tw / 2} y={top} width={tw} height={bot - top + 4} rx={tw / 2} fill={theme.surface} stroke={theme.axis} strokeWidth={2} />
      <circle cx={cx} cy={bulbCy} r={bulbR} fill={theme.surface} stroke={theme.axis} strokeWidth={2} />
      <rect x={cx - tw / 2 + 3} y={yv} width={tw - 6} height={Math.max(0, bulbCy - yv)} fill={d.color} />
      <circle cx={cx} cy={bulbCy} r={bulbR - 4} fill={d.color} />
      {d.rs.map((rg, i) => <rect key={i} x={cx + tw / 2 + 3} y={Math.min(y(rg.from), y(rg.to))} width={4} height={Math.abs(y(rg.to) - y(rg.from))} fill={rg.color}><title>{rg.label || `${d.fmt(rg.from)} – ${d.fmt(rg.to)}`}</title></rect>)}
      {ticks.map((tv) => <g key={tv}><line x1={cx + tw / 2 + 10} x2={cx + tw / 2 + 15} y1={y(tv)} y2={y(tv)} stroke={theme.axis} /><text x={cx + tw / 2 + 19} y={y(tv)} dominantBaseline="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text></g>)}
      {p.target != null && <g><line x1={cx - tw / 2 - 8} x2={cx + tw / 2 + 8} y1={y(p.target)} y2={y(p.target)} stroke={theme.text} strokeWidth={3}><title>{`Target ${d.fmt(p.target)}`}</title></line></g>}
    </svg>
  );
}

/* ---------------------------------------------------------------- Cylinder */

export function Cylinder(p: GaugeProps) {
  return <GaugeFrame p={p} h={260}>{(ctx) => <CylBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function CylBody({ p, ctx }: { p: GaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme);
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const header = 30;
  const bw = Math.min(w * 0.5, 170);
  const ry = bw * 0.11;
  const cx = w * 0.42;
  const left = cx - bw / 2, right = cx + bw / 2;
  const top = header + 8 + ry, bot = h - ry - 8;
  const y = (v: number) => bot - ((clamp(v, d.min, d.max) - d.min) / (d.max - d.min || 1)) * (bot - top);
  const yl = y(d.v);
  const ticks = linearTicks(d.min, d.max, 5);
  const col = d.color;
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      <defs>
        <linearGradient id={`${gid}b`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor={col} stopOpacity={0.78} /><stop offset="0.35" stopColor={col} stopOpacity={1} /><stop offset="1" stopColor={col} stopOpacity={0.72} /></linearGradient>
        <linearGradient id={`${gid}g`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor={theme.grid} stopOpacity={0.9} /><stop offset="0.4" stopColor={theme.grid} stopOpacity={0.35} /><stop offset="1" stopColor={theme.grid} stopOpacity={0.8} /></linearGradient>
        <clipPath id={`${gid}c`}><path d={`M${left} ${top}L${left} ${bot}A${bw / 2} ${ry} 0 0 0 ${right} ${bot}L${right} ${top}Z`} /></clipPath>
      </defs>
      <text x={w / 2} y={header - 8} textAnchor="middle" {...txt(theme, 22, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)}>{d.fmt(d.raw)}{p.unit ? <tspan fontSize={12} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan> : null}</text>
      {/* empty tank body */}
      <path d={`M${left} ${top}L${left} ${bot}A${bw / 2} ${ry} 0 0 0 ${right} ${bot}L${right} ${top}Z`} fill={`url(#${gid}g)`} />
      {/* liquid */}
      <g clipPath={`url(#${gid}c)`}>
        <rect x={left} y={yl} width={bw} height={Math.max(0, h - yl)} fill={`url(#${gid}b)`} />
        <ellipse cx={cx} cy={yl} rx={bw / 2} ry={ry} fill={col} />
        <ellipse cx={cx} cy={yl} rx={bw / 2} ry={ry} fill={theme.surface} opacity={0.22} />
      </g>
      {/* shell */}
      <path d={`M${left} ${top}L${left} ${bot}A${bw / 2} ${ry} 0 0 0 ${right} ${bot}L${right} ${top}`} fill="none" stroke={theme.axis} strokeWidth={2} />
      <ellipse cx={cx} cy={top} rx={bw / 2} ry={ry} fill="none" stroke={theme.axis} strokeWidth={2} />
      {ticks.map((tv) => <g key={tv}><line x1={right + 8} x2={right + 14} y1={y(tv)} y2={y(tv)} stroke={theme.axis} /><text x={right + 18} y={y(tv)} dominantBaseline="middle" {...txt(theme, 11, theme.label)}>{compact(tv)}</text></g>)}
      {p.target != null && <line x1={left - 8} x2={right + 6} y1={y(p.target)} y2={y(p.target)} stroke={theme.text} strokeWidth={2.5} strokeDasharray="6 3"><title>{`Target ${d.fmt(p.target)}`}</title></line>}
    </svg>
  );
}

/* ---------------------------------------------------------------- LedGauge */

export interface LedGaugeProps extends GaugeProps { segments?: number; orientation?: 'horizontal' | 'vertical' }

export function LedGauge(p: LedGaugeProps) {
  return <GaugeFrame p={p} h={p.orientation === 'vertical' ? 220 : 90}>{(ctx) => <LedBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function LedBody({ p, ctx }: { p: LedGaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme);
  const n = p.segments ?? 20;
  const vert = p.orientation === 'vertical';
  const frac = (d.v - d.min) / (d.max - d.min || 1);
  const lit = Math.round(clamp(frac, 0, 1) * n);
  const header = 32;
  const gap = 3;
  const segLen = vert ? (h - header - 6 - gap * (n - 1)) / n : (w - 32 - gap * (n - 1)) / n;
  const segThick = vert ? clamp(w * 0.4, 14, 36) : clamp(h - header - 26, 14, 36);
  const colorAt = (i: number) => rangeAt(d.rs, d.min + ((i + 0.5) / n) * (d.max - d.min))?.color || theme.series[0];
  const originX = vert ? w / 2 - segThick / 2 : 16;
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      <text x={vert ? w / 2 : 16} y={header - 10} textAnchor={vert ? 'middle' : 'start'} {...txt(theme, 22, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)}>{d.fmt(d.raw)}{p.unit ? <tspan fontSize={12} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan> : null}</text>
      {p.label && !vert && (() => { const room = w - 48 - textWidth(d.fmt(d.raw) + (p.unit ? ' ' + p.unit : ''), 22); const t = room >= 36 ? ellipsize(p.label, room, 12) : ''; return t ? <text x={w - 16} y={header - 10} textAnchor="end" {...txt(theme, 12, theme.label)}>{t}<title>{p.label}</title></text> : null; })()}
      {Array.from({ length: n }, (_, i) => {
        const on = i < lit;
        const pos = i * (segLen + gap);
        const fill = on ? colorAt(i) : theme.grid;
        return vert
          ? <rect key={i} x={originX} y={h - 6 - pos - segLen} width={segThick} height={segLen} rx={2} fill={fill} opacity={on ? 1 : 0.55} />
          : <rect key={i} x={originX + pos} y={header + 2} width={segLen} height={segThick} rx={2} fill={fill} opacity={on ? 1 : 0.55} />;
      })}
      {p.target != null && (() => {
        const tf = clamp((p.target - d.min) / (d.max - d.min || 1), 0, 1);
        const pos = tf * (n * (segLen + gap) - gap);
        return vert
          ? <line x1={originX - 6} x2={originX + segThick + 6} y1={h - 6 - pos} y2={h - 6 - pos} stroke={theme.text} strokeWidth={2.5}><title>{`Target ${d.fmt(p.target)}`}</title></line>
          : <line y1={header - 2} y2={header + segThick + 6} x1={originX + pos} x2={originX + pos} stroke={theme.text} strokeWidth={2.5}><title>{`Target ${d.fmt(p.target)}`}</title></line>;
      })()}
      {!vert && <>
        <text x={16} y={header + segThick + 18} {...txt(theme, 11, theme.label)}>{compact(d.min)}</text>
        <text x={w - 16} y={header + segThick + 18} textAnchor="end" {...txt(theme, 11, theme.label)}>{compact(d.max)}</text>
      </>}
      {vert && <>
        <text x={originX + segThick + 8} y={h - 8} {...txt(theme, 11, theme.label)}>{compact(d.min)}</text>
        <text x={originX + segThick + 8} y={header + 8} {...txt(theme, 11, theme.label)}>{compact(d.max)}</text>
      </>}
    </svg>
  );
}

/* ---------------------------------------------------------------- KpiGauge (dashboard tile) */

export function KpiGauge(p: GaugeProps) {
  return <GaugeFrame p={p} h={104}>{(ctx) => <KpiBody p={p} ctx={ctx} />}</GaugeFrame>;
}

function KpiBody({ p, ctx }: { p: GaugeProps; ctx: FrameContext }) {
  const { width: w, height: h, theme } = ctx;
  const d = useDerived(p, theme);
  const arcR = clamp(Math.min(h - 18, w * 0.34), 28, 70);
  const acx = w - arcR - 8, acy = h / 2 + arcR * 0.35;
  const th = clamp(arcR * 0.22, 6, 12);
  const ang = (v: number) => valueToAngle(v, d.min, d.max, -90, 90);
  const delta = p.target != null ? d.raw - p.target : null;
  const showArc = w >= 170;
  const big = clamp(Math.min(h * 0.38, (showArc ? acx - arcR - 16 : w - 16) / Math.max(3, d.fmt(d.raw).length) / 0.6), 18, 40);
  return (
    <svg width={w} height={h} {...tipProps(ctx, p, d)}>
      <text x={8} y={20} {...txt(theme, 12, theme.label)}>{ellipsize(p.label || '', w - 16, 12)}<title>{p.label}</title></text>
      <text x={8} y={22 + big} {...txt(theme, big, d.cur ? readableColor(theme, d.cur.color) : theme.text, 600)} style={{ fontVariantNumeric: 'tabular-nums' }}>{d.fmt(d.raw)}{p.unit ? <tspan fontSize={Math.max(11, big * 0.4)} fill={theme.label} fontWeight={400} dx={3}>{p.unit}</tspan> : null}</text>
      {delta != null && <text x={8} y={h - 8} {...txt(theme, 12, delta >= 0 ? theme.status.ok : theme.status.error, 500)}>{delta >= 0 ? '▲' : '▼'} {d.fmt(Math.abs(delta))} vs target {d.fmt(p.target as number)}</text>}
      {showArc && <text x={acx} y={acy - 2} textAnchor="middle" {...txt(theme, 11, theme.label)}>{Math.round(clamp((d.raw - d.min) / (d.max - d.min || 1), 0, 1) * 100)}%</text>}
      {showArc && (
        <>
          <path d={arcPath(acx, acy, arcR - th, arcR, -90, 90)} fill={theme.grid} opacity={0.7} />
          {ang(d.v) + 90 > 0.4 && <path d={arcPath(acx, acy, arcR - th, arcR, -90, ang(d.v))} fill={d.color} />}
          {p.target != null && (() => { const a = ang(p.target), q0 = polarToXY(acx, acy, arcR - th - 3, a), q1 = polarToXY(acx, acy, arcR + 3, a); return <line x1={q0.x} y1={q0.y} x2={q1.x} y2={q1.y} stroke={theme.text} strokeWidth={2.5} />; })()}
        </>
      )}
      {!showArc && <rect x={8} y={h - 6} width={Math.max(0, (w - 16) * clamp((d.v - d.min) / (d.max - d.min || 1), 0, 1))} height={4} rx={2} fill={d.color} />}
    </svg>
  );
}
