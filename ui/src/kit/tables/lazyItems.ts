/*
 * lazyItems (pure, imported by DenseTable's core): an array-like of row items over a permutation, created on read, so a large view holds only a Uint32Array.
 */
import type { ViewItem } from './tableModel';


export type LazyItems<R> = ViewItem<R>[] & { /** the rows of the view, in order, without creating items */ __rows: () => R[]; __lazy: true };
/** An array-like of row items over a permutation. Items are created when read (and cached for a window's worth), so a million-row view holds only the Uint32Array. */
export function lazyItems<R>(rows: readonly R[], idx: Uint32Array | null, rowKey: (row: R, index: number) => string): LazyItems<R> {
  const n = idx ? idx.length : rows.length;
  let cache = new Map<number, ViewItem<R>>();
  const get = (k: number): ViewItem<R> => {
    let it = cache.get(k);
    if (!it) {
      if (cache.size > 8192) cache = new Map();
      const i = idx ? idx[k] : k, row = rows[i];
      it = { kind: 'row', key: rowKey(row, i), row, src: i, depth: 0, expandable: false, expanded: false };
      cache.set(k, it);
    }
    return it;
  };
  const toRows = () => { if (!idx) return rows.slice() as R[]; const out = new Array<R>(idx.length); for (let k = 0; k < idx.length; k++) out[k] = rows[idx[k]]; return out; };
  return new Proxy([] as unknown as ViewItem<R>[], {
    get(t, p, rcv) {
      if (p === 'length') return n;
      if (p === '__rows') return toRows;
      if (p === '__lazy') return true;
      if (typeof p === 'string') { const c = p.charCodeAt(0); if (c >= 48 && c <= 57) { const k = Number(p); return Number.isInteger(k) && k < n ? get(k) : undefined; } }
      return Reflect.get(t, p, rcv);
    },
    has(t, p) { if (typeof p === 'string' && /^\d+$/.test(p)) return Number(p) < n; return Reflect.has(t, p); },
    set() { return false; },
  }) as LazyItems<R>;
}


/** `top` items, then `base`, then `bottom`, as one array-like (the base may itself be lazy: it is never copied). Used for pinned rows. */
export function composeItems<R>(top: readonly ViewItem<R>[], base: ViewItem<R>[], bottom: readonly ViewItem<R>[]): ViewItem<R>[] {
  const t = top.length, b = bottom.length, n = t + base.length + b;
  const at = (k: number): ViewItem<R> => (k < t ? top[k] : k < t + base.length ? base[k - t] : bottom[k - t - base.length]);
  return new Proxy([] as unknown as ViewItem<R>[], {
    get(tg, p, rcv) {
      if (p === 'length') return n;
      if (p === '__lazy') return (base as { __lazy?: boolean }).__lazy === true;
      if (typeof p === 'string') { const c = p.charCodeAt(0); if (c >= 48 && c <= 57) { const k = Number(p); return Number.isInteger(k) && k < n ? at(k) : undefined; } }
      return Reflect.get(tg, p, rcv);
    },
    has(tg, p) { if (typeof p === 'string' && /^\d+$/.test(p)) return Number(p) < n; return Reflect.has(tg, p); },
    set() { return false; },
  });
}
