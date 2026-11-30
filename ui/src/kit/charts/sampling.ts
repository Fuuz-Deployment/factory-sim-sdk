/*
 * sampling: zoomed-out data reduction for big series. Pure, no DOM. All functions return the indices to keep, ascending.
 *  - 'minmax': per pixel bucket keep the lowest and highest point (preserves spikes)
 *  - 'm4':     per bucket keep first, lowest, highest and last (exact line shape at pixel resolution)
 *  - 'lttb':   largest-triangle-three-buckets (visually closest; lives in stats.ts, re-exposed through sampleIndices)
 */
import { lttb } from './stats';
import { pushAll } from './safeMath';

export type SamplingKind = 'none' | 'lttb' | 'minmax' | 'm4';

function bucketize(xs: ArrayLike<number>, ys: ArrayLike<number>, buckets: number, pick: (lo: number, hi: number, minI: number, maxI: number) => number[]): number[] {
  const n = xs.length;
  if (n === 0) return [];
  const x0 = xs[0], x1 = xs[n - 1];
  const span = x1 - x0 || 1;
  const out: number[] = [];
  let i = 0;
  for (let b = 0; b < buckets && i < n; b++) {
    const edge = x0 + (span * (b + 1)) / buckets;
    const lo = i;
    let minI = -1, maxI = -1;
    while (i < n && (xs[i] < edge || b === buckets - 1)) {
      const y = ys[i];
      if (isFinite(y)) { if (minI < 0 || y < ys[minI]) minI = i; if (maxI < 0 || y > ys[maxI]) maxI = i; }
      i++;
    }
    if (i > lo) pushAll(out, pick(lo, i - 1, minI, maxI));
  }
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

export function minMaxSample(xs: ArrayLike<number>, ys: ArrayLike<number>, buckets: number): number[] {
  return bucketize(xs, ys, Math.max(1, buckets), (_lo, _hi, mn, mx) => (mn < 0 ? [] : [mn, mx]));
}

export function m4Sample(xs: ArrayLike<number>, ys: ArrayLike<number>, buckets: number): number[] {
  return bucketize(xs, ys, Math.max(1, buckets), (lo, hi, mn, mx) => (mn < 0 ? [lo, hi] : [lo, mn, mx, hi]));
}

/** Runs of finite y values: [start, endExclusive) pairs. */
export function finiteRuns(ys: ArrayLike<number>): [number, number][] {
  const runs: [number, number][] = [];
  const n = ys.length;
  let i = 0;
  while (i < n) {
    while (i < n && !isFinite(ys[i])) i++;
    const s = i;
    while (i < n && isFinite(ys[i])) i++;
    if (i > s) runs.push([s, i]);
  }
  return runs;
}

const sub = (a: ArrayLike<number>, s: number, e: number): ArrayLike<number> => ((a as any).subarray ? (a as any).subarray(s, e) : Array.prototype.slice.call(a, s, e));

function sampleRun(kind: SamplingKind, xs: ArrayLike<number>, ys: ArrayLike<number>, budget: number): number[] | null {
  const n = xs.length;
  if (n <= budget || budget < 4) return null;
  if (kind === 'lttb') return lttb(xs, ys, Math.floor(budget));
  const buckets = Math.max(1, Math.floor(budget / (kind === 'm4' ? 4 : 2)));
  return kind === 'm4' ? m4Sample(xs, ys, buckets) : minMaxSample(xs, ys, buckets);
}

/**
 * Indices to draw for `kind` when the visible points exceed roughly `threshold` (a point budget: about two per pixel column is
 * plenty). Gap aware: every run of finite values is reduced on its own with a budget proportional to its length, and ONE gap index
 * (a non-finite sample) is kept between runs so the line still breaks there. Returns null when no reduction is needed.
 */
export function sampleIndices(kind: SamplingKind, xs: ArrayLike<number>, ys: ArrayLike<number>, threshold: number): number[] | null {
  const n = xs.length;
  if (kind === 'none' || n <= threshold || threshold < 4) return null;
  const runs = finiteRuns(ys);
  if (runs.length === 0) return [0, n - 1];
  if (runs.length === 1 && runs[0][0] === 0 && runs[0][1] === n) return sampleRun(kind, xs, ys, threshold);
  const finiteTotal = runs.reduce((a, r) => a + r[1] - r[0], 0);
  if (!finiteTotal) return [0, n - 1];
  const out: number[] = [];
  let prevEnd = -1;
  for (const [s, e] of runs) {
    if (prevEnd >= 0 && s > prevEnd) out.push(prevEnd); // the first non-finite sample after the previous run keeps the break
    const len = e - s;
    const budget = Math.max(4, Math.floor((threshold * len) / finiteTotal));
    const k = len <= budget ? null : sampleRun(kind, sub(xs, s, e), sub(ys, s, e), budget);
    if (k) for (const q of k) out.push(q + s); else for (let q = s; q < e; q++) out.push(q);
    prevEnd = e;
  }
  return out;
}
