/*
 * Pure helpers for the forms kit (no React, no DOM). The kit is self-contained, so the small pieces it needs from the
 * qms-compliance shared code are COPIED here (each block names its source):
 *   - number parsing / formatting      <- apps/qms-compliance/_shared/denseTable/localeNumber.tsx
 *   - date / time conversion           <- apps/qms-compliance/_shared/datetime/datetime.ts
 *   - friendlyError                    <- apps/qms-compliance/_shared/denseTable/States.tsx
 *   - multi-chip sizing constants      <- apps/qms-compliance/_shared/multiChip.ts
 * Plus new helpers: duration, colour contrast, password strength, bytes, file accept, JSON error.
 */
import { contrastOfLuminance, relativeLuminance } from '../colorMath';

/* ------------------------------------------------------------------ numbers (copy of localeNumber.tsx) */

export type NumberSettings = { locale: string; floatFormat: string; integerFormat: string };
export const DEFAULT_NUMBER_SETTINGS: NumberSettings = { locale: 'en-US', floatFormat: '0,0.[00000000]', integerFormat: '0,0' };

export const browserLocale = (): string => {
  try { return (globalThis as any).navigator?.language || 'en-US'; } catch { return 'en-US'; }
};
export const validLocale = (l: unknown): string | null => {
  if (typeof l !== 'string' || !l.trim()) return null;
  try { return Intl.NumberFormat.supportedLocalesOf([l.trim()])[0] ?? null; } catch { return null; }
};

/** The group and decimal marks of a locale. */
export function marks(locale: string): { group: string; decimal: string } {
  let group = ',';
  let decimal = '.';
  try {
    Intl.NumberFormat(locale).formatToParts(12345.6).forEach((p) => { if (p.type === 'group') group = p.value; else if (p.type === 'decimal') decimal = p.value; });
  } catch { /* defaults */ }
  return { group, decimal };
}
/** True when the locale groups the digits above the thousands by two (en-IN 12,34,567). Used by parseDecimal and the table parser. */
export function indianGrouping(locale: string): boolean {
  try { return new Intl.NumberFormat(locale).formatToParts(1234567).filter((p) => p.type === 'integer').map((p) => p.value.length).join() === '2,2,3'; } catch { return false; }
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isSpace = (s: string) => /^[\s  ]$/.test(s);

/** Decimals a Numeral-style format asks for: `0,0.00` -> { min: 2, max: 2 }, `0,0.[00000000]` -> { min: 0, max: 8 }. */
export function formatShape(fmt: string): { grouping: boolean; min: number; max: number } {
  const f = String(fmt || '');
  const dot = f.indexOf('.');
  const head = dot < 0 ? f : f.slice(0, dot);
  const tail = dot < 0 ? '' : f.slice(dot + 1);
  const opt = /\[([0#]*)\]/.exec(tail);
  const req = tail.replace(/\[[^\]]*\]/g, '').replace(/[^0]/g, '').length;
  const optional = opt ? opt[1].length : 0;
  return { grouping: head.includes(','), min: req, max: req + optional };
}

/** Typed text -> a number, or null when it is not a number in this locale. */
export function parseDecimal(text: unknown, st: Pick<NumberSettings, 'locale'>, o: { integer?: boolean; negative?: boolean } = {}): number | null {
  let t = String(text ?? '').trim();
  if (!t) return null;
  const { group, decimal } = marks(st.locale);
  const dotIsDecimal = decimal !== '.' && group !== '.';
  if (dotIsDecimal) t = t.replace(/\./g, decimal);
  const g = isSpace(group) ? '[\\s\\u00a0\\u202f]' : esc(group);
  /* shared-ui: a locale that groups by two above the thousands (en-IN "12,34,567.5", the text formatDecimal prints there) also accepts that
     shape, as the table parser does; en-US "12,34,567" is still refused (decided 2026-11-28; the MES localeNumber refuses it) */
  const grouped = indianGrouping(st.locale) ? `\\d{1,3}(?:${g}\\d{3})+|\\d{1,2}(?:${g}\\d{2})+${g}\\d{3}` : `\\d{1,3}(?:${g}\\d{3})+`;
  const re = new RegExp(`^([+-])?(\\d+|${grouped})(?:${esc(decimal)}(\\d*))?$`);
  const m = re.exec(t) || (decimal && new RegExp(`^([+-])?()${esc(decimal)}(\\d+)$`).exec(t));
  if (!m) return null;
  if (m[1] === '-' && o.negative === false) return null;
  if (o.integer && m[3] !== undefined && m[3] !== '') return null;
  const int = (m[2] || '0').replace(new RegExp(g, 'g'), '');
  const n = Number(`${m[1] === '-' ? '-' : ''}${int}${m[3] ? '.' + m[3] : ''}`);
  return Number.isFinite(n) ? n : null;
}

/** Number -> text in the locale and Float / Integer format. `plain` = no thousands separators; `decimals` forces a fixed count. */
export function formatDecimal(n: unknown, st: NumberSettings, o: { integer?: boolean; plain?: boolean; decimals?: number } = {}): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  const shape = formatShape(o.integer ? st.integerFormat : st.floatFormat);
  const min = o.integer ? 0 : o.decimals !== undefined ? o.decimals : shape.min;
  const max = o.integer ? 0 : o.decimals !== undefined ? o.decimals : shape.max;
  try {
    return new Intl.NumberFormat(st.locale, { useGrouping: !o.plain && shape.grouping, minimumFractionDigits: min, maximumFractionDigits: max }).format(n);
  } catch { return String(n); }
}

/** What a person should type, as text in their locale ("1,234.5" / "1.234,5"). */
export const numberExample = (st: NumberSettings, integer = false): string => formatDecimal(integer ? 1234 : 1234.5, st, { integer });

/* ------------------------------------------------------------------ dates (copy of datetime.ts) */

const pad = (n: number, w = 2) => String(Math.trunc(Math.abs(n))).padStart(w, '0');
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const validYmd = (y: number, m: number, d: number) => y >= 1 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);

/** A value that parses to a real instant, or null. Accepts ISO strings, epoch millis and Date objects. */
export function toDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') return Number.isFinite(v) ? new Date(v) : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return null;
  if (LOCAL_RE.test(s)) {
    const iso = localInputToIso(s);
    return iso ? new Date(iso) : null;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
/** UTC ISO -> the local wall clock a datetime-local input expects; '' when empty/invalid. */
export function isoToLocalInput(v: unknown, seconds = false): string {
  const d = toDate(v);
  if (!d) return '';
  const base = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return seconds ? `${base}:${pad(d.getSeconds())}` : base;
}
/** Local wall clock -> UTC ISO string, or null when empty or not a real calendar date/time. */
export function localInputToIso(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = LOCAL_RE.exec(v.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s = 0, ms = 0] = m.slice(1).map((x, i) => (x === undefined ? 0 : i === 6 ? Number(x.padEnd(3, '0')) : Number(x)));
  if (!validYmd(y, mo, d) || h > 23 || mi > 59 || s > 59) return null;
  const date = new Date(y, mo - 1, d, h, mi, s, ms);
  if (y < 100) date.setFullYear(y);
  if (Number.isNaN(date.getTime())) return null;
  const earlier = new Date(date.getTime() - 3600000);
  const sameWall = earlier.getFullYear() === y && earlier.getMonth() === mo - 1 && earlier.getDate() === d && earlier.getHours() === h && earlier.getMinutes() === mi;
  return (sameWall ? earlier : date).toISOString();
}
/** Any value -> "YYYY-MM-DD" when it starts with a real calendar date ('' otherwise). */
export function toDateInput(v: unknown): string {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${pad(v.getFullYear(), 4)}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v !== 'string') return '';
  const m = DATE_RE.exec(v.trim());
  if (!m) return '';
  const [y, mo, d] = m.slice(1).map(Number);
  return validYmd(y, mo, d) ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
export const normalizeDate = (v: unknown): string | null => toDateInput(v) || null;
/** Any value -> "HH:mm" ('' when empty/invalid). */
export function toTimeInput(v: unknown, seconds = false): string {
  if (typeof v !== 'string') return '';
  const m = TIME_RE.exec(v.trim());
  if (!m) return '';
  const h = Number(m[1]);
  const mi = Number(m[2]);
  const s = m[3] === undefined ? 0 : Number(m[3]);
  if (h > 23 || mi > 59 || s > 59) return '';
  return seconds ? `${pad(h)}:${pad(mi)}:${pad(s)}` : `${pad(h)}:${pad(mi)}`;
}
export const normalizeTime = (v: unknown, seconds = false): string | null => toTimeInput(v, seconds) || null;
export const sameLocalWallClock = (a: unknown, b: unknown, seconds = false): boolean => isoToLocalInput(a, seconds) === isoToLocalInput(b, seconds);

/* ------------------------------------------------------------------ friendlyError (copy of States.tsx, trimmed) */

export type ErrorKind = 'denied' | 'signedOut' | 'offline' | 'timeout' | 'notFound' | 'conflict' | 'refused' | 'server';
export type FriendlyError = { kind: ErrorKind; message: string; raw: string };
const TECHNICAL = /graphql|exception|stack|\bat\s+\S+\s*\(|undefined|\bnull\b|typeerror|referenceerror|syntaxerror|econn|etimedout|internal server|unexpected token|<\/?[a-z][^>]*>|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}|\b[a-z0-9]{24,}\b|[{}\[\]]|\bsql\b|prisma|resolver|cannot (read|query)|is not (a function|defined)|errors?:|status code/i;
function rawText(e: unknown): string {
  const any: any = e;
  const parts: string[] = [];
  const push = (v: unknown) => { if (typeof v === 'string' && v) parts.push(v); };
  if (typeof e === 'string') push(e);
  push(any?.message);
  push(any?.error);
  push(any?.statusText);
  if (Array.isArray(any?.errors)) for (const x of any.errors) { push(x?.message); push(x?.issue); }
  if (Array.isArray(any?.graphQLErrors)) for (const x of any.graphQLErrors) push(x?.message);
  return parts.join(' | ');
}
/** A failed call as words a person can act on; the raw text stays in `raw` and is never rendered. */
export function friendlyError(e: unknown, opts: { what?: string; write?: boolean } = {}): FriendlyError {
  const any: any = e;
  const raw = rawText(e) || 'unknown error';
  const what = opts.what || 'the data';
  const status = Number(any?.status ?? any?.statusCode ?? any?.response?.status);
  const code = typeof any?.code === 'string' ? any.code : '';
  const done = (kind: ErrorKind, message: string): FriendlyError => ({ kind, message, raw });
  if (status === 403 || /permission denied|not authori[sz]ed|not granted|forbidden|mcp:executeTool|access denied|\b403\b/i.test(raw)) {
    return done('denied', opts.write ? `You do not have permission to change ${what}.` : `You do not have permission to view ${what}.`);
  }
  if (status === 401 || /unauthenticated|not signed in|session (has )?expired|token (has )?expired|jwt expired|\b401\b/i.test(raw)) {
    return done('signedOut', 'Your session has ended. Sign in again, then retry.');
  }
  if (any?.timeout || /time(d)?\s?out|etimedout/i.test(raw)) {
    return done('timeout', opts.write ? `The save was not confirmed. Check ${what} before saving again; your changes are kept.` : `${what[0].toUpperCase()}${what.slice(1)} took too long to load. Retry.`);
  }
  if (/failed to fetch|networkerror|network request failed|load failed|offline|econnreset|econnrefused|socket hang up|err_internet|err_network|connection (was )?(lost|closed|reset)/i.test(raw)) {
    return done('offline', opts.write ? `The connection was lost, so the save was not confirmed. Check ${what} before saving again; your changes are kept.` : 'The connection was lost. Check it and retry.');
  }
  if (code === 'STALE_VERSION' || /stale[_ ]version|modified by someone else|version conflict/i.test(raw)) {
    return done('conflict', 'Someone else changed this record. Reload it, then apply your change again.');
  }
  if (code === 'NOT_FOUND') return done('notFound', 'That record no longer exists. Refresh the list.');
  if (!TECHNICAL.test(raw) && ((code && raw.length < 300) || /^[A-Z][^\n]{8,220}[.?!]$/.test(raw))) return done('refused', raw);
  return done('server', opts.write ? `${what[0].toUpperCase()}${what.slice(1)} could not be saved. Your changes are kept; try again.` : `${what[0].toUpperCase()}${what.slice(1)} could not be loaded. Try again; if it keeps failing, tell your administrator.`);
}

/* ------------------------------------------------------------------ multi-chip rules (constants of multiChip.ts) */

export const MULTI_CHIP = { minWidth: { desk: 160, touch: 220 }, inputMinWidth: 48, toolbarLimitTags: 2 } as const;

/* ------------------------------------------------------------------ duration (hh:mm:ss <-> seconds) */

/** Seconds -> "hh:mm:ss" (hours may exceed 24; negative gets a minus sign). null/invalid -> ''. */
export function formatDuration(seconds: unknown): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '';
  const neg = seconds < 0;
  const t = Math.round(Math.abs(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${neg ? '-' : ''}${String(h).padStart(2, '0')}:${pad(m)}:${pad(s)}`;
}
/**
 * "hh:mm:ss" | "hh:mm" | "mm:ss" is ambiguous, so: 3 parts = h:m:s, 2 parts = h:m. Also "1h 30m 15s", "90m", "45s", plain "90" (minutes).
 * Returns seconds or null when it is not a duration.
 */
export function parseDuration(text: unknown): number | null {
  const t = String(text ?? '').trim().toLowerCase();
  if (!t) return null;
  const neg = t.startsWith('-');
  const body = neg ? t.slice(1).trim() : t;
  let secs: number | null = null;
  let m = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(body);
  if (m) secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
  else if ((m = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m)?\s*(?:(\d+(?:\.\d+)?)\s*s)?$/.exec(body)) && (m[1] || m[2] || m[3])) {
    secs = Math.round(Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0));
  } else if (/^\d+(\.\d+)?$/.test(body)) secs = Math.round(Number(body) * 60);
  if (secs === null || !Number.isFinite(secs)) return null;
  return neg ? -secs : secs;
}

/* ------------------------------------------------------------------ colour */

/** "#abc" | "abc" | "#aabbcc" -> "#aabbcc" (lowercase) or null. */
export function normalizeHex(v: unknown): string | null {
  const s = String(v ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) return '#' + s.split('').map((c) => c + c).join('').toLowerCase();
  if (/^[0-9a-fA-F]{6}$/.test(s)) return '#' + s.toLowerCase();
  return null;
}
export function hexToRgb(hex: string): [number, number, number] | null {
  const h = normalizeHex(hex);
  if (!h) return null;
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
/** WCAG relative luminance. */
export function luminance(rgb: [number, number, number]): number {
  return relativeLuminance(rgb[0], rgb[1], rgb[2]);
}
/** WCAG contrast ratio between two hex colours (1..21), or null when either is invalid. */
export function contrastRatio(a: string, b: string): number | null {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  return contrastOfLuminance(luminance(ra), luminance(rb));
}
/** Black or white, whichever reads better on `hex`. */
export function readableOn(hex: string): '#000000' | '#ffffff' {
  const c1 = contrastRatio(hex, '#000000') ?? 0;
  const c2 = contrastRatio(hex, '#ffffff') ?? 0;
  return c1 >= c2 ? '#000000' : '#ffffff';
}
/** A short hint for a colour used as a text/graphic on a surface: "Contrast 4.8:1 (AA)". */
export function contrastHint(fg: string, bg: string): { ratio: number; level: 'AAA' | 'AA' | 'AA large' | 'Fail'; text: string } | null {
  const r = contrastRatio(fg, bg);
  if (r === null) return null;
  const level = r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA large' : 'Fail';
  return { ratio: r, level, text: `Contrast ${r.toFixed(1)}:1 on this surface (${level === 'Fail' ? 'low' : level})` };
}

/* ------------------------------------------------------------------ password strength */

export type Strength = { score: 0 | 1 | 2 | 3 | 4; label: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong' };
export function passwordStrength(pw: string): Strength {
  if (!pw) return { score: 0, label: 'Too short' };
  let pts = 0;
  if (pw.length >= 8) pts++;
  if (pw.length >= 12) pts++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) pts++;
  if (/\d/.test(pw)) pts++;
  if (/[^A-Za-z0-9]/.test(pw)) pts++;
  if (/(.)\1{2,}/.test(pw) || /^(password|123456|qwerty|letmein)/i.test(pw)) pts = Math.max(0, pts - 2);
  if (pw.length < 8) return { score: pw.length < 5 ? 0 : 1, label: pw.length < 5 ? 'Too short' : 'Weak' };
  const score = Math.max(1, Math.min(4, pts - 1)) as 1 | 2 | 3 | 4;
  return { score, label: (['Weak', 'Weak', 'Fair', 'Good', 'Strong'] as const)[score] };
}

/* ------------------------------------------------------------------ files */

export type FileValue = { name: string; size: number; type: string; /** base64 payload, no data: prefix (what the platform expects as file.content) */ content: string };
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${u[i]}`;
}
/** accept = ".pdf,.png,image/*,application/json" (same tokens as <input accept>). */
export function fileAccepted(file: { name: string; type?: string }, accept?: string): boolean {
  if (!accept || !accept.trim()) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).some((tok) => {
    if (tok.startsWith('.')) return name.endsWith(tok);
    if (tok.endsWith('/*')) return type.startsWith(tok.slice(0, -1));
    return type === tok;
  });
}
/** Reason a file is refused, or null. */
export function fileProblem(file: { name: string; size: number; type?: string }, o: { accept?: string; maxSize?: number }): string | null {
  if (o.maxSize !== undefined && file.size > o.maxSize) return `${file.name} is ${formatBytes(file.size)}; the limit is ${formatBytes(o.maxSize)}.`;
  if (!fileAccepted(file, o.accept)) return `${file.name} is not an accepted file type (${o.accept}).`;
  return null;
}

/* ------------------------------------------------------------------ JSON */

/** null when the text is valid JSON (or empty), else a short message with a 1-based line/column when the engine reports a position. */
export function jsonProblem(text: string): { message: string; line?: number; column?: number } | null {
  if (!text.trim()) return null;
  try { JSON.parse(text); return null; } catch (e: any) {
    const msg = String(e?.message || 'Invalid JSON');
    const pos = /position (\d+)/i.exec(msg);
    if (pos) {
      const p = Math.min(Number(pos[1]), text.length);
      const before = text.slice(0, p);
      const line = before.split('\n').length;
      const column = p - before.lastIndexOf('\n');
      return { message: msg.replace(/\s*in JSON at position \d+.*/i, '').replace(/^JSON\.parse: /, ''), line, column };
    }
    return { message: msg.replace(/^JSON\.parse: /, '') };
  }
}
