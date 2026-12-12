/* Pure fuzzy subsequence scorer for the command palette (and any quick-filter). No DOM, unit-tested in fuzzy.test.ts.
 * Every query character must appear in order. Score rewards: match at start, word boundaries (incl. camelCase), runs of
 * consecutive characters; it penalizes gaps. Dynamic programming picks the best alignment, so "wo" in "Work Orders"
 * prefers the W and O at word starts over a sloppy later alignment. */

export interface FuzzyMatch { score: number; indices: number[] }

const isWordChar = (c: string) => /[a-z0-9]/i.test(c);

function boundaryBonus(text: string, j: number): number {
  if (j === 0) return 8;
  const prev = text[j - 1];
  const cur = text[j];
  if (!isWordChar(prev)) return 6;
  if (prev === prev.toLowerCase() && prev !== prev.toUpperCase() && cur !== cur.toLowerCase()) return 5; // camelCase hump
  return 0;
}

/** Returns null when `query` is not a subsequence of `text`. An empty query matches everything with score 0. */
export function fuzzyScore(query: string, text: string): FuzzyMatch | null {
  const q = query.replace(/\s+/g, '').toLowerCase();
  if (!q) return { score: 0, indices: [] };
  // lower-case per UTF-16 unit so indices always map 1:1 onto `text` (toLowerCase can change string length, e.g. "İ")
  let t = '';
  for (let i = 0; i < text.length; i++) { const l = text[i].toLowerCase(); t += l.length === 1 ? l : text[i]; }
  const m = q.length;
  const n = t.length;
  if (m > n) return null;
  if (n * m > 20000) return greedy(q, t, text);
  const NEG = -1e9;
  const score: number[][] = Array.from({ length: m }, () => new Array(n).fill(NEG));
  const back: number[][] = Array.from({ length: m }, () => new Array(n).fill(-1));
  for (let j = 0; j < n; j++) if (t[j] === q[0]) score[0][j] = 1 + boundaryBonus(text, j) - Math.min(j, 10) * 0.15;
  for (let i = 1; i < m; i++) {
    for (let j = i; j < n; j++) {
      if (t[j] !== q[i]) continue;
      let best = NEG;
      let from = -1;
      for (let k = i - 1; k < j; k++) {
        const prev = score[i - 1][k];
        if (prev === NEG) continue;
        const gap = j - k - 1;
        const s = prev + 1 + boundaryBonus(text, j) + (gap === 0 ? 5 : -Math.min(gap, 6) * 0.5);
        if (s > best) { best = s; from = k; }
      }
      if (from >= 0) { score[i][j] = best; back[i][j] = from; }
    }
  }
  let end = -1;
  let top = NEG;
  for (let j = m - 1; j < n; j++) if (score[m - 1][j] > top) { top = score[m - 1][j]; end = j; }
  if (end < 0) return null;
  const indices: number[] = new Array(m);
  let j = end;
  for (let i = m - 1; i >= 0; i--) { indices[i] = j; j = back[i][j]; }
  // shorter candidates win ties: "Work Orders" beats "Work Order Templates" for "work"
  const lengthBonus = 6 / (1 + n * 0.1);
  const exact = t === q ? 20 : t.startsWith(q) ? 10 : 0;
  return { score: top + lengthBonus + exact, indices };
}

/** Linear fast path for very long strings (the O(m n^2) alignment would freeze the UI): earliest word-boundary-preferring subsequence. */
function greedy(q: string, t: string, text: string): FuzzyMatch | null {
  const indices: number[] = [];
  let from = 0;
  for (let i = 0; i < q.length; i++) {
    let hit = t.indexOf(q[i], from);
    if (hit < 0) return null;
    if (boundaryBonus(text, hit) === 0) { // look a short way ahead for a word start
      const lim = Math.min(t.length, hit + 40);
      for (let j = hit + 1; j < lim; j++) if (t[j] === q[i] && boundaryBonus(text, j) > 0) { hit = j; break; }
    }
    indices.push(hit); from = hit + 1;
  }
  let score = 0;
  indices.forEach((ix, k) => { score += 1 + boundaryBonus(text, ix) + (k && ix === indices[k - 1] + 1 ? 5 : 0); });
  return { score: score - Math.min(indices[0], 10) * 0.15, indices };
}

export interface Ranked<T> { item: T; score: number; /** index into the fields array that matched best */ field: number; indices: number[]; order: number }

/** Ranks `items` by their best-matching field (earlier fields weigh more). Non-matches are dropped; an empty query keeps input order. */
export function rankItems<T>(items: readonly T[], query: string, fields: (item: T) => string[]): Ranked<T>[] {
  const out: Ranked<T>[] = [];
  items.forEach((item, order) => {
    if (!query.trim()) { out.push({ item, score: 0, field: 0, indices: [], order }); return; }
    let best: Ranked<T> | null = null;
    fields(item).forEach((f, field) => {
      if (!f) return;
      const r = fuzzyScore(query, f);
      if (!r) return;
      const s = r.score * (field === 0 ? 1 : 0.6);
      if (!best || s > best.score) best = { item, score: s, field, indices: r.indices, order };
    });
    if (best) out.push(best);
  });
  return out.sort((a, b) => b.score - a.score || a.order - b.order);
}
