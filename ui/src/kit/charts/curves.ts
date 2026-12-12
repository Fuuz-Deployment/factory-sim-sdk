/*
 * curves: line interpolation for cartesian series, as plain path operations (no DOM, unit tested).
 * Types match MUI X: linear, monotoneX, monotoneY, catmullRom, natural, bumpX, bumpY, step, stepBefore, stepAfter
 * (plus stepMiddle). Gaps (non-finite y) split the path into runs; each run starts with an 'M'.
 */

export type CurveType = 'linear' | 'monotoneX' | 'monotoneY' | 'catmullRom' | 'natural' | 'bumpX' | 'bumpY' | 'step' | 'stepBefore' | 'stepAfter' | 'stepMiddle';
export const CURVE_TYPES: CurveType[] = ['linear', 'monotoneX', 'monotoneY', 'catmullRom', 'natural', 'bumpX', 'bumpY', 'step', 'stepBefore', 'stepAfter', 'stepMiddle'];

export type PathOp = ['M', number, number] | ['L', number, number] | ['C', number, number, number, number, number, number];

/** Resolves a series' curve from the explicit `curve`, the legacy `smooth` flag and the series type. */
export function resolveCurve(curve: CurveType | 'smooth' | undefined, smooth: boolean | undefined, type: string): CurveType {
  if (curve) return curve === 'smooth' ? 'monotoneX' : curve === 'step' ? 'stepAfter' : curve;
  if (type === 'step') return 'stepAfter';
  return smooth ? 'monotoneX' : 'linear';
}

/** Fritsch-Carlson tangents for monotone interpolation of y over x (x strictly increasing or decreasing). */
function monotoneTangents(x: number[], y: number[]): number[] {
  const n = x.length;
  const d = new Array(n - 1), t = new Array(n);
  for (let k = 0; k < n - 1; k++) d[k] = (y[k + 1] - y[k]) / (x[k + 1] - x[k] || 1e-9);
  t[0] = d[0]; t[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) t[k] = d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2;
  for (let k = 0; k < n - 1; k++) {
    if (d[k] === 0) { t[k] = 0; t[k + 1] = 0; continue; }
    const a = t[k] / d[k], b = t[k + 1] / d[k], s = a * a + b * b;
    if (s > 9) { const tau = 3 / Math.sqrt(s); t[k] = tau * a * d[k]; t[k + 1] = tau * b * d[k]; }
  }
  return t;
}

/** d3 natural-spline control points for one coordinate. */
function naturalControl(x: number[]): [number[], number[]] {
  const n = x.length - 1;
  const a = new Array(n), b = new Array(n), r = new Array(n);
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

function runOps(x: number[], y: number[], curve: CurveType, ops: PathOp[]) {
  const m = x.length;
  ops.push(['M', x[0], y[0]]);
  if (m === 1) return;
  const lines = () => { for (let i = 1; i < m; i++) ops.push(['L', x[i], y[i]]); };
  switch (curve) {
    case 'linear': return lines();
    case 'stepAfter': for (let i = 1; i < m; i++) { ops.push(['L', x[i], y[i - 1]], ['L', x[i], y[i]]); } return;
    case 'stepBefore': for (let i = 1; i < m; i++) { ops.push(['L', x[i - 1], y[i]], ['L', x[i], y[i]]); } return;
    case 'step': case 'stepMiddle': for (let i = 1; i < m; i++) { const mx = (x[i - 1] + x[i]) / 2; ops.push(['L', mx, y[i - 1]], ['L', mx, y[i]], ['L', x[i], y[i]]); } return;
    case 'bumpX': for (let i = 1; i < m; i++) { const mx = (x[i - 1] + x[i]) / 2; ops.push(['C', mx, y[i - 1], mx, y[i], x[i], y[i]]); } return;
    case 'bumpY': for (let i = 1; i < m; i++) { const my = (y[i - 1] + y[i]) / 2; ops.push(['C', x[i - 1], my, x[i], my, x[i], y[i]]); } return;
    case 'monotoneX': case 'monotoneY': {
      if (m < 3) return lines();
      const swap = curve === 'monotoneY';
      const u = swap ? y : x, v = swap ? x : y;
      const t = monotoneTangents(u, v);
      for (let i = 0; i < m - 1; i++) {
        const dx = (u[i + 1] - u[i]) / 3;
        const c1u = u[i] + dx, c1v = v[i] + t[i] * dx, c2u = u[i + 1] - dx, c2v = v[i + 1] - t[i + 1] * dx;
        ops.push(swap ? ['C', c1v, c1u, c2v, c2u, x[i + 1], y[i + 1]] : ['C', c1u, c1v, c2u, c2v, x[i + 1], y[i + 1]]);
      }
      return;
    }
    case 'natural': {
      if (m < 3) return lines();
      const [ax, bx] = naturalControl(x), [ay, by] = naturalControl(y);
      for (let i = 0; i < m - 1; i++) ops.push(['C', ax[i], ay[i], bx[i], by[i], x[i + 1], y[i + 1]]);
      return;
    }
    case 'catmullRom': {
      if (m < 3) return lines();
      const alpha = 0.5, eps = 1e-12;
      for (let i = 0; i < m - 1; i++) {
        const p0x = i > 0 ? x[i - 1] : x[i], p0y = i > 0 ? y[i - 1] : y[i];
        const p1x = x[i], p1y = y[i], p2x = x[i + 1], p2y = y[i + 1];
        const p3x = i + 2 < m ? x[i + 2] : p2x, p3y = i + 2 < m ? y[i + 2] : p2y;
        const l01_2a = Math.pow((p1x - p0x) ** 2 + (p1y - p0y) ** 2, alpha), l01_a = Math.sqrt(l01_2a);
        const l12_2a = Math.pow((p2x - p1x) ** 2 + (p2y - p1y) ** 2, alpha), l12_a = Math.sqrt(l12_2a);
        const l23_2a = Math.pow((p3x - p2x) ** 2 + (p3y - p2y) ** 2, alpha), l23_a = Math.sqrt(l23_2a);
        let c1x = p1x, c1y = p1y, c2x = p2x, c2y = p2y;
        if (l01_a > eps) {
          const a = 2 * l01_2a + 3 * l01_a * l12_a + l12_2a, nn = 3 * l01_a * (l01_a + l12_a);
          c1x = (p1x * a - p0x * l12_2a + p2x * l01_2a) / nn; c1y = (p1y * a - p0y * l12_2a + p2y * l01_2a) / nn;
        }
        if (l23_a > eps) {
          const b = 2 * l23_2a + 3 * l23_a * l12_a + l12_2a, mm = 3 * l23_a * (l23_a + l12_a);
          c2x = (p2x * b + p1x * l23_2a - p3x * l12_2a) / mm; c2y = (p2y * b + p1y * l23_2a - p3y * l12_2a) / mm;
        }
        ops.push(['C', c1x, c1y, c2x, c2y, p2x, p2y]);
      }
      return;
    }
  }
}

/**
 * Path operations through points [from, to) of (px, py). Non-finite py breaks the path; `connectNulls` bridges gaps instead.
 */
export function curveOps(px: ArrayLike<number>, py: ArrayLike<number>, curve: CurveType, from = 0, to = px.length, connectNulls = false): PathOp[] {
  const ops: PathOp[] = [];
  let x: number[] = [], y: number[] = [];
  const flush = () => { if (x.length) runOps(x, y, curve, ops); x = []; y = []; };
  for (let i = from; i < to; i++) {
    if (!isFinite(py[i]) || !isFinite(px[i])) { if (!connectNulls) flush(); continue; }
    x.push(px[i]); y.push(py[i]);
  }
  flush();
  return ops;
}

/** Applies path operations to a canvas context (or anything with the same three methods). */
export function applyOps(ctx: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void }, ops: PathOp[], continueFromCurrent = false) {
  let first = true;
  for (const o of ops) {
    if (o[0] === 'M') { if (first && continueFromCurrent) ctx.lineTo(o[1], o[2]); else ctx.moveTo(o[1], o[2]); }
    else if (o[0] === 'L') ctx.lineTo(o[1], o[2]);
    else ctx.bezierCurveTo(o[1], o[2], o[3], o[4], o[5], o[6]);
    first = false;
  }
}

/** Same ops as an SVG path `d` string. */
export function opsToPath(ops: PathOp[]): string {
  const f = (n: number) => +n.toFixed(2);
  return ops.map((o) => (o[0] === 'M' ? `M${f(o[1])},${f(o[2])}` : o[0] === 'L' ? `L${f(o[1])},${f(o[2])}` : `C${f(o[1])},${f(o[2])},${f(o[3])},${f(o[4])},${f(o[5])},${f(o[6])}`)).join('');
}
