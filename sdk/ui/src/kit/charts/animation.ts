/*
 * animation: the shared chart animation core (no dependencies).
 *
 *  Pure part (unit tested): easing presets, stagger, reduced-motion / size guards (resolveAnimation), keyed matching of old and new
 *  points (buildMorph: update / enter / exit), morph sampling, an interruptible Tweener.
 *  React part: ChartAnimationProvider (global defaults), useAnimationConfig, useMorphProgress (restart-on-change progress clock that
 *  can be interrupted mid flight), useTweenedNumber, useTweenedArray, useFrameLoop.
 *
 * Contract for chart authors:
 *   const anim = useMorphProgress(signature, props.animate, pointCount);   // signature changes when the DATA changes
 *   anim.t          eased progress 0..1 (1 when idle or disabled)
 *   anim.animating  true while the loop runs (draw from morphed values only then)
 *   anim.stagger(i, n)  per-item eased progress when a stagger is configured
 * Animation is OFF when the user prefers reduced motion, when `animate === false`, when the global provider disables it, or when the
 * chart has more than `maxPoints` points (default 5000: tweening 100k points per frame costs more than it shows).
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/* ---------------------------------------------------------------- easing */

export type EasingName = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeOutBack' | 'easeOutElastic' | 'spring';
export type EasingFn = (t: number) => number;

const c1 = 1.70158, c3 = c1 + 1;
export const EASINGS: Record<EasingName, EasingFn> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - Math.pow(1 - t, 3),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2),
  easeOutElastic: (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin(((t * 10 - 0.75) * (2 * Math.PI)) / 3) + 1),
  /** Damped spring: fast start, soft overshoot, settles exactly at 1. */
  spring: (t) => { const f = (x: number) => 1 - Math.exp(-6 * x) * Math.cos(10 * x); return f(t) - t * (f(1) - 1); },
};
export const EASING_NAMES = Object.keys(EASINGS) as EasingName[];

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Applies a named or custom easing to t (clamped to 0..1 first; the result may overshoot for back / elastic / spring). */
export function ease(e: EasingName | EasingFn | undefined, t: number): number {
  const x = clamp01(t);
  if (typeof e === 'function') return e(x);
  return (EASINGS[e || 'easeOut'] || EASINGS.easeOut)(x);
}

/* ---------------------------------------------------------------- config */

export interface AnimationConfig {
  /** Master switch. */
  enabled?: boolean;
  /** Milliseconds for one item (default 450). */
  duration?: number;
  easing?: EasingName | EasingFn;
  /** Extra delay per item index in ms (0 = all items move together). The total stagger is capped at `maxStagger`. */
  stagger?: number;
  maxStagger?: number;
  /** Charts with more points than this do not animate (default 5000). */
  maxPoints?: number;
  /** Initial delay in ms. */
  delay?: number;
}

export interface ResolvedAnimation { duration: number; easing: EasingName | EasingFn; stagger: number; maxStagger: number; delay: number; maxPoints: number; }

export const DEFAULT_ANIMATION: ResolvedAnimation = { duration: 450, easing: 'easeOut', stagger: 0, maxStagger: 400, delay: 0, maxPoints: 5000 };

export function prefersReducedMotion(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/**
 * Merges a chart's `animate` prop (boolean or config) over the global defaults and applies the guards.
 * Returns null when the chart must not animate (disabled, reduced motion, or too many points).
 */
export function resolveAnimation(local: boolean | AnimationConfig | undefined, global: AnimationConfig | undefined, points: number, reduced = prefersReducedMotion()): ResolvedAnimation | null {
  if (reduced) return null;
  if (local === false) return null;
  const l: AnimationConfig = typeof local === 'object' ? local : {};
  const g = global || {};
  if (l.enabled === false || (g.enabled === false && l.enabled !== true && local !== true)) return null;
  const r: ResolvedAnimation = {
    duration: Math.max(0, l.duration ?? g.duration ?? DEFAULT_ANIMATION.duration),
    easing: l.easing ?? g.easing ?? DEFAULT_ANIMATION.easing,
    stagger: Math.max(0, l.stagger ?? g.stagger ?? DEFAULT_ANIMATION.stagger),
    maxStagger: Math.max(0, l.maxStagger ?? g.maxStagger ?? DEFAULT_ANIMATION.maxStagger),
    delay: Math.max(0, l.delay ?? g.delay ?? DEFAULT_ANIMATION.delay),
    maxPoints: Math.max(1, l.maxPoints ?? g.maxPoints ?? DEFAULT_ANIMATION.maxPoints),
  };
  if (points > r.maxPoints || r.duration <= 0) return null;
  return r;
}

/** Eased progress of item i of n at overall elapsed ms `elapsed`, with a per-item stagger (total capped at maxStagger). */
export function itemProgress(elapsed: number, i: number, n: number, a: Pick<ResolvedAnimation, 'duration' | 'easing' | 'stagger' | 'maxStagger' | 'delay'>): number {
  const total = n > 1 ? Math.min(a.maxStagger, a.stagger * (n - 1)) : 0;
  const per = n > 1 ? total / (n - 1) : 0;
  return ease(a.easing, (elapsed - a.delay - per * i) / a.duration);
}

/** Total wall time of the animation including the stagger tail. */
export function totalDuration(n: number, a: Pick<ResolvedAnimation, 'duration' | 'stagger' | 'maxStagger' | 'delay'>): number {
  return a.delay + a.duration + (n > 1 ? Math.min(a.maxStagger, a.stagger * (n - 1)) : 0);
}

/* ---------------------------------------------------------------- keyed morph */

export type Key = number | string;

export interface Morph {
  keys: Key[];
  /** Value before / after for every merged item. For enters `from` is NaN (resolved at sampling), for exits `to` is NaN. */
  from: Float64Array;
  to: Float64Array;
  /** 0 = update (in both), 1 = enter (new only), 2 = exit (old only). */
  kind: Uint8Array;
}

/**
 * Matches old and new points by key. Numeric keys merge in ascending order (so lines keep a valid x order); string keys keep the
 * new order with exits placed right after their old predecessor.
 */
export function buildMorph(oldKeys: ArrayLike<Key>, oldVals: ArrayLike<number>, newKeys: ArrayLike<Key>, newVals: ArrayLike<number>): Morph {
  const oi = new Map<Key, number>();
  for (let i = 0; i < oldKeys.length; i++) oi.set(oldKeys[i], i);
  const ni = new Map<Key, number>();
  for (let i = 0; i < newKeys.length; i++) ni.set(newKeys[i], i);
  const keys: Key[] = [];
  const oIdx: number[] = [], nIdx: number[] = [];
  const numeric = (oldKeys.length === 0 || typeof oldKeys[0] === 'number') && (newKeys.length === 0 || typeof newKeys[0] === 'number');
  if (numeric) {
    // linear merge of two ascending key lists (duplicate keys stay in place)
    let a = 0, b = 0;
    // (the i-th duplicate of a key on one side pairs with the i-th duplicate on the other, so repeated timestamps keep their own values)
    while (a < oldKeys.length || b < newKeys.length) {
      if (b >= newKeys.length) { keys.push(oldKeys[a]); oIdx.push(a++); nIdx.push(-1); }
      else if (a >= oldKeys.length) { keys.push(newKeys[b]); oIdx.push(-1); nIdx.push(b++); }
      else if (oldKeys[a] === newKeys[b]) { keys.push(newKeys[b]); oIdx.push(a++); nIdx.push(b++); }
      else if ((oldKeys[a] as number) < (newKeys[b] as number)) { keys.push(oldKeys[a]); oIdx.push(a++); nIdx.push(-1); }
      else { keys.push(newKeys[b]); oIdx.push(-1); nIdx.push(b++); }
    }
  } else {
    const placedOld = new Set<Key>();
    let ptr = 0;
    for (let i = 0; i < newKeys.length; i++) {
      const k = newKeys[i];
      keys.push(k);
      if (oi.has(k)) {
        const at = oi.get(k)!;
        // exits that sat between the previous matched old index and this one stay before it
        for (; ptr < at; ptr++) { const ok = oldKeys[ptr]; if (!ni.has(ok) && !placedOld.has(ok)) { placedOld.add(ok); keys.splice(keys.length - 1, 0, ok); } }
        ptr = Math.max(ptr, at + 1);
      }
    }
    for (; ptr < oldKeys.length; ptr++) { const ok = oldKeys[ptr]; if (!ni.has(ok) && !placedOld.has(ok)) { placedOld.add(ok); keys.push(ok); } }
  }
  const n = keys.length;
  const from = new Float64Array(n), to = new Float64Array(n), kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = numeric ? (oIdx[i] >= 0 ? oIdx[i] : undefined) : oi.get(keys[i]), nw = numeric ? (nIdx[i] >= 0 ? nIdx[i] : undefined) : ni.get(keys[i]);
    if (o !== undefined && nw !== undefined) { from[i] = oldVals[o]; to[i] = newVals[nw]; kind[i] = 0; }
    else if (nw !== undefined) { from[i] = NaN; to[i] = newVals[nw]; kind[i] = 1; }
    else { from[i] = oldVals[o!]; to[i] = NaN; kind[i] = 2; }
  }
  return { keys, from, to, kind };
}

export interface MorphSample { vals: Float64Array; alpha: Float64Array; }

/**
 * Values at progress `t` (already eased, may overshoot). Updates interpolate; enters start from `enterFrom`
 * ('neighbor' = the nearest surviving neighbour's value, 'baseline' = `baseline`) with alpha 0 -> 1; exits move toward the same
 * reference with alpha 1 -> 0. A missing (NaN) endpoint on an update stays NaN (gap) until t reaches 1 for the other side.
 */
export function sampleMorph(m: Morph, t: number, enterFrom: 'neighbor' | 'baseline' = 'neighbor', baseline = 0, itemT?: (i: number, n: number) => number): MorphSample {
  const n = m.keys.length;
  const vals = new Float64Array(n), alpha = new Float64Array(n);
  // pass 1: points that exist on both sides interpolate
  for (let i = 0; i < n; i++) {
    if (m.kind[i] !== 0) continue;
    const tt = itemT ? itemT(i, n) : t;
    const a = m.from[i], b = m.to[i];
    vals[i] = isFinite(a) && isFinite(b) ? lerp(a, b, tt) : tt >= 1 ? b : a;
    alpha[i] = 1;
  }
  // pass 2: entering / exiting points grow from / retract to the (already interpolated) nearest surviving neighbour
  const nearest = (i: number): number => {
    for (let d = 1; d < n; d++) {
      const p = i - d, q = i + d;
      if (p >= 0 && m.kind[p] === 0 && isFinite(vals[p])) return vals[p];
      if (q < n && m.kind[q] === 0 && isFinite(vals[q])) return vals[q];
      if (p < 0 && q >= n) break;
    }
    return NaN;
  };
  for (let i = 0; i < n; i++) {
    const k = m.kind[i];
    if (k === 0) continue;
    const tt = itemT ? itemT(i, n) : t;
    let ref = baseline;
    if (enterFrom === 'neighbor') { const r = nearest(i); if (isFinite(r)) ref = r; }
    if (k === 1) { vals[i] = lerp(ref, m.to[i], tt); alpha[i] = clamp01(tt); }
    else { vals[i] = lerp(m.from[i], ref, tt); alpha[i] = clamp01(1 - tt); }
  }
  return { vals, alpha };
}

/* ---------------------------------------------------------------- interruptible tween */

/**
 * Tweens a numeric array toward a target. set() can be called at any time: the new tween starts from the value currently shown
 * (not from the previous target), so rapid data updates never jump. Length changes resize from the current values (new slots start at
 * their target).
 */
export class Tweener {
  private from: Float64Array = new Float64Array(0);
  private to: Float64Array = new Float64Array(0);
  private t0 = 0;
  private dur = 0;
  private easing: EasingName | EasingFn = 'easeOut';
  constructor(initial: ArrayLike<number> = []) { this.to = Float64Array.from(initial as ArrayLike<number>); this.from = this.to.slice(); }
  /** Current values at time `now` (ms). */
  value(now: number): Float64Array {
    const n = this.to.length;
    const out = new Float64Array(n);
    const t = this.dur > 0 ? ease(this.easing, (now - this.t0) / this.dur) : 1;
    for (let i = 0; i < n; i++) { const a = i < this.from.length ? this.from[i] : this.to[i]; const b = this.to[i]; out[i] = isFinite(a) && isFinite(b) ? lerp(a, b, t) : t >= 1 ? b : a; }
    return out;
  }
  active(now: number): boolean { return this.dur > 0 && now - this.t0 < this.dur; }
  set(target: ArrayLike<number>, now: number, duration: number, easing: EasingName | EasingFn = 'easeOut') {
    const cur = this.value(now);
    this.from = cur; this.to = Float64Array.from(target as ArrayLike<number>); this.t0 = now; this.dur = Math.max(0, duration); this.easing = easing;
  }
  /** Jumps to a value without animating. */
  snap(target: ArrayLike<number>) { this.to = Float64Array.from(target as ArrayLike<number>); this.from = this.to.slice(); this.dur = 0; }
}

/** True when two resolved configs are field-for-field equal (easing functions compare by identity). */
export function sameAnimation(a: ResolvedAnimation | null, b: ResolvedAnimation | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.duration === b.duration && a.easing === b.easing && a.stagger === b.stagger && a.maxStagger === b.maxStagger && a.delay === b.delay && a.maxPoints === b.maxPoints;
}

/* ---------------------------------------------------------------- React */

const AnimCtx = createContext<AnimationConfig | undefined>(undefined);

/** Global animation defaults for every chart below (duration, easing, stagger, size guard, master switch). */
export function ChartAnimationProvider({ config, children }: { config: AnimationConfig; children?: ReactNode }) {
  return createElement(AnimCtx.Provider, { value: config }, children);
}

export const useAnimationConfig = (): AnimationConfig | undefined => useContext(AnimCtx);

/** Resolves the animation config every render but keeps the SAME object while its fields are unchanged (inline `{ duration }` props must not restart animations). */
export function useResolvedAnimation(local: boolean | AnimationConfig | undefined, points: number): ResolvedAnimation | null {
  const global = useAnimationConfig();
  const next = resolveAnimation(local, global, points);
  const ref = useRef<ResolvedAnimation | null>(next);
  if (!sameAnimation(ref.current, next)) ref.current = next;
  return ref.current;
}

/** Runs `cb(elapsedMs)` every frame while `active`; stops itself when cb returns false. */
export function useFrameLoop(active: boolean, cb: (elapsed: number) => boolean | void, deps: unknown[]) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => { const keep = ref.current(now - t0); if (keep !== false) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ...deps]);
}

export interface MorphProgress {
  /** Eased progress, 1 when idle / disabled. */
  t: number;
  animating: boolean;
  /** Resolved config, or null when animation is off for this chart. */
  cfg: ResolvedAnimation | null;
  /** Elapsed ms since the last change. */
  elapsed: number;
  /** Per-item eased progress honoring the stagger. */
  item: (i: number, n: number) => number;
}

/**
 * Progress clock that restarts whenever `signature` changes (pass a string that changes when the data changes, not when the parent
 * re-renders). Interruptible: a change mid flight simply restarts the clock; read the values you were showing (from a ref you keep) and
 * use them as the new `from`. `skipFirst` makes the very first mount snap (use it for morph-only charts); default animates the mount.
 */
export function useMorphProgress(signature: string, animate: boolean | AnimationConfig | undefined, points: number, skipFirst = false): MorphProgress {
  const cfg = useResolvedAnimation(animate, points);
  // start at 0 (not Infinity) when the mount animates, so the first paint is the start frame, not the final one
  const [elapsed, setElapsed] = useState<number>(() => (cfg && !skipFirst ? 0 : Infinity));
  const first = useRef(true);
  const active = !!cfg && elapsed < totalDuration(Math.max(1, points), cfg);
  const startRef = useRef(0);
  useEffect(() => {
    if (!cfg) { setElapsed(Infinity); return; }
    if (first.current && skipFirst) { first.current = false; setElapsed(Infinity); return; }
    first.current = false;
    startRef.current = performance.now();
    setElapsed(0);
    let raf = 0;
    const total = totalDuration(Math.max(1, points), cfg);
    const step = (now: number) => { const e = now - startRef.current; setElapsed(e >= total ? Infinity : e); if (e < total) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, cfg]);
  const item = useCallback((i: number, n: number) => (!cfg || !isFinite(elapsed) ? 1 : itemProgress(elapsed, i, n, cfg)), [cfg, elapsed]);
  const t = !cfg || !isFinite(elapsed) ? 1 : ease(cfg.easing, (elapsed - cfg.delay) / cfg.duration);
  return { t, animating: active, cfg, elapsed: isFinite(elapsed) ? elapsed : 0, item };
}

/** A number that eases toward `target` (gauge needles, pie totals, KPI values). Interruptible. */
export function useTweenedNumber(target: number, animate: boolean | AnimationConfig | undefined = true): number {
  const cfg = useResolvedAnimation(animate, 1);
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (!cfg || !isFinite(target) || !isFinite(cur.current)) { cur.current = target; setV(target); return; }
    const from = cur.current, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => { const t = ease(cfg.easing, (now - t0 - cfg.delay) / cfg.duration); cur.current = lerp(from, target, t); setV(cur.current); if (now - t0 < cfg.delay + cfg.duration) raf = requestAnimationFrame(step); else { cur.current = target; setV(target); } };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, cfg]);
  return v;
}

/** An array of numbers that eases toward `target` element-wise (lengths may change; new slots start at their target). Interruptible. */
export function useTweenedArray(target: ArrayLike<number>, animate: boolean | AnimationConfig | undefined = true): Float64Array {
  const cfg = useResolvedAnimation(animate, target.length);
  const tw = useRef<Tweener>();
  if (!tw.current) tw.current = new Tweener(target);
  const [, force] = useState(0);
  const sig = useMemo(() => Array.from(target as ArrayLike<number>).join(','), [target]);
  const out = useRef<Float64Array>(Float64Array.from(target as ArrayLike<number>));
  useEffect(() => {
    const t = tw.current!;
    const now = performance.now();
    if (!cfg) { t.snap(target); out.current = t.value(now); force((x) => x + 1); return; }
    t.set(target, now, cfg.duration, cfg.easing);
    let raf = 0;
    const step = (n: number) => { out.current = t.value(n); force((x) => x + 1); if (t.active(n)) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, cfg]);
  return out.current;
}
