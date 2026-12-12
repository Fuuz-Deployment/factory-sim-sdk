/*
 * tableStandard: pure rules behind the DenseTable options ported from the MES table standard (`/dataTable/`, DataTable.tsx + tableCore.ts +
 * views.ts + export/exportData.ts), so the last DataTable screens can move to the kit. Every option is opt-in: a table that does not use it
 * behaves as before. See MIGRATION.md "Table standard".
 *
 *   flexShares        column.flex weights: the spare width goes to the flex columns by weight (MES DataTable layout)
 *   wrapOf            column.wrap 'allowed' / 'default' + the user's per-column switch (ColumnState.wrap)
 *   loadedOnlySort    column.serverSortable false under manualSort: the loaded rows are sorted here (MES decision D6)
 *   serverSorts       the sort keys the server can apply (what a screen sends to its flow)
 *   encodeViewParam   ?view= deep-link value: "~" + base64url(JSON layout); decodeViewParam reads it back (validated by parseState)
 *   hrefString        a link cell's href: a string, or { route, query } with `tenant` moved last (MES hrefString)
 *   cellErrorKey      the cellErrors key: "rowKey|columnId"
 *   collectPages      reads an exportFetchAll source (async iterable of pages, or one promise) with a signal and progress
 */
import { parseState, stateIsEmpty, type ColumnState, type SortKey } from './tableModel';

/* ------------------------------------------------------------------ flex weights */

export type FlexItem = { width: number; flex?: number; maxWidth?: number; /** pinned, or sized by the user: keeps its width */ fixed?: boolean };
/** Extra px per column when the table is wider than its columns: flex columns (flex > 0, not fixed) share `spare` by weight, clamped to
 *  maxWidth; every other column gets 0. Returns null when no column takes a weight (the caller keeps its own rule). */
export function flexShares(items: readonly FlexItem[], spare: number): number[] | null {
  let total = 0;
  for (const it of items) if (!it.fixed && (it.flex ?? 0) > 0) total += it.flex!;
  if (total <= 0) return null;
  if (!(spare > 0)) return items.map(() => 0);
  return items.map((it) => {
    if (it.fixed || !((it.flex ?? 0) > 0)) return 0;
    const add = Math.floor((spare * it.flex!) / total);
    return it.maxWidth !== undefined ? Math.max(0, Math.min(add, it.maxWidth - it.width)) : add;
  });
}

/* ------------------------------------------------------------------ wrap */

export type WrapMode = boolean | 'allowed' | 'default';
/** true when the user may switch wrap for this column ('allowed' starts on one line, 'default' starts wrapped). */
export const wrapToggleable = (mode: WrapMode | undefined): boolean => mode === 'allowed' || mode === 'default';
/** Whether a toggleable column wraps now: the user's choice, else its default. undefined for the other columns (their own rule applies). */
export function wrapOf(mode: WrapMode | undefined, user: boolean | undefined): boolean | undefined {
  if (!wrapToggleable(mode)) return undefined;
  return user ?? mode === 'default';
}
/** The next ColumnState.wrap map after the user switched a column (a choice equal to the default is dropped). */
export function setWrapChoice(cur: Readonly<Record<string, boolean>> | undefined, id: string, on: boolean, mode: WrapMode | undefined): Record<string, boolean> | undefined {
  const next = { ...(cur ?? {}) };
  if (on === (mode === 'default')) delete next[id]; else next[id] = on;
  return Object.keys(next).length ? next : undefined;
}

/* ------------------------------------------------------------------ server-sortable columns */

type SortCol = { id: string; serverSortable?: boolean };
/** Under manualSort (server order): true when a sort key is on a column the server cannot sort, so the table sorts the loaded rows itself. */
export function loadedOnlySort(columns: readonly SortCol[], sorts: readonly SortKey[]): boolean {
  return sorts.some((s) => columns.find((c) => c.id === s.id)?.serverSortable === false);
}
/** The sort keys a server query should carry: those on server-sortable columns. */
export function serverSorts(columns: readonly SortCol[], sorts: readonly SortKey[]): SortKey[] {
  return sorts.filter((s) => columns.find((c) => c.id === s.id)?.serverSortable !== false);
}

/* ------------------------------------------------------------------ ?view= */

/** Longest param accepted (a layout is small; anything longer is not one of ours). */
export const VIEW_PARAM_MAX = 8000;
const toB64 = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]); return btoa(bin); };
const fromB64 = (b: string) => { const bin = atob(b); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };
/** The ?view= value of a layout: "~" + base64url(JSON). */
export function encodeViewParam(st: ColumnState): string {
  return '~' + toB64(JSON.stringify(st)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** A layout from a ?view= value ("~..."), validated like a saved layout; null when it is not one. */
export function decodeViewParam(param: string | null | undefined): ColumnState | null {
  if (!param || param[0] !== '~' || param.length > VIEW_PARAM_MAX) return null;
  try {
    const json = fromB64(param.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    JSON.parse(json);
    return parseState(json);
  } catch { return null; }
}
/** What the URL should hold: '' for the default layout, the saved view's name while it is applied unchanged, else the encoded layout. */
export function viewParamFor(st: ColumnState, active: { name: string; state: ColumnState } | null): string {
  if (active && sameLayout(active.state, st)) return active.name;
  if (stateIsEmpty(st)) return '';
  return encodeViewParam(st);
}
const norm = (st: ColumnState) => JSON.stringify(Object.keys(st).sort().reduce<Record<string, unknown>>((o, k) => { const v = (st as Record<string, unknown>)[k]; if (v !== undefined) o[k] = v; return o; }, {}));
export const sameLayout = (a: ColumnState, b: ColumnState) => norm(a) === norm(b);

/* ------------------------------------------------------------------ links */

export type Href = string | { route: string; query?: Record<string, string | number | boolean | null | undefined> } | null | undefined;
/** A link cell's href text: a string as is; a route + query with blank values dropped and `tenant` moved last. */
export function hrefString(h: Href): string | null {
  if (!h) return null;
  if (typeof h === 'string') return h;
  const q = Object.entries(h.query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  q.sort(([a], [b]) => (a === 'tenant' ? 1 : b === 'tenant' ? -1 : 0));
  const qs = q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
  return h.route + (qs ? (h.route.includes('?') ? '&' : '?') + qs : '');
}

/* ------------------------------------------------------------------ cell errors */

export const cellErrorKey = (rowKey: string, columnId: string) => rowKey + '|' + columnId;
/** cellErrors ("rowKey|columnId" -> reason) grouped per row key, for the rows to look up their own cells. */
export function errorsByRow(errors: Readonly<Record<string, string>> | undefined): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  if (!errors) return out;
  for (const [k, msg] of Object.entries(errors)) {
    const at = k.lastIndexOf('|');
    if (at < 0 || !msg) continue;
    const rk = k.slice(0, at), col = k.slice(at + 1);
    const m = out.get(rk) ?? {};
    m[col] = msg;
    out.set(rk, m);
  }
  return out;
}

/* ------------------------------------------------------------------ all matching rows */

/** Offer "Select all N matching" when every loaded row is ticked and the server has more. */
export const offerAllMatching = (o: { enabled: boolean; allLoadedSelected: boolean; loaded: number; total: number | undefined; on: boolean }) =>
  o.enabled && !o.on && o.allLoadedSelected && o.loaded > 0 && o.total !== undefined && o.total > o.loaded;

/* ------------------------------------------------------------------ export of all rows */

/** The query a fetchAll export gets: what the server should apply (sort on server-sortable columns, filter model, search text). */
export type TableQuery<F = unknown> = { sort: SortKey[]; filterModel: F; quickFilter: string };
export type PageSource<R> = AsyncIterable<readonly R[]> | Promise<readonly R[]>;
const isAsyncIterable = <R,>(x: PageSource<R>): x is AsyncIterable<readonly R[]> => typeof (x as AsyncIterable<readonly R[]>)[Symbol.asyncIterator] === 'function';
/** Reads every page (stops when the signal aborts); onPage reports the row count so far. */
export async function collectPages<R>(src: PageSource<R>, signal: AbortSignal, onPage?: (n: number) => void): Promise<{ rows: R[]; aborted: boolean }> {
  const out: R[] = [];
  if (!isAsyncIterable(src)) { const rows = await src; if (!signal.aborted) { for (const r of rows) out.push(r); onPage?.(out.length); } return { rows: out, aborted: signal.aborted }; }
  for await (const page of src) {
    if (signal.aborted) break;
    for (const r of page) out.push(r);
    onPage?.(out.length);
  }
  return { rows: out, aborted: signal.aborted };
}
/** The note under an export of all rows when fewer arrived than the server counted. */
export const truncatedNote = (got: number, expected: number | undefined) =>
  expected !== undefined && got < expected ? `The file has ${got.toLocaleString('en-US')} of ${expected.toLocaleString('en-US')} rows: the server sent fewer rows than it counted.` : '';
