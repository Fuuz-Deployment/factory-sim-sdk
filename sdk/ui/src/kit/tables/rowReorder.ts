/*
 * rowReorder (pure): the arithmetic of moving one row. Used by DenseTable's row reorder (drag handle, Alt+Arrow Up / Down).
 *   moveItem     the array with the item at `from` moved so that it ends at index `to`
 *   dropIndex    where a row ends up when dropped before / after the row at `over`
 *   reorderBlock why reordering is unavailable right now (the displayed order is not the data order), or null
 */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const out = arr.slice();
  if (from < 0 || from >= out.length) return out;
  const t = Math.max(0, Math.min(out.length - 1, to));
  const [it] = out.splice(from, 1);
  out.splice(t, 0, it);
  return out;
}
/** Final index of the dragged row when it is dropped before / after the row `over` (both are indices in the data order). */
export function dropIndex(from: number, over: number, side: 'before' | 'after'): number {
  const insert = side === 'before' ? over : over + 1;
  return insert > from ? insert - 1 : insert;
}
export type ReorderState = { sorted: boolean; filtered: boolean; grouped: boolean; tree: boolean; limited: boolean };
export function reorderBlock(s: ReorderState): string | null {
  if (s.grouped) return 'Ungroup the rows to reorder them';
  if (s.tree) return 'Rows in a tree cannot be reordered';
  if (s.sorted) return 'Clear the sort to reorder rows';
  if (s.filtered) return 'Clear the filters to reorder rows';
  if (s.limited) return 'Rows are limited: reordering is off';
  return null;
}
