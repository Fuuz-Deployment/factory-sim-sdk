/*
 * tableFrame: the page-level pieces that travelled with qms DenseTable: PageFrame (full-viewport column, only the table scrolls),
 * PageInfo (the screen intro as an info popover), DenseFooter, DenseFilterInput, plus the nested-table style helper.
 * Copied from apps/qms-compliance/_shared/denseTable/DenseTable.tsx and trimmed; colours from the theme.
 */
import { useId, useState, type ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Chip from '@mui/material@5.18.0/Chip';
import IconButton from '@mui/material@5.18.0/IconButton';
import InputBase from '@mui/material@5.18.0/InputBase';
import Popover from '@mui/material@5.18.0/Popover';
import SvgIcon from '@mui/material@5.18.0/SvgIcon';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import Typography from '@mui/material@5.18.0/Typography';
import { alpha, darken, lighten, type SxProps, type Theme } from '@mui/material@5.18.0/styles';
import { POPUP_PAPER_SX, SCROLL_SX, useTap } from './tableMenus';

export const fmtCount = (n: number): string => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '0');
export function countText(shown: number, total: number, noun: [string, string] = ['row', 'rows']): string {
  const word = total === 1 ? noun[0] : noun[1];
  return shown >= total ? `${fmtCount(total)} ${word}` : `${fmtCount(shown)} of ${fmtCount(total)} ${word}`;
}

/** Compact date + time for a table cell ("9/24/26, 10:00 AM" in the browser's locale); keep the long form in the title. '—' for blank or invalid.
 *  From the MES kit's denseTable/virtual.ts (unchanged). */
export function shortDateTime(v: string | number | Date | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

export function cellBorder(theme: Theme): string {
  const c = theme.palette.mode === 'light' ? lighten(alpha(theme.palette.divider, 1), 0.88) : darken(alpha(theme.palette.divider, 1), 0.68);
  return `1px solid ${c}`;
}

/** Dense styling for a small nested MUI <Table size="small"> (detail rows). */
export function denseNestedSx(theme: Theme): Record<string, unknown> {
  return {
    tableLayout: 'auto',
    '& .MuiTableCell-root': { py: 0, px: 1, height: 30, fontSize: 14, lineHeight: '29px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', borderBottom: cellBorder(theme) },
    '& .MuiTableCell-head': { fontWeight: 500, color: 'text.secondary' },
    '& .MuiTypography-root': { fontSize: 'inherit', lineHeight: 'inherit' },
    '& .MuiChip-root': { height: 20, fontSize: 12, '& .MuiChip-label': { px: '6px' } },
  };
}

const InfoGlyph = (p: any) => (<SvgIcon {...p}><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z" /></SvgIcon>);

/** The screen's own intro as a compact affordance: an info button (popover) and an optional caveat chip.
 *  `tableHelp` and `auto` are accepted and ignored, as in the MES PageInfo (the table help lives in each table's ⋮ menu). */
export function PageInfo({ info, notice, label = 'About this screen' }: { info?: ReactNode; notice?: { label: string; text?: ReactNode }; label?: string; /** ignored (MES compatibility) */ tableHelp?: boolean; /** ignored (MES compatibility) */ auto?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  if (!info && !notice) return null;
  const open = Boolean(anchor);
  return (
    <Box data-page-info="" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, flex: 'none' }}>
      {notice ? <Chip size="small" variant="outlined" color="info" label={notice.label} onClick={(e) => setAnchor(e.currentTarget)} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} /> : null}
      {info ? (
        <Tooltip title={label}>
          <IconButton size="small" aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={(e) => setAnchor(e.currentTarget)}>
            <InfoGlyph fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      <Popover id={id} open={open} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { role: 'dialog', 'aria-label': label, sx: { ...POPUP_PAPER_SX, maxWidth: 440, maxHeight: '80vh' } } as any }}>
        <Box sx={{ p: 1.5, overflowY: 'auto', ...SCROLL_SX }}>
          {info ? <Typography variant="body1">{info}</Typography> : null}
          {notice?.text ? <Typography variant="body2" color="text.secondary" sx={{ mt: info ? 1 : 0 }}>{notice.text}</Typography> : null}
        </Box>
      </Popover>
    </Box>
  );
}

/** The page: height 100vh, never scrolls. `toolbar` and `actions` share one row; `children` (the body) takes the rest. */
export function PageFrame({ header, toolbar, info, notice, actions, children, sx }: { header?: ReactNode; toolbar?: ReactNode; info?: ReactNode; notice?: { label: string; text?: ReactNode }; actions?: ReactNode; children: ReactNode; sx?: SxProps<Theme>; /** ignored (MES compatibility) */ tableHelp?: boolean }) {
  const aside = actions || info || notice ? (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 'none', ml: 'auto', minHeight: 40 }}>
      {actions}
      <PageInfo info={info} notice={notice} />
    </Box>
  ) : null;
  return (
    <Box data-dt-page="" sx={[{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box', bgcolor: 'background.default', color: 'text.primary', p: { xs: 1, md: 1.5 }, gap: 1 }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}>
      {header ? <Box sx={{ flex: 'none' }}>{header}</Box> : null}
      {toolbar || aside ? (
        <Box sx={{ flex: 'none', display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          {toolbar ? <Box sx={{ flex: 1, minWidth: 0 }}>{toolbar}</Box> : null}
          {aside}
        </Box>
      ) : null}
      <Box data-dt-body="" sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{children}</Box>
    </Box>
  );
}

export function DenseFooter({ shown, total, noun = ['row', 'rows'], hasMore, loading, onLoadMore, note, children }: { shown: number; total: number; noun?: [string, string]; hasMore?: boolean; loading?: boolean; onLoadMore?: () => void; note?: ReactNode; children?: ReactNode }) {
  const btnH = useTap(24);
  return (
    <Box data-dt-footer="" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, minHeight: btnH > 24 ? 52 : 30, px: 1, borderTop: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        Showing {fmtCount(shown)} of {fmtCount(total)} {total === 1 ? noun[0] : noun[1]}
      </Typography>
      {note ? <Typography variant="caption" color="text.secondary" noWrap sx={{ minWidth: 0 }}>· {note}</Typography> : null}
      <Box sx={{ flex: 1 }} />
      {children}
      {hasMore && onLoadMore ? <Button size="small" onClick={onLoadMore} disabled={loading} sx={{ py: 0, minHeight: btnH, minWidth: btnH > 24 ? 96 : 64, fontSize: 12, whiteSpace: 'nowrap' }}>{loading ? 'Loading…' : 'Load more'}</Button> : null}
    </Box>
  );
}

/** A compact text input for a filter-row cell. */
export function DenseFilterInput({ value, onChange, placeholder = 'Filter', label }: { value: string; onChange: (v: string) => void; placeholder?: string; label: string }) {
  const h = useTap(24);
  return (
    <InputBase value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputProps={{ 'aria-label': label, spellCheck: false }}
      sx={{ width: '100%', height: h, fontSize: 12, px: 0.75, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.default', '&.Mui-focused': { borderColor: 'primary.main' }, '& input': { p: 0 } }} />
  );
}
