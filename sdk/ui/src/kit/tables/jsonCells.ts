/*
 * jsonCells (pure): JSON column mode of the MES DenseTable (`column.json`), ported from the MES kit's denseTable/tableTools.tsx
 * (jsonOf, humanLines; "@shared ui/table 2026.11.14b", deployed on mesIsa95 2026-11-28) and its DenseTable (detection, the shown text).
 *
 *   readable  a line-broken "key: value" list (nested objects use a path a.b: 1, lists of plain values are joined, lists of objects use [n])
 *   raw       the JSON text (one line, monospace)
 *
 * Everything downstream of the column (sort, filter, copy, export) sees the displayed text, as in the MES table.
 * The table applies an EXPLICIT `column.json: 'readable' | 'raw'` itself; detection from the data and the per-column switch the user keeps
 * are the `jsonColumns` module (features/jsonColumnsFeature.ts), so a kit table that does not register it behaves as before.
 */
import type { CellValue } from './tableModel';

export type JsonMode = 'readable' | 'raw';
/** Lines a readable JSON cell shows at most (the row grows to fit them; more lines are clipped, the title shows all). */
export const JSON_MAX_LINES = 6;
/** Non-blank values the detection looks at per column. */
export const JSON_SAMPLE = 12;

/** The parsed JSON of a cell value: an object / array as is, or a string that holds one. undefined = not JSON. */
export function jsonOf(v: unknown): unknown | undefined {
  if (v === null || v === undefined || v instanceof Date) return undefined;
  if (typeof v === 'object') return v;
  if (typeof v === 'string') {
    const s = v.trim();
    if ((s[0] === '{' && s[s.length - 1] === '}') || (s[0] === '[' && s[s.length - 1] === ']')) { try { const j = JSON.parse(s); return typeof j === 'object' ? j : undefined; } catch { return undefined; } }
  }
  return undefined;
}

const scalarText = (v: unknown): string => (v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));

/** "key: value" lines for a parsed JSON value. */
export function humanLines(j: unknown, prefix = '', out: string[] = []): string[] {
  if (Array.isArray(j)) {
    if (j.every((x) => x === null || typeof x !== 'object')) { out.push((prefix ? prefix + ': ' : '') + (j.length ? j.map(scalarText).join(', ') : '—')); return out; }
    j.forEach((x, i) => humanLines(x, prefix + '[' + (i + 1) + ']', out));
    return out;
  }
  if (j && typeof j === 'object') {
    const e = Object.entries(j as Record<string, unknown>);
    if (!e.length) { out.push((prefix ? prefix + ': ' : '') + '—'); return out; }
    for (const [k, v] of e) humanLines(v, prefix ? prefix + '.' + k : k, out);
    return out;
  }
  out.push((prefix ? prefix + ': ' : '') + scalarText(j));
  return out;
}

/** The text a JSON cell shows in a mode; a value that is not JSON is returned unchanged. */
export function jsonText(v: unknown, mode: JsonMode): unknown {
  const j = jsonOf(v);
  if (j === undefined) return v;
  return mode === 'raw' ? JSON.stringify(j) : humanLines(j).join('\n');
}

type JsonCol<R> = { id: string; json?: JsonMode | false; value?: (r: R) => CellValue; render?: unknown };

/** Columns that hold JSON: `json` set explicitly, or (detect) one of the first JSON_SAMPLE non-blank values parses as an object / array.
 *  Never: `json: false`, render-only columns, columns with a `render`, and the table's own `__` columns. */
export function detectJsonColumns<R>(cols: readonly JsonCol<R>[], rows: readonly R[], detect = true): Record<string, true> {
  const out: Record<string, true> = {};
  for (const c of cols) {
    if (c.json === false || !c.value || c.render || c.id.startsWith('__')) continue;
    if (c.json) { out[c.id] = true; continue; }
    if (!detect) continue;
    let seen = 0;
    for (const r of rows) {
      const v = c.value(r) as unknown;
      if (v === null || v === undefined || v === '') continue;
      if (jsonOf(v) !== undefined) { out[c.id] = true; break; }
      if (++seen >= JSON_SAMPLE) break;
    }
  }
  return out;
}

/** The column as the table shows it in a JSON mode: the value becomes the shown text, no wrapping, raw is monospace. The result carries a
 *  `__json` mark so the mode is applied once (by the module or by the table, never both). */
export function asJsonColumn<C extends { value?: (r: any) => CellValue; font?: 'mono'; wrap?: boolean | 'allowed' | 'default'; json?: JsonMode | false }>(c: C, mode: JsonMode): C {
  const raw = c.value!;
  return { ...c, value: (r: any) => jsonText(raw(r), mode) as CellValue, wrap: false, json: mode, font: mode === 'raw' ? 'mono' : c.font, __json: mode } as C;
}
/** True when asJsonColumn already applied a mode to this column. */
export const jsonApplied = (c: object): boolean => !!(c as { __json?: unknown }).__json;

/** The most lines any readable JSON cell of the first `sample` rows shows (1..JSON_MAX_LINES); 0 when no column is readable JSON. */
export function jsonLineCount<R>(cols: readonly JsonCol<R>[], rows: readonly R[], sample = 300): number {
  const jc = cols.filter((c) => c.json === 'readable' && c.value);
  if (!jc.length) return 0;
  let m = 1;
  const n = Math.min(rows.length, sample);
  for (let i = 0; i < n; i++) for (const c of jc) { const v = c.value!(rows[i]); if (typeof v === 'string' && v) m = Math.max(m, v.split('\n').length); }
  return Math.min(m, JSON_MAX_LINES);
}
