/*
 * tableStates: the states a table answers, drawn with the theme's .fz-skeleton shimmer (theme/kitTheme.tsx) instead of spinners.
 *   loading   SkeletonRows       rows at the final column layout; aria-busy on the table, a polite status for screen readers
 *   empty     EmptyState         no records yet; names the action when one is offered
 *   no match  NoMatches          the filters hide everything: offers "Clear filters"
 *   error     ErrorState         friendly sentence + Retry; never the raw server text
 *   stale     StaleBanner        rows stay usable, "Showing data from 10:42 (5 min ago). The refresh failed." + Refresh
 * Written for the kit with the same vocabulary as qms denseTable/States.tsx (ageText, clockText, EmptyState, NoMatches, ErrorState, StaleBanner).
 * MES props: called with the MES states kit's props (EmptyState { noun }, NoMatches { noun }, ErrorState { error: FriendlyError }, StaleBanner
 * { loadedAt }) the same components draw the MES blocks of listStates.tsx, so a screen moving from /denseTable/ keeps its states. The kit's own
 * props keep the kit's look.
 */
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import type { ReactNode } from 'react';
import { useTap } from './tableMenus';
import { MesEmptyState, MesErrorState, MesNoMatches, MesStaleBanner, isFriendlyError, type MesEmptyProps, type MesErrorProps, type MesNoMatchesProps, type MesStaleProps } from './listStates';

/** "just now", "42 s ago", "5 min ago", "3 h ago", "2 d ago". */
export function ageText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
/** Local wall-clock "10:42" for a timestamp (ms), "" when unknown. */
export function clockText(at: number | null | undefined): string {
  if (!at) return '';
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
/** A sentence for an error value; never an id or a stack. */
export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (/forbidden|denied|403|not allowed|unauthori[sz]ed/i.test(raw)) return 'You do not have access to this data.';
  if (/network|offline|failed to fetch|timeout|timed out/i.test(raw)) return 'The data could not be reached. Check the connection and try again.';
  return 'The data could not be loaded.';
}

/** Shimmer rows shaped like the final rows. Rendered inside <tbody>, one cell per column. */
export function SkeletonRows({ columns, rows = 10, lead = 0 }: { columns: number; rows?: number; lead?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} data-dt-skeleton="" aria-hidden="true">
          {Array.from({ length: columns + lead }, (_, c) => (
            <td key={c}>{c < lead ? null : <Box className="fz-skeleton" component="span" sx={{ display: 'block', height: 12, width: `${50 + ((r * 7 + c * 13) % 40)}%` }} />}</td>
          ))}
        </tr>
      ))}
    </>
  );
}

type KitEmptyProps = { title?: ReactNode; hint?: ReactNode; action?: ReactNode; noun?: undefined };
export function EmptyState(props: KitEmptyProps | MesEmptyProps) {
  if (props.noun !== undefined) return <MesEmptyState {...(props as MesEmptyProps)} />;
  const { title = 'Nothing here yet', hint, action } = props as KitEmptyProps;
  return (
    <Box data-dt-empty="" sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, py: 1 }}>
      <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{title}</Box>
      {hint ? <Box component="span" sx={{ color: 'text.secondary' }}>{hint}</Box> : null}
      {action}
    </Box>
  );
}

type KitNoMatchesProps = { onClear?: () => void; what?: string; noun?: undefined };
export function NoMatches(props: KitNoMatchesProps | MesNoMatchesProps) {
  const h = useTap(24);
  if (props.noun !== undefined) return <MesNoMatches {...(props as MesNoMatchesProps)} />;
  const { onClear, what = 'filters' } = props as KitNoMatchesProps;
  return (
    <Box component="span" data-dt-nomatch="">
      No rows match the {what}.{' '}
      {onClear ? <Button size="small" onClick={onClear} sx={{ py: 0, minHeight: h, textTransform: 'none' }}>Clear {what}</Button> : null}
    </Box>
  );
}

export function ErrorState(props: { error?: unknown; onRetry?: () => void } | MesErrorProps) {
  const h = useTap(24);
  if (isFriendlyError(props.error)) return <MesErrorState {...(props as MesErrorProps)} />;
  const { error, onRetry } = props;
  return (
    <Box component="span" role="alert" data-dt-error="" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: 'error.main' }}>
      {typeof error === 'object' && error !== null && !(error instanceof Error) ? (error as ReactNode) : errorText(error)}
      {onRetry ? <Button size="small" color="error" variant="outlined" onClick={onRetry} sx={{ py: 0, minHeight: h }}>Retry</Button> : null}
    </Box>
  );
}

/** A refused read or write that names the role needed. One implementation: the MES block in listStates.tsx (same props and wording). */
export { PermissionDenied } from './listStates';

type KitStaleProps = { since?: number; message?: ReactNode; onRefresh?: () => void; now?: number };
export function StaleBanner(props: KitStaleProps | MesStaleProps) {
  const h = useTap(22);
  if ('loadedAt' in props) return <MesStaleBanner {...(props as MesStaleProps)} />;
  const { since, message, onRefresh, now = Date.now() } = props as KitStaleProps;
  return (
    <Box role="status" data-dt-stale="" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1, px: 1, minHeight: h + 6, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider', color: 'text.primary', fontSize: 13 }}>
      <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'warning.main', flex: 'none' }} aria-hidden="true" />
      <span>{message ?? (since ? `Showing data from ${clockText(since)} (${ageText(now - since)}). The refresh failed.` : 'Showing the last data that loaded. The refresh failed.')}</span>
      {onRefresh ? <Button size="small" onClick={onRefresh} sx={{ py: 0, minHeight: h, textTransform: 'none' }}>Refresh</Button> : null}
    </Box>
  );
}
