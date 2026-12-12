/*
 * listStates: the views of the MES states kit (screens/_shared/states/States.tsx, vendored as denseTable/States.tsx, "@shared ui/table
 * 2026.11.14b" on mesIsa95 2026-11-28), the seven states every list / detail screen answers:
 *
 *   loading        LoadingSkeleton   rows at the final layout, never a bare spinner
 *   empty          EmptyState        { noun, why, createLabel, onCreate }
 *   no matches     NoMatches         { noun, term, onClear }
 *   failed read    ErrorState        { error: FriendlyError, what, onRetry, retrying }
 *   stale          StaleBanner       { loadedAt, onRefresh, refreshing }
 *   denied         PermissionDenied  { what, role, write, onRetry }
 *   pending write  PendingButton     forms/PendingButton.tsx (the kit's copy of the same button), re-exported
 *
 * The kit's table states (tableStates.tsx) keep their own, smaller look and props; called with the MES props (noun, a FriendlyError, loadedAt)
 * the SAME exported components draw these MES blocks, so a screen moving from /denseTable/ changes only its import path. Pure rules
 * (listState, filtersActive, friendlyError, reportRaw) are in listState.ts. Look and texts unchanged from the MES file.
 */
import { useEffect, useState, type ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Skeleton from '@mui/material@5.18.0/Skeleton';
import SvgIcon from '@mui/material@5.18.0/SvgIcon';
import Typography from '@mui/material@5.18.0/Typography';
import { alpha, useTheme } from '@mui/material@5.18.0/styles';
import type { FriendlyError } from './listState';
export { PendingButton } from '../forms/PendingButton';

type BlockTone = 'error' | 'warning' | 'info' | 'neutral';

/** "just now", "42 s ago", "5 min ago", "3 h ago", "2 d ago" (same as tableStates.ageText). */
function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
function clock(at: number | null | undefined): string {
  if (!at) return '';
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const Icon = ({ tone }: { tone: BlockTone }) => (
  <SvgIcon fontSize="small" aria-hidden="true" sx={{ flex: 'none', mt: '1px' }}>
    {tone === 'error' ? (
      <path d="M12 2 1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z" />
    ) : tone === 'warning' ? (
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
    ) : tone === 'info' ? (
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
    ) : (
      <path d="M20 6h-8l-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zm0 12H4V8h16v10z" />
    )}
  </SvgIcon>
);

/** One bordered block for every message state; body text keeps text.primary, only the icon and the left rule carry the tone. */
function Block({ tone, role, testId, children, compact }: { tone: BlockTone; role: 'alert' | 'status'; testId: string; children: ReactNode; compact?: boolean }) {
  const theme = useTheme();
  const dark = theme.palette.mode === 'dark';
  /* the MES status tokens when the theme provides them (theme.mes.status: fg / soft / border / graphic), else the MUI palette */
  const st = (theme as any).mes?.status?.[tone];
  const pal = tone === 'neutral' ? null : (theme.palette as any)[tone];
  const base = st?.graphic ?? st?.fg ?? (pal ? pal[dark ? 'light' : 'dark'] : theme.palette.text.secondary);
  const rule = st?.border ?? (pal ? pal.main : theme.palette.divider);
  const tint = st?.soft ?? (pal ? alpha(pal.main, dark ? 0.16 : 0.08) : 'transparent');
  return (
    <Box
      role={role}
      data-state={testId}
      sx={{
        display: 'flex', gap: 1.5, alignItems: 'flex-start', textAlign: 'left', ...(compact ? {} : { maxWidth: 560, mx: 'auto' }),
        px: 2, py: compact ? 1 : 1.5, borderRadius: '4px', border: '1px solid', borderColor: theme.palette.divider, borderLeft: `4px solid ${rule}`,
        bgcolor: tint, color: 'text.primary',
        '& svg': { color: base },
      }}
    >
      <Icon tone={tone} />
      <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
    </Box>
  );
}

const Title = ({ children }: { children: ReactNode }) => (<Typography component="p" sx={{ m: 0, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>{children}</Typography>);
const Why = ({ children }: { children: ReactNode }) => (<Typography component="p" sx={{ m: 0, mt: 0.25, fontSize: 13, lineHeight: 1.45 }}>{children}</Typography>);

/** Rows at the final layout (no bare spinner). Announces itself politely. */
export function LoadingSkeleton({ rows = 8, rowHeight = 32, label = 'Loading' }: { rows?: number; rowHeight?: number; label?: string }) {
  return (
    <Box role="status" aria-busy="true" aria-live="polite" data-state="loading" sx={{ display: 'flex', flexDirection: 'column', gap: '2px', p: 0.5 }}>
      <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', pb: 0.5 }}>{label}…</Typography>
      {Array.from({ length: rows }, (_, i) => (<Skeleton key={i} variant="rectangular" animation="wave" height={rowHeight} sx={{ opacity: 1 - i * 0.07 }} />))}
    </Box>
  );
}

export type MesEmptyProps = { noun: string; why?: string; createLabel?: string; onCreate?: () => void };
/** No records yet. `onCreate` only when the user may create (then it is the primary action). */
export function MesEmptyState({ noun, why, createLabel, onCreate }: MesEmptyProps) {
  return (
    <Block tone="neutral" role="status" testId="empty">
      <Title>No {noun} yet</Title>
      <Why>{why || (onCreate ? 'Nothing has been created here so far.' : 'Nothing has been created here so far, and your access does not include creating it.')}</Why>
      {onCreate ? <Button variant="contained" size="small" onClick={onCreate} sx={{ mt: 1 }}>{createLabel || `Add ${noun}`}</Button> : null}
    </Block>
  );
}

export type MesNoMatchesProps = { noun: string; term?: string; onClear: () => void };
/** The filters hide everything: says what is applied and clears it. */
export function MesNoMatches({ noun, term, onClear }: MesNoMatchesProps) {
  const t = String(term ?? '').trim();
  return (
    <Block tone="info" role="status" testId="noMatch">
      <Title>{t ? `No ${noun} match “${t}”` : `No ${noun} match the filters`}</Title>
      <Why>Records exist, but none fit what is applied.</Why>
      <Button variant="outlined" color="inherit" size="small" onClick={onClear} sx={{ mt: 1, borderColor: 'text.secondary' }}>Clear filters</Button>
    </Block>
  );
}

export type MesErrorProps = { error: FriendlyError; what?: string; onRetry?: () => void; retrying?: boolean };
/** A failed read with nothing to show: a friendly sentence and Retry. Never the server's text. */
export function MesErrorState({ error, what = 'data', onRetry, retrying }: MesErrorProps) {
  return (
    <Block tone="error" role="alert" testId="error">
      <Title>Could not load {what}</Title>
      <Why>{error.message}</Why>
      {onRetry ? <Button variant="contained" size="small" onClick={onRetry} disabled={retrying} sx={{ mt: 1 }}>{retrying ? 'Retrying…' : 'Retry'}</Button> : null}
    </Block>
  );
}

export type MesStaleProps = { loadedAt: number | null; onRefresh?: () => void; refreshing?: boolean; now?: number };
/** Above data that stays usable: when it was loaded and a refresh button (re-renders every 15 s so the age stays true). */
export function MesStaleBanner({ loadedAt, onRefresh, refreshing, now }: MesStaleProps) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(id); }, []);
  const c = clock(loadedAt);
  const a = loadedAt ? age((now ?? Date.now()) - loadedAt) : '';
  return (
    <Block tone="warning" role="status" testId="stale" compact>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography component="p" sx={{ m: 0, flex: 1, minWidth: 220, fontSize: 13, lineHeight: 1.45 }}>
          <strong>{c ? `Showing data from ${c} (${a}).` : 'Showing earlier data.'}</strong> The refresh failed, so this may be out of date.
        </Typography>
        {onRefresh ? <Button variant="outlined" color="inherit" size="small" onClick={onRefresh} disabled={refreshing} sx={{ borderColor: 'text.secondary' }}>{refreshing ? 'Refreshing…' : 'Refresh'}</Button> : null}
      </Box>
    </Block>
  );
}

/** Names the role that is needed (when the screen knows it). `write` = a change was refused (the draft is kept). */
export function PermissionDenied({ what, role, write, onRetry }: { what: string; role?: string; write?: boolean; onRetry?: () => void }) {
  return (
    <Block tone="error" role="alert" testId="denied">
      <Title>{write ? 'Not allowed to change this' : 'Not allowed to view this'}</Title>
      <Why>
        {write ? `Changing ${what} needs ` : `Viewing ${what} needs `}
        {role ? <>a policy that grants <strong>{role}</strong> access.</> : 'a policy your administrator can grant.'}
        {write ? ' Your changes are kept here.' : ''}
      </Why>
      {onRetry ? <Button variant="outlined" color="inherit" size="small" onClick={onRetry} sx={{ mt: 1, borderColor: 'text.secondary' }}>Check again</Button> : null}
    </Block>
  );
}

/** A FriendlyError (kind + message), as friendlyError returns it; not a React element. */
export const isFriendlyError = (e: unknown): e is FriendlyError => !!e && typeof e === 'object' && typeof (e as any).kind === 'string' && typeof (e as any).message === 'string' && !(e as any).$$typeof;
