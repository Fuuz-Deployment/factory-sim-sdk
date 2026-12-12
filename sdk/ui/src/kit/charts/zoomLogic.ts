/*
 * zoomLogic: pure helpers for zoom windows, range buttons and percent <-> domain conversion (no DOM).
 * A window is [start, end] in axis units (epoch ms for time axes, values for linear, indexes for band axes).
 */

export type RangeUnit = 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second' | 'millisecond';
export interface CalendarRange { unit: RangeUnit; step?: number; }
export type RangeSpec = CalendarRange | [number | Date, number | Date] | ((ctx: { extent: [number, number]; kind: string }) => { start: number; end: number }) | null;
export interface RangeButton { label: string; range: RangeSpec; }

const MS: Record<Exclude<RangeUnit, 'year' | 'month'>, number> = { week: 7 * 864e5, day: 864e5, hour: 36e5, minute: 6e4, second: 1e3, millisecond: 1 };

/** `t` moved back `n` calendar months in local time, clamping the day to the target month ("3 months before Dec 31" is Sep 30, never the
    non-existent Sep 31 that Date.setMonth would roll over to Oct 1). The time of day is kept. */
function monthsBefore(t: number, n: number): number {
  const d = new Date(t); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() - n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}

/** Date `n` calendar units before `t` (months and years use the calendar, not fixed lengths; the day of month is clamped, so Feb 29 minus a year is Feb 28). */
export function subtractUnit(t: number, unit: RangeUnit, n: number): number {
  if (unit === 'year') return monthsBefore(t, 12 * n);
  if (unit === 'month') return monthsBefore(t, n);
  return t - MS[unit] * n;
}

const toMs = (v: number | Date) => (v instanceof Date ? v.getTime() : v);

/**
 * Resolves a range button spec against the data extent. Calendar intervals end at the extent's end (the "last 3 months" behavior);
 * `null` means "show all" (returns null). The result is always clamped inside the extent.
 */
export function resolveRange(spec: RangeSpec, extent: [number, number], kind = 'time'): [number, number] | null {
  if (spec === null) return null;
  let a: number, b: number;
  if (Array.isArray(spec)) { a = toMs(spec[0]); b = toMs(spec[1]); }
  else if (typeof spec === 'function') {
    const r = spec({ extent, kind });
    const span = extent[1] - extent[0];
    a = extent[0] + (span * r.start) / 100; b = extent[0] + (span * r.end) / 100;
  } else { b = extent[1]; a = subtractUnit(b, spec.unit, spec.step ?? 1); }
  return clampWindow([a, b], extent);
}

/** Clamps a window inside the extent keeping its span when possible; returns null when it covers everything. */
export function clampWindow(w: [number, number], extent: [number, number], minSpan = 0, maxSpan = Infinity): [number, number] | null {
  const [e0, e1] = extent;
  let [a, b] = w;
  if (a > b) [a, b] = [b, a];
  let span = Math.min(maxSpan, Math.max(minSpan, b - a));
  span = Math.min(span, e1 - e0);
  const mid = (a + b) / 2;
  if (b - a !== span) { a = mid - span / 2; b = mid + span / 2; }
  if (a < e0) { a = e0; b = a + span; }
  if (b > e1) { b = e1; a = b - span; }
  return span >= e1 - e0 - 1e-9 ? null : [a, b];
}

/** Window after zooming by `factor` (<1 zooms in) around `anchor` in 0..1 of the current window. */
export function zoomWindow(w: [number, number], extent: [number, number], factor: number, anchor = 0.5, minSpan = 0, maxSpan = Infinity): [number, number] | null {
  const c = w[0] + (w[1] - w[0]) * anchor;
  return clampWindow([c - (c - w[0]) * factor, c + (w[1] - c) * factor], extent, minSpan, maxSpan);
}

/** Window after panning by `delta` axis units (span preserved). */
export function panWindow(w: [number, number], extent: [number, number], delta: number): [number, number] | null {
  return clampWindow([w[0] + delta, w[1] + delta], extent, w[1] - w[0], w[1] - w[0]);
}

export const toPercent = (w: [number, number] | null, extent: [number, number]): [number, number] => (w ? [((w[0] - extent[0]) / (extent[1] - extent[0] || 1)) * 100, ((w[1] - extent[0]) / (extent[1] - extent[0] || 1)) * 100] : [0, 100]);
export const fromPercent = (p: [number, number], extent: [number, number]): [number, number] | null => (p[0] <= 0 && p[1] >= 100 ? null : [extent[0] + ((extent[1] - extent[0]) * p[0]) / 100, extent[0] + ((extent[1] - extent[0]) * p[1]) / 100]);

/** Zoom slider keyboard step: 1% (or one category), Page keys 10%, Home/End jump. Returns the new [start,end] in percent for a handle. */
export function sliderKey(pct: [number, number], handle: 'start' | 'end', key: string, stepPct = 1, minSpanPct = 1): [number, number] {
  let [s, e] = pct;
  const apply = (d: number) => { if (handle === 'start') s = Math.max(0, Math.min(e - minSpanPct, s + d)); else e = Math.min(100, Math.max(s + minSpanPct, e + d)); };
  if (key === 'ArrowLeft' || key === 'ArrowDown') apply(-stepPct);
  else if (key === 'ArrowRight' || key === 'ArrowUp') apply(stepPct);
  else if (key === 'PageDown') apply(-10);
  else if (key === 'PageUp') apply(10);
  else if (key === 'Home') { if (handle === 'start') s = 0; else e = s + minSpanPct; }
  else if (key === 'End') { if (handle === 'end') e = 100; else s = e - minSpanPct; }
  return [s, e];
}

/** Which range button matches the current window (within 0.5% of the span), or -1. */
export function activeRange(buttons: RangeButton[], w: [number, number] | null, extent: [number, number], kind = 'time'): number {
  const tol = (extent[1] - extent[0]) * 0.005 + 1;
  return buttons.findIndex((b) => {
    const r = resolveRange(b.range, extent, kind);
    if (!r && !w) return true;
    return !!r && !!w && Math.abs(r[0] - w[0]) <= tol && Math.abs(r[1] - w[1]) <= tol;
  });
}
