/*
 * featureRegistry: which optional capabilities a table has, chosen per project.
 *
 * Two kinds of feature, one switch:
 *   built-in   capabilities that live inside DenseTable's core code (multi-sort, filtering, grouping, tree, master-detail, editing, clipboard,
 *              range selection, pagination, resize, reorder, pinning, column visibility, column menu, context menu, density, footer aggregates).
 *              They are gated at RUNTIME: switching one off removes its UI, handlers and per-row work (it costs nothing per frame), but the code
 *              is still in the bundle until it is extracted into a module.
 *   module     capabilities that live in tables/features/<name>.tsx. They are NOT imported by the core, so tools/flatten.cjs does not bundle them
 *              into a screen that does not import them. A screen opts in by importing the module and passing it:
 *                import { exportFeature } (the module file tables/features/exportFeature.tsx)
 *                <DenseTable features={[exportFeature]} ... />          // or createGrid({ features: [exportFeature] })
 *
 * Selection forms (all optional; the default is "every built-in on, no modules"):
 *   features={[exportFeature, cellsFeature]}                              register modules
 *   features={{ grouping: false, treeData: false }}                        toggle built-ins (and registered modules) by id
 *   features={{ modules: [exportFeature], toggle: { editing: false }, only: ['sort', 'selection'] }}   `only` switches every other built-in off
 * A TableFeatureProvider supplies the project default; a table's own `features` prop is merged over it (modules unioned, toggles override).
 *
 * Modules never import each other: a module that needs another declares it in `requires`; resolveFeatures enables built-ins it needs and reports a
 * problem (and leaves the module off) when a required module is not registered.
 */
import { createContext, createElement, Fragment, useContext, useMemo, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import type { MenuEntry } from './tableMenus';
import type { ColFilter, ColumnState, ExportCol, ModelColumn, ViewShaper } from './tableModel';
import type { FilterModel, FilterOperator, FilterType } from './filterModel';
import type { PageSource, TableQuery } from './tableStandard';

export type FeatureDef = { id: string; label: string; defaultOn: boolean; requires?: string[]; description?: string };

/** What the table gives a feature module. Stable shape: modules depend only on this, never on DenseTable internals. */
export interface FeatureHost {
  label: string;
  /** Persistence key of the table (null when stateKey is false) and the storage the table uses. */
  stateKey: string | null;
  storage: { get: (k: string) => string | null; set: (k: string, v: string) => void };
  /** All columns (visible or not), in definition order. */
  columns: { id: string; header: string; hideable: boolean; defaultPin?: 'left' | 'right' }[];
  /** Layout state (order / hidden / pin / widths / density...) + current sort / grouping. */
  state: ColumnState;
  patchState: (patch: Partial<ColumnState>) => void;
  /** Replace the whole layout (+ sort / grouping): used by saved views. */
  applyState: (s: ColumnState) => void;
  /** Filter panel model (null when the table has no filtering) and the columns it can filter. */
  filters: { model: FilterModel; set: (m: FilterModel) => void; columns: { id: string; header: string; type: FilterType; options?: { value: string; label: string }[]; operators: FilterOperator[] }[] } | null;
  /** Aggregation model: which function each column totals with (footer and group headings). null when the table has no aggregation. */
  aggregation: { model: Record<string, string>; set: (m: Record<string, string>) => void; functions: string[]; columns: { id: string; header: string; numeric: boolean; fn?: string }[] } | null;
  /** Rows as shown (filter, sort, group order) and the columns that export. */
  exportShape: () => { rows: any[]; cols: ExportCol[] };
  /** Actions a cell / context menu can run (copy, filter on a value, group, row actions, the options menu entries of the other modules). */
  cell: {
    copyText: (text: string, okMessage?: string) => void;
    copyRow: (row: any) => void;
    copyRange: () => void;
    copyTable: () => void;
    filterValue: (columnId: string, text: string, keep: boolean) => void;
    groupBy: (columnId: string) => void;
    rowActions: (row: any) => { label: string; run: () => void }[];
    optionsMenu: () => MenuEntry[];
  };
  /** The column-menu description of a column (null when the column has none). */
  column: (id: string) => ColumnMenuProps | null;
  /** Applies an edit programmatically through the same validation / save path as a user edit. Resolves false when it was rejected. */
  edit: (rowKey: string, columnId: string, value: unknown, opts?: { record?: boolean }) => Promise<boolean>;
  /** The table's raw rows (identity changes when the data changes) and a raw value reader, for modules that need column statistics. Optional: a host may omit them. */
  rows?: readonly any[];
  valueOf?: (row: any, columnId: string) => unknown;
  /** Short status message (also announced to screen readers). */
  flash: (msg: string) => void;
  /** Elements that anchor popovers. */
  anchor: () => HTMLElement | null;
  /** Row count shown / total, for notes in exported files. */
  note: () => string;
  /** The table's `viewParam` prop (?view= deep links, read by the views module). Optional: a host may omit it. */
  viewParam?: ViewParamOptions;
  /** The table's `exportFetchAll` prop with the query it gets and the server's row count (read by the export module). Optional. */
  exportAll?: { fetchAll: ExportFetchAll<unknown>; query: () => TableQuery<FilterModel>; totalRows?: number };
}
/** ?view= route parameter: `initial` is the parameter the screen read from its route; `onChange` gets the new value (debounced) so the screen can
 *  put it in its route; `link` makes a shareable URL from a value (adds "Copy link to this view" to the Views menu). */
export type ViewParamOptions = { initial?: string | null; onChange?: (param: string) => void; link?: (param: string) => string };
/** Server "all rows" export: the screen pages through its flow for the query and yields the pages (or resolves all rows at once). Never called by the table on its own. */
export type ExportFetchAll<R> = (query: TableQuery<FilterModel>, ctx: { signal: AbortSignal }) => PageSource<R>;
/** The cell under a right-click, with what a menu needs to decide its entries. */
export type ContextCell = { row: any; rowKey: string; rowIndex: number; columnId: string; columnHeader: string; text: string; /** cells in the selected range containing this cell (1 = none) */ rangeSize: number; inRange: boolean; /** rows ticked in the selection column */ selectedRows: number; canFilter: boolean; canGroup: boolean };
/** Everything the column menu needs about one column (the menu module renders it; the core owns the state behind every callback). */
export type ColumnMenuProps = {
  title: string; description?: string; fieldName: string; wide: boolean; onSelectColumn?: () => void;
  kind: 'text' | 'number' | 'date'; filterable: boolean; filter: ColFilter | undefined; onFilter: (f: ColFilter | undefined) => void; values: () => string[];
  sortable: boolean; sortDir: 'asc' | 'desc' | null; onSort: (dir: 'asc' | 'desc' | null, add: boolean) => void;
  canGroup: boolean; grouped: boolean; onGroup: () => void;
  pin?: 'left' | 'right' | null; onPin?: (p: 'left' | 'right' | null) => void; onMove?: (delta: -1 | 1) => void; onHide?: () => void; onAutosize?: () => void;
  /** JSON column (jsonColumns module): the current view and its switch. */
  json?: 'readable' | 'raw'; onJson?: (m: 'readable' | 'raw') => void;
  /** Wrap switch (columns with `wrap: 'allowed' | 'default'`): wrapped now, and its setter. */
  wrap?: boolean; onWrap?: (on: boolean) => void;
};
/** What a column transform (TableFeature.useColumns) is told. `props` is the table's props object (read-only: a module reads its own prop, e.g. `audit`). */
export type ColumnsCtx = { rows: readonly any[]; label: string; stateKey: string | null; storage: { get: (k: string) => string | null; set: (k: string, v: string) => void; remove?: (k: string) => void }; tools: boolean; props: Readonly<Record<string, any>> };
/** A column transform's answer: the columns the table uses from here on, plus slots of the same module (they are merged with its useSlots). */
export type ColumnsResult = { columns: any[]; slots?: FeatureSlots };
/** What a heading tells a module that decorates it. */
export type HeaderInfo = { id: string; header: string; description?: string; filterActive: boolean; hasMenu: boolean };
export type EditEvent = { rowKey: string; columnId: string; oldValue: unknown; newValue: unknown; /** edits made by one paste or fill share a batch id (undo reverts them together) */ batch?: string };
export type FeatureSlots = {
  /** Extra content in a heading, after the sort control (the column menu's funnel). */
  headerExtras?: (c: HeaderInfo) => ReactNode;
  /** A heading was right-clicked, or Alt+Down / the Menu key was pressed on it: return true when handled (the table then prevents the default). */
  onHeaderContextMenu?: (id: string, el: HTMLElement) => boolean | void;
  /** Items in the toolbar row (right side of the search / sort / group bar), e.g. a density switch. Rendered after the table's own controls. */
  toolbarItems?: () => ReactNode;
  /** Content for the heading's FILTER ROW under this column (a row appears when any column or module provides one). */
  headerFilter?: (c: HeaderInfo) => ReactNode;
  /** Inline style for a data cell (conditional formatting). Called for every rendered cell; return undefined for none. Modules' styles merge in registration order. */
  cellStyle?: (cell: { row: any; columnId: string; value: unknown; text: string }) => CSSProperties | undefined;
  /** Right-click menu entries for a cell. With no module providing any, the table has no cell context menu (the browser's own menu shows). */
  contextMenuItems?: (cell: ContextCell) => MenuEntry[];
  /** A header over the right-click menu of a cell (the audit module's "Created ... by ..."): the first module that returns one wins. */
  contextMenuHeader?: (cell: ContextCell) => ReactNode | null | undefined;
  /** Extra props of a column's menu (merged over FeatureHost.column(id): the JSON view switch). */
  columnMenu?: (columnId: string) => Partial<ColumnMenuProps> | null | undefined;
  /** Keys of tableMenus FEATURES this module adds to "What can this table do?". */
  helpKeys?: string[];
  /** "Reset view" was chosen: drop the module's own view choices (the audit switch, JSON views). */
  onReset?: () => void;
  /** Called after every successful user edit (not for edits the module applies itself with host.edit(..., { record: false })). */
  onEdit?: (e: EditEvent) => void;
  /** Grid key handler: return true when the key was handled (the table then prevents the default). Runs before the table's own keys. */
  onKeyDown?: (e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; target: EventTarget | null }) => boolean;
  /** Entries added to the table options (⋮) menu. */
  menu?: MenuEntry[];
  /** Rendered once inside the table root (dialogs, popovers). */
  root?: ReactNode;
};
export type CellRenderFn = (spec: { type: string; [k: string]: any }, value: unknown, text: string | undefined, row: any, header?: string) => ReactNode | undefined;
/** What a selection transform may ask about the rows (tree mode). */
export type SelectionCtx = { parentOf: (key: string) => string | null; childrenOf: (key: string) => string[] };
/** What the table tells a view engine (a module that computes filter + sort off the synchronous path). */
export type ViewEngineInput<R = any> = {
  rows: readonly R[];
  columns: ModelColumn<R>[];
  rowKey: (row: R, index: number) => string;
  sorts: { id: string; dir: 'asc' | 'desc' }[];
  manualSort?: boolean;
  filterModel: FilterModel;
  filterTypes: Record<string, FilterType>;
  /** true when filtering this field reads the same raw value the engine sorts on and uses the standard operators (no filterValue / custom operators) */
  plainFilter: (field: string) => boolean;
  rowLimit?: number;
  /** things only the synchronous path can do: when any is set the engine must return null */
  quick: string; columnFilters: boolean; grouped: boolean; tree: boolean; serverFilter: boolean;
};
/** A view computed off the synchronous memo. `result` is null until the first answer; while `pending` the previous result stays on screen. */
export type ViewEngineResult<R = any> = {
  result: { /** matching rows in display order; null = every row in source order */ idx: Uint32Array | null; matched: number; /** the rows `idx` points into */ rows: readonly R[]; /** footer aggregate computed from typed columns; undefined = ask the rows instead; null = nothing to show */ aggregate?: (columnId: string, kind: string) => number | null | undefined } | null;
  pending: boolean;
  /** 0..1 */ progress: number;
  phase?: string;
  /** stops the running computation; the table then clears the sort and filters that were being applied */
  cancel: () => void;
  /** short note (for example "worker unavailable, computing on the main thread") */
  notice?: string | null;
};
export interface TableFeature extends FeatureDef {
  /** Column transform: called every render (hooks allowed, registration order, BEFORE useSlots) with the columns so far (the screen's columns plus
   *  services.useExtraColumns); returns the columns the table uses (memoize them) and optional slots. Used by the audit and jsonColumns modules. */
  useColumns?: (columns: any[], ctx: ColumnsCtx) => ColumnsResult;
  /** Optional view engine: called every render of a table that has this feature (hooks allowed). Return null to decline (the table computes the view synchronously). The first module that returns a result wins. */
  useViewEngine?: (input: ViewEngineInput) => ViewEngineResult | null;
  /** Runs on every user selection gesture (click, Space, range, select all): returns the selection to store. Modules apply in registration order. */
  /** True when the module's slots provide `headerFilter` (the table must know before it renders the slots, to reserve the filter row). */
  headerFilterRow?: boolean;
  /** View shaper: turns the filtered + sorted rows into something other than a flat list (tree rows, group headings). Tried in registration order before the flat list; return null to decline. */
  shaper?: ViewShaper<any>;
  /** Group headings get a checkbox that selects / clears every row of the group (selection modules). */
  selectableGroups?: boolean;
  transformSelection?: (next: Set<string>, prev: ReadonlySet<string>, ctx: SelectionCtx) => Set<string>;
  /** Called every render of a table that has this feature, in registration order (the list is fixed for the table's lifetime: hooks are allowed). */
  useSlots?: (host: FeatureHost) => FeatureSlots;
  /** Renders `column.cell` specs by type (cells module). Return undefined for a type it does not know. */
  renderCell?: CellRenderFn;
}
export const defineFeature = <T extends TableFeature>(f: T): T => f;

/** Two slot sets of ONE module (from useColumns and useSlots) as one: list members are concatenated, function members run both (first answer wins for the ones that return a value). */
export function mergeSlots(a: FeatureSlots | undefined, b: FeatureSlots): FeatureSlots {
  if (!a) return b;
  const out: FeatureSlots = { ...a, ...b };
  if (a.menu && b.menu) out.menu = [...a.menu, ...b.menu];
  if (a.helpKeys && b.helpKeys) out.helpKeys = [...a.helpKeys, ...b.helpKeys];
  if (a.contextMenuItems && b.contextMenuItems) { const x = a.contextMenuItems, y = b.contextMenuItems; out.contextMenuItems = (c) => [...x(c), ...y(c)]; }
  if (a.contextMenuHeader && b.contextMenuHeader) { const x = a.contextMenuHeader, y = b.contextMenuHeader; out.contextMenuHeader = (c) => x(c) ?? y(c); }
  if (a.columnMenu && b.columnMenu) { const x = a.columnMenu, y = b.columnMenu; out.columnMenu = (id) => { const p = x(id), q = y(id); return p || q ? { ...(p ?? {}), ...(q ?? {}) } : null; }; }
  if (a.onReset && b.onReset) { const x = a.onReset, y = b.onReset; out.onReset = () => { x(); y(); }; }
  if (a.root && b.root) out.root = createElement(Fragment, null, a.root, b.root);
  return out;
}

export const BUILTIN_FEATURES: FeatureDef[] = [
  { id: 'sort', label: 'Sorting', defaultOn: true, description: 'Click a heading to sort.' },
  { id: 'multiSort', label: 'Multi-sort', defaultOn: true, requires: ['sort'], description: 'Shift-click adds a sort key; sort chips.' },
  { id: 'selection', label: 'Row selection', defaultOn: true, description: 'Checkbox column, Space, Shift-range, Ctrl+A.' },
  { id: 'filtering', label: 'Column filters', defaultOn: true, description: 'Operator + value, value sets.' },
  { id: 'quickFilter', label: 'Quick filter', defaultOn: true, description: 'Search box over every column.' },
  { id: 'footerAggregates', label: 'Footer aggregates', defaultOn: true, description: 'Totals row.' },
  { id: 'masterDetail', label: 'Master-detail', defaultOn: true, description: 'Expandable detail rows.' },
  { id: 'editing', label: 'Cell editing', defaultOn: true, description: 'In-place editors with validation.' },
  { id: 'clipboard', label: 'Clipboard', defaultOn: true, description: 'Copy cells / rows; paste into editable cells.' },
  { id: 'rangeSelection', label: 'Cell range selection', defaultOn: true, description: 'Drag / Shift+arrows ranges, selection totals.' },
  { id: 'pagination', label: 'Pagination', defaultOn: true, description: 'Pager and rows-per-page.' },
  { id: 'infiniteLoading', label: 'Infinite / lazy loading', defaultOn: true, description: 'onEndReached / fetch more.' },
  { id: 'fill', label: 'Fill (Ctrl+D / Ctrl+R / fill handle)', defaultOn: true, requires: ['editing', 'rangeSelection'], description: 'Fill a range from its first row / column, or drag the handle to extend.' },
  { id: 'stickyGroups', label: 'Sticky group headings', defaultOn: true, description: 'Group headings stay at the top while their rows scroll.' },
  { id: 'rowReorder', label: 'Row reorder', defaultOn: true, description: 'Drag handle and Alt+Arrow Up / Down (needs onRowOrderChange).' },
  { id: 'columnResize', label: 'Column resize', defaultOn: true, description: 'Drag or keyboard resize, auto-fit.' },
  { id: 'columnReorder', label: 'Column reorder', defaultOn: true, description: 'Drag, Alt+arrows, menu.' },
  { id: 'columnPinning', label: 'Column pinning', defaultOn: true, description: 'Pin left / right.' },
  { id: 'columnVisibility', label: 'Column visibility', defaultOn: true, description: 'Hide from the column menu.' },
  { id: 'density', label: 'Density', defaultOn: true, description: 'Dense / standard / touch / large.' },
  { id: 'responsive', label: 'Responsive layout', defaultOn: true, description: 'Compact toolbar, pinned first column, card rows.' },
];

export type FeatureSelection = TableFeature[] | Record<string, boolean> | { modules?: TableFeature[]; toggle?: Record<string, boolean>; only?: string[] };
type Normalized = { modules: TableFeature[]; toggle: Record<string, boolean>; only?: string[] };

function normalize(sel: FeatureSelection | undefined): Normalized {
  if (!sel) return { modules: [], toggle: {} };
  if (Array.isArray(sel)) return { modules: sel, toggle: {} };
  const o = sel as any;
  if (Array.isArray(o.modules) || (o.toggle && typeof o.toggle === 'object') || Array.isArray(o.only)) return { modules: o.modules ?? [], toggle: o.toggle ?? {}, only: o.only };
  return { modules: [], toggle: o as Record<string, boolean> };
}
/** Provider selection first, the table's own on top: modules unioned by id, toggles overridden, `only` from the most specific. */
export function mergeSelections(base: FeatureSelection | undefined, over: FeatureSelection | undefined): Normalized {
  const a = normalize(base), b = normalize(over);
  const byId = new Map<string, TableFeature>();
  [...a.modules, ...b.modules].forEach((m) => byId.set(m.id, m));
  return { modules: Array.from(byId.values()), toggle: { ...a.toggle, ...b.toggle }, only: b.only ?? a.only };
}

export type FeatureSet = {
  /** Enabled feature ids (built-ins and modules). */
  enabled: ReadonlySet<string>;
  /** Enabled modules in registration order. */
  modules: TableFeature[];
  has: (id: string) => boolean;
  /** Human-readable configuration problems (missing dependency, unknown id, cycle). Empty when fine. */
  problems: string[];
};

export function resolveFeatures(sel: FeatureSelection | undefined, defs: FeatureDef[] = BUILTIN_FEATURES): FeatureSet {
  const n = normalize(sel);
  return resolveNormalized(n, defs);
}
function resolveNormalized(n: Normalized, defs: FeatureDef[] = BUILTIN_FEATURES): FeatureSet {
  const problems: string[] = [];
  const all = new Map<string, FeatureDef>();
  defs.forEach((d) => all.set(d.id, d));
  const mods = new Map<string, TableFeature>();
  n.modules.forEach((m) => { if (mods.has(m.id) || all.has(m.id)) problems.push(`duplicate feature id "${m.id}"`); mods.set(m.id, m); all.set(m.id, m); });
  const want = new Set<string>();
  const builtinIds = new Set(defs.map((d) => d.id));
  for (const d of all.values()) {
    const isBuiltin = builtinIds.has(d.id);
    let on = isBuiltin ? d.defaultOn : true; // a registered module is on unless switched off
    if (!isBuiltin && !d.defaultOn) on = false;
    if (n.only && isBuiltin) on = n.only.includes(d.id);
    const t = n.toggle[d.id];
    if (t !== undefined) on = t;
    if (on) want.add(d.id);
  }
  for (const id of Object.keys(n.toggle)) if (!all.has(id)) problems.push(`unknown feature "${id}" (is its module registered?)`);
  // dependency closure: a feature needs everything it requires; missing / disabled-by-toggle requirements disable the feature
  const state = new Map<string, 'visiting' | 'ok' | 'bad'>();
  const visit = (id: string): boolean => {
    const s = state.get(id);
    if (s === 'ok') return true;
    if (s === 'bad') return false;
    if (s === 'visiting') { problems.push(`dependency cycle through "${id}"`); state.set(id, 'bad'); return false; }
    state.set(id, 'visiting');
    const d = all.get(id)!;
    let ok = true;
    for (const r of d.requires ?? []) {
      const rd = all.get(r);
      if (!rd) { problems.push(`"${id}" requires "${r}", which is not registered`); ok = false; continue; }
      if (!want.has(r)) {
        if (builtinIds.has(r) && n.toggle[r] !== false) want.add(r); // pull in a built-in the user did not forbid
        else { problems.push(`"${id}" requires "${r}", which is off`); ok = false; continue; }
      }
      if (!visit(r)) ok = false;
    }
    state.set(id, ok ? 'ok' : 'bad');
    return ok;
  };
  for (const id of Array.from(want)) visit(id);
  const enabled = new Set<string>();
  for (const id of want) if (state.get(id) === 'ok') enabled.add(id);
  return { enabled, modules: Array.from(mods.values()).filter((m) => enabled.has(m.id)), has: (id) => enabled.has(id), problems };
}

const Ctx = createContext<FeatureSelection | undefined>(undefined);
/** The project default: every DenseTable / BigTable below it starts from this selection. */
export function TableFeatureProvider({ features, children }: { features: FeatureSelection; children: ReactNode }) {
  return createElement(Ctx.Provider, { value: features }, children);
}
/** Resolved features of a table: provider default merged with the table's own `features` prop. */
export function useFeatureSet(own?: FeatureSelection): FeatureSet {
  const base = useContext(Ctx);
  return useMemo(() => resolveNormalized(mergeSelections(base, own)), [base, own]);
}
export type { ComponentType };
