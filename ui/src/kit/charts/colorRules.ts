/*
 * colorRules: value-driven colour for every chart. Pure functions, no DOM.
 *
 *  - ColorMap: 'piecewise' (thresholds + colours), 'continuous' (min/max + 2 colours, a ramp or a function)
 *    and 'ordinal' (value -> colour). Used for line/area strokes and fills, bars, scatter points, heatmap cells
 *    and map shapes. Same semantics as the MUI X `colorMap`: n thresholds need n + 1 colours.
 *  - gradientStops(): turns a map into canvas/SVG gradient stops along a value axis (hard steps for piecewise).
 *  - resolvePalette(): `colors` prop that is either an array or a function of the light/dark mode.
 *  - piecewiseLegend(): legend rows for a piecewise map.
 */
import { colorRamp, mixColor } from './scale';

export type Thresholdish = number | Date;

export interface PiecewiseColorMap { type: 'piecewise'; thresholds: Thresholdish[]; colors: string[]; unknownColor?: string; }
export interface ContinuousColorMap {
  type: 'continuous';
  /** Default 0. */
  min?: number | Date;
  /** Default 100. */
  max?: number | Date;
  /** Two colours (from, to), a multi-stop ramp, or a function of t in 0..1. */
  color: string[] | ((t: number) => string);
  unknownColor?: string;
}
export interface OrdinalColorMap { type: 'ordinal'; values: (string | number | Date)[]; colors: string[]; unknownColor?: string; }
export type ColorMap = PiecewiseColorMap | ContinuousColorMap | OrdinalColorMap;

export const num = (v: unknown): number => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : v == null || v === '' ? NaN : +(v as any));

const sortedCache = new WeakMap<object, number[]>();
/** Thresholds as ascending numbers (unsorted input is sorted, cached per array identity). */
export function sortedThresholds(thresholds: Thresholdish[]): number[] {
  let s = sortedCache.get(thresholds);
  if (!s) { s = thresholds.map(num).filter((v) => !isNaN(v)).sort((a, b) => a - b); sortedCache.set(thresholds, s); }
  return s;
}

/** Index of the piece a value falls in: v < t0 -> 0, t0 <= v < t1 -> 1 ... v >= t(n-1) -> n (thresholds in any order). */
export function thresholdIndex(thresholds: Thresholdish[], v: number): number {
  const ts = sortedThresholds(thresholds);
  let i = 0;
  while (i < ts.length && v >= ts[i]) i++;
  return i;
}

/** Colour for a value under `map`; `fallback` when the value is unknown or there is no map. */
export function colorForValue(map: ColorMap | undefined, v: unknown, fallback?: string): string | undefined {
  if (!map) return fallback;
  if (map.type === 'ordinal') {
    const k = map.values.findIndex((x) => (x instanceof Date || v instanceof Date ? num(x) === num(v) : x === v));
    return k >= 0 ? map.colors[k % map.colors.length] : map.unknownColor ?? fallback;
  }
  const x = num(v);
  if (!isFinite(x)) return map.unknownColor ?? fallback;
  if (map.type === 'piecewise') {
    const i = thresholdIndex(map.thresholds, x);
    return map.colors[Math.min(i, map.colors.length - 1)] ?? fallback;
  }
  const lo = num(map.min ?? 0), hi = num(map.max ?? 100);
  const t = hi === lo ? 0 : Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return typeof map.color === 'function' ? map.color(t) : map.color.length === 2 ? mixColor(map.color[0], map.color[1], t) : colorRamp(map.color)(t);
}

export interface GradientStop { offset: number; color: string; }

/**
 * Gradient stops along a value axis spanning `domain` ([v at offset 0, v at offset 1]).
 * Piecewise maps produce hard steps (two stops at every threshold); continuous maps sample the ramp.
 * Ordinal maps have no gradient form and return [].
 */
export function gradientStops(map: ColorMap, domain: [number, number], samples = 12): GradientStop[] {
  const [d0, d1] = domain;
  const span = d1 - d0;
  if (!(span !== 0) || map.type === 'ordinal') return [];
  const off = (v: number) => Math.max(0, Math.min(1, (v - d0) / span));
  if (map.type === 'piecewise') {
    const ts = map.thresholds.map(num).filter(isFinite).sort((x, y) => x - y);
    const lo = Math.min(d0, d1), hi = Math.max(d0, d1), eps = 1e-9 * Math.abs(span);
    const inside = ts.filter((t) => t > lo && t < hi);
    const asc = span > 0;
    const walk = asc ? inside : inside.slice().reverse();
    const out: GradientStop[] = [];
    let prev = colorForValue(map, asc ? lo : hi) as string;
    out.push({ offset: 0, color: prev });
    for (const t of walk) {
      const after = colorForValue(map, asc ? t : t - eps) as string;
      out.push({ offset: off(t), color: prev }, { offset: off(t), color: after });
      prev = after;
    }
    out.push({ offset: 1, color: prev });
    return out;
  }
  const lo = num(map.min ?? 0), hi = num(map.max ?? 100);
  const out: GradientStop[] = [];
  // sample inside the visible domain only, so zoomed charts show the right slice of the ramp
  for (let i = 0; i <= samples; i++) { const v = d0 + (span * i) / samples; out.push({ offset: i / samples, color: colorForValue(map, hi === lo ? lo : v) as string }); }
  return out;
}

/** Palette from an array, or from a function of the colour mode. */
export function resolvePalette(colors: string[] | ((mode: 'light' | 'dark') => string[]) | undefined, mode: 'light' | 'dark'): string[] | undefined {
  if (!colors) return undefined;
  const c = typeof colors === 'function' ? colors(mode) : colors;
  return c && c.length ? c : undefined;
}

/** A colour that can be a string or a light/dark function (MUI `upColor` style). */
export const pickByMode = (c: string | ((mode: 'light' | 'dark') => string) | undefined, mode: 'light' | 'dark', fallback: string): string => (c === undefined ? fallback : typeof c === 'function' ? c(mode) : c);

export interface LegendPiece { color: string; from: number | null; to: number | null; label: string; }

/** Legend rows for a piecewise map ("< 10", "10 - 20", ">= 20"). `fmt` formats threshold values. */
export function piecewiseLegend(map: PiecewiseColorMap, fmt: (v: number) => string = (v) => String(v)): LegendPiece[] {
  const ts = sortedThresholds(map.thresholds);
  return map.colors.map((color, i) => {
    const from = i === 0 ? null : ts[i - 1];
    const to = i >= ts.length ? null : ts[i];
    const label = from == null && to != null ? `< ${fmt(to)}` : to == null && from != null ? `≥ ${fmt(from)}` : from != null && to != null ? `${fmt(from)} – ${fmt(to)}` : '';
    return { color, from, to, label };
  });
}

/** Samples a continuous map as evenly spaced colour stops for a legend bar. */
export function continuousStops(map: ContinuousColorMap, n = 8): string[] {
  const lo = num(map.min ?? 0), hi = num(map.max ?? 100);
  return Array.from({ length: n }, (_, i) => colorForValue(map, lo + ((hi - lo) * i) / Math.max(1, n - 1)) as string);
}

/** Domain [min, max] the map is defined over (piecewise/ordinal: derived from thresholds / values). */
export function mapDomain(map: ColorMap): [number, number] {
  if (map.type === 'continuous') return [num(map.min ?? 0), num(map.max ?? 100)];
  if (map.type === 'piecewise') { const t = map.thresholds.map(num); return t.length ? [Math.min(...t), Math.max(...t)] /* small-fixed: legend thresholds */ : [0, 1]; }
  return [0, Math.max(0, map.values.length - 1)];
}
