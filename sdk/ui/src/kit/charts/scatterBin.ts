/*
 * scatterBin: reducing dense scatter plots and dense bar charts to what the screen can show (pure, no DOM).
 *  - dedupeByCell: one mark per occupied pixel cell (keeps the first point of the cell and a count), so sparse outliers stay visible
 *  - densityGrid: 2-D histogram of pixel positions for the density-heatmap fallback, densityAt for the hover count
 *  - aggregateBars: bins a run of bar values into pixel-wide buckets with min / max / mean / sum
 */

export interface CellDedupe { index: number[]; count: number[]; }

/** First point per occupied cell (cell x cell px). `px`/`py` are pixel positions; non-finite points are skipped. */
export function dedupeByCell(px: ArrayLike<number>, py: ArrayLike<number>, cell: number): CellDedupe {
  const c = Math.max(0.5, cell);
  const seen = new Map<number, number>();
  const index: number[] = [], count: number[] = [];
  for (let i = 0; i < px.length; i++) {
    const x = px[i], y = py[i];
    if (!isFinite(x) || !isFinite(y)) continue;
    const key = Math.floor(x / c) * 1048576 + Math.floor(y / c);
    const at = seen.get(key);
    if (at === undefined) { seen.set(key, index.length); index.push(i); count.push(1); } else count[at]++;
  }
  return { index, count };
}

export interface Density { x: number; y: number; cell: number; cols: number; rows: number; counts: Uint32Array; max: number; total: number; }

/** 2-D histogram of pixel positions over the plot rectangle. */
export function densityGrid(px: ArrayLike<number>, py: ArrayLike<number>, rect: { x: number; y: number; w: number; h: number }, cell: number): Density {
  const c = Math.max(1, cell);
  const cols = Math.max(1, Math.ceil(rect.w / c)), rows = Math.max(1, Math.ceil(rect.h / c));
  const counts = new Uint32Array(cols * rows);
  let max = 0, total = 0;
  for (let i = 0; i < px.length; i++) {
    const x = px[i], y = py[i];
    if (!isFinite(x) || !isFinite(y)) continue;
    if (x < rect.x || y < rect.y || x > rect.x + rect.w || y > rect.y + rect.h) continue;
    const cx = Math.min(cols - 1, Math.floor((x - rect.x) / c)), cy = Math.min(rows - 1, Math.floor((y - rect.y) / c));
    const v = ++counts[cy * cols + cx];
    if (v > max) max = v;
    total++;
  }
  return { x: rect.x, y: rect.y, cell: c, cols, rows, counts, max, total };
}

/** Number of points in the cell under pixel (x, y); 0 outside the grid. */
export function densityAt(d: Density, x: number, y: number): number {
  const cx = Math.floor((x - d.x) / d.cell), cy = Math.floor((y - d.y) / d.cell);
  return cx < 0 || cy < 0 || cx >= d.cols || cy >= d.rows ? 0 : d.counts[cy * d.cols + cx];
}

/** 0..1 log-scaled intensity of a cell count (a single point is already visible, the maximum is 1). */
export function densityLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return max === 1 ? 1 : Math.min(1, 0.12 + 0.88 * (Math.log(count) / Math.log(max)));
}

export interface BarBucket { from: number; to: number; count: number; min: number; max: number; mean: number; sum: number; }

/** Bins ys[lo..hi] (inclusive) into at most `buckets` buckets of near-equal index span; non-finite values are ignored. */
export function aggregateBars(ys: ArrayLike<number>, lo: number, hi: number, buckets: number): BarBucket[] {
  const n = Math.max(0, hi - lo + 1);
  if (!n) return [];
  const b = Math.max(1, Math.min(buckets, n));
  const out: BarBucket[] = [];
  for (let k = 0; k < b; k++) {
    const from = lo + Math.floor((k * n) / b), to = lo + Math.floor(((k + 1) * n) / b) - 1;
    let min = Infinity, max = -Infinity, sum = 0, count = 0;
    for (let i = from; i <= to; i++) { const v = ys[i]; if (!isFinite(v)) continue; if (v < min) min = v; if (v > max) max = v; sum += v; count++; }
    out.push({ from, to, count, min: count ? min : NaN, max: count ? max : NaN, mean: count ? sum / count : NaN, sum });
  }
  return out;
}
