/*
 * tableModel: the HEADLESS core of the kit's DenseTable. Pure TypeScript: no React, no MUI, no DOM.
 *
 *   sort            stable multi-key sort over precomputed keys, one shared Intl.Collator, blanks last in both directions
 *   filter          column filters (text / number / date operators, value sets) + quick filter
 *   group           nested grouping with aggregates (sum / avg / min / max / count / countDistinct / custom)
 *   tree            nested (getChildren) or flat (parentKey) rows -> depth-first visible list, ancestors of matches kept
 *   buildView       filter -> sort -> limit -> tree | group | flat, in one pass over INDICES (no row -> index Map)
 *   selection       toggle / range / select-all state helpers
 *   cells           cell rectangles, keyboard navigation, TSV copy + paste planning
 *   column state    order / hidden / pin / widths + sort + group, sanitized (de)serialization, pin offsets
 *   windowing       fixed + variable row windows (binary search), keep-the-focused-row-mounted
 *
 * Adapted from apps/qms-compliance/_shared/denseTable/virtual.ts (windowing, nextSort, sort) and tableTools.tsx
 * (filter operators, testFilter, summarize, toTsv). Behavior kept where it was sound; deliberate differences:
 *   - sort uses a precomputed key per row + one shared Intl.Collator (not localeCompare with options per comparison)
 *   - the row key's `index` argument is the SOURCE index (stable under sort/filter), not the position in the view
 *   - summaries return raw values here; formatting is the component's job (tenant number format via TableServices)
 */

import { nextLocalDay, toTime } from './dateOnly';

/** A column of exported / copied text: heading + getter. */
export type ExportCol = { header: string; get: (row: any) => unknown };
export type CellValue = string | number | boolean | Date | null | undefined;
/** Blank = null, undefined, '', NaN or an invalid Date (so none of them can crash a filter, group or export). */
export const isBlank = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && v !== v) || (v instanceof Date && Number.isNaN(v.getTime()));
export const BLANK = '(blank)';

/* ------------------------------------------------------------------ sort */

export type SortDir = 'asc' | 'desc';
export type SortKey = { id: string; dir: SortDir };
export type SortState = SortKey | null;

/** asc -> desc -> none (back to the source order) on the same column; a new column starts asc. */
export function nextSort(cur: SortState, id: string): SortState {
  if (!cur || cur.id !== id) return { id, dir: 'asc' };
  return cur.dir === 'asc' ? { id, dir: 'desc' } : null;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** Natural, case-insensitive string comparison (the table's one collation). */
export const collate = (a: string, b: string): number => collator.compare(a, b);

type Norm = number | string | null;
function norm(v: CellValue): Norm {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) { const t = v.getTime(); return Number.isNaN(t) ? null : t; }
  if (typeof v === 'number') return Number.isNaN(v) ? null : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return String(v);
}

export type SortSpec<T> = { get: (item: T) => CellValue; dir: SortDir };

/** Stable multi-key sort; returns a NEW array. Keys are computed once per item. Blanks last whatever the direction; numbers before strings when mixed. */
export function sortBy<T>(items: readonly T[], keys: SortSpec<T>[]): T[] {
  const n = items.length;
  if (!keys.length || n < 2) return items.slice();
  const cols = keys.map((k) => { const a = new Array<Norm>(n); for (let i = 0; i < n; i++) a[i] = norm(k.get(items[i])); return a; });
  const asc = keys.map((k) => k.dir === 'asc');
  const idx = new Array<number>(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.sort((x, y) => {
    for (let k = 0; k < cols.length; k++) {
      const a = cols[k][x], b = cols[k][y];
      if (a === b) continue;
      if (a === null) return 1;
      if (b === null) return -1;
      let c: number;
      if (typeof a === 'number' && typeof b === 'number') c = a - b;
      else if (typeof a === 'string' && typeof b === 'string') c = collator.compare(a, b);
      else c = typeof a === 'number' ? -1 : 1;
      if (c) return asc[k] ? c : -c;
    }
    return x - y;
  });
  const out = new Array<T>(n);
  for (let i = 0; i < n; i++) out[i] = items[idx[i]];
  return out;
}

/** Convenience: sort rows by one or more value getters. */
export const sortRows = <R>(rows: readonly R[], keys: { key: (r: R) => CellValue; dir: SortDir }[]): R[] => sortBy(rows, keys.map((k) => ({ get: k.key, dir: k.dir })));

/** Case-insensitive "every word appears" match. */
export function matchText(value: unknown, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const s = value === null || value === undefined ? '' : String(value).toLowerCase();
  return q.split(/\s+/).every((w) => s.includes(w));
}

/* ------------------------------------------------------------------ filters */

export type FilterKind = 'text' | 'number' | 'date';
export type ColFilter = { op: string; a?: string; b?: string; set?: string[] };

export const OPS: Record<FilterKind, { id: string; label: string; args: 0 | 1 | 2 }[]> = {
  text: [
    { id: 'contains', label: 'Contains', args: 1 },
    { id: 'notContains', label: 'Does not contain', args: 1 },
    { id: 'equals', label: 'Equals', args: 1 },
    { id: 'notEquals', label: 'Does not equal', args: 1 },
    { id: 'starts', label: 'Starts with', args: 1 },
    { id: 'ends', label: 'Ends with', args: 1 },
    { id: 'empty', label: 'Is empty', args: 0 },
    { id: 'notEmpty', label: 'Is not empty', args: 0 },
  ],
  number: [
    { id: 'eq', label: '=  Equals', args: 1 },
    { id: 'ne', label: '≠  Does not equal', args: 1 },
    { id: 'gt', label: '>  Greater than', args: 1 },
    { id: 'ge', label: '≥  At least', args: 1 },
    { id: 'lt', label: '<  Less than', args: 1 },
    { id: 'le', label: '≤  At most', args: 1 },
    { id: 'between', label: 'Between', args: 2 },
    { id: 'empty', label: 'Is empty', args: 0 },
    { id: 'notEmpty', label: 'Is not empty', args: 0 },
  ],
  date: [
    { id: 'on', label: 'On', args: 1 },
    { id: 'before', label: 'Before', args: 1 },
    { id: 'after', label: 'After', args: 1 },
    { id: 'between', label: 'Between', args: 2 },
    { id: 'empty', label: 'Is empty', args: 0 },
    { id: 'notEmpty', label: 'Is not empty', args: 0 },
  ],
};
export const opArgs = (kind: FilterKind, op: string) => OPS[kind].find((o) => o.id === op)?.args ?? 1;

/** A filter is "on" when its operator has all the values it needs, or a value set narrows the list. */
export function filterOn(f: ColFilter | undefined, kind: FilterKind): boolean {
  if (!f) return false;
  if (f.set) return true;
  const n = opArgs(kind, f.op);
  if (n === 0) return !!f.op;
  /* an operand that does not parse (number 'abc', date 'x') makes the filter inactive instead of hiding or showing everything */
  const okv = (v: string | undefined) => (kind === 'number' ? Number.isFinite(strictNum(v)) : kind === 'date' ? Number.isFinite(Date.parse(v + 'T00:00:00')) : true);
  if (n === 1) return !!f.op && !!f.a && okv(f.a);
  return !!f.op && ((!!f.a && okv(f.a)) || (!!f.b && okv(f.b)));
}

/** A decimal number only: '0x10' and '1e3' are text, not numbers. */
const strictNum = (v: unknown): number => { if (typeof v === 'number') return v; const t = String(v ?? '').trim().replace(/,/g, ''); return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN; };
const dayStart = (s: string) => { const t = Date.parse(s + 'T00:00:00'); return Number.isFinite(t) ? t : NaN; };
const nextDay = nextLocalDay;
const asTime = toTime; // a date-only string is the local day (same rule as filterModel and BigTable)

export function testFilter(f: ColFilter, kind: FilterKind, raw: unknown, text: string): boolean {
  if (f.set && !f.set.includes(text || BLANK)) return false;
  const blank = isBlank(raw);
  const n = opArgs(kind, f.op);
  if (f.op === 'empty') return blank;
  if (f.op === 'notEmpty') return !blank;
  if (n === 1 && !f.a) return true;
  if (n === 2 && !f.a && !f.b) return true;
  if (kind === 'text') {
    const t = text.toLowerCase(), q = (f.a || '').toLowerCase();
    switch (f.op) {
      case 'contains': return t.includes(q);
      case 'notContains': return !t.includes(q);
      case 'equals': return t === q;
      case 'notEquals': return t !== q;
      case 'starts': return t.startsWith(q);
      case 'ends': return t.endsWith(q);
    }
    return true;
  }
  if (blank) return f.op === 'ne'; // not-equal keeps blank cells (same rule as the filter panel's != / is not)
  if (kind === 'number') {
    const x = Number(raw), a = strictNum(f.a), b = strictNum(f.b);
    if (!Number.isFinite(x)) return false;
    switch (f.op) {
      case 'eq': return x === a;
      case 'ne': return x !== a;
      case 'gt': return x > a;
      case 'ge': return x >= a;
      case 'lt': return x < a;
      case 'le': return x <= a;
      case 'between': return (f.a && Number.isFinite(a) ? x >= a : true) && (f.b && Number.isFinite(b) ? x <= b : true);
    }
    return true;
  }
  const t = asTime(raw);
  if (!Number.isFinite(t)) return false;
  const a = f.a ? dayStart(f.a) : NaN, b = f.b ? dayStart(f.b) : NaN;
  switch (f.op) {
    case 'on': return t >= a && t < nextDay(a);
    case 'before': return t < a;
    case 'after': return t >= nextDay(a);
    case 'between': return (Number.isFinite(a) ? t >= a : true) && (Number.isFinite(b) ? t < nextDay(b) : true);
  }
  return true;
}

/* ------------------------------------------------------------------ aggregates */

export type SummaryKind = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct' | 'median' | 'size';
/** Names of the built-in aggregation functions (the aggregation model picks one per column; `size` counts rows, `count` counts non-blank values). */
export const AGGREGATION_FUNCTIONS: readonly SummaryKind[] = ['sum', 'avg', 'min', 'max', 'median', 'count', 'countDistinct', 'size'];
export type Summary<R> = SummaryKind | ((rows: R[]) => CellValue);

/** Neumaier-compensated sum (1e16 + 1 - 1e16 = 1, ten 0.1s = 1). */
export function stableSum(xs: ArrayLike<number>): number {
  let sum = 0, c = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const t = sum + x;
    if (Number.isFinite(t)) c += Math.abs(sum) >= Math.abs(x) ? sum - t + x : x - t + sum;
    sum = t;
  }
  const r = sum + c;
  return Number.isFinite(r) ? r : sum;
}
/** Aggregate raw values of rows. Blanks (null, '', NaN, invalid Date) are ignored; +-Infinity are kept. Returns a number (or the custom function's value); null when there is nothing to show. */
export function aggregate<R>(kind: Summary<R>, rows: R[], get?: (r: R) => CellValue): CellValue {
  if (typeof kind === 'function') { const v = kind(rows); return isBlank(v) ? null : v; }
  if (kind === 'size') return rows.length;
  if (!get) return null;
  const vals: CellValue[] = [];
  for (let i = 0; i < rows.length; i++) { const v = get(rows[i]); if (!isBlank(v)) vals.push(v); }
  if (kind === 'count') return vals.length;
  if (kind === 'countDistinct') return new Set(vals.map((v) => (v instanceof Date ? v.getTime() : v))).size;
  const nums: number[] = [];
  for (let i = 0; i < vals.length; i++) { const v = vals[i]; const x = v instanceof Date ? v.getTime() : Number(v); if (!Number.isNaN(x)) nums.push(x); }
  if (!nums.length) return null;
  if (kind === 'sum') return stableSum(nums);
  if (kind === 'avg') return stableSum(nums) / nums.length;
  if (kind === 'median') { nums.sort((p, q) => p - q); const h = nums.length >> 1; return nums.length % 2 ? nums[h] : (nums[h - 1] + nums[h]) / 2; }
  let min = Infinity, max = -Infinity;
  for (const x of nums) { if (x < min) min = x; if (x > max) max = x; }
  return kind === 'min' ? min : max;
}

/** Excel-style status text of selected values. `fmt` formats a non-integer. */
export function selectionStats(vals: unknown[], rows?: number, fmt: (n: number) => string = (n) => (Number.isSafeInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 2 }))): string {
  const v = vals.filter((x) => !isBlank(x));
  const nf = (n: number) => n.toLocaleString('en-US');
  const R0 = rows ? 'Rows ' + nf(rows) + ' · ' : '';
  if (!v.length) return rows ? 'Rows ' + nf(rows) + ' · Count 0' : '';
  const nums = v.filter((x) => typeof x === 'number' && Number.isFinite(x)) as number[];
  if (nums.length !== v.length) return R0 + 'Count ' + nf(v.length);
  let sum = 0, min = Infinity, max = -Infinity;
  for (const x of nums) { sum += x; if (x < min) min = x; if (x > max) max = x; }
  return `${R0}Count ${nf(nums.length)} · Sum ${fmt(sum)} · Average ${fmt(sum / nums.length)} · Min ${fmt(min)} · Max ${fmt(max)}`;
}

/* ------------------------------------------------------------------ view (filter -> sort -> tree | group | flat) */

export type ModelColumn<R> = {
  id: string;
  value?: (r: R) => CellValue;
  sortValue?: (r: R) => CellValue;
  /** Value the filter compares (default sortValue, else value). */
  filterValue?: (r: R) => CellValue;
  /** Display text (text filters, value sets, group labels). Default String(value). */
  text?: (r: R) => string | undefined;
  kind?: FilterKind;
  summary?: Summary<R>;
  summaryValue?: (r: R) => CellValue;
};

export type TreeSpec<R> = {
  /** Nested rows: the children of a row (the `rows` prop holds the roots). */
  getChildren?: (row: R) => readonly R[] | null | undefined;
  /** Flat rows: the KEY (rowKey) of the parent row; null / unknown = a root. */
  parentKey?: (row: R) => string | null | undefined;
};

export type RowItem<R> = { kind: 'row'; key: string; row: R; /** index in the source rows (-1 for nested tree children) */ src: number; depth: number; expandable: boolean; expanded: boolean };
export type GroupItem<R> = { kind: 'group'; key: string; /** the path used by groupClosed (without the g: prefix) */ path: string; column: string; value: string; label: string; depth: number; count: number; open: boolean; rows: R[]; /** source indices of `rows` (rowKey(row, src) gives a row's key) */ srcs: number[]; agg: Record<string, CellValue> };
export type ViewItem<R> = RowItem<R> | GroupItem<R>;

export type ViewOptions<R> = {
  columns: ModelColumn<R>[];
  rowKey: (row: R, index: number) => string;
  quick?: string;
  /** Lowercased searchable text of a row for the quick filter (see makeHaystack). */
  haystack?: (row: R) => string;
  filters?: Record<string, ColFilter>;
  kinds?: Record<string, FilterKind>;
  sorts?: SortKey[];
  /** Skip the sort (the server already sorted). */
  manualSort?: boolean;
  groupBy?: string[];
  /** Closed group paths. */
  groupClosed?: ReadonlySet<string>;
  tree?: TreeSpec<R>;
  /** Expanded tree row keys, or 'all'. */
  treeExpanded?: ReadonlySet<string> | 'all';
  rowLimit?: number;
  /** An extra row predicate ANDed with the column filters and the quick filter (the filter panel model compiles to one). */
  rowFilter?: ((row: R) => boolean) | null;
  /** View shapers of the registered modules (tree data, grouping): tried in order before the flat list. */
  shapers?: ViewShaper<R>[];
};

export type ViewResult<R> = { /** tree mode: parent / children of EVERY kept row (collapsed ones too), by row key */ treeParents?: Map<string, string>; treeChildren?: Map<string, string[]>; items: ViewItem<R>[]; /** rows that passed the filters (before rowLimit) */ matched: number; /** every group path (for collapse / expand all) */ groupPaths: string[]; /** every tree row key that has children */ parentKeys: string[] };


export function makeHaystack<R>(columns: ModelColumn<R>[]): (row: R) => string {
  const cache = new WeakMap<object, string>();
  return (row) => {
    const key = row as unknown as object;
    const isObj = key !== null && typeof key === 'object';
    if (isObj) { const hit = cache.get(key); if (hit !== undefined) return hit; }
    let s = '';
    for (const c of columns) { const t = c.text ? c.text(row) : c.value ? c.value(row) : undefined; if (!isBlank(t)) s += (t instanceof Date ? t.toISOString() : String(t)) + '\u0001'; }
    s = s.toLowerCase();
    if (isObj) cache.set(key, s);
    return s;
  };
}

const rawOf = <R,>(c: ModelColumn<R>, r: R) => (c.filterValue ?? c.sortValue ?? c.value)?.(r);
export const textOf = <R,>(c: ModelColumn<R>, r: R): string => { if (c.text) return c.text(r) ?? ''; const v = c.value?.(r); return isBlank(v) ? '' : v instanceof Date ? v.toISOString() : String(v); };

function rowTester<R>(o: ViewOptions<R>): ((r: R) => boolean) | null {
  const kinds = o.kinds ?? {};
  const active = o.columns.filter((c) => o.filters?.[c.id] && filterOn(o.filters[c.id], kinds[c.id] ?? c.kind ?? 'text'));
  const q = (o.quick ?? '').trim().toLowerCase();
  const words = q ? q.split(/\s+/) : [];
  const extra = o.rowFilter ?? null;
  if (!active.length && !words.length && !extra) return null;
  const hay = o.haystack ?? makeHaystack(o.columns);
  const plan = active.map((c) => { const k = kinds[c.id] ?? c.kind ?? 'text'; const f = o.filters![c.id]; return { c, k, f, text: k === 'text' || !!f.set }; });
  return (r) => {
    for (let i = 0; i < plan.length; i++) { const p = plan[i]; if (!testFilter(p.f, p.k, rawOf(p.c, r), p.text ? textOf(p.c, r) : '')) return false; }
    if (extra && !extra(r)) return false;
    if (words.length) { const h = hay(r); for (let i = 0; i < words.length; i++) if (!h.includes(words[i])) return false; }
    return true;
  };
}

/** What a view shaper (tree, grouping...) receives: the rows, the options, the compiled row test, the sort specs and the filtered + sorted + limited row indices (lazily: a tree shaper never asks). */
export type ViewShaperCtx<R> = { rows: readonly R[]; o: ViewOptions<R>; test: ((r: R) => boolean) | null; sorts: SortSpec<R>[]; sortedIdx: () => { idx: number[]; matched: number } };
/** Shapers used when `ViewOptions.shapers` is not given. EMPTY in production (DenseTable always passes the registered modules' shapers); unit tests that exercise grouping / tree through buildView directly fill it in tables/testSetup.ts. */
export const defaultShapers: ViewShaper<any>[] = [];
/** A shaper turns the view into something other than a flat list (tree rows, group headings). Return null to decline: the next shaper, then the flat list, follows. */
export type ViewShaper<R> = (ctx: ViewShaperCtx<R>) => ViewResult<R> | null;
/** Indices of the rows passing `test`, sorted by `sorts`, limited to `rowLimit`. */
function computeIdx<R>(rows: readonly R[], test: ((r: R) => boolean) | null, sorts: SortSpec<R>[], rowLimit?: number): { idx: number[]; matched: number } {
  let idx: number[];
  const n = rows.length;
  if (test) { idx = []; for (let i = 0; i < n; i++) if (test(rows[i])) idx.push(i); }
  else { idx = new Array<number>(n); for (let i = 0; i < n; i++) idx[i] = i; }
  const matched = idx.length;
  if (sorts.length) idx = sortBy(idx, sorts.map((s) => ({ get: (i: number) => s.get(rows[i]), dir: s.dir })));
  if (rowLimit && rowLimit > 0 && idx.length > rowLimit) idx = idx.slice(0, rowLimit);
  return { idx, matched };
}

/** The whole pipeline. Pure and deterministic: the same inputs give the same items. */
export function buildView<R>(rows: readonly R[], o: ViewOptions<R>): ViewResult<R> {
  const test = rowTester(o);
  const sorts = o.manualSort ? [] : (o.sorts ?? []).map((s) => { const c = o.columns.find((x) => x.id === s.id); const get = c && (c.sortValue ?? c.value); return get ? { get, dir: s.dir } : null; }).filter(Boolean) as SortSpec<R>[];
  const groupPaths: string[] = [];
  const parentKeys: string[] = [];
  const sortedIdx = () => { const idx0 = computeIdx(rows, test, sorts, o.rowLimit); return idx0; };
  const ctx: ViewShaperCtx<R> = { rows, o, test, sorts, sortedIdx };
  for (const shape of o.shapers ?? defaultShapers) { const r = shape(ctx); if (r) return r; }

  const { idx, matched } = sortedIdx();
  const items = new Array<ViewItem<R>>(idx.length);
  for (let k = 0; k < idx.length; k++) { const i = idx[k]; const row = rows[i]; items[k] = { kind: 'row', key: o.rowKey(row, i), row, src: i, depth: 0, expandable: false, expanded: false }; }
  return { items, matched, groupPaths, parentKeys };
}

/* ------------------------------------------------------------------ selection */

export type KeySet = ReadonlySet<string>;
export function toggleKey(sel: KeySet, key: string): Set<string> { const n = new Set(sel); if (n.has(key)) n.delete(key); else n.add(key); return n; }
/** Adds (or removes, when every key in the span is already selected) the keys between two positions, inclusive. */
export function rangeKeys(keys: readonly string[], sel: KeySet, from: number, to: number): Set<string> {
  const a = Math.max(0, Math.min(from, to)), b = Math.min(keys.length - 1, Math.max(from, to));
  const span = keys.slice(a, b + 1);
  const n = new Set(sel);
  const all = span.length > 0 && span.every((k) => sel.has(k));
  span.forEach((k) => (all ? n.delete(k) : n.add(k)));
  return n;
}
export type SelectState = 'none' | 'some' | 'all';
export function selectState(keys: readonly string[], sel: KeySet | undefined): SelectState {
  if (!sel || !keys.length) return 'none';
  let c = 0;
  for (const k of keys) if (sel.has(k)) c++;
  return c === 0 ? 'none' : c === keys.length ? 'all' : 'some';
}

/* ------------------------------------------------------------------ cells: rectangles, navigation, TSV */

export type Cell = { r: number; c: number };
export type Rect = { r0: number; c0: number; r1: number; c1: number };
export const normRect = (a: Rect): Rect => ({ r0: Math.min(a.r0, a.r1), r1: Math.max(a.r0, a.r1), c0: Math.min(a.c0, a.c1), c1: Math.max(a.c0, a.c1) });
export const rectSize = (a: Rect) => { const n = normRect(a); return (n.r1 - n.r0 + 1) * (n.c1 - n.c0 + 1); };
export const rectHas = (a: Rect, r: number, c: number) => { const n = normRect(a); return r >= n.r0 && r <= n.r1 && c >= n.c0 && c <= n.c1; };
export const cellRect = (c: Cell): Rect => ({ r0: c.r, c0: c.c, r1: c.r, c1: c.c });
/** A rectangle from an anchor cell to a moving cell. */
export const extendRect = (anchor: Cell, to: Cell): Rect => ({ r0: anchor.r, c0: anchor.c, r1: to.r, c1: to.c });

/** RTL keyboard mirroring: the first column is on the right, so ArrowRight means the PREVIOUS column and ArrowLeft the next. Other keys (Home / End stay logical) pass through. */
export const flipArrowKey = (key: string, rtl: boolean): string => (rtl ? (key === 'ArrowLeft' ? 'ArrowRight' : key === 'ArrowRight' ? 'ArrowLeft' : key) : key);
export type NavOptions = { rows: number; cols: number; page: number; ctrl?: boolean };
/** Grid keyboard model: arrows, Home / End (row), Ctrl+Home / Ctrl+End (grid), PageUp / PageDown. Returns null for a key it does not own. */
export function navigate(cur: Cell, key: string, o: NavOptions): Cell | null {
  const lastR = Math.max(0, o.rows - 1), lastC = Math.max(0, o.cols - 1);
  const cl = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  switch (key) {
    case 'ArrowDown': return { r: cl(cur.r + 1, lastR), c: cur.c };
    case 'ArrowUp': return { r: cl(cur.r - 1, lastR), c: cur.c };
    case 'ArrowRight': return { r: cur.r, c: cl(cur.c + 1, lastC) };
    case 'ArrowLeft': return { r: cur.r, c: cl(cur.c - 1, lastC) };
    case 'Home': return o.ctrl ? { r: 0, c: 0 } : { r: cur.r, c: 0 };
    case 'End': return o.ctrl ? { r: lastR, c: lastC } : { r: cur.r, c: lastC };
    case 'PageDown': return { r: cl(cur.r + Math.max(1, o.page), lastR), c: cur.c };
    case 'PageUp': return { r: cl(cur.r - Math.max(1, o.page), lastR), c: cur.c };
  }
  return null;
}

const tsvCell = (v: unknown) => {
  if (isBlank(v)) return '';
  const x = v instanceof Date ? v.toISOString() : v;
  const t = String(typeof x === 'object' ? JSON.stringify(x) : x).replace(/[\t\r\n]+/g, ' ');
  return t[0] === '"' ? '"' + t.replace(/"/g, '""') + '"' : t; // a leading quote would be read back as a quoted cell
};
/** Tab-separated text (pastes into Excel and Sheets). Cells never contain tabs or line breaks. */
export function toTsv(cols: { header: string; get: (row: any) => unknown }[], rows: readonly any[], header = true): string {
  return [...(header ? [cols.map((c) => tsvCell(c.header)).join('\t')] : []), ...rows.map((r) => cols.map((c) => tsvCell(c.get(r))).join('\t'))].join('\n');
}
/** Parses clipboard text from Excel / Sheets / this table: tab-separated, quoted cells ("a\tb", "say ""hi""", embedded line breaks) understood. */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', i = 0, quoted = false, touched = false;
  const t = text.replace(/\r\n?/g, '\n');
  while (i < t.length) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i += 2; continue; } quoted = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === '') { quoted = true; touched = true; i++; continue; }
    if (ch === '\t') { row.push(cell); cell = ''; touched = true; i++; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; touched = false; i++; continue; }
    cell += ch; touched = true; i++;
  }
  if (touched || cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
export type PasteEdit<R> = { row: R; columnId: string; value: string };
/** A planned edit that also says WHICH list item it lands on (the row object can appear twice in a list; searching for it picks the first one). */
export type PasteEditAt<R> = PasteEdit<R> & { r: number };
/** Where pasted text lands: from the active cell down and right, skipping non-editable cells and group rows. A single value fills the whole selection (like Excel). Each edit carries its list index `r`. */
export function planPasteAt<R>(grid: string[][], at: Cell, rowAt: (r: number) => R | null, rowCount: number, cols: { id: string; editable: (row: R) => boolean }[], fill?: Rect): PasteEditAt<R>[] {
  const out: PasteEditAt<R>[] = [];
  const put = (r: number, c: number, v: string) => { const row = rowAt(r); const col = cols[c]; if (row && col && col.editable(row)) out.push({ row, columnId: col.id, value: v, r }); };
  if (grid.length === 1 && grid[0].length === 1 && fill && rectSize(fill) > 1) {
    const n = normRect(fill);
    for (let r = n.r0; r <= n.r1; r++) for (let c = n.c0; c <= n.c1; c++) put(r, c, grid[0][0]);
    return out;
  }
  for (let i = 0; i < grid.length; i++) for (let j = 0; j < grid[i].length; j++) { const r = at.r + i, c = at.c + j; if (r < rowCount && c < cols.length) put(r, c, grid[i][j]); }
  return out;
}
/** planPasteAt without the list index. */
export function planPaste<R>(grid: string[][], at: Cell, rowAt: (r: number) => R | null, rowCount: number, cols: { id: string; editable: (row: R) => boolean }[], fill?: Rect): PasteEdit<R>[] {
  return planPasteAt(grid, at, rowAt, rowCount, cols, fill).map(({ row, columnId, value }) => ({ row, columnId, value }));
}

/* ------------------------------------------------------------------ column state */

export type Pin = 'left' | 'right';
export type ColumnState = {
  /** Column ids in display order (unknown ids are ignored; new columns keep their place at the end). */
  order?: string[];
  hidden?: string[];
  /** 'none' = explicitly unpinned (overrides a column's default pin). */
  pin?: Record<string, Pin | 'none'>;
  widths?: Record<string, number>;
  /** Sort keys (primary first) and grouping. */
  sort?: SortKey[];
  groupBy?: string[];
  density?: string;
  pageSize?: number;
  audit?: boolean;
  json?: Record<string, 'readable' | 'raw'>;
  /** The user's wrap switch per column (only columns with `wrap: 'allowed' | 'default'` read it). */
  wrap?: Record<string, boolean>;
};

/** Visible columns in display order: saved order, hidden removed, then left-pinned, the rest, right-pinned (each keeps its relative order). */
export function resolveColumns<T extends { id: string; pin?: Pin }>(cols: readonly T[], st: ColumnState | undefined): T[] {
  const hidden = new Set(st?.hidden ?? []);
  let ordered = cols.slice();
  if (st?.order?.length) {
    const pos = new Map<string, number>();
    st.order.forEach((id, i) => { if (!pos.has(id)) pos.set(id, i); });
    const known = ordered.filter((c) => pos.has(c.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    const fresh = ordered.filter((c) => !pos.has(c.id));
    ordered = [...known, ...fresh];
  }
  const vis = ordered.filter((c) => !hidden.has(c.id));
  const pinOf = (c: T): Pin | undefined => { const v = st?.pin?.[c.id]; return v === 'none' ? undefined : v ?? c.pin; };
  return [...vis.filter((c) => pinOf(c) === 'left'), ...vis.filter((c) => !pinOf(c)), ...vis.filter((c) => pinOf(c) === 'right')];
}
/** Moves an id within an order list by a delta (-1 = earlier). Ids missing from `order` are appended first. */
export function moveColumn(order: readonly string[], all: readonly string[], id: string, delta: number): string[] {
  const base = [...order.filter((x) => all.includes(x)), ...all.filter((x) => !order.includes(x))];
  const i = base.indexOf(id);
  if (i < 0) return base;
  const j = Math.max(0, Math.min(base.length - 1, i + delta));
  const out = base.slice(); out.splice(i, 1); out.splice(j, 0, id);
  return out;
}
/** Drop `id` where `target` is (before it when moving left, after it when moving right). */
export function dropColumn(order: readonly string[], all: readonly string[], id: string, target: string): string[] {
  if (id === target) return [...order];
  const base = [...order.filter((x) => all.includes(x)), ...all.filter((x) => !order.includes(x))];
  const from = base.indexOf(id), to = base.indexOf(target);
  if (from < 0 || to < 0) return base;
  const out = base.slice(); out.splice(from, 1); out.splice(to, 0, id);
  return out;
}

export type PinLayout = { left: (number | undefined)[]; right: (number | undefined)[]; lastLeft: number; firstRight: number };
/** Sticky offsets for pinned columns. `widths` and `pins` are in display order; leadLeft is the width of the selection / expander columns, trailRight of the actions column. */
export function pinOffsets(widths: readonly number[], pins: readonly (Pin | undefined)[], leadLeft = 0, trailRight = 0): PinLayout {
  const left: (number | undefined)[] = new Array(widths.length).fill(undefined);
  const right: (number | undefined)[] = new Array(widths.length).fill(undefined);
  let x = leadLeft, lastLeft = -1, firstRight = -1;
  for (let i = 0; i < widths.length; i++) if (pins[i] === 'left') { left[i] = x; x += widths[i]; lastLeft = i; }
  x = trailRight;
  for (let i = widths.length - 1; i >= 0; i--) if (pins[i] === 'right') { right[i] = x; x += widths[i]; firstRight = i; }
  return { left, right, lastLeft, firstRight };
}

const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
/** Reads saved state defensively: anything malformed is dropped, never thrown. */
export function parseState(text: string | null | undefined): ColumnState {
  if (!text) return {};
  let j: any;
  try { j = JSON.parse(text); } catch { return {}; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
  const o: ColumnState = {};
  if (isStrArr(j.order)) o.order = j.order;
  if (isStrArr(j.hidden)) o.hidden = j.hidden;
  if (isStrArr(j.groupBy)) o.groupBy = j.groupBy;
  if (j.pin && typeof j.pin === 'object') { const p: Record<string, Pin | 'none'> = {}; for (const [k, v] of Object.entries(j.pin)) if (v === 'left' || v === 'right' || v === 'none') p[k] = v; o.pin = p; }
  if (j.widths && typeof j.widths === 'object') { const w: Record<string, number> = {}; for (const [k, v] of Object.entries(j.widths)) if (typeof v === 'number' && Number.isFinite(v) && v >= 16 && v <= 4000) w[k] = Math.round(v); o.widths = w; }
  if (Array.isArray(j.sort)) o.sort = j.sort.filter((s: any) => s && typeof s.id === 'string' && (s.dir === 'asc' || s.dir === 'desc')).map((s: any) => ({ id: s.id, dir: s.dir }));
  if (typeof j.density === 'string') o.density = j.density;
  if (typeof j.pageSize === 'number' && Number.isFinite(j.pageSize) && j.pageSize >= 0) o.pageSize = j.pageSize;
  if (typeof j.audit === 'boolean') o.audit = j.audit;
  if (j.json && typeof j.json === 'object') { const m: Record<string, 'readable' | 'raw'> = {}; for (const [k, v] of Object.entries(j.json)) if (v === 'readable' || v === 'raw') m[k] = v; o.json = m; }
  if (j.wrap && typeof j.wrap === 'object' && !Array.isArray(j.wrap)) { const m: Record<string, boolean> = {}; for (const [k, v] of Object.entries(j.wrap)) if (typeof v === 'boolean') m[k] = v; if (Object.keys(m).length) o.wrap = m; }
  return o;
}
export const serializeState = (st: ColumnState): string => JSON.stringify(st);
/** True when nothing differs from "no saved layout". */
export const stateIsEmpty = (st: ColumnState) => !(st.order?.length || st.hidden?.length || (st.pin && Object.keys(st.pin).length) || (st.widths && Object.keys(st.widths).length) || st.sort?.length || st.groupBy?.length || st.density || st.pageSize !== undefined || st.audit || (st.json && Object.keys(st.json).length) || (st.wrap && Object.keys(st.wrap).length));

/* ------------------------------------------------------------------ windowing (fixed + variable row heights) */

export type Range = { start: number; end: number };

/** Rows [start, end) to render for a fixed row height: those in [scrollTop, scrollTop + viewport) plus overscan. */
export function windowFixed(count: number, scrollTop: number, viewport: number, rowH: number, overscan = 12): Range {
  if (count <= 0 || rowH <= 0) return { start: 0, end: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowH);
  const last = Math.ceil((Math.max(0, scrollTop) + Math.max(0, viewport)) / rowH);
  const start = Math.max(0, Math.min(count - 1, first) - overscan);
  const end = Math.min(count, Math.max(start + 1, last + overscan));
  return { start, end };
}
/** Prefix offsets for variable heights: offsets[i] = top of row i, offsets[count] = total height. extra(i) adds to row i (an expanded detail row). */
export function buildOffsets(count: number, rowH: number, extra: (i: number) => number): Float64Array {
  const out = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) out[i + 1] = out[i] + rowH + (extra(i) || 0);
  return out;
}
/** Largest i with offsets[i] <= y (binary search). */
export function indexAt(offsets: Float64Array, y: number): number {
  let lo = 0, hi = offsets.length - 2;
  if (hi < 0) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= y) lo = mid; else hi = mid - 1; }
  return lo;
}
export function windowVariable(offsets: Float64Array, scrollTop: number, viewport: number, overscan = 12): Range {
  const count = offsets.length - 1;
  if (count <= 0) return { start: 0, end: 0 };
  const first = indexAt(offsets, Math.max(0, scrollTop));
  const last = indexAt(offsets, Math.max(0, scrollTop) + Math.max(0, viewport)) + 1;
  const start = Math.max(0, first - overscan);
  const end = Math.min(count, Math.max(start + 1, last + overscan));
  return { start, end };
}
/** Widens a window to keep one row (the focused one) mounted when it is near (a few rows of keyboard / wheel travel); far away it is dropped and the grid's tab stop moves to the first rendered row. */
export function keepIndex(r: Range, keep: number | null, count: number, maxGap = 40): Range {
  if (keep === null || keep < 0 || keep >= count) return r;
  if (keep >= r.start && keep < r.end) return r;
  if (keep < r.start && r.start - keep <= maxGap) return { start: keep, end: r.end };
  if (keep >= r.end && keep - r.end < maxGap) return { start: r.start, end: keep + 1 };
  return r;
}

/** A sort model with each column once (the first key for a column wins): a second key on the same column can never change the order. */
export function uniqueSorts<T extends { id: string }>(sorts: readonly T[]): T[] {
  const seen = new Set<string>();
  return sorts.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}
