/*
 * gridApi: the imperative API of a table (the counterpart of MUI X's apiRef / useGridApiRef) and a tiny event system.
 *
 *   const api = useGridApi();                      // a ref: api.current is set once the table mounts
 *   <DenseTable apiRef={api} ... />
 *   api.current?.sort.set([{ id: 'qty', dir: 'desc' }]);
 *   const off = api.current?.on('sortChange', (e) => console.log(e.sorts));      // returns the unsubscribe function
 *   const saved = api.current?.exportState();  api.current?.restoreState(saved);  // JSON-safe, versioned, sanitized on restore
 *
 * Pure (no DOM, no MUI): GridEventBus, parseGridState / serializeGridState are unit-tested. The hook is a plain useRef.
 */
import { useRef, type MutableRefObject } from 'react';
import type { AutosizeOptions } from './autosize';
import { parseFilterModel, type FilterModel } from './filterModel';
import { parseState, type ColFilter, type ColumnState, type SortKey } from './tableModel';

export type GridEvents = {
  sortChange: { sorts: SortKey[] };
  filterChange: { filters: Record<string, ColFilter>; quick: string };
  filterModelChange: { model: FilterModel };
  selectionChange: { keys: string[] };
  groupChange: { groupBy: string[] };
  layoutChange: { layout: ColumnState };
  rowClick: { key: string; index: number };
  /** Fires after any of the above (one event for "something about the table state changed"). */
  stateChange: { state: GridState };
};
export type GridEventName = keyof GridEvents;

export class GridEventBus {
  private handlers = new Map<string, Set<(e: any) => void>>();
  on<K extends GridEventName>(name: K, fn: (e: GridEvents[K]) => void): () => void {
    let set = this.handlers.get(name);
    if (!set) { set = new Set(); this.handlers.set(name, set); }
    set.add(fn as (e: any) => void);
    return () => this.off(name, fn);
  }
  once<K extends GridEventName>(name: K, fn: (e: GridEvents[K]) => void): () => void {
    const off = this.on(name, (e) => { off(); fn(e); });
    return off;
  }
  off<K extends GridEventName>(name: K, fn: (e: GridEvents[K]) => void) { this.handlers.get(name)?.delete(fn as (e: any) => void); }
  /** Handlers run in registration order; one that throws never stops the others (the error is rethrown asynchronously). */
  emit<K extends GridEventName>(name: K, e: GridEvents[K]) {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const fn of Array.from(set)) { try { fn(e); } catch (err) { setTimeout(() => { throw err; }, 0); } }
  }
  clear() { this.handlers.clear(); }
}

/** Everything restoreState needs to bring a table back: layout, sort, filters, quick filter, grouping, selection. */
export type GridState = { v: 1; layout: ColumnState; sorts: SortKey[]; filters: Record<string, ColFilter>; quick: string; groupBy: string[]; selected: string[]; /** filter panel model */ filterModel?: FilterModel };

export interface GridApi {
  on: GridEventBus['on'];
  once: GridEventBus['once'];
  off: GridEventBus['off'];
  sort: { get: () => SortKey[]; set: (sorts: SortKey[]) => void };
  filter: { get: () => { filters: Record<string, ColFilter>; quick: string }; set: (filters: Record<string, ColFilter>, quick?: string) => void; setQuick: (q: string) => void; clear: () => void };
  filterModel: { get: () => FilterModel; set: (m: FilterModel) => void };
  group: { get: () => string[]; set: (ids: string[]) => void };
  selection: { get: () => string[]; set: (keys: string[]) => void; clear: () => void };
  layout: { get: () => ColumnState; set: (patch: Partial<ColumnState>) => void; reset: () => void };
  /** Scrolls display row `index` (0-based, as shown) into view and makes it the active row. */
  scrollToIndex: (index: number) => void;
  getRowCount: () => number;
  /** Fit column widths to their content: `columns` (ids), `includeHeaders`, `includeOutliers`, `expand` (fill the table width), `padding`. */
  autosizeColumns: (options?: AutosizeOptions) => void;
  exportState: () => GridState;
  restoreState: (state: unknown) => void;
}
export const useGridApi = (): MutableRefObject<GridApi | null> => useRef<GridApi | null>(null);

const FILTER_OPS = /^[A-Za-z]{1,24}$/;
/** Reads a saved GridState defensively: anything malformed is dropped. Accepts an object or JSON text. */
export function parseGridState(input: unknown): GridState {
  let j: any = input;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const out: GridState = { v: 1, layout: {}, sorts: [], filters: {}, quick: '', groupBy: [], selected: [] };
  if (!j || typeof j !== 'object' || Array.isArray(j)) return out;
  out.layout = parseState(JSON.stringify(j.layout ?? {}));
  if (Array.isArray(j.sorts)) out.sorts = j.sorts.filter((s: any) => s && typeof s.id === 'string' && (s.dir === 'asc' || s.dir === 'desc')).map((s: any) => ({ id: s.id, dir: s.dir }));
  if (j.filters && typeof j.filters === 'object' && !Array.isArray(j.filters)) {
    for (const [id, f] of Object.entries<any>(j.filters)) {
      if (!f || typeof f !== 'object' || typeof f.op !== 'string' || !FILTER_OPS.test(f.op)) continue;
      const g: ColFilter = { op: f.op };
      if (typeof f.a === 'string') g.a = f.a;
      if (typeof f.b === 'string') g.b = f.b;
      if (Array.isArray(f.set) && f.set.every((x: unknown) => typeof x === 'string')) g.set = f.set;
      out.filters[id] = g;
    }
  }
  if (typeof j.quick === 'string') out.quick = j.quick;
  if (Array.isArray(j.groupBy) && j.groupBy.every((x: unknown) => typeof x === 'string')) out.groupBy = j.groupBy;
  if (Array.isArray(j.selected) && j.selected.every((x: unknown) => typeof x === 'string')) out.selected = j.selected;
  if (j.filterModel) out.filterModel = parseFilterModel(j.filterModel);
  return out;
}
export const serializeGridState = (s: GridState): string => JSON.stringify(s);
