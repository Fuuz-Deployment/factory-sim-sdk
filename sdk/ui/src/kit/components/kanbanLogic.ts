/* Pure board logic for Kanban (tested in kanbanLogic.test.ts): grouping, moving, WIP limits, keyboard targets. */

export interface KCard { id: string; columnId: string }
export type ByColumn = Record<string, string[]>;

export function groupByColumn(columns: readonly string[], cards: readonly KCard[]): ByColumn {
  const by: ByColumn = {};
  columns.forEach((c) => { by[c] = []; });
  cards.forEach((c) => { (by[c.columnId] ||= []).push(c.id); });
  return by;
}

export interface Pos { columnId: string; index: number }
export const findCard = (by: ByColumn, id: string): Pos | null => {
  for (const col of Object.keys(by)) { const i = by[col].indexOf(id); if (i >= 0) return { columnId: col, index: i }; }
  return null;
};

/** Immutable move. `toIndex` is the index in the destination AFTER removal; clamped to [0, length]. Unknown card/column -> same object. */
export function moveCard(by: ByColumn, id: string, toColumn: string, toIndex: number): ByColumn {
  const from = findCard(by, id);
  if (!from || !by[toColumn]) return by;
  const next: ByColumn = {};
  for (const k of Object.keys(by)) next[k] = by[k].slice();
  next[from.columnId].splice(from.index, 1);
  const idx = Math.max(0, Math.min(toIndex, next[toColumn].length));
  next[toColumn].splice(idx, 0, id);
  if (from.columnId === toColumn && idx === from.index) return by;
  return next;
}

/** Applies a move to a flat card list, returning cards ordered by column order then position, with columnId updated. */
export function moveInList<T extends KCard>(cards: readonly T[], columns: readonly string[], id: string, toColumn: string, toIndex: number): T[] {
  const by = moveCard(groupByColumn(columns, cards), id, toColumn, toIndex);
  const lookup = new Map(cards.map((c) => [c.id, c]));
  const out: T[] = [];
  for (const col of columns) for (const cid of by[col] || []) { const c = lookup.get(cid)!; out.push(c.columnId === col ? c : { ...c, columnId: col }); }
  // cards whose column is not on the board (archived, filtered) are kept untouched at the end, never dropped
  const known = new Set(columns);
  for (const c of cards) if (!known.has(c.columnId)) out.push(c);
  return out;
}

export type WipStatus = 'none' | 'ok' | 'at' | 'over';
export function wipStatus(count: number, limit?: number | null): WipStatus {
  if (limit == null || limit <= 0) return 'none';
  if (count > limit) return 'over';
  if (count === limit) return 'at';
  return 'ok';
}

/** Whether a card may enter `toColumn`. Same-column reorders are always allowed; strict mode blocks entering a full column. */
export function canDrop(by: ByColumn, id: string, toColumn: string, limits: Record<string, number | undefined>, strict: boolean): boolean {
  const from = findCard(by, id);
  if (!from) return false;
  if (from.columnId === toColumn) return true;
  const limit = limits[toColumn];
  if (!strict || limit == null || limit <= 0) return true;
  return (by[toColumn]?.length ?? 0) < limit;
}

export type KbKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
/** Where a grabbed card goes for an arrow key (columns in `order`). null = nothing to do (edge of the board). */
export function keyboardTarget(by: ByColumn, order: readonly string[], id: string, key: KbKey): Pos | null {
  const pos = findCard(by, id);
  if (!pos) return null;
  const ci = order.indexOf(pos.columnId);
  if (key === 'ArrowUp') return pos.index > 0 ? { columnId: pos.columnId, index: pos.index - 1 } : null;
  if (key === 'ArrowDown') return pos.index < by[pos.columnId].length - 1 ? { columnId: pos.columnId, index: pos.index + 1 } : null;
  const nci = key === 'ArrowLeft' ? ci - 1 : ci + 1;
  if (nci < 0 || nci >= order.length) return null;
  const col = order[nci];
  return { columnId: col, index: Math.min(pos.index, by[col].length) };
}
