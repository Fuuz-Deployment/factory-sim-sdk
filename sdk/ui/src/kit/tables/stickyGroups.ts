/*
 * stickyGroups (pure): which group headings should stay at the top of a grouped table.
 *   groupIndex   the positions of the group items of a list and each one's enclosing group
 *   stickyChain  the headings (outermost first) of the group(s) the first visible row belongs to that have scrolled out of the rendered window
 */
export type GroupIndex = { at: number[]; depth: number[]; parent: number[] };
export function groupIndex(kinds: ArrayLike<{ kind: string; depth: number }>): GroupIndex {
  const at: number[] = [], depth: number[] = [], parent: number[] = [];
  const stack: number[] = []; // positions (in `at`) of the open groups by depth
  for (let i = 0; i < kinds.length; i++) {
    const it = kinds[i];
    if (it.kind !== 'group') continue;
    stack.length = Math.min(stack.length, it.depth);
    parent.push(it.depth > 0 && stack[it.depth - 1] !== undefined ? stack[it.depth - 1] : -1);
    stack[it.depth] = at.length;
    at.push(i); depth.push(it.depth);
  }
  return { at, depth, parent };
}
/** List positions of the headings to pin for a window starting at `first` (which may itself be a heading of depth `firstDepth`): only headings BEFORE `first`, outermost first. */
export function stickyChain(g: GroupIndex, first: number, firstDepth = Infinity): number[] {
  let lo = 0, hi = g.at.length - 1, pos = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (g.at[m] < first) { pos = m; lo = m + 1; } else hi = m - 1; }
  const out: number[] = [];
  for (let p = pos; p >= 0; p = g.parent[p]) if (g.depth[p] < firstDepth) out.unshift(g.at[p]);
  return out;
}
