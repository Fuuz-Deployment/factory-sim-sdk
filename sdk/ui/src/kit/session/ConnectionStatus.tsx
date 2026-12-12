/*
 * ConnectionStatus: a small status pill for tablets and terminals that lose Wi-Fi: offline, syncing, changes waiting, sync failed (with Retry).
 * It says nothing while the screen is online and in sync (unless `alwaysShow`). Data in, callbacks out: the screen owns the queue and the sync.
 *
 *   <ConnectionStatus pending={queue.length} syncing={syncing} error={syncError} lastSyncedAt={syncedAt} onRetry={flush} />
 *
 * `online` defaults to the browser's own flag (useOnline), which is optimistic (a captive portal still reads online); pass `probe` to have a real
 * check confirm it: it runs when the browser reports a change and while offline. The component never fetches; the probe is yours.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { connectionStatus } from './sessionLogic';
import type { ConnectionKind } from './sessionLogic';

export interface UseOnlineOptions { /** returns true when the network really works; runs on browser online/offline events and while offline */ probe?: () => Promise<boolean>; probeMs?: number }
export function useOnline(o: UseOnlineOptions = {}): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const probe = useRef(o.probe); probe.current = o.probe;
  const mounted = useRef(true);
  const check = useCallback(async (browserSays: boolean) => {
    if (!browserSays) { if (mounted.current) setOnline(false); return; }
    if (!probe.current) { if (mounted.current) setOnline(true); return; }
    let ok = false; try { ok = await probe.current(); } catch { ok = false; }
    if (mounted.current) setOnline(ok);
  }, []);
  useEffect(() => {
    mounted.current = true;
    const on = () => void check(true); const off = () => void check(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { mounted.current = false; window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [check]);
  useEffect(() => {
    if (online || !probe.current) return;
    const h = setInterval(() => { if (typeof navigator === 'undefined' || navigator.onLine !== false) void check(true); }, Math.max(1000, o.probeMs ?? 15000));
    return () => clearInterval(h);
  }, [online, o.probeMs, check]);
  return online;
}

export interface ConnectionStatusProps extends UseOnlineOptions {
  /** overrides the browser flag */
  online?: boolean;
  pending?: number;
  syncing?: boolean;
  error?: string | null;
  lastSyncedAt?: number | null;
  onRetry?: () => void;
  /** also show the pill while online and in sync */
  alwaysShow?: boolean;
  /** injectable clock (ms) */
  now?: () => number;
}

const tok = (n: string, fb: string) => `var(--mes-${n}, ${fb})`;
const GLYPH: Record<ConnectionKind, string> = { online: '●', offline: '○', syncing: '↻', pending: '◔', error: '✕' };
const TONE: Record<ConnectionKind, string> = { online: 'ok', offline: 'warning', syncing: 'info', pending: 'info', error: 'error' };

export function ConnectionStatus(p: ConnectionStatusProps) {
  const browser = useOnline({ probe: p.probe, probeMs: p.probeMs });
  const online = p.online ?? browser;
  const [, tick] = useState(0);
  useEffect(() => { if (p.lastSyncedAt == null) return; const h = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(h); }, [p.lastSyncedAt]);
  const info = connectionStatus({ online, pending: p.pending, syncing: p.syncing, error: p.error, lastSyncedAt: p.lastSyncedAt }, (p.now ?? Date.now)());
  if (info.quiet && !p.alwaysShow) return <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }} />; // keeps the live region mounted so the next change is announced
  const t = TONE[info.kind];
  return (
    <div role="status" aria-live="polite" data-kind={info.kind} title={info.detail} style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '2px 10px', minHeight: 28, borderRadius: 999, fontSize: 13, fontWeight: 600, color: tok(`status-${t}-fg`, 'inherit'), background: tok(`status-${t}-soft`, 'transparent'), border: `1px solid ${tok(`status-${t}-border`, 'currentColor')}` }}>
      <span aria-hidden style={{ display: 'inline-block', animation: info.kind === 'syncing' ? 'fzconn-spin 1s linear infinite' : undefined }}>{GLYPH[info.kind]}</span>
      <span>{info.label}</span>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{info.detail}</span>
      {info.retryable && p.onRetry ? <button type="button" onClick={p.onRetry} style={{ font: 'inherit', fontSize: 12, background: 'none', border: 'none', padding: '0 2px', textDecoration: 'underline', cursor: 'pointer', color: 'inherit' }}>Retry</button> : null}
      <style>{'@keyframes fzconn-spin { to { transform: rotate(360deg); } } @media (prefers-reduced-motion: reduce) { [data-kind="syncing"] > span:first-child { animation: none !important; } }'}</style>
    </div>
  );
}
