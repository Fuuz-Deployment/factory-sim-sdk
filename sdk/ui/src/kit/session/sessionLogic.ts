/* Pure logic for the session components: the idle-timeout state machine and the connection / sync status. No React, no imports.
   Everything is computed from timestamps, never from counted timer ticks, so a laptop that slept or a background tab whose timers were
   throttled lands in the right state the moment it wakes. This is a client-side convenience: the server must expire sessions itself. */

export type IdlePhase = 'active' | 'warning' | 'expired';
export interface IdleConfig {
  /** inactivity before the warning opens */
  idleMs: number;
  /** how long the warning stays before the session expires */
  warnMs: number;
  /** activity during the warning closes it (default false: only an explicit "stay signed in" does) */
  dismissOnActivity?: boolean;
}
export interface IdleState extends IdleConfig {
  phase: IdlePhase;
  /** time of the last activity or extension */
  lastActivityAt: number;
  /** when the warning opened (phase warning) */
  warnedAt: number | null;
  /** why the session expired */
  reason: 'idle' | 'manual' | 'other-tab' | null;
}
export type IdleEvent =
  | { type: 'activity'; at: number }
  | { type: 'tick'; at: number }
  | { type: 'extend'; at: number }
  | { type: 'expire'; at: number; reason?: 'manual' | 'other-tab' }
  | { type: 'reset'; at: number };

export function initialIdleState(cfg: IdleConfig, now: number): IdleState {
  return { ...cfg, idleMs: Math.max(1, cfg.idleMs), warnMs: Math.max(1, cfg.warnMs), phase: 'active', lastActivityAt: now, warnedAt: null, reason: null };
}

export function idleReducer(s: IdleState, e: IdleEvent): IdleState {
  switch (e.type) {
    case 'reset': return { ...s, phase: 'active', lastActivityAt: e.at, warnedAt: null, reason: null };
    case 'expire': return s.phase === 'expired' ? s : { ...s, phase: 'expired', reason: e.reason ?? 'manual' };
    case 'extend': return s.phase === 'expired' ? s : { ...s, phase: 'active', lastActivityAt: e.at, warnedAt: null };
    case 'activity':
      if (s.phase === 'expired') return s;
      if (s.phase === 'warning') return s.dismissOnActivity ? { ...s, phase: 'active', lastActivityAt: e.at, warnedAt: null } : s; // an accidental nudge must not cancel the warning
      return e.at > s.lastActivityAt ? { ...s, lastActivityAt: e.at } : s;
    case 'tick': {
      if (s.phase === 'expired') return s;
      const idleDeadline = s.lastActivityAt + s.idleMs;
      const expireAt = (s.warnedAt ?? idleDeadline) + s.warnMs;
      if (e.at >= expireAt && e.at >= idleDeadline) return { ...s, phase: 'expired', reason: 'idle', warnedAt: s.warnedAt ?? idleDeadline }; // slept through both
      if (s.phase === 'active' && e.at >= idleDeadline) return { ...s, phase: 'warning', warnedAt: idleDeadline };
      return s;
    }
  }
}

/** Milliseconds until the next phase change (to the warning while active, to expiry while warning, 0 once expired). */
export function remainingMs(s: IdleState, now: number): number {
  if (s.phase === 'expired') return 0;
  if (s.phase === 'warning') return Math.max(0, (s.warnedAt ?? now) + s.warnMs - now);
  return Math.max(0, s.lastActivityAt + s.idleMs - now);
}

/** "42 seconds", "1 minute 5 seconds": the warning countdown text. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total < 60) return `${total} second${total === 1 ? '' : 's'}`;
  const m = Math.floor(total / 60); const s = total % 60;
  return `${m} minute${m === 1 ? '' : 's'}${s ? ` ${s} second${s === 1 ? '' : 's'}` : ''}`;
}

/** Whether the countdown should be spoken at this moment (open, then at 30 s and 10 s and 5 s), without chatter every second. */
export function shouldAnnounce(prevRemainingMs: number | null, remaining: number): boolean {
  if (prevRemainingMs == null) return true;
  for (const mark of [30000, 10000, 5000]) if (prevRemainingMs > mark && remaining <= mark) return true;
  return false;
}

/* ------------------------------------------------------------------ cross-tab messages */
export type TabMessage = { type: 'activity' | 'extend' | 'expire'; at: number; from: string };
/** Applies a message from another tab to this tab's state. Activity from another tab counts as activity here. */
export function applyTabMessage(s: IdleState, m: TabMessage): IdleState {
  if (m.type === 'activity') return idleReducer(s, { type: 'activity', at: m.at });
  if (m.type === 'extend') return idleReducer(s, { type: 'extend', at: m.at });
  return idleReducer(s, { type: 'expire', at: m.at, reason: 'other-tab' });
}
export function parseTabMessage(raw: unknown, self: string): TabMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if ((r.type !== 'activity' && r.type !== 'extend' && r.type !== 'expire') || typeof r.at !== 'number' || !Number.isFinite(r.at) || typeof r.from !== 'string' || r.from === self) return null;
  return { type: r.type, at: r.at, from: r.from };
}

/* ------------------------------------------------------------------ connection / sync status */
export type ConnectionKind = 'online' | 'offline' | 'syncing' | 'pending' | 'error';
export interface ConnectionInput { online: boolean; /** changes waiting to be sent */ pending?: number; syncing?: boolean; error?: string | null; lastSyncedAt?: number | null }
export interface ConnectionStatusInfo { kind: ConnectionKind; label: string; detail: string; retryable: boolean; /** nothing to say: online and in sync */ quiet: boolean }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** One status from the inputs. Priority: offline, error, syncing, pending, online. */
export function connectionStatus(i: ConnectionInput, now: number = Date.now()): ConnectionStatusInfo {
  const pending = Math.max(0, Math.floor(i.pending ?? 0));
  const since = i.lastSyncedAt != null && i.lastSyncedAt <= now ? ` Last synced ${agoText(now - i.lastSyncedAt)}.` : '';
  if (!i.online) return { kind: 'offline', label: 'Offline', detail: pending ? `${plural(pending, 'change')} will be sent when you are back online.${since}` : `You are offline. Changes are kept and sent when you are back online.${since}`, retryable: false, quiet: false };
  if (i.error) return { kind: 'error', label: 'Sync failed', detail: `${i.error}${pending ? ` ${plural(pending, 'change')} still waiting.` : ''}`, retryable: true, quiet: false };
  if (i.syncing) return { kind: 'syncing', label: pending ? `Syncing ${plural(pending, 'change')}` : 'Syncing', detail: 'Sending your changes.', retryable: false, quiet: false };
  if (pending) return { kind: 'pending', label: `${plural(pending, 'change')} waiting`, detail: `Waiting to be sent.${since}`, retryable: true, quiet: false };
  return { kind: 'online', label: 'Online', detail: i.lastSyncedAt != null ? `All changes saved.${since}` : 'Connected.', retryable: false, quiet: true };
}
export function agoText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return 'just now'; if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60); if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60); if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return `${Math.round(h / 24)} days ago`;
}
