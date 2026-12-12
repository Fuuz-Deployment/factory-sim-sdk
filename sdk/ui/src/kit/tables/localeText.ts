/*
 * localeText: every user-facing string of the table core in one dictionary, translatable per project or per table (the counterpart of MUI's localeText).
 *   <TableServicesProvider value={{ localeText: { search: 'Buscar…', noRows: 'Sin filas' }, direction: 'ltr' }}>      or      <DenseTable localeText={{ ... }} direction="rtl" />
 * `{n}`, `{total}`... in a string are replaced from the values the table passes. Missing keys fall back to English. Modules keep their own labels (they are optional UI).
 */
export const DEFAULT_LOCALE_TEXT = {
  search: 'Search rows…', searchLabel: 'Search {label}', noRows: 'No rows', noMatchFilters: 'No rows match the filters.', noMatchSearch: 'No rows match the search.', clearFilters: 'Clear filters', clearSearch: 'Clear search',
  total: 'Total', loadingRows: 'Loading rows', refreshingRows: 'Refreshing rows', retry: 'Retry', refresh: 'Refresh',
  sortLabel: 'Sort:', sortNone: 'none · click a heading to sort', sortNoneMulti: 'none · click a heading to sort, Shift-click to add a second sort', sortBy: 'Sort by {column}',
  groupedBy: 'Grouped by', dragToGroup: 'Drag a column heading here to group the rows', collapseAll: 'Collapse all', expandAll: 'Expand all',
  rowsPerPage: 'Rows', pageOf: 'Page {page} / {pages}', firstPage: 'First page', previousPage: 'Previous page', nextPage: 'Next page', lastPage: 'Last page', all: 'All',
  rangeOf: '{from}–{to} of {count}', loaded: 'loaded', filteredFrom: '(filtered from {n} loaded)', resetView: 'Reset view', clear: 'Clear',
  selectAll: 'Select all rows', clearSelection: 'Clear selection', selectRow: 'Select row {n}', selectedCount: '{n} selected', rowsSelected: '{n} rows selected',
  expandRow: 'Expand row', collapseRow: 'Collapse row', expandDetails: 'Expand details', collapseDetails: 'Collapse details',
  tableOptions: 'Table options: export, copy, columns, views, reset', columnMenu: 'Filter, sort and group by {column}', resizeColumn: 'Resize {column}', actions: 'Actions',
  staleBanner: 'Showing the last data that loaded. The refresh failed.', errorGeneric: 'The data could not be loaded.',
} as const;
export type LocaleText = { [K in keyof typeof DEFAULT_LOCALE_TEXT]: string };
export type LocaleKey = keyof LocaleText;
export type TranslateFn = (key: LocaleKey, vars?: Record<string, string | number>) => string;
/** Builds the translate function over defaults + overrides. */
export function makeT(over?: Partial<LocaleText>): TranslateFn {
  const dict: LocaleText = { ...DEFAULT_LOCALE_TEXT, ...(over ?? {}) };
  return (key, vars) => {
    const s = dict[key] ?? DEFAULT_LOCALE_TEXT[key] ?? String(key);
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
  };
}
