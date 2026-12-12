/*
 * tableMenus: the UI pieces around DenseTable (column menu, context menu, pager, confirm dialog, in-place editor, export dialog, help list,
 * icons, conditional-format rules). Copied from apps/qms-compliance/_shared/denseTable/tableTools.tsx and adapted: number parsing / formatting
 * comes from TableServices, no fuuz.graphQL globals (field descriptions / custom fields moved behind TableServices), pin controls added.
 * Deep MUI imports only; inline icons; colours from the theme.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Checkbox from '@mui/material@5.18.0/Checkbox';
import Dialog from '@mui/material@5.18.0/Dialog';
import DialogActions from '@mui/material@5.18.0/DialogActions';
import DialogContent from '@mui/material@5.18.0/DialogContent';
import DialogTitle from '@mui/material@5.18.0/DialogTitle';
import Divider from '@mui/material@5.18.0/Divider';
import IconButton from '@mui/material@5.18.0/IconButton';
import InputBase from '@mui/material@5.18.0/InputBase';
import ListItemText from '@mui/material@5.18.0/ListItemText';
import Menu from '@mui/material@5.18.0/Menu';
import MenuItem from '@mui/material@5.18.0/MenuItem';
import Popover from '@mui/material@5.18.0/Popover';
import Select from '@mui/material@5.18.0/Select';
import TextField from '@mui/material@5.18.0/TextField';
import SvgIcon from '@mui/material@5.18.0/SvgIcon';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import Typography from '@mui/material@5.18.0/Typography';
import { useTheme, type SxProps, type Theme } from '@mui/material@5.18.0/styles';
import { BLANK, OPS, filterOn, isBlank, opArgs, type CellValue, type ColFilter, type FilterKind } from './tableModel';
import { useTableServices } from './tableServices';

/* ------------------------------------------------------------------ one look for every popup, menu and dialog */
/** Touch density: every control in the table's popups is at least 44 px (WCAG 2.5.8 / README rule 5). */
export const useTap = (compact: number) => (((useTheme() as any).mes?.densityName as string | undefined) === 'touch' ? 44 : compact);
export const POPUP_RADIUS = 2; // x theme.shape.borderRadius
export const SCROLL_SX = { scrollbarWidth: 'thin', '&::-webkit-scrollbar': { width: 8, height: 8 }, '&::-webkit-scrollbar-thumb': { borderRadius: 4, backgroundColor: 'action.disabled' }, '&::-webkit-scrollbar-track': { background: 'transparent' } } as const;
/** Paper of a popover whose content scrolls INSIDE it (the paper clips, the inner box scrolls), so the corners stay round on every side. */
export const POPUP_PAPER_SX = { borderRadius: POPUP_RADIUS, overflow: 'hidden', display: 'flex', flexDirection: 'column' } as const;

/* ------------------------------------------------------------------ icons */
const Ico = (d: string) => (p: any) => (<SvgIcon {...p}><path d={d} /></SvgIcon>);
export const FunnelIcon = Ico('M4.25 5.61C6.27 8.2 10 13 10 13v6c0 .55.45 1 1 1h2c.55 0 1-.45 1-1v-6s3.72-4.8 5.74-7.39A.998.998 0 0 0 18.95 4H5.04c-.83 0-1.3.95-.79 1.61z');
export const MoreIcon = Ico('M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z');
export const GroupIcon = Ico('M3 3h18v4H3V3zm0 7h12v4H3v-4zm0 7h6v4H3v-4z');
export const DragIcon = Ico('M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z');
export const ChevronIcon = Ico('M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z');
const FirstIcon = Ico('M18.41 16.59 13.82 12l4.59-4.59L17 6l-6 6 6 6zM6 6h2v12H6z');
const PrevIcon = Ico('M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z');
const NextIcon = Ico('M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z');
const LastIcon = Ico('M5.59 7.41 10.18 12l-4.59 4.59L7 18l6-6-6-6zM16 6h2v12h-2z');

/* ------------------------------------------------------------------ context menu */
export type MenuEntry = { label: string; onClick?: () => void; disabled?: boolean; divider?: boolean; sub?: MenuEntry[]; note?: string };
export function ContextMenu({ at, onClose, entries, header }: { at: { x: number; y: number } | null; onClose: () => void; entries: MenuEntry[]; header?: ReactNode }) {
  const tapH = useTap(28);
  const [sub, setSub] = useState<{ el: HTMLElement; items: MenuEntry[] } | null>(null);
  useEffect(() => { if (!at) setSub(null); }, [at]);
  return (
    <>
      <Menu open={!!at} onClose={onClose} anchorReference="anchorPosition" anchorPosition={at ? { top: at.y, left: at.x } : undefined} slotProps={{ paper: { sx: { borderRadius: POPUP_RADIUS, minWidth: 220, maxWidth: 340, ...SCROLL_SX } } as any }} MenuListProps={{ dense: true }} onContextMenu={(e: any) => { e.preventDefault(); onClose(); }}>
        {header ? <Box sx={{ px: 2, py: 0.75, fontSize: 12, color: 'text.secondary', borderBottom: 1, borderColor: 'divider', lineHeight: 1.5 }}>{header}</Box> : null}
        {entries.map((e, i) => e.divider ? <Divider key={i} /> : (
          <MenuItem key={i} disabled={e.disabled} sx={{ fontSize: 13, minHeight: tapH }} onClick={(ev) => { if (e.sub) setSub({ el: ev.currentTarget, items: e.sub }); else { onClose(); e.onClick?.(); } }}>
            <ListItemText primaryTypographyProps={{ fontSize: 13 }} primary={e.label} secondary={e.note} />
            {e.sub ? <ChevronIcon fontSize="small" /> : null}
          </MenuItem>
        ))}
      </Menu>
      <Menu open={!!sub} anchorEl={sub?.el} onClose={() => setSub(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { borderRadius: POPUP_RADIUS, ...SCROLL_SX } } as any }} MenuListProps={{ dense: true }}>
        {(sub?.items ?? []).map((e, i) => (<MenuItem key={i} sx={{ fontSize: 13, minHeight: tapH }} onClick={() => { setSub(null); onClose(); e.onClick?.(); }}>{e.label}</MenuItem>))}
      </Menu>
    </>
  );
}

/* ------------------------------------------------------------------ pager bar */
export const PAGE_SIZES = [25, 50, 100, 250, 500, 1000, 0] as const; // 0 = all loaded rows

export type PagerProps = {
  /** merged over the bar's own styles */ sx?: SxProps<Theme>;
  from: number; to: number; count: number; unfiltered: number; serverTotal?: number;
  page: number; pages: number; pageSize: number;
  onPage: (n: number) => void; onPageSize: (n: number) => void;
  hasMore?: boolean; loading?: boolean; onFetchMore?: () => void; onFetchAll?: () => void;
  noun: [string, string]; note?: ReactNode; extra?: ReactNode; toast?: string; sizeLocked?: boolean;
  selInfo?: string; reset?: { dirty: boolean; onReset: () => void };
  tools: ReactNode;
  /** Narrow container: only the essentials (count, selection info, fetch more, options). */
  compact?: boolean;
};
export function PagerBar(p: PagerProps) {
  const tapH = useTap(24);
  const { t, direction } = useTableServices() as { t: any; direction?: string };
  const rtl = direction === 'rtl' || (!direction && typeof document !== 'undefined' && document.documentElement.dir === 'rtl');
  const nf = (n: number) => Math.round(n).toLocaleString('en-US');
  const filtered = p.count !== p.unfiltered;
  const btn = { p: tapH > 24 ? '10px' : '2px' } as const;
  const sel = { height: tapH, fontSize: 13, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: 'background.default', color: 'text.primary' } as const;
  return (
    <Box data-dt-footer="" data-dt-pager="" sx={[{ flex: 'none', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, minHeight: tapH > 24 ? 56 : 34, px: 1, py: 0.25, borderTop: 1, borderColor: 'divider' }, ...(Array.isArray(p.sx) ? p.sx as any[] : p.sx ? [p.sx] : [])] as SxProps<Theme>}>
      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {p.count ? t('rangeOf', { from: nf(p.from), to: nf(p.to), count: nf(p.count) }) : `0 ${p.noun[1]}`}
        {filtered ? ' ' + t('filteredFrom', { n: nf(p.unfiltered) }) : ' ' + t('loaded')}
        {p.hasMore ? (p.serverTotal && p.serverTotal > p.unfiltered ? ` · ${nf(p.serverTotal)} on the server` : ' · more on the server') : ''}
      </Typography>
      {p.note && !p.compact ? <Typography variant="caption" color="text.secondary" noWrap sx={{ minWidth: 0 }}>· {p.note}</Typography> : null}
      {p.toast ? <Typography variant="caption" color="primary" role="status" sx={{ whiteSpace: 'nowrap' }}>{p.toast}</Typography> : null}
      <Box sx={{ flex: 1 }} />
      {p.selInfo ? <Typography variant="caption" data-dt-selinfo="" sx={{ px: 0.75, py: '1px', borderRadius: 1, bgcolor: 'action.selected', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{p.selInfo}</Typography> : null}
      {p.extra}
      {p.hasMore && (p.onFetchMore || p.onFetchAll) ? (
        <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
          {p.onFetchMore ? <Button size="small" variant="outlined" onClick={p.onFetchMore} disabled={p.loading} sx={{ py: 0, minHeight: tapH, fontSize: 12, whiteSpace: 'nowrap' }}>{p.loading ? 'Fetching…' : 'Fetch more'}</Button> : null}
          {p.onFetchAll ? <Button size="small" onClick={p.onFetchAll} disabled={p.loading} sx={{ py: 0, minHeight: tapH, fontSize: 12, whiteSpace: 'nowrap' }}>Fetch all</Button> : null}
        </Box>
      ) : null}
      {p.compact ? null : <Box component="label" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 12, color: 'text.secondary' }}>
        {t('rowsPerPage')}
        <Box component="select" aria-label="Rows per page" value={p.pageSize} onChange={(e: any) => p.onPageSize(Number(e.target.value))} disabled={p.sizeLocked} title={p.sizeLocked ? 'Grouped tables show every group; clear the grouping to page' : undefined} sx={sel}>
          {PAGE_SIZES.map((n) => (<option key={n} value={n}>{n ? n : t('all')}</option>))}
        </Box>
      </Box>}
      {p.pageSize ? (
        <Box data-dt-pagenav="" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, '& .MuiSvgIcon-root': { transform: rtl ? 'scaleX(-1)' : 'none' } }}>
          {p.compact ? null : <IconButton size="small" sx={btn} aria-label={t('firstPage')} disabled={p.page <= 0} onClick={() => p.onPage(0)}><FirstIcon fontSize="small" /></IconButton>}
          <IconButton size="small" sx={btn} aria-label={t('previousPage')} disabled={p.page <= 0} onClick={() => p.onPage(p.page - 1)}><PrevIcon fontSize="small" /></IconButton>
          <Typography variant="caption" sx={{ minWidth: 70, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{t('pageOf', { page: nf(p.page + 1), pages: nf(Math.max(1, p.pages)) })}</Typography>
          <IconButton size="small" sx={btn} aria-label={t('nextPage')} disabled={p.page >= p.pages - 1} onClick={() => p.onPage(p.page + 1)}><NextIcon fontSize="small" /></IconButton>
          <IconButton size="small" sx={btn} aria-label={t('lastPage')} disabled={p.page >= p.pages - 1} onClick={() => p.onPage(p.pages - 1)}><LastIcon fontSize="small" /></IconButton>
        </Box>
      ) : null}
      {p.reset ? <Button size="small" data-dt-reset="" disabled={!p.reset.dirty} onClick={p.reset.onReset} title="Remove every filter, sort, grouping and hidden column; back to the page's own view" sx={{ py: 0, minHeight: tapH, fontSize: 12, whiteSpace: 'nowrap' }}>{t('resetView')}</Button> : null}
      {p.tools}
    </Box>
  );
}

/** The heading's menu button (a funnel). A blue "i" badge inside the same button says the menu also explains the field. Fixed size: it never moves the heading. */
export function HeadIconButton({ label, active, info, onClick, children }: { label: string; active?: boolean; info?: boolean; onClick: (e: any) => void; children: ReactNode }) {
  const tap = useTap(24);
  /* the menu button is reached from the keyboard with Alt+Down on the heading (see DenseTable), so it is not a separate tab stop */
  return (
    <Tooltip title={label} enterDelay={400}>
      <IconButton size="small" aria-label={label} aria-haspopup="menu" tabIndex={-1} onClick={onClick} sx={{ p: 0, width: tap, height: tap, flex: 'none', position: 'relative', color: active ? 'primary.main' : 'text.disabled', opacity: active ? 1 : 0.75, '&:hover': { opacity: 1, color: active ? 'primary.main' : 'text.secondary' } }}>
        {children}
        {info ? <InfoDot badge /> : null}
      </IconButton>
    </Tooltip>
  );
}

/** The small round "i" (solid blue so it reads on any header). badge = tucked into the corner of the funnel button. */
export function InfoDot({ badge }: { badge?: boolean }) {
  return (
    <Box component="span" aria-hidden="true" data-dt-i="" sx={{ flex: 'none', width: 11, height: 11, borderRadius: '50%', fontSize: 8, lineHeight: '11px', fontWeight: 800, textAlign: 'center', fontStyle: 'normal', color: 'info.contrastText', bgcolor: 'info.main', ...(badge ? { position: 'absolute', right: 0, bottom: 1 } : { mt: '2px' }) }}>
      i
    </Box>
  );
}

/* ------------------------------------------------------------------ density */
export type Density = 'dense' | 'standard' | 'touch' | 'large';
/** dense = the standard table; standard = roomier; large = shop floor (big type, big targets). */
export const DENSITIES: Record<Density, { label: string; row: number; head: number; font: number }> = {
  dense: { label: 'Dense', row: 32, head: 32, font: 13.71 }, // the platform's system menu size: 0.857rem (13.71 px at a 16 px root)
  standard: { label: 'Standard', row: 44, head: 40, font: 15 },
  /** the kit's touch density: every row and heading is at least a 48 px target */
  touch: { label: 'Touch', row: 48, head: 48, font: 16 },
  large: { label: 'Large (shop floor)', row: 60, head: 48, font: 18 },
};

/* ------------------------------------------------------------------ the table's function list (shown from the page's ? button and the table menu) */
export const FEATURES: Record<string, [string, string]> = {
  keys: ['Keyboard', 'Tab enters the grid. Arrows move between cells, Home / End / Ctrl+Home / Ctrl+End / PageUp / PageDown jump, Space selects the row, Enter edits (or opens the row), F2 edits, Esc clears the selection, Ctrl+A selects all rows, Shift+arrows extend a cell range, Ctrl+C copies it, Ctrl+V pastes into editable cells. ArrowUp from the first row moves to the headings.'],
  headkeys: ['Heading keys', 'Left / Right move between headings, Enter sorts (Shift+Enter adds a sort), Alt+Down opens the column menu, Alt+Left / Alt+Right move the column, Shift+Left / Shift+Right resize it, ArrowDown returns to the rows.'],
  resize: ['Resize a column', 'Drag the bar at the right edge of its heading (or Shift+Left / Right on the heading). Double-click to fit it to its contents.'],
  reorder: ['Move and pin columns', 'Drag a heading onto another heading, use Alt+Left / Right, or the column menu: Move left / right, Pin left / right. Pinned columns stay put while the table scrolls sideways.'],
  menu: ['Filter, sort, group', 'Click the funnel on a heading (or right-click it, or press Alt+Down on it). A blue “i” on the funnel means the menu also explains the field.'],
  quick: ['Quick filter', 'The search box above the table keeps rows where every word appears in any column.'],
  multisort: ['Sort by several columns', 'The Sort chips above the table show the order (click a chip to flip it, × removes it). Shift-click another heading, or use “Then by this column” in the column menu. A plain click starts over.'],
  group: ['Group rows', 'Drag a heading onto the bar above the table, or use Group by in the column menu. Group headings show the totals of the columns that have one.'],
  tree: ['Tree rows', 'Use the arrow at the start of the first column, Right / Left on the first cell, or Alt+Right / Left. Filtering keeps the parents of every match.'],
  detail: ['Detail rows', 'The arrow at the start of a row (or Alt+Right / Left) opens its detail underneath.'],
  filters: ['Column filters', 'They apply to the loaded rows only and are cleared by a new search or a page refresh, not by reloading the same data.'],
  select: ['Select and copy cells', 'Drag across cells (Shift-click extends), then Ctrl+C. Pastes into Excel.'],
  stats: ['Selection totals', 'Select cells or a whole column (column menu > Select column): numbers show count, sum, average, min and max; other values show the count.'],
  context: ['Right-click a cell', 'Copy the cell, row or selection, show only this value, group by the column, export.'],
  export: ['Export the table', 'Right-click or ⋮ > Export table: CSV, Excel, JSON, PDF or Print: exactly the rows and columns on screen.'],
  columns: ['Columns', '⋮ > Columns: show, hide, reorder and pin columns.'],
  audit: ['Created / updated', '⋮ > Created / updated columns shows when and by whom each row was created and last changed; right-click a cell to see it for one row.'],
  json: ['JSON columns', 'Columns that hold JSON show it as readable “key: value” lines; the column menu switches a column between readable lines and the JSON text.'],
  views: ['Saved views', '⋮ > Views: save the current columns, sort and grouping under a name and switch between them. The last layout is remembered on this device.'],
  density: ['Density', '⋮ > Density: dense, standard, touch or large type and rows.'],
  paging: ['Paging', 'Pick the rows per page (All scrolls every row); Fetch more or Fetch all loads more records from the server.'],
  edit: ['Edit in place', 'Double-click an editable cell (or press Enter / F2): Enter saves, Esc cancels. Pasting text fills editable cells.'],
  actions: ['Row actions', 'Buttons at the end of a row, and the ⋮ at its end or the right-click menu for the rest.'],
  bulk: ['Bulk actions', 'Tick rows (Shift-click ticks a range), then use the bar above the table.'],
  totals: ['Totals and summaries', 'Columns with a total show it in the footer row and on each group heading.'],
  rules: ['Colors', 'Colored cells follow this page’s rules (late, blocked, below minimum…).'],
  live: ['Live', 'A Live dot means the table follows changes in the data; a Refresh bar appears when changes arrive. Your sort, grouping and filters stay.'],
  liveAuto: ['Live (automatic)', 'The table refreshes by itself when the data changes; your sort, grouping and filters stay.'],
  data: ['Import / Export data', 'Buttons in the footer connect to the platform import and export.'],
  reset: ['Reset view', 'The footer button removes every filter, sort, grouping and hidden column.'],
  fixed: ['Fixed order', 'This table is shown in a fixed order for the floor.'],
};
export const FEATURE_ORDER = ['keys', 'headkeys', 'resize', 'reorder', 'menu', 'quick', 'multisort', 'group', 'tree', 'detail', 'filters', 'select', 'stats', 'context', 'export', 'columns', 'audit', 'json', 'views', 'density', 'paging', 'edit', 'actions', 'bulk', 'totals', 'rules', 'live', 'liveAuto', 'data', 'reset', 'fixed'];
/** The function list of the tables that are actually on the page: only the features each table enables. */
export function TableHelp({ keys, dense }: { keys?: string[]; dense?: boolean }) {
  const want = keys ?? FEATURE_ORDER;
  const list = FEATURE_ORDER.filter((k) => want.includes(k) && FEATURES[k]);
  if (!list.length) return null;
  return (
    <Box data-dt-help="" sx={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 1.5, rowGap: dense ? 0.25 : 0.5, fontSize: 12 }}>
      {list.map((k) => (
        <Box key={k} sx={{ display: 'contents' }}>
          <Box sx={{ fontWeight: 600 }}>{FEATURES[k][0]}</Box>
          <Box sx={{ color: 'text.secondary' }}>{FEATURES[k][1]}</Box>
        </Box>
      ))}
    </Box>
  );
}

/* ------------------------------------------------------------------ conditional formatting (one standard for every table) */
export type ToneName = 'error' | 'warning' | 'info' | 'success';
/** A column rule: the first matching rule colours the cell. as: 'fill' (tinted cell, default), 'text' (coloured bold text), 'chip' (a small chip). */
export type CellRule<R> = { when: (value: CellValue, row: R) => boolean; tone: ToneName; as?: 'fill' | 'text' | 'chip' };
export const when = {
  eq: (x: unknown) => (v: CellValue) => v === x,
  ne: (x: unknown) => (v: CellValue) => v !== x,
  gt: (n: number) => (v: CellValue) => typeof v === 'number' && v > n,
  ge: (n: number) => (v: CellValue) => typeof v === 'number' && v >= n,
  lt: (n: number) => (v: CellValue) => typeof v === 'number' && v < n,
  le: (n: number) => (v: CellValue) => typeof v === 'number' && v <= n,
  between: (a: number, b: number) => (v: CellValue) => typeof v === 'number' && v >= a && v <= b,
  oneOf: (list: unknown[]) => (v: CellValue) => list.includes(v),
  contains: (t: string) => (v: CellValue) => !isBlank(v) && String(v).toLowerCase().includes(t.toLowerCase()),
  empty: () => (v: CellValue) => isBlank(v),
  /** a date / ISO string earlier than now (overdue) */
  past: () => (v: CellValue) => { if (isBlank(v)) return false; const t = v instanceof Date ? v.getTime() : Date.parse(String(v)); return Number.isFinite(t) && t < Date.now(); },
};
export function matchRule<R>(rules: CellRule<R>[] | undefined, value: CellValue, row: R): CellRule<R> | null {
  if (!rules) return null;
  for (const r of rules) { try { if (r.when(value, row)) return r; } catch { /* a bad rule never breaks the table */ } }
  return null;
}
export type RowAction<R> = { label: string; onClick: (row: R) => void | Promise<void>; /** a button in the row (up to 2 fit); the rest go in the row menu */ inline?: boolean; disabled?: boolean; hidden?: boolean; tone?: ToneName; /** asks first */ confirm?: string };
export type BulkAction<R> = { label: string; onRun: (rows: R[]) => void | Promise<void>; confirm?: string | ((count: number) => string); tone?: ToneName; disabled?: boolean };

export function ConfirmDialog({ open, message, label, tone, onOk, onCancel }: { open: boolean; message: string; label: string; tone?: ToneName; onOk: () => void; onCancel: () => void }) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: POPUP_RADIUS } }}>
      <DialogTitle sx={{ fontSize: 16 }}>{label}</DialogTitle>
      <DialogContent><Typography variant="body2">{message}</Typography></DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" color={tone === 'error' ? 'error' : tone === 'warning' ? 'warning' : 'primary'} autoFocus onClick={onOk}>{label}</Button>
      </DialogActions>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ inline cell editor */
export type EditorKind = 'text' | 'multiline' | 'number' | 'select' | 'date' | 'datetime' | 'time' | 'color' | 'boolean';
function MultilineEditor({ value, onCommit, onCancel }: { value: string; onCommit: (v: unknown) => void; onCancel: () => void }) {
  const [v, setV] = useState(value);
  const holder = useRef<HTMLSpanElement | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  useEffect(() => { setAnchor(holder.current?.parentElement ?? null); }, []);
  const w = Math.max(320, Math.min(560, (anchor?.getBoundingClientRect().width ?? 0) + 40));
  const save = () => (v === value ? onCancel() : onCommit(v));
  return (
    <>
      <span ref={holder} style={{ opacity: 0.5 }}>{value}</span>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={save}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { p: 1, width: w, borderRadius: 1 } } as any }}
        disableRestoreFocus
      >
        <TextField
          autoFocus
          multiline
          minRows={3}
          maxRows={12}
          fullWidth
          size="small"
          value={v}
          onChange={(e) => setV(e.target.value)}
          onFocus={(e) => { const el = e.target as HTMLTextAreaElement; try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* ignore */ } }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } e.stopPropagation(); }}
          inputProps={{ 'aria-label': 'Edit value' }}
        />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>Ctrl+Enter saves · Esc cancels</Typography>
          <Button size="small" onClick={onCancel}>Cancel</Button>
          <Button size="small" variant="contained" onClick={save}>Save</Button>
        </Box>
      </Popover>
    </>
  );
}

export function CellEditor({ kind, value, options, allowBlank = true, onCommit, onCancel, initial, onKeyCommit }: { kind: EditorKind; value: unknown; options?: { value: string; label: string }[]; allowBlank?: boolean; onCommit: (v: unknown) => void; onCancel: () => void; /** Typing a printable key on a cell opens the editor with that text (caret at the end). */ initial?: string; /** Called just before a Tab / Enter commit, so the table can move to the next editable cell afterwards. */ onKeyCommit?: (key: 'Tab' | 'Enter', shift: boolean) => void }) {
  const sv = useTableServices();
  /* a number is edited as text in the tenant's locale (decimal mark, grouping), never the browser's native number box */
  const toLocal = (x: unknown) => { const t = x instanceof Date ? x : new Date(String(x)); if (Number.isNaN(t.getTime())) return String(x ?? '').slice(0, 16); const p = (n: number) => String(n).padStart(2, '0'); return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`; };
  const start = value === null || value === undefined ? '' : kind === 'datetime' ? toLocal(value) : value instanceof Date ? value.toISOString().slice(0, 10) : kind === 'number' && typeof value === 'number' ? sv.editNumberText(value) : String(value);
  const [v, setV] = useState(initial ?? start);
  const [bad, setBad] = useState(false);
  const done = useMemo(() => ({ v: false }), []);
  const commit = (x: unknown) => { if (done.v) return; done.v = true; onCommit(x); };
  const cancel = () => { if (done.v) return; done.v = true; onCancel(); };
  /* select: the theme's select (the same outlined Select every form uses), open at once; picking a value saves, Esc / click away cancels */
  if (kind === 'select')
    return (
      <Select
        autoFocus
        defaultOpen
        displayEmpty
        size="small"
        value={v}
        onChange={(e) => { setV(String(e.target.value)); commit(e.target.value); }}
        onClose={() => cancel()}
        inputProps={{ 'aria-label': 'Edit value' }}
        MenuProps={{ slotProps: { paper: { sx: { maxHeight: 320 } } as any } }}
        sx={{ width: '100%', height: '100%', minHeight: 0, fontSize: 'inherit', '& .MuiSelect-select': { py: 0, minHeight: '0 !important', display: 'flex', alignItems: 'center' } }}
      >
        {allowBlank ? <MenuItem value="" sx={{ fontSize: 'inherit' }}>—</MenuItem> : null}
        {(options ?? []).map((o) => (<MenuItem key={o.value} value={o.value} sx={{ fontSize: 'inherit' }}>{o.label}</MenuItem>))}
      </Select>
    );
  /* multiline: a column with wrapped text edits in a small floating editor over the cell (the cell itself is one row tall). Ctrl+Enter or Save saves, Esc cancels, Enter adds a line. */
  if (kind === 'multiline') return <MultilineEditor value={start} onCommit={commit} onCancel={cancel} />;
  /* numbers: blank clears; anything that is not a number in the tenant's locale is refused (Enter keeps the editor open and says what is expected, leaving the box cancels) */
  const tryCommit = (leaving: boolean) => {
    if (kind !== 'number') { if (v === start && leaving) cancel(); else commit(v); return; }
    if (v === start) { cancel(); return; }
    if (v.trim() === '') { commit(''); return; }
    const n = sv.parseNumber(v);
    if (n === null) { if (leaving) cancel(); else setBad(true); return; }
    commit(n);
  };
  /* date / date & time / time / colour: the browser's own picker, opened at once (the proper handler for the type, never typed free text) */
  const pickerRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (kind === 'date' || kind === 'datetime' || kind === 'time' || kind === 'color') { try { (pickerRef.current as any)?.showPicker?.(); } catch { /* needs a user gesture in some browsers; the field is focused anyway */ } } }, [kind]);
  if (kind === 'color') {
    const hex = /^#[0-9a-fA-F]{6}$/.test(v) ? v : '';
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', height: '85%' }}>
        <Box component="input" ref={pickerRef} type="color" autoFocus value={hex || '#000000'} aria-label="Edit color"
          onChange={(e: any) => setV(e.target.value)}
          onBlur={() => (v === start ? cancel() : commit(v))}
          onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); v === start ? cancel() : commit(v); } else if (e.key === 'Escape') { e.preventDefault(); cancel(); } }}
          sx={{ width: 34, height: '100%', p: 0, border: 1, borderColor: 'primary.main', borderRadius: 0.5, bgcolor: 'transparent', cursor: 'pointer' }} />
        <Box component="span" sx={{ fontSize: 'inherit', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{hex || '—'}</Box>
        {allowBlank && (hex || start) ? <Box component="button" type="button" onMouseDown={(e: any) => e.preventDefault()} onClick={() => commit('')} aria-label="Clear color" sx={{ border: 0, bgcolor: 'transparent', color: 'text.secondary', cursor: 'pointer', fontSize: 'inherit', px: 0.5 }}>×</Box> : null}
      </Box>
    );
  }
  return (
    <InputBase
      autoFocus
      inputRef={pickerRef}
      value={v}
      error={bad}
      onChange={(e) => { setV(e.target.value); if (kind === 'number') setBad(e.target.value.trim() !== '' && sv.parseNumber(e.target.value) === null); }}
      onFocus={(e) => { try { const el = e.target as HTMLInputElement; if (initial !== undefined) el.setSelectionRange(el.value.length, el.value.length); else el.select(); } catch { /* date inputs */ } }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onKeyCommit?.('Enter', e.shiftKey); tryCommit(false); } else if (e.key === 'Tab' && onKeyCommit) { e.preventDefault(); onKeyCommit('Tab', e.shiftKey); tryCommit(false); } else if (e.key === 'Escape') { e.preventDefault(); cancel(); } }}
      onBlur={() => tryCommit(true)}
      inputProps={{ type: kind === 'date' ? 'date' : kind === 'datetime' ? 'datetime-local' : kind === 'time' ? 'time' : 'text', inputMode: kind === 'number' ? 'decimal' : undefined, 'aria-label': 'Edit value', 'aria-invalid': bad || undefined, title: bad ? `Enter a number like ${sv.editNumberText(1234.5)}` : undefined }}
      sx={{ width: '100%', height: '85%', fontSize: 'inherit', px: 0.5, border: 1, borderColor: bad ? 'error.main' : 'primary.main', borderRadius: 0.5, bgcolor: 'background.paper', '& input': { p: 0, textAlign: 'inherit' } }}
    />
  );
}

/* ------------------------------------------------------------------ export dialog (never claims a download it cannot confirm) */
