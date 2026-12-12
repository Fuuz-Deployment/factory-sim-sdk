/*
 * Shared polar / arc / layout math for the SVG chart types (gauges, pie, sunburst, radar, funnel).
 * Pure functions, no DOM, no React. Angles are in DEGREES, 0 = 12 o'clock, increasing clockwise.
 */
import { relativeLuminance } from '../colorMath';
import { maxOf } from './safeMath';

export const toRad = (deg: number) => (deg * Math.PI) / 180;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export interface Pt { x: number; y: number }

/** Point on a circle. 0deg = top, clockwise. */
export function polarToXY(cx: number, cy: number, r: number, deg: number): Pt {
  const a = toRad(deg - 90);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Inverse of polarToXY: radius and angle in [0, 360). */
export function xyToPolar(cx: number, cy: number, x: number, y: number): { r: number; angle: number } {
  const deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
  return { r: Math.hypot(x - cx, y - cy), angle: ((deg % 360) + 360) % 360 };
}

const f = (n: number) => +n.toFixed(2);

/** Sweeps at or beyond this are drawn as a complete ring (a single arc cannot span 360 degrees). */
const FULL = 359.99;

/** Complete circle / ring as two half arcs (outer clockwise, inner counter-clockwise so the hole stays open under nonzero fill). */
function fullRingPath(cx: number, cy: number, r0: number, r1: number, a0: number): string {
  const o0 = polarToXY(cx, cy, r1, a0), o1 = polarToXY(cx, cy, r1, a0 + 180);
  let d = `M${f(o0.x)} ${f(o0.y)}A${f(r1)} ${f(r1)} 0 0 1 ${f(o1.x)} ${f(o1.y)}A${f(r1)} ${f(r1)} 0 0 1 ${f(o0.x)} ${f(o0.y)}Z`;
  if (r0 > 0.01) {
    const i0 = polarToXY(cx, cy, r0, a0), i1 = polarToXY(cx, cy, r0, a0 + 180);
    d += `M${f(i0.x)} ${f(i0.y)}A${f(r0)} ${f(r0)} 0 0 0 ${f(i1.x)} ${f(i1.y)}A${f(r0)} ${f(r0)} 0 0 0 ${f(i0.x)} ${f(i0.y)}Z`;
  }
  return d;
}

/** Annular sector (r0 = 0 gives a pie wedge) from a0 to a1 degrees, clockwise. Full circles are drawn as 359.99deg. */
export function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  let sweep = a1 - a0;
  if (!(Math.abs(sweep) > 1e-6) || r1 <= 0) return '';
  if (sweep >= FULL) return fullRingPath(cx, cy, r0, r1, a0);
  const end = a0 + sweep;
  const large = sweep > 180 ? 1 : 0;
  const p0 = polarToXY(cx, cy, r1, a0);
  const p1 = polarToXY(cx, cy, r1, end);
  if (r0 <= 0.01) return `M${f(cx)} ${f(cy)}L${f(p0.x)} ${f(p0.y)}A${f(r1)} ${f(r1)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)}Z`;
  const q0 = polarToXY(cx, cy, r0, end);
  const q1 = polarToXY(cx, cy, r0, a0);
  return `M${f(p0.x)} ${f(p0.y)}A${f(r1)} ${f(r1)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)}L${f(q0.x)} ${f(q0.y)}A${f(r0)} ${f(r0)} 0 ${large} 0 ${f(q1.x)} ${f(q1.y)}Z`;
}

/** Open arc line (for strokes). */
export function arcStroke(cx: number, cy: number, r: number, a0: number, a1: number): string {
  let sweep = a1 - a0;
  if (!(Math.abs(sweep) > 1e-6) || r <= 0) return '';
  if (sweep >= FULL) {
    const m = polarToXY(cx, cy, r, a0 + 180), s0 = polarToXY(cx, cy, r, a0);
    return `M${f(s0.x)} ${f(s0.y)}A${f(r)} ${f(r)} 0 0 1 ${f(m.x)} ${f(m.y)}A${f(r)} ${f(r)} 0 0 1 ${f(s0.x)} ${f(s0.y)}`;
  }
  const p0 = polarToXY(cx, cy, r, a0);
  const p1 = polarToXY(cx, cy, r, a0 + sweep);
  return `M${f(p0.x)} ${f(p0.y)}A${f(r)} ${f(r)} 0 ${sweep > 180 ? 1 : 0} 1 ${f(p1.x)} ${f(p1.y)}`;
}

/** Maps a value in [min,max] onto an angle range, clamped. */
export function valueToAngle(v: number, min: number, max: number, a0: number, a1: number): number {
  if (!(max > min)) return a0;
  return a0 + clamp((v - min) / (max - min), 0, 1) * (a1 - a0);
}

/* ---------------------------------------------------------------- pie layout */

export interface ArcSlice { index: number; value: number; frac: number; a0: number; a1: number; mid: number }

/** Splits [start,end] degrees proportionally to `values` (negatives count as 0). `pad` degrees are trimmed between slices. */
export function pieLayout(values: number[], start = 0, end = 360, pad = 0): ArcSlice[] {
  const vs = values.map((v) => (isFinite(v) && v > 0 ? v : 0));
  const total = vs.reduce((a, b) => a + b, 0);
  const span = end - start;
  const out: ArcSlice[] = [];
  let acc = start;
  vs.forEach((v, index) => {
    const frac = total > 0 ? v / total : 0;
    const sweep = frac * span;
    const p = sweep > pad * 2 ? pad / 2 : 0;
    out.push({ index, value: v, frac, a0: acc + p, a1: acc + sweep - p, mid: acc + sweep / 2 });
    acc += sweep;
  });
  return out;
}

/** Groups slices below `pct` (0..1 of total) into one aggregate. Only groups when at least two slices qualify. */
export function groupSmall<T extends { value: number }>(items: T[], pct: number, make: (members: T[], value: number) => T): { items: T[]; grouped: T[] } {
  const total = items.reduce((a, b) => a + (b.value > 0 ? b.value : 0), 0);
  if (!(total > 0) || !(pct > 0)) return { items, grouped: [] };
  const small = items.filter((i) => i.value / total < pct);
  if (small.length < 2) return { items, grouped: [] };
  const keep = items.filter((i) => i.value / total >= pct);
  const sum = small.reduce((a, b) => a + b.value, 0);
  return { items: [...keep, make(small, sum)], grouped: small };
}

/**
 * 1D label collision avoidance. `desired` are label centre positions, `heights` their heights.
 * Returns adjusted centres (same order) that never overlap and stay within [lo, hi] when there is room.
 */
export function placeLabels(desired: number[], heights: number[], lo: number, hi: number, gap = 2): number[] {
  const n = desired.length;
  const order = desired.map((_, i) => i).sort((a, b) => desired[a] - desired[b]);
  const y = order.map((i) => desired[i]);
  const h = order.map((i) => heights[i]);
  for (let k = 0; k < n; k++) {
    const minY = lo + h[k] / 2;
    if (y[k] < minY) y[k] = minY;
    if (k > 0) y[k] = Math.max(y[k], y[k - 1] + (h[k - 1] + h[k]) / 2 + gap);
  }
  for (let k = n - 1; k >= 0; k--) {
    const maxY = hi - h[k] / 2;
    if (y[k] > maxY) y[k] = maxY;
    if (k < n - 1) y[k] = Math.min(y[k], y[k + 1] - (h[k + 1] + h[k]) / 2 - gap);
  }
  const out = new Array<number>(n);
  order.forEach((i, k) => { out[i] = y[k]; });
  return out;
}

/** Outside-label anchor for an angle: leader start (on the rim), elbow, and text anchor side. */
export function labelAnchor(cx: number, cy: number, r: number, mid: number, elbow = 14): { start: Pt; elbow: Pt; side: 'left' | 'right' } {
  const start = polarToXY(cx, cy, r, mid);
  const e = polarToXY(cx, cy, r + elbow, mid);
  return { start, elbow: e, side: Math.sin(toRad(mid)) >= 0 ? 'right' : 'left' };
}

/* ---------------------------------------------------------------- radar */

export function radarPoint(cx: number, cy: number, r: number, i: number, n: number, startDeg = 0): Pt {
  return polarToXY(cx, cy, r, startDeg + (360 * i) / Math.max(1, n));
}

export const polygonPoints = (pts: Pt[]) => pts.map((p) => `${f(p.x)},${f(p.y)}`).join(' ');

/* ---------------------------------------------------------------- funnel / pyramid */

export interface Trapezoid { index: number; y0: number; y1: number; wTop: number; wBottom: number }

/**
 * Funnel stages: heights are equal; the top edge width follows the stage value, the bottom edge follows the next
 * stage when `smooth` (a continuous funnel) or stays flat (stepped bars). The last stage keeps its width.
 */
export function funnelLayout(values: number[], width: number, height: number, gap = 2, smooth = true): Trapezoid[] {
  const n = values.length;
  if (!n) return [];
  const max = Math.max(maxOf(values.map((v) => (v > 0 ? v : 0))), 0) || 1;
  const sh = (height - gap * (n - 1)) / n;
  return values.map((raw, i) => {
    const v = raw > 0 ? raw : 0;
    const next = i < n - 1 ? (values[i + 1] > 0 ? values[i + 1] : 0) : v;
    const wTop = (v / max) * width;
    const wBottom = smooth ? (next / max) * width : wTop;
    const y0 = i * (sh + gap);
    return { index: i, y0, y1: y0 + sh, wTop, wBottom };
  });
}

/** Pyramid: equal-height tiers under a linear taper from an apex (width 0) to the full base width. */
export function pyramidLayout(n: number, width: number, height: number, gap = 2): Trapezoid[] {
  const sh = (height - gap * (n - 1)) / Math.max(1, n);
  return Array.from({ length: n }, (_, i) => {
    const y0 = i * (sh + gap);
    const y1 = y0 + sh;
    return { index: i, y0, y1, wTop: (y0 / height) * width, wBottom: (y1 / height) * width };
  });
}

/** Stage-to-stage conversion in percent (null when the previous stage is 0). Length = n - 1. */
export function conversionRates(values: number[]): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 1; i < values.length; i++) out.push(values[i - 1] > 0 ? (values[i] / values[i - 1]) * 100 : null);
  return out;
}

/* ---------------------------------------------------------------- colour + misc */

/** Parses #rgb / #rrggbb. Returns null for anything else (rgb(), named, var()). */
export function parseHex(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Black or white text, whichever reads better on `bg` (WCAG relative luminance). Unknown colours get `dark`. */
export function contrastText(bg: string, light = '#FFFFFF', dark = '#000000'): string {
  const rgb = parseHex(bg);
  if (!rgb) return dark;
  const L = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  // Contrast with white = 1.05/(L+.05); with black = (L+.05)/.05.
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? light : dark;
}

/** Opaque colour of `fg` at `alpha` over `bg` (hex only; returns `fg` when either is not hex). */
export function blend(fg: string, bg: string, alpha: number): string {
  const a = parseHex(fg), b = parseHex(bg);
  if (!a || !b) return fg;
  return '#' + a.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('');
}

/** Rough text width in px for layout decisions (no DOM measurement needed for a handful of labels). */
export const textWidth = (s: string, fontSize: number) => s.length * fontSize * 0.56;

/** Pointer position relative to an element (usually the chart box), for tooltip placement. */
export function localPoint(e: { clientX: number; clientY: number }, el: Element): Pt {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

export const pct = (frac: number, digits = 1) => `${(frac * 100).toFixed(digits).replace(/\.0+$/, '')}%`;

/** Truncates `s` with an ellipsis so it fits `maxPx` at `fontSize`. */
export function ellipsize(s: string, maxPx: number, fontSize: number): string {
  const max = Math.floor(maxPx / (fontSize * 0.56));
  if (s.length <= max) return s;
  if (max <= 1) return '';
  return s.slice(0, max - 1) + '…';
}
