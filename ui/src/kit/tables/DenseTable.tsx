/*
 * DenseTable (kit edition): the dense, virtualized data grid for sandbox screens.
 *
 * Refined copy of apps/qms-compliance/_shared/denseTable/DenseTable.tsx. Sort / filter / group / aggregate / tree / selection / range /
 * pinning / column state live in the headless ./tableModel (pure, unit-tested); this file is rendering + interaction only.
 * Data and settings come in through props and ./tableServices (no flows, no globals). See MIGRATION.md for the old -> new differences
 * and AUDIT.md for why.
 *
 *   semantics    role=grid (treegrid for tree rows), columnheader / row / gridcell, aria-sort, aria-rowcount / colcount / rowindex,
 *                aria-selected, aria-expanded + aria-level, aria-busy, a polite live region for sort / filter / selection / copy
 *   keyboard     roving tabindex: ONE body tab stop (the active cell) + ONE heading tab stop. Arrows, Home / End, Ctrl+Home / End,
 *                PageUp / PageDown, Space = select row, Enter / F2 = edit or open, Esc, Ctrl+A, Shift+arrows = cell range, Ctrl+C / Ctrl+V
 *   columns      resize (pointer + keyboard), reorder (drag + Alt+arrows + menu), pin left / right, show / hide, auto-fit, wrap, multi-sort,
 *                column filters, quick filter, grouping with aggregates, footer totals, tree rows, detail rows, in-cell renderers
 *   state        sort / group / widths / order / hidden / pins persist per `stateKey` (localStorage in try/catch, or services.storage); named views
 *   panel        optional `sidePanel` slides in beside the table (table + slide-in-panel CRUD pattern)
 */
/* Limits (scale): densetable, densetable-all. Recommended / hard maximum, what happens beyond, and the pattern for bigger data are in limits.ts and LIMITS.md (measured with tools/scaleLab.cjs); the component warns once per instance and shows a small notice (onLimitExceeded) when data goes past the recommended size. */
import { Fragment, isValidElement, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Checkbox from '@mui/material@5.18.0/Checkbox';
import Chip from '@mui/material@5.18.0/Chip';
import Dialog from '@mui/material@5.18.0/Dialog';
import DialogActions from '@mui/material@5.18.0/DialogActions';
import DialogContent from '@mui/material@5.18.0/DialogContent';
import DialogTitle from '@mui/material@5.18.0/DialogTitle';
import IconButton from '@mui/material@5.18.0/IconButton';
import InputBase from '@mui/material@5.18.0/InputBase';
import LinearProgress from '@mui/material@5.18.0/LinearProgress';
import Paper from '@mui/material@5.18.0/Paper';
import Popover from '@mui/material@5.18.0/Popover';
import SvgIcon from '@mui/material@5.18.0/SvgIcon';
import TextField from '@mui/material@5.18.0/TextField';
import Typography from '@mui/material@5.18.0/Typography';
import { alpha, useTheme, type SxProps, type Theme } from '@mui/material@5.18.0/styles';
import { composeItems, lazyItems } from './lazyItems';
import { groupIndex, stickyChain } from './stickyGroups';
import { dropIndex, moveItem, reorderBlock } from './rowReorder';
import { buildHeaderRows, initialClosed, legacyGroups, type ColumnGroup, type GroupShowing } from './columnGroups';
import { planFillHandle, planFillRange, type FillCell } from './fillLogic';
import { autosizeWidths, type AutosizeOptions } from './autosize';
import {
  BLANK, AGGREGATION_FUNCTIONS, aggregate, buildView, uniqueSorts, type ViewResult, buildOffsets, collate, dropColumn, extendRect, filterOn, isBlank, keepIndex, makeHaystack, moveColumn, navigate, nextSort, normRect, parseState, parseTsv, pinOffsets, planPasteAt,
  rangeKeys, rectHas, rectSize, resolveColumns, selectState, selectionStats, serializeState, stateIsEmpty, testFilter, toTsv, toggleKey, windowFixed, windowVariable,
  flipArrowKey, type Cell, type CellValue, type ExportCol, type ColFilter, type ColumnState, type FilterKind, type ModelColumn, type Pin, type Rect, type SortKey, type SortState, type Summary, type SummaryKind, type TreeSpec, type ViewItem, type GroupItem, type RowItem,
} from './tableModel';
import { copyText } from './tableClipboard';
import { GridEventBus, parseGridState, type GridApi, type GridState } from './gridApi';
import { getColumnType, parseForType, type ColumnTypeName } from './columnTypes';
import { compileFilterModel, colFilterToItems, withMenuItems, parseFilterModel, operatorsFor, EMPTY_FILTER_MODEL, type FilterModel, type FilterOperator, type FilterType } from './filterModel';
import { useFeatureSet, mergeSlots, type ViewEngineResult, type FeatureSlots, type ContextCell, type SelectionCtx, type FeatureHost, type FeatureSelection, type CellRenderFn, type ColumnsCtx } from './featureRegistry';
import { asJsonColumn, jsonApplied, jsonLineCount, type JsonMode } from './jsonCells';
import type { AuditInfo } from './auditColumns';
import { sampleTexts } from './autosize';
import { useTableServices, TableServicesProvider, type ResolvedServices } from './tableServices';
import type { LocaleText } from './localeText';
import {
  ChevronIcon, ConfirmDialog, ContextMenu, DENSITIES, DragIcon, FunnelIcon, GroupIcon, HeadIconButton, MoreIcon, PagerBar, POPUP_PAPER_SX, SCROLL_SX, TableHelp, CellEditor, matchRule, useTap,
  type BulkAction, type CellRule, type Density, type EditorKind, type MenuEntry, type RowAction,
} from './tableMenus';
import { SkeletonRows, ErrorState, NoMatches, EmptyState, StaleBanner } from './tableStates';
import { saveWithSetter, type LatestRows } from './rowUpdate';
import { trackPointerDrag, type PointerDragHandle } from './pointerDrag';
import { cellBorder, countText, fmtCount, DenseFooter } from './tableFrame';
import { useScaleCheck, ScaleNotice } from '../scaleNotice';
import type { ScaleResult } from '../limits';
import { pushAll } from '../safeMath';
import { errorsByRow, flexShares, hrefString, loadedOnlySort, offerAllMatching, serverSorts, setWrapChoice, wrapOf, wrapToggleable, type Href, type WrapMode } from './tableStandard';
import type { ExportFetchAll, ViewParamOptions } from './featureRegistry';

export type { BulkAction, CellRule, RowAction, Density, EditorKind } from './tableMenus';
export { when } from './tableMenus';
export type { ColFilter, FilterKind, SortDir, SortKey, SortState, SummaryKind, Pin, ColumnState, TreeSpec } from './tableModel';
export { nextSort, sortRows, matchText } from './tableModel';
export { countText, fmtCount, shortDateTime, PageFrame, PageInfo, DenseFooter, DenseFilterInput, denseNestedSx, cellBorder } from './tableFrame';
export { EmptyState, ErrorState, NoMatches, StaleBanner, SkeletonRows, ageText, clockText, errorText } from './tableStates';
export type { AuditInfo } from './auditColumns';
export type { JsonMode } from './jsonCells';
export { TableServicesProvider, useTableServices, type TableServices } from './tableServices';
export { serverSorts, hrefString, cellErrorKey, encodeViewParam, decodeViewParam, type Href, type TableQuery, type WrapMode } from './tableStandard';
export type { ExportFetchAll, ViewParamOptions } from './featureRegistry';

export const ROW_H = 32;
export const HEAD_H = 32;
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
export type Tone = 'error' | 'warning' | 'info' | 'success';

export type DenseColumn<R> = Omit<ModelColumn<R>, 'text'> & {
  header: ReactNode;
  /** px (number) or any CSS width. Omit for a flexible column that takes the remaining width (minWidth, default 120). Pinned columns use a number. */
  width?: number | string;
  minWidth?: number;
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  /** An explicit exception to the theme font ('mono' = monospace: part numbers that must align). */
  font?: 'mono';
  /** The MES name for `font: 'mono'` (an alias). The deployed MES table ignored it (every MES table uses the theme font): `monoColumns="ignore"` on the table does the same. */
  mono?: boolean;
  /** The column holds JSON (an object / array, or JSON text): 'readable' = line-broken "key: value" lines, 'raw' = the JSON text (monospace). Sort, filter, copy
   *  and export see the shown text; a readable JSON cell is not edited in place. `false` = never JSON. Detection from the data and the user's per-column
   *  switch (the MES default) come with the `jsonColumns` module (features/jsonColumnsFeature.ts). */
  json?: JsonMode | false;
  /** Fit the width to the content once, when the first rows arrive (the MES table standard's best fit: first 1,000 rows, an even spread of the rest and
   *  the 50 longest texts). A width the user set wins. */
  bestFit?: boolean;
  /** Hidden until the user shows it (Columns panel, column menu); a saved layout or a controlled columnVisibilityModel wins. */
  defaultHidden?: boolean;
  /** Cell content (keep it single-line). */
  render?: (row: R, index: number) => ReactNode;
  /** An actions column: this column shows the row's actions (up to two buttons, the rest in a menu), like `rowActions` but placed where you put the column (set `inline` on the actions to show them as buttons). Pair it with a blank `header` and `width`. Not sortable or filterable. */
  actions?: (row: R) => RowAction<R>[];
  /** In-cell renderer fed by `value` (bar, progress, badge, status, sparkline): needs the cells feature (features/cellsFeature.tsx); without it the plain text shows. `render` wins when both are set. */
  cell?: { type: string; [k: string]: any };
  /** Tooltip of the cell (native title). Default: the value as text. */
  title?: (row: R) => string | null | undefined;
  sortable?: boolean;
  filter?: ReactNode;
  headerTitle?: string;
  /** true = wrapped (taller rows), false = one line. 'allowed' = one line, and the user may switch wrap on (column menu); 'default' = wrapped, the user
   *  may switch it off. The user's choice is saved with the layout. Unset: long-text headings (Description, Notes...) wrap. */
  wrap?: WrapMode;
  /** Share of the spare width (the MES table standard's flex weight). When any visible column has a weight, the spare width goes to the weighted
   *  columns only, in proportion to their weights (clamped to maxWidth); a width the user set, or a pinned column, keeps its width. */
  flex?: number;
  /** With `manualSort` (the server sorts): false = the server cannot sort on this column, so a sort on it is applied to the loaded rows and the
   *  sort bar says so. Send `serverSorts(columns, sort)` to the server. */
  serverSortable?: boolean;
  /** A link cell: the cell text is a link; clicking it (or Enter on the cell) calls the table's `onNavigate(href, row)`. A string, or
   *  { route, query } (blank values dropped, `tenant` last). Ignored when `render` is set. */
  href?: (row: R) => Href;
  /** Hover text of the column heading. Default: the model's field description (services.describeFields). */
  description?: string;
  field?: string;
  filterable?: boolean;
  exportValue?: (row: R) => unknown;
  groupable?: boolean;
  group?: string;
  /** With a column group that is collapsible: 'open' = shown only while none of its groups is collapsed, 'closed' = only while one is, unset = always. */
  groupShowing?: GroupShowing;
  allowBlank?: boolean;
  editable?: boolean | ((row: R) => boolean);
  editor?: EditorKind;
  options?: { value: string; label: string }[];
  /** Runs before an edit is saved: return a sentence to reject it (shown on the cell and announced). May be async (server check): the cell shows busy meanwhile. */
  validate?: (value: unknown, row: R) => string | null | undefined | void | Promise<string | null | undefined | void>;
  /** Your own editor for this column: call commit(value) to save, cancel() to leave. Replaces the type's editor. */
  renderEditCell?: (p: { value: unknown; row: R; column: DenseColumn<R>; commit: (v: unknown) => void; cancel: () => void }) => ReactNode;
  rules?: CellRule<R>[];
  format?: 'date' | 'datetime' | 'time' | false;
  /** Heading alignment when it should differ from the cells' (default: the column's align). */
  headerAlign?: 'left' | 'right' | 'center';
  /** Upper bound of the column's width in px (resize and auto-fit respect it). */
  maxWidth?: number;
  /** Pin to an edge by default (the user can change it: column menu / Columns panel). */
  pin?: Pin;
  /** false = no resize handle. */
  resizable?: boolean;
  /** false = the user cannot hide this column. */
  hideable?: boolean;
  /** Column type: drives the filter operators, the cell text and the editor (string, longText, number, date, dateTime, boolean, singleSelect, multiSelect). Default: inferred from the data. */
  type?: ColumnTypeName;
  /** Display text of the value (after the type's own formatting is skipped). */
  valueFormatter?: (value: any, row: R) => string;
  /** Editing: builds the updated ROW from the edited value; the table then calls `processRowUpdate(newRow, oldRow)` instead of `onCellEdit`. */
  valueSetter?: (value: any, row: R) => R;
  /** Filter operators of this column (replace the type's list, or extend it with `filterOperatorsExtra`). */
  filterOperators?: FilterOperator[];
  filterOperatorsExtra?: FilterOperator[];
  /** Saves a value itself (custom fields supply this through services.useExtraColumns). Takes the place of onCellEdit. */
  save?: (row: R, value: unknown) => void | Promise<void>;
};

export type DenseTableProps<R> = {
  /** Called once per instance when the row count is beyond the measured recommended size (see limits.ts, LIMITS.md). */
  onLimitExceeded?: (r: ScaleResult) => void;
  rows: readonly R[];
  columns: DenseColumn<R>[];
  /** Stable key of a row. `index` is the row's index in `rows` (stable under sort / filter). */
  rowKey: (row: R, index: number) => string;
  /** Accessible name of the table. */
  label: string;
  rowHeight?: number;
  overscan?: number;
  totalRows?: number;
  /** First load (no rows yet): skeleton rows at the final column layout. With rows on screen it behaves like `refreshing`. */
  loading?: boolean;
  /** Refetch with rows on screen: the rows stay, dimmed, with a slim progress bar (aria-busy). */
  refreshing?: boolean;
  loadingState?: ReactNode;
  error?: ReactNode;
  /** Retry button of the error state / stale banner. */
  onRetry?: () => void;
  /** The rows shown are older than the last refresh (it failed): a banner, the rows stay usable. */
  stale?: { since?: number; message?: ReactNode; onRefresh?: () => void };
  empty?: ReactNode;
  sort?: SortState;
  defaultSort?: SortState;
  onSortChange?: (s: SortState) => void;
  manualSort?: boolean;
  selectedKeys?: ReadonlySet<string>;
  onSelectedKeysChange?: (next: Set<string>) => void;
  onRowClick?: (row: R, index: number) => void;
  activeKey?: string | null;
  rowTone?: (row: R) => Tone | null | undefined;
  rowProps?: (row: R) => Record<string, string | number | undefined>;
  /** Detail rows. Controlled: expandedKeys (+ onExpandedKeysChange for the built-in arrow). Uncontrolled: omit expandedKeys and the table keeps the state itself. */
  expandedKeys?: ReadonlySet<string>;
  onExpandedKeysChange?: (next: Set<string>) => void;
  /** The detail panel of an expanded row. May return a Promise (lazy content: fetched only when the row is first expanded; a skeleton shows meanwhile, an error shows a Retry button). */
  renderDetail?: (row: R) => ReactNode | Promise<ReactNode>;
  detailEstimate?: number;
  /** Tree rows: nested (getChildren) or flat (parentKey). */
  tree?: TreeSpec<R>;
  treeExpandedKeys?: ReadonlySet<string>;
  onTreeExpandedChange?: (next: Set<string>) => void;
  /** Initial tree state when uncontrolled: 'all' | 'none' (default). */
  defaultTreeExpanded?: 'all' | 'none';
  /** Grouping (column ids). Uncontrolled by default (the user drags headings or uses the column menu). */
  groupBy?: string[];
  defaultGroupBy?: string[];
  onGroupByChange?: (ids: string[]) => void;
  /** A search box that keeps rows where every word appears in any column. true = built-in box; a string = controlled query (your own input). */
  quickFilter?: boolean | string;
  hasMore?: boolean;
  onEndReached?: () => void;
  resetKey?: string;
  minWidth?: number;
  toolbar?: ReactNode;
  footer?: ReactNode;
  sx?: SxProps<Theme>;
  /** Table tools (menus, filters, multi-sort, group by, copy, export, columns, views). Default on; false for a bare table. */
  tools?: boolean;
  /** Data model name: column headings show the model's field descriptions (services.describeFields) and extra columns (services.useExtraColumns). */
  model?: string;
  customFields?: boolean;
  pageSize?: number;
  noun?: [string, string];
  onFetchMore?: () => void;
  onFetchAll?: () => void;
  onImportData?: () => void;
  onExportData?: () => void;
  preset?: 'standard' | 'floor';
  density?: Density;
  nativeCellStyles?: boolean;
  rowLimit?: number;
  onCellEdit?: (row: R, columnId: string, value: unknown) => void | Promise<void>;
  rowActions?: (row: R) => RowAction<R>[];
  bulkActions?: BulkAction<R>[];
  live?: { pending: number; refresh: () => void; auto?: boolean; hold?: (on: boolean) => void };
  selectionSummary?: boolean;
  /** Created / updated reader for the `audit` module (default: createdAt, createdByUser.name, updatedAt, updatedByUser.name on the row). false = no audit
   *  columns for this table. Without the module registered the prop does nothing. */
  audit?: false | ((row: R) => AuditInfo);
  /** How the MES column prop `mono` is read: 'font' (default) = `font: 'mono'`; 'ignore' = the theme font, as the deployed MES table did. */
  monoColumns?: 'font' | 'ignore';
  /** Where layout, sort, grouping and views persist. Default: the label. false = nothing is saved. */
  stateKey?: string | false;
  /** Called with the layout whenever it changes (host-side persistence). */
  onStateChange?: (state: ColumnState) => void;
  /** Filter panel model (the serializable counterpart of MUI's filterModel): controlled with filterModel + onFilterModelChange, or `initialState.filterModel`. Applied together with the column-menu filters. */
  filterModel?: FilterModel;
  onFilterModelChange?: (m: FilterModel) => void;
  /** Controlled sort (array form) and visibility / pinning / pagination models. */
  sortModel?: SortKey[];
  onSortModelChange?: (m: SortKey[]) => void;
  columnVisibilityModel?: Record<string, boolean>;
  onColumnVisibilityModelChange?: (m: Record<string, boolean>) => void;
  pinnedColumns?: { left?: string[]; right?: string[] };
  onPinnedColumnsChange?: (m: { left: string[]; right: string[] }) => void;
  paginationModel?: { page: number; pageSize: number };
  onPaginationModelChange?: (m: { page: number; pageSize: number }) => void;
  /** Starting state (a saved GridState or a subset): layout, sorts, filters, quick, groupBy, selection, `filterModel`. Ignored where a controlled prop or a saved stateKey layout exists. */
  initialState?: Partial<GridState> & { filterModel?: FilterModel };
  /** Row-level save: called with the updated row when an edited column has `valueSetter`. Throw to reject. */
  processRowUpdate?: (newRow: R, oldRow: R) => R | Promise<R>;
  /** 'server': the server filters / paginates (see serverRows.ts + features/serverRowsFeature.ts). `rows` is then ONLY the current page; the table does not filter or slice it. */
  filterMode?: 'client' | 'server';
  paginationMode?: 'client' | 'server';
  /** Called as the user types in the built-in search box (server mode forwards it to the query). */
  onQuickFilterChange?: (q: string) => void;
  /** Rows that cannot be selected (their checkbox is disabled; select-all and ranges skip them). */
  isRowSelectable?: (row: R) => boolean;
  /** 'single': ticking a row replaces the selection (no select-all). Default 'multiple'. */
  selectionMode?: 'single' | 'multiple';
  /** Aggregation model: column id -> function name (sum, avg, min, max, median, count, countDistinct, size, or a key of aggregationFunctions). Overrides column.summary; controlled with onAggregationModelChange. */
  aggregationModel?: Record<string, string>;
  onAggregationModelChange?: (m: Record<string, string>) => void;
  /** Your own aggregation functions by name (rows) => value. */
  aggregationFunctions?: Record<string, (rows: any[]) => CellValue>;
  /** Where totals show: 'both' (default), 'footer' only, or 'inline' (group headings only). */
  aggregationPosition?: 'both' | 'footer' | 'inline';
  /** Height of one row in px, or 'auto' (cells wrap, the row is MEASURED and the window stays exact), null / undefined = the density's row height. */
  getRowHeight?: (row: R) => number | 'auto' | null | undefined;
  /** Translations of this table's strings (merged over the provider's localeText; see localeText.ts). */
  localeText?: Partial<LocaleText>;
  /** 'rtl' mirrors the table. Default: the provider's direction, else the document's. */
  direction?: 'ltr' | 'rtl';
  /** 'row': Enter / F2 / double-click opens ALL editable cells of the row at once (editors stay mounted across Tab and blur); Enter saves the changed cells, Esc cancels. Default 'cell'. */
  editMode?: 'cell' | 'row';
  /** Called when a column's width changes by the user (drag, keyboard, double-click fit): (columnId, width px | null when reset to fit). */
  onColumnResize?: (id: string, width: number | null) => void;
  /** Height of the heading row in px (default: the density's). */
  columnHeaderHeight?: number;
  /** Extra CSS class names: per row, and per cell (row + column id). Use them for conditional styling beyond `rowTone` / `rules`. */
  getRowClassName?: (row: R) => string | undefined;
  getCellClassName?: (row: R, columnId: string) => string | undefined;
  /** Rows pinned above / below the scrolling rows: they stay in view while scrolling, are not sorted, filtered, grouped or counted, but can be selected and reached with the keyboard. Pass stable arrays. */
  /** Row reorder: a drag handle column and Alt+Arrow Up / Down. The table does not own the order: it calls this with the new order of `rows`; pass the reordered array back. Only active while the displayed order is the data order (no sort, filter, grouping, tree or row limit). */
  /** Paste: `'partial'` (default) applies every valid cell and reports the rest; `'all-or-nothing'` checks every cell first (parsing and `validate`) and applies none when any fails. */
  pasteMode?: 'partial' | 'all-or-nothing';
  /** Called before a paste or fill is applied; return false to cancel it. */
  onPasteStart?: (e: { kind: 'paste' | 'fill'; cells: number; rows: number; columns: string[] }) => boolean | void | Promise<boolean | void>;
  /** Called after a paste or fill finished (also when it was cancelled or rejected). The edits are one undo step. */
  onPasteEnd?: (e: { kind: 'paste' | 'fill'; total: number; applied: number; cancelled: boolean; failed: { rowKey: string; columnId: string; message: string }[] }) => void;
  /** Props for parts of the table (MUI slotProps style). `row` / `cell` / `header` return extra attributes (data-*, aria-*, title, id...; our own role, aria and class names always win; use getRowClassName / getCellClassName for classes). `toolbar` / `pager` take `sx` merged over the bar's own. */
  slotProps?: {
    row?: (row: R) => Record<string, string | number | boolean | undefined>;
    cell?: (row: R, columnId: string) => Record<string, string | number | boolean | undefined> | undefined;
    header?: (columnId: string) => Record<string, string | number | boolean | undefined> | undefined;
    toolbar?: { sx?: SxProps<Theme> };
    pager?: { sx?: SxProps<Theme> };
  };
  onRowOrderChange?: (e: { rowKey: string; from: number; to: number; rows: R[] }) => void;
  pinnedRows?: { top?: readonly R[]; bottom?: readonly R[] };
  /** Nested, collapsible column groups (headings above the columns). Takes precedence over the flat `column.group` label. */
  columnGroupingModel?: ColumnGroup[];
  /** Fit column widths to their content once, when the rows first arrive (see autosizeOptions; the same as api.autosizeColumns()). */
  autosizeOnMount?: boolean;
  /** Options for autosizing: columns, includeHeaders (default true), includeOutliers (default false), expand (fill the table width), padding. */
  autosizeOptions?: AutosizeOptions;
  /** Your own items in the table's toolbar row (after the search / sort controls). Modules add theirs through `FeatureSlots.toolbarItems`. */
  toolbarItems?: ReactNode;
  /** Imperative API + events (see gridApi.ts): `const api = useGridApi(); <DenseTable apiRef={api} />`. */
  apiRef?: React.MutableRefObject<GridApi | null>;
  /** Which capabilities this table has: see featureRegistry.ts / FEATURES.md. Default: every built-in on, no optional modules. */
  features?: FeatureSelection;
  /** Cell range selection, copy and paste. Default true (with tools). */
  rangeSelection?: boolean;
  /** Table + slide-in panel: the panel slides in beside the table when sidePanelOpen. */
  sidePanel?: ReactNode;
  sidePanelOpen?: boolean;
  onSidePanelClose?: () => void;
  sidePanelWidth?: number;
  sidePanelSide?: 'left' | 'right';
  sidePanelLabel?: string;
  /** Rows as stacked cards: 'never' (default), 'auto' (below `cardBreakpoint` px of table width) or 'always'. Cards show the title column and every other visible column as label / value; editing and detail rows need the grid. */
  cardMode?: 'never' | 'auto' | 'always';
  cardBreakpoint?: number;
  /** Column id used as the card title (default: the first visible column). */
  cardTitle?: string;
  /** Narrow tables keep the first column pinned while the rest scrolls sideways. Default true; false disables. */
  pinFirstWhenNarrow?: boolean;
  /** A link cell (column.href) was activated. The table never navigates itself (the sandbox cannot follow an href): route through the screen's nav. */
  onNavigate?: (href: string, row: R) => void;
  /** Errors shown on cells ("rowKey|columnId" -> reason, see cellErrorKey): a red outline, the reason as the cell's tooltip, aria-invalid. */
  cellErrors?: Readonly<Record<string, string>>;
  /** Server mode: every loaded row is ticked and `totalRows` is larger: offers "Select all N matching" (a flag, not keys). Setting this turns the
   *  offer on; the flag is cleared by any other selection change. `allMatching` controls it (else the table keeps it). */
  onAllMatchingChange?: (on: boolean) => void;
  allMatching?: boolean;
  /** ?view= deep links for the views module (features/viewsFeature.tsx): the layout travels in the route. */
  viewParam?: ViewParamOptions;
  /** Export of ALL rows from the server (the export module adds "All rows" entries): page through your flow for the query and yield the pages.
   *  The table only calls it when the user asks for that export. */
  exportFetchAll?: ExportFetchAll<R>;
};

/* ------------------------------------------------------------------ cell text + column helpers */

const LONG_HEAD = /desc|note|comment|remark|reason|message|detail|summary|instruction|memo/i;
const isWrapCol = (c: DenseColumn<any>) => (typeof c.wrap === 'boolean' ? c.wrap : c.wrap === 'default' ? true : c.wrap === 'allowed' ? false : typeof c.header === 'string' && !!c.value && LONG_HEAD.test(c.header));
const HEAD_CAP = 240; // a flexible column's heading never asks for more than this
const WRAP_ROW_H = 44, FIT_MAX = 480, WRAP_MAX = 340, COL_MIN = 48, BAND_H = 24;
const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
let measureCtx: CanvasRenderingContext2D | null | undefined;
const textW = (t: string, font: string) => {
  if (measureCtx === undefined) { try { measureCtx = document.createElement('canvas').getContext('2d'); } catch { measureCtx = null; } }
  if (!measureCtx) return t.length * 7.5;
  measureCtx.font = font;
  return measureCtx.measureText(t).width;
};
const headName = (c: DenseColumn<any>) => (typeof c.header === 'string' ? c.header : c.id);

/** The text a cell shows (and filters / groups / exports by): tenant date formats, safe-integer exact, other numbers formatted with at most 2 decimals. */
export function cellText<R>(c: DenseColumn<R>, r: R, sv: ResolvedServices): string | undefined {
  const v = c.value ? c.value(r) : undefined;
  return valueText(c, v, sv, r);
}
const optLabel = (c: DenseColumn<any>, v: unknown) => c.options?.find((o) => String(o.value) === String(v))?.label ?? String(v);
function valueText<R>(c: DenseColumn<R>, v: CellValue, sv: ResolvedServices, r?: R): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (c.valueFormatter && r !== undefined) { try { return c.valueFormatter(v, r); } catch { /* fall through to the default text */ } }
  if (c.type && c.type !== 'string' && c.type !== 'longText') { const t = getColumnType(c.type).format(v, { options: c.options, formatNumber: (n) => sv.formatNumber(n, 2), formatDate: (x, k) => sv.formatDate(x, k) }); if (t !== undefined) return t; }
  if (Array.isArray(v)) return v.map((x) => optLabel(c, x)).join(', ') || undefined;
  if (c.format !== false) {
    const kind = c.format ?? (v instanceof Date || (typeof v === 'string' && ISO_DT.test(v)) ? 'datetime' : undefined);
    if (kind) { const t = sv.formatDate(v, kind); if (t !== undefined) return t; }
  }
  if (v instanceof Date) return v.toLocaleString();
  if (typeof v === 'number') return Number.isSafeInteger(v) ? String(v) : sv.formatNumber(v, 2);
  return String(v);
}
const fmtAgg = (v: CellValue, sv: ResolvedServices) => (isBlank(v) ? '' : typeof v === 'number' ? (Number.isSafeInteger(v) ? v.toLocaleString('en-US') : sv.formatNumber(v, 2)) : v instanceof Date ? v.toLocaleString() : String(v));

const colClass = (c: DenseColumn<any>) => [c.json === 'readable' ? 'dt-json' : '', c.align ? `dt-${c.align}` : c.numeric ? 'dt-num' : '', c.font === 'mono' ? 'dt-font-mono' : '', isWrapCol(c) ? 'dt-wrap' : ''].filter(Boolean).join(' ') || undefined;
/** Ids of the columns with `defaultHidden` (hidden = true) or without. */
const allColsIds = (cols: readonly DenseColumn<any>[], hidden: boolean): string[] => cols.filter((c) => !!c.defaultHidden === hidden).map((c) => c.id);
const sameIds = (a: readonly string[] | undefined, b: readonly string[]) => (a ?? []).length === b.length && b.every((x) => (a ?? []).includes(x));
/** A readable JSON cell shows derived lines: it is never edited in place (MES rule). */
const editableCol = (c: DenseColumn<any>) => !!c.editable && c.json !== 'readable';
/** The columns as the table uses them: `mono` read as `font: 'mono'` (unless ignored), an explicit `json` mode applied (a module may have applied it already). */
function normalizeColumns<R>(cols: DenseColumn<R>[], mono: 'font' | 'ignore'): DenseColumn<R>[] {
  let out: DenseColumn<R>[] | null = null;
  cols.forEach((c, i) => {
    let n = c;
    if (n.mono && !n.font && mono !== 'ignore') n = { ...n, font: 'mono' };
    if ((n.json === 'readable' || n.json === 'raw') && n.value && !n.render && !jsonApplied(n)) n = asJsonColumn(n, n.json);
    if (n !== c) { if (!out) out = cols.slice(); out[i] = n; }
  });
  return out ?? cols;
}
const typeEditor = (c: DenseColumn<any>): EditorKind | undefined => { if (!c.type) return undefined; const e = getColumnType(c.type).editor; return e === 'multiselect' ? 'text' : (e as EditorKind); };
const editorKind = (c: DenseColumn<any>): EditorKind => c.editor ?? typeEditor(c) ?? (c.options ? 'select' : c.numeric ? 'number' : isWrapCol(c) ? 'multiline' : 'text');
const TONE_COLOR = (t?: string) => (t === 'error' || t === 'warning' || t === 'success' || t === 'info' ? t : 'primary') as 'error' | 'warning' | 'success' | 'info' | 'primary';
const splitActions = <R,>(acts: RowAction<R>[]) => { const inline = acts.filter((a) => a.inline).slice(0, 2); return { inline, rest: acts.filter((a) => !inline.includes(a)) }; };
const BTN_QUERY = 'button, a, input, textarea, select, label, [role="button"], [role="checkbox"], [role="combobox"]';
const SR_ONLY = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 } as const;

/* ------------------------------------------------------------------ styles (theme tokens only) */

type StyleArgs = { bandH: number; rowH: number; headH: number; minWidth: number; fs: number; headPx: number; norm: boolean; bandPx: number; scrollPadL: number; scrollPadR: number };
function tableSx(theme: Theme, a: StyleArgs) {
  const mesBg = (theme as any).mes?.palette?.background ?? {};
  const hover: string = mesBg.hover ?? theme.palette.action.hover;
  const selected: string = mesBg.selected ?? alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.28 : 0.16);
  const rowAlt: string = mesBg.rowAlt ?? alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.035 : 0.022);
  const paper = theme.palette.background.paper;
  const ring = `var(--mes-focus, ${theme.palette.primary.main})`;
  const tint = (c: string) => alpha(c, theme.palette.mode === 'dark' ? 0.14 : 0.08);
  const layer = (v: string) => `linear-gradient(var(${v}, transparent), var(${v}, transparent))`;
  const { rowH, headH, minWidth, fs, headPx, norm, bandPx } = a;
  const TH = '& > table > thead > tr > th';
  const TR = '& > table > tbody > tr';
  const TD = '& > table > tbody > tr > td';
  return {
    flex: 1, minHeight: 0, overflow: 'auto', position: 'relative', outline: 'none', scrollPaddingInlineStart: `${a.scrollPadL}px`, scrollPaddingInlineEnd: `${a.scrollPadR}px`, scrollPaddingTop: `${headPx + bandPx}px`,
    '&:focus-visible': { boxShadow: `inset 0 0 0 2px ${ring}` },
    '& > table': { width: '100%', minWidth, tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0, fontFamily: theme.typography.fontFamily, fontSize: fs, color: theme.palette.text.primary, fontVariantNumeric: 'tabular-nums' },
    [`${TH}, ${TD}`]: { boxSizing: 'border-box', height: `var(--dt-rh, ${rowH}px)`, py: 0, px: 1, borderBottom: cellBorder(theme), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: `calc(var(--dt-rh, ${rowH}px) - 1px)`, textAlign: 'start', verticalAlign: 'middle' },
    // body cells: transparent over the panel; every state is a gradient LAYER so pinned (opaque) cells stay opaque and the tints stay visible
    [TD]: { userSelect: 'none', backgroundColor: 'transparent', backgroundImage: [layer('--dt-rule'), layer('--dt-sel'), layer('--dt-hover'), layer('--dt-tone'), layer('--dt-zebra')].join(', ') },
    [`${TD}:focus-visible`]: { outline: `2px solid ${ring}`, outlineOffset: -2 },
    [`${TD}.dt-pin, ${TD}.dt-expander, ${TD}.dt-check, ${TD}.dt-reorder`]: { backgroundColor: paper },
    [`${TD}.dt-pin`]: { position: 'sticky', zIndex: 2 },
    [`${TD}.dt-pin-l-edge`]: { boxShadow: `inset -1px 0 0 ${theme.palette.divider}, 4px 0 6px -4px ${alpha(theme.palette.common.black, 0.35)}` },
    [`${TD}.dt-pin-r-edge`]: { boxShadow: `inset 1px 0 0 ${theme.palette.divider}, -4px 0 6px -4px ${alpha(theme.palette.common.black, 0.35)}` },
    [TH]: { position: 'sticky', top: 0, zIndex: 5, backgroundClip: 'padding-box', backgroundImage: 'none', boxShadow: `0 -1px 0 ${paper}`, height: headPx, lineHeight: `${headPx - 1}px`, bgcolor: 'background.paper', fontWeight: 500, color: 'text.secondary', fontSize: Math.max(13, fs - 1) },
    [`${TH}:focus-visible`]: { outline: `2px solid ${ring}`, outlineOffset: -2 },
    [`${TH}.dt-pin`]: { zIndex: 7 },
    [`${TH}.dt-pin-l-edge`]: { boxShadow: `inset -1px 0 0 ${theme.palette.divider}` },
    [`${TH}.dt-pin-r-edge`]: { boxShadow: `inset 1px 0 0 ${theme.palette.divider}` },
    [`${TH}.dt-dropat`]: { boxShadow: `inset 3px 0 0 ${ring}` },
    '& > table > thead > tr[data-dt-band] > th': { top: 0, opacity: '1 !important', backgroundColor: paper, height: a.bandH, lineHeight: `${a.bandH - 1}px`, py: 0, fontSize: Math.max(12, fs - 2), fontWeight: 600, textAlign: 'center', letterSpacing: 0.2, color: 'text.secondary', borderBottom: cellBorder(theme), '&.dt-bandgroup': { color: theme.palette.mode === 'light' ? 'primary.dark' : 'primary.main', borderLeft: cellBorder(theme), borderRight: cellBorder(theme), backgroundImage: `linear-gradient(${tint(theme.palette.primary.main)}, ${tint(theme.palette.primary.main)})` } },
    ...(bandPx ? { '& > table > thead > tr:not([data-dt-band]):not([data-dt-filter]) > th': { top: bandPx } } : {}),
    '& > table > thead > tr[data-dt-filter] > th': { top: headH + bandPx, height: rowH, py: 0, px: 0.5 },
    [`${TH}.dt-num, ${TD}.dt-num, ${TH}.dt-right, ${TD}.dt-right`]: { textAlign: 'end' },
    [`${TH}.dt-center, ${TD}.dt-center`]: { textAlign: 'center' },
    [`${TD}.dt-font-mono`]: { fontFamily: MONO_FONT, fontSize: Math.round(fs * 0.93) },
    [`${TD}.dt-json`]: { whiteSpace: 'pre', lineHeight: `${Math.round(fs * 1.3)}px`, py: '3px', verticalAlign: 'top', overflow: 'hidden', textOverflow: 'ellipsis' },
    [`${TD}.dt-wrap`]: { whiteSpace: 'normal', lineHeight: `${Math.round(fs * 1.25)}px`, wordBreak: 'break-word', textOverflow: 'clip', py: '2px' },
    [`${TH} .dt-grip`]: { position: 'absolute', top: 0, insetInlineEnd: 0, bottom: 0, width: a.rowH >= 44 ? 16 : 10, cursor: 'col-resize', touchAction: 'none', userSelect: 'none', zIndex: 6, '&::before': { content: '""', position: 'absolute', top: '50%', right: 4, width: 2, height: 16, marginTop: '-8px', borderRadius: 1, bgcolor: theme.palette.text.disabled, opacity: 0.55, transition: 'opacity .1s, height .1s, margin-top .1s' }, '&:hover, &:active': { bgcolor: alpha(theme.palette.primary.main, 0.12) }, '&:hover::before, &:active::before': { bgcolor: theme.palette.primary.main, opacity: 1, height: '70%', marginTop: '-35%' } },
    [`${TH}[draggable="true"]`]: { cursor: 'grab' },
    [`${TH}.dt-filtered`]: { boxShadow: `inset 0 -2px 0 ${theme.palette.primary.main}` },
    [`${TH} .dt-head`]: { height: '100%' },
    [`${TH} .dt-sortbtn`]: { appearance: 'none', background: 'none', border: 0, p: 0, m: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', flex: 1, minWidth: 0, height: '100%', textAlign: 'start', '&:focus-visible': { outline: `2px solid ${ring}`, outlineOffset: 1, borderRadius: 2 } },
    [`${TH} .dt-sortarrow`]: { opacity: 0, transition: 'opacity .12s', width: 16, height: 16, flex: 'none', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } },
    [`${TH}:hover .dt-sortarrow, ${TH}:focus-visible .dt-sortarrow`]: { opacity: 0.4 },
    [`${TH} .dt-sorted .dt-sortarrow`]: { opacity: 1, color: theme.palette.primary.main },
    [`${TH}.dt-colsel`]: { boxShadow: `inset 0 -2px 0 ${theme.palette.primary.main}` },
    [`${TH} .dt-sortn`]: { fontSize: 10, lineHeight: '14px', minWidth: 14, height: 14, textAlign: 'center', borderRadius: 7, bgcolor: theme.palette.primary.main, color: theme.palette.primary.contrastText, flex: 'none' },
    [`${TD} .dt-fill`]: { position: 'absolute', insetInlineEnd: 1, bottom: 1, width: 9, height: 9, bgcolor: 'primary.main', border: `1px solid ${paper}`, borderRadius: '2px', cursor: 'crosshair', touchAction: 'none', zIndex: 2, '@media (pointer: coarse)': { width: 16, height: 16 }, '&::after': { content: '""', position: 'absolute', inset: -8 } },
    [`${TD}[data-sel]:has(.dt-fill)`]: { position: 'relative' },
    [`${TD}.dt-reorder .dt-grip-row`]: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', minHeight: 20, p: 0, border: 0, bgcolor: 'transparent', color: 'text.secondary', cursor: 'grab', touchAction: 'none', borderRadius: 1, '&:hover': { color: 'text.primary' }, '&[aria-disabled="true"]': { opacity: 0.35, cursor: 'not-allowed' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } },
    [`${TR}[data-dragging]`]: { opacity: 0.45 },
    [`${TR}[data-drop="before"] > td`]: { boxShadow: `inset 0 2px 0 ${theme.palette.primary.main}` },
    [`${TR}[data-drop="after"] > td`]: { boxShadow: `inset 0 -2px 0 ${theme.palette.primary.main}` },
    [`${TR}[data-pin]`]: { position: 'sticky', zIndex: 4 },
    [`${TR}[data-dt-group][data-sticky]`]: { position: 'sticky', zIndex: 3 },
    [`${TR}[data-dt-group][data-sticky] > td`]: { backgroundColor: paper, boxShadow: `0 1px 0 ${theme.palette.divider}` },
    [`${TR}[data-pin] > td`]: { backgroundColor: paper, backgroundImage: 'none' },
    [`${TR}[data-pin="top"][data-pin-edge] > td`]: { boxShadow: `0 1px 0 ${theme.palette.divider}, 0 3px 6px -3px ${alpha(theme.palette.common.black, 0.35)}` },
    [`${TR}[data-pin="bottom"][data-pin-edge] > td`]: { boxShadow: `0 -1px 0 ${theme.palette.divider}, 0 -3px 6px -3px ${alpha(theme.palette.common.black, 0.35)}` },
    [`${TD}.dt-editable:hover`]: { boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.4)}`, cursor: 'text' },
    [`${TD}.dt-err`]: { boxShadow: `inset 0 0 0 2px ${theme.palette.error.main}` },
    [`${TD} a[data-dt-link]`]: { color: theme.palette.primary.main, textDecoration: 'none', '&:hover': { textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}` } },
    [`${TD}.dt-busy`]: { opacity: 0.5 },
    [`${TD}.dt-actions, ${TH}.dt-actions`]: { position: 'sticky', insetInlineEnd: 0, textAlign: 'end', overflow: 'visible', bgcolor: 'background.paper', px: 0.5 },
    [`${TH}.dt-actions`]: { zIndex: 8 },
    [`${TD}.dt-actions`]: { zIndex: 2, backgroundColor: paper },
    [`${TH}.dt-check, ${TD}.dt-check, ${TH}.dt-expander, ${TD}.dt-expander, ${TH}.dt-reorder, ${TD}.dt-reorder`]: { px: 0, textAlign: 'center', position: 'sticky', zIndex: 3 },
    [`${TH}.dt-check, ${TH}.dt-expander, ${TH}.dt-reorder`]: { zIndex: 8 },
    '& > table > tfoot > tr > td': { position: 'sticky', bottom: 0, zIndex: 1, boxSizing: 'border-box', height: rowH, lineHeight: `${rowH - 1}px`, px: 1, fontWeight: 600, bgcolor: 'background.paper', borderTop: `2px solid ${theme.palette.divider}`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'start' },
    '& > table > tfoot > tr > td.dt-pin': { zIndex: 3 },
    '& > table > tfoot > tr > td.dt-num, & > table > tfoot > tr > td.dt-right': { textAlign: 'end' },
    ...Object.fromEntries((['error', 'warning', 'info', 'success'] as const).flatMap((t) => [[`${TD}.dt-rule-${t}.dt-rule-fill`, { '--dt-rule': tint(theme.palette[t].main) }], [`${TD}.dt-rule-${t}.dt-rule-text`, { color: theme.palette[t].main, fontWeight: 600 }]])),
    ...(norm ? { [`${TD}:not(.dt-font-mono) *:not(svg):not(path):not(circle):not(polyline):not(polygon):not(input):not(select):not(textarea):not(.fz-pill):not(.fz-pill *)`]: { fontFamily: 'inherit !important', fontWeight: 'inherit !important', fontSize: 'inherit !important' }, [`${TD} b, ${TD} strong`]: { fontWeight: '600 !important' } } : {}),
    [`${TD} .MuiChip-root, ${TD} .MuiChip-root *`]: { fontSize: `${Math.max(12, Math.round(fs * 0.86))}px !important` },
    [`${TR}[data-dt-group] > td`]: { fontWeight: 600, cursor: 'pointer', color: theme.palette.text.primary, '--dt-tone': hover },
    [`${TR}[data-dt-group] > td.dt-grouplabel`]: { position: 'sticky', insetInlineStart: 0, zIndex: 2, backgroundColor: paper },
    [`${TR}[data-dt-row]:focus-visible`]: { outline: `2px solid ${ring}`, outlineOffset: -2 },
    [`${TR}[data-odd]`]: { '--dt-zebra': rowAlt },
    [`${TR}[data-tone="error"]`]: { '--dt-tone': tint(theme.palette.error.main) },
    [`${TR}[data-tone="warning"]`]: { '--dt-tone': tint(theme.palette.warning.main) },
    [`${TR}[data-tone="info"]`]: { '--dt-tone': tint(theme.palette.info.main) },
    [`${TR}[data-tone="success"]`]: { '--dt-tone': tint(theme.palette.success.main) },
    [`${TR}[data-dt-row]:hover`]: { '--dt-hover': hover },
    [`${TR}[aria-selected="true"], ${TR}[data-active]`]: { '--dt-sel': selected },
    [`${TD}[data-sel]`]: { '--dt-sel': selected },
    [`${TD}[data-sel][data-one]`]: { boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}` },
    [`${TR}[data-dt-row][data-clickable]`]: { cursor: 'pointer' },
    [`${TR}[data-auto] > td`]: { height: 'auto', whiteSpace: 'normal', lineHeight: 1.35, paddingBlock: '6px', overflowWrap: 'anywhere', textOverflow: 'clip', verticalAlign: 'top' },
    [`${TR}[data-dt-spacer] > td`]: { p: 0, border: 0, height: 'auto', lineHeight: 0, backgroundImage: 'none' },
    [`${TR}[data-dt-state] > td`]: { height: 'auto', py: 3, textAlign: 'center', color: theme.palette.text.secondary, whiteSpace: 'normal', lineHeight: 1.5, backgroundImage: 'none' },
    [`${TR}[data-dt-skeleton] > td`]: { backgroundImage: 'none' },
    [`${TR}[data-dt-more] > td`]: { textAlign: 'center', color: theme.palette.text.secondary, backgroundImage: 'none' },
    [`${TR}[data-dt-detail] > td`]: { height: 'auto', p: 0, whiteSpace: 'normal', overflow: 'visible', lineHeight: 1.5, backgroundColor: paper, backgroundImage: layer('--dt-detail'), '--dt-detail': hover },
    [`${TD} .MuiChip-root`]: { height: Math.round(fs * 1.43), fontSize: Math.max(12, Math.round(fs * 0.86)), verticalAlign: 'middle', '& .MuiChip-label': { px: fs > 14 ? '9px' : '6px' } },
    [`${TD} .MuiIconButton-root:not(.dt-btn-big)`]: { p: '2px', '& .MuiSvgIcon-root': { fontSize: Math.round(fs * 1.28) } },
    [`${TD} .MuiButton-root:not(.dt-btn-big)`]: { py: 0, minHeight: 0, fontSize: Math.max(13, fs - 1), lineHeight: `${Math.round(fs * 1.43)}px` },
    [`${TD} .MuiTypography-root`]: { fontSize: 'inherit', lineHeight: 'inherit' },
    [`${TH} > .MuiCheckbox-root, ${TD} > .MuiCheckbox-root`]: { p: rowH >= 44 ? '10px' : '2px', '& .MuiSvgIcon-root': { fontSize: rowH >= 44 ? 24 : 18 } },
    [`${TD} .dt-toggle, ${TH} .dt-toggle`]: { appearance: 'none', background: 'none', border: 0, p: 0, m: 0, color: 'text.secondary', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: rowH >= 44 ? 44 : 22, height: rowH >= 44 ? 44 : 22, verticalAlign: 'middle', borderRadius: 1, '&:hover': { color: theme.palette.text.primary, backgroundColor: hover }, '&:focus-visible': { outline: `2px solid ${ring}`, outlineOffset: -2 } },
  } as const;
}

/* ------------------------------------------------------------------ detail row (measured) */

function DetailRow({ id, span, onHeight, children }: { id: string; span: number; onHeight: (id: string, h: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLTableRowElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const report = () => onHeight(id, el.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, onHeight]);
  return (<tr ref={ref} data-dt-detail="" role="row"><td colSpan={span} role="gridcell" aria-colspan={span}>{children}</td></tr>);
}
function isPromise(x: unknown): x is Promise<ReactNode> { return !!x && typeof (x as { then?: unknown }).then === 'function'; }
/** The content of a detail panel: a ReactNode, or a Promise of one. A resolved panel is cached by row key (it survives scrolling out of the window); a failure shows Retry, which calls `load` again. */
function LazyDetail({ id, load, cache }: { id: string; load: () => ReactNode | Promise<ReactNode>; cache: Map<string, ReactNode> }) {
  const [tick, setTick] = useState(0);
  const [st, setSt] = useState<{ done: boolean; node?: ReactNode; err?: string }>({ done: false });
  /* one load per (id, retry): the value is a node or a promise; a promise is consumed by the effect below, never dropped unhandled */
  const first = useMemo(() => { if (cache.has(id)) return { v: cache.get(id) as ReactNode }; const v = load(); if (isPromise(v)) v.catch(() => undefined); return { v }; }, [id, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const pv = first.v;
  useEffect(() => {
    if (!isPromise(pv)) return;
    let live = true;
    setSt({ done: false });
    pv.then((node) => { cache.set(id, node); if (live) setSt({ done: true, node }); }, (e) => { if (live) setSt({ done: true, err: String((e && e.message) || e) }); });
    return () => { live = false; };
  }, [pv]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isPromise(pv)) return <>{pv}</>;
  if (!st.done) return <Box role="status" aria-busy="true" aria-label="Loading details" sx={{ display: 'grid', gap: 0.75, p: 1.5 }}>{[0, 1, 2].map((k) => <Box key={k} className="fz-skeleton" sx={{ height: 14, width: `${90 - k * 18}%`, borderRadius: 1, bgcolor: 'action.hover' }} />)}</Box>;
  if (st.err) return <Box role="alert" sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1, color: 'error.main', fontSize: 13 }}>Could not load the details: {st.err}<Button size="small" onClick={() => setTick((n) => n + 1)} sx={{ minHeight: 28 }}>Retry</Button></Box>;
  return <>{st.node}</>;
}

const Chevron = ({ open }: { open: boolean }) => (<ChevronIcon sx={{ fontSize: 18, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }} />);

/** A controlled editor for row edit mode: it never commits by itself; Enter saves the row, Esc cancels, Tab walks to the next editor. */
function RowEditor<R>({ c, value, onChange, onSave, onCancel, autoFocus }: { c: DenseColumn<R>; value: unknown; onChange: (v: unknown) => void; onSave: () => void; onCancel: () => void; autoFocus?: boolean }) {
  const kind = editorKind(c);
  const base = { 'aria-label': `Edit ${headName(c)}`, autoFocus, onKeyDown: (e: any) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } else if (e.key === 'Enter' && kind !== 'multiline') { e.preventDefault(); e.stopPropagation(); onSave(); } else e.stopPropagation(); } };
  const sx = { width: '100%', height: '85%', fontSize: 'inherit', fontFamily: 'inherit', boxSizing: 'border-box', px: 0.5, border: 1, borderColor: 'primary.main', borderRadius: 0.5, bgcolor: 'background.paper', color: 'text.primary', minWidth: 0 } as const;
  if (kind === 'boolean') return <Checkbox size="small" checked={value === true || value === 'true'} onChange={(e) => onChange(e.target.checked)} inputProps={base as any} sx={{ p: '2px' }} />;
  if (kind === 'select' || c.options) return <Box component="select" {...base} value={String(value ?? '')} onChange={(e: any) => onChange(e.target.value)} sx={sx}>{c.allowBlank === false ? null : <option value="">—</option>}{(c.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Box>;
  return <Box component="input" {...base} type={kind === 'date' ? 'date' : kind === 'datetime' ? 'datetime-local' : kind === 'time' ? 'time' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined} value={String(value ?? '')} onChange={(e: any) => onChange(e.target.value)} sx={sx} />;
}

/* ------------------------------------------------------------------ one row (memoised) */

type RowProps<R> = {
  row: R; index: number; rowKey: string; columns: DenseColumn<R>[]; ariaIndex: number;
  reorder?: { left: number; blocked: string | null; label: string }; dragging?: boolean; dropMark?: 'before' | 'after'; onReorderStart?: (e: React.PointerEvent, index: number) => void;
  cellProps?: (columnId: string) => Record<string, string | number | boolean | undefined> | undefined;
  pinRow?: { side: 'top' | 'bottom'; top: number; bottom: number; edge: boolean };
  rowClass?: string; cellClass?: (columnId: string) => string | undefined; cellStyleFn?: (columnId: string, value: CellValue, text: string | undefined) => React.CSSProperties | undefined; fillRow?: boolean; onFillStart?: (e: React.PointerEvent) => void; rh?: number; auto?: boolean; onAutoHeight: (key: string, h: number) => void; selectable: boolean; selected: boolean; rowSelectable: boolean; active: boolean; clickable: boolean;
  /** the data column that is this row's tab stop (roving tabindex), -1 = none */
  tabCol: number;
  cs: number; ce: number; one: boolean;
  ov?: Record<string, unknown>; ed?: string; edInit?: string; rowEdit?: Record<string, unknown>; onDraft: (colId: string, v: unknown) => void; onRowSave: () => void; onRowCancel: () => void; busy?: string; err?: { c: string; msg: string };
  /** cellErrors of this row (column id -> reason) and the link handler (column.href) */
  cellErr?: Record<string, string>; onNavigate?: (href: string, row: R) => void;
  canEdit: boolean; rowActions?: (row: R) => RowAction<R>[]; big: boolean; sv: ResolvedServices; cellRender: CellRenderFn | null;
  rowTone?: (row: R) => Tone | null | undefined; rowProps?: (row: R) => Record<string, string | number | undefined>;
  treeOn: boolean; depth: number; expandable: boolean; expanded: boolean;
  detailToggle: boolean; detailOpen: boolean;
  pinL: (number | undefined)[]; pinR: (number | undefined)[]; lastL: number; firstR: number; checkLeft: number; expLeft: number;
  onRowMouse: (e: MouseEvent<HTMLTableRowElement>, i: number) => void;
  onToggle: (key: string, shift: boolean) => void;
  onToggleOpen: (key: string, kind: 'tree' | 'detail') => void;
  onEditCommit: (i: number, colId: string, raw: unknown) => void; onEditCancel: () => void; onEditKey: (key: 'Tab' | 'Enter', shift: boolean) => void;
  onActionMenu: (e: MouseEvent<HTMLElement>, i: number, colId?: string) => void; onAction: (i: number, a: RowAction<R>) => void;
};

const DenseRow = memo(function DenseRow<R>(p: RowProps<R>) {
  const { row: r, index: i } = p;
  const acts = p.rowActions ? p.rowActions(r).filter((a) => !a.hidden) : null;
  const { inline, rest } = acts ? splitActions(acts) : { inline: [] as RowAction<R>[], rest: [] as RowAction<R>[] };
  const lead = (p.selectable ? 1 : 0) + (p.detailToggle ? 1 : 0) + (p.reorder ? 1 : 0);
  const trRef = useRef<HTMLTableRowElement>(null);
  useLayoutEffect(() => {
    if (!p.auto) return;
    const el = trRef.current;
    if (!el) return;
    const report = () => p.onAutoHeight(p.rowKey, el.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.auto, p.rowKey, p.onAutoHeight]);
  return (
    <tr
      role="row" className={p.rowClass} data-dt-row="" data-index={i} data-odd={i % 2 ? '' : undefined} data-tone={p.rowTone?.(r) || undefined} data-active={p.active ? '' : undefined} data-clickable={p.clickable ? '' : undefined}
      aria-rowindex={p.ariaIndex} aria-selected={p.selectable ? p.selected : undefined}
      aria-level={p.treeOn ? p.depth + 1 : undefined} aria-expanded={p.treeOn && p.expandable ? p.expanded : p.detailToggle ? p.detailOpen : undefined}
      onClick={(e) => p.onRowMouse(e, i)}
      ref={trRef} data-auto={p.auto ? '' : undefined}
      data-drop={p.dropMark} data-dragging={p.dragging ? '' : undefined} data-pin={p.pinRow?.side} data-pin-edge={p.pinRow?.edge ? '' : undefined}
      style={p.rh || p.pinRow ? ({ ...(p.rh ? { '--dt-rh': p.rh + 'px' } : null), ...(p.pinRow ? (p.pinRow.side === 'top' ? { top: p.pinRow.top } : { bottom: p.pinRow.bottom }) : null) } as React.CSSProperties) : undefined}
      {...(p.rowProps?.(r) ?? {})}
    >
      {p.selectable ? (
        <td className="dt-check" role="gridcell" aria-colindex={1} style={{ insetInlineStart: p.checkLeft }}>
          <Checkbox size={p.big ? 'medium' : 'small'} checked={p.selected} disabled={!p.rowSelectable} onClick={(e) => p.onToggle(p.rowKey, e.shiftKey)} onChange={() => undefined} inputProps={{ 'aria-label': p.sv.t('selectRow', { n: i + 1 }) }} tabIndex={-1} />
        </td>
      ) : null}
      {p.detailToggle ? (
        <td className="dt-expander" role="gridcell" aria-colindex={p.selectable ? 2 : 1} style={{ insetInlineStart: p.expLeft }}>
          <button type="button" className="dt-toggle" tabIndex={-1} aria-label={p.detailOpen ? p.sv.t('collapseDetails') : p.sv.t('expandDetails')} aria-expanded={p.detailOpen} onClick={(e) => { e.stopPropagation(); p.onToggleOpen(p.rowKey, 'detail'); }}><Chevron open={p.detailOpen} /></button>
        </td>
      ) : null}
      {p.reorder ? (
        <td className="dt-reorder" role="gridcell" aria-colindex={(p.selectable ? 1 : 0) + (p.detailToggle ? 1 : 0) + 1} style={{ insetInlineStart: p.reorder.left }}>
          <button type="button" className="dt-grip-row" tabIndex={-1} aria-disabled={p.reorder.blocked ? true : undefined} aria-roledescription="row drag handle" aria-label={`Reorder ${p.reorder.label}: drag, or press Alt+Arrow Up or Down on the row`} title={p.reorder.blocked ?? 'Drag to reorder (Alt+Arrow Up / Down on the row)'} onPointerDown={(e) => p.onReorderStart?.(e, i)} onClick={(e) => e.stopPropagation()}>
            <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="3.5" cy="3" r="1.4" /><circle cx="8.5" cy="3" r="1.4" /><circle cx="3.5" cy="8" r="1.4" /><circle cx="8.5" cy="8" r="1.4" /><circle cx="3.5" cy="13" r="1.4" /><circle cx="8.5" cy="13" r="1.4" /></g></svg>
          </button>
        </td>
      ) : null}
      {p.columns.map((c, ci) => {
        const hasOv = !!p.ov && Object.prototype.hasOwnProperty.call(p.ov, c.id);
        const val = hasOv ? (p.ov![c.id] as CellValue) : c.value?.(r);
        const text = hasOv ? valueText(c, val, p.sv, r) : cellText(c, r, p.sv);
        const bad = (p.err && p.err.c === c.id ? p.err.msg : undefined) ?? p.cellErr?.[c.id];
        const title = bad ?? (c.title ? c.title(r) ?? undefined : text);
        const rule = c.rules ? matchRule(c.rules, val, r) : null;
        const editable = p.canEdit && editableCol(c) && (typeof c.editable === 'function' ? c.editable(r) : true);
        const pinned = p.pinL[ci] !== undefined || p.pinR[ci] !== undefined;
        let cls = colClass(c) || '';
        const cst = p.cellStyleFn?.(c.id, val, text);
        const extraCls = p.cellClass?.(c.id);
        if (extraCls) cls += ' ' + extraCls;
        if (rule) cls += ` dt-rule-${rule.tone} dt-rule-${rule.as ?? 'fill'}`;
        if (editable) cls += ' dt-editable';
        if (bad) cls += ' dt-err';
        if (p.busy === c.id) cls += ' dt-busy';
        if (pinned) cls += ' dt-pin' + (ci === p.lastL ? ' dt-pin-l-edge' : '') + (ci === p.firstR ? ' dt-pin-r-edge' : '');
        let content: ReactNode;
        if (p.rowEdit && editable) {
          const first = p.columns.findIndex((x) => (typeof x.editable === 'function' ? x.editable(r) : !!x.editable)) === ci;
          content = <RowEditor c={c} value={p.rowEdit[c.id]} autoFocus={first} onChange={(v) => p.onDraft(c.id, v)} onSave={p.onRowSave} onCancel={p.onRowCancel} />;
        } else if (p.ed === c.id && editable) {
          const cur = hasOv ? p.ov![c.id] : c.value?.(r);
          content = c.renderEditCell
            ? c.renderEditCell({ value: cur, row: r, column: c, commit: (v) => p.onEditCommit(i, c.id, v), cancel: p.onEditCancel })
            : <CellEditor kind={editorKind(c)} value={cur} initial={p.edInit} options={c.options} allowBlank={c.allowBlank} onKeyCommit={p.onEditKey} onCommit={(v) => p.onEditCommit(i, c.id, v)} onCancel={p.onEditCancel} />;
        }
        else if (c.actions) {
          const ca = c.actions(r).filter((a) => !a.hidden), sp = splitActions(ca);
          content = (<Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
            {sp.inline.map((a) => (<Button key={a.label} size={p.big ? 'medium' : 'small'} variant="outlined" color={TONE_COLOR(a.tone)} disabled={a.disabled} onClick={(e) => { e.stopPropagation(); p.onAction(i, a); }} className={p.big ? 'dt-btn-big' : undefined} sx={p.big ? { minHeight: 44, minWidth: 64, fontSize: 16 } : { py: 0, minHeight: 22, fontSize: 12 }}>{a.label}</Button>))}
            {sp.rest.length ? (<IconButton size={p.big ? 'medium' : 'small'} aria-label="More actions for this row" aria-haspopup="menu" className={p.big ? 'dt-btn-big' : undefined} sx={p.big ? { width: 44, height: 44 } : undefined} onClick={(e) => { e.stopPropagation(); p.onActionMenu(e, i, c.id); }}><MoreIcon fontSize={p.big ? 'medium' : 'small'} /></IconButton>) : null}
          </Box>);
        }
        else if (c.render && !hasOv) content = c.render(r, i);
        else if (rule?.as === 'chip' && p.cellRender) content = p.cellRender({ type: 'badge', tone: rule.tone }, val, text, r) ?? text ?? '—';
        else if (c.cell && p.cellRender) content = p.cellRender(c.cell, val, text, r, typeof c.header === 'string' ? c.header : undefined) ?? text ?? '—';
        else content = text ?? '—';
        if (c.href && !c.render && !c.actions && !(p.ed === c.id && editable) && !(p.rowEdit && editable)) {
          const href = hrefString(c.href(r));
          if (href && text) content = <a href={href} tabIndex={-1} data-dt-link="" onClick={(e) => { e.preventDefault(); e.stopPropagation(); p.onNavigate?.(href, r); }}>{content}</a>;
        }
        if (p.treeOn && ci === 0) {
          content = (
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
              <span style={{ width: p.depth * 16, flex: 'none' }} aria-hidden="true" />
              {p.expandable
                ? <button type="button" className="dt-toggle" tabIndex={-1} aria-label={p.expanded ? p.sv.t('collapseRow') : p.sv.t('expandRow')} aria-expanded={p.expanded} onClick={(e) => { e.stopPropagation(); p.onToggleOpen(p.rowKey, 'tree'); }}><Chevron open={p.expanded} /></button>
                : <span style={{ width: p.big ? 44 : 22, flex: 'none' }} aria-hidden="true" />}
              <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{content}</Box>
            </Box>
          );
        }
        const inRange = ci >= p.cs && ci <= p.ce;
        return (
          <td {...(p.cellProps?.(c.id) as object)} key={c.id} role="gridcell" aria-colindex={ci + 1 + lead} aria-selected={inRange ? true : undefined} aria-invalid={bad ? true : undefined} data-c={ci} data-sel={inRange ? '' : undefined} data-one={p.one && inRange ? '' : undefined}
            tabIndex={ci === p.tabCol ? 0 : -1} className={cls.trim() || undefined} title={bad ?? undefined} data-tip={bad ? undefined : title} style={pinned || cst ? { ...(pinned ? { insetInlineStart: p.pinL[ci], insetInlineEnd: p.pinR[ci] } : null), ...cst } : undefined}>
            {content}
            {p.fillRow && p.onFillStart && ci === p.ce ? <span className="dt-fill" role="presentation" aria-hidden="true" data-fill="" title="Drag to fill (hold Ctrl to copy without a series)" onPointerDown={p.onFillStart} /> : null}
          </td>
        );
      })}
      {acts ? (
        <td className="dt-actions" role="gridcell" aria-colindex={p.columns.length + lead + 1}>
          {inline.map((a) => (
            <Button key={a.label} size={p.big ? 'medium' : 'small'} variant="outlined" color={TONE_COLOR(a.tone)} disabled={a.disabled} onClick={(e) => { e.stopPropagation(); p.onAction(i, a); }} className={p.big ? 'dt-btn-big' : undefined} sx={p.big ? { minHeight: 44, minWidth: 64, fontSize: 16, ml: 0.5 } : { py: 0, minHeight: 22, fontSize: 12, ml: 0.5 }}>{a.label}</Button>
          ))}
          {rest.length ? (<IconButton size={p.big ? 'medium' : 'small'} aria-label="Row actions" aria-haspopup="menu" className={p.big ? 'dt-btn-big' : undefined} onClick={(e) => { e.stopPropagation(); p.onActionMenu(e, i); }} sx={p.big ? { ml: 0.5, width: 44, height: 44 } : { ml: 0.5 }}><MoreIcon fontSize={p.big ? 'medium' : 'small'} /></IconButton>) : null}
        </td>
      ) : null}
    </tr>
  );
}) as unknown as <R>(p: RowProps<R>) => JSX.Element;

const SortGlyph = (p: any) => (<SvgIcon {...p}><path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z" /></SvgIcon>);

/* ------------------------------------------------------------------ the table */

type Item<R> = ViewItem<R>;
const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_KEYS: string[] = [];
const EMPTY_VIEW: ViewResult<any> = { items: [], matched: 0, groupPaths: [], parentKeys: [] };
const EMPTY_ARR: never[] = [];

export function DenseTable<R>(props: DenseTableProps<R>) {
  const key = props.localeText ? JSON.stringify(props.localeText) : '';
  const v = useMemo(() => ({ localeText: props.localeText, direction: props.direction }), [key, props.direction]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!props.localeText && !props.direction) return <DenseTableImpl<R> {...props} />;
  return <TableServicesProvider value={v}><DenseTableImpl<R> {...props} /></TableServicesProvider>;
}

function DenseTableImpl<R>(props: DenseTableProps<R>) {
  const sv = useTableServices();
  const t = sv.t;
  const theme = useTheme();
  const touch = ((theme as any).mes?.densityName as string | undefined) === 'touch';
  const floor = props.preset === 'floor';
  const tools = props.tools !== false && !floor;
  const F = useFeatureSet(props.features);
  const rangeOn = tools && F.has('rangeSelection') && props.rangeSelection !== false;
  const rootRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(1024);
  const [scW, setScW] = useState(0); // inner width of the scrolling area (without its scrollbar)
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const m = () => setBoxW(el.clientWidth || 1024);
    m();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(m);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = F.has('responsive') && boxW < 640;
  const cardView = !floor && F.has('responsive') && (props.cardMode === 'always' || (props.cardMode === 'auto' && boxW < (props.cardBreakpoint ?? 520)));

  /* extra columns from the host (custom fields...) join the columns */
  const extraCols = sv.useExtraColumns(props.customFields !== false && tools ? props.model : undefined, props.rows) as DenseColumn<R>[];
  const [aggInner, setAggInner] = useState<Record<string, string>>({});
  const aggModel = props.aggregationModel ?? aggInner;
  const setAggModel = useCallback((m: Record<string, string>) => { if (propsRef.current.aggregationModel === undefined) setAggInner(m); propsRef.current.onAggregationModelChange?.(m); }, []);
  const screenCols = useMemo(() => (extraCols.length ? [...props.columns, ...extraCols.filter((c) => !props.columns.some((x) => x.id === c.id))] : props.columns), [props.columns, extraCols]);
  /* column transforms of the registered modules (audit columns, JSON detection), in registration order; the list of modules is fixed per table */
  const skey0 = props.stateKey === false ? null : 'dts:' + (props.stateKey ?? (props.label || 'table'));
  const colCtx: ColumnsCtx = { rows: props.rows, label: props.label, stateKey: skey0, storage: sv.storage, tools, props: props as Record<string, any> };
  let piped: DenseColumn<R>[] = screenCols;
  const colSlots: (FeatureSlots | undefined)[] = [];
  for (const m of F.modules) { if (m.useColumns) { const r = m.useColumns(piped, colCtx); piped = r.columns as DenseColumn<R>[]; colSlots.push(r.slots); } else colSlots.push(undefined); }
  const baseCols = useMemo(() => normalizeColumns(piped, props.monoColumns ?? 'font'), [piped, props.monoColumns]);
  const allCols = useMemo(() => (Object.keys(aggModel).length ? baseCols.map((c) => { const fn = aggModel[c.id]; if (fn === undefined) return c; const custom = props.aggregationFunctions?.[fn]; return { ...c, summary: (custom ?? fn) as Summary<R> }; }) : baseCols), [baseCols, aggModel, props.aggregationFunctions]);
  const p = props;
  const propsRef = useRef(props);
  propsRef.current = props;

  /* ---- saved layout (per stateKey) ---- */
  const skey = p.stateKey === false ? null : 'dts:' + (p.stateKey ?? (p.label || 'table'));
  const init = useMemo(() => (props.initialState ? parseGridState(props.initialState) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  /* columns hidden by default (column.defaultHidden): the starting layout and the one "Reset view" returns to */
  const defHidden = useMemo(() => allColsIds(props.columns, true), []); // eslint-disable-line react-hooks/exhaustive-deps
  const defaultLayout = (): ColumnState => (defHidden.length ? { hidden: defHidden } : {});
  const [st, setStRaw] = useState<ColumnState>(() => { const saved = skey ? parseState(sv.storage.get(skey)) : {}; if (!stateIsEmpty(saved)) return saved; const lay = { ...(init?.layout ?? {}) }; if (defHidden.length && !lay.hidden) lay.hidden = defHidden; return lay; });
  /* controlled visibility / pinning: the prop wins, user gestures call the change callbacks instead of storing */
  const setSt = useCallback((patch: Partial<ColumnState>) => {
    const pr = propsRef.current;
    const rest: Partial<ColumnState> = { ...patch };
    if ('hidden' in patch && pr.columnVisibilityModel) { delete rest.hidden; const m: Record<string, boolean> = {}; for (const id of patch.hidden ?? []) m[id] = false; pr.onColumnVisibilityModelChange?.(m); }
    if ('pin' in patch && pr.pinnedColumns) { delete rest.pin; const left: string[] = [], right: string[] = []; for (const [id, v] of Object.entries(patch.pin ?? {})) { if (v === 'left') left.push(id); else if (v === 'right') right.push(id); } pr.onPinnedColumnsChange?.({ left, right }); }
    if (Object.keys(rest).length) setStRaw((c) => ({ ...c, ...rest }));
  }, []);
  const stEff = useMemo<ColumnState>(() => {
    let e = st;
    if (props.columnVisibilityModel) e = { ...e, hidden: Object.entries(props.columnVisibilityModel).filter(([, v]) => v === false).map(([k]) => k) };
    if (props.pinnedColumns) { const pin: Record<string, Pin | 'none'> = {}; (props.pinnedColumns.left ?? []).forEach((id) => (pin[id] = 'left')); (props.pinnedColumns.right ?? []).forEach((id) => (pin[id] = 'right')); e = { ...e, pin }; }
    return e;
  }, [st, props.columnVisibilityModel, props.pinnedColumns]);
  const firstSave = useRef(true);
  const onStateChange = useRef(p.onStateChange);
  onStateChange.current = p.onStateChange;
  useEffect(() => {
    if (firstSave.current) { firstSave.current = false; return; }
    if (skey) { if (stateIsEmpty(st) && sv.storage.remove) sv.storage.remove(skey); else sv.storage.set(skey, serializeState(st)); }
    onStateChange.current?.(st);
  }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  /* ---- columns: order / hidden / pins from the layout ---- */
  const visibleCols = useMemo(() => resolveColumns(allCols.map((c) => ({ id: c.id, pin: c.pin, c })), stEff).map((x) => { const w = wrapOf(x.c.wrap, stEff.wrap?.[x.c.id]); return w === undefined ? x.c : { ...x.c, wrap: w }; }), [allCols, stEff.order, stEff.hidden, stEff.pin, stEff.wrap]); // eslint-disable-line react-hooks/exhaustive-deps
  const groupModel = useMemo(() => p.columnGroupingModel ?? legacyGroups(allCols), [p.columnGroupingModel, allCols]);
  const [closedGroups, setClosedGroups] = useState<ReadonlySet<string>>(() => initialClosed(groupModel));
  const groupShowing = useMemo(() => { const o: Record<string, GroupShowing | undefined> = {}; allCols.forEach((c) => { if (c.groupShowing) o[c.id] = c.groupShowing; }); return o; }, [allCols]);
  const headerLayout = useMemo(() => (groupModel.length ? buildHeaderRows(groupModel, visibleCols.map((c) => c.id), closedGroups, groupShowing) : null), [groupModel, visibleCols, closedGroups, groupShowing]);
  const cols = useMemo(() => (headerLayout && headerLayout.visible.size !== visibleCols.length ? visibleCols.filter((c) => headerLayout.visible.has(c.id)) : visibleCols), [headerLayout, visibleCols]);
  const toggleColGroup = (id: string) => setClosedGroups((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const colsRef = useRef(cols);
  colsRef.current = cols;
  const firstId = visibleCols[0]?.id;
  const autoPin = (c: DenseColumn<R>) => narrow && p.pinFirstWhenNarrow !== false && c.id === firstId && visibleCols.length > 1;
  const pinOf = (c: DenseColumn<R>): Pin | undefined => { if (!F.has('columnPinning')) return undefined; const v = stEff.pin?.[c.id]; return v === 'none' ? undefined : v ?? c.pin ?? (autoPin(c) ? 'left' : undefined); };
  const setPin = (id: string, pp: Pin | null) => { const n = { ...(st.pin ?? {}) }; const def = allCols.find((c) => c.id === id)?.pin; if (pp) { if (pp === def) delete n[id]; else n[id] = pp; } else if (def) n[id] = 'none'; else delete n[id]; setSt({ pin: Object.keys(n).length ? n : undefined }); };
  const bands = headerLayout && headerLayout.depth ? headerLayout : null;
  const [descs, setDescs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!tools || !p.model || !sv.describeFields) return;
    let live = true;
    sv.describeFields(p.model).then((d) => { if (live) setDescs(d || {}); }).catch(() => undefined);
    return () => { live = false; };
  }, [p.model, tools, sv]);

  /* ---- density ---- */
  const kitDefault: Density = touch ? 'touch' : ((theme as any).mes?.densityName === 'comfortable' ? 'standard' : 'dense');
  const densityId: Density = floor ? p.density ?? 'large' : (st.density as Density | undefined) && (st.density as string) in DENSITIES ? (st.density as Density) : p.density ?? kitDefault;
  const dens = DENSITIES[densityId];
  const big = floor || densityId === 'large' || densityId === 'touch';
  /* readable JSON cells (MES): the row grows to the most lines a cell of the first 300 rows shows (at most JSON_MAX_LINES) */
  const jsonLines = useMemo(() => jsonLineCount(cols, p.rows), [cols, p.rows]);
  const rowH = Math.max(densityId === 'dense' ? p.rowHeight ?? dens.row : dens.row, cols.some((c) => isWrapCol(c)) ? Math.max(WRAP_ROW_H, Math.round(dens.font * 2.6)) : 0, jsonLines > 1 ? Math.round(jsonLines * dens.font * 1.3) + 8 : 0);

  const titleCol = cols.find((c) => c.id === p.cardTitle) ?? cols[0];
  const cardFields = cols.filter((c) => c !== titleCol);
  const cardH = 24 + 28 + cardFields.length * (big ? 32 : 24);
  const unitH = cardView ? cardH : rowH;

  /* ---- interaction state ---- */
  const canEdit = F.has('editing') && ((!!p.onCellEdit || !!p.processRowUpdate) && !floor || (!floor && cols.some((c) => !!c.save && !!c.editable)));
  const selMode = F.has('selection') && !!(p.onSelectedKeysChange || p.bulkActions?.length);
  const [innerSel, setInnerSel] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [editing, setEditing] = useState<{ k: string; c: string; init?: string } | null>(null);
  const [ov, setOv] = useState<Record<string, Record<string, unknown>>>({});
  const [busyEdit, setBusyEdit] = useState<{ k: string; c: string } | null>(null);
  const [editErr, setEditErr] = useState<{ k: string; c: string; msg: string } | null>(null);
  /* cellErrors (per row) and the link handler (column.href): stable identities so the memoized rows re-render only when they change */
  const rowErrors = useMemo(() => errorsByRow(props.cellErrors), [props.cellErrors]);
  const onNavigate = useCallback((href: string, row: R) => propsRef.current.onNavigate?.(href, row), []);
  const [confirm, setConfirm] = useState<{ message: string; label: string; tone?: Tone; run: () => Promise<void> | void } | null>(null);
  const [actMenu, setActMenu] = useState<{ x: number; y: number; i: number; c?: string } | null>(null);
  const [colSel, setColSel] = useState<{ c0: number; c1: number } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => { setOv({}); setEditErr(null); }, [p.rows]);
  useEffect(() => { if (p.loading && !p.rows.length) announce(t('loadingRows')); else if (p.refreshing) announce(t('refreshingRows')); }, [p.loading, p.refreshing]); // eslint-disable-line react-hooks/exhaustive-deps

  const overscan = p.overscan ?? 12;
  const scrollRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const headRowRef = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState(600);
  const [headH, setHeadH] = useState(HEAD_H);
  const [theadH, setTheadH] = useState(HEAD_H);
  const [scrollTop, setScrollTop] = useState(0);
  const renderedTop = useRef(0);
  renderedTop.current = scrollTop;
  const [filters, setFilters] = useState<Record<string, ColFilter>>({});
  const [quickInner, setQuickInner] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [page, setPage] = useState(0);
  const [detailH, setDetailH] = useState<Record<string, number>>({});
  const [active, setActive] = useState<Cell | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const [sel, setSel] = useState<Rect | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; r: number; c: number } | null>(null);
  const [tmenu, setTmenu] = useState<{ x: number; y: number } | null>(null);
  const [pick, setPick] = useState<{ kind: 'sort' | 'group'; x: number; y: number } | null>(null);
  const [dropOn, setDropOn] = useState(false);
  const [dropCol, setDropCol] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [live, setLive] = useState({ t: '', n: 0 });
  const toastT = useRef(0);
  const anchor = useRef<Cell | null>(null);
  const lastToggle = useRef<number | null>(null);
  const dragging = useRef(false);
  const pendingFocus = useRef<{ kind: 'cell' | 'head'; r: number; c: number; until: number } | null>(null);
  const raf = useRef(0);
  const announce = useCallback((t: string) => setLive((c) => ({ t, n: c.n + 1 })), []);
  const flash = (m: string) => { setToast(m); announce(m); window.clearTimeout(toastT.current); toastT.current = window.setTimeout(() => setToast(''), 3500); };
  useEffect(() => () => window.clearTimeout(toastT.current), []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      setViewport(el.clientHeight || 600);
      if (headRowRef.current) setHeadH(headRowRef.current.getBoundingClientRect().height || HEAD_H);
      if (theadRef.current) setTheadH(theadRef.current.getBoundingClientRect().height || HEAD_H);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (theadRef.current) ro.observe(theadRef.current);
    return () => ro.disconnect();
  }, []);

  /* Scrolling re-renders only when the visible window drifts out of the overscan (not on every frame). */
  const threshold = Math.max(unitH, (overscan - 2) * unitH);
  const thresholdRef = useRef(threshold);
  thresholdRef.current = threshold;
  const onScroll = useCallback(() => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const el = scrollRef.current;
      if (el && Math.abs(el.scrollTop - renderedTop.current) >= thresholdRef.current) setScrollTop(el.scrollTop);
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => { const up = () => { dragging.current = false; }; window.addEventListener('mouseup', up); return () => window.removeEventListener('mouseup', up); }, []);

  const toTop = () => { if (scrollRef.current) scrollRef.current.scrollTop = 0; setScrollTop(0); setActive(null); setSel(null); setColSel(null); };
  useEffect(() => { if (p.resetKey === undefined) return; toTop(); }, [p.resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const seenKey = useRef(p.resetKey);
  useEffect(() => { if (seenKey.current === p.resetKey) return; seenKey.current = p.resetKey; if (Object.keys(filters).length) setFilters({}); });

  /* ---- sort ---- */
  const [sortsInner, setSortsInner] = useState<SortKey[]>(() => st.sort ?? (init?.sorts.length ? init.sorts : null) ?? (p.defaultSort ? [p.defaultSort] : []));
  const sorts = useMemo(() => {
    let s = sortsInner;
    if (p.sortModel !== undefined) s = p.sortModel;
    else if (p.sort !== undefined) { const prim = p.sort; s = prim ? [prim, ...(sortsInner[0]?.id === prim.id ? sortsInner.slice(1) : []).filter((x) => x.id !== prim.id)] : []; }
    return uniqueSorts(s.filter((x) => allCols.some((c) => c.id === x.id)));
  }, [sortsInner, p.sort, p.sortModel, allCols]);
  const multiOK = !p.manualSort && !floor && F.has('multiSort');
  const setSorts = (next0: SortKey[]) => { const next = uniqueSorts(next0); setSortsInner(next); if (p.sort === undefined && p.sortModel === undefined) setSt({ sort: next.length ? next : undefined }); p.onSortChange?.(next[0] ?? null); p.onSortModelChange?.(next); };
  const addSort = (id: string, dir?: 'asc' | 'desc') => {
    const i = sorts.findIndex((s) => s.id === id);
    if (!sorts.length) { setSorts([{ id, dir: dir ?? 'asc' }]); return; }
    if (i < 0) { if (multiOK) setSorts([...sorts, { id, dir: dir ?? 'asc' }]); return; }
    if (dir) { setSorts(sorts.map((s) => (s.id === id ? { ...s, dir } : s))); return; }
    setSorts(sorts[i].dir === 'asc' ? sorts.map((s) => (s.id === id ? { ...s, dir: 'desc' } : s)) : sorts.filter((s) => s.id !== id));
  };
  const sortClick = (id: string, shift: boolean) => { if (shift && multiOK) addSort(id); else { const n = nextSort(sorts[0] ?? null, id); setSorts(n ? [n] : []); } };

  /* ---- grouping + tree ---- */
  const [groupInner, setGroupInner] = useState<string[]>(() => st.groupBy ?? p.defaultGroupBy ?? []);
  const treeOn = F.has('treeData') && !!p.tree && !!(p.tree.getChildren || p.tree.parentKey);
  const groupBy = useMemo(() => (treeOn || !F.has('grouping') ? EMPTY_ARR : (p.groupBy ?? groupInner)).filter((id) => allCols.some((c) => c.id === id)), [p.groupBy, groupInner, treeOn, allCols]);
  const setGroupBy = (fn: string[] | ((g: string[]) => string[])) => { const n = typeof fn === 'function' ? fn(groupBy) : fn; setGroupInner(n); if (p.groupBy === undefined) setSt({ groupBy: n.length ? n : undefined }); p.onGroupByChange?.(n); setClosed(EMPTY_SET); };
  const grouped = groupBy.length > 0;
  const rowKeyRef = useRef(p.rowKey); rowKeyRef.current = p.rowKey;
  const stableKey = useCallback((r: R, i: number) => rowKeyRef.current(r, i), []);
  const treeRef = useRef(p.tree); treeRef.current = p.tree;
  const treeSpec = useMemo<TreeSpec<R> | undefined>(() => (treeOn ? { getChildren: p.tree!.getChildren ? (r: R) => treeRef.current!.getChildren!(r) : undefined, parentKey: p.tree!.parentKey ? (r: R) => treeRef.current!.parentKey!(r) : undefined } : undefined), [treeOn, !!p.tree?.getChildren, !!p.tree?.parentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [treeOpen, setTreeOpen] = useState<ReadonlySet<string> | 'all'>(() => (p.defaultTreeExpanded === 'all' ? 'all' : EMPTY_SET));
  const treeExpanded: ReadonlySet<string> | 'all' = p.treeExpandedKeys ?? treeOpen;

  /* ---- filters, view ---- */
  const kinds = useMemo(() => {
    const o: Record<string, FilterKind> = {};
    allCols.forEach((c) => {
      if (c.kind) { o[c.id] = c.kind; return; }
      if (c.numeric) { o[c.id] = 'number'; return; }
      let k: FilterKind = 'text';
      for (let i = 0; i < Math.min(30, p.rows.length); i++) { const v = (c.filterValue ?? c.sortValue ?? c.value)?.(p.rows[i]); if (isBlank(v)) continue; k = v instanceof Date ? 'date' : typeof v === 'number' ? 'number' : 'text'; break; }
      o[c.id] = k;
    });
    return o;
  }, [allCols, p.rows.length ? p.rows[0] : null]); // eslint-disable-line react-hooks/exhaustive-deps
  const modelCols = useMemo<ModelColumn<R>[]>(() => allCols.map((c) => ({ id: c.id, value: c.value, sortValue: c.sortValue, filterValue: c.filterValue, text: (r: R) => (c.cell?.type === 'sparkline' ? '' : cellText(c, r, sv)), kind: kinds[c.id], summary: c.summary, summaryValue: c.summaryValue })), [allCols, kinds, sv]);
  const haystack = useMemo(() => makeHaystack(modelCols), [modelCols]);
  const serverFilter = p.filterMode === 'server';
  const serverPaging = p.paginationMode === 'server';
  const canFilter = (c: DenseColumn<R>) => tools && F.has('filtering') && (c.filterable ?? !!(c.value || c.sortValue || c.filterValue));
  const activeFilters = cols.filter((c) => canFilter(c) && filterOn(filters[c.id], kinds[c.id]));
  const quick = !F.has('quickFilter') ? '' : typeof p.quickFilter === 'string' ? p.quickFilter : quickInner;
  const setFilter = (id: string, f: ColFilter | undefined) => {
    setFilters((cur) => { const n = { ...cur }; if (f) n[id] = f; else delete n[id]; return n; });
    /* server mode: the menu filter travels in the filter model (the server query) as well */
    if (serverFilter) { const k = kinds[id] ?? 'text'; setFilterModel(withMenuItems(filterModelRef.current, id, f && filterOn(f, k) ? colFilterToItems(id, f, k) : [])); }
  };
  const [fmInner, setFmInner] = useState<FilterModel>(() => parseFilterModel(props.initialState?.filterModel ?? EMPTY_FILTER_MODEL));
  const filterModel = p.filterModel ?? fmInner;
  const filterModelRef = useRef(filterModel); filterModelRef.current = filterModel;
  const setFilterModel = useCallback((m: FilterModel) => { if (propsRef.current.filterModel === undefined) setFmInner(m); propsRef.current.onFilterModelChange?.(m); }, []);
  const colInfo = useMemo(() => {
    const m = new Map<string, { type: FilterType; raw: (r: R) => unknown; text: (r: R) => string; operators?: FilterOperator[] }>();
    allCols.forEach((c) => {
      const k = kinds[c.id];
      const type: FilterType = c.type ? getColumnType(c.type).filterType : (k === 'number' ? 'number' : k === 'date' ? 'date' : 'string');
      m.set(c.id, { type, raw: (r) => (c.filterValue ?? c.value)?.(r), text: (r) => cellText(c, r, sv) ?? '', operators: c.filterOperators || c.filterOperatorsExtra ? operatorsFor(type, c.filterOperators, c.filterOperatorsExtra) : undefined });
    });
    return m;
  }, [allCols, kinds, sv]);
  const rowFilter = useMemo(() => compileFilterModel<R>(filterModel, (f) => colInfo.get(f)), [filterModel, colInfo]);
  const shapers = useMemo(() => F.modules.flatMap((m) => (m.shaper ? [m.shaper] : [])), [F]);
  /* column.serverSortable false under manualSort: the table sorts the loaded rows itself (the server cannot) */
  const sortedWithinLoaded = !!p.manualSort && loadedOnlySort(allCols, sorts);
  const manualSort = p.manualSort && !sortedWithinLoaded;
  const viewOpts = { shapers, rowFilter: serverFilter ? null : rowFilter, columns: modelCols, rowKey: stableKey, quick: serverFilter ? '' : quick, haystack, filters: serverFilter ? {} : filters, kinds, sorts: floor ? (sorts.length ? sorts : p.defaultSort ? [p.defaultSort] : []) : sorts, manualSort, groupBy, groupClosed: closed, tree: treeSpec, treeExpanded, rowLimit: p.rowLimit };
  /* optional view engine (columnarEngineFeature): the flat view computed off the synchronous memo; null = compute it here */
  const filterTypes = useMemo(() => { const o: Record<string, FilterType> = {}; colInfo.forEach((v, k) => { o[k] = v.type; }); return o; }, [colInfo]);
  const plainFilter = useCallback((f: string) => { const c = allCols.find((x) => x.id === f); return !!c && !c.filterValue && !c.sortValue && !c.filterOperators && !c.filterOperatorsExtra && !c.valueFormatter && !c.options && (!c.type || c.type === 'string' || c.type === 'number' || c.type === 'date' || c.type === 'dateTime' || c.type === 'boolean'); }, [allCols]);
  let eng: ViewEngineResult<R> | null = null;
  for (const m of F.modules) { if (!m.useViewEngine) continue; const r = m.useViewEngine({ rows: p.rows, columns: modelCols, rowKey: stableKey, sorts: viewOpts.sorts ?? [], manualSort, filterModel, filterTypes, plainFilter, rowLimit: p.rowLimit, quick, columnFilters: activeFilters.length > 0, grouped, tree: !!treeSpec, serverFilter }) as ViewEngineResult<R> | null; if (!eng && r) eng = r; }
  const engResult = eng ? eng.result : undefined;
  const view = useMemo<ViewResult<R>>(() => {
    if (engResult !== undefined) { if (!engResult) return EMPTY_VIEW; const rows = engResult.rows.length === p.rows.length ? p.rows : engResult.rows; return { items: lazyItems(rows as R[], engResult.idx, stableKey), matched: engResult.matched, groupPaths: [], parentKeys: [] }; }
    return buildView(p.rows, viewOpts);
  }, [engResult, p.rows, shapers, modelCols, haystack, filters, rowFilter, kinds, quick, sorts, manualSort, groupBy, closed, treeSpec, treeExpanded, p.rowLimit, floor]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadingNow = !!p.loading || (!!eng && eng.pending && !eng.result), refreshingNow = !!p.refreshing || (!!eng && eng.pending && !!eng.result);
  const onEngineCancel = () => { eng?.cancel(); setSorts([]); setFilterModel(EMPTY_FILTER_MODEL); };
  const entries = view.items;

  /* ---- paging, window ---- */
  const size = grouped || treeOn || !tools || !F.has('pagination') ? 0 : p.paginationModel?.pageSize ?? st.pageSize ?? p.pageSize ?? 100;
  const scaleRes = useScaleCheck(treeOn ? 'densetable-tree' : grouped ? 'densetable-grouped' : eng ? 'densetable-columnar' : size === 0 ? 'densetable-all' : 'densetable', p.rows.length, p.onLimitExceeded);
  const pages = size ? Math.max(1, Math.ceil((serverPaging ? p.totalRows ?? entries.length : entries.length) / size)) : 1;
  const pg = Math.min(p.paginationModel ? p.paginationModel.page : page, pages - 1);
  const pinTopRows = p.pinnedRows?.top, pinBotRows = p.pinnedRows?.bottom;
  const pinT = pinTopRows?.length ?? 0, pinB = pinBotRows?.length ?? 0;
  const list = useMemo(() => {
    const base = size && !serverPaging ? entries.slice(pg * size, pg * size + size) : entries;
    if (!pinTopRows?.length && !pinBotRows?.length) return base;
    const mk = (rows: readonly R[] | undefined, off: number): ViewItem<R>[] => (rows ?? []).map((row, k) => ({ kind: 'row' as const, key: stableKey(row, -1 - off - k), row, src: -1, depth: 0, expandable: false, expanded: false }));
    return composeItems(mk(pinTopRows, 0), base, mk(pinBotRows, pinTopRows?.length ?? 0));
  }, [entries, size, pg, serverPaging, pinTopRows, pinBotRows, stableKey]);
  const sortSig = sorts.map((s) => s.id + s.dir).join(',');
  useEffect(() => { setPage(0); toTop(); }, [filters, sortSig, groupBy.join('␟'), size, quick]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectableRef = useRef(p.isRowSelectable); selectableRef.current = p.isRowSelectable;
  /* row keys of the selectable rows. A lazy (engine) view only builds them while something is selected (or on demand: select all, shift range), so a sort of a million rows does not create a million strings */
  const lazyView = !!(entries as any).__lazy;
  const keysCache = useRef<{ e: unknown; ok: unknown; k: string[] } | null>(null);
  const computeKeys = (): string[] => {
    const c = keysCache.current, ok = p.isRowSelectable;
    if (c && c.e === entries && c.ok === ok) return c.k;
    const out: string[] = [];
    for (const e of entries) if (e.kind === 'row' && (!ok || ok(e.row))) out.push(e.key);
    keysCache.current = { e: entries, ok, k: out };
    return out;
  };
  const hasSelection = !!(p.selectedKeys ?? innerSel)?.size;
  const dataKeys = useMemo(() => (lazyView && !hasSelection ? EMPTY_KEYS : computeKeys()), [entries, p.isRowSelectable, lazyView, hasSelection]); // eslint-disable-line react-hooks/exhaustive-deps

  const detailCache = useRef(new Map<string, ReactNode>());
  const [detailInner, setDetailInner] = useState<ReadonlySet<string>>(EMPTY_SET);
  const detailToggle = F.has('masterDetail') && !!p.renderDetail && (p.expandedKeys === undefined || !!p.onExpandedKeysChange);
  const detailSet = p.expandedKeys ?? detailInner;
  const expanded = F.has('masterDetail') && p.renderDetail && detailSet.size ? detailSet : null;
  const estimate = p.detailEstimate ?? 120;
  const getH = p.getRowHeight;
  const [autoH, setAutoH] = useState<Record<string, number>>({});
  const onAutoHeight = useCallback((k: string, h: number) => setAutoH((m) => (Math.abs((m[k] ?? -1) - h) < 0.5 ? m : { ...m, [k]: h })), []);
  const rhOf = (row: R): number | undefined => { const h = getH ? getH(row) : undefined; return typeof h === 'number' && h > 0 ? h : undefined; };
  const offsets = useMemo(() => ((expanded || getH) && !cardView ? buildOffsets(list.length, rowH, (i) => { const it = list[i]; let x = expanded && expanded.has(it.key) ? detailH[it.key] ?? estimate : 0; if (getH && it.kind === 'row') { const h = getH(it.row); if (h === 'auto') x += (autoH[it.key] ?? rowH * 1.6) - rowH; else if (typeof h === 'number' && h > 0) x += h - rowH; } return x; }) : null), [expanded, getH, autoH, list, rowH, detailH, estimate, cardView]);
  const bodyTop = Math.max(0, scrollTop);
  const headOff = cardView ? 0 : theadH;
  const bodyView = Math.max(unitH, viewport - headOff);
  const win0 = offsets ? windowVariable(offsets, bodyTop, bodyView, overscan) : windowFixed(list.length, bodyTop, bodyView, unitH, overscan);
  const { start, end } = keepIndex(win0, active ? active.r : null, list.length);
  const topOf = (i: number) => (offsets ? offsets[i] : i * unitH);
  const totalH = offsets ? offsets[list.length] : list.length * unitH;
  const nMid0 = pinT, nMid1 = list.length - pinB;
  const wStart = Math.max(start, nMid0), wEnd = Math.max(wStart, Math.min(end, nMid1));
  const gIdx = useMemo(() => (grouped && F.has('stickyGroups') && !cardView ? groupIndex(list as ArrayLike<{ kind: string; depth: number }>) : null), [grouped, list, cardView]); // eslint-disable-line react-hooks/exhaustive-deps
  const stickyIdx = gIdx && wStart > nMid0 ? stickyChain(gIdx, wStart, list[wStart]?.kind === 'group' ? list[wStart].depth : Infinity).filter((i) => i >= nMid0) : [];
  const topPad = Math.max(0, topOf(wStart) - topOf(nMid0) - stickyIdx.length * unitH);
  const bottomPad = Math.max(0, topOf(nMid1) - topOf(wEnd));
  const onDetailHeight = useCallback((id: string, h: number) => setDetailH((m) => (Math.abs((m[id] ?? -1) - h) < 0.5 ? m : { ...m, [id]: h })), []);

  const { hasMore, onEndReached, loading } = p;
  useEffect(() => { if (!size && F.has('infiniteLoading') && hasMore && onEndReached && !loading && list.length && end >= list.length - Math.max(10, overscan)) onEndReached(); }, [end, list.length, hasMore, loading, onEndReached, overscan, size]);
  const fetchAllRef = useRef(false);
  const groupStep = p.onFetchMore ?? onEndReached;
  useEffect(() => {
    if (!grouped || !hasMore || loading) { if (!hasMore) fetchAllRef.current = false; return; }
    if (groupStep) groupStep(); else if (p.onFetchAll && !fetchAllRef.current) { fetchAllRef.current = true; p.onFetchAll(); }
  }, [grouped, hasMore, loading, groupStep, p.rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- selection ---- */
  const selected = p.selectedKeys ?? (selMode ? innerSel : undefined);
  /* "Select all N matching" (onAllMatchingChange): a flag beside the keys, cleared by any other selection change */
  const [allMatchInner, setAllMatchInner] = useState(false);
  const allMatch = !!p.onAllMatchingChange && (p.allMatching ?? allMatchInner);
  const setAllMatch = (on: boolean) => { if (p.allMatching === undefined) setAllMatchInner(on); p.onAllMatchingChange?.(on); };
  const setSelected = (n: Set<string>) => { if (!p.selectedKeys) setInnerSel(n); if (allMatch) setAllMatch(false); p.onSelectedKeysChange?.(n); };
  const selCtx = useMemo<SelectionCtx>(() => ({ parentOf: (k) => view.treeParents?.get(k) ?? null, childrenOf: (k) => view.treeChildren?.get(k) ?? [] }), [view]);
  /* user gestures pass through the registered modules' transformSelection (selection propagation...) */
  const commitSel = (next: Set<string>, prev: ReadonlySet<string>) => { let n = next; for (const m of F.modules) if (m.transformSelection) n = m.transformSelection(n, prev, selCtx); setSelected(n); };
  const toggle = (k: string, shift = false) => {
    if (!selMode) return;
    const cur = selected ?? EMPTY_SET;
    const keys = shift ? computeKeys() : dataKeys;
    const idx = shift && lastToggle.current !== null ? keys.indexOf(k) : -1;
    if (selectableRef.current) { const e = entries.find((x) => x.kind === 'row' && x.key === k) as RowItem<R> | undefined; if (e && !selectableRef.current(e.row)) return; }
    if (p.selectionMode === 'single') commitSel(cur.has(k) ? new Set() : new Set([k]), cur);
    else if (idx >= 0) commitSel(rangeKeys(keys, cur, lastToggle.current!, idx), cur); else commitSel(toggleKey(cur, k), cur);
    lastToggle.current = lazyView ? idx >= 0 ? idx : computeKeys().indexOf(k) : dataKeys.indexOf(k);
  };
  const groupSelect = selMode && p.selectionMode !== 'single' && F.modules.some((m) => m.selectableGroups);
  const groupCache = useRef(new WeakMap<object, { sel: unknown; st: 'none' | 'some' | 'all' }>());
  const groupKeys = (g: GroupItem<R>) => g.srcs.map((s, i) => rowKeyRef.current(g.rows[i], s)).filter((k, i) => !p.isRowSelectable || p.isRowSelectable(g.rows[i]));
  const groupState = (g: GroupItem<R>): 'none' | 'some' | 'all' => {
    const hit = groupCache.current.get(g);
    if (hit && hit.sel === selected) return hit.st;
    const st = selectState(groupKeys(g), selected);
    groupCache.current.set(g, { sel: selected, st });
    return st;
  };
  const toggleGroupSel = (g: GroupItem<R>) => {
    const keys = groupKeys(g);
    const cur = selected ?? EMPTY_SET;
    const next = new Set(cur);
    if (selectState(keys, cur) === 'all') keys.forEach((k) => next.delete(k)); else keys.forEach((k) => next.add(k));
    commitSel(next, cur);
  };
  const selState = selectState(dataKeys, selected);
  const allSelected = selState === 'all', someSelected = selState === 'some';
  useEffect(() => { if (selected) announce(t('rowsSelected', { n: fmtCount(selected.size) })); }, [selected?.size]); // eslint-disable-line react-hooks/exhaustive-deps

  /* announcements: sort and filter results */
  const sortAnn = useRef(sortSig);
  useEffect(() => { if (sortAnn.current === sortSig) return; sortAnn.current = sortSig; announce(sorts.length ? 'Sorted by ' + sorts.map((s) => headName(allCols.find((c) => c.id === s.id)!) + (s.dir === 'asc' ? ' ascending' : ' descending')).join(', then ') : 'Sort cleared'); }, [sortSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const filterSig = activeFilters.length + '|' + quick;
  const filterAnn = useRef(filterSig);
  useEffect(() => { if (filterAnn.current === filterSig) return; filterAnn.current = filterSig; const t = window.setTimeout(() => announce(`${fmtCount(view.matched)} of ${fmtCount(p.rows.length)} rows match`), 400); return () => window.clearTimeout(t); }, [filterSig, view.matched]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- columns: widths, fit, pins ---- */
  /* best-fit widths (column.bestFit) are kept for this mount only, under the user's own widths (st.widths, saved) */
  const [bestW, setBestW] = useState<Record<string, number>>({});
  const userW = Object.keys(bestW).length ? { ...bestW, ...(st.widths ?? {}) } : st.widths ?? {};
  const reorderOn = F.has('rowReorder') && !!p.onRowOrderChange && !cardView;
  const blockWhy = reorderOn ? reorderBlock({ sorted: sorts.length > 0 && !p.manualSort, filtered: activeFilters.length > 0 || filterModel.items.length > 0 || !!quick, grouped, tree: treeOn, limited: !!p.rowLimit }) : null;
  const lead = (selMode ? 1 : 0) + (detailToggle ? 1 : 0) + (reorderOn ? 1 : 0);
  const reorderW = big ? 44 : 28;
  const checkW = big ? 52 : 34, expW = big ? 48 : 28;
  const reorderLeft = (selMode ? checkW : 0) + (detailToggle ? expW : 0);
  const leadW = reorderLeft + (reorderOn ? reorderW : 0);
  const fitted = useMemo(() => {
    const out: Record<string, number> = {};
    const sample = (p.rows as R[]).slice(0, 400);
    const fam = theme.typography.fontFamily || 'sans-serif';
    const body = dens.font + 'px ' + fam;
    cols.forEach((c) => {
      if (typeof c.width === 'number') return; // an explicit width is kept: neither a long heading nor long cells resize the column (the heading truncates with a tooltip; api.autosizeColumns or a drag still can)
      const head = typeof c.header === 'string' ? textW(c.header, '500 ' + Math.max(13, dens.font - 1) + 'px ' + fam) + (canFilter(c) || c.description ? 70 : 44) : 0;
      let longest = 0;
      if (c.value) for (const r of sample) { const t = cellText(c, r, sv); if (t) longest = Math.max(longest, textW(t, c.font === 'mono' ? '13px ui-monospace, Menlo, Consolas, monospace' : body)); }
      if (!longest && !head) return;
      const rich = !!c.render || !!c.cell;
      const want = Math.ceil(Math.max(Math.min(head, HEAD_CAP), longest + 20 + (rich ? 28 : 0) + (treeOn && c === cols[0] ? 80 : 0)));
      if (isWrapCol(c)) out[c.id] = Math.max(120, Math.min(want, WRAP_MAX));
      else if (rich || c.width === undefined) { if (typeof c.width === 'number') out[c.id] = Math.max(c.width, Math.min(want, FIT_MAX)); else if (longest) out[c.id] = Math.min(want, FIT_MAX); }
      else if (longest) out[c.id] = Math.min(Math.max(want, COL_MIN), FIT_MAX);
    });
    return out;
  }, [cols, p.rows, theme, tools, dens.font, sv, treeOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const widthOf = (c: DenseColumn<R>): number | string | undefined => { const w0 = userW[c.id] ?? fitted[c.id] ?? c.width; const w = typeof w0 === 'number' && c.maxWidth ? Math.min(w0, c.maxWidth) : w0; if (!(autoPin(c) && !st.pin?.[c.id])) return w;
    /* the auto-pinned first column on a narrow screen: wide enough to read (up to half the table, at least 140 px) but never below its own minWidth */
    const cap = Math.max(c.minWidth ?? 0, Math.max(140, Math.round(boxW * 0.5)));
    return Math.max(c.minWidth ?? 0, typeof w === 'number' ? Math.min(w, cap) : Math.min(cap, 180)); };
  const numW = (c: DenseColumn<R>): number => { const w = widthOf(c); return typeof w === 'number' ? w : c.minWidth ?? 120; };
  const setWidth = (id: string, w: number | null) => { const n = { ...(st.widths ?? {}) }; const mx = allCols.find((x) => x.id === id)?.maxWidth; if (w === null) delete n[id]; else n[id] = Math.min(mx ?? Infinity, Math.max(COL_MIN, Math.round(w))); p.onColumnResize?.(id, w === null ? null : n[id]); setSt({ widths: Object.keys(n).length ? n : undefined }); };
  /** Fit columns to their content (api.autosizeColumns / autosizeOnMount). Measures the first 2,000 rows. */
  const autosizeColumns = (o?: AutosizeOptions, keep?: false) => {
    if (!F.has('columnResize')) return;
    const fam = theme.typography.fontFamily || 'sans-serif';
    const body = dens.font + 'px ' + fam, headFont = '500 ' + Math.max(13, dens.font - 1) + 'px ' + fam;
    const spread = (o?.sample ?? p.autosizeOptions?.sample) === 'spread';
    const sample = spread ? (p.rows as R[]) : (p.rows as R[]).slice(0, 2000);
    const want = o?.columns ? new Set(o.columns) : null;
    const items = cols.map((c) => {
      const rich = !!c.render || !!c.cell;
      const cells: number[] = [];
      const extra = (rich ? 28 : 0) + (treeOn && c === cols[0] ? 80 : 0), font = c.font === 'mono' ? '13px ui-monospace, Menlo, Consolas, monospace' : body;
      if (c.value && (!want || want.has(c.id))) {
        if (spread) { const texts: string[] = []; for (const r of sample) texts.push(cellText(c, r, sv) ?? ''); for (const t of sampleTexts(texts)) if (t) cells.push(textW(t, font) + extra); }
        else for (const r of sample) { const t = cellText(c, r, sv); if (t) cells.push(textW(t, font) + extra); }
      }
      return { id: c.id, header: typeof c.header === 'string' ? textW(c.header, headFont) + (canFilter(c) || c.description ? 50 : 24) : 0, cells, min: Math.max(COL_MIN, c.minWidth ?? 0), max: c.maxWidth ?? 600, current: numW(c) };
    });
    const w = autosizeWidths(items, { containerWidth: boxW - leadW - actW - 2, ...p.autosizeOptions, ...o });
    if (keep === false) { setBestW((cur) => ({ ...cur, ...w })); return; }
    const n = { ...(st.widths ?? {}) };
    for (const [id, v] of Object.entries(w)) { n[id] = v; p.onColumnResize?.(id, v); }
    setSt({ widths: n });
  };
  const autoDone = useRef(false);
  useEffect(() => { if (p.autosizeOnMount && !autoDone.current && p.rows.length) { autoDone.current = true; autosizeColumns(); } }, [p.autosizeOnMount, p.rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  /* column.bestFit: fit those columns once, on the first rows (spread sample, outliers kept); a width the user saved wins */
  const bestFitDone = useRef(false);
  useEffect(() => {
    if (bestFitDone.current || !p.rows.length || p.autosizeOnMount) return;
    const ids = cols.filter((c) => c.bestFit && st.widths?.[c.id] === undefined).map((c) => c.id);
    bestFitDone.current = true;
    if (ids.length) autosizeColumns({ columns: ids, sample: 'spread', includeOutliers: true, expand: false }, false);
  }, [p.rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const resizeRel = useRef<PointerDragHandle | null>(null); // the resize drag in progress: removed on unmount
  useEffect(() => () => { resizeRel.current?.dispose(); resizeRel.current = null; }, []);
  const startResize = (c: DenseColumn<R>, e: any) => {
    e.preventDefault(); e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).closest('th') as HTMLElement;
    const x0 = e.clientX, w0 = th.getBoundingClientRect().width;
    const dir = sv.direction === 'rtl' || getComputedStyle(th).direction === 'rtl' ? -1 : 1;
    let lastW = w0;
    const mv = (ev: PointerEvent) => { lastW = Math.min(c.maxWidth ?? Infinity, Math.max(COL_MIN, Math.round(w0 + dir * (ev.clientX - x0)))); setStRaw((cur) => ({ ...cur, widths: { ...(cur.widths ?? {}), [c.id]: lastW } })); };
    resizeRel.current?.dispose();
    resizeRel.current = trackPointerDrag(window, mv, () => { resizeRel.current = null; p.onColumnResize?.(c.id, lastW); }); // pointercancel ends it like pointerup
  };
  const actW = useMemo(() => {
    if (!p.rowActions) return 0;
    let inl = 0, mn = false;
    for (const r of (p.rows as R[]).slice(0, 60)) { const { inline, rest } = splitActions(p.rowActions(r).filter((a) => !a.hidden)); inl = Math.max(inl, inline.length); if (rest.length) mn = true; }
    return Math.max(floor ? 70 : 40, inl * (floor ? 118 : big ? 100 : 84) + (mn ? (floor || big ? 64 : 34) : 0) + 12);
  }, [p.rows, p.rowActions, floor, big]);
  const pins = cols.map(pinOf);
  const pinLayout = useMemo(() => pinOffsets(cols.map(numW), pins, leadW, actW), [cols, st.widths, bestW, fitted, st.pin, leadW, actW, narrow]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasPins = pins.some(Boolean);
  const span = cols.length + lead + (p.rowActions ? 1 : 0);
  const hasSummary = F.has('footerAggregates') && cols.some((c) => c.summary);
  const aggPos = p.aggregationPosition ?? 'both';
  const minWidth = p.minWidth ?? cols.reduce((s, c) => s + numW(c), leadW + actW);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const m = () => setScW(el.clientWidth);
    m();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(m);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cardView]); // eslint-disable-line react-hooks/exhaustive-deps
  /* spare room (a table wider than its columns) goes to the FLEXIBLE columns only, in proportion to their own widths; a column with an explicit width keeps it */
  const spare = scW > 0 ? Math.max(0, scW - Math.max(minWidth, 0)) : 0;
  const flexSum = spare > 0 ? cols.reduce((s, c, i) => s + (typeof c.width !== 'number' && userW[c.id] === undefined && !pins[i] ? numW(c) : 0), 0) : 0;
  /* column.flex weights (opt-in): when a visible column has one, the spare room goes to the weighted columns only */
  const flexAdd = cols.some((c) => (c.flex ?? 0) > 0) ? flexShares(cols.map((c, i) => ({ width: numW(c), flex: typeof widthOf(c) === 'string' ? undefined : c.flex, maxWidth: c.maxWidth, fixed: !!pins[i] || userW[c.id] !== undefined })), spare) : null;
  const colWidth = (c: DenseColumn<R>, i: number): number | string | undefined => {
    if (pins[i]) return numW(c);
    const w = widthOf(c);
    if (flexAdd) return (c.flex ?? 0) > 0 && typeof w !== 'string' ? numW(c) + flexAdd[i] : w;
    return flexSum > 0 && typeof c.width !== 'number' && userW[c.id] === undefined && typeof w === 'number' ? w + Math.floor((spare * w) / flexSum) : w;
  };
  const hasFilter = cols.some((c) => c.filter !== undefined) || F.modules.some((m) => m.headerFilterRow);
  const bandRows = bands ? bands.depth : 0;
  const bandH = big ? 44 : BAND_H;
  const baseIndex = 2 + bandRows + (hasFilter ? 1 : 0);
  const total = Math.max(p.totalRows ?? entries.length, entries.length);
  const tabRow = active !== null && active.r >= start && active.r < end ? active.r : start;
  const tabCol = Math.max(0, Math.min(cols.length - 1, active?.c ?? 0));
  const headStop = Math.max(0, Math.min(cols.length - 1, head ?? 0));

  /* ---- footer totals (memoized: not recomputed on scroll) ---- */
  const footer = useMemo(() => {
    if (!hasSummary || aggPos === 'inline') return null;
    let rows: R[] | null = null;
    const getRows = (): R[] => {
      if (rows) return rows;
      const out: R[] = [];
      if (grouped) { for (const e of entries) if (e.kind === 'group' && e.depth === 0) pushAll(out, e.rows); } else if ((entries as any).__lazy) { const all = (entries as any).__rows() as R[]; for (let i = 0; i < all.length; i++) out.push(all[i]); } else for (const e of entries) if (e.kind === 'row') out.push(e.row);
      return (rows = out);
    };
    const eagg = !grouped && (entries as any).__lazy ? engResult?.aggregate : undefined;
    const cells = cols.map((c) => {
      if (!c.summary) return '';
      if (eagg && typeof c.summary === 'string' && !c.summaryValue && !c.sortValue) { const v = eagg(c.id, c.summary); if (v !== undefined) return v === null ? '' : fmtAgg(v, sv); }
      return fmtAgg(aggregate(c.summary, getRows(), c.summaryValue ?? c.value), sv);
    });
    return { n: eagg ? entries.length : getRows().length, cells };
  }, [hasSummary, aggPos, entries, grouped, cols, sv, engResult]);

  /* ---- copy + export ---- */
  const exportCols: ExportCol[] = cols.filter((c) => c.exportValue || c.value).map((c) => ({ header: headName(c), get: (r: any) => (c.exportValue ?? c.value)!(r) }));
  const exportShape = (): { rows: R[]; cols: ExportCol[] } => {
    if (!grouped) { if ((entries as any).__lazy) return { rows: (entries as any).__rows() as R[], cols: exportCols }; const rows: R[] = []; for (const e of entries) if (e.kind === 'row') rows.push(e.row); return { rows, cols: exportCols }; }
    const all = buildView(p.rows, { ...viewOpts, groupClosed: undefined });
    const rows: R[] = []; const labels = new Map<R, string[]>(); const path: string[] = [];
    for (const e of all.items) { if (e.kind === 'group') { path[e.depth] = e.value; path.length = e.depth + 1; } else { rows.push(e.row); labels.set(e.row, path.slice()); } }
    const gc = groupBy.map((id) => allCols.find((c) => c.id === id)!).filter(Boolean);
    return { rows, cols: [...gc.map((c, i) => ({ header: 'Group: ' + headName(c), get: (r: any) => labels.get(r)?.[i] })), ...exportCols] };
  };
  const exportNote = () => `${fmtCount(view.matched)} rows${grouped ? ' · grouped by ' + groupBy.length + ' column' + (groupBy.length === 1 ? '' : 's') : ''}${activeFilters.length ? ' · ' + activeFilters.length + ' column filter' + (activeFilters.length === 1 ? '' : 's') : ''}`;
  /* ---- optional feature modules (tables/features/*.tsx): the core never imports them ---- */
  const cellRender = useMemo<CellRenderFn | null>(() => { const fs = F.modules.filter((m) => m.renderCell); if (!fs.length) return null; return (spec, v, t, r, h) => { for (const m of fs) { const x = m.renderCell!(spec, v, t, r, h); if (x !== undefined) return x; } return undefined; }; }, [F]);
  const colMenuHandlers = useRef<NonNullable<FeatureSlots['columnMenu']>[]>([]);
  const ctxHeaderHandlers = useRef<NonNullable<FeatureSlots['contextMenuHeader']>[]>([]);
  const host: FeatureHost = {
    label: p.label, stateKey: skey, storage: sv.storage,
    columns: allCols.map((c) => ({ id: c.id, header: headName(c), hideable: c.hideable !== false, defaultPin: c.pin })),
    state: { ...st, sort: sorts.length ? sorts : undefined, groupBy: grouped ? groupBy : undefined },
    patchState: setSt,
    applyState: (v) => { setStRaw(v); setSortsInner(v.sort ?? []); setGroupInner(v.groupBy ?? []); setClosed(EMPTY_SET); p.onSortChange?.(v.sort?.[0] ?? null); },
    filters: F.has('filtering') ? { model: filterModel, set: setFilterModel, columns: allCols.filter((c) => c.filterable !== false && !!(c.value || c.filterValue)).map((c) => { const i = colInfo.get(c.id)!; return { id: c.id, header: headName(c), type: i.type, options: c.options, operators: operatorsFor(i.type, c.filterOperators, c.filterOperatorsExtra) }; }) } : null,
    aggregation: F.has('footerAggregates') ? { model: aggModel, set: setAggModel, functions: [...AGGREGATION_FUNCTIONS, ...Object.keys(p.aggregationFunctions ?? {})], columns: allCols.filter((c) => !!c.value).map((c) => ({ id: c.id, header: headName(c), numeric: !!c.numeric || kinds[c.id] === 'number', fn: typeof c.summary === 'string' ? c.summary : aggModel[c.id] })) } : null,
    exportShape, flash, anchor: () => scrollRef.current, note: exportNote, rows: p.rows, valueOf: (row, id) => allCols.find((c) => c.id === id)?.value?.(row),
    viewParam: p.viewParam,
    exportAll: p.exportFetchAll ? { fetchAll: p.exportFetchAll as ExportFetchAll<unknown>, query: () => ({ sort: serverSorts(allCols, sorts), filterModel, quickFilter: quick }), totalRows: p.totalRows } : undefined,
    column: (id) => {
      const c = allCols.find((x) => x.id === id);
      if (!c) return null;
      const wide = (() => { if (isWrapCol(c)) return true; let n = 0; for (const r of (p.rows as R[]).slice(0, 200)) { const x = cellText(c, r, sv); if (x && x.length > n) n = x.length; if (n > 60) return true; } return false; })();
      const values = () => {
        const set = new Set<string>();
        const others = activeFilters.filter((o) => o.id !== c.id);
        for (const r of p.rows as R[]) {
          if (others.length && !others.every((o) => testFilter(filters[o.id], kinds[o.id], (o.filterValue ?? o.sortValue ?? o.value)?.(r), cellText(o, r, sv) ?? ''))) continue;
          set.add(cellText(c, r, sv) ?? BLANK);
          if (set.size > 2000) break;
        }
        return Array.from(set).sort(collate);
      };
      return {
        title: headName(c), description: c.description ?? descs[(c.field ?? c.id).split('.')[0]], fieldName: (c.field ?? c.id).split('.')[0], wide,
        onSelectColumn: p.selectionSummary !== false ? () => selectColumn(Math.max(0, cols.findIndex((x) => x.id === c.id))) : undefined,
        kind: kinds[c.id] ?? 'text', filterable: canFilter(c), filter: filters[c.id], onFilter: (f) => setFilter(c.id, f), values,
        sortable: c.sortable ?? Boolean(c.sortValue || c.value), sortDir: sorts.find((s) => s.id === c.id)?.dir ?? null,
        onSort: (dir, add) => { if (add && multiOK) addSort(c.id, dir ?? 'asc'); else if (!dir) setSorts(sorts.filter((s) => s.id !== c.id)); else setSorts([{ id: c.id, dir }]); },
        canGroup: !treeOn && F.has('grouping') && c.groupable !== false && !!c.value, grouped: groupBy.includes(c.id), onGroup: () => setGroupBy((g) => (g.includes(c.id) ? g.filter((x) => x !== c.id) : [...g, c.id])),
        pin: F.has('columnPinning') ? pinOf(c) ?? null : null, onPin: F.has('columnPinning') ? (pp) => setPin(c.id, pp) : undefined,
        onMove: !F.has('columnReorder') ? undefined : (d) => { const ci = cols.findIndex((x) => x.id === c.id); const nb = cols[ci + d]; if (nb) setSt({ order: dropColumn(st.order ?? [], allCols.map((x) => x.id), c.id, nb.id) }); },
        onAutosize: F.has('columnResize') && c.resizable !== false ? () => autosizeColumns({ columns: [c.id] }) : undefined,
        onHide: F.has('columnVisibility') && c.hideable !== false && cols.length > 1 ? () => setSt({ hidden: [...(st.hidden ?? []), c.id] }) : undefined,
        ...(wrapToggleable(c.wrap) ? { wrap: wrapOf(c.wrap, st.wrap?.[c.id]), onWrap: (on: boolean) => setSt({ wrap: setWrapChoice(st.wrap, c.id, on, c.wrap) }) } : null),
        ...colMenuHandlers.current.reduce<Record<string, unknown>>((o, h) => Object.assign(o, h(c.id) ?? {}), {}),
      };
    },
    cell: {
      copyText: (text, ok) => void copyText(text).then((good) => flash(good ? ok ?? 'Copied' : 'Could not copy')),
      copyRow: (row) => void copyText(toTsv(exportCols, [row], false)).then((good) => flash(good ? 'Copied the row' : 'Could not copy')),
      copyRange: () => copySelection(), copyTable: () => copyTable(),
      filterValue: (id, text, keep) => setFilter(id, keep ? (text ? { op: 'equals', a: text } : { op: 'empty' }) : text ? { op: 'notEquals', a: text } : { op: 'notEmpty' }),
      groupBy: (id) => setGroupBy((g) => (g.includes(id) ? g : [...g, id])),
      rowActions: (row) => (p.rowActions ? p.rowActions(row).filter((a) => !a.hidden).map((a) => ({ label: a.label, run: () => runAction(row, a) })) : []),
      optionsMenu: () => slotMenu,
    },
    edit: async (key, columnId, value, o) => { const col = colsRef.current.find((x) => x.id === columnId) ?? allCols.find((x) => x.id === columnId); if (!col) return false; let row: R | undefined; (p.rows as R[]).some((r, i) => (p.rowKey(r, i) === key ? ((row = r), true) : false)); if (!row) return false; return lx.current.commitEdit(key, row, col, value, o); },
  };
  const slotList = F.modules.map((m, i) => mergeSlots(colSlots[i], m.useSlots ? m.useSlots(host) : {}));
  colMenuHandlers.current = slotList.flatMap((x) => (x.columnMenu ? [x.columnMenu] : []));
  ctxHeaderHandlers.current = slotList.flatMap((x) => (x.contextMenuHeader ? [x.contextMenuHeader] : []));
  const slotHelp = slotList.flatMap((x) => x.helpKeys ?? []);
  const editHandlers = useRef<((e: import('./featureRegistry').EditEvent) => void)[]>([]);
  const keyHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['onKeyDown']>[]>([]);
  const slotMenu = slotList.flatMap((x) => x.menu ?? []);
  const ctxHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['contextMenuItems']>[]>([]);
  ctxHandlers.current = slotList.flatMap((x) => (x.contextMenuItems ? [x.contextMenuItems] : []));
  const hasCtxMenu = ctxHandlers.current.length > 0;
  const headerExtraHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['headerExtras']>[]>([]);
  headerExtraHandlers.current = slotList.flatMap((x) => (x.headerExtras ? [x.headerExtras] : []));
  const headerFilterHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['headerFilter']>[]>([]);
  headerFilterHandlers.current = slotList.flatMap((x) => (x.headerFilter ? [x.headerFilter] : []));
  const toolbarHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['toolbarItems']>[]>([]);
  toolbarHandlers.current = slotList.flatMap((x) => (x.toolbarItems ? [x.toolbarItems] : []));
  const cellStyleHandlers = useRef<NonNullable<FeatureSlots['cellStyle']>[]>([]);
  cellStyleHandlers.current = slotList.flatMap((x) => (x.cellStyle ? [x.cellStyle] : []));
  const headerMenuHandlers = useRef<NonNullable<import('./featureRegistry').FeatureSlots['onHeaderContextMenu']>[]>([]);
  headerMenuHandlers.current = slotList.flatMap((x) => (x.onHeaderContextMenu ? [x.onHeaderContextMenu] : []));
  editHandlers.current = slotList.flatMap((x) => (x.onEdit ? [x.onEdit] : []));
  keyHandlers.current = slotList.flatMap((x) => (x.onKeyDown ? [x.onKeyDown] : []));
  const slotRoots = slotList.map((x, i) => (x.root ? <Fragment key={F.modules[i].id}>{x.root}</Fragment> : null));
  const copyTable = () => { const x = exportShape(); void copyText(toTsv(x.cols, x.rows)).then((ok) => flash(ok ? `Copied ${fmtCount(x.rows.length)} rows (with headings)` : 'Could not copy')); };
  const selRect = sel ? normRect(sel) : null;
  const cellsOf = (rc: Rect) => ({ cs: cols.slice(rc.c0, rc.c1 + 1), rows: list.slice(rc.r0, rc.r1 + 1).filter((e) => e.kind === 'row').map((e) => (e as RowItem<R>).row) });
  const copySelection = () => {
    if (!F.has('clipboard')) return;
    if (!selRect && !colSel) return;
    const { cs, rows } = colSel ? { cs: cols.slice(colSel.c0, colSel.c1 + 1), rows: exportShape().rows } : cellsOf(selRect!);
    const ec: ExportCol[] = cs.map((c) => ({ header: '', get: (r: any) => (c.exportValue ?? c.value ?? ((x: any) => cellText(c, x, sv)))(r) }));
    void copyText(toTsv(ec, rows, false)).then((ok) => flash(ok ? `Copied ${fmtCount(rows.length * cs.length)} cells` : 'Could not copy'));
  };
  const selInfo = p.selectionSummary === false || !tools ? '' : (() => {
    const get = (c: DenseColumn<R>, r: R) => (c.summaryValue ?? c.value)?.(r);
    const vals: unknown[] = [];
    let rowsN: number | undefined;
    if (colSel) { const cs = cols.slice(colSel.c0, colSel.c1 + 1); const rs = exportShape().rows; for (const r of rs) for (const c of cs) vals.push(get(c, r)); rowsN = rs.length; }
    else if (selRect && rectSize(selRect) > 1) { const { cs, rows } = cellsOf(selRect); for (const r of rows) for (const c of cs) vals.push(get(c, r)); rowsN = rows.length; }
    else return '';
    return selectionStats(vals, rowsN, (n) => sv.formatNumber(n, 2));
  })();

  /* ---- edit in place ---- */
  const isEditable = (c: DenseColumn<R>, r: R) => canEdit && editableCol(c) && (typeof c.editable === 'function' ? c.editable(r) : true);
  /* a Tab / Enter commit remembers where to go next; the move happens only when the commit succeeds (validation passes, the save does not throw) */
  const pendingMove = useRef<'next' | 'prev' | 'down' | null>(null);
  const nextEditable = (i: number, ci: number, dir: 'next' | 'prev' | 'down'): { r: number; c: number } | null => {
    const L = latest.current.list, C = colsRef.current;
    if (dir === 'down') { for (let r = i + 1; r < L.length; r++) { const it = L[r]; if (it.kind === 'row' && isEditable(C[ci], it.row)) return { r, c: ci }; } return null; }
    const step = dir === 'next' ? 1 : -1;
    let r = i, c = ci + step;
    for (;;) {
      while (c >= 0 && c < C.length) { const it = L[r]; if (it && it.kind === 'row' && isEditable(C[c], it.row)) return { r, c }; c += step; }
      r += step; c = step > 0 ? 0 : C.length - 1;
      if (r < 0 || r >= L.length) return null;
    }
  };
  const lastFail = useRef('');
  const commitEdit = async (rowKey: string, row: R, c: DenseColumn<R>, raw: unknown, o?: { record?: boolean; batch?: string; latest?: LatestRows<R> }): Promise<boolean> => {
    const move = pendingMove.current; pendingMove.current = null;
    const at = list.findIndex((x) => x.kind === 'row' && x.key === rowKey);
    const ci = cols.findIndex((x) => x.id === c.id);
    setEditing(null);
    const kind = editorKind(c);
    let val: unknown = raw;
    const fail = (msg: string) => { lastFail.current = msg; setEditErr({ k: rowKey, c: c.id, msg }); announce(`${headName(c)}: ${msg}`); return false; };
    const tctx = { options: c.options, parseNumber: sv.parseNumber };
    if (kind === 'number') {
      if (raw === '' || raw === null) val = null;
      else if (typeof raw === 'number') val = raw;
      else { const n = sv.parseNumber(String(raw)); if (n === null) return fail('Not a number'); val = n; }
    } else if (c.type && typeof raw === 'string' && raw !== '') { const r = parseForType(c.type, raw, tctx); if (!r.ok) return fail(r.error); val = r.value; }
    else if (raw === '') val = null;
    const cur = ov[rowKey] && c.id in ov[rowKey] ? ov[rowKey][c.id] : c.value?.(row);
    if (String(cur ?? '') === String(val ?? '')) { if (move && at >= 0) goNext(at, ci, move); return true; }
    setBusyEdit({ k: rowKey, c: c.id });
    setEditErr(null);
    try {
      const bad = await c.validate?.(val, row);
      if (bad) return fail(String(bad));
      if (c.save) await c.save(row, val);
      else if (c.valueSetter && p.processRowUpdate) await saveWithSetter(o?.latest, rowKey, row, val, c.valueSetter, p.processRowUpdate);
      else await p.onCellEdit!(row, c.id, val);
      setOv((m) => ({ ...m, [rowKey]: { ...(m[rowKey] || {}), [c.id]: val } }));
      if (o?.record !== false) for (const h of editHandlers.current) h({ rowKey, columnId: c.id, oldValue: cur, newValue: val, batch: o?.batch });
      if (move && at >= 0) goNext(at, ci, move);
      return true;
    } catch (e: any) { return fail(String((e && e.message) || e)); }
    finally { setBusyEdit(null); }
  };
  const goNext = (i: number, ci: number, dir: 'next' | 'prev' | 'down') => {
    const n = nextEditable(i, ci, dir);
    if (!n) return;
    const it = latest.current.list[n.r];
    if (!it || it.kind !== 'row') return;
    ensureVisible(n.r); setActive({ r: n.r, c: n.c });
    setEditing({ k: it.key, c: colsRef.current[n.c].id }); setSel(null);
  };
  const [rowEdit, setRowEdit] = useState<{ k: string; draft: Record<string, unknown> } | null>(null);
  const startRowEdit = (k: string, row: R) => {
    const draft: Record<string, unknown> = {};
    for (const c of colsRef.current) if (isEditable(c, row)) { const v = ov[k] && c.id in ov[k] ? ov[k][c.id] : c.value?.(row); draft[c.id] = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'number' ? sv.editNumberText(v) : v ?? (editorKind(c) === 'boolean' ? false : ''); }
    setEditing(null); setSel(null); setRowEdit({ k, draft });
  };
  const onDraft = useCallback((id: string, v: unknown) => setRowEdit((cur) => (cur ? { ...cur, draft: { ...cur.draft, [id]: v } } : cur)), []);
  const rowEditRef = useRef(rowEdit); rowEditRef.current = rowEdit;
  const onRowCancel = useCallback(() => { setRowEdit(null); setEditErr(null); }, []);
  const onRowSave = useCallback(() => {
    const re = rowEditRef.current;
    if (!re) return;
    const it = latest.current.list.find((x) => x.kind === 'row' && x.key === re.k) as RowItem<R> | undefined;
    if (!it) { setRowEdit(null); return; }
    void (async () => {
      let ok = true;
      const latest: LatestRows<R> = new Map(); // setter columns of this row build on each other's result
      for (const c of colsRef.current) {
        if (!(c.id in re.draft) || !isEditable(c, it.row)) continue;
        const cur = lx.current.currentValue(re.k, it.row, c);
        if (String(cur ?? '') === String(re.draft[c.id] ?? '') && editorKind(c) !== 'number') continue;
        if (!(await lx.current.commitEdit(re.k, it.row, c, re.draft[c.id], { latest }))) { ok = false; break; }
      }
      if (ok) { setRowEdit(null); announce('Row saved'); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const startEdit = (k: string, row: R, c: DenseColumn<R>, init?: string) => {
    if (p.editMode === 'row') { startRowEdit(k, row); return; }
    if (editorKind(c) === 'boolean') { const cur = ov[k] && c.id in ov[k] ? ov[k][c.id] : c.value?.(row); void commitEdit(k, row, c, !(cur === true || cur === 'true')); return; }
    setEditing({ k, c: c.id, init });
    setSel(null);
  };

  const runAction = (row: R | undefined, a: RowAction<R>) => {
    if (!row) return;
    const go = async () => { try { await a.onClick(row); } catch (e: any) { flash(String((e && e.message) || e)); } };
    if (a.confirm) setConfirm({ message: a.confirm, label: a.label, tone: a.tone, run: go }); else void go();
  };
  const lx = useRef<any>({});
  lx.current = { commitEdit, runAction, startEdit, currentValue: (k: string, row: R, c: DenseColumn<R>) => (ov[k] && c.id in ov[k] ? ov[k][c.id] : c.value?.(row)) };
  const holdLive = p.live?.hold;
  useEffect(() => { holdLive?.(!!editing || !!confirm); }, [editing, confirm, holdLive]);

  /* ---- fill: Ctrl+D / Ctrl+R / drag the handle at the corner of the selected range ---- */
  const fillOn = F.has('fill') && canEdit && rangeOn;
  const textAtCell = (r: number, c: number): string => {
    const it = list[r], col = cols[c];
    if (!it || it.kind !== 'row' || !col) return '';
    const v = lx.current.currentValue(it.key, it.row, col);
    return v === null || v === undefined ? '' : v instanceof Date ? (Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)) : typeof v === 'number' ? sv.editNumberText(v) : String(v);
  };
  const applyFill = (cells: FillCell[]) => {
    const todo = cells.flatMap((x) => { const it = list[x.r], c = cols[x.c]; return it && it.kind === 'row' && c && isEditable(c, it.row) ? [{ it: it as RowItem<R>, c, text: x.text }] : []; });
    if (!todo.length) { flash('Nothing to fill: no editable cells in that range'); return; }
    void applyBatch('fill', todo);
  };
  /** Parses and validates a raw value the way an edit would, without saving (used to check a whole paste before applying any of it). */
  const precheck = async (row: R, c: DenseColumn<R>, raw: unknown): Promise<string | null> => {
    const kind = editorKind(c);
    let val: unknown = raw;
    if (kind === 'number') { if (raw === '' || raw === null) val = null; else if (typeof raw === 'number') val = raw; else { const n = sv.parseNumber(String(raw)); if (n === null) return 'Not a number'; val = n; } }
    else if (c.type && typeof raw === 'string' && raw !== '') { const r = parseForType(c.type, raw, { options: c.options, parseNumber: sv.parseNumber }); if (!r.ok) return r.error; val = r.value; }
    else if (raw === '') val = null;
    try { const bad = await c.validate?.(val, row); return bad ? String(bad) : null; } catch (e: any) { return String((e && e.message) || e); }
  };
  /** One paste or fill: onPasteStart (can cancel), optional all-or-nothing check, apply cell by cell as ONE undo step, onPasteEnd. */
  const applyBatch = async (kind: 'paste' | 'fill', todo: { it: RowItem<R>; c: DenseColumn<R>; text: string }[]) => {
    const verb = kind === 'paste' ? 'Pasted' : 'Filled';
    const run = async () => {
      const failed: { rowKey: string; columnId: string; message: string }[] = [];
      const rowsN = new Set(todo.map((x) => x.it.key)).size;
      const go = await p.onPasteStart?.({ kind, cells: todo.length, rows: rowsN, columns: Array.from(new Set(todo.map((x) => x.c.id))) });
      if (go === false) { flash(`${verb === 'Pasted' ? 'Paste' : 'Fill'} cancelled`); p.onPasteEnd?.({ kind, total: todo.length, applied: 0, cancelled: true, failed }); return; }
      if (p.pasteMode === 'all-or-nothing') {
        for (const x of todo) { const bad = await precheck(x.it.row, x.c, x.text); if (bad) failed.push({ rowKey: x.it.key, columnId: x.c.id, message: bad }); }
        if (failed.length) {
          const f0 = failed[0];
          setEditErr({ k: f0.rowKey, c: f0.columnId, msg: f0.message });
          flash(`${verb === 'Pasted' ? 'Paste' : 'Fill'} cancelled: ${fmtCount(failed.length)} cell${failed.length === 1 ? '' : 's'} not valid (first: ${f0.message})`);
          p.onPasteEnd?.({ kind, total: todo.length, applied: 0, cancelled: true, failed });
          return;
        }
      }
      const batch = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      let ok = 0;
      const latest: LatestRows<R> = new Map();
      for (const x of todo) { if (await commitEdit(x.it.key, x.it.row, x.c, x.text, { batch, latest })) ok++; else failed.push({ rowKey: x.it.key, columnId: x.c.id, message: lastFail.current }); }
      flash(`${verb} ${fmtCount(ok)} of ${fmtCount(todo.length)} cells`);
      p.onPasteEnd?.({ kind, total: todo.length, applied: ok, cancelled: false, failed });
    };
    if (todo.length > 50) setConfirm({ message: `${verb === 'Pasted' ? 'Paste into' : 'Fill'} ${fmtCount(todo.length)} cells?`, label: verb === 'Pasted' ? 'Paste' : 'Fill', run }); else await run();
  };
  const onFillStart = (e: React.PointerEvent) => {
    if (!selRect || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const src = selRect;
    let last: ReturnType<typeof planFillHandle> | null = null;
    const move = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const td = el?.closest('td[data-c]') as HTMLElement | null, tr = el?.closest('tr[data-index]') as HTMLElement | null;
      if (!td || !tr || !scrollRef.current?.contains(td)) return;
      last = planFillHandle(src, { r: Number(tr.dataset.index), c: Number(td.dataset.c) }, textAtCell, !(ev.ctrlKey || ev.metaKey));
      setSel(last.dir ? last.rect : src);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (last && last.cells.length) applyFill(last.cells); else setSel(src);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };

  /* ---- paste (Ctrl+V): fills editable cells from the active cell, or the whole selection with one value ---- */
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (!canEdit || !F.has('clipboard') || (e.target as HTMLElement).closest('input, textarea, select')) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    const at = active ?? (selRect ? { r: selRect.r0, c: selRect.c0 } : null);
    if (!at) { flash('Select a cell to paste into'); return; }
    const plan = planPasteAt(parseTsv(text), at, (r) => { const it = list[r]; return it && it.kind === 'row' ? it.row : null; }, list.length, cols.map((c) => ({ id: c.id, editable: (row: R) => isEditable(c, row) })), selRect ?? undefined);
    if (!plan.length) { flash('Nothing to paste here: no editable cells in that range'); return; }
    const colById = new Map(cols.map((c) => [c.id, c] as const));
    const todo = plan.flatMap((ed) => { const c = colById.get(ed.columnId)!; const it = list[ed.r]; return it && it.kind === 'row' ? [{ it, c, text: ed.value }] : []; });
    void applyBatch('paste', todo);
  };

  /* ---- bulk / live bars ---- */
  const selectedRows = () => { const out: R[] = []; (p.rows as R[]).forEach((r, i) => { if (selected?.has(p.rowKey(r, i))) out.push(r); }); return out; };
  const runBulk = (a: BulkAction<R>) => {
    const rows = selectedRows();
    const go = async () => { try { await a.onRun(rows); setSelected(new Set()); } catch (e: any) { flash(String((e && e.message) || e)); } };
    const msg = typeof a.confirm === 'function' ? a.confirm(rows.length) : a.confirm;
    if (msg) setConfirm({ message: msg, label: a.label, tone: a.tone, run: go }); else void go();
  };
  const btnH = useTap(24);
  const matchOffer = selMode && p.selectionMode !== 'single' && offerAllMatching({ enabled: !!p.onAllMatchingChange, allLoadedSelected: allSelected, loaded: dataKeys.length, total: p.totalRows, on: allMatch });
  const matchCtl = matchOffer
    ? <Button size={floor ? 'large' : 'small'} data-dt-allmatching="" onClick={() => setAllMatch(true)} sx={floor ? { minHeight: 44, fontSize: 16 } : { py: 0, minHeight: btnH, fontSize: 12, textTransform: 'none' }}>Select all {fmtCount(p.totalRows ?? 0)} matching</Button>
    : allMatch ? <Box component="span" data-dt-allmatching-on="" role="status">All {fmtCount(Math.max(p.totalRows ?? 0, dataKeys.length))} matching rows are selected</Box> : null;
  const bulkBar = (p.bulkActions?.length || matchCtl) && selected && selected.size ? (
    <Box data-dt-bulk="" role="toolbar" aria-label="Bulk actions" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, px: 1, minHeight: floor ? 52 : big ? 52 : 34, borderBottom: 1, borderColor: 'divider', bgcolor: alpha(theme.palette.primary.main, 0.08), fontSize: floor ? 16 : 13 }}>
      <b>{fmtCount(allMatch ? Math.max(p.totalRows ?? 0, selected.size) : selected.size)} selected</b>
      {matchCtl}
      {(p.bulkActions ?? []).map((a) => (<Button key={a.label} size={floor ? 'large' : 'small'} variant="outlined" color={TONE_COLOR(a.tone)} disabled={a.disabled} onClick={() => runBulk(a)} sx={floor ? { minHeight: 44, fontSize: 16 } : { py: 0, minHeight: btnH, fontSize: 12 }}>{a.label}</Button>))}
      <Button size={floor ? 'large' : 'small'} onClick={() => setSelected(new Set())} sx={floor ? { minHeight: 44, fontSize: 16 } : { py: 0, minHeight: btnH, fontSize: 12 }}>Clear</Button>
    </Box>
  ) : null;
  const engineBar = eng && (eng.pending || eng.notice) ? (
    <Box data-dt-engine="" role="status" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, px: 1, minHeight: floor ? 48 : big ? 44 : 28, borderBottom: 1, borderColor: 'divider', fontSize: floor ? 16 : 12, color: 'text.secondary', minWidth: 0 }}>
      {eng.pending ? (<>
        <LinearProgress variant="determinate" value={Math.round(eng.progress * 100)} aria-label="Sorting and filtering progress" sx={{ flex: '0 1 160px', minWidth: 48, height: 4, borderRadius: 2 }} />
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{Math.round(eng.progress * 100)}% · {eng.phase ? (/^sort/i.test(eng.phase) ? 'Sorting' : /^filter/i.test(eng.phase) ? 'Filtering' : /^keys/i.test(eng.phase) ? 'Preparing sort keys for' : eng.phase) : 'Sorting and filtering'} {fmtCount(p.rows.length)} rows</Box>
        <Button size={floor ? 'large' : 'small'} onClick={onEngineCancel} sx={floor ? { minHeight: 44, fontSize: 16 } : { py: 0, minHeight: btnH, fontSize: 12, flex: 'none' }}>Cancel</Button>
      </>) : <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{eng.notice}</Box>}
    </Box>
  ) : null;
  const liveBar = p.live && p.live.pending > 0 ? (
    <Box data-dt-live="" role="status" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, px: 1, minHeight: floor ? 48 : big ? 44 : 28, bgcolor: 'info.main', color: 'info.contrastText', fontSize: floor ? 16 : 12 }}>
      {fmtCount(p.live.pending)} change{p.live.pending === 1 ? '' : 's'} in the data
      <Button size={floor ? 'large' : 'small'} color="inherit" variant="outlined" onClick={p.live.refresh} sx={floor ? { minHeight: 40, fontSize: 16 } : { py: 0, minHeight: Math.max(20, btnH - 4), fontSize: 12 }}>Refresh</Button>
    </Box>
  ) : null;

  /* ---- row interaction ---- */
  const interactive = true;
  const ensureVisible = (i: number) => {
    const el = scrollRef.current;
    if (!el) return;
    if (i < pinT || i >= list.length - pinB) return; // pinned rows are always in view
    const top = topOf(i), bottom = top + unitH, padT = pinT * unitH, padB = pinB * unitH;
    if (top - padT < el.scrollTop) el.scrollTop = Math.max(0, top - padT);
    else if (headOff + bottom + padB > el.scrollTop + el.clientHeight) el.scrollTop = headOff + bottom + padB - el.clientHeight;
    if (Math.abs(el.scrollTop - renderedTop.current) > 0) setScrollTop(el.scrollTop);
  };
  const focusCell = (r: number, c: number) => { pendingFocus.current = { kind: 'cell', r, c, until: performance.now() + 800 }; ensureVisible(r); setActive({ r, c }); };
  const focusHead = (c: number) => { pendingFocus.current = { kind: 'head', r: 0, c, until: performance.now() + 800 }; setHead(c); if (scrollRef.current) scrollRef.current.scrollTop = Math.min(scrollRef.current.scrollTop, scrollRef.current.scrollTop); };
  useEffect(() => {
    const f = pendingFocus.current;
    if (!f) return;
    if (performance.now() > f.until) { pendingFocus.current = null; return; }
    const root = scrollRef.current;
    if (!root) return;
    const el = (f.kind === 'head' ? root.querySelector(`th[data-hc="${f.c}"]`) : root.querySelector(`tr[data-dt-row][data-index="${f.r}"] > td[data-c="${f.c}"]`) ?? root.querySelector(`tr[data-dt-group][data-index="${f.r}"]`)) as HTMLElement | null;
    if (!el) return;
    pendingFocus.current = null;
    el.focus({ preventScroll: true });
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* old engines */ }
  });
  const toggleOpen = useCallback((k: string, kind: 'tree' | 'detail', force?: boolean) => {
    if (kind === 'tree') {
      const cur = p.treeExpandedKeys ?? treeOpen;
      const base = cur === 'all' ? new Set(view.parentKeys) : new Set(cur);
      const want = force ?? !base.has(k);
      if (want) base.add(k); else base.delete(k);
      if (!p.treeExpandedKeys) setTreeOpen(base);
      p.onTreeExpandedChange?.(base);
    } else {
      const base = new Set(p.expandedKeys ?? detailInner);
      const want = force ?? !base.has(k);
      if (want) base.add(k); else base.delete(k);
      if (p.expandedKeys === undefined) setDetailInner(base);
      p.onExpandedKeysChange?.(base);
    }
  }, [p.treeExpandedKeys, treeOpen, view.parentKeys, p.expandedKeys, detailInner, p.onTreeExpandedChange, p.onExpandedKeysChange]); // eslint-disable-line react-hooks/exhaustive-deps
  /* ---- imperative API + events (gridApi.ts) ---- */
  const busRef = useRef<GridEventBus>(null as unknown as GridEventBus);
  if (!busRef.current) busRef.current = new GridEventBus();
  const bus = busRef.current;
  const selKeys = useMemo(() => (selected ? Array.from(selected) : []), [selected]);
  const gridState = (): GridState => ({ v: 1, layout: { ...st, sort: undefined, groupBy: undefined }, sorts, filters, quick: quickInner, groupBy, selected: selKeys, filterModel });
  const apiLive = useRef<any>({});
  /* values the API just set, until the next render commits them: a getter (or exportState) called in the same tick as a setter sees the new value */
  const apiShadow = useRef<Record<string, any>>({});
  apiShadow.current = {};
  apiLive.current = { filterModel, setFilterModel, st, sorts, filters, quickInner, groupBy, selKeys, rowCount: list.length, setSorts, setFilters, setQuickInner, setGroupBy, setSelected, setSt, setStRaw, focusCell, gridState, autosizeColumns };
  const evSeen = useRef({ sorts: sortSig, filters: JSON.stringify(filters), sel: selKeys.length, group: groupBy.join(), layout: JSON.stringify(st), init: false, fm: JSON.stringify(filterModel) });
  useEffect(() => {
    const e = evSeen.current;
    const fs = JSON.stringify(filters) + '|' + quickInner, ls = JSON.stringify({ ...st, sort: undefined, groupBy: undefined });
    let changed = false;
    if (e.sorts !== sortSig) { e.sorts = sortSig; changed = true; bus.emit('sortChange', { sorts }); }
    if (e.filters !== fs) { e.filters = fs; changed = true; bus.emit('filterChange', { filters, quick: quickInner }); }
    const fm = JSON.stringify(filterModel);
    if (e.fm !== fm) { e.fm = fm; changed = true; bus.emit('filterModelChange', { model: filterModel }); }
    if (e.group !== groupBy.join()) { e.group = groupBy.join(); changed = true; bus.emit('groupChange', { groupBy }); }
    if (e.layout !== ls) { e.layout = ls; changed = true; bus.emit('layoutChange', { layout: st }); }
    if (e.sel !== selKeys.length) { e.sel = selKeys.length; changed = true; bus.emit('selectionChange', { keys: selKeys }); }
    if (changed) bus.emit('stateChange', { state: gridState() });
  }, [sortSig, filters, quickInner, groupBy, st, selKeys, filterModel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!p.apiRef) return;
    const L = () => apiLive.current;
    const sh = () => apiShadow.current;
    const S = (k: string) => (k in apiShadow.current ? apiShadow.current[k] : apiLive.current[k]);
    const api: GridApi = {
      on: bus.on.bind(bus), once: bus.once.bind(bus), off: bus.off.bind(bus),
      sort: { get: () => S('sorts'), set: (x) => { sh().sorts = uniqueSorts(x); L().setSorts(x); } },
      filter: { get: () => ({ filters: S('filters'), quick: S('quickInner') }), set: (f, q) => { sh().filters = f; if (q !== undefined) sh().quickInner = q; L().setFilters(f); if (q !== undefined) L().setQuickInner(q); }, setQuick: (q) => { sh().quickInner = q; L().setQuickInner(q); }, clear: () => { sh().filters = {}; sh().quickInner = ''; L().setFilters({}); L().setQuickInner(''); } },
      filterModel: { get: () => S('filterModel'), set: (m) => { sh().filterModel = m; L().setFilterModel(m); } },
      group: { get: () => S('groupBy'), set: (x) => { sh().groupBy = x; L().setGroupBy(x); } },
      selection: { get: () => S('selKeys'), set: (k) => { sh().selKeys = Array.from(k); L().setSelected(new Set(k)); }, clear: () => { sh().selKeys = []; L().setSelected(new Set()); } },
      layout: { get: () => S('st'), set: (patch) => { sh().st = { ...S('st'), ...patch }; L().setSt(patch); }, reset: () => { sh().st = {}; L().setStRaw({}); } },
      scrollToIndex: (i) => { const n = Math.max(0, Math.min(L().rowCount - 1, Math.floor(i))); L().focusCell(n, 0); },
      getRowCount: () => L().rowCount,
      autosizeColumns: (o) => L().autosizeColumns(o),
      exportState: () => ({ v: 1, layout: { ...S('st'), sort: undefined, groupBy: undefined }, sorts: S('sorts'), filters: S('filters'), quick: S('quickInner'), groupBy: S('groupBy'), selected: S('selKeys'), filterModel: S('filterModel') }),
      restoreState: (input) => {
        const g = parseGridState(input), fm = g.filterModel ?? { items: [], logic: 'and' };
        Object.assign(sh(), { st: g.layout, sorts: uniqueSorts(g.sorts), filters: g.filters, quickInner: g.quick, groupBy: g.groupBy, selKeys: g.selected, filterModel: fm });
        L().setStRaw(g.layout); L().setSorts(g.sorts); L().setFilters(g.filters); L().setQuickInner(g.quick); L().setGroupBy(g.groupBy); L().setSelected(new Set(g.selected)); L().setFilterModel(fm);
      },
    };
    p.apiRef.current = api;
    return () => { if (p.apiRef!.current === api) p.apiRef!.current = null; };
  }, [p.apiRef]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleGroup = (path: string, force?: boolean) => setClosed((cur) => { const n = new Set(cur); const open = !n.has(path); const want = force ?? !open; if (want) n.delete(path); else n.add(path); return n; });

  const latest = useRef({ p, list, toggle });
  latest.current = { p, list, toggle };
  const onRowMouse = useCallback((e: MouseEvent<HTMLTableRowElement>, i: number) => {
    if ((e.target as HTMLElement).closest(BTN_QUERY)) return;
    const { p: cur, list: rows } = latest.current;
    const it = rows[i];
    if (it && it.kind === 'row') { cur.onRowClick?.(it.row, i); busRef.current?.emit('rowClick', { key: it.key, index: i }); }
    else if (it && it.kind === 'group') toggleGroup(it.path);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onToggle = useCallback((k: string, shift: boolean) => latest.current.toggle(k, shift), []);
  const onEditCommit = useCallback((i: number, colId: string, raw: unknown) => { const it = latest.current.list[i]; const c = colsRef.current.find((x) => x.id === colId); if (it && it.kind === 'row' && c) void lx.current.commitEdit(it.key, it.row, c, raw); }, []);
  const onEditCancel = useCallback(() => { pendingMove.current = null; setEditing(null); }, []);
  /* Enter commits in place; Tab / Shift+Tab continue to the next / previous editable cell */
  const onEditKey = useCallback((key: 'Tab' | 'Enter', shift: boolean) => { pendingMove.current = key === 'Enter' ? null : shift ? 'prev' : 'next'; }, []);
  const onActionMenu = useCallback((e: MouseEvent<HTMLElement>, i: number, c?: string) => { const r = e.currentTarget.getBoundingClientRect(); setActMenu({ x: r.right, y: r.bottom, i, c }); }, []);
  const onAction = useCallback((i: number, a: RowAction<any>) => { const it = latest.current.list[i]; if (it && it.kind === 'row') lx.current.runAction(it.row, a); }, []);

  const cellAt = (t: EventTarget | null): Cell | null => {
    const el = t as HTMLElement | null;
    const td = el?.closest?.('td[data-c]') as HTMLElement | null;
    const tr = (td ?? el)?.closest?.('tr[data-index]') as HTMLElement | null;
    if (td && tr) return { r: Number(tr.dataset.index), c: Number(td.dataset.c) };
    return null;
  };
  const move = (n: Cell, extend: boolean, cur: Cell) => {
    focusCell(n.r, n.c);
    if (!rangeOn) return;
    if (extend) { anchor.current = anchor.current ?? cur; setSel(extendRect(anchor.current, n)); } else { anchor.current = n; setSel(null); }
    setColSel(null);
  };
  /* RTL: the first column is on the right, so ArrowRight moves to the PREVIOUS column and ArrowLeft to the next (Home / End stay logical: first / last) */
  const isRtl = sv.direction === 'rtl' || (!sv.direction && typeof document !== 'undefined' && document.documentElement.dir === 'rtl');
  const flipK = (k: string) => flipArrowKey(k, isRtl);
  const headKey = (e: KeyboardEvent<HTMLElement>, ci: number) => {
    const c = cols[ci];
    if (!c) return;
    const k = flipK(e.key);
    const go = (n: number) => { e.preventDefault(); focusHead(Math.max(0, Math.min(cols.length - 1, n))); };
    if (e.altKey && (k === 'ArrowLeft' || k === 'ArrowRight') && tools) {
      e.preventDefault();
      const nb = cols[ci + (k === 'ArrowLeft' ? -1 : 1)];
      if (nb) { setSt({ order: dropColumn(st.order ?? [], allCols.map((x) => x.id), c.id, nb.id) }); announce(`${headName(c)} moved ${k === 'ArrowLeft' ? 'left' : 'right'}`); pendingFocus.current = { kind: 'head', r: 0, c: ci + (k === 'ArrowLeft' ? -1 : 1), until: performance.now() + 800 }; setHead(ci + (k === 'ArrowLeft' ? -1 : 1)); }
      return;
    }
    if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight') && c.resizable !== false && F.has('columnResize')) { e.preventDefault(); const w = th0(ci); setWidth(c.id, w + (k === 'ArrowLeft' ? -16 : 16)); announce(`${headName(c)} width ${w + (k === 'ArrowLeft' ? -16 : 16)} pixels`); return; }
    if (k === 'ArrowLeft') return go(ci - 1);
    if (k === 'ArrowRight') return go(ci + 1);
    if (k === 'Home') return go(0);
    if (k === 'End') return go(cols.length - 1);
    if (k === 'ArrowDown' && !e.altKey) { if (list.length) { e.preventDefault(); focusCell(Math.max(0, Math.min(list.length - 1, start)), ci); } return; }
    if ((k === 'ArrowDown' && e.altKey) || k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { if (tools && headerMenuHandlers.current.some((h) => h(c.id, e.currentTarget as HTMLElement))) e.preventDefault(); return; }
    if ((k === 'Enter' || k === ' ') && e.target === e.currentTarget && !floor && (c.sortable ?? Boolean(c.sortValue || c.value))) { e.preventDefault(); sortClick(c.id, e.shiftKey); }
  };
  const th0 = (ci: number) => { const th = scrollRef.current?.querySelector(`th[data-hc="${ci}"]`) as HTMLElement | null; return th ? th.getBoundingClientRect().width : numW(cols[ci]); };

  /* ---- row reorder ---- */
  const [dragRow, setDragRow] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<{ i: number; side: 'before' | 'after' } | null>(null);
  const emitReorder = (it: RowItem<R>, to: number, focusAt: number | null, c: number) => {
    if (!p.onRowOrderChange || to === it.src) return;
    const next = moveItem(p.rows as R[], it.src, to);
    p.onRowOrderChange({ rowKey: it.key, from: it.src, to, rows: next });
    announce(`Moved row ${it.src + 1} to position ${to + 1} of ${fmtCount(p.rows.length)}`);
    if (focusAt !== null) focusCell(focusAt, c);
  };
  const moveRowBy = (i: number, delta: -1 | 1, c: number) => {
    const it = list[i], tg = list[i + delta];
    if (!it || it.kind !== 'row' || it.src < 0 || !tg || tg.kind !== 'row' || tg.src < 0) return;
    emitReorder(it, tg.src, i + delta, c);
  };
  const onReorderStart = (e: React.PointerEvent, i: number) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    if (blockWhy) { flash(blockWhy); return; }
    const it = list[i];
    if (!it || it.kind !== 'row' || it.src < 0) return;
    setDragRow(i);
    let last: { i: number; side: 'before' | 'after' } | null = null;
    const move = (ev: PointerEvent) => {
      const sc = scrollRef.current;
      if (sc) { const r = sc.getBoundingClientRect(); if (ev.clientY < r.top + theadH + 28) sc.scrollTop -= 14; else if (ev.clientY > r.bottom - 28) sc.scrollTop += 14; }
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const tr = el?.closest('tr[data-dt-row][data-index]') as HTMLElement | null;
      if (!tr || !sc?.contains(tr)) return;
      const r = tr.getBoundingClientRect();
      last = { i: Number(tr.dataset.index), side: ev.clientY < r.top + r.height / 2 ? 'before' : 'after' };
      setDropAt(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      setDragRow(null); setDropAt(null);
      const tg = last ? list[last.i] : null;
      if (last && tg && tg.kind === 'row' && tg.src >= 0) emitReorder(it, dropIndex(it.src, tg.src, last.side), null, 0);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const ctrl = e.ctrlKey || e.metaKey;
    if (!t.closest('input, textarea, select') && keyHandlers.current.some((h) => h(e))) { e.preventDefault(); return; }
    if (ctrl && !e.shiftKey && !e.altKey && fillOn && selRect && !colSel && /^[dDrR]$/.test(e.key) && !t.closest('input, textarea, select')) {
      e.preventDefault();
      const dir = e.key.toLowerCase() === 'd' ? 'down' : 'right';
      const cells = planFillRange(selRect, dir, textAtCell);
      if (!cells.length) flash(dir === 'down' ? 'Select two or more rows to fill down' : 'Select two or more columns to fill right'); else applyFill(cells);
      return;
    }
    if (ctrl && (e.key === 'c' || e.key === 'C') && F.has('clipboard') && (selRect || colSel) && !window.getSelection()?.toString() && !t.closest('input, textarea')) { e.preventDefault(); copySelection(); return; }
    const th = t.closest('th[data-hc]') as HTMLElement | null;
    if (th) { if (th === t) headKey(e as KeyboardEvent<HTMLElement>, Number(th.dataset.hc)); return; }
    if (t.closest('thead')) return;
    const tr = t.closest('tr[data-index]') as HTMLElement | null;
    const td = t.closest('td[data-c]') as HTMLElement | null;
    if (!tr || (t !== td && t !== tr)) return;
    const i = Number(tr.dataset.index);
    const it = list[i];
    if (!it) return;
    const c = td ? Number(td.dataset.c) : active?.c ?? 0;
    const cur = { r: i, c };
    if (e.altKey && !ctrl && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && reorderOn) {
      e.preventDefault();
      if (blockWhy) { flash(blockWhy); return; }
      moveRowBy(i, e.key === 'ArrowUp' ? -1 : 1, c);
      return;
    }
    const k = flipK(e.key);
    if (ctrl && (k === 'a' || k === 'A')) {
      e.preventDefault();
      if (selMode && p.selectionMode !== 'single') commitSel(allSelected ? new Set() : new Set(computeKeys()), selected ?? EMPTY_SET);
      else if (rangeOn && cols.length) { anchor.current = { r: 0, c: 0 }; setSel({ r0: 0, c0: 0, r1: list.length - 1, c1: cols.length - 1 }); announce('All cells selected'); }
      return;
    }
    const canOpen = it.kind === 'group' ? true : (treeOn && it.expandable) || detailToggle;
    const isOpen = it.kind === 'group' ? it.open : treeOn && it.expandable ? it.expanded : detailSet.has(it.key);
    const doOpen = (want: boolean) => { if (it.kind === 'group') toggleGroup(it.path, want); else toggleOpen(it.key, treeOn && it.expandable ? 'tree' : 'detail', want); announce(`${want ? 'Expanded' : 'Collapsed'}`); };
    if (e.altKey && (k === 'ArrowRight' || k === 'ArrowLeft')) { if (canOpen) { e.preventDefault(); doOpen(k === 'ArrowRight'); } return; }
    if (!ctrl && !e.shiftKey && canOpen && (it.kind === 'group' || (treeOn && c === 0))) {
      if (k === 'ArrowRight' && !isOpen) { e.preventDefault(); doOpen(true); return; }
      if (k === 'ArrowLeft' && isOpen) { e.preventDefault(); doOpen(false); return; }
    }
    const nav = navigate(cur, k, { rows: list.length, cols: cols.length, page: Math.max(1, Math.floor((viewport - headOff) / unitH) - 1), ctrl });
    if (nav) {
      e.preventDefault();
      if (k === 'ArrowUp' && i === 0 && !e.shiftKey && tools) { focusHead(c); return; }
      move(nav, e.shiftKey, cur);
      return;
    }
    if (k === ' ') { e.preventDefault(); if (it.kind === 'group') toggleGroup(it.path); else if (selMode) toggle(it.key, e.shiftKey); return; }
    if (k === 'Enter') {
      e.preventDefault();
      if (it.kind === 'group') { toggleGroup(it.path); return; }
      const col = cols[c];
      if (col && isEditable(col, it.row)) { startEdit(it.key, it.row, col); return; }
      const link = col?.href && !col.render && p.onNavigate ? hrefString(col.href(it.row)) : null;
      if (link) { p.onNavigate!(link, it.row); return; }
      if (p.onRowClick) p.onRowClick(it.row, i); else if (canOpen) doOpen(!isOpen);
      return;
    }
    if (k.length === 1 && !ctrl && !e.altKey && it.kind === 'row' && canEdit) { const col = cols[c]; if (col && isEditable(col, it.row)) { const ek = editorKind(col); if (ek === 'text' || ek === 'number' || ek === 'multiline') { e.preventDefault(); startEdit(it.key, it.row, col, k); return; } } }
    if (k === 'F2' && it.kind === 'row') { const col = cols[c]; if (col && isEditable(col, it.row)) { e.preventDefault(); startEdit(it.key, it.row, col); } return; }
    if (k === 'Escape' && (sel || colSel)) { e.preventDefault(); setSel(null); setColSel(null); anchor.current = null; }
  };
  const onBodyFocus = (e: React.FocusEvent<HTMLElement>) => {
    const at = cellAt(e.target);
    if (at) { if (!active || active.r !== at.r || active.c !== at.c) setActive(at); return; }
    const tr = (e.target as HTMLElement).closest?.('tr[data-dt-group]') as HTMLElement | null;
    if (tr && e.target === tr) { const r = Number(tr.dataset.index); if (!active || active.r !== r) setActive({ r, c: active?.c ?? 0 }); }
  };
  const onBodyDown = (e: MouseEvent<HTMLTableSectionElement>) => {
    if (!rangeOn || e.button !== 0 || (e.target as HTMLElement).closest(BTN_QUERY)) return;
    const at = cellAt(e.target);
    if (!at) return;
    (e.currentTarget.querySelector(`tr[data-index="${at.r}"] > td[data-c="${at.c}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
    setActive(at);
    setColSel(null);
    if (e.shiftKey && anchor.current) { e.preventDefault(); setSel(extendRect(anchor.current, at)); return; }
    anchor.current = at;
    dragging.current = true;
    setSel({ r0: at.r, c0: at.c, r1: at.r, c1: at.c });
    e.preventDefault();
  };
  /* tooltips only where the text is cut: the full text is set as the native title when the pointer is over a truncated cell */
  const onBodyOver = (e: MouseEvent<HTMLTableSectionElement>) => {
    const tdEl = (e.target as HTMLElement).closest?.('td[data-tip]') as HTMLElement | null;
    if (tdEl) { if (tdEl.scrollWidth > tdEl.clientWidth + 1 || tdEl.scrollHeight > tdEl.clientHeight + 1) { if (!tdEl.title) tdEl.title = tdEl.dataset.tip ?? ''; } else if (tdEl.title) tdEl.removeAttribute('title'); }
    if (!dragging.current || !anchor.current || e.buttons !== 1) return;
    const at = cellAt(e.target);
    if (!at) return;
    setSel((cur) => (cur && cur.r1 === at.r && cur.c1 === at.c ? cur : extendRect(anchor.current!, at)));
  };
  const onBodyCtx = (e: MouseEvent<HTMLTableSectionElement>) => {
    if (!tools || !hasCtxMenu) return;
    const at = cellAt(e.target);
    if (!at) return;
    e.preventDefault();
    setCtx({ x: e.clientX, y: e.clientY, r: at.r, c: at.c });
  };
  const onBodyDbl = (e: MouseEvent<HTMLTableSectionElement>) => {
    if (!canEdit) return;
    const at = cellAt(e.target);
    if (!at) return;
    const it = list[at.r], c = cols[at.c];
    if (it && it.kind === 'row' && c && isEditable(c, it.row)) startEdit(it.key, it.row, c);
  };
  const selectColumn = (ci: number) => { setSel(null); setColSel({ c0: ci, c1: ci }); scrollRef.current?.focus({ preventScroll: true }); };

  /* ---- menus ---- */
  /* right-click menu: entries come from the registered modules (contextMenuFeature); none registered = no cell menu */
  const ctxEntries = (): { entries: MenuEntry[]; header?: ReactNode } => {
    if (!ctx || !ctxHandlers.current.length) return { entries: [] };
    const it = list[ctx.r];
    const c = cols[ctx.c];
    if (!it || it.kind !== 'row' || !c) return { entries: [] };
    const cell: ContextCell = {
      row: it.row, rowKey: it.key, rowIndex: ctx.r, columnId: c.id, columnHeader: headName(c), text: cellText(c, it.row, sv) ?? '',
      rangeSize: colSel ? Math.max(2, view.matched) : selRect ? rectSize(selRect) : 1, inRange: colSel ? true : !!selRect && rectHas(selRect, ctx.r, ctx.c), selectedRows: selected ? selected.size : 0,
      canFilter: canFilter(c), canGroup: !treeOn && F.has('grouping') && c.groupable !== false && !!c.value,
    };
    let header: ReactNode = null;
    for (const h of ctxHeaderHandlers.current) { const x = h(cell); if (x) { header = x; break; } }
    return { entries: ctxHandlers.current.flatMap((f) => f(cell)), header };
  };

  const clearAllFilters = () => { setFilters({}); setQuickInner(''); if (serverFilter) { setFilterModel({ ...filterModel, items: filterModel.items.filter((i) => !i.id.startsWith('menu:')) }); p.onQuickFilterChange?.(''); } };
  const viewDirty = activeFilters.length > 0 || !!quick || sorts.length > 0 !== !!p.defaultSort || JSON.stringify(sorts) !== JSON.stringify(p.defaultSort ? [p.defaultSort] : []) || grouped || !stateIsEmpty({ ...st, sort: undefined, groupBy: undefined, hidden: defHidden.length && sameIds(st.hidden, defHidden) ? undefined : st.hidden }) || !!sel || !!colSel;
  const resetView = () => {
    setFilters({}); setQuickInner(''); setSortsInner(p.defaultSort ? [p.defaultSort] : []); if (p.sort === undefined) p.onSortChange?.(p.defaultSort ?? null); setGroupInner(p.defaultGroupBy ?? []); setClosed(EMPTY_SET);
    setStRaw(defaultLayout()); setSel(null); setColSel(null); setPage(0); for (const x of slotList) x.onReset?.(); flash('View reset');
  };
  const toolEntries = (): MenuEntry[] => [
    ...slotMenu.filter((e) => e.label === 'Export table'),
    { label: 'Copy table (with headings)', disabled: !entries.length, onClick: copyTable },
    { divider: true, label: '' },
    ...slotMenu.filter((e) => e.label !== 'Export table'),
    { label: 'Sort by', sub: cols.filter((c) => !floor && (c.sortable ?? Boolean(c.sortValue || c.value))).flatMap((c) => [{ label: `${headName(c)} ↑ (A to Z)`, onClick: () => setSorts([{ id: c.id, dir: 'asc' as const }]) }, { label: `${headName(c)} ↓ (Z to A)`, onClick: () => setSorts([{ id: c.id, dir: 'desc' as const }]) }]) },
    ...(treeOn || !F.has('grouping') ? [] : [{ label: 'Group by', sub: cols.filter((c) => c.groupable !== false && c.value).map((c) => ({ label: (groupBy.includes(c.id) ? '✓ ' : '') + headName(c), onClick: () => setGroupBy((g) => (g.includes(c.id) ? g.filter((x) => x !== c.id) : [...g, c.id])) })) } as MenuEntry]),
    { label: activeFilters.length ? `Clear column filters (${activeFilters.length})` : 'Clear column filters', disabled: !activeFilters.length && !quick, onClick: clearAllFilters },
    { label: 'Clear sorting', disabled: !sorts.length, onClick: () => setSorts([]) },
    { label: 'Ungroup', disabled: !grouped, onClick: () => setGroupBy([]) },
    ...(treeOn ? [{ label: 'Expand all rows', onClick: () => { if (!p.treeExpandedKeys) setTreeOpen('all'); p.onTreeExpandedChange?.(new Set(view.parentKeys)); } }, { label: 'Collapse all rows', onClick: () => { if (!p.treeExpandedKeys) setTreeOpen(EMPTY_SET); p.onTreeExpandedChange?.(new Set()); } }] as MenuEntry[] : []),
    { label: 'Reset view (filters, sorts, grouping, columns…)', disabled: !viewDirty, onClick: resetView },
    { label: 'Reset column widths', disabled: !st.widths, onClick: () => setSt({ widths: undefined }) },
    { divider: true, label: '' },
    ...(!F.has('density') ? [] : [{ label: 'Density', sub: (Object.keys(DENSITIES) as Density[]).map((id) => ({ label: (densityId === id ? '✓ ' : '') + DENSITIES[id].label, onClick: () => setSt({ density: id }) })) }
    ] as MenuEntry[]),
    { label: 'What can this table do?', onClick: () => setHelpOpen(true) },
  ];
  const feats = useMemo(() => {
    const f: string[] = ['keys', 'headkeys', 'resize'];
    if (tools) { f.push('reorder', 'menu', 'group', 'filters', 'select', 'context', 'export', 'columns', 'density', 'paging', 'reset'); if (skey) f.push('views'); if (!p.manualSort) f.push('multisort'); if (p.selectionSummary !== false) f.push('stats'); if (p.quickFilter) f.push('quick'); }
    if (treeOn) f.push('tree');
    if (detailToggle) f.push('detail');
    if (canEdit && cols.some((c) => c.editable)) f.push('edit');
    if (p.rowActions) f.push('actions');
    if (p.bulkActions?.length) f.push('bulk');
    if (hasSummary) f.push('totals');
    if (cols.some((c) => c.rules?.length)) f.push('rules');
    if (p.live) f.push(p.live.auto ? 'liveAuto' : 'live');
    if (p.onImportData || p.onExportData) f.push('data');
    if (floor) f.push('fixed');
    for (const k of slotHelp) if (!f.includes(k)) f.push(k);
    return f;
  }, [tools, skey, p.manualSort, p.selectionSummary, p.quickFilter, treeOn, detailToggle, canEdit, cols, p.rowActions, p.bulkActions, hasSummary, p.live, p.onImportData, p.onExportData, floor, slotHelp.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- body ---- */
  const body: ReactNode[] = [], pinTopNodes: ReactNode[] = [], pinBotNodes: ReactNode[] = [], stickyNodes: ReactNode[] = [];
  const order: number[] = [];
  for (let i = 0; i < pinT; i++) order.push(i);
  for (const i of stickyIdx) order.push(i);
  for (let i = wStart; i < wEnd; i++) order.push(i);
  for (let i = nMid1; i < list.length; i++) order.push(i);
  for (const i of order) {
    const it = list[i];
    const pinK = i < pinT ? 'top' : i >= nMid1 ? 'bottom' : null;
    const isSticky = stickyIdx.length > 0 && i >= nMid0 && i < wStart;
    const target = pinK === 'top' ? pinTopNodes : pinK === 'bottom' ? pinBotNodes : isSticky ? stickyNodes : body;
    if (it.kind === 'group') {
      const fs0 = hasSummary ? Math.max(1, cols.findIndex((c) => c.summary)) : 0;
      target.push(
        <tr key={it.key} role="row" data-dt-row="" data-dt-group="" data-sticky={F.has('stickyGroups') && !cardView ? '' : undefined} style={F.has('stickyGroups') && !cardView ? { top: theadH + (pinT + it.depth) * unitH } : undefined} data-index={i} data-clickable="" aria-expanded={it.open} aria-level={it.depth + 1} aria-rowindex={(size ? pg * size : 0) + i + baseIndex} tabIndex={i === tabRow ? 0 : -1} onClick={(e) => onRowMouse(e, i)}>
          <td className="dt-grouplabel" role="gridcell" colSpan={hasSummary ? lead + fs0 : span} aria-colspan={hasSummary ? lead + fs0 : span} style={{ paddingLeft: 8 + it.depth * 18 }}>
            {groupSelect ? <Checkbox size={big ? 'medium' : 'small'} tabIndex={-1} checked={groupState(it) === 'all'} indeterminate={groupState(it) === 'some'} onClick={(e) => { e.stopPropagation(); toggleGroupSel(it); }} onChange={() => undefined} inputProps={{ 'aria-label': `Select group ${it.value}` }} sx={{ p: big ? '10px' : '2px', mr: 0.5, verticalAlign: 'middle' }} /> : null}
            <ChevronIcon sx={{ fontSize: 16, verticalAlign: 'middle', mr: 0.5, transform: it.open ? 'rotate(90deg)' : 'none', transition: 'transform .12s', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }} />
            <b>{headName(allCols.find((c) => c.id === it.column) ?? { id: it.column, header: it.column } as DenseColumn<R>)}: {it.value}</b>
            <Box component="span" sx={{ color: 'text.secondary', ml: 1, fontWeight: 400 }}>({fmtCount(it.count)})</Box>
          </td>
          {hasSummary ? cols.slice(fs0).map((c) => (<td key={c.id} role="gridcell" className={colClass(c)}>{c.summary && aggPos !== 'footer' ? fmtAgg(it.agg[c.id], sv) : ''}</td>)) : null}
          {hasSummary && p.rowActions ? <td role="gridcell" /> : null}
        </tr>,
      );
      continue;
    }
    const inSel = selRect && i >= selRect.r0 && i <= selRect.r1;
    target.push(
      <DenseRow<R>
        key={it.key} row={it.row} index={i} rowKey={it.key} columns={cols} ariaIndex={(size ? pg * size : 0) + i + baseIndex}
        cellStyleFn={cellStyleHandlers.current.length ? (cid, v, tx) => { let o: React.CSSProperties | undefined; for (const h of cellStyleHandlers.current) { const x = h({ row: it.row, columnId: cid, value: v, text: tx ?? '' }); if (x) o = o ? { ...o, ...x } : x; } return o; } : undefined} fillRow={fillOn && !colSel && !!selRect && i === selRect.r1} onFillStart={fillOn ? onFillStart : undefined}
        reorder={reorderOn ? { left: reorderLeft, blocked: pinK ? 'Pinned rows cannot be moved' : blockWhy, label: `row ${(it.kind === 'row' ? it.src : i) + 1}` } : undefined} dragging={dragRow === i} dropMark={dropAt && dropAt.i === i ? dropAt.side : undefined} onReorderStart={reorderOn ? onReorderStart : undefined}
        cellProps={p.slotProps?.cell ? (cid: string) => p.slotProps!.cell!(it.row, cid) : undefined}
        pinRow={pinK ? { side: pinK, top: theadH + i * unitH, bottom: (list.length - 1 - i) * unitH, edge: pinK === 'top' ? i === pinT - 1 : i === nMid1 } : undefined}
        rowClass={p.getRowClassName?.(it.row)} cellClass={p.getCellClassName ? (cid) => p.getCellClassName!(it.row, cid) : undefined} rh={rhOf(it.row)} auto={p.getRowHeight ? p.getRowHeight(it.row) === 'auto' : false} onAutoHeight={onAutoHeight} selectable={selMode} rowSelectable={!p.isRowSelectable || p.isRowSelectable(it.row)} selected={!!selected?.has(it.key)} active={p.activeKey !== undefined && p.activeKey === it.key} clickable={!!p.onRowClick}
        tabCol={i === tabRow ? tabCol : -1}
        one={!!inSel && !colSel && selRect!.r0 === selRect!.r1 && selRect!.c0 === selRect!.c1}
        cs={colSel ? colSel.c0 : inSel ? selRect!.c0 : -1} ce={colSel ? colSel.c1 : inSel ? selRect!.c1 : -1}
        ov={ov[it.key]} rowEdit={rowEdit && rowEdit.k === it.key ? rowEdit.draft : undefined} onDraft={onDraft} onRowSave={onRowSave} onRowCancel={onRowCancel} ed={editing && editing.k === it.key ? editing.c : undefined} edInit={editing && editing.k === it.key ? editing.init : undefined} busy={busyEdit && busyEdit.k === it.key ? busyEdit.c : undefined} err={editErr && editErr.k === it.key ? editErr : undefined}
        cellErr={rowErrors.get(it.key)} onNavigate={p.onNavigate ? onNavigate : undefined}
        canEdit={canEdit} rowActions={p.rowActions} big={big} sv={sv} cellRender={cellRender} rowTone={p.rowTone} rowProps={p.slotProps?.row ? (r: R) => ({ ...(p.slotProps!.row!(r) as Record<string, string | number | undefined>), ...(p.rowProps?.(r) ?? {}) }) : p.rowProps}
        treeOn={treeOn} depth={it.depth} expandable={it.expandable} expanded={it.expanded} detailToggle={detailToggle} detailOpen={detailSet.has(it.key)}
        pinL={pinLayout.left} pinR={pinLayout.right} lastL={pinLayout.lastLeft} firstR={pinLayout.firstRight} checkLeft={0} expLeft={selMode ? checkW : 0}
        onRowMouse={onRowMouse} onToggle={onToggle} onToggleOpen={toggleOpen} onEditCommit={onEditCommit} onEditCancel={onEditCancel} onEditKey={onEditKey} onActionMenu={onActionMenu} onAction={onAction}
      />,
    );
    if (expanded && expanded.has(it.key) && p.renderDetail) target.push(<DetailRow key={`${it.key}::detail`} id={it.key} span={span} onHeight={onDetailHeight}><LazyDetail id={it.key} load={() => p.renderDetail!(it.row)} cache={detailCache.current} /></DetailRow>);
  }
  const stateRow = (content: ReactNode) => (<tr data-dt-state="" role="row"><td colSpan={span} role="gridcell" aria-colspan={span}>{content}</td></tr>);
  const ctxm = ctxEntries();
  const sx = useMemo(() => tableSx(theme, { rowH, headH, minWidth, fs: dens.font, headPx: p.columnHeaderHeight ?? dens.head, norm: !p.nativeCellStyles, bandPx: bandRows * bandH, bandH, scrollPadL: leadW + cols.reduce((s, c, i) => s + (pins[i] === 'left' ? numW(c) : 0), 0), scrollPadR: actW + cols.reduce((s, c, i) => s + (pins[i] === 'right' ? numW(c) : 0), 0) }), [theme, rowH, headH, minWidth, dens.font, dens.head, p.columnHeaderHeight, p.nativeCellStyles, bands, leadW, actW, st.pin, st.widths, bestW, fitted, cols, narrow]); // eslint-disable-line react-hooks/exhaustive-deps
  const colIdx0 = lead;
  const hasRows = p.rows.length > 0;
  const errNode = p.error ? (<>{p.error}{p.onRetry ? <Button size="small" color="error" variant="outlined" onClick={p.onRetry} sx={{ ml: 1, py: 0, minHeight: btnH }}>Retry</Button> : null}</>) : null;
  const gridRole = treeOn ? 'treegrid' : 'grid';


  /* ---- card (stacked) rows: the same data, view and keyboard model on a phone ---- */
  const cardText = (c: DenseColumn<R>, r: R, i: number): ReactNode => {
    if (c.render) return c.render(r, i);
    const v = c.value?.(r);
    const t = valueText(c, v, sv);
    return c.cell && cellRender ? cellRender(c.cell, v, t, r, typeof c.header === 'string' ? c.header : undefined) ?? t ?? '—' : t ?? '—';
  };
  const cardKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const card = t.closest('[data-card]') as HTMLElement | null;
    if (!card || t !== card) return;
    const i = Number(card.dataset.card);
    const it = list[i];
    if (!it) return;
    const to = ({ ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + 5, PageUp: i - 5, Home: 0, End: list.length - 1 } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); const n = Math.max(0, Math.min(list.length - 1, to)); pendingFocus.current = { kind: 'cell', r: n, c: 0, until: performance.now() + 800 }; ensureVisible(n); setActive({ r: n, c: 0 }); return; }
    if (e.key === ' ') { e.preventDefault(); if (it.kind === 'group') toggleGroup(it.path); else if (selMode) toggle(it.key, e.shiftKey); }
    else if (e.key === 'Enter') { e.preventDefault(); if (it.kind === 'group') toggleGroup(it.path); else if (p.onRowClick) p.onRowClick(it.row, i); }
  };
  const cardBox: ReactNode[] = [];
  if (cardView) {
    for (let i = start; i < end; i++) {
      const it = list[i];
      if (it.kind === 'group') {
        cardBox.push(
          <Box key={it.key} role="listitem" data-card={i} data-dt-group="" tabIndex={i === tabRow ? 0 : -1} aria-expanded={it.open} onClick={() => toggleGroup(it.path)} className="dt-card dt-card-group" sx={{ height: cardH, display: 'flex', alignItems: 'center', gap: 0.5, px: 1.5, fontWeight: 600, cursor: 'pointer' }}>
            <ChevronIcon sx={{ fontSize: 18, transform: it.open ? 'rotate(90deg)' : 'none' }} />{headName(allCols.find((c) => c.id === it.column) ?? ({ id: it.column, header: it.column } as DenseColumn<R>))}: {it.value} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({fmtCount(it.count)})</Box>
          </Box>,
        );
        continue;
      }
      const sel1 = !!selected?.has(it.key);
      cardBox.push(
        <Box key={it.key} role="listitem" data-card={i} tabIndex={i === tabRow ? 0 : -1} aria-selected={selMode ? sel1 : undefined} data-active={p.activeKey === it.key ? '' : undefined} data-tone={p.rowTone?.(it.row) || undefined}
          onClick={(e: MouseEvent<HTMLElement>) => { if ((e.target as HTMLElement).closest(BTN_QUERY)) return; setActive({ r: i, c: 0 }); p.onRowClick?.(it.row, i); }}
          className="dt-card" sx={{ height: cardH, boxSizing: 'border-box', px: 1.5, py: 1, display: 'flex', flexDirection: 'column', gap: 0, overflow: 'hidden', cursor: p.onRowClick ? 'pointer' : 'default', '&:focus-visible': { outline: `2px solid var(--mes-focus, ${theme.palette.primary.main})`, outlineOffset: -2 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, height: 28, fontWeight: 600, minWidth: 0 }}>
            {selMode ? <Checkbox size="medium" checked={sel1} onClick={(e) => toggle(it.key, e.shiftKey)} onChange={() => undefined} tabIndex={-1} inputProps={{ 'aria-label': `Select row ${i + 1}` }} sx={{ p: '10px', m: '-10px 0' }} /> : null}
            <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titleCol ? cardText(titleCol, it.row, i) : null}</Box>
          </Box>
          {cardFields.map((c) => (
            <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, height: big ? 32 : 24, minWidth: 0 }}>
              <Box component="span" sx={{ flex: '0 0 38%', color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.92em' }}>{c.header}</Box>
              <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{cardText(c, it.row, i)}</Box>
            </Box>
          ))}
        </Box>,
      );
    }
  }
  const cards = (
    <Box ref={scrollRef} onScroll={onScroll} onKeyDown={cardKey} tabIndex={-1} role="list" aria-label={p.label} aria-busy={loadingNow ? true : undefined} data-dt-scroll="" data-dt-cards=""
      sx={{ flex: 1, minHeight: 0, overflow: 'auto', position: 'relative', fontSize: dens.font, color: 'text.primary',
        '& .dt-card': { borderBottom: 1, borderColor: 'divider', backgroundColor: 'background.paper', '&[aria-selected="true"], &[data-active]': { backgroundColor: (theme as any).mes?.palette?.background?.selected ?? alpha(theme.palette.primary.main, 0.16) }, '&[data-tone="error"]': { boxShadow: `inset 3px 0 0 ${theme.palette.error.main}` }, '&[data-tone="warning"]': { boxShadow: `inset 3px 0 0 ${theme.palette.warning.main}` }, '&[data-tone="success"]': { boxShadow: `inset 3px 0 0 ${theme.palette.success.main}` }, '&[data-tone="info"]': { boxShadow: `inset 3px 0 0 ${theme.palette.info.main}` } },
        '& .dt-card-group': { backgroundColor: (theme as any).mes?.palette?.background?.hover ?? theme.palette.action.hover } }}>
      {!entries.length ? (<Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>{p.error ? errNode : loadingNow ? <Box sx={{ display: 'grid', gap: 1 }}>{[0, 1, 2, 3, 4].map((k) => <Box key={k} className="fz-skeleton" sx={{ height: 16, width: `${60 + k * 7}%` }} />)}</Box> : quick || (activeFilters.length && hasRows) ? <NoMatches onClear={clearAllFilters} what="filters" /> : p.empty ?? <EmptyState title={t('noRows')} />}</Box>) : null}
      {topPad > 0 ? <Box aria-hidden="true" sx={{ height: topPad }} /> : null}
      {cardBox}
      {bottomPad > 0 ? <Box aria-hidden="true" sx={{ height: bottomPad }} /> : null}
    </Box>
  );

  const table = (
    <Box ref={scrollRef} onScroll={onScroll} onKeyDown={onGridKey} onPaste={onPaste} tabIndex={-1} role="region" aria-label={`${p.label}, scrollable`} data-dt-scroll="" sx={sx}>
      <table role={gridRole} aria-label={p.label} aria-rowcount={total + pinT + pinB + baseIndex - 1} aria-colcount={span} aria-multiselectable={selMode || rangeOn ? true : undefined} aria-busy={loadingNow || refreshingNow ? true : undefined} style={(refreshingNow || loadingNow) && entries.length ? { opacity: 0.55, transition: 'opacity var(--mes-dur-fast, 120ms) linear' } : undefined}>
        <colgroup>
          {selMode ? <col style={{ width: checkW }} /> : null}
          {detailToggle ? <col style={{ width: expW }} /> : null}
          {reorderOn ? <col style={{ width: reorderW }} /> : null}
          {cols.map((c, ci) => (<col key={c.id} style={{ width: colWidth(c, ci) ?? 'auto' }} />))}
          {p.rowActions ? <col style={{ width: actW }} /> : null}
        </colgroup>
        <thead ref={theadRef} role="rowgroup">
          {bands ? bands.rows.map((row, level) => (
            <tr key={level} data-dt-band="" role="row" aria-rowindex={level + 1}>
              {lead ? <th className="dt-check" scope="colgroup" role="columnheader" aria-colspan={lead} colSpan={lead} style={{ insetInlineStart: 0, top: level * bandH }} /> : null}
              {row.map((b) => (
                <th key={b.key} scope="colgroup" role="columnheader" colSpan={b.span} aria-colspan={b.span} className={b.id ? 'dt-bandgroup' : undefined} title={b.label || undefined} style={{ top: level * bandH }}>
                  {b.id && b.collapsible ? (
                    <Box component="button" type="button" aria-expanded={b.open} aria-label={`${b.open ? 'Collapse' : 'Expand'} ${b.label}`} onClick={() => toggleColGroup(b.id!)} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, maxWidth: '100%', minHeight: Math.min(bandH, 44), px: 0.5, border: 0, bgcolor: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer', borderRadius: 1, '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
                      <Chevron open={b.open} /><Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.label}</Box>
                    </Box>
                  ) : b.label}
                </th>
              ))}
              {p.rowActions ? <th scope="colgroup" role="columnheader" style={{ top: level * bandH }} /> : null}
            </tr>
          )) : null}
          <tr ref={headRowRef} role="row" aria-rowindex={bandRows + 1}>
            {selMode ? (
              <th className="dt-check" scope="col" role="columnheader" aria-colindex={1} style={{ insetInlineStart: 0 }}>
                {p.selectionMode === 'single' ? null : <Checkbox size={big ? 'medium' : 'small'} checked={allSelected} indeterminate={someSelected} disabled={!entries.length} onChange={() => commitSel(allSelected ? new Set() : new Set(computeKeys()), selected ?? EMPTY_SET)} inputProps={{ 'aria-label': allSelected ? t('clearSelection') : t('selectAll') }} tabIndex={-1} />}
              </th>
            ) : null}
            {detailToggle ? <th className="dt-expander" scope="col" role="columnheader" aria-colindex={selMode ? 2 : 1} aria-label="Details" style={{ insetInlineStart: selMode ? checkW : 0 }} /> : null}
            {reorderOn ? <th className="dt-reorder" scope="col" role="columnheader" aria-colindex={(selMode ? 1 : 0) + (detailToggle ? 1 : 0) + 1} aria-label="Reorder" style={{ insetInlineStart: reorderLeft }} /> : null}
            {cols.map((c, ci) => {
              const canSort = !floor && F.has('sort') && (c.sortable ?? Boolean(c.sortValue || c.value));
              const si = sorts.findIndex((s) => s.id === c.id);
              const sdir = si >= 0 ? sorts[si].dir : undefined;
              const fon = canFilter(c) && filterOn(filters[c.id], kinds[c.id]);
              const fname = (c.field ?? c.id).split('.')[0];
              const desc = c.description ?? descs[fname];
              const hname = headName(c);
              const isEd = canEdit && editableCol(c);
              const tip = isEd ? [c.headerTitle ?? desc, 'Editable: double-click a cell (or press Enter / F2) to change it.'].filter(Boolean).join(' · ') : c.headerTitle ?? desc;
              const align = (c.headerAlign ?? c.align) === 'right' || (!c.headerAlign && c.numeric) ? 'right' : (c.headerAlign ?? c.align) === 'center' ? 'center' : 'left';
              const pinned = pins[ci] !== undefined;
              const label = <Box component="span" className="dt-label" data-editable={isEd ? '' : undefined} sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: align, ...(isEd ? { color: 'primary.main', fontWeight: 600 } : {}) }}>{c.header}</Box>;
              return (
                <th
                  {...(p.slotProps?.header?.(c.id) as object)} key={c.id} scope="col" role="columnheader" data-hc={ci} aria-colindex={ci + 1 + lead} tabIndex={ci === headStop ? 0 : -1}
                  className={(colClass(c) ?? '') + (fon ? ' dt-filtered' : '') + (colSel && ci >= colSel.c0 && ci <= colSel.c1 ? ' dt-colsel' : '') + (pinned ? ' dt-pin' + (ci === pinLayout.lastLeft ? ' dt-pin-l-edge' : '') + (ci === pinLayout.firstRight ? ' dt-pin-r-edge' : '') : '') + (dropCol === c.id ? ' dt-dropat' : '')}
                  style={pinned ? { insetInlineStart: pinLayout.left[ci], insetInlineEnd: pinLayout.right[ci], position: 'sticky' } : undefined}
                  title={(p.slotProps?.header?.(c.id)?.title as string | undefined) ?? tip ?? hname} aria-sort={sdir ? (sdir === 'asc' ? 'ascending' : 'descending') : canSort ? 'none' : undefined}
                  aria-keyshortcuts={tools ? 'Alt+ArrowDown' : undefined}
                  onFocus={() => setHead(ci)}
                  draggable={tools && !floor && !!c.value && (F.has('columnReorder') || F.has('grouping'))}
                  onDragStart={(e) => { e.dataTransfer.setData('text/dt-col', c.id); e.dataTransfer.effectAllowed = 'copyMove'; }}
                  onDragEnd={() => setDropCol(null)}
                  onDragOver={(e) => { if (tools && e.dataTransfer.types.includes('text/dt-col')) { e.preventDefault(); if (dropCol !== c.id) setDropCol(c.id); } }}
                  onDragLeave={() => setDropCol((d) => (d === c.id ? null : d))}
                  onDrop={(e) => { const from = e.dataTransfer.getData('text/dt-col'); setDropCol(null); if (from && from !== c.id && tools) { e.preventDefault(); e.stopPropagation(); setSt({ order: dropColumn(st.order ?? [], allCols.map((x) => x.id), from, c.id) }); } }}
                  onContextMenu={tools && headerMenuHandlers.current.length ? (e) => { if (headerMenuHandlers.current.some((h) => h(c.id, e.currentTarget))) e.preventDefault(); } : undefined}
                >
                  <Box className="dt-head" sx={{ display: 'flex', alignItems: 'center', gap: '2px', minWidth: 0, width: '100%' }}>
                    {canSort ? (
                      <Box component="button" type="button" tabIndex={-1} className={'dt-sortbtn' + (sdir ? ' dt-sorted' : '')} aria-label={'Sort by ' + hname} title={'Sort by ' + hname + (multiOK ? ' · Shift-click adds it as another sort' : '')} onClick={(e: MouseEvent<HTMLElement>) => sortClick(c.id, e.shiftKey)}>
                        <SvgIcon className="dt-sortarrow" sx={{ transform: sdir === 'desc' ? 'rotate(180deg)' : 'none' }}><path d="M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z" /></SvgIcon>
                        {label}
                      </Box>
                    ) : (<Box component="span" sx={{ display: 'flex', flex: 1, minWidth: 0, pl: tools ? '18px' : 0 }}>{label}</Box>)}
                    {sorts.length > 1 && si >= 0 ? <Box component="span" className="dt-sortn" aria-label={`sort order ${si + 1}`}>{si + 1}</Box> : null}
                    {tools && (canFilter(c) || canSort || desc || (c.groupable !== false && c.value)) ? headerExtraHandlers.current.map((h) => h({ id: c.id, header: hname, description: desc, filterActive: fon, hasMenu: true })) : null}
                  </Box>
                  {c.resizable !== false && F.has('columnResize') ? <span className="dt-grip" role="separator" aria-orientation="vertical" title="Drag to resize · double-click to fit" aria-label={t('resizeColumn', { column: hname })} draggable={false} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onPointerDown={(e) => startResize(c, e)} onDoubleClick={(e) => { e.preventDefault(); e.stopPropagation(); setWidth(c.id, null); }} /> : null}
                </th>
              );
            })}
            {p.rowActions ? <th className="dt-actions" scope="col" role="columnheader" aria-label={t('actions')} /> : null}
          </tr>
          {hasFilter ? (
            <tr data-dt-filter="" role="row" aria-rowindex={2}>
              {lead ? <th className="dt-check" role="columnheader" colSpan={lead} style={{ insetInlineStart: 0 }} /> : null}
              {cols.map((c) => (<th key={c.id} role="columnheader" className={colClass(c)}>{c.filter ?? (headerFilterHandlers.current.length ? headerFilterHandlers.current.map((h) => h({ id: c.id, header: headName(c), description: undefined, filterActive: false, hasMenu: false })) : null)}</th>))}
              {p.rowActions ? <th className="dt-actions" role="columnheader" /> : null}
            </tr>
          ) : null}
        </thead>
        <tbody role="rowgroup" onFocus={onBodyFocus} onMouseDown={onBodyDown} onMouseOver={onBodyOver} onContextMenu={onBodyCtx} onDoubleClick={onBodyDbl}>
          {!entries.length
            ? p.error ? stateRow(errNode)
              : loadingNow ? (p.loadingState ? stateRow(p.loadingState) : <SkeletonRows columns={cols.length} lead={lead} rows={Math.max(6, Math.min(16, Math.ceil(bodyView / unitH)))} />)
              : stateRow(quick || (activeFilters.length && hasRows) ? <NoMatches onClear={clearAllFilters} what={quick && !activeFilters.length ? 'search' : 'filters'} /> : p.empty ?? <EmptyState title={t('noRows')} />)
            : null}
          {pinTopNodes}
          {stickyNodes}
          {topPad > 0 ? (<tr data-dt-spacer="" role="presentation" aria-hidden="true" style={{ height: topPad }}><td colSpan={span} /></tr>) : null}
          {body}
          {bottomPad > 0 ? (<tr data-dt-spacer="" role="presentation" aria-hidden="true" style={{ height: bottomPad }}><td colSpan={span} /></tr>) : null}
          {pinBotNodes}
          {entries.length && hasMore && !size ? (<tr data-dt-more="" role="row"><td colSpan={span} role="gridcell">{loading ? 'Loading more…' : `${countText(view.matched, total)} loaded`}</td></tr>) : null}
        </tbody>
        {footer && entries.length ? (
          <tfoot role="rowgroup">
            <tr data-dt-total="" role="row">
              {lead ? <td colSpan={lead} role="gridcell" className="dt-pin" style={{ insetInlineStart: 0 }} /> : null}
              {cols.map((c, ci) => (
                <td key={c.id} role="gridcell" className={(colClass(c) ?? '') + (pins[ci] ? ' dt-pin' : '')} style={pins[ci] ? { position: 'sticky', insetInlineStart: pinLayout.left[ci], insetInlineEnd: pinLayout.right[ci] } : undefined} title={c.summary ? `All ${fmtCount(footer.n)} matching rows` : undefined}>
                  {c.summary ? footer.cells[ci] : ci === 0 ? t('total') : ''}
                </td>
              ))}
              {p.rowActions ? <td role="gridcell" /> : null}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </Box>
  );
  void colIdx0; void interactive; void hasPins;

  const nameOfCol = (id: string) => { const c = allCols.find((x) => x.id === id); return c ? headName(c) : id; };
  const flipSort = (i: number) => setSorts(sorts.map((s, k) => (k === i ? { ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' } : s)));
  const dropSort = (i: number) => setSorts(sorts.filter((_, k) => k !== i));
  const fetchRest = () => { if (p.onFetchAll) p.onFetchAll(); else (p.onFetchMore ?? p.onEndReached)?.(); };
  const sortBar = (
    <Box data-dt-sortbar="" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minWidth: 0, flex: '0 1 auto', overflow: 'hidden', flexWrap: sorts.length ? 'wrap' : 'nowrap' }}>
      <span style={{ flex: 'none' }}>{t('sortLabel')}</span>
      {sorts.length ? (
        <>
          {sorts.map((s0, i) => (<Chip key={s0.id} size="small" clickable color="primary" variant={i === 0 ? 'filled' : 'outlined'} onClick={() => flipSort(i)} onDelete={() => dropSort(i)} title="Click to flip the direction · × removes this sort" label={(sorts.length > 1 ? i + 1 + '. ' : '') + nameOfCol(s0.id) + (s0.dir === 'asc' ? ' ↑' : ' ↓')} sx={{ height: big ? 32 : 20, fontSize: 12 }} />))}
          {sortedWithinLoaded ? <span data-dt-loadedsort="" style={{ flex: 'none' }}>· Sorted within the loaded rows</span> : null}
          {hasMore && !p.manualSort ? (<><span style={{ color: theme.palette.warning.main }}>Sorting only the {fmtCount(p.rows.length)} rows loaded so far.</span><Button size="small" onClick={fetchRest} disabled={!!loading} sx={{ py: 0, minHeight: btnH, fontSize: 12, textTransform: 'none' }}>{loading ? 'Loading…' : 'Load all to sort everything'}</Button></>) : null}
        </>
      ) : (<span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={multiOK ? t('sortNoneMulti') : t('sortNone')}>{multiOK ? t('sortNoneMulti') : t('sortNone')}</span>)}
    </Box>
  );
  const compactBar = tools && narrow ? (
    <Box data-dt-groupbar="" data-compact="" sx={[{ flex: 'none', display: 'flex', alignItems: 'center', gap: 0.75, minHeight: big ? 52 : 40, px: 1, borderBottom: 1, borderColor: 'divider', color: 'text.secondary', fontSize: 12 }, ...(Array.isArray(p.slotProps?.toolbar?.sx) ? p.slotProps!.toolbar!.sx as any[] : p.slotProps?.toolbar?.sx ? [p.slotProps.toolbar.sx] : [])] as SxProps<Theme>}>
      {p.quickFilter === true ? (
        <InputBase value={quickInner} onChange={(e) => { setQuickInner(e.target.value); p.onQuickFilterChange?.(e.target.value); }} placeholder={t('search')} inputProps={{ 'aria-label': t('searchLabel', { label: p.label }), type: 'search', spellCheck: false }} sx={{ flex: 1, minWidth: 0, height: btnH, fontSize: 14, px: 0.75, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.default', color: 'text.primary', '&.Mui-focused': { borderColor: 'primary.main' }, '& input': { p: 0 } }} />
      ) : <Box sx={{ flex: 1 }} />}
      {sorts.length ? <Chip size="small" color="primary" label={`Sort: ${nameOfCol(sorts[0].id)} ${sorts[0].dir === 'asc' ? '↑' : '↓'}${sorts.length > 1 ? ' +' + (sorts.length - 1) : ''}`} onDelete={() => setSorts([])} sx={{ maxWidth: 150 }} /> : null}
      {grouped ? <Chip size="small" label={`Group: ${groupBy.map(nameOfCol).join(', ')}`} onDelete={() => setGroupBy([])} sx={{ maxWidth: 150 }} /> : null}
      {!treeOn && F.has('grouping') ? <HeadIconButton label="Group by: pick a column" active={grouped} onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPick({ kind: 'group', x: r.left, y: r.bottom + 4 }); }}><GroupIcon sx={{ fontSize: 18 }} /></HeadIconButton> : null}
      {!floor ? <HeadIconButton label="Sort by: pick a column" active={sorts.length > 0} onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPick({ kind: 'sort', x: r.left, y: r.bottom + 4 }); }}><SortGlyph sx={{ fontSize: 18 }} /></HeadIconButton> : null}
      {p.toolbarItems || toolbarHandlers.current.length ? (
        <Box data-dt-toolbar-items="" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, flex: '0 1 auto', overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
          {p.toolbarItems}
          {toolbarHandlers.current.map((h, i) => <Fragment key={i}>{h()}</Fragment>)}
        </Box>
      ) : null}
      <HeadIconButton label="Columns, export and more" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setTmenu({ x: r.left, y: r.bottom + 4 }); }}><MoreIcon fontSize="small" /></HeadIconButton>
    </Box>
  ) : null;
  const groupBar = tools && !narrow ? (
    <Box
      data-dt-groupbar=""
      onDragOver={(e) => { if (!treeOn && e.dataTransfer.types.includes('text/dt-col')) { e.preventDefault(); setDropOn(true); } }}
      onDragLeave={() => setDropOn(false)}
      onDrop={(e) => { e.preventDefault(); setDropOn(false); const id = e.dataTransfer.getData('text/dt-col'); if (id && !treeOn && allCols.find((c) => c.id === id)?.groupable !== false) setGroupBy((g) => (g.includes(id) ? g : [...g, id])); }}
      sx={[{ flex: 'none', display: 'flex', alignItems: 'center', gap: 0.75, minHeight: big ? 44 : 28, px: 1, borderBottom: 1, borderColor: 'divider', bgcolor: dropOn ? 'action.selected' : 'transparent', color: 'text.secondary', fontSize: 12, overflow: 'hidden', flexWrap: 'nowrap', whiteSpace: 'nowrap' }, ...(Array.isArray(p.slotProps?.toolbar?.sx) ? p.slotProps!.toolbar!.sx as any[] : p.slotProps?.toolbar?.sx ? [p.slotProps.toolbar.sx] : [])] as SxProps<Theme>}
    >
      {!treeOn && F.has('grouping') ? <GroupIcon sx={{ fontSize: 14, opacity: 0.7 }} /> : null}
      {p.quickFilter === true ? (
        <InputBase value={quickInner} onChange={(e) => { setQuickInner(e.target.value); p.onQuickFilterChange?.(e.target.value); }} placeholder={t('search')} inputProps={{ 'aria-label': t('searchLabel', { label: p.label }), type: 'search', spellCheck: false }}
          sx={{ height: btnH, fontSize: 13, px: 0.75, width: 200, maxWidth: '40%', borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.default', color: 'text.primary', '&.Mui-focused': { borderColor: 'primary.main' }, '& input': { p: 0 } }} />
      ) : null}
      {treeOn || !F.has('grouping') ? null : groupBy.length ? (
        <>
          <span>{t('groupedBy')}</span>
          {groupBy.map((id) => (<Chip key={id} size="small" label={nameOfCol(id)} onDelete={() => setGroupBy((g) => g.filter((x) => x !== id))} sx={{ height: big ? 32 : 20, fontSize: 12 }} />))}
          {hasMore ? <span>{groupStep || p.onFetchAll ? `Loading every record to group them (${fmtCount(p.rows.length)} of ${fmtCount(total)})…` : `Grouping the ${fmtCount(p.rows.length)} loaded records only`}</span> : null}
          <Button size="small" onClick={() => setClosed(new Set(view.groupPaths))} sx={{ py: 0, minHeight: btnH, fontSize: 12 }}>{t('collapseAll')}</Button>
          <Button size="small" onClick={() => setClosed(EMPTY_SET)} sx={{ py: 0, minHeight: btnH, fontSize: 12 }}>{t('expandAll')}</Button>
        </>
      ) : (<Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><DragIcon sx={{ fontSize: 14, opacity: 0.6 }} />{t('dragToGroup')}</Box>)}
      <Box sx={{ flex: 1 }} />
      {sortBar}
      {p.toolbarItems}
      {toolbarHandlers.current.map((h, i) => <Fragment key={i}>{h()}</Fragment>)}
    </Box>
  ) : null;

  const userFooter = p.footer;
  const absorb = isValidElement(userFooter) && userFooter.type === DenseFooter ? (userFooter.props as any) : null;
  const pager = tools ? (
    <PagerBar sx={p.slotProps?.pager?.sx}
      from={entries.length ? (size ? pg * size + 1 : 1) : 0} to={serverPaging ? pg * size + entries.length : size ? Math.min(entries.length, pg * size + size) : entries.length} count={serverPaging ? p.totalRows ?? entries.length : entries.length} unfiltered={serverPaging ? p.totalRows ?? entries.length : p.rows.length}
      serverTotal={p.totalRows ?? absorb?.total} page={pg} pages={pages} pageSize={size} sizeLocked={grouped || treeOn} selInfo={selInfo}
      reset={{ dirty: viewDirty, onReset: resetView }}
      onPage={(n) => { if (!p.paginationModel) setPage(n); p.onPaginationModelChange?.({ page: n, pageSize: size }); if (scrollRef.current) scrollRef.current.scrollTop = 0; }} onPageSize={(n) => { if (!p.paginationModel) setSt({ pageSize: n }); p.onPaginationModelChange?.({ page: 0, pageSize: n }); }}
      hasMore={p.hasMore ?? absorb?.hasMore} loading={loadingNow || absorb?.loading} onFetchMore={p.onFetchMore ?? absorb?.onLoadMore ?? p.onEndReached} onFetchAll={p.onFetchAll}
      noun={p.noun ?? absorb?.noun ?? ['row', 'rows']}
      note={(<>
        {activeFilters.length || quick ? (<Box component="span">{activeFilters.length ? `${activeFilters.length} column filter${activeFilters.length === 1 ? '' : 's'}` : 'search'} on <Button size="small" onClick={clearAllFilters} sx={{ py: 0, minHeight: Math.max(18, btnH - 6), fontSize: 12 }}>Clear</Button></Box>) : null}
        {p.live ? <Box component="span" sx={{ color: 'success.main' }} title={p.live.auto ? 'Refreshes by itself when the data changes' : 'Tells you when the data changes'}>● Live{p.live.auto ? ' (auto)' : ''}</Box> : null}
        {absorb?.note ? <> {absorb.note}</> : null}
      </>)}
      extra={(<>
        {absorb?.children}
        {p.onImportData ? <Button size="small" variant="outlined" onClick={p.onImportData} sx={{ py: 0, minHeight: btnH, fontSize: 12 }}>Import</Button> : null}
        {p.onExportData ? <Button size="small" variant="outlined" onClick={p.onExportData} sx={{ py: 0, minHeight: btnH, fontSize: 12 }}>Export data</Button> : null}
      </>)}
      toast={toast} compact={narrow}
      tools={(<HeadIconButton label="Table options: export, copy, columns, views, reset" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setTmenu({ x: r.left, y: r.top - 8 }); }}><MoreIcon fontSize="small" /></HeadIconButton>)}
    />
  ) : null;

  const panelW = p.sidePanelWidth ?? 380;
  const side = p.sidePanelSide ?? 'left';
  const panelOpen = !!p.sidePanel && !!p.sidePanelOpen;
  const panel = p.sidePanel ? (
    <Box
      component="aside" role="complementary" aria-label={p.sidePanelLabel ?? 'Details'} data-dt-panel-side="" data-open={panelOpen ? '' : undefined}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape' && p.onSidePanelClose && !(e.target as HTMLElement).closest('[aria-expanded="true"], [role="listbox"]')) { e.stopPropagation(); p.onSidePanelClose(); } }}
      sx={{ flex: 'none', overflow: 'hidden', width: panelOpen ? panelW : 0, order: side === 'left' ? 0 : 2, borderRight: side === 'left' && panelOpen ? 1 : 0, borderLeft: side === 'right' && panelOpen ? 1 : 0, borderColor: 'divider', visibility: panelOpen ? 'visible' : 'hidden', transition: 'width var(--mes-dur-base, 200ms) var(--mes-ease, ease), visibility 0s linear ' + (panelOpen ? '0s' : 'var(--mes-dur-base, 200ms)'), '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}
    >
      <Box sx={{ width: panelW, height: '100%', overflowY: 'auto', ...SCROLL_SX }}>{p.sidePanel}</Box>
    </Box>
  ) : null;
  const staleBar = p.stale ? <StaleBanner since={p.stale.since} message={p.stale.message} onRefresh={p.stale.onRefresh} /> : p.error && hasRows ? <StaleBanner message={t('staleBanner')} onRefresh={p.onRetry} /> : null;

  return (
    <Paper
      ref={rootRef} dir={sv.direction} variant="outlined" data-dt-panel="" data-density={densityId} data-narrow={narrow ? '' : undefined}
      onContextMenu={(e: MouseEvent<HTMLElement>) => { const handled = e.defaultPrevented; if (hasCtxMenu) e.preventDefault(); if (handled || !tools || !hasCtxMenu || !(e.currentTarget as HTMLElement).contains(e.target as Node)) return; setTmenu({ x: e.clientX, y: e.clientY }); }}
      sx={[{ flex: 1, minHeight: 0, minWidth: 0, maxWidth: '100%', display: 'flex', flexDirection: 'row', overflow: 'hidden' }, ...(Array.isArray(p.sx) ? p.sx : p.sx ? [p.sx] : [])]}
    >
      {panel}
      <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', order: 1 }}>
        {p.toolbar ? <Box sx={{ flex: 'none' }}>{p.toolbar}</Box> : null}
        {staleBar}
        {scaleRes.level !== 'ok' ? <Box sx={{ flex: 'none', px: 1, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
        {compactBar}
        {groupBar}
        {engineBar}
        {liveBar}
        {bulkBar}
        <Box sx={{ flex: 'none', height: 2 }}>{(loadingNow || refreshingNow) && entries.length ? <LinearProgress sx={{ height: 2 }} aria-label="Refreshing" /> : (loadingNow || refreshingNow) ? <LinearProgress sx={{ height: 2 }} aria-label="Loading" /> : null}</Box>
        {cardView ? cards : table}
        <Box role="status" aria-live="polite" aria-atomic="true" sx={SR_ONLY} data-dt-live-region="">{live.t}{live.n % 2 ? '​' : ''}</Box>
        {pager}
        {tools && absorb ? null : userFooter ?? null}
      </Box>
      {slotRoots}
      <ConfirmDialog open={!!confirm} message={confirm?.message ?? ''} label={confirm?.label ?? ''} tone={confirm?.tone} onCancel={() => setConfirm(null)} onOk={() => { const c = confirm; setConfirm(null); if (c) void Promise.resolve(c.run()).catch((e: any) => flash(String((e && e.message) || e))); }} />
      <ContextMenu at={actMenu ? { x: actMenu.x, y: actMenu.y } : null} onClose={() => setActMenu(null)} entries={(() => { const it = actMenu ? list[actMenu.i] : null; const r = it && it.kind === 'row' ? it.row : null; const src = actMenu?.c ? allCols.find((x) => x.id === actMenu.c)?.actions : p.rowActions; return r && src ? splitActions(src(r).filter((a) => !a.hidden)).rest.map((a) => ({ label: a.label, disabled: a.disabled, onClick: () => runAction(r, a) })) : []; })()} />
      {tools ? <ContextMenu at={ctx} onClose={() => setCtx(null)} entries={ctxm.entries} header={ctxm.header} /> : null}
      {tools ? (
        <Popover open={helpOpen} anchorEl={scrollRef.current} onClose={() => setHelpOpen(false)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} transformOrigin={{ vertical: 'top', horizontal: 'center' }} slotProps={{ paper: { role: 'dialog', 'aria-label': 'What this table can do', sx: { ...POPUP_PAPER_SX, maxWidth: 560, maxHeight: '80vh' } } as any }}>
          <Box sx={{ p: 1.5, overflowY: 'auto', ...SCROLL_SX }}>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>What this table can do</Typography>
            <TableHelp keys={feats} />
          </Box>
        </Popover>
      ) : null}
      {tools ? <ContextMenu at={pick ? { x: pick.x, y: pick.y } : null} onClose={() => setPick(null)} entries={pick?.kind === 'group' ? cols.filter((c) => c.groupable !== false && c.value).map((c) => ({ label: (groupBy.includes(c.id) ? '✓ ' : '') + headName(c), onClick: () => setGroupBy((g) => (g.includes(c.id) ? g.filter((x) => x !== c.id) : [...g, c.id])) })) : cols.filter((c) => c.sortable ?? Boolean(c.sortValue || c.value)).flatMap((c) => { const d = sorts.find((x) => x.id === c.id)?.dir; return [{ label: `${d === 'asc' ? '✓ ' : ''}${headName(c)} ↑`, onClick: () => setSorts([{ id: c.id, dir: 'asc' as const }]) }, { label: `${d === 'desc' ? '✓ ' : ''}${headName(c)} ↓`, onClick: () => setSorts([{ id: c.id, dir: 'desc' as const }]) }]; })} /> : null}
      {tools ? <ContextMenu at={tmenu} onClose={() => setTmenu(null)} entries={toolEntries()} /> : null}
    </Paper>
  );
}

export default DenseTable;
