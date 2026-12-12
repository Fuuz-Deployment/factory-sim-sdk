/*
 * Scale limits of the shared UI kit: what each component can take, measured by `node tools/scaleLab.cjs` (see LIMITS.md).
 *
 *   recommendedMax  stays under ~16 ms frames while interacting, ~100 ms interaction latency and ~1.5 s to first meaningful paint
 *   hardMax         the largest size that still rendered correct output (degraded) within 10 s; when `hardMaxReached` is false the
 *                   lab never found a failure up to the largest size it tried (so the real ceiling is higher, not unlimited)
 *   behaviorBeyond  what the component does past recommendedMax
 *
 * The numbers live in limits.data.ts (generated); this file holds the meaning (unit, behavior, advice) and the runtime check
 * every component calls: checkScale() warns ONCE per instance in development, calls onLimitExceeded, and hands the component
 * the text of its in-component notice so nothing is truncated or slowed down silently.
 */
import { MEASURED, MEASURED_ON } from './limits.data';
import { LIMIT_META } from './limits.meta';

export { LIMIT_META };

export type LimitUnit = 'points' | 'rows' | 'nodes' | 'events' | 'fields' | 'items' | 'series';
export type LimitBehavior = 'downsamples' | 'windowed' | 'clusters' | 'degrades' | 'refuses';
export type LimitModule = 'charts' | 'tables' | 'components' | 'chat' | 'forms' | 'scheduler';

export interface LimitMeta {
  label: string;
  module: LimitModule;
  unit: LimitUnit;
  behaviorBeyond: LimitBehavior;
  /** Plain explanation of what happens past recommendedMax (shown in the dev warning). */
  notes: string;
  /** Recommended pattern for bigger data. */
  pattern: string;
  /** In-component notice text for `n` (default: derived from behavior). Return '' for none. */
  notice?: (n: number, l: ComponentLimit) => string;
  /** A real defect or design limit found by the lab that is not fixed yet: cause and suggested fix. */
  knownLimit?: string;
  /** The measured frame / latency cost is the same at every size (it fails the frame criteria even with a handful of rows), so size does not decide anything: the recommended max is set to the hard max. Say so in `notes`. */
  sizeIndependent?: boolean;
}

export interface ComponentLimit extends LimitMeta {
  id: string;
  recommendedMax: number;
  hardMax: number;
  /** false = the lab never saw this component fail up to hardMax (the true ceiling is higher). */
  hardMaxReached: boolean;
  measuredOn: string;
}

export const fmtCount = (n: number): string => {
  if (!isFinite(n)) return String(n);
  const a = Math.abs(n);
  const u = (v: number, d: number, suf: string) => v.toFixed(d).replace(/\.0$/, '') + suf;
  if (a >= 1e9) return u(n / 1e9, a >= 1e10 ? 0 : 1, 'B');
  if (a >= 1e6) return u(n / 1e6, a >= 1e7 ? 0 : 1, 'M');
  if (a >= 1e3) { const r = u(n / 1e3, a >= 1e4 ? 0 : 1, 'k'); return /^1000k$/.test(r) ? '1M' : r; } // 999,999 is "1M", not "1000k"
  return String(Math.round(n));
};

/* ------------------------------------------------------------------ registry (meaning); numbers come from limits.data.ts */

/** Adds or replaces meaning for component ids (host components, tests). The kit's own entries live in limits.meta.ts. */
export function defineLimitMeta(m: Record<string, LimitMeta>) { Object.assign(LIMIT_META, m); cache = null; }

let cache: Record<string, ComponentLimit> | null = null;
/** The full registry: meta + measured numbers. Components without a measurement are omitted (checkScale then returns ok). */
export function getLimits(): Record<string, ComponentLimit> {
  if (cache) return cache;
  const out: Record<string, ComponentLimit> = {};
  for (const id of Object.keys(LIMIT_META)) {
    const m = MEASURED[id];
    if (!m) continue;
    out[id] = { ...LIMIT_META[id], id, recommendedMax: m.recommendedMax, hardMax: m.hardMax, hardMaxReached: m.hardMaxReached, measuredOn: m.measuredOn || MEASURED_ON };
  }
  cache = out;
  return out;
}
/** Test hook: drop the memoized registry (after defineLimitMeta in tests). */
export function resetLimitsCache() { cache = null; }

/** Live view for convenience: `LIMITS['tagTrend'].recommendedMax`. Resolved lazily on first access. */
export const LIMITS: Record<string, ComponentLimit> = new Proxy({} as Record<string, ComponentLimit>, {
  get: (_t, k: string) => getLimits()[k],
  has: (_t, k: string) => k in getLimits(),
  ownKeys: () => Object.keys(getLimits()),
  getOwnPropertyDescriptor: (_t, k: string) => (k in getLimits() ? { enumerable: true, configurable: true, value: getLimits()[k] } : undefined),
});

/* ------------------------------------------------------------------ checkScale */

export type ScaleLevel = 'ok' | 'above-recommended' | 'above-hard';
export interface ScaleResult {
  componentId: string; n: number; level: ScaleLevel; unit: LimitUnit | '';
  recommendedMax: number; hardMax: number; behavior: LimitBehavior | '';
  /** Full explanation (dev warning, onLimitExceeded). '' when ok. */
  message: string;
  /** Short in-component notice ('' when ok or when the component has nothing to say). */
  notice: string;
}
export interface CheckScaleOptions {
  /** Called every time n is above recommendedMax and the level changed since this instance last reported (once per instance per level). */
  onLimitExceeded?: (r: ScaleResult) => void;
  /** Identity of the component instance (a ref object); the dev warning is emitted once per instance. Without it, once per component id. */
  instance?: object;
  /** false = never console.warn (still returns the result and calls onLimitExceeded). */
  warn?: boolean;
}

const OK = (id: string, n: number): ScaleResult => ({ componentId: id, n, level: 'ok', unit: '', recommendedMax: Infinity, hardMax: Infinity, behavior: '', message: '', notice: '' });
const warned = new WeakMap<object, Set<string>>();
const warnedById = new Set<string>();
export function resetScaleWarnings() { warnedById.clear(); }

declare const process: { env?: { NODE_ENV?: string } } | undefined;
/** Development build? Bundlers replace the literal `process.env.NODE_ENV`; without a bundler define it is read at runtime, and when neither exists (a bare sandbox) the global flag __FUUZ_DEV__ decides (default: no warnings). */
function isDev(): boolean {
  try { return process!.env!.NODE_ENV !== 'production'; } catch { /* process is not defined */ }
  return !!(globalThis as any).__FUUZ_DEV__;
}

export function scaleMessage(l: ComponentLimit, n: number, level: ScaleLevel): string {
  const u = l.unit;
  const head = level === 'above-hard'
    ? `${l.label}: ${fmtCount(n)} ${u} is above the tested maximum of ${fmtCount(l.hardMax)}${l.hardMaxReached ? '' : ' (no failure was found up to that size, but nothing larger was measured)'}.`
    : `${l.label}: ${fmtCount(n)} ${u} is above the recommended ${fmtCount(l.recommendedMax)} ${u} (measured: smooth interaction up to that size).`;
  return `${head} ${l.notes} ${l.pattern} See LIMITS.md.`;
}
export function defaultNotice(l: ComponentLimit, n: number, level: ScaleLevel): string {
  if (l.notice) return l.notice(n, l);
  const c = fmtCount(n);
  switch (l.behaviorBeyond) {
    case 'downsamples': return `${c} ${l.unit} shown downsampled`;
    case 'windowed': return `${c} ${l.unit}, only the visible window is rendered`;
    case 'clusters': return `${c} ${l.unit} shown grouped; zoom in for detail`;
    case 'refuses': return level === 'above-hard' ? `${c} ${l.unit} is more than this component can show; aggregate on the server` : `${c} ${l.unit} is near this component's limit`;
    default: return `${c} ${l.unit}: this view may be slow; aggregate or page the data`;
  }
}

/**
 * Compares n with the component's measured limits. Returns the level and the texts to show; in development emits ONE
 * console.warn per instance (per level crossed) and always calls opts.onLimitExceeded. Safe to call every render.
 */
export function checkScale(componentId: string, n: number, opts: CheckScaleOptions = {}): ScaleResult {
  const l = getLimits()[componentId];
  if (!l || !(n > l.recommendedMax)) return OK(componentId, n);
  const level: ScaleLevel = n > l.hardMax ? 'above-hard' : 'above-recommended';
  const message = scaleMessage(l, n, level);
  const res: ScaleResult = { componentId, n, level, unit: l.unit, recommendedMax: l.recommendedMax, hardMax: l.hardMax, behavior: l.behaviorBeyond, message, notice: defaultNotice(l, n, level) };
  const key = componentId + ':' + level;
  let fresh: boolean;
  if (opts.instance) {
    let set = warned.get(opts.instance);
    if (!set) { set = new Set(); warned.set(opts.instance, set); }
    fresh = !set.has(key); if (fresh) set.add(key);
  } else { fresh = !warnedById.has(key); if (fresh) warnedById.add(key); }
  if (fresh) {
    if (opts.warn !== false && isDev() && typeof console !== 'undefined') console.warn('[fuuz-ui scale] ' + message);
    try { opts.onLimitExceeded?.(res); } catch { /* a host callback must not break rendering */ }
  }
  return res;
}
