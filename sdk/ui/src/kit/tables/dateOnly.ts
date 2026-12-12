/*
 * dateOnly: the one place that turns a date text into epoch ms for the table filters (DenseTable's header / model filters and BigTable's text filters).
 * Pure TypeScript. A date-only string ('2024-03-05') is the LOCAL calendar day, never UTC midnight (Date.parse alone reads it as UTC, which puts it on the
 * wrong day in every time zone west of UTC), and a day ends at the local midnight of the NEXT calendar day (a day is 23 or 25 hours across DST changes).
 */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Epoch ms of a date text. 'YYYY-MM-DD' is local midnight; anything else goes through Date.parse (an ISO string with a time or a zone keeps its meaning). NaN when unparseable. */
export function parseDateText(s: string): number {
  const t = s.trim();
  return Date.parse(DATE_ONLY.test(t) ? t + 'T00:00:00' : t);
}

/** Epoch ms of any cell value: a Date, a number (already ms), or a date text (see parseDateText). */
export function toTime(v: unknown): number {
  return v instanceof Date ? v.getTime() : typeof v === 'number' ? v : parseDateText(String(v));
}

/** Local midnight of the calendar day after the one containing `t`. */
export function nextLocalDay(t: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Exclusive end of the local calendar day containing `t` (local midnight of the next day). */
export const endOfDay = (t: number): number => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d.getTime();
};
