/* Pure formatting + date helpers shared by the component kit (tested in format.test.ts). No DOM, no Intl dependence
 * for the machine-facing strings so output is stable across locales. */

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 1536 -> "1.5 KB". Binary (1024) by default, `si: true` for 1000. Non-finite or negative -> "-". */
export function formatBytes(bytes: number, opts: { si?: boolean; digits?: number } = {}): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  const base = opts.si ? 1000 : 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let v = bytes;
  let i = 0;
  while (v >= base && i < units.length - 1) { v /= base; i++; }
  const digits = i === 0 ? 0 : opts.digits ?? 1;
  let s = v.toFixed(digits);
  if (parseFloat(s) >= base && i < units.length - 1) { v /= base; i++; s = v.toFixed(opts.digits ?? 1); } // 1023.96 KB rolls to 1 MB
  return `${digits ? s.replace(/\.?0+$/, '') : s} ${units[i]}`;
}

export type DurationStyle = 'compact' | 'long' | 'clock';
/** 7500000 -> "2h 5m" (compact), "2 hours 5 minutes" (long), "02:05:00" (clock). `maxUnits` caps compact/long parts. */
export function formatDuration(ms: number, opts: { style?: DurationStyle; maxUnits?: number } = {}): string {
  if (!Number.isFinite(ms)) return '-';
  const style = opts.style || 'compact';
  const neg = ms < 0;
  const abs = style === 'clock' ? Math.abs(ms) : Math.round(Math.abs(ms));
  const sign = neg && abs !== 0 ? '-' : '';
  if (style === 'clock') {
    const total = Math.floor(abs / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${sign}${p(h)}:${p(m)}:${p(s)}`;
  }
  if (abs < 1000) return abs === 0 ? '0s' : `${sign}${Math.round(abs)}${style === 'long' ? ' milliseconds' : ' ms'}`;
  const total = Math.floor(abs / 1000);
  const parts: [number, string, string][] = [
    [Math.floor(total / 86400), 'd', 'day'],
    [Math.floor((total % 86400) / 3600), 'h', 'hour'],
    [Math.floor((total % 3600) / 60), 'm', 'minute'],
    [total % 60, 's', 'second'],
  ];
  const used = parts.filter((p) => p[0] > 0).slice(0, opts.maxUnits ?? 2);
  const text = used.map(([n, short, long]) => (style === 'long' ? `${n} ${long}${n === 1 ? '' : 's'}` : `${n}${short}`)).join(style === 'long' ? ' ' : ' ');
  return sign + text;
}

/** "just now", "5 min ago", "in 3 h", "2 d ago"; past 30 days falls back to an ISO-ish date. */
export function formatRelative(then: number | Date, now: number = Date.now()): string {
  const t = typeof then === 'number' ? then : then.getTime();
  const diff = t - now;
  const abs = Math.abs(diff);
  if (abs < 10_000) return 'just now';
  const s = Math.round(abs / 1000);
  let txt: string;
  if (s < 60) txt = `${s} s`;
  else if (s < 3600) txt = `${Math.floor(s / 60)} min`;
  else if (s < 86400) txt = `${Math.floor(s / 3600)} h`;
  else if (s < 30 * 86400) txt = `${Math.floor(s / 86400)} d`;
  else { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  return diff < 0 ? `${txt} ago` : `in ${txt}`;
}

/** How long (ms) until `formatRelative` text next changes: lets RelativeTime tick lazily instead of every second. */
export function relativeTick(then: number | Date, now: number = Date.now()): number {
  const abs = Math.abs((typeof then === 'number' ? then : then.getTime()) - now);
  if (abs < 60_000) return 5_000;
  if (abs < 3_600_000) return 30_000;
  if (abs < 86_400_000) return 60_000;
  return 600_000;
}

/** Splits `text` into alternating plain/match segments for every whitespace-separated term in `query` (case-insensitive). */
export function splitMatches(text: string, query: string): { text: string; match: boolean }[] {
  const terms = query.split(/\s+/).filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length || !text) return [{ text, match: false }];
  const re = new RegExp(`(${terms.join('|')})`, 'gi');
  const out: { text: string; match: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (!m[0]) continue;
    if (i > last) out.push({ text: text.slice(last, i), match: false });
    out.push({ text: m[0], match: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), match: false });
  return out.length ? out : [{ text, match: false }];
}

/* ---- calendar helpers ---- */
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const isSameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface MonthCell { date: Date; inMonth: boolean }
/** Weeks (arrays of 7) covering the month; always 6 rows so the grid does not jump. weekStartsOn: 0 = Sunday. */
export function monthMatrix(year: number, month: number, weekStartsOn = 0): MonthCell[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStartsOn + 7) % 7;
  const start = addDays(first, -lead);
  const weeks: MonthCell[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: MonthCell[] = [];
    for (let d = 0; d < 7; d++) { const date = addDays(start, w * 7 + d); row.push({ date, inMonth: date.getMonth() === month }); }
    weeks.push(row);
  }
  return weeks;
}

/** Does a file (name + MIME type) satisfy an <input accept> style list like ".csv,image/*,application/pdf"? Empty accept = anything. */
export function matchesAccept(name: string, type: string, accept?: string): boolean {
  const rules = (accept || '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const n = name.toLowerCase();
  const t = (type || '').toLowerCase();
  return rules.some((r) => (r.startsWith('.') ? n.endsWith(r) : r.endsWith('/*') ? t.startsWith(r.slice(0, -1)) : t === r));
}

/** Page numbers for a pager: 1 ... 4 5 [6] 7 8 ... 20 (null = ellipsis). Always includes first, last, current and `siblings` either side. */
export function pageList(page: number, count: number, siblings = 1): (number | null)[] {
  if (count <= 0) return [];
  const p = clamp(page, 1, count);
  const slots = siblings * 2 + 5; // first, last, current, siblings, two ellipses
  if (count <= slots) return Array.from({ length: count }, (_, i) => i + 1);
  const left = Math.max(p - siblings, 1);
  const right = Math.min(p + siblings, count);
  const showLeftDots = left > 2;
  const showRightDots = right < count - 1;
  const out: (number | null)[] = [];
  if (!showLeftDots) { for (let i = 1; i <= siblings * 2 + 3; i++) out.push(i); out.push(null, count); return out; }
  if (!showRightDots) { out.push(1, null); for (let i = count - (siblings * 2 + 2); i <= count; i++) out.push(i); return out; }
  out.push(1, null);
  for (let i = left; i <= right; i++) out.push(i);
  out.push(null, count);
  return out;
}
