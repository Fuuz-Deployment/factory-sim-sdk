/*
 * autosize (pure): the width each column needs to fit its content, MUI autosizeOptions style.
 *   includeHeaders (default true)   the heading text counts
 *   includeOutliers (default false) cells far wider than the typical cell (above Q3 + 1.5 x IQR, with 8+ cells) do not widen the column
 *   expand (default false)          when the columns together are narrower than the container, share the spare room in proportion
 *   columns                         only these column ids (others keep their width)
 *   sample (default 'head')         which rows the table measures: 'head' = the first 2,000; 'spread' = the MES table standard's best-fit sample
 *                                   (sampleTexts: the first 1,000, an even spread over the rest, plus the 50 longest texts, so a long outlier is not missed)
 * Inputs are measured text widths in px; the table measures them, this file only does the arithmetic (so it is testable without a DOM).
 */
export type AutosizeItem = { id: string; header: number; cells: number[]; min: number; max: number; /** width used when the column is not resized (for expand) */ current?: number };
export type AutosizeOptions = { columns?: string[]; includeHeaders?: boolean; includeOutliers?: boolean; expand?: boolean; padding?: number; /** inner width available to the data columns */ containerWidth?: number; sample?: 'head' | 'spread' };

export const SAMPLE_MAX = 2000;
/** The texts to measure (dataTable/bestFit.ts sampleTexts, unchanged): first max/2, an even spread over the rest, and the longest 50 by length. */
export function sampleTexts(texts: readonly string[], max = SAMPLE_MAX): string[] {
  if (texts.length <= max) return texts.slice();
  const head = texts.slice(0, max / 2);
  const step = (texts.length - max / 2) / (max / 2 - 50);
  const spread: string[] = [];
  for (let i = max / 2; i < texts.length && spread.length < max / 2 - 50; i += step) spread.push(texts[Math.floor(i)]);
  const longest = texts.map((t, i) => [t.length, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 50).map(([, i]) => texts[i]);
  return [...head, ...spread, ...longest];
}

export function dropOutliers(cells: number[]): number[] {
  if (cells.length < 8) return cells;
  const s = cells.slice().sort((a, b) => a - b);
  const q = (p: number) => { const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const q1 = q(0.25), q3 = q(0.75);
  const cap = q3 + 1.5 * (q3 - q1);
  return s.filter((x) => x <= cap);
}

export function autosizeWidths(items: AutosizeItem[], opts: AutosizeOptions = {}): Record<string, number> {
  const pad = opts.padding ?? 20, heads = opts.includeHeaders !== false;
  const only = opts.columns ? new Set(opts.columns) : null;
  const out: Record<string, number> = {};
  const target = items.filter((i) => !only || only.has(i.id));
  for (const it of target) {
    const cells = opts.includeOutliers ? it.cells : dropOutliers(it.cells);
    let widest = heads ? Math.max(0, it.header) : 0;
    for (const c of cells) if (c > widest) widest = c;
    out[it.id] = Math.min(it.max, Math.max(it.min, Math.ceil(widest + pad)));
  }
  if (opts.expand && opts.containerWidth && target.length) {
    const others = items.filter((i) => !target.includes(i)).reduce((s, i) => s + (i.current ?? i.min), 0);
    let room = opts.containerWidth - others - target.reduce((s, i) => s + out[i.id], 0);
    // grow in proportion, honoring max; repeat while room remains and some column can still grow
    for (let pass = 0; pass < 4 && room > 0.5; pass++) {
      const growable = target.filter((i) => out[i.id] < i.max);
      const total = growable.reduce((s, i) => s + out[i.id], 0);
      if (!growable.length || total <= 0) break;
      let used = 0;
      for (const i of growable) { const add = Math.min(i.max - out[i.id], Math.floor((room * out[i.id]) / total)); out[i.id] += add; used += add; }
      if (used <= 0) break;
      room -= used;
    }
  }
  return out;
}
