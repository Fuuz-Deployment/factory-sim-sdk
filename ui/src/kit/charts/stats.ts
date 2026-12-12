/*
 * Statistics for the shared chart library: quantiles / box plots, downsampling, histogram bins,
 * regression, and the SPC engine (control-chart constants, limits, Nelson rules, capability).
 * Pure functions, no DOM.
 */
import { minOf, maxOf } from './safeMath';

/* ---------------------------------------------------------------- basics */

export const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
export const mean = (a: ArrayLike<number>) => (a.length ? sum(a) / a.length : NaN);
export function stdev(a: ArrayLike<number>, sample = true): number {
  const n = a.length;
  if (n < (sample ? 2 : 1)) return 0;
  const m = mean(a);
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - m) * (a[i] - m);
  return Math.sqrt(s / (sample ? n - 1 : n));
}
export const sortedCopy = (a: ArrayLike<number>) => Float64Array.from(a as any).sort();

/** Quantile of a SORTED array (linear interpolation, R-7 / Excel QUARTILE.INC). */
export function quantileSorted(s: ArrayLike<number>, q: number): number {
  const n = s.length;
  if (!n) return NaN;
  if (n === 1) return s[0];
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/* ---------------------------------------------------------------- box & whisker */

export interface BoxStats {
  n: number; min: number; q1: number; median: number; q3: number; max: number;
  mean: number; lowerWhisker: number; upperWhisker: number; outliers: number[];
}

/** Tukey box: whiskers reach the furthest point within `k` x IQR (default 1.5) of the box. */
export function boxStats(values: ArrayLike<number>, k = 1.5): BoxStats {
  const clean: number[] = [];
  for (let i = 0; i < values.length; i++) { const v = values[i]; if (typeof v === 'number' && isFinite(v)) clean.push(v); }
  const s = sortedCopy(clean);
  const n = s.length;
  if (!n) return { n: 0, min: NaN, q1: NaN, median: NaN, q3: NaN, max: NaN, mean: NaN, lowerWhisker: NaN, upperWhisker: NaN, outliers: [] };
  const q1 = quantileSorted(s, 0.25), median = quantileSorted(s, 0.5), q3 = quantileSorted(s, 0.75);
  const iqr = q3 - q1;
  const loFence = q1 - k * iqr, hiFence = q3 + k * iqr;
  let lw = s[n - 1], uw = s[0];
  const outliers: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = s[i];
    if (v < loFence || v > hiFence) outliers.push(v);
    else { if (v < lw) lw = v; if (v > uw) uw = v; }
  }
  return { n, min: s[0], q1, median, q3, max: s[n - 1], mean: mean(s), lowerWhisker: lw, upperWhisker: uw, outliers };
}

/* ---------------------------------------------------------------- downsampling */

/**
 * Largest-Triangle-Three-Buckets: keeps the visual shape of a line using `threshold` points.
 * x must be ascending. Returns the kept indices.
 */
export function lttb(x: ArrayLike<number>, y: ArrayLike<number>, threshold: number): number[] {
  const n = x.length;
  if (threshold >= n || threshold < 3) return Array.from({ length: n }, (_, i) => i);
  const out: number[] = [0];
  const every = (n - 2) / (threshold - 2);
  let a = 0;
  for (let i = 0; i < threshold - 2; i++) {
    const rs = Math.floor((i + 1) * every) + 1;
    const re = Math.min(Math.floor((i + 2) * every) + 1, n);
    let ax = 0, ay = 0;
    for (let j = rs; j < re; j++) { ax += x[j]; ay += y[j]; }
    const rl = Math.max(1, re - rs);
    ax /= rl; ay /= rl;
    const bs = Math.floor(i * every) + 1;
    const be = Math.floor((i + 1) * every) + 1;
    const px = x[a], py = y[a];
    let best = -1, pick = bs;
    for (let j = bs; j < be; j++) {
      const area = Math.abs((px - ax) * (y[j] - py) - (px - x[j]) * (ay - py));
      if (area > best) { best = area; pick = j; }
    }
    out.push(pick);
    a = pick;
  }
  out.push(n - 1);
  return out;
}

/** Index of the first element >= v in an ascending array (binary search). */
export function lowerBound(a: ArrayLike<number>, v: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Index of the element nearest to v in an ascending array. */
export function nearestIndex(a: ArrayLike<number>, v: number): number {
  const n = a.length;
  if (!n) return -1;
  const i = lowerBound(a, v);
  if (i <= 0) return 0;
  if (i >= n) return n - 1;
  return v - a[i - 1] <= a[i] - v ? i - 1 : i;
}

/* ---------------------------------------------------------------- histogram / density */

export interface Bin { x0: number; x1: number; count: number; }

export function histogram(values: ArrayLike<number>, bins?: number, domain?: [number, number]): Bin[] {
  const v: number[] = [];
  for (let i = 0; i < values.length; i++) if (isFinite(values[i])) v.push(values[i]);
  if (!v.length) return [];
  const s = sortedCopy(v);
  const lo = domain ? domain[0] : s[0];
  const hi = domain ? domain[1] : s[s.length - 1];
  let k = bins;
  if (!k) {
    const iqr = quantileSorted(s, 0.75) - quantileSorted(s, 0.25);
    const h = iqr > 0 ? (2 * iqr) / Math.cbrt(s.length) : 0; // Freedman-Diaconis
    k = h > 0 ? Math.ceil((hi - lo) / h) : Math.ceil(Math.log2(s.length) + 1); // Sturges fallback
  }
  k = Math.max(1, Math.min(200, Math.round(k))); // integer: Array.from({length}) truncates, but the last-edge pin below indexes k-1
  const w = (hi - lo) / k || 1;
  const out: Bin[] = Array.from({ length: k }, (_, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, count: 0 }));
  // lo + k*w can land 1 ulp below hi: pin the last edge so binByEdges over the returned edges keeps the maximum sample (C-stat-33)
  if (hi > lo) out[k - 1].x1 = hi;
  for (const x of v) { if (x < lo || x > hi) continue; out[Math.min(k - 1, Math.floor((x - lo) / w))].count++; }
  return out;
}

export function normalPdf(x: number, mu: number, sigma: number): number {
  if (sigma <= 0) return 0;
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

/** Gaussian kernel density estimate sampled at `points` positions (violin / density plots). */
/** Above this many values the density is estimated from an evenly strided sample (the estimate is O(points x n): measured 1.2 s per call for 5M values at 64 points). */
export const KDE_MAX_VALUES = 50_000;
export function kde(values: ArrayLike<number>, points = 64, bandwidth?: number, domain?: [number, number]): { x: number; y: number }[] {
  // drop non-finite samples first (as histogram / boxStats do): one NaN would otherwise poison lo/hi and every output point
  let fin = 0;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) fin++;
  if (fin !== values.length) {
    const f = new Float64Array(fin); let j = 0;
    for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) f[j++] = values[i];
    values = f;
  }
  if (values.length > KDE_MAX_VALUES) {
    const step = Math.ceil(values.length / KDE_MAX_VALUES); const sub = new Float64Array(Math.ceil(values.length / step)); let k = 0;
    for (let i = 0; i < values.length; i += step) sub[k++] = values[i];
    values = sub.subarray(0, k);
  }
  const n = values.length;
  if (!n) return [];
  const s = sortedCopy(values);
  const sd = stdev(s);
  const iqr = quantileSorted(s, 0.75) - quantileSorted(s, 0.25);
  const bw = bandwidth || 0.9 * Math.min(sd || iqr / 1.34 || 1, iqr / 1.34 || sd || 1) * Math.pow(n, -0.2) || 1;
  const lo = domain ? domain[0] : s[0] - 3 * bw;
  const hi = domain ? domain[1] : s[n - 1] + 3 * bw;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < points; i++) {
    const x = lo + ((hi - lo) * i) / (points - 1);
    let d = 0;
    for (let j = 0; j < n; j++) d += normalPdf(x, s[j], bw);
    out.push({ x, y: d / n });
  }
  return out;
}

/** Inverse standard normal CDF (Acklam). Used by normal-probability plots and capability. */
export function normInv(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const lo = 0.02425, hi = 1 - lo;
  let q: number, r: number;
  if (p < lo) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > hi) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/* ---------------------------------------------------------------- regression / smoothing */

export function linearRegression(x: ArrayLike<number>, y: ArrayLike<number>): { slope: number; intercept: number; r2: number } {
  const n = Math.min(x.length, y.length);
  if (n < 2) return { slope: 0, intercept: n ? y[0] : 0, r2: 0 };
  const mx = mean(Array.from(x).slice(0, n)), my = mean(Array.from(y).slice(0, n));
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

/** Trailing moving average. Non-finite samples are treated as missing: the average is over the finite samples inside the window (NaN only when the window has none). */
export function movingAverage(y: ArrayLike<number>, window: number): number[] {
  const out: number[] = [];
  let acc = 0, cnt = 0;
  for (let i = 0; i < y.length; i++) {
    if (Number.isFinite(y[i])) { acc += y[i]; cnt++; }
    if (i >= window && Number.isFinite(y[i - window])) { acc -= y[i - window]; cnt--; }
    out.push(cnt > 0 ? acc / cnt : NaN);
  }
  return out;
}

/* ---------------------------------------------------------------- SPC */

/** Control-chart constants for subgroup size n = 2..25. */
export const SPC_CONSTANTS: Record<number, { A2: number; D3: number; D4: number; d2: number; A3: number; B3: number; B4: number; c4: number }> = {};
{
  const rows = [
    [2, 1.880, 0, 3.267, 1.128, 2.659, 0, 3.267, 0.7979], [3, 1.023, 0, 2.574, 1.693, 1.954, 0, 2.568, 0.8862],
    [4, 0.729, 0, 2.282, 2.059, 1.628, 0, 2.266, 0.9213], [5, 0.577, 0, 2.114, 2.326, 1.427, 0, 2.089, 0.9400],
    [6, 0.483, 0, 2.004, 2.534, 1.287, 0.030, 1.970, 0.9515], [7, 0.419, 0.076, 1.924, 2.704, 1.182, 0.118, 1.882, 0.9594],
    [8, 0.373, 0.136, 1.864, 2.847, 1.099, 0.185, 1.815, 0.9650], [9, 0.337, 0.184, 1.816, 2.970, 1.032, 0.239, 1.761, 0.9693],
    [10, 0.308, 0.223, 1.777, 3.078, 0.975, 0.284, 1.716, 0.9727], [11, 0.285, 0.256, 1.744, 3.173, 0.927, 0.321, 1.679, 0.9754],
    [12, 0.266, 0.283, 1.717, 3.258, 0.886, 0.354, 1.646, 0.9776], [13, 0.249, 0.307, 1.693, 3.336, 0.850, 0.382, 1.618, 0.9794],
    [14, 0.235, 0.328, 1.672, 3.407, 0.817, 0.406, 1.594, 0.9810], [15, 0.223, 0.347, 1.653, 3.472, 0.789, 0.428, 1.572, 0.9823],
    [16, 0.212, 0.363, 1.637, 3.532, 0.763, 0.448, 1.552, 0.9835], [17, 0.203, 0.378, 1.622, 3.588, 0.739, 0.466, 1.534, 0.9845],
    [18, 0.194, 0.391, 1.608, 3.640, 0.718, 0.482, 1.518, 0.9854], [19, 0.187, 0.403, 1.597, 3.689, 0.698, 0.497, 1.503, 0.9862],
    [20, 0.180, 0.415, 1.585, 3.735, 0.680, 0.510, 1.490, 0.9869], [21, 0.173, 0.425, 1.575, 3.778, 0.663, 0.523, 1.477, 0.9876],
    [22, 0.167, 0.434, 1.566, 3.819, 0.647, 0.534, 1.466, 0.9882], [23, 0.162, 0.443, 1.557, 3.858, 0.633, 0.545, 1.455, 0.9887],
    [24, 0.157, 0.451, 1.548, 3.895, 0.619, 0.555, 1.445, 0.9892], [25, 0.153, 0.459, 1.541, 3.931, 0.606, 0.565, 1.435, 0.9896],
  ];
  for (const r of rows) SPC_CONSTANTS[r[0]] = { A2: r[1], D3: r[2], D4: r[3], d2: r[4], A3: r[5], B3: r[6], B4: r[7], c4: r[8] };
}

export type SpcKind = 'xbar-r' | 'xbar-s' | 'imr' | 'p' | 'np' | 'c' | 'u';

export interface ControlPanel {
  /** Plotted statistic per point. */
  values: number[];
  /** Per-point centre line / limits (constant for most charts, varying for p, u, np and unequal subgroup sizes). */
  center: number[]; ucl: number[]; lcl: number[];
  /** Per-point 1-sigma distance used for zone rules. */
  sigma: number[];
  label: string;
  /** Original sample index (0-based) of each point. Points with missing / invalid data are dropped, so this can skip indices. */
  index?: number[];
}
export interface ControlChart { kind: SpcKind; panels: ControlPanel[]; }

const ones = (n: number, v: number) => Array.from({ length: n }, () => v);
const finiteOnly = (a: ArrayLike<number>) => { const o: number[] = []; for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i])) o.push(a[i]); return o; };

function lgamma(x: number): number {
  // Lanczos approximation (g = 7)
  const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = g[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += g[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** c4(n) analytically (exact for every n >= 2). */
export function c4Exact(n: number): number { return Math.sqrt(2 / (n - 1)) * Math.exp(lgamma(n / 2) - lgamma((n - 1) / 2)); }

const d23Cache = new Map<number, { d2: number; d3: number }>();
/** d2, d3 (mean and standard deviation of the normal range) by numeric integration; used for subgroup sizes above 25. */
function d2d3(n: number): { d2: number; d3: number } {
  const hit = d23Cache.get(n);
  if (hit) return hit;
  const phi = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  const Phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
  const dx = 0.05, xs: number[] = [];
  for (let x = -9; x <= 9 + 1e-9; x += dx) xs.push(x);
  const P = xs.map(Phi), F = xs.map(phi);
  let e1 = 0, e2 = 0;
  const dr = 0.05;
  for (let r = dr / 2; r < 14; r += dr) {
    // P(R <= r) = n * integral phi(x) [Phi(x + r) - Phi(x)]^(n-1) dx
    let cdf = 0;
    for (let k = 0; k < xs.length; k++) cdf += F[k] * Math.pow(Math.max(0, Phi(xs[k] + r) - P[k]), n - 1) * dx;
    cdf = Math.min(1, n * cdf);
    e1 += (1 - cdf) * dr; e2 += 2 * r * (1 - cdf) * dr;
  }
  const out = { d2: e1, d3: Math.sqrt(Math.max(0, e2 - e1 * e1)) };
  d23Cache.set(n, out);
  return out;
}

/** Control-chart constants for any subgroup size n >= 2 (table up to 25, analytic / numeric beyond; n < 2 uses n = 2). */
export function spcConstants(n: number): { A2: number; D3: number; D4: number; d2: number; d3: number; A3: number; B3: number; B4: number; c4: number } {
  n = Math.max(2, Math.round(n));
  const t = SPC_CONSTANTS[n];
  const d3Table: Record<number, number> = { 2: 0.853, 3: 0.888, 4: 0.88, 5: 0.864, 6: 0.848, 7: 0.833, 8: 0.82, 9: 0.808, 10: 0.797, 11: 0.787, 12: 0.778, 13: 0.77, 14: 0.763, 15: 0.756, 16: 0.75, 17: 0.744, 18: 0.739, 19: 0.734, 20: 0.729, 21: 0.724, 22: 0.72, 23: 0.716, 24: 0.712, 25: 0.708 };
  if (t) return { ...t, d3: d3Table[n] };
  const c4 = c4Exact(n), root = Math.sqrt(1 - c4 * c4);
  const { d2, d3 } = d2d3(n);
  return { A2: 3 / (d2 * Math.sqrt(n)), D3: Math.max(0, 1 - (3 * d3) / d2), D4: 1 + (3 * d3) / d2, d2, d3, A3: 3 / (c4 * Math.sqrt(n)), B3: Math.max(0, 1 - (3 * root) / c4), B4: 1 + (3 * root) / c4, c4 };
}

/**
 * Subgroup data: an array of subgroups for xbar charts, a flat series for imr, counts+sizes for attribute charts.
 * Missing data policy: non-finite measurements are dropped inside each subgroup / series, and attribute samples with a
 * non-finite count or a size <= 0 are dropped. Every panel carries `index` (the original sample positions) so charts stay aligned.
 * xbar charts use per-subgroup constants for the actual subgroup size (unequal sizes give stepped limits; weighted grand mean);
 * np / p / u use the per-sample size.
 */
export function controlChart(kind: SpcKind, input: { subgroups?: number[][]; values?: number[]; counts?: number[]; sizes?: number[] | number }): ControlChart {
  if (kind === 'xbar-r' || kind === 'xbar-s') {
    const all = (input.subgroups || []).map((g) => finiteOnly(g || []));
    const keep: number[] = []; all.forEach((g, i) => { if (g.length) keep.push(i); });
    const sg = keep.map((i) => all[i]);
    const ns = sg.map((g) => g.length);
    const k = ns.map((n) => spcConstants(n));
    const xb = sg.map(mean);
    const sizeOK: number[] = []; sg.forEach((g, i) => { if (g.length >= 2) sizeOK.push(i); });
    const spread = sizeOK.map((i) => (kind === 'xbar-r' ? maxOf(sg[i]) - minOf(sg[i]) : stdev(sg[i])));
    const wsum = sum(ns) || 1;
    const grand = sum(xb.map((m, i) => m * ns[i])) / wsum;
    // sigma-hat: average of the per-subgroup estimates R/d2 or s/c4 (equals Rbar/d2 for equal sizes)
    const est = sizeOK.map((i, q) => spread[q] / (kind === 'xbar-r' ? k[i].d2 : k[i].c4));
    const sigHat = mean(est);
    // Written as constant x (expected spread) so equal subgroup sizes reproduce the textbook A2*Rbar / D4*Rbar / A3*Sbar / B4*Sbar exactly.
    const spreadHat = (i: number) => sigHat * (kind === 'xbar-r' ? k[i].d2 : k[i].c4);
    const xl = (i: number) => (kind === 'xbar-r' ? k[i].A2 : k[i].A3) * spreadHat(i);
    const centreS = sizeOK.map((i) => spreadHat(i));
    const uclS = sizeOK.map((i) => (kind === 'xbar-r' ? k[i].D4 : k[i].B4) * spreadHat(i));
    const lclS = sizeOK.map((i) => (kind === 'xbar-r' ? k[i].D3 : k[i].B3) * spreadHat(i));
    return {
      kind,
      panels: [
        { label: 'X-bar', values: xb, center: ones(xb.length, grand), ucl: xb.map((_, i) => grand + xl(i)), lcl: xb.map((_, i) => grand - xl(i)), sigma: xb.map((_, i) => xl(i) / 3), index: keep },
        { label: kind === 'xbar-r' ? 'Range' : 'Std dev', values: spread, center: centreS, ucl: uclS, lcl: lclS, sigma: uclS.map((u, q) => (u - centreS[q]) / 3), index: sizeOK.map((i) => keep[i]) },
      ],
    };
  }
  if (kind === 'imr') {
    const raw = input.values || [];
    const index: number[] = [], v: number[] = [];
    raw.forEach((x, i) => { if (Number.isFinite(x)) { index.push(i); v.push(x); } });
    const mr = v.slice(1).map((x, i) => Math.abs(x - v[i]));
    const xbar = mean(v), mrbar = mean(mr);
    const sig = mrbar / 1.128; // d2 for n=2
    return {
      kind,
      panels: [
        { label: 'Individuals', values: v, center: ones(v.length, xbar), ucl: ones(v.length, xbar + 3 * sig), lcl: ones(v.length, xbar - 3 * sig), sigma: ones(v.length, sig), index },
        { label: 'Moving range', values: mr, center: ones(mr.length, mrbar), ucl: ones(mr.length, 3.267 * mrbar), lcl: ones(mr.length, 0), sigma: ones(mr.length, (3.267 * mrbar - mrbar) / 3), index: index.slice(1) },
      ],
    };
  }
  // attribute charts: drop samples with a non-finite count or an unusable size
  const rawCounts = input.counts || [];
  const rawSizes = Array.isArray(input.sizes) ? input.sizes : ones(rawCounts.length, input.sizes || 1);
  const index: number[] = [], counts: number[] = [], sizes: number[] = [];
  rawCounts.forEach((c, i) => {
    const n = kind === 'c' ? 1 : rawSizes[i];
    if (Number.isFinite(c) && Number.isFinite(n) && n > 0) { index.push(i); counts.push(c); sizes.push(n); }
  });
  if (kind === 'c') {
    const cbar = mean(counts), s = Math.sqrt(cbar);
    return { kind, panels: [{ label: 'Defects (c)', values: counts.slice(), center: ones(counts.length, cbar), ucl: ones(counts.length, cbar + 3 * s), lcl: ones(counts.length, Math.max(0, cbar - 3 * s)), sigma: ones(counts.length, s), index }] };
  }
  if (kind === 'np') {
    const pbar = sum(counts) / sum(sizes);
    const cen = sizes.map((n) => n * pbar), sg = sizes.map((n) => Math.sqrt(n * pbar * (1 - pbar)));
    return { kind, panels: [{ label: 'Defectives (np)', values: counts.slice(), center: cen, ucl: cen.map((c, i) => c + 3 * sg[i]), lcl: cen.map((c, i) => Math.max(0, c - 3 * sg[i])), sigma: sg, index }] };
  }
  if (kind === 'p') {
    const pbar = sum(counts) / sum(sizes);
    const sg = sizes.map((n) => Math.sqrt((pbar * (1 - pbar)) / n));
    return { kind, panels: [{ label: 'Proportion (p)', values: counts.map((c, i) => c / sizes[i]), center: ones(counts.length, pbar), ucl: sg.map((s) => Math.min(1, pbar + 3 * s)), lcl: sg.map((s) => Math.max(0, pbar - 3 * s)), sigma: sg, index }] };
  }
  // u
  const ubar = sum(counts) / sum(sizes);
  const sg = sizes.map((n) => Math.sqrt(ubar / n));
  return { kind, panels: [{ label: 'Defects per unit (u)', values: counts.map((c, i) => c / sizes[i]), center: ones(counts.length, ubar), ucl: sg.map((s) => ubar + 3 * s), lcl: sg.map((s) => Math.max(0, ubar - 3 * s)), sigma: sg, index }] };
}

export const NELSON_RULES: Record<number, string> = {
  1: 'Point beyond 3σ',
  2: '9 in a row on one side of the centre line',
  3: '6 in a row steadily increasing or decreasing',
  4: '14 in a row alternating up and down',
  5: '2 of 3 beyond 2σ (same side)',
  6: '4 of 5 beyond 1σ (same side)',
  7: '15 in a row within 1σ',
  8: '8 in a row beyond 1σ (either side)',
};

/** Applies Nelson rules. Returns a map: point index -> rule numbers it violates. */
export function evaluateRules(panel: Pick<ControlPanel, 'values' | 'center' | 'sigma'>, rules: number[] = [1, 2, 3, 5, 6]): Map<number, number[]> {
  const { values: v, center: c, sigma: s } = panel;
  const n = v.length;
  const out = new Map<number, number[]>();
  const flag = (i: number, r: number) => { const a = out.get(i); if (a) { if (a.indexOf(r) < 0) a.push(r); } else out.set(i, [r]); };
  const z = (i: number) => (s[i] > 0 ? (v[i] - c[i]) / s[i] : 0);
  const has = (r: number) => rules.indexOf(r) >= 0;
  if (has(1)) for (let i = 0; i < n; i++) if (Math.abs(z(i)) > 3) flag(i, 1);
  const run = (len: number, pred: (i: number) => boolean, rule: number) => {
    let streak = 0;
    for (let i = 0; i < n; i++) {
      streak = pred(i) ? streak + 1 : 0;
      if (streak >= len) for (let j = i - len + 1; j <= i; j++) flag(j, rule);
    }
  };
  if (has(2)) {
    for (const side of [1, -1]) run(9, (i) => (side > 0 ? v[i] > c[i] : v[i] < c[i]), 2);
  }
  if (has(3)) {
    for (let i = 5; i < n; i++) {
      let up = true, dn = true;
      for (let j = i - 5; j < i; j++) { if (!(v[j + 1] > v[j])) up = false; if (!(v[j + 1] < v[j])) dn = false; }
      if (up || dn) for (let j = i - 5; j <= i; j++) flag(j, 3);
    }
  }
  if (has(4)) {
    // 14 points alternating up/down = 13 consecutive differences with strictly alternating sign
    for (let i = 13; i < n; i++) {
      let ok = true;
      for (let j = i - 13; j < i - 1 && ok; j++) if ((v[j + 1] - v[j]) * (v[j + 2] - v[j + 1]) >= 0) ok = false;
      if (ok) for (let j = i - 13; j <= i; j++) flag(j, 4);
    }
  }
  // Rules 5 and 6 test every window (including the first ones in the series): k of w points beyond the zone on the same side flags those points.
  const zoneRule = (w: number, k: number, zone: number, rule: number) => {
    for (const side of [1, -1]) for (let a = 0; a + w <= n; a++) {
      const idx: number[] = [];
      for (let j = a; j < a + w; j++) if (z(j) * side > zone) idx.push(j);
      if (idx.length >= k) idx.forEach((j) => flag(j, rule));
    }
  };
  if (has(5)) zoneRule(3, 2, 2, 5);
  if (has(6)) zoneRule(5, 4, 1, 6);
  if (has(7)) run(15, (i) => Math.abs(z(i)) < 1, 7);
  if (has(8)) run(8, (i) => Math.abs(z(i)) > 1, 8);
  return out;
}

export interface Capability { mean: number; sigmaWithin: number; sigmaOverall: number; cp: number; cpk: number; pp: number; ppk: number; cpu: number; cpl: number; ppm: number; }

/**
 * Process capability. sigmaWithin from the average moving range (or pass it); sigmaOverall = sample stdev.
 * Non-finite values are ignored. Degenerate input (documented): with zero spread an in-spec mean gives Cpu/Cpl/Cpk = +Infinity
 * (out-of-spec: -Infinity) and ppm is 0 (or 1e6 when the mean is outside the limits); fewer than 2 values give NaN indices.
 */
export function capability(values: number[], lsl: number | null, usl: number | null, sigmaWithin?: number): Capability {
  values = values.filter((x) => Number.isFinite(x));
  const m = mean(values);
  const so = stdev(values);
  let sw = sigmaWithin;
  if (!sw) {
    const mr = values.slice(1).map((x, i) => Math.abs(x - values[i]));
    sw = mr.length ? mean(mr) / 1.128 : so;
  }
  const tol = usl != null && lsl != null ? usl - lsl : NaN;
  const idx = (limit: number | null, sign: number, sd: number) => {
    if (limit == null || values.length < 2) return NaN;
    const d = sign * (limit - m);
    return sd > 0 ? d / (3 * sd) : d >= 0 ? Infinity : -Infinity;
  };
  const cpu = idx(usl, 1, sw), cpl = idx(lsl, -1, sw);
  const ppu = idx(usl, 1, so), ppl = idx(lsl, -1, so);
  const cdf = (zv: number) => 0.5 * (1 + erf(zv / Math.SQRT2));
  let ppm: number;
  if (so > 0) ppm = (lsl != null ? cdf((lsl - m) / so) : 0) * 1e6 + (usl != null ? 1 - cdf((usl - m) / so) : 0) * 1e6;
  else ppm = (lsl != null && m < lsl) || (usl != null && m > usl) ? 1e6 : 0;
  ppm = Math.max(0, ppm);
  const minOf = (a: number, b: number) => (isNaN(a) ? b : isNaN(b) ? a : Math.min(a, b));
  return { mean: m, sigmaWithin: sw, sigmaOverall: so, cp: tol / (6 * sw), cpk: minOf(cpu, cpl), pp: tol / (6 * so), ppk: minOf(ppu, ppl), cpu, cpl, ppm };
}

export function erf(x: number): number {
  const s = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}

/* ---------------------------------------------------------------- Pareto / waterfall helpers */

export function pareto(items: { label: string; value: number }[]): { label: string; value: number; cumPct: number }[] {
  const sorted = items.slice().sort((a, b) => b.value - a.value);
  const total = sum(sorted.map((s) => s.value)) || 1;
  let acc = 0;
  return sorted.map((s) => { acc += s.value; return { ...s, cumPct: (acc / total) * 100 }; });
}

/* ---------------------------------------------------------------- phased SPC (limit recalculation) */

export interface PhasedPanel extends ControlPanel {
  /** Original sample index (0-based) of each plotted point (moving-range points skip the first sample of a phase). */
  index: number[];
  /** Phase number (0-based) of each point. */
  phase: number[];
}
export interface PhasedControlChart { kind: SpcKind; panels: PhasedPanel[]; phaseStarts: number[]; }

/** Normalises phase start indices: sorted, unique, inside (0,n), always beginning with 0. */
export function phaseStartsFor(n: number, starts?: number[]): number[] {
  const s = new Set<number>([0]);
  for (const v of starts || []) if (Number.isFinite(v) && v > 0 && v < n) s.add(Math.round(v));
  return Array.from(s).sort((a, b) => a - b);
}

/** [start, end) ranges of each phase. */
export function phaseSegments(n: number, starts?: number[]): [number, number][] {
  const s = phaseStartsFor(n, starts);
  return s.map((a, i) => [a, i + 1 < s.length ? s[i + 1] : n] as [number, number]);
}

/** Control chart with limits recomputed independently for each phase (sample indices where limits restart). */
export function controlChartPhased(kind: SpcKind, input: { subgroups?: number[][]; values?: number[]; counts?: number[]; sizes?: number[] | number }, starts?: number[]): PhasedControlChart {
  const n = kind === 'xbar-r' || kind === 'xbar-s' ? (input.subgroups || []).length : kind === 'imr' ? (input.values || []).length : (input.counts || []).length;
  const segs = phaseSegments(n, starts);
  const sliceInput = (a: number, b: number) => ({
    subgroups: input.subgroups?.slice(a, b), values: input.values?.slice(a, b), counts: input.counts?.slice(a, b),
    sizes: Array.isArray(input.sizes) ? input.sizes.slice(a, b) : input.sizes,
  });
  let panels: PhasedPanel[] | null = null;
  segs.forEach(([a, b], ph) => {
    const cc = controlChart(kind, sliceInput(a, b));
    if (!panels) panels = cc.panels.map((p) => ({ ...p, values: [], center: [], ucl: [], lcl: [], sigma: [], index: [], phase: [] }));
    cc.panels.forEach((p, pi) => {
      const dst = panels![pi];
      // p.index holds the sample position inside this phase slice (dropped / skipped samples leave gaps; a moving range sits at its own sample)
      for (let i = 0; i < p.values.length; i++) {
        dst.values.push(p.values[i]); dst.center.push(p.center[i]); dst.ucl.push(p.ucl[i]); dst.lcl.push(p.lcl[i]); dst.sigma.push(p.sigma[i]);
        dst.index.push(a + (p.index ? p.index[i] : i)); dst.phase.push(ph);
      }
    });
  });
  return { kind, panels: panels || [], phaseStarts: segs.map((s) => s[0]) };
}

/** Nelson rules evaluated independently inside each phase (runs never span a limit change). */
export function evaluateRulesPhased(panel: PhasedPanel, rules: number[] = [1, 2, 3, 5, 6]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let a = 0;
  const n = panel.values.length;
  while (a < n) {
    let b = a + 1;
    while (b < n && panel.phase[b] === panel.phase[a]) b++;
    const m = evaluateRules({ values: panel.values.slice(a, b), center: panel.center.slice(a, b), sigma: panel.sigma.slice(a, b) }, rules);
    m.forEach((r, i) => out.set(a + i, r));
    a = b;
  }
  return out;
}

/* ---------------------------------------------------------------- misc statistics */

export function normalCdf(z: number): number { return 0.5 * (1 + erf(z / Math.SQRT2)); }

/** Normal probability plot points: ordered value vs theoretical z (Blom plotting positions). */
export function normalProbabilityPoints(values: ArrayLike<number>): { value: number; z: number; p: number }[] {
  const v: number[] = [];
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) v.push(values[i]);
  v.sort((a, b) => a - b);
  const n = v.length;
  return v.map((value, i) => { const p = (i + 1 - 0.375) / (n + 0.25); return { value, z: normInv(p), p }; });
}

/** Counts per bin for explicit ascending edges (last bin is closed on the right). */
export function binByEdges(values: ArrayLike<number>, edges: number[]): Bin[] {
  const k = edges.length - 1;
  const out: Bin[] = Array.from({ length: Math.max(0, k) }, (_, i) => ({ x0: edges[i], x1: edges[i + 1], count: 0 }));
  if (k < 1) return out;
  for (let i = 0; i < values.length; i++) {
    const x = values[i];
    if (!Number.isFinite(x) || x < edges[0] || x > edges[k]) continue;
    let lo = 0, hi = k - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (edges[mid] <= x) lo = mid; else hi = mid - 1; }
    out[lo].count++;
  }
  return out;
}

export interface WaterfallItem { label: string; value: number; /** 'delta' (default) floats from the running total; 'total'/'subtotal' start at zero and show the running total (value ignored for subtotal). */ type?: 'delta' | 'total' | 'subtotal'; }
export interface WaterfallStep { label: string; start: number; end: number; value: number; kind: 'increase' | 'decrease' | 'total'; }

/** Running totals for a waterfall. A 'total' with a value resets the running total to that value. */
export function waterfallSteps(items: WaterfallItem[]): WaterfallStep[] {
  const out: WaterfallStep[] = [];
  let run = 0;
  for (const it of items) {
    if (it.type === 'total' || it.type === 'subtotal') {
      const end = it.type === 'subtotal' || !Number.isFinite(it.value) ? run : it.value;
      out.push({ label: it.label, start: 0, end, value: end, kind: 'total' });
      run = end;
    } else {
      const val = Number.isFinite(it.value) ? it.value : 0; // a non-finite delta counts as 0 so later totals stay finite
      const start = run, end = run + val;
      out.push({ label: it.label, start, end, value: val, kind: val >= 0 ? 'increase' : 'decrease' });
      run = end;
    }
  }
  return out;
}

/** Fixed-capacity ring buffer of (t, v) samples; the oldest sample is overwritten when full. */
export class RingBuffer {
  readonly capacity: number;
  private ts: Float64Array;
  private vs: Float64Array;
  private head = 0; // index of the oldest sample
  private count = 0;
  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.ts = new Float64Array(this.capacity);
    this.vs = new Float64Array(this.capacity);
  }
  get length() { return this.count; }
  push(t: number, v: number) {
    if (this.count < this.capacity) { const i = (this.head + this.count) % this.capacity; this.ts[i] = t; this.vs[i] = v; this.count++; }
    else { this.ts[this.head] = t; this.vs[this.head] = v; this.head = (this.head + 1) % this.capacity; }
  }
  clear() { this.head = 0; this.count = 0; }
  /** i-th oldest sample (0 = oldest). */
  t(i: number) { return this.ts[(this.head + i) % this.capacity]; }
  v(i: number) { return this.vs[(this.head + i) % this.capacity]; }
  /** First index whose t >= tMin (samples are assumed to arrive in ascending t). */
  lowerBound(tMin: number): number {
    let lo = 0, hi = this.count;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.t(mid) < tMin) lo = mid + 1; else hi = mid; }
    return lo;
  }
  /** Samples with t >= tMin as [t, v] pairs, oldest first. */
  pairs(tMin = -Infinity): [number, number][] {
    const out: [number, number][] = [];
    for (let i = this.lowerBound(tMin); i < this.count; i++) out.push([this.t(i), this.v(i)]);
    return out;
  }
}
