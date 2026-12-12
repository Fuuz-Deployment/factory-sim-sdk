/*
 * Scales and tick generation for the shared chart library. Pure functions, no DOM, no React.
 * Every scale maps a domain value to a pixel position and back (invert), and can produce ticks.
 */
import { contrastOfLuminance, relativeLuminance } from '../colorMath';

export interface Scale<D = number> {
  kind: 'linear' | 'log' | 'time' | 'band' | 'point' | 'sqrt' | 'pow' | 'symlog' | 'utc';
  domain: D[];
  range: [number, number];
  (v: D): number;
  invert?: (px: number) => D;
  ticks: (count?: number) => D[];
  /** Width of one band (band scales) or 0. */
  bandwidth: number;
  copy: () => Scale<D>;
}

/* ---------------------------------------------------------------- nice numbers */

/** "Nice" tick step (1, 2, 5 x 10^n) covering [min,max] in about `count` steps. */
export function tickStep(min: number, max: number, count: number): number {
  const span = Math.abs(max - min);
  if (!(span > 0) || !(count > 0)) return 0;
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const err = raw / pow;
  const mult = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  return mult * pow;
}

export function linearTicks(min: number, max: number, count = 6): number[] {
  if (!isFinite(min) || !isFinite(max)) return [];
  if (min === max) return [min];
  const rev = min > max;
  const lo = rev ? max : min;
  const hi = rev ? min : max;
  const step = tickStep(lo, hi, count);
  if (!step) return [lo];
  const start = Math.ceil(lo / step - 1e-9) * step;
  const out: number[] = [];
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  for (let v = start, i = 0; v <= hi + step * 1e-9 && i < 1000; v += step, i++) out.push(+v.toFixed(Math.min(decimals, 12)));
  return rev ? out.reverse() : out;
}

/** Expands [min,max] outward to tick boundaries. */
export function niceDomain(min: number, max: number, count = 6): [number, number] {
  if (!isFinite(min) || !isFinite(max)) return [isFinite(min) ? min : 0, isFinite(max) ? max : isFinite(min) ? min + 1 : 1];
  if (min === max) {
    if (min === 0) return [0, 1];
    const pad = Math.abs(min) * 0.1;
    return [min - pad, max + pad];
  }
  const step = tickStep(min, max, count);
  if (!step) return [min, max];
  return [Math.floor(min / step + 1e-9) * step, Math.ceil(max / step - 1e-9) * step];
}

/* ---------------------------------------------------------------- continuous scales */

function continuous(
  kind: 'linear' | 'log' | 'time' | 'sqrt' | 'pow' | 'symlog' | 'utc',
  domain: [number, number],
  range: [number, number],
  fwd: (v: number) => number,
  inv: (t: number) => number,
  tickFn: (count: number) => number[],
): Scale<number> {
  const d0 = fwd(domain[0]);
  const d1 = fwd(domain[1]);
  const span = d1 - d0 || 1;
  const f = ((v: number) => range[0] + ((fwd(v) - d0) / span) * (range[1] - range[0])) as Scale<number>;
  f.kind = kind;
  f.domain = domain;
  f.range = range;
  f.bandwidth = 0;
  f.invert = (px: number) => inv(d0 + ((px - range[0]) / (range[1] - range[0] || 1)) * span);
  f.ticks = (count = 6) => tickFn(count);
  f.copy = () => continuous(kind, [...domain] as [number, number], [...range] as [number, number], fwd, inv, tickFn);
  return f;
}

export function scaleLinear(domain: [number, number], range: [number, number]): Scale<number> {
  return continuous('linear', domain, range, (v) => v, (t) => t, (c) => linearTicks(domain[0], domain[1], c));
}

export function scaleSqrt(domain: [number, number], range: [number, number]): Scale<number> {
  return continuous('sqrt', domain, range, (v) => Math.sqrt(Math.max(0, v)), (t) => t * t, (c) => linearTicks(domain[0], domain[1], c));
}

export function scaleLog(domain: [number, number], range: [number, number], base = 10): Scale<number> {
  // non-positive lower bound: anchor six decades under the upper bound rather than at 5e-324 (which spans ~324 decades and flattens the data)
  const lo = domain[0] > 0 ? domain[0] : domain[1] > 0 ? Math.max(domain[1] * 1e-6, Number.MIN_VALUE) : Number.MIN_VALUE;
  const hi = Math.max(domain[1], lo * base);
  const lb = Math.log(base);
  return continuous('log', [lo, hi], range, (v) => Math.log(Math.max(v, Number.MIN_VALUE)) / lb, (t) => Math.pow(base, t), (c) => {
    const a = Math.floor(Math.log(lo) / lb);
    const b = Math.ceil(Math.log(hi) / lb);
    const out: number[] = [];
    const decades = b - a;
    const cap = Math.max(4, 3 * c);
    // multiples per decade: all (1..9), then 1-2-5, then decades only, then every n-th decade, so the count stays near the request
    const mult = decades * (base - 1) <= cap ? Array.from({ length: base - 1 }, (_, i) => i + 1) : decades * 3 <= cap && base === 10 ? [1, 2, 5] : [1];
    const stride = mult.length === 1 ? Math.max(1, Math.ceil((decades + 1) / cap)) : 1;
    for (let e = a; e <= b; e += stride) {
      const p = Math.pow(base, e);
      for (const m of mult) { const v = m * p; if (v >= lo && v <= hi) out.push(v); }
    }
    if (out.length < 2) { for (const e of [a, b]) { const v = Math.pow(base, e); if (!out.includes(v)) out.push(v); } out.sort((x, y) => x - y); }
    return out;
  });
}

/* ---------------------------------------------------------------- time scale */

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR;
const STEPS: [number, string][] = [
  [1, 'ms'], [2, 'ms'], [5, 'ms'], [10, 'ms'], [20, 'ms'], [50, 'ms'], [100, 'ms'], [200, 'ms'], [500, 'ms'],
  [SEC, 's'], [5 * SEC, 's'], [15 * SEC, 's'], [30 * SEC, 's'],
  [MIN, 'm'], [5 * MIN, 'm'], [15 * MIN, 'm'], [30 * MIN, 'm'],
  [HOUR, 'h'], [3 * HOUR, 'h'], [6 * HOUR, 'h'], [12 * HOUR, 'h'],
  [DAY, 'd'], [2 * DAY, 'd'], [7 * DAY, 'w'],
  [30 * DAY, 'M'], [91 * DAY, 'M'], [365 * DAY, 'y'],
];

/** Ticks on natural boundaries (local time) for [t0,t1] epoch-ms. */
export function timeTicks(t0: number, t1: number, count = 6, utc = false): number[] {
  const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
  const target = (hi - lo) / Math.max(1, count);
  let pick = STEPS[STEPS.length - 1];
  for (const s of STEPS) if (s[0] >= target) { pick = s; break; }
  const [step, unit] = pick;
  const out: number[] = [];
  const d = new Date(lo);
  const mk = (y: number, m: number, day = 1) => (utc ? Date.UTC(y, m, day) : new Date(y, m, day).getTime());
  const gY = () => (utc ? d.getUTCFullYear() : d.getFullYear()), gM = () => (utc ? d.getUTCMonth() : d.getMonth()), gD = () => (utc ? d.getUTCDate() : d.getDate());
  if (unit === 'y' || unit === 'M') {
    const months = unit === 'y' ? 12 * Math.max(1, Math.round(target / (365 * DAY))) : step === 91 * DAY ? 3 : 1;
    let y = gY(), m = unit === 'y' ? 0 : Math.floor(gM() / months) * months;
    for (let i = 0; i < 400; i++) {
      const t = mk(y, m, 1);
      if (t > hi) break;
      if (t >= lo) out.push(t);
      m += months;
      while (m >= 12) { m -= 12; y += 1; }
    }
    return out;
  }
  if (unit === 'd' || unit === 'w') {
    let v = mk(gY(), gM(), gD());
    if (unit === 'w') { const wd = utc ? new Date(v).getUTCDay() : new Date(v).getDay(); v = mk(gY(), gM(), gD() - ((wd + 6) % 7)); }
    const days = Math.round(step / DAY);
    for (let i = 0; i < 400; i++) {
      if (v > hi) break;
      if (v >= lo) out.push(v);
      const n = new Date(v);
      v = utc ? Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + days) : new Date(n.getFullYear(), n.getMonth(), n.getDate() + days).getTime();
    }
    return out;
  }
  // minutes and hours step through LOCAL wall-clock time (day by day), so 6h ticks stay on 00/06/12/18 across DST changes (also 30-minute DST zones)
  if (!utc && step >= MIN) {
    const ds = new Date(lo); ds.setHours(0, 0, 0, 0);
    const y = ds.getFullYear(), mo = ds.getMonth(), dd = ds.getDate();
    for (let day = 0; day < 4000; day++) {
      if (new Date(y, mo, dd + day).getTime() > hi) break;
      for (let k = 0; k * step < DAY; k++) {
        const t = new Date(y, mo, dd + day, 0, 0, 0, k * step).getTime();
        if (t > hi) return out;
        { const w = new Date(t); if ((w.getHours() * 60 + w.getMinutes()) * MIN !== k * step) { if (new Date(y, mo, dd + day + 1).getTime() > t) continue; } } // skip wall-clock times a DST gap shifted (Lord Howe 02:00 -> 02:30); the fall-back repeat is kept
        if (t >= lo && (!out.length || t > out[out.length - 1])) out.push(t);
        if (out.length >= 1000) return out;
      }
    }
    return out;
  }
  // s / ms (and UTC): fixed steps aligned to the offset at the range start.
  const off = utc ? 0 : d.getTimezoneOffset() * MIN;
  const start = Math.ceil((lo - off) / step) * step + off;
  for (let v = start, i = 0; v <= hi && i < 1000; v += step, i++) out.push(v);
  return out;
}

export function scaleTime(domain: [number, number], range: [number, number]): Scale<number> {
  const s = continuous('time', domain, range, (v) => v, (t) => t, (c) => timeTicks(domain[0], domain[1], c));
  return s;
}

export function scaleUtc(domain: [number, number], range: [number, number]): Scale<number> {
  return continuous('utc', domain, range, (v) => v, (t) => t, (c) => timeTicks(domain[0], domain[1], c, true));
}

/** Power scale (exponent 1 = linear). Negative inputs keep their sign. */
export function scalePow(domain: [number, number], range: [number, number], exponent = 2): Scale<number> {
  const e = exponent || 1;
  return continuous('pow', domain, range, (v) => Math.sign(v) * Math.pow(Math.abs(v), e), (t) => Math.sign(t) * Math.pow(Math.abs(t), 1 / e), (c) => linearTicks(domain[0], domain[1], c));
}

/** Symmetric log: linear within +-constant, logarithmic beyond. Handles zero and negatives. */
export function scaleSymlog(domain: [number, number], range: [number, number], constant = 1): Scale<number> {
  const k = constant > 0 ? constant : 1;
  const s = continuous('symlog', domain, range, (v) => Math.sign(v) * Math.log1p(Math.abs(v) / k), (t) => Math.sign(t) * k * Math.expm1(Math.abs(t)), () => []);
  s.ticks = () => {
    const lo = Math.min(...domain), hi = Math.max(...domain); // small-fixed: 2-tuple
    const out: number[] = [];
    const push = (v: number) => { if (v >= lo && v <= hi && !out.includes(v)) out.push(v); };
    push(0);
    for (let e = 0; e < 15; e++) { const p = k * Math.pow(10, e); if (p > Math.max(Math.abs(lo), Math.abs(hi)) * 1.0001) break; push(p); push(-p); }
    return out.sort((a, b) => a - b);
  };
  return s;
}

/** Compact tick label for a time axis given the visible span. `utc` formats in UTC (use with scaleUtc). */
export function timeFormat(spanMs: number, utc = false): (t: number) => string {
  const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const P = (t: number) => { const d = new Date(t); return utc ? { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() } : { y: d.getFullYear(), mo: d.getMonth(), d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() }; };
  if (spanMs <= 2000) return (t) => { const d = new Date(t); const ms = utc ? d.getUTCMilliseconds() : d.getMilliseconds(); const q = P(t); return `${p2(q.h)}:${p2(q.mi)}:${p2(q.s)}.${String(ms).padStart(3, '0')}`; };
  if (spanMs <= 2 * MIN) return (t) => { const d = P(t); return `${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}`; };
  if (spanMs <= DAY) return (t) => { const d = P(t); return d.h === 0 && d.mi === 0 ? `${mon[d.mo]} ${d.d}` : `${p2(d.h)}:${p2(d.mi)}`; };
  // beyond one day the same clock time recurs, so sub-day ticks carry their date ("Jun 2 12:00"); ticks at midnight show the date alone
  if (spanMs <= 6 * DAY) return (t) => { const d = P(t); return d.h === 0 && d.mi === 0 ? `${mon[d.mo]} ${d.d}` : `${mon[d.mo]} ${d.d} ${p2(d.h)}:${p2(d.mi)}`; };
  if (spanMs <= 120 * DAY) return (t) => { const d = P(t); return `${mon[d.mo]} ${d.d}`; };
  if (spanMs <= 3 * 365 * DAY) return (t) => { const d = P(t); return d.mo === 0 ? String(d.y) : `${mon[d.mo]} ${String(d.y).slice(2)}`; };
  return (t) => String(P(t).y);
}

/** Formatter for a concrete set of time ticks: the span-based default when it yields unique labels, otherwise the next more specific
 *  format (date, seconds, year, milliseconds ...) that does. Adjacent or repeated labels never occur ("06:00 06:00"). */
export function timeTickFormat(ticks: number[], spanMs: number, utc = false): (t: number) => string {
  const base = timeFormat(spanMs, utc);
  const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const P = (t: number) => { const d = new Date(t); return utc ? { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds() } : { y: d.getFullYear(), mo: d.getMonth(), d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds() }; };
  const cands: ((t: number) => string)[] = [
    base,
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${String(d.y).slice(2)}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d} ${d.y}`; },
    (t) => { const d = P(t); return `${p2(d.h)}:${p2(d.mi)}`; },
    (t) => { const d = P(t); return `${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d} ${p2(d.h)}:${p2(d.mi)}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d} ${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d} ${d.y} ${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}`; },
    (t) => { const d = P(t); return `${mon[d.mo]} ${d.d} ${d.y} ${p2(d.h)}:${p2(d.mi)}:${p2(d.s)}.${String(d.ms).padStart(3, '0')}`; },
  ];
  if (ticks.length < 2) return base;
  for (const f of cands) { const labs = ticks.map(f); if (new Set(labs).size === labs.length) return f; }
  return cands[cands.length - 1];
}

/* ---------------------------------------------------------------- categorical scales */

function banded(kind: 'band' | 'point', domain: string[], range: [number, number], padInner: number, padOuter: number): Scale<string> {
  const n = domain.length;
  const [r0, r1] = range;
  const total = r1 - r0;
  let step: number, bw: number, start: number;
  if (kind === 'band') {
    step = total / Math.max(1, n - padInner + padOuter * 2);
    bw = step * (1 - padInner);
    start = r0 + (total - step * (n - padInner)) / 2;
  } else {
    step = n > 1 ? total / (n - 1 + padOuter * 2) : 0;
    bw = 0;
    start = r0 + (n > 1 ? step * padOuter : total / 2);
  }
  const index = new Map<string, number>();
  domain.forEach((d, i) => { if (!index.has(d)) index.set(d, i); });
  const f = ((v: string) => {
    const i = index.get(v);
    return i === undefined ? NaN : start + step * i;
  }) as Scale<string>;
  f.kind = kind;
  f.domain = domain;
  f.range = range;
  f.bandwidth = bw;
  f.ticks = () => domain.slice();
  f.invert = (px: number) => domain[Math.max(0, Math.min(n - 1, Math.round((px - start - bw / 2) / (step || 1))))];
  f.copy = () => banded(kind, domain.slice(), [...range] as [number, number], padInner, padOuter);
  return f;
}

export const scaleBand = (domain: string[], range: [number, number], padInner = 0.2, padOuter = 0.1) => banded('band', domain, range, padInner, padOuter);
export const scalePoint = (domain: string[], range: [number, number], padOuter = 0.5) => banded('point', domain, range, 0, padOuter);

/* ---------------------------------------------------------------- color scales */

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], lime: [0, 255, 0], blue: [0, 0, 255], yellow: [255, 255, 0], cyan: [0, 255, 255], aqua: [0, 255, 255],
  magenta: [255, 0, 255], fuchsia: [255, 0, 255], orange: [255, 165, 0], purple: [128, 0, 128], pink: [255, 192, 203], brown: [165, 42, 42], gray: [128, 128, 128], grey: [128, 128, 128],
  silver: [192, 192, 192], navy: [0, 0, 128], teal: [0, 128, 128], maroon: [128, 0, 0], olive: [128, 128, 0], gold: [255, 215, 0], indigo: [75, 0, 130], violet: [238, 130, 238],
  crimson: [220, 20, 60], coral: [255, 127, 80], salmon: [250, 128, 114], tomato: [255, 99, 71], khaki: [240, 230, 140], turquoise: [64, 224, 208], lightgray: [211, 211, 211], lightgrey: [211, 211, 211],
  darkgray: [169, 169, 169], darkgrey: [169, 169, 169], steelblue: [70, 130, 180], skyblue: [135, 206, 235], slategray: [112, 128, 144], slategrey: [112, 128, 144],
};

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = (((h % 360) + 360) % 360) / 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + hh * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** Parses #rgb[a], #rrggbb[aa], rgb()/rgba() (commas or spaces, percent channels and alpha), hsl()/hsla() and common CSS names. Returns null when unparseable. */
export function parseColor(c: string): [number, number, number, number] | null {
  const s = (c || '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  const num = (t: string, pctScale = 1): number => (t.endsWith('%') ? (parseFloat(t) / 100) * pctScale : parseFloat(t));
  m = /^(rgba?|hsla?)\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[2].split(/[ ,/]+/).filter(Boolean);
    if (p.length < 3) return null;
    const alpha = p.length > 3 ? Math.max(0, Math.min(1, num(p[3]))) : 1;
    if (m[1].startsWith('rgb')) {
      const rgb = [num(p[0], 255), num(p[1], 255), num(p[2], 255)];
      if (rgb.some((v) => !isFinite(v)) || !isFinite(alpha)) return null;
      return [rgb[0], rgb[1], rgb[2], alpha];
    }
    const h = parseFloat(p[0]), sat = num(p[1]), lig = num(p[2]);
    if (![h, sat, lig, alpha].every(isFinite)) return null;
    const [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, sat > 1 ? sat / 100 : sat)), Math.max(0, Math.min(1, lig > 1 ? lig / 100 : lig)));
    return [r, g, b, alpha];
  }
  if (s === 'transparent') return [0, 0, 0, 0];
  const n = NAMED[s];
  return n ? [n[0], n[1], n[2], 1] : null;
}

export function mixColor(a: string, b: string, t: number): string {
  const A = parseColor(a), B = parseColor(b);
  if (!A || !B) return t < 0.5 ? a : b;
  const k = Math.max(0, Math.min(1, t));
  const c = A.map((v, i) => v + (B[i] - v) * k);
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${+c[3].toFixed(3)})`;
}

/** Piecewise-linear gradient through `stops` (evenly spaced), t in [0,1]. */
export function colorRamp(stops: string[]): (t: number) => string {
  return (t: number) => {
    if (!stops.length) return '#000';
    if (stops.length === 1) return stops[0];
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    return mixColor(stops[i], stops[i + 1], x - i);
  };
}

/** Readable text colour (dark/light) on a filled background. */
export function inkOn(bg: string, dark = '#141414', light = '#ffffff'): string {
  const c = parseColor(bg);
  if (!c) return dark;
  const lum = relativeLuminance;
  const L = lum(c[0], c[1], c[2]);
  const D = parseColor(dark), W = parseColor(light);
  const ld = D ? lum(D[0], D[1], D[2]) : 0.007, lw = W ? lum(W[0], W[1], W[2]) : 1;
  const cr = contrastOfLuminance;
  return cr(L, ld) >= cr(L, lw) ? dark : light;
}

/** Same function as geometry.ts clamp (one copy in charts/); re-exported here for the charts that import it from ./scale. */
export { clamp } from './geometry';
