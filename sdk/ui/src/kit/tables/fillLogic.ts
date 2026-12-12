/*
 * fillLogic (pure): fill a cell range from its first row (Ctrl+D), its first column (Ctrl+R), or drag the fill handle to extend a range.
 * Text values only (the table parses them through the same editor path as paste). A numeric series continues when the source is 2+ numbers
 * with a constant step (1, 2 -> 3, 4, 5); anything else repeats the source cells in order.
 */
import { normRect, type Rect } from './tableModel';
import { maxOf } from '../safeMath';

export type FillCell = { r: number; c: number; text: string };
export type FillDir = 'down' | 'right' | 'up' | 'left';

const num = (t: string): number | null => { const s = t.trim().replace(/,/g, ''); if (!s || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const places = (t: string) => { const m = /\.(\d+)/.exec(t.trim()); return m ? m[1].length : 0; };

/** The values a line of `n` target cells takes, continuing `src` (one entry per source cell along the fill direction). `series` false forces a plain copy. */
export function fillLine(src: string[], n: number, series = true): string[] {
  const out: string[] = [];
  if (!src.length || n <= 0) return out;
  const nums = src.map(num);
  if (series && src.length >= 2 && nums.every((x) => x !== null)) {
    const ns = nums as number[];
    const step = ns[1] - ns[0];
    if (ns.every((x, i) => i === 0 || Math.abs(x - ns[i - 1] - step) < 1e-9 * Math.max(1, Math.abs(step)))) {
      const dp = Math.max(maxOf(src.map(places)), places(String(step)));
      // zero-padded codes ("001", "002") keep their width: "003", "004"
      const width = src.every((t) => /^0\d+$/.test(t.trim()) && t.trim().length === src[0].trim().length) ? src[0].trim().length : 0;
      for (let i = 0; i < n; i++) { const v = (ns[ns.length - 1] + step * (i + 1)).toFixed(Math.min(dp, 10)); out.push(width && !v.startsWith('-') && v.length < width ? v.padStart(width, '0') : v); }
      return out;
    }
  }
  for (let i = 0; i < n; i++) out.push(src[i % src.length]);
  return out;
}

/** Ctrl+D / Ctrl+R: copy the first row (down) or first column (right) of `rect` over the rest of it. Never a series. */
export function planFillRange(rect: Rect, dir: 'down' | 'right', textAt: (r: number, c: number) => string): FillCell[] {
  const n = normRect(rect);
  const out: FillCell[] = [];
  if (dir === 'down') { for (let c = n.c0; c <= n.c1; c++) { const t = textAt(n.r0, c); for (let r = n.r0 + 1; r <= n.r1; r++) out.push({ r, c, text: t }); } }
  else { for (let r = n.r0; r <= n.r1; r++) { const t = textAt(r, n.c0); for (let c = n.c0 + 1; c <= n.c1; c++) out.push({ r, c, text: t }); } }
  return out;
}

/** Drag the fill handle: `source` rectangle extended to `to` (a cell). The dominant direction wins; returns the new cells and the rectangle they extend to. */
export function planFillHandle(source: Rect, to: { r: number; c: number }, textAt: (r: number, c: number) => string, series = true): { cells: FillCell[]; rect: Rect; dir: FillDir | null } {
  const s = normRect(source);
  const dr = to.r > s.r1 ? to.r - s.r1 : to.r < s.r0 ? to.r - s.r0 : 0;
  const dc = to.c > s.c1 ? to.c - s.c1 : to.c < s.c0 ? to.c - s.c0 : 0;
  if (!dr && !dc) return { cells: [], rect: s, dir: null };
  const vertical = Math.abs(dr) >= Math.abs(dc);
  const cells: FillCell[] = [];
  let dir: FillDir;
  let rect: Rect;
  if (vertical) {
    const down = dr > 0, n = Math.abs(dr);
    dir = down ? 'down' : 'up';
    for (let c = s.c0; c <= s.c1; c++) {
      const col: string[] = [];
      for (let r = s.r0; r <= s.r1; r++) col.push(textAt(r, c));
      const line = down ? col : col.slice().reverse();
      fillLine(line, n, series).forEach((t, i) => cells.push({ r: down ? s.r1 + 1 + i : s.r0 - 1 - i, c, text: t }));
    }
    rect = down ? { ...s, r1: s.r1 + n } : { ...s, r0: s.r0 - n };
  } else {
    const right = dc > 0, n = Math.abs(dc);
    dir = right ? 'right' : 'left';
    for (let r = s.r0; r <= s.r1; r++) {
      const row: string[] = [];
      for (let c = s.c0; c <= s.c1; c++) row.push(textAt(r, c));
      const line = right ? row : row.slice().reverse();
      fillLine(line, n, series).forEach((t, i) => cells.push({ r, c: right ? s.c1 + 1 + i : s.c0 - 1 - i, text: t }));
    }
    rect = right ? { ...s, c1: s.c1 + n } : { ...s, c0: s.c0 - n };
  }
  return { cells, rect, dir };
}
