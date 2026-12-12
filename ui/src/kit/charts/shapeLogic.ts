/*
 * shapeLogic: pure logic shared by the pie / radar / funnel / sankey / heatmap / sparkline parity features.
 * No DOM, no React. Angles are degrees, 0 = 12 o'clock, clockwise (same as geometry.ts).
 */
import { arcPath, clamp, polarToXY, toRad } from './geometry';
import { minOf, maxOf } from './safeMath';

const f2 = (n: number) => +n.toFixed(2);

/* ---------------------------------------------------------------- sizes */

/** Resolves a size given as a number (px), 'NN%' (of `base`) or 'NNpx'. Anything else gives `fallback`. */
export function parseSize(v: number | string | undefined | null, base: number, fallback: number): number {
  if (v == null) return fallback;
  if (typeof v === 'number') return isFinite(v) ? v : fallback;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(%|px)?\s*$/.exec(v);
  if (!m) return fallback;
  return m[2] === '%' ? (base * +m[1]) / 100 : +m[1];
}

/** Legacy fraction (0..1) or px/percent size for a pie radius. Numbers <= 1 are fractions of `base`, larger numbers are px. */
export function parseRadius(v: number | string | undefined | null, base: number, fallback: number): number {
  if (typeof v === 'number') return v <= 1 ? v * base : v;
  return parseSize(v, base, fallback);
}

/* ---------------------------------------------------------------- rounded arcs */

/**
 * Annular sector with rounded corners (like CSS border-radius). `cr` is clamped so the fillets always fit.
 * With r0 ~ 0 (a pie wedge) only the two outer corners are rounded. Full circles fall back to arcPath.
 */
export function roundedArcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, cr: number): string {
  const span = a1 - a0;
  if (!(span > 1e-6) || r1 <= 0) return '';
  if (!(cr > 0.25) || span >= 359.9) return arcPath(cx, cy, r0, r1, a0, a1);
  const wedge = r0 <= 0.01;
  let rc = Math.min(cr, wedge ? r1 / 2 : (r1 - r0) / 2);
  const fits = (rr: number) => {
    const dO = (Math.asin(clamp(rr / Math.max(rr + 1e-6, r1 - rr), 0, 1)) * 180) / Math.PI;
    const dI = wedge ? 0 : (Math.asin(clamp(rr / (r0 + rr), 0, 1)) * 180) / Math.PI;
    return Math.max(dO, dI) * 2 < span;
  };
  for (let i = 0; i < 24 && !fits(rc) && rc > 0.3; i++) rc *= 0.8;
  if (rc <= 0.3) return arcPath(cx, cy, r0, r1, a0, a1);
  const dO = (Math.asin(rc / (r1 - rc)) * 180) / Math.PI;
  const lO = Math.sqrt((r1 - rc) ** 2 - rc ** 2);
  const P = (r: number, a: number) => polarToXY(cx, cy, r, a);
  const big = span - 2 * dO > 180 ? 1 : 0;
  const p1 = P(lO, a0), p2 = P(r1, a0 + dO), p3 = P(r1, a1 - dO), p4 = P(lO, a1);
  const fil = `A${f2(rc)} ${f2(rc)} 0 0 1`;
  let d = `M${f2(p1.x)} ${f2(p1.y)}${fil} ${f2(p2.x)} ${f2(p2.y)}A${f2(r1)} ${f2(r1)} 0 ${big} 1 ${f2(p3.x)} ${f2(p3.y)}${fil} ${f2(p4.x)} ${f2(p4.y)}`;
  if (wedge) return d + `L${f2(cx)} ${f2(cy)}Z`;
  const dI = (Math.asin(rc / (r0 + rc)) * 180) / Math.PI;
  const lI = Math.sqrt((r0 + rc) ** 2 - rc ** 2);
  const p5 = P(lI, a1), p6 = P(r0, a1 - dI), p7 = P(r0, a0 + dI), p8 = P(lI, a0);
  const bigI = span - 2 * dI > 180 ? 1 : 0;
  d += `L${f2(p5.x)} ${f2(p5.y)}${fil} ${f2(p6.x)} ${f2(p6.y)}A${f2(r0)} ${f2(r0)} 0 ${bigI} 0 ${f2(p7.x)} ${f2(p7.y)}${fil} ${f2(p8.x)} ${f2(p8.y)}Z`;
  return d;
}

/* ---------------------------------------------------------------- arc labels + highlight */

export type ArcLabelKind = 'value' | 'formattedValue' | 'label' | 'percent' | ((item: { label: string; value: number; percent: number; formattedValue: string }) => string | null | undefined);

export function arcLabelText(kind: ArcLabelKind | undefined, item: { label: string; value: number; percent: number; formattedValue: string }): string {
  if (!kind) return '';
  if (typeof kind === 'function') return kind(item) ?? '';
  if (kind === 'value') return String(item.value);
  if (kind === 'formattedValue') return item.formattedValue;
  if (kind === 'label') return item.label;
  return `${(item.percent * 100).toFixed(item.percent < 0.1 ? 1 : 0).replace(/\.0$/, '')}%`;
}

export interface HighlightScope { highlight?: 'none' | 'item' | 'series'; fade?: 'none' | 'series' | 'global'; }
export interface ItemId { seriesId?: string; dataIndex?: number; }

/**
 * Highlight / fade state of `it` while `hl` is the active item (MUI semantics: fading never applies to highlighted items;
 * fade 'series' only fades siblings in the same series; 'global' fades everything else).
 */
export function itemState(scope: HighlightScope | undefined, hl: ItemId | null | undefined, it: ItemId): 'highlighted' | 'faded' | 'none' {
  if (!hl || !scope) return 'none';
  const hi = scope.highlight ?? 'none', fade = scope.fade ?? 'none';
  const sameSeries = (hl.seriesId ?? '') === (it.seriesId ?? '');
  const sameItem = sameSeries && hl.dataIndex === it.dataIndex;
  const highlighted = hi === 'item' ? sameItem : hi === 'series' ? sameSeries : false;
  if (highlighted) return 'highlighted';
  if (fade === 'global') return 'faded';
  if (fade === 'series' && sameSeries) return 'faded';
  return 'none';
}

/* ---------------------------------------------------------------- hit testing */

/** Even-odd point-in-polygon test. */
export function pointInPolygon(x: number, y: number, pts: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Index of the point nearest (x,y) within `maxDist` px, or -1. */
export function nearestPoint(x: number, y: number, pts: { x: number; y: number }[], maxDist: number): number {
  let best = -1, bd = maxDist * maxDist;
  pts.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d <= bd) { bd = d; best = i; } });
  return best;
}

/** Marker outline for radar / sparkline marks. Shapes: circle, square, diamond, triangle, cross, star, wye. */
export function markerPath(shape: string, x: number, y: number, r: number): string {
  switch (shape) {
    case 'square': return `M${f2(x - r)} ${f2(y - r)}h${f2(2 * r)}v${f2(2 * r)}h${f2(-2 * r)}Z`;
    case 'diamond': return `M${f2(x)} ${f2(y - r * 1.3)}L${f2(x + r * 1.3)} ${f2(y)}L${f2(x)} ${f2(y + r * 1.3)}L${f2(x - r * 1.3)} ${f2(y)}Z`;
    case 'triangle': return `M${f2(x)} ${f2(y - r * 1.2)}L${f2(x + r * 1.1)} ${f2(y + r * 0.85)}L${f2(x - r * 1.1)} ${f2(y + r * 0.85)}Z`;
    case 'cross': { const t = r * 0.38; return `M${f2(x - t)} ${f2(y - r)}h${f2(2 * t)}v${f2(r - t)}h${f2(r - t)}v${f2(2 * t)}h${f2(-(r - t))}v${f2(r - t)}h${f2(-2 * t)}v${f2(-(r - t))}h${f2(-(r - t))}v${f2(-2 * t)}h${f2(r - t)}Z`; }
    case 'star': { let d = ''; for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.5 : r * 1.25; const a = (Math.PI / 5) * i - Math.PI / 2; d += `${i ? 'L' : 'M'}${f2(x + rr * Math.cos(a))} ${f2(y + rr * Math.sin(a))}`; } return d + 'Z'; }
    case 'wye': { const t = r * 0.4; return `M${f2(x - t)} ${f2(y - r)}h${f2(2 * t)}v${f2(r * 0.9)}l${f2(r * 0.8)} ${f2(r * 0.7)}l${f2(-t * 1.2)} ${f2(t * 1.2)}l${f2(-r * 0.9)} ${f2(-r * 0.6)}l${f2(-r * 0.9)} ${f2(r * 0.6)}l${f2(-t * 1.2)} ${f2(-t * 1.2)}l${f2(r * 0.8)} ${f2(-r * 0.7)}Z`; }
    default: return `M${f2(x - r)} ${f2(y)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0Z`;
  }
}

/* ---------------------------------------------------------------- keyboard navigation */

/** Next index for a 1-D list (Arrow keys step, Home/End jump, wraps). Null when the key is not navigation. */
export function stepFocus(i: number, n: number, key: string): number | null {
  if (n <= 0) return null;
  const cur = i < 0 ? 0 : i;
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': return i < 0 ? 0 : (cur + 1) % n;
    case 'ArrowLeft': case 'ArrowUp': return i < 0 ? n - 1 : (cur - 1 + n) % n;
    case 'Home': return 0;
    case 'End': return n - 1;
    default: return null;
  }
}

/** Next cell for a grid (no wrapping). Null when the key is not navigation. */
export function stepGrid(r: number, c: number, nR: number, nC: number, key: string, ctrl = false): { r: number; c: number } | null {
  switch (key) {
    case 'ArrowRight': return { r, c: Math.min(nC - 1, c + 1) };
    case 'ArrowLeft': return { r, c: Math.max(0, c - 1) };
    case 'ArrowDown': return { r: Math.min(nR - 1, r + 1), c };
    case 'ArrowUp': return { r: Math.max(0, r - 1), c };
    case 'Home': return ctrl ? { r: 0, c: 0 } : { r, c: 0 };
    case 'End': return ctrl ? { r: nR - 1, c: nC - 1 } : { r, c: nC - 1 };
    case 'PageUp': return { r: 0, c };
    case 'PageDown': return { r: nR - 1, c };
    default: return null;
  }
}

/* ---------------------------------------------------------------- funnel / pyramid geometry */

export type FunnelCurve = 'linear' | 'linear-sharp' | 'bump' | 'pyramid' | 'step' | 'step-pyramid';
export type FunnelDirection = 'auto' | 'increasing' | 'decreasing';

export interface FunnelSection {
  index: number;
  /** Main-axis extent (0 = start of the funnel). */
  m0: number; m1: number;
  /** Full cross-axis widths at m0 and m1 (centered). */
  w0: number; w1: number;
  shape: 'trap' | 'bump' | 'rect';
}

export interface FunnelGeomOptions {
  curve?: FunnelCurve;
  /** Main-axis length in px. */
  length: number;
  /** Cross-axis width in px. */
  cross: number;
  gap?: number;
  /** 'linear': section size follows its value. 'band': equal. */
  scaleType?: 'band' | 'linear';
  funnelDirection?: FunnelDirection;
  /** Shared maximum for multi-series funnels (default: this series' max). */
  max?: number;
}

/** Sections of a funnel / pyramid along a main axis. Widths follow values for funnel curves; pyramid curves taper to an apex. */
export function funnelGeometry(values: number[], o: FunnelGeomOptions): FunnelSection[] {
  const n = values.length;
  if (!n) return [];
  const curve = o.curve ?? 'linear', gap = Math.max(0, o.gap ?? 0);
  const vs = values.map((v) => (isFinite(v) && v > 0 ? v : 0));
  const max = o.max ?? (Math.max(maxOf(vs), 0) || 1);
  const usable = Math.max(1, o.length - gap * (n - 1));
  const sizes = o.scaleType === 'linear' ? (() => { const s = vs.reduce((a, b) => a + b, 0) || 1; return vs.map((v) => (v / s) * usable); })() : vs.map(() => usable / n);
  const isPyr = curve === 'pyramid' || curve === 'step-pyramid';
  const dir = o.funnelDirection && o.funnelDirection !== 'auto' ? o.funnelDirection : values[0] >= values[n - 1] ? 'decreasing' : 'increasing';
  let acc = 0;
  const out: FunnelSection[] = [];
  const total = o.length || 1;
  const widthAt = (m: number) => (dir === 'increasing' ? m / total : 1 - m / total) * o.cross;
  vs.forEach((v, i) => {
    const m0 = acc, m1 = acc + sizes[i];
    acc = m1 + gap;
    let w0: number, w1: number, shape: FunnelSection['shape'] = 'trap';
    if (isPyr) {
      if (curve === 'step-pyramid') { const w = dir === 'increasing' ? widthAt(m1) : widthAt(m0); w0 = w1 = w; shape = 'rect'; }
      else { w0 = widthAt(m0); w1 = widthAt(m1); }
    } else {
      const next = i < n - 1 ? vs[i + 1] : v;
      w0 = (v / max) * o.cross;
      if (curve === 'step') { w1 = w0; shape = 'rect'; }
      else if (curve === 'linear-sharp') { w1 = i < n - 1 ? (next / max) * o.cross : 0; }
      else { w1 = (next / max) * o.cross; if (curve === 'bump') shape = 'bump'; }
    }
    out.push({ index: i, m0, m1, w0, w1, shape });
  });
  return out;
}

/** Closed path with rounded corners (quadratic fillets, radius limited by neighbouring edge lengths). */
export function roundedPolygonPath(pts: { x: number; y: number }[], r: number): string {
  const n = pts.length;
  if (n < 3) return '';
  if (!(r > 0.25)) return `M${pts.map((p) => `${f2(p.x)} ${f2(p.y)}`).join('L')}Z`;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    if (k < 0.2) { d += `${d ? 'L' : 'M'}${f2(p.x)} ${f2(p.y)}`; continue; }
    const s = { x: p.x + ((a.x - p.x) / la) * k, y: p.y + ((a.y - p.y) / la) * k };
    const e = { x: p.x + ((b.x - p.x) / lb) * k, y: p.y + ((b.y - p.y) / lb) * k };
    d += `${d ? 'L' : 'M'}${f2(s.x)} ${f2(s.y)}Q${f2(p.x)} ${f2(p.y)} ${f2(e.x)} ${f2(e.y)}`;
  }
  return d + 'Z';
}

/**
 * SVG path for a funnel section. `at(cross, main)` maps local coordinates (cross offset from the center line, main-axis distance)
 * to screen px, which makes the same code serve vertical and horizontal funnels. `progress` (0..1) scales the cross widths for entry animation.
 */
export function funnelSectionPath(s: FunnelSection, at: (cross: number, main: number) => { x: number; y: number }, radius = 0, progress = 1): string {
  const h0 = (s.w0 * progress) / 2, h1 = (s.w1 * progress) / 2;
  const P = (c: number, m: number) => at(c, m);
  if (s.shape === 'bump') {
    const mid = (s.m0 + s.m1) / 2;
    const a = P(-h0, s.m0), b = P(h0, s.m0), c = P(h1, s.m1), d = P(-h1, s.m1);
    const b1 = P(h0, mid), b2 = P(h1, mid), d1 = P(-h1, mid), d2 = P(-h0, mid);
    return `M${f2(a.x)} ${f2(a.y)}L${f2(b.x)} ${f2(b.y)}C${f2(b1.x)} ${f2(b1.y)} ${f2(b2.x)} ${f2(b2.y)} ${f2(c.x)} ${f2(c.y)}L${f2(d.x)} ${f2(d.y)}C${f2(d1.x)} ${f2(d1.y)} ${f2(d2.x)} ${f2(d2.y)} ${f2(a.x)} ${f2(a.y)}Z`;
  }
  const pts = [P(-h0, s.m0), P(h0, s.m0), P(h1, s.m1), P(-h1, s.m1)];
  // collapse a zero-width edge so a sharp tip is a triangle
  const uniq = pts.filter((p, i) => { const q = pts[(i + 1) % 4]; return !(Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01); });
  return roundedPolygonPath(uniq.length >= 3 ? uniq : pts, radius);
}

/* ---------------------------------------------------------------- curves (sparkline / generic) */

export type CurveName = 'linear' | 'monotone' | 'catmullRom' | 'natural' | 'step' | 'stepBefore' | 'stepAfter' | 'bump';
export const CURVE_NAMES: CurveName[] = ['linear', 'monotone', 'catmullRom', 'natural', 'step', 'stepBefore', 'stepAfter', 'bump'];

interface Pt2 { x: number; y: number }

function naturalControl(x: number[]): [number[], number[]] {
  const n = x.length - 1;
  const a = new Array<number>(n), b = new Array<number>(n), r = new Array<number>(n);
  a[0] = 0; b[0] = 2; r[0] = x[0] + 2 * x[1];
  for (let i = 1; i < n - 1; i++) { a[i] = 1; b[i] = 4; r[i] = 4 * x[i] + 2 * x[i + 1]; }
  a[n - 1] = 2; b[n - 1] = 7; r[n - 1] = 8 * x[n - 1] + x[n];
  for (let i = 1; i < n; i++) { const m = a[i] / b[i - 1]; b[i] -= m; r[i] -= m * r[i - 1]; }
  a[n - 1] = r[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) a[i] = (r[i] - a[i + 1]) / b[i];
  b[n - 1] = (x[n] + a[n - 1]) / 2;
  for (let i = 0; i < n - 1; i++) b[i] = 2 * x[i + 1] - a[i + 1];
  return [a, b];
}

/** Path data for one run of finite points under `curve`. */
function runPath(p: Pt2[], curve: CurveName): string {
  const n = p.length;
  const m = (q: Pt2) => `${f2(q.x)} ${f2(q.y)}`;
  if (n === 0) return '';
  let d = `M${m(p[0])}`;
  if (n === 1) return d;
  if (n === 2 && curve !== 'step' && curve !== 'stepBefore' && curve !== 'stepAfter' && curve !== 'bump') return d + `L${m(p[1])}`;
  switch (curve) {
    case 'step': for (let i = 1; i < n; i++) { const mx = (p[i - 1].x + p[i].x) / 2; d += `L${f2(mx)} ${f2(p[i - 1].y)}L${f2(mx)} ${f2(p[i].y)}L${m(p[i])}`; } return d;
    case 'stepBefore': for (let i = 1; i < n; i++) d += `L${f2(p[i - 1].x)} ${f2(p[i].y)}L${m(p[i])}`; return d;
    case 'stepAfter': for (let i = 1; i < n; i++) d += `L${f2(p[i].x)} ${f2(p[i - 1].y)}L${m(p[i])}`; return d;
    case 'bump': for (let i = 1; i < n; i++) { const mx = (p[i - 1].x + p[i].x) / 2; d += `C${f2(mx)} ${f2(p[i - 1].y)} ${f2(mx)} ${f2(p[i].y)} ${m(p[i])}`; } return d;
    case 'natural': {
      const [ax, bx] = naturalControl(p.map((q) => q.x)), [ay, by] = naturalControl(p.map((q) => q.y));
      for (let i = 0; i < n - 1; i++) d += `C${f2(ax[i])} ${f2(ay[i])} ${f2(bx[i])} ${f2(by[i])} ${m(p[i + 1])}`;
      return d;
    }
    case 'catmullRom': {
      const dist = (a: Pt2, b: Pt2) => Math.hypot(a.x - b.x, a.y - b.y);
      for (let i = 0; i < n - 1; i++) {
        const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(n - 1, i + 2)];
        const d1 = Math.sqrt(dist(p0, p1)) || 1e-6, d2 = Math.sqrt(dist(p1, p2)) || 1e-6, d3 = Math.sqrt(dist(p2, p3)) || 1e-6;
        const c = (a: Pt2, b: Pt2, cc: Pt2, da: number, db: number, flip: boolean) => {
          // control point adjacent to `b` (flip = control for the far end)
          const k = 3 * da * (da + db);
          const e = flip
            ? { x: (da * da * a.x - db * db * cc.x + (2 * da * da + 3 * da * db + db * db) * b.x) / k, y: (da * da * a.y - db * db * cc.y + (2 * da * da + 3 * da * db + db * db) * b.y) / k }
            : { x: (da * da * cc.x - db * db * a.x + (2 * da * da + 3 * da * db + db * db) * b.x) / k, y: (da * da * cc.y - db * db * a.y + (2 * da * da + 3 * da * db + db * db) * b.y) / k };
          return e;
        };
        const b1 = c(p0, p1, p2, d1, d2, false);
        const b2 = c(p3, p2, p1, d3, d2, false);
        d += `C${f2(b1.x)} ${f2(b1.y)} ${f2(b2.x)} ${f2(b2.y)} ${m(p2)}`;
      }
      return d;
    }
    case 'monotone': {
      const dl = new Array<number>(n - 1), t = new Array<number>(n);
      for (let k = 0; k < n - 1; k++) dl[k] = (p[k + 1].y - p[k].y) / (p[k + 1].x - p[k].x || 1e-9);
      t[0] = dl[0]; t[n - 1] = dl[n - 2];
      for (let k = 1; k < n - 1; k++) t[k] = dl[k - 1] * dl[k] <= 0 ? 0 : (dl[k - 1] + dl[k]) / 2;
      for (let k = 0; k < n - 1; k++) {
        if (dl[k] === 0) { t[k] = 0; t[k + 1] = 0; continue; }
        const a = t[k] / dl[k], b = t[k + 1] / dl[k], s = a * a + b * b;
        if (s > 9) { const tau = 3 / Math.sqrt(s); t[k] = tau * a * dl[k]; t[k + 1] = tau * b * dl[k]; }
      }
      for (let k = 0; k < n - 1; k++) {
        const dx = (p[k + 1].x - p[k].x) / 3;
        d += `C${f2(p[k].x + dx)} ${f2(p[k].y + t[k] * dx)} ${f2(p[k + 1].x - dx)} ${f2(p[k + 1].y - t[k + 1] * dx)} ${m(p[k + 1])}`;
      }
      return d;
    }
    default: for (let i = 1; i < n; i++) d += `L${m(p[i])}`; return d;
  }
}

/** SVG path for points under a curve. Non-finite y values break the line into separate runs. */
export function curvePath(points: { x: number; y: number }[], curve: CurveName = 'linear'): string {
  let d = '';
  let run: Pt2[] = [];
  const flush = () => { if (run.length) d += runPath(run, curve); run = []; };
  for (const q of points) { if (isFinite(q.y) && isFinite(q.x)) run.push(q); else flush(); }
  flush();
  return d;
}

/** Closes a curve path down to a baseline for area fills (one polygon per run). */
export function areaPath(points: { x: number; y: number }[], baselineY: number, curve: CurveName = 'linear'): string {
  let d = '';
  let run: Pt2[] = [];
  const flush = () => {
    if (run.length) {
      const top = runPath(run, curve);
      d += `${top}L${f2(run[run.length - 1].x)} ${f2(baselineY)}L${f2(run[0].x)} ${f2(baselineY)}Z`;
    }
    run = [];
  };
  for (const q of points) { if (isFinite(q.y) && isFinite(q.x)) run.push(q); else flush(); }
  flush();
  return d;
}

/* ---------------------------------------------------------------- domains + zoom windows */

/** Value domain from data with MUI `domainLimit` semantics: 'nice' rounds out to tidy numbers, 'strict' is the exact extent. */
export function limitDomain(lo: number, hi: number, limit: 'nice' | 'strict' | ((lo: number, hi: number) => { min: number; max: number }) = 'nice', min?: number, max?: number): [number, number] {
  let a = lo, b = hi;
  if (typeof limit === 'function') { const r = limit(lo, hi); a = r.min; b = r.max; }
  else if (limit === 'nice' && isFinite(a) && isFinite(b) && a !== b) {
    const span = b - a, pow = Math.pow(10, Math.floor(Math.log10(span / 4)));
    const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => span / s <= 6) ?? pow * 10;
    a = Math.floor(a / step) * step; b = Math.ceil(b / step) * step;
  }
  if (min != null) a = min;
  if (max != null) b = max;
  if (a === b) b = a + 1;
  return [a, b];
}

/** Zooms a window [a,b] by `factor` (< 1 zooms in) around `anchor` (0..1 across the window), clamped to `extent`. Null = full extent. */
export function zoomWindow(win: [number, number], factor: number, anchor: number, extent: [number, number], minSpan = 1): [number, number] | null {
  const span = win[1] - win[0];
  const ns = clamp(span * factor, minSpan, extent[1] - extent[0]);
  const c = win[0] + span * anchor;
  let a = c - ns * anchor, b = a + ns;
  if (a < extent[0]) { a = extent[0]; b = a + ns; }
  if (b > extent[1]) { b = extent[1]; a = b - ns; }
  return ns >= extent[1] - extent[0] - 1e-9 ? null : [a, b];
}

/** Pans a window by `delta` units, keeping its span inside `extent`. */
export function panWindow(win: [number, number], delta: number, extent: [number, number]): [number, number] {
  const span = win[1] - win[0];
  let a = win[0] + delta;
  a = clamp(a, extent[0], Math.max(extent[0], extent[1] - span));
  return [a, a + span];
}

/* ---------------------------------------------------------------- heatmap data */

/** Converts [xIndex, yIndex, value] tuples to a rows x cols matrix (last write wins, missing = null). */
export function tuplesToMatrix(data: [number, number, number | null][], nx: number, ny: number): (number | null)[][] {
  const m: (number | null)[][] = Array.from({ length: ny }, () => Array.from({ length: nx }, () => null));
  for (const [x, y, v] of data) if (x >= 0 && x < nx && y >= 0 && y < ny) m[y][x] = v == null || !isFinite(v) ? null : v;
  return m;
}

/** Index of the tuple in `data` that sets cell (x,y), or -1. */
export function tupleIndexOf(data: [number, number, number | null][], x: number, y: number): number {
  for (let i = data.length - 1; i >= 0; i--) if (data[i][0] === x && data[i][1] === y) return i;
  return -1;
}

/** Visible index window for a zoomed axis: [first, last] inclusive, from a fractional window over n items. */
export function visibleRange(n: number, win: [number, number] | null): [number, number] {
  if (!win) return [0, n - 1];
  return [clamp(Math.floor(win[0]), 0, n - 1), clamp(Math.ceil(win[1]) - 1, 0, n - 1)];
}

/** Degrees -> radians re-export so callers can avoid a second import. */
export const rad = toRad;

/** Positive-valued slices with `src` (original index) and `i` (index among the visible positives, used for color cycling). */
export function positiveSlices<T extends { value: number }>(data: readonly T[]): { d: T; src: number; i: number }[] {
  const out: { d: T; src: number; i: number }[] = [];
  data.forEach((d, src) => { if (d.value > 0) out.push({ d, src, i: out.length }); });
  return out;
}
