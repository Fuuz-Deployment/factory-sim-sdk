/*
 * columnGroups (pure): nested, collapsible column groups (MUI columnGroupingModel style) turned into header rows.
 *   ColumnGroup      { id, header, children: column id | ColumnGroup, collapsible?, defaultClosed? }
 *   showing          per column: 'open' = shown only while none of its groups is collapsed, 'closed' = shown only while one of them is, none = always
 *   buildHeaderRows  for the columns in display order -> one row of cells per group level (top row first). A group cell spans the visible columns
 *                    of one contiguous run (reordering columns can split a group into several cells); levels a column has no group at get an empty filler
 *                    cell. A collapsed group always keeps at least one column visible so its header (and the way to reopen it) never disappears.
 * No DOM, no React.
 */
export type ColumnGroup = { id: string; header: string; children: (string | ColumnGroup)[]; collapsible?: boolean; defaultClosed?: boolean };
export type GroupShowing = 'open' | 'closed';
export type HeaderCell = { key: string; /** group id; null for a filler cell */ id: string | null; label: string; span: number; collapsible: boolean; open: boolean };
export type HeaderRows = { rows: HeaderCell[][]; visible: ReadonlySet<string>; depth: number };

/** Groups from the older flat `column.group` label: one non-collapsible group per distinct label. */
export function legacyGroups(cols: readonly { id: string; group?: string }[]): ColumnGroup[] {
  const by = new Map<string, ColumnGroup>();
  for (const c of cols) if (c.group) { let g = by.get(c.group); if (!g) { g = { id: 'g:' + c.group, header: c.group, children: [] }; by.set(c.group, g); } g.children.push(c.id); }
  return Array.from(by.values());
}
/** Ids of the groups that start collapsed. */
export function initialClosed(model: readonly ColumnGroup[]): Set<string> {
  const out = new Set<string>();
  const walk = (gs: readonly (string | ColumnGroup)[]) => { for (const g of gs) if (typeof g !== 'string') { if (g.collapsible && g.defaultClosed) out.add(g.id); walk(g.children); } };
  walk(model);
  return out;
}
/** For every column id: its group chain, outermost first. A column listed twice keeps its first place. */
export function groupChains(model: readonly ColumnGroup[]): Map<string, ColumnGroup[]> {
  const out = new Map<string, ColumnGroup[]>();
  const walk = (items: readonly (string | ColumnGroup)[], chain: ColumnGroup[], seen: Set<string>) => {
    for (const it of items) {
      if (typeof it === 'string') { if (!out.has(it)) out.set(it, chain); continue; }
      if (seen.has(it.id)) continue; // a group that contains itself
      walk(it.children, [...chain, it], new Set(seen).add(it.id));
    }
  };
  walk(model, [], new Set());
  return out;
}

export function buildHeaderRows(model: readonly ColumnGroup[], order: readonly string[], closed: ReadonlySet<string>, showing: Readonly<Record<string, GroupShowing | undefined>> = {}): HeaderRows {
  const chains = groupChains(model);
  let visible = order.filter((id) => {
    const s = showing[id], chain = chains.get(id);
    if (!s || !chain || !chain.length) return true;
    const anyClosed = chain.some((g) => closed.has(g.id));
    return s === 'open' ? !anyClosed : anyClosed;
  });
  // keep every group's header reachable: a group whose columns are all hidden keeps its first column
  const have = new Set(visible);
  const byGroup = new Map<string, string[]>();
  for (const id of order) for (const g of chains.get(id) ?? []) { const a = byGroup.get(g.id); if (a) a.push(id); else byGroup.set(g.id, [id]); }
  let changed = false;
  for (const [gid, ids] of byGroup) {
    if (ids.some((i) => have.has(i))) continue;
    const chain = chains.get(ids[0])!, at = chain.findIndex((g) => g.id === gid);
    if (chain.slice(0, at).some((g) => closed.has(g.id))) continue; // hidden because an enclosing group is collapsed: that group keeps the header
    have.add(ids[0]); changed = true;
  }
  if (changed) visible = order.filter((id) => have.has(id));
  const depth = visible.reduce((m, id) => Math.max(m, chains.get(id)?.length ?? 0), 0);
  const rows: HeaderCell[][] = [];
  for (let level = 0; level < depth; level++) {
    const row: HeaderCell[] = [];
    for (const id of visible) {
      const g = chains.get(id)?.[level] ?? null;
      const last = row[row.length - 1];
      if (last && last.id === (g ? g.id : null)) { last.span++; continue; }
      row.push({ key: `${level}:${g ? g.id : 'none'}:${row.length}`, id: g ? g.id : null, label: g ? g.header : '', span: 1, collapsible: !!g?.collapsible, open: g ? !closed.has(g.id) : true });
    }
    rows.push(row);
  }
  return { rows, visible: new Set(visible), depth };
}
