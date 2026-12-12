/* Pure tree + virtualization logic (tested in treeLogic.test.ts): flatten for rendering, WAI-ARIA key navigation,
 * tri-state checkbox rollup, and the windowing math shared by TreeView and DataList. */

export interface TreeNodeLike { id: string; children?: TreeNodeLike[]; /** lazy: has children that are not loaded yet */ hasChildren?: boolean }
export type LazyChildren<T> = Record<string, T[] | undefined>;

export interface FlatRow<T extends TreeNodeLike> {
  id: string; node: T; depth: number; parentId: string | null; hasChildren: boolean; expanded: boolean;
  posInSet: number; setSize: number; index: number;
}

export const childrenOf = <T extends TreeNodeLike>(n: T, lazy?: LazyChildren<T>): T[] | undefined => (n.children as T[] | undefined) ?? lazy?.[n.id];
export const nodeHasChildren = <T extends TreeNodeLike>(n: T, lazy?: LazyChildren<T>): boolean => {
  const c = childrenOf(n, lazy);
  return c ? c.length > 0 : !!n.hasChildren;
};

export function flattenTree<T extends TreeNodeLike>(nodes: readonly T[], expanded: ReadonlySet<string>, lazy?: LazyChildren<T>): FlatRow<T>[] {
  const out: FlatRow<T>[] = [];
  const walk = (list: readonly T[], depth: number, parentId: string | null) => {
    list.forEach((node, i) => {
      const hc = nodeHasChildren(node, lazy);
      const isOpen = hc && expanded.has(node.id);
      out.push({ id: node.id, node, depth, parentId, hasChildren: hc, expanded: isOpen, posInSet: i + 1, setSize: list.length, index: out.length });
      if (isOpen) { const c = childrenOf(node, lazy); if (c) walk(c, depth + 1, node.id); }
    });
  };
  walk(nodes, 0, null);
  return out;
}

export type TreeKey = 'ArrowDown' | 'ArrowUp' | 'ArrowRight' | 'ArrowLeft' | 'Home' | 'End';
export interface TreeNav { focus?: string; expand?: string; collapse?: string }
/** WAI-ARIA treeview keyboard model. */
export function treeKeyNav<T extends TreeNodeLike>(rows: readonly FlatRow<T>[], currentId: string, key: TreeKey): TreeNav {
  const i = rows.findIndex((r) => r.id === currentId);
  if (i < 0) return rows.length ? { focus: rows[0].id } : {};
  const row = rows[i];
  switch (key) {
    case 'ArrowDown': return i < rows.length - 1 ? { focus: rows[i + 1].id } : {};
    case 'ArrowUp': return i > 0 ? { focus: rows[i - 1].id } : {};
    case 'Home': return { focus: rows[0].id };
    case 'End': return { focus: rows[rows.length - 1].id };
    case 'ArrowRight':
      if (row.hasChildren && !row.expanded) return { expand: row.id };
      if (row.expanded && rows[i + 1]?.parentId === row.id) return { focus: rows[i + 1].id };
      return {};
    case 'ArrowLeft':
      if (row.expanded) return { collapse: row.id };
      if (row.parentId) return { focus: row.parentId };
      return {};
  }
}

export type CheckState = 'checked' | 'unchecked' | 'mixed';
/** Leaf ids under a node (the node itself when it has no loaded children). */
export function leafIds<T extends TreeNodeLike>(n: T, lazy?: LazyChildren<T>): string[] {
  const c = childrenOf(n, lazy);
  if (!c || !c.length) return [n.id];
  return c.flatMap((k) => leafIds(k, lazy));
}
/** Tri-state for every node; `checked` holds leaf ids only. */
export function checkStates<T extends TreeNodeLike>(nodes: readonly T[], checked: ReadonlySet<string>, lazy?: LazyChildren<T>): Map<string, CheckState> {
  const out = new Map<string, CheckState>();
  const walk = (n: T): CheckState => {
    const c = childrenOf(n, lazy);
    let st: CheckState;
    if (!c || !c.length) st = checked.has(n.id) ? 'checked' : 'unchecked';
    else {
      const s = c.map(walk);
      st = s.every((x) => x === 'checked') ? 'checked' : s.every((x) => x === 'unchecked') ? 'unchecked' : 'mixed';
    }
    out.set(n.id, st);
    return st;
  };
  nodes.forEach(walk);
  return out;
}
/** Toggling a node checks all of its leaves unless they are all already checked (then unchecks them). */
export function toggleCheck<T extends TreeNodeLike>(nodes: readonly T[], checked: ReadonlySet<string>, id: string, lazy?: LazyChildren<T>): Set<string> {
  const find = (list: readonly T[]): T | undefined => { for (const n of list) { if (n.id === id) return n; const c = childrenOf(n, lazy); const f = c && find(c); if (f) return f; } return undefined; };
  const node = find(nodes);
  const next = new Set(checked);
  if (!node) return next;
  const leaves = leafIds(node, lazy);
  const all = leaves.every((l) => next.has(l));
  leaves.forEach((l) => (all ? next.delete(l) : next.add(l)));
  return next;
}

export interface VRange { start: number; end: number; offset: number; total: number }
/** Fixed-height windowing: rows [start, end) are rendered, `offset` is the top padding in px, `total` the full scroll height. */
export function virtualRange(count: number, rowHeight: number, scrollTop: number, viewHeight: number, overscan = 6): VRange {
  const total = count * rowHeight;
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0, offset: 0, total: 0 };
  const first = Math.min(count - 1, Math.floor(Math.max(0, scrollTop) / rowHeight));
  const visible = Math.ceil(Math.max(viewHeight, 0) / rowHeight) + 1;
  const start = Math.max(0, first - overscan);
  const end = Math.min(count, first + visible + overscan);
  return { start, end, offset: start * rowHeight, total };
}
