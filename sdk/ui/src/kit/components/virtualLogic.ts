/* Variable-height windowing math (pure, tested in virtualLogic.test.ts). A Fenwick tree over (height - estimate) deltas gives
 * offsetOf(i) and findIndex(offset) in O(log n) and a measured-height update in O(log n), so a list of one million rows whose
 * heights are measured lazily stays cheap. Used by KanbanBoard columns, Timeline, the SelectField listbox, ArrayField and Form
 * windowing through useVirtualList. */

export class VarHeights {
  private n: number;
  private est: number;
  private h: Float64Array; // measured height or NaN
  private tree: Float64Array; // Fenwick of (height - est)
  constructor(count: number, estimate: number) {
    this.n = Math.max(0, count | 0); this.est = Math.max(1, estimate);
    this.h = new Float64Array(this.n).fill(NaN);
    this.tree = new Float64Array(this.n + 1);
  }
  get count() { return this.n; }
  get estimate() { return this.est; }
  heightOf(i: number): number { const v = this.h[i]; return Number.isNaN(v) ? this.est : v; }
  isMeasured(i: number): boolean { return i >= 0 && i < this.n && !Number.isNaN(this.h[i]); }
  /** Records a measured height. Returns true when it changed (callers re-render). */
  set(i: number, height: number): boolean {
    if (i < 0 || i >= this.n || !(height >= 0)) return false;
    const cur = this.heightOf(i);
    if (Math.abs(cur - height) < 0.5 && !Number.isNaN(this.h[i])) return false;
    if (Math.abs(cur - height) < 0.5) { this.h[i] = cur; return false; }
    const d = height - cur; this.h[i] = height;
    for (let k = i + 1; k <= this.n; k += k & -k) this.tree[k] += d;
    return true;
  }
  /** Sum of the heights of rows [0, i). */
  offsetOf(i: number): number {
    const c = Math.max(0, Math.min(i, this.n));
    let s = c * this.est;
    for (let k = c; k > 0; k -= k & -k) s += this.tree[k];
    return s;
  }
  get total(): number { return this.offsetOf(this.n); }
  /** Index of the row that contains `offset` (clamped to the first / last row). */
  findIndex(offset: number): number {
    if (this.n === 0) return 0;
    if (offset <= 0) return 0;
    if (offset >= this.total) return this.n - 1;
    let lo = 0, hi = this.n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.offsetOf(mid) <= offset) lo = mid; else hi = mid - 1; }
    return lo;
  }
}

export interface Window { start: number; end: number; offset: number; total: number }
/** Rows [start, end) to render for the scroll position, plus `overscan` rows each side. `offset` is the top of row `start`. */
export function windowFor(h: VarHeights, scrollTop: number, viewHeight: number, overscan = 4): Window {
  const n = h.count;
  if (n === 0) return { start: 0, end: 0, offset: 0, total: 0 };
  const first = h.findIndex(scrollTop);
  const last = h.findIndex(scrollTop + Math.max(0, viewHeight));
  const start = Math.max(0, first - overscan);
  const end = Math.min(n, last + 1 + overscan);
  return { start, end, offset: h.offsetOf(start), total: h.total };
}

/** Scroll position that reveals row i: 'nearest' (default), 'start' or 'center'. */
export function scrollTopFor(h: VarHeights, i: number, scrollTop: number, viewHeight: number, align: 'nearest' | 'start' | 'center' = 'nearest'): number {
  const top = h.offsetOf(i), bottom = top + h.heightOf(i);
  if (align === 'start') return top;
  if (align === 'center') return Math.max(0, top - (viewHeight - h.heightOf(i)) / 2);
  if (top < scrollTop) return top;
  if (bottom > scrollTop + viewHeight) return bottom - viewHeight;
  return scrollTop;
}

/** Drop index (in the list WITHOUT the dragged item) for a pointer at content offset `y`, using row midpoints. */
export function insertIndexAt(h: VarHeights, y: number, dragIndex: number | null): number {
  if (h.count === 0) return 0;
  if (y >= h.total) return dragIndex != null ? h.count - 1 : h.count;
  let i = h.findIndex(y);
  if (y > h.offsetOf(i) + h.heightOf(i) / 2) i += 1;
  if (dragIndex != null && dragIndex < i) i -= 1;
  return Math.max(0, Math.min(i, dragIndex != null ? h.count - 1 : h.count));
}

/** Pixels to scroll per frame when the pointer is within `edge` px of a scroller edge (0 outside); speed grows toward the edge. */
export function autoScrollDelta(pointer: number, start: number, end: number, edge = 48, max = 18): number {
  if (pointer < start + edge) return -Math.ceil(max * Math.min(1, (start + edge - pointer) / edge));
  if (pointer > end - edge) return Math.ceil(max * Math.min(1, (pointer - (end - edge)) / edge));
  return 0;
}

/** Time-sliced work: runs fn over [0,n) in chunks of `chunk`, awaiting `yieldFn` between chunks (default: a macrotask). */
export async function inChunks(n: number, chunk: number, fn: (i: number) => void, yieldFn: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0))): Promise<number> {
  let slices = 0;
  for (let i = 0; i < n; i += chunk) {
    const stop = Math.min(n, i + chunk);
    for (let k = i; k < stop; k++) fn(k);
    slices++;
    if (stop < n) await yieldFn();
  }
  return slices;
}
