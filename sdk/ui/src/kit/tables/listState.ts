/*
 * listState (pure): the screen-state rules of the MES states kit (screens/_shared/states/States.tsx, vendored as denseTable/States.tsx,
 * "@shared ui/table 2026.11.14b" on mesIsa95 2026-11-28): which of the seven states a list shows, whether filters are applied, and the
 * platform log hook. friendlyError is the kit's one copy in forms/formUtils.ts (same rules as States.tsx), re-exported here.
 *
 *   const s = listState({ rows: rows.length, loading, error, settled, filtered });   // 'loading'|'error'|'denied'|'stale'|'empty'|'noMatch'|'ready'
 *
 * The rule that matters: nothing is ever "empty" before a read finished or after a read failed.
 */
import { friendlyError, type ErrorKind, type FriendlyError } from '../forms/formUtils';
export { friendlyError, type ErrorKind, type FriendlyError };

export type ListStateInput = {
  /** rows currently held (kept across a failed refresh) */
  rows: number;
  loading: boolean;
  /** the failed read, as friendlyError returned it; null when the last read worked */
  error: FriendlyError | null;
  /** a read has completed at least once (success or failure), so "no rows" means something */
  settled: boolean;
  /** search text / non-default filters are applied */
  filtered: boolean;
};
export type ListState = 'loading' | 'error' | 'denied' | 'stale' | 'empty' | 'noMatch' | 'ready';

/**
 *   no rows, not settled (first read in flight, or not started)        loading
 *   no rows, read failed, denied                                       denied
 *   no rows, read failed                                               error      (Retry; NOT the empty state)
 *   rows kept, read failed                                             stale      (the rows stay usable, a banner says the data is old)
 *   no rows, read ok, filters applied                                  noMatch    (Clear filters)
 *   no rows, read ok                                                   empty      (no records yet)
 */
export function listState(i: ListStateInput): ListState {
  if (i.rows > 0) return i.error ? 'stale' : 'ready';
  if (i.error) return i.error.kind === 'denied' ? 'denied' : 'error';
  if (i.loading || !i.settled) return 'loading';
  return i.filtered ? 'noMatch' : 'empty';
}

/** True when the search text is set or any filter differs from its default. */
export function filtersActive(search: string, filters: Record<string, string> | undefined, defaults: Record<string, string> | undefined): boolean {
  if (String(search ?? '').trim()) return true;
  return Object.entries(filters ?? {}).some(([k, v]) => String(v ?? '') !== String((defaults ?? {})[k] ?? ''));
}

/** Reports the raw text to the platform log (never to the screen): `fuuz.reportError` when the sandbox provides it. Safe outside the sandbox. */
export function reportRaw(fe: FriendlyError, where: string): void {
  try {
    const f: any = (globalThis as any).fuuz;
    if (f && typeof f.reportError === 'function') f.reportError(new Error(`${where}: ${fe.kind}: ${fe.raw}`));
  } catch {
    /* logging must never break the screen */
  }
}
