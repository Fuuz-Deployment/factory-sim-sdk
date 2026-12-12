/*
 * cartesianLogic: pure helpers behind CartesianChart's axis, layout, interaction and label features (no DOM, unit tested).
 */
import { niceDomain } from './scale';
import { maxOf } from './safeMath';

export type DomainLimit = 'nice' | 'strict' | ((lo: number, hi: number) => { min: number; max: number });

/** Applies a MUI-style domainLimit to a data extent. */
export function applyDomainLimit(lo: number, hi: number, limit: DomainLimit = 'nice', ticks = 6, log = false): [number, number] {
  if (typeof limit === 'function') { const r = limit(lo, hi); return [r.min, r.max]; }
  if (limit === 'strict') return lo === hi ? [lo - 1, hi + 1] : [lo, hi];
  if (log) {
    // a non-positive lower bound (bars / areas pull the domain to 0) has no place on a log axis: Math.pow(10, floor(log10(5e-324))) underflows
    // to 0 and the scale spans ~324 decades. Anchor it six decades under the upper bound instead.
    const a = lo > 0 ? lo : hi > 0 ? hi * 1e-6 : Number.MIN_VALUE, b = Math.max(hi, a);
    return [Math.pow(10, Math.floor(Math.log10(a))), Math.pow(10, Math.ceil(Math.log10(b === a ? a * 10 : b)))];
  }
  return niceDomain(lo, hi, ticks);
}

/** Bar width and step inside one category band for `count` bar groups. `innerGap` (ratio of bar width, negative = overlap) switches to the MUI barGapRatio model. */
export function barSlotLayout(count: number, bandWidth: number, innerGap?: number): { w: number; step: number } {
  const n = Math.max(1, count);
  if (innerGap === undefined) { const slot = bandWidth / n; return { w: Math.max(1, slot - (n > 1 ? 1 : 0)), step: slot }; }
  const w = bandWidth / (n + (n - 1) * innerGap);
  return { w: Math.max(1, w), step: w * (1 + innerGap) };
}

/** Contiguous runs of categories that share a group name: [{label, from, to}] with inclusive indexes. */
export function groupSpans(cats: string[], getValue: (cat: string, index: number) => string): { label: string; from: number; to: number }[] {
  const out: { label: string; from: number; to: number }[] = [];
  cats.forEach((c, i) => { const g = getValue(c, i); const last = out[out.length - 1]; if (last && last.label === g) last.to = i; else out.push({ label: g, from: i, to: i }); });
  return out;
}

/** Filters candidate ticks by an explicit interval (array of values, or predicate) and a minimum step. */
export function pickTicks(all: number[], o: { interval?: number[] | ((v: number, i: number) => boolean); minStep?: number } = {}): number[] {
  let t = all;
  if (Array.isArray(o.interval)) t = o.interval.slice();
  else if (typeof o.interval === 'function') t = all.filter(o.interval);
  if (o.minStep && t.length > 1) {
    const out: number[] = [];
    for (const v of t) if (!out.length || Math.abs(v - out[out.length - 1]) >= o.minStep - 1e-12) out.push(v);
    return out;
  }
  return t;
}

/** 0 when every label fits its slot, otherwise -90 (vertical labels never overlap their neighbours, unlike -45 whose boxes always do). */
export function autoRotation(widths: number[], slot: number, _tickH = 12): number {
  const max = Math.max(0, maxOf(widths));
  return max <= slot - 4 ? 0 : -90;
}

/** Vertical space a rotated label needs (px) for the widest label. */
export function rotatedExtent(maxWidth: number, tickH: number, angleDeg: number): number {
  const a = Math.abs(angleDeg) * Math.PI / 180;
  return Math.ceil(maxWidth * Math.sin(a) + tickH * Math.cos(a));
}

/** Fractions (0..1) of a band where the tick line and the label sit. 'extremes' draws tick lines only at the first start and last end. */
export function bandTickFracs(placement: 'start' | 'middle' | 'end' | 'extremes' = 'middle', labelPlacement: 'tick' | 'middle' = 'middle'): { tick: (i: number, n: number) => number | null; label: (i: number, n: number) => number } {
  const tickFrac = placement === 'start' ? 0 : placement === 'end' ? 1 : 0.5;
  return {
    tick: (i, n) => (placement === 'extremes' ? (i === 0 ? 0 : i === n - 1 ? 1 : null) : tickFrac),
    label: (i, n) => (labelPlacement === 'middle' ? 0.5 : placement === 'extremes' ? (i === 0 ? 0 : i === n - 1 ? 1 : 0.5) : tickFrac),
  };
}

/** Whether the mark at `index` of `n` is shown for MUI's showMark: true | false | 'start' | 'end' | predicate. */
export function markVisible(show: boolean | 'start' | 'end' | ((p: { index: number }) => boolean) | undefined, index: number, n: number, auto = false): boolean {
  if (show === undefined) return auto;
  if (typeof show === 'function') return !!show({ index });
  if (show === 'start') return index === 0;
  if (show === 'end') return index === n - 1;
  return !!show;
}

/** Index of the closest point to (mx, my) within `max` px, or -1. */
export function nearestByPixel(pts: { x: number; y: number }[], mx: number, my: number, max: number): number {
  let best = max * max, at = -1;
  for (let i = 0; i < pts.length; i++) { const dx = pts[i].x - mx, dy = pts[i].y - my; const d = dx * dx + dy * dy; if (d <= best) { best = d; at = i; } }
  return at;
}

export interface Rect { x: number; y: number; w: number; h: number; }
export const inRect = (r: Rect, x: number, y: number, pad = 0) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
/** Distance from a point to a rectangle (0 inside). */
export const distToRect = (r: Rect, x: number, y: number) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));

/** Candle body width from pixel spacing of the x positions (60% of the minimum gap, capped). */
export function candleWidth(xsPx: ArrayLike<number>, fraction = 0.6, cap = 28): number {
  let gap = Infinity;
  for (let i = 1; i < xsPx.length; i++) { const d = Math.abs(xsPx[i] - xsPx[i - 1]); if (d > 0 && d < gap) gap = d; }
  return Math.max(2, Math.min(cap, isFinite(gap) ? gap * fraction : cap));
}

export type BrushDirection = 'x' | 'y' | 'xy';
export interface BrushRect { x: [number, number]; y: [number, number]; }
/** Normalised brush selection in pixels, constrained by direction and clamped to the plot rectangle. */
export function brushRect(a: { x: number; y: number }, b: { x: number; y: number }, plot: Rect, dir: BrushDirection = 'xy'): Rect {
  const cx = (v: number) => Math.max(plot.x, Math.min(plot.x + plot.w, v)), cy = (v: number) => Math.max(plot.y, Math.min(plot.y + plot.h, v));
  const x0 = dir === 'y' ? plot.x : cx(Math.min(a.x, b.x)), x1 = dir === 'y' ? plot.x + plot.w : cx(Math.max(a.x, b.x));
  const y0 = dir === 'x' ? plot.y : cy(Math.min(a.y, b.y)), y1 = dir === 'x' ? plot.y + plot.h : cy(Math.max(a.y, b.y));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type TooltipSort = 'none' | 'asc' | 'desc';
/** Sorts tooltip rows by value; non-finite values always last. */
export function sortTooltipRows<T extends { value: number }>(rows: T[], sort: TooltipSort = 'none'): T[] {
  if (sort === 'none') return rows;
  const dir = sort === 'asc' ? 1 : -1;
  return rows.slice().sort((a, b) => { const fa = isFinite(a.value), fb = isFinite(b.value); if (fa !== fb) return fa ? -1 : 1; return (a.value - b.value) * dir; });
}

/** SVG path of a normalised mini series (zoom slider preview), mapped into a w x h box. */
export function previewPath(xs: ArrayLike<number>, ys: ArrayLike<number>, extent: [number, number], yRange: [number, number], w: number, h: number, maxPts = 240): string {
  const n = xs.length;
  if (!n) return '';
  const stepI = Math.max(1, Math.ceil(n / maxPts));
  const sx = (v: number) => ((v - extent[0]) / (extent[1] - extent[0] || 1)) * w;
  const sy = (v: number) => h - ((v - yRange[0]) / (yRange[1] - yRange[0] || 1)) * h;
  let d = '', pen = false;
  for (let i = 0; i < n; i += stepI) {
    const y = ys[i];
    if (!isFinite(y)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${+sx(xs[i]).toFixed(1)},${+sy(y).toFixed(1)}`; pen = true;
  }
  return d;
}

/** [lo, hi] of the finite values among the arrays. */
export function extentOf(arrays: ArrayLike<number>[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const a of arrays) for (let i = 0; i < a.length; i++) { const v = a[i]; if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  return isFinite(lo) ? [lo, hi] : [0, 1];
}

/** Two-finger pinch: scale factor (<1 zoom in) and centre between two pointers. */
export function pinchFactor(prev: { a: { x: number; y: number }; b: { x: number; y: number } }, cur: { a: { x: number; y: number }; b: { x: number; y: number } }): { factor: number; cx: number } {
  const d0 = Math.hypot(prev.a.x - prev.b.x, prev.a.y - prev.b.y) || 1, d1 = Math.hypot(cur.a.x - cur.b.x, cur.a.y - cur.b.y) || 1;
  return { factor: d0 / d1, cx: (cur.a.x + cur.b.x) / 2 };
}

/** Label for a stack total / value respecting a formatter that may return null to hide. */
export function labelText(spec: boolean | 'value' | ((v: number, ctx: { dataIndex: number }) => string | null | undefined) | undefined, v: number, i: number, fmt: (v: number, i: number) => string): string | null {
  if (!spec || !isFinite(v)) return null;
  if (typeof spec === 'function') return spec(v, { dataIndex: i }) ?? null;
  return fmt(v, i); // the point index reaches the formatter too (a series valueFormatter may look up per-point units)
}

/** Parses a user value to a number: Date -> ms, numeric strings -> number; anything else (null, '', words) -> NaN. */
export const toNum = (v: any): number => (v instanceof Date ? v.getTime() : v == null || v === '' ? NaN : typeof v === 'number' ? v : typeof v === 'string' && !isNaN(+v) && /^[-+.\d]/.test(v) ? +v : NaN);

/**
 * x value on a continuous axis. On time / utc axes a non-numeric string is parsed as a date ('2024-03-05T10:00:00Z', '2024-03-05'):
 * date-only strings are local midnight on a time axis (what the ticks print) and UTC midnight on a utc axis.
 */
export function toXValue(v: any, kind: 'num' | 'time' | 'utc'): number {
  const n = toNum(v);
  if (!isNaN(n) || kind === 'num' || typeof v !== 'string') return n;
  const s = v.trim();
  if (!s) return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m && kind === 'time') return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  return Date.parse(s);
}

/** Total order for x values: NaN sorts last (a bare `a - b` comparator returns NaN, which makes Array.sort order undefined). */
export const compareX = (a: number, b: number): number => (a !== a ? (b !== b ? 0 : 1) : b !== b ? -1 : a - b);

/** Candidate extent of y values for a log axis: non-positive values (including a bar's 0 baseline) cannot be drawn and must not set the domain. */
export const logSafe = (y: number): boolean => isFinite(y) && y > 0;

/** Non-overlapping subset of label boxes along one axis (greedy left to right). Returns kept indexes. */
export function declutter(centers: number[], widths: number[], gap = 4): number[] {
  const keep: number[] = [];
  let end = -Infinity;
  for (let i = 0; i < centers.length; i++) { const l = centers[i] - widths[i] / 2; if (l >= end + gap) { keep.push(i); end = centers[i] + widths[i] / 2; } }
  return keep;
}

/**
 * Drops ticks whose labels would overlap. `pos(t)` is the pixel position, `size(t, i)` the label extent along the axis (px).
 * Keeps the first of every colliding run; the original order is preserved. Works for reversed axes.
 */
export function thinTicks(ticks: number[], pos: (t: number) => number, size: number | ((t: number, i: number) => number), gap = 4): number[] {
  const rows = ticks.map((t, i) => ({ t, i, p: pos(t), s: typeof size === 'function' ? size(t, i) : size })).filter((r) => isFinite(r.p));
  rows.sort((a, b) => a.p - b.p);
  const keep = new Set(declutter(rows.map((r) => r.p), rows.map((r) => r.s), gap).map((k) => rows[k].i));
  return ticks.filter((_, i) => keep.has(i));
}

/**
 * Fits `text` into `maxPx` with a trailing ellipsis. `measure` returns the pixel width of a string (binary search over the length).
 * Returns the text unchanged when it fits, '' when even an ellipsis does not, and never returns something wider than maxPx.
 */
export function fitText(text: string, maxPx: number, measure: (s: string) => number): string {
  if (!text || measure(text) <= maxPx) return text;
  const ell = '…';
  if (measure(ell) > maxPx) return '';
  let lo = 0, hi = text.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (measure(text.slice(0, mid).trimEnd() + ell) <= maxPx) lo = mid; else hi = mid - 1; }
  return text.slice(0, lo).trimEnd() + ell;
}

/** Drops ticks whose formatted label repeats an earlier one (e.g. "1 1 1 0 0 0" on a flat or 0..1 domain formatted as integers).
 *  Among ticks that share a label the one whose value is closest to the number the label shows is kept, so the label sits where it is true. */
export function dedupeTickLabels(ticks: number[], fmt: (t: number) => string): number[] {
  const best = new Map<string, { t: number; score: number }>();
  for (const t of ticks) {
    const lab = fmt(t);
    const shown = Number(lab.replace(/[\s  ,٬−]/g, (m) => (m === '−' ? '-' : '')).replace(/[^0-9eE+.\-]/g, ''));
    const score = isFinite(shown) && lab.trim() !== '' ? Math.abs(t - shown) : 0;
    const cur = best.get(lab);
    if (!cur || score < cur.score - 1e-12) best.set(lab, { t, score });
  }
  const keep = new Set(Array.from(best.values()).map((b) => b.t));
  return ticks.filter((t) => keep.has(t));
}

export interface BandLabelPlan {
  /** Degrees (negative = counter-clockwise); 0 = horizontal. */
  angle: number;
  /** Label every `stride`-th category. */
  stride: number;
  /** Two alternating rows (horizontal labels only). */
  stagger: boolean;
  /** Longest label allowed, px (labels longer than this are truncated with an ellipsis). */
  cap: number;
}

/** Chooses a readable layout for band-axis labels: horizontal if they fit, else rotate (to the requested angle, or -45 then -90),
 *  else stagger in two rows, else skip categories (stride > 1). A label is never cut shorter than `minReadable` px (default: ~8 characters)
 *  unless it is naturally that short, so the axis never degrades to ellipsis-only text. */
export function planBandLabels(o: { W: number; slot: number; tickH: number; maxBand: number; spec: 'auto' | number; minReadable?: number }): BandLabelPlan {
  const { W, slot, tickH, maxBand, spec } = o;
  const minRead = Math.min(W, o.minReadable ?? 54);
  const rad = (a: number) => Math.abs(a) * Math.PI / 180;
  const horizontalOk = spec === 'auto' || spec === 0;
  if (horizontalOk && W <= slot - 8) return { angle: 0, stride: 1, stagger: false, cap: Infinity };
  const angles = typeof spec === 'number' && spec !== 0 ? [spec] : spec === 0 ? [] : [-90]; // 'auto' uses vertical text only: diagonal labels' boxes always collide with their neighbors
  const rotCap = (a: number) => { const s = Math.sin(rad(a)), c = Math.cos(rad(a)); return Math.min(W, (maxBand - tickH * c) / Math.max(0.05, s)); };
  const needed = (a: number) => (tickH + 2) / Math.max(0.05, Math.sin(rad(a)));
  for (const a of angles) {
    const cap = rotCap(a);
    if (slot >= needed(a) && cap >= minRead) return { angle: a, stride: 1, stagger: false, cap };
  }
  if (horizontalOk) {
    const cap = Math.min(W, 2 * slot - 8);
    if (cap >= minRead && slot >= 8) return { angle: 0, stride: 1, stagger: true, cap };
  }
  // skip categories: keep the least-steep readable angle for rotated specs, horizontal otherwise ('auto' falls back to vertical text, which needs the least room)
  const a = angles.length ? (angles.length === 1 ? angles[0] : -90) : 0;
  const want = a === 0 ? Math.min(W, 120) + 8 : needed(a);
  const stride = Math.max(2, Math.ceil(want / Math.max(1, slot)));
  const cap = a === 0 ? Math.min(W, stride * slot - 8) : Math.max(minRead, Math.min(W, rotCap(a)));
  return { angle: a, stride, stagger: false, cap };
}
