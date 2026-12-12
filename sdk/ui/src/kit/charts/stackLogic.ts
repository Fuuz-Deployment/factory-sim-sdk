/*
 * stackLogic: stacking with offsets and orders (the d3-shape stack model, written from scratch). Pure, no DOM.
 *
 *   offset  'none'       values stack from 0 in series order (all-positive data)
 *           'diverging'  positives stack above 0, negatives below 0 (default for bars)
 *           'expand'     every stack is normalised to end at 1 (relative share); multiply by 100 for percent
 *           'silhouette' centred on 0 (stream graph)
 *           'wiggle'     baseline chosen to minimise slope changes (ThemeRiver stream graph)
 *   order   'none' definition order, 'reverse', 'appearance' (earliest peak at the bottom), 'ascending' / 'descending'
 *           by series sum (smallest / largest at the bottom), 'insideOut' (earliest peaks in the middle, later ones outward)
 */
import { maxOf } from './safeMath';

export type StackOffset = 'none' | 'diverging' | 'expand' | 'silhouette' | 'wiggle';
export type StackOrder = 'none' | 'reverse' | 'appearance' | 'ascending' | 'descending' | 'insideOut';
export interface StackOptions { offset?: StackOffset; order?: StackOrder; }

const fin = (v: number) => (isFinite(v) ? v : 0);

/** Index of each series' maximum, used by 'appearance' (ties go to the earliest). */
function peakIndex(row: ArrayLike<number>): number {
  let best = -Infinity, at = 0;
  for (let i = 0; i < row.length; i++) { const v = fin(row[i]); if (v > best) { best = v; at = i; } }
  return at;
}
const sumOf = (row: ArrayLike<number>) => { let s = 0; for (let i = 0; i < row.length; i++) s += fin(row[i]); return s; };

/** Series indices from bottom to top for `order`. */
export function stackOrderIndices(values: ArrayLike<number>[], order: StackOrder = 'none'): number[] {
  const n = values.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  switch (order) {
    case 'reverse': return idx.reverse();
    case 'appearance': { const p = values.map(peakIndex); return idx.sort((a, b) => p[a] - p[b] || a - b); }
    case 'ascending': { const s = values.map(sumOf); return idx.sort((a, b) => s[a] - s[b] || a - b); }
    case 'descending': { const s = values.map(sumOf); return idx.sort((a, b) => s[b] - s[a] || a - b); }
    case 'insideOut': {
      const p = values.map(peakIndex), sums = values.map(sumOf);
      const ord = idx.slice().sort((a, b) => p[a] - p[b] || a - b);
      let top = 0, bottom = 0;
      const tops: number[] = [], bottoms: number[] = [];
      for (const j of ord) { if (top < bottom) { top += sums[j]; tops.push(j); } else { bottom += sums[j]; bottoms.push(j); } }
      return bottoms.reverse().concat(tops);
    }
    default: return idx;
  }
}

/**
 * Stacks `values[series][point]`. Returns `[y0, y1][]` per series per point in ORIGINAL series order
 * ([NaN, NaN] where the input is not finite). `y0` is the series baseline, `y1` its top.
 */
export function stackSeries(values: ArrayLike<number>[], opts: StackOptions = {}): [number, number][][] {
  const offset = opts.offset ?? 'diverging';
  const n = values.length;
  const m = n ? maxOf(values.map((r) => r.length)) : 0;
  const out: [number, number][][] = values.map((r) => Array.from({ length: m }, (_, j) => (j < r.length && isFinite(r[j]) ? [0, r[j]] : [NaN, NaN]) as [number, number]));
  if (!n || !m) return out;
  const order = stackOrderIndices(values, opts.order || 'none');
  const v = (s: number, j: number) => { const x = out[s][j][1]; return isFinite(x) ? x : 0; };

  // 'wiggle' first pass sets the bottom series baseline, then everything stacks from there like 'none'
  let base: number[] = new Array(m).fill(0);
  if (offset === 'wiggle') {
    // d3 offsetWiggle: baseline y(j) is chosen so the weighted slope of the stack's centre of mass stays flat
    let y = 0;
    base = new Array(m).fill(0);
    for (let j = 1; j < m; j++) {
      let s1 = 0, s2 = 0;
      for (let i = 0; i < n; i++) {
        const si = order[i];
        const sij0 = v(si, j), sij1 = v(si, j - 1);
        let s3 = (sij0 - sij1) / 2;
        for (let k = 0; k < i; k++) { const sk = order[k]; s3 += v(sk, j) - v(sk, j - 1); }
        s1 += sij0; s2 += s3 * sij0;
      }
      base[j - 1] = y;
      if (s1) y -= s2 / s1;
    }
    base[m - 1] = y;
  }

  for (let j = 0; j < m; j++) {
    if (offset === 'diverging') {
      let pos = 0, neg = 0;
      for (const s of order) {
        const cell = out[s][j];
        if (!isFinite(cell[1])) continue;
        const val = cell[1];
        if (val >= 0) { cell[0] = pos; cell[1] = pos + val; pos += val; } else { cell[0] = neg; cell[1] = neg + val; neg += val; }
      }
    } else {
      let cum = base[j];
      for (const s of order) {
        const cell = out[s][j];
        if (!isFinite(cell[1])) continue;
        const val = cell[1];
        cell[0] = cum; cell[1] = cum + val; cum += val;
      }
      if (offset === 'expand') {
        const total = cum - base[j];
        for (const s of order) { const c = out[s][j]; if (!isFinite(c[1])) continue; c[0] = total ? (c[0] - base[j]) / total : 0; c[1] = total ? (c[1] - base[j]) / total : 0; }
      } else if (offset === 'silhouette') {
        const total = cum - base[j];
        for (const s of order) { const c = out[s][j]; if (!isFinite(c[1])) continue; c[0] -= total / 2; c[1] -= total / 2; }
      }
    }
  }
  return out;
}

/** Column totals (sum of finite values) per point, for stack-total labels. */
export function stackTotals(values: ArrayLike<number>[]): number[] {
  const m = values.length ? maxOf(values.map((r) => r.length)) : 0;
  return Array.from({ length: m }, (_, j) => values.reduce((a, r) => a + (j < r.length ? fin(r[j]) : 0), 0));
}
