/*
 * realtime: ring buffers and windowing for live data (no DOM). The streaming hook in ChartExtras uses these; they are pure so
 * they can be tested and reused by any producer (websocket, polling, flow subscription).
 */
export class RingBuffer<T> {
  private buf: (T | undefined)[];
  private head = 0;
  private count = 0;
  constructor(public readonly capacity: number) { this.buf = new Array(Math.max(1, capacity)); }
  get length() { return this.count; }
  push(v: T) {
    const cap = this.buf.length;
    this.buf[(this.head + this.count) % cap] = v;
    if (this.count < cap) this.count++; else this.head = (this.head + 1) % cap;
  }
  pushMany(vs: T[]) { for (const v of vs) this.push(v); }
  at(i: number): T | undefined { return i < 0 || i >= this.count ? undefined : this.buf[(this.head + i) % this.buf.length]; }
  last(): T | undefined { return this.at(this.count - 1); }
  toArray(): T[] { const out = new Array<T>(this.count); for (let i = 0; i < this.count; i++) out[i] = this.buf[(this.head + i) % this.buf.length] as T; return out; }
  clear() { this.head = 0; this.count = 0; this.buf = new Array(this.buf.length); }
  /** Drops items from the front while `drop(item)` is true. */
  trimWhile(drop: (v: T) => boolean) { while (this.count > 0 && drop(this.buf[this.head] as T)) { this.buf[this.head] = undefined; this.head = (this.head + 1) % this.buf.length; this.count--; } }
}

export interface TimedPoint { t: number; v: number | null; }

/** Keeps points newer than `now - windowMs` (inclusive); returns a new array. */
export function trimWindow<T extends { t: number }>(points: T[], windowMs: number, now: number): T[] {
  const lo = now - windowMs;
  let i = 0;
  while (i < points.length && points[i].t < lo) i++;
  return i ? points.slice(i) : points;
}

export interface StreamOptions { ids: string[]; capacity?: number; windowMs?: number; }

/** Multi-series stream store: push points, read snapshots. Snapshots are new arrays only when something changed (version bump). */
export class StreamStore {
  private rings = new Map<string, RingBuffer<TimedPoint>>();
  private snap = new Map<string, TimedPoint[]>();
  private dirty = new Set<string>();
  version = 0;
  constructor(public opts: StreamOptions) { for (const id of opts.ids) this.rings.set(id, new RingBuffer(opts.capacity ?? 2000)); }
  push(id: string, p: TimedPoint | TimedPoint[], now = typeof p === 'object' && !Array.isArray(p) ? p.t : Date.now()) {
    let r = this.rings.get(id);
    if (!r) { r = new RingBuffer(this.opts.capacity ?? 2000); this.rings.set(id, r); }
    if (Array.isArray(p)) r.pushMany(p); else r.push(p);
    if (this.opts.windowMs) r.trimWhile((q) => q.t < now - this.opts.windowMs!);
    this.dirty.add(id); this.version++;
  }
  clear() { this.rings.forEach((r) => r.clear()); this.snap.clear(); this.dirty = new Set(this.rings.keys()); this.version++; }
  get(id: string): TimedPoint[] {
    if (this.dirty.has(id) || !this.snap.has(id)) { this.snap.set(id, this.rings.get(id)?.toArray() ?? []); this.dirty.delete(id); }
    return this.snap.get(id)!;
  }
  ids(): string[] { return Array.from(this.rings.keys()); }
  size(id: string) { return this.rings.get(id)?.length ?? 0; }
}

/** Deterministic random walk for demos and tests. */
export function randomWalk(seed = 1, start = 50, step = 2, min = -Infinity, max = Infinity): () => number {
  let s = seed >>> 0, v = start;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => { v = Math.max(min, Math.min(max, v + (rnd() - 0.5) * 2 * step)); return v; };
}
