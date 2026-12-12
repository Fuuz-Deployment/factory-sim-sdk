/* useVirtualList: React side of virtualLogic.ts. Variable row heights (measured with ResizeObserver, estimated until then),
 * windowing, scrollToIndex and "pinned" indices that stay mounted outside the window (a dragged or focused row must not unmount).
 *   const v = useVirtualList({ count, estimate: 64, keyOf: (i) => ids[i], pinned: [dragIndex] });
 *   <div ref={v.scrollRef} onScroll={v.onScroll} style={{ height: 480, overflow: 'auto' }}>
 *     <div style={{ height: v.total, position: 'relative' }}>
 *       {v.indices.map((i) => <div key={ids[i]} ref={v.measure(i)} style={{ position: 'absolute', top: v.offsetOf(i), left: 0, right: 0 }}>...</div>)}
 *     </div>
 *   </div>
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { VarHeights, scrollTopFor, windowFor } from './virtualLogic';

export interface UseVirtualListOptions {
  count: number;
  /** estimated row height in px until a row is measured */
  estimate: number;
  /** viewport height; measured from the scroller when omitted */
  height?: number;
  overscan?: number;
  /** stable key per index: measured heights survive reordering and inserts */
  keyOf?: (i: number) => string | number;
  /** indices that must stay mounted even outside the window */
  pinned?: readonly (number | null | undefined)[];
  /** false = no windowing (every index is returned, still measured) */
  enabled?: boolean;
}
export interface VirtualList {
  scrollRef: React.RefObject<any>;
  onScroll: (e: React.UIEvent<HTMLElement>) => void;
  /** indices to render, ascending (window + pinned) */
  indices: number[];
  total: number;
  offsetOf: (i: number) => number;
  heightOf: (i: number) => number;
  /** ref callback for a rendered row: measures it */
  measure: (i: number) => (el: HTMLElement | null) => void;
  scrollToIndex: (i: number, align?: 'nearest' | 'start' | 'center') => void;
  heights: VarHeights;
  start: number;
  end: number;
  scrollTop: number;
  viewHeight: number;
}

export function useVirtualList({ count, estimate, height, overscan = 4, keyOf, pinned, enabled = true }: UseVirtualListOptions): VirtualList {
  const scrollRef = useRef<any>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [measuredH, setMeasuredH] = useState(height ?? 0);
  const [tick, force] = useState(0);
  const keyed = useRef(new Map<string | number, number>());
  const cacheRef = useRef<{ h: VarHeights; count: number; estimate: number; keySig: string } | null>(null);
  // Rebuild the tree when the row count / estimate changes or the key order moved; seed it from the keyed measurements.
  const keySig = keyOf && count > 0 ? `${keyOf(0)}|${keyOf(count - 1)}|${keyOf(count >> 1)}` : '';
  if (!cacheRef.current || cacheRef.current.count !== count || cacheRef.current.estimate !== estimate || cacheRef.current.keySig !== keySig) {
    const h = new VarHeights(count, estimate);
    if (keyOf) for (let i = 0; i < count; i++) { const m = keyed.current.get(keyOf(i)); if (m !== undefined) h.set(i, m); }
    cacheRef.current = { h, count, estimate, keySig };
  }
  const heights = cacheRef.current.h;
  const raf = useRef(0);
  const schedule = useCallback(() => { if (raf.current) return; raf.current = requestAnimationFrame(() => { raf.current = 0; force((n) => n + 1); }); }, []);
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  const ro = useRef<ResizeObserver | null>(null);
  const els = useRef(new Map<Element, number>());
  const keyRef = useRef(keyOf); keyRef.current = keyOf;
  const hRef = useRef(heights); hRef.current = heights;
  const record = useCallback((el: Element, i: number) => {
    const hh = (el as HTMLElement).offsetHeight; if (!hh) return;
    const k = keyRef.current?.(i);
    if (k !== undefined) keyed.current.set(k, hh);
    if (hRef.current.set(i, hh)) schedule();
  }, [schedule]);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    ro.current = new ResizeObserver((entries) => { for (const e of entries) { const i = els.current.get(e.target); if (i !== undefined) record(e.target, i); } });
    els.current.forEach((_i, el) => ro.current!.observe(el));
    return () => { ro.current?.disconnect(); ro.current = null; };
  }, [record]);
  const measure = useCallback((i: number) => (el: HTMLElement | null) => {
    if (!el) return;
    const prev = els.current.get(el);
    els.current.set(el, i);
    if (prev === undefined) ro.current?.observe(el);
    record(el, i);
  }, [record]);
  useLayoutEffect(() => { els.current.forEach((_i, el) => { if (!el.isConnected) { els.current.delete(el); ro.current?.unobserve(el); } }); });

  useLayoutEffect(() => {
    const el = scrollRef.current as HTMLElement | null; if (!el) return undefined;
    const read = () => setMeasuredH((p) => (p === el.clientHeight ? p : el.clientHeight));
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(read); o.observe(el); return () => o.disconnect();
  }, []);
  const viewHeight = height ?? (measuredH || 400);
  const onScroll = useCallback((e: React.UIEvent<HTMLElement>) => { if (e.target === e.currentTarget) setScrollTop(e.currentTarget.scrollTop); }, []);
  const win = useMemo(
    () => (enabled ? windowFor(heights, scrollTop, viewHeight, overscan) : { start: 0, end: count, offset: 0, total: heights.total }),
    [enabled, heights, scrollTop, viewHeight, overscan, count, tick],
  );
  const total = heights.total;
  const pinKey = (pinned || []).join(',');
  const indices = useMemo(() => {
    const out: number[] = [];
    const extra = (pinned || []).filter((p): p is number => p != null && p >= 0 && p < count && (p < win.start || p >= win.end));
    const all = extra.length ? Array.from(new Set(extra)).sort((a, b) => a - b) : [];
    let k = 0;
    while (k < all.length && all[k] < win.start) out.push(all[k++]);
    for (let i = win.start; i < win.end; i++) out.push(i);
    while (k < all.length) out.push(all[k++]);
    return out;
  }, [win.start, win.end, pinKey, count]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollToIndex = useCallback((i: number, align: 'nearest' | 'start' | 'center' = 'nearest') => {
    const el = scrollRef.current as HTMLElement | null; if (!el) return;
    const t = scrollTopFor(heights, i, el.scrollTop, el.clientHeight || viewHeight, align);
    if (t !== el.scrollTop) { el.scrollTop = t; setScrollTop(t); }
  }, [heights, viewHeight]);
  return { scrollRef, onScroll, indices, total, offsetOf: (i) => heights.offsetOf(i), heightOf: (i) => heights.heightOf(i), measure, scrollToIndex, heights, start: win.start, end: win.end, scrollTop, viewHeight };
}
