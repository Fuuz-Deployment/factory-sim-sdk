/*
 * a11yLogic: keyboard navigation between data points (the MUI X model) and announcement text. Pure, no DOM.
 *   Left / Right   previous / next item in the series        Up / Down     previous / next series (item index kept when possible)
 *   Home / End     first / last item of the series           Ctrl+Home/End first item of first series / last item of last series
 *   Page Up / Down first / last series (item position kept)
 * Returns null when the key is not a navigation key (so the caller does not preventDefault).
 */
import { interpolate } from './chartLocale';

export interface FocusPos { s: number; i: number; }

export interface NavKeyEvent { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; }

const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
export const isNavKey = (e: NavKeyEvent) => NAV_KEYS.has(e.key) && !e.shiftKey && !e.altKey;

/** `counts[s]` = number of items in series s (hidden series should be passed as 0 and are skipped). */
export function nextFocus(cur: FocusPos | null, e: NavKeyEvent, counts: number[], opts: { rtl?: boolean } = {}): FocusPos | null {
  if (!isNavKey(e)) return null;
  const live = counts.map((c, s) => (c > 0 ? s : -1)).filter((s) => s >= 0);
  if (!live.length) return null;
  const first = { s: live[0], i: 0 };
  if (!cur || counts[cur.s] === undefined || counts[cur.s] <= 0) return first;
  const mod = !!(e.ctrlKey || e.metaKey);
  const clampI = (s: number, i: number) => Math.max(0, Math.min(counts[s] - 1, i));
  const li = live.indexOf(cur.s);
  const fwd = opts.rtl ? 'ArrowLeft' : 'ArrowRight', back = opts.rtl ? 'ArrowRight' : 'ArrowLeft';
  switch (e.key) {
    case fwd: return { s: cur.s, i: Math.min(counts[cur.s] - 1, cur.i + 1) };
    case back: return { s: cur.s, i: Math.max(0, cur.i - 1) };
    case 'ArrowUp': { const s = live[Math.min(live.length - 1, li + 1)]; return { s, i: clampI(s, cur.i) }; }
    case 'ArrowDown': { const s = live[Math.max(0, li - 1)]; return { s, i: clampI(s, cur.i) }; }
    case 'Home': return mod ? first : { s: cur.s, i: 0 };
    case 'End': { if (mod) { const s = live[live.length - 1]; return { s, i: counts[s] - 1 }; } return { s: cur.s, i: counts[cur.s] - 1 }; }
    case 'PageUp': { const s = live[live.length - 1]; return { s, i: clampI(s, cur.i) }; }
    case 'PageDown': { const s = live[0]; return { s, i: clampI(s, cur.i) }; }
  }
  return null;
}

/** Announcement text for a focused item ("Output, Mar, 42. Item 3 of 12"). */
export function announce(tpl: string, v: { series?: string; label?: string; value?: string | number; index?: number; count?: number; seriesIndex?: number; seriesCount?: number }): string {
  return interpolate(tpl, { series: v.series, label: v.label, value: v.value, index: v.index != null ? v.index + 1 : undefined, count: v.count, seriesIndex: v.seriesIndex != null ? v.seriesIndex + 1 : undefined, seriesCount: v.seriesCount });
}

/** Clamps a focus position after the data changed (items removed or series hidden). */
export function repairFocus(cur: FocusPos | null, counts: number[]): FocusPos | null {
  if (!cur) return null;
  if (!counts[cur.s]) { const s = counts.findIndex((c) => c > 0); return s < 0 ? null : { s, i: Math.min(cur.i, counts[s] - 1) }; }
  return { s: cur.s, i: Math.min(cur.i, counts[cur.s] - 1) };
}
