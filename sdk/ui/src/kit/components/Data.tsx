/* Data helpers: DataList (virtualized), KanbanBoard, MonthGrid/Calendar + DayAgenda, FileDropzone, CopyButton, Highlight, Truncate,
 * RelativeTime, FormatBytes, FormatDuration. Pure logic lives in format.ts, kanbanLogic.ts, treeLogic.ts (unit-tested). */
/* Limits (scale): datalist, kanban, monthgrid. Recommended / hard maximum, what happens beyond, and the pattern for bigger data are in limits.ts and LIMITS.md (measured with tools/scaleLab.cjs); the component warns once per instance and shows a small notice (onLimitExceeded) when data goes past the recommended size. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Menu from '@mui/material@5.18.0/Menu';
import MenuItem from '@mui/material@5.18.0/MenuItem';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import Typography from '@mui/material@5.18.0/Typography';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import { Icon, IconAction } from './icons';
import { copyText, focusRing, focusRingInset, sv, toStatus, useAnnouncer, useElementSize, useSizes, visuallyHidden } from './hooks';
import type { Tone } from './hooks';
import { addDays, addMonths, dayKey, formatBytes, formatDuration, formatRelative, isSameDay, matchesAccept, monthMatrix, relativeTick, splitMatches, startOfDay } from './format';
import type { DurationStyle } from './format';
import { canDrop, findCard, groupByColumn, keyboardTarget, moveInList, wipStatus } from './kanbanLogic';
import type { KCard } from './kanbanLogic';
import { virtualRange } from './treeLogic';
import { useVirtualList } from './useVirtualList';
import { autoScrollDelta, insertIndexAt } from './virtualLogic';
import type { VarHeights } from './virtualLogic';
import { useScaleCheck, ScaleNotice } from '../scaleNotice';
import type { ScaleResult } from '../limits';

/* ------------------------------------------------------------------ small text helpers */
export function RelativeTime({ date, live = true, now }: { date: Date | number | string; live?: boolean; now?: number }) {
  const ms = useMemo(() => (typeof date === 'number' ? date : new Date(date).getTime()), [date]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!live || now != null || !Number.isFinite(ms)) return undefined;
    const id = setTimeout(() => setTick((t) => t + 1), relativeTick(ms));
    return () => clearTimeout(id);
  }, [live, now, ms, tick]);
  if (!Number.isFinite(ms)) return <>-</>;
  return <time dateTime={new Date(ms).toISOString()} title={new Date(ms).toLocaleString()}>{formatRelative(ms, now ?? Date.now())}</time>;
}
export function FormatBytes({ value, si, digits }: { value: number; si?: boolean; digits?: number }) { return <span>{formatBytes(value, { si, digits })}</span>; }
export function FormatDuration({ ms, style, maxUnits }: { ms: number; style?: DurationStyle; maxUnits?: number }) { return <span title={formatDuration(ms, { style: 'long', maxUnits: 4 })}>{formatDuration(ms, { style, maxUnits })}</span>; }

export function Highlight({ text, query }: { text: string; query?: string }) {
  const parts = splitMatches(text, query || '');
  return <>{parts.map((p, i) => (p.match ? <mark key={i} style={{ background: 'var(--mes-bg-selected)', color: 'inherit', borderRadius: 2, padding: '0 1px', boxShadow: 'inset 0 -2px 0 var(--mes-indicator)' }}>{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

/** Truncates to `lines` and shows the full text in a tooltip, but only when it is actually cut off (focusable then, for keyboard users). */
export function Truncate({ children, lines = 1, sx }: { children: string; lines?: number; sx?: SxProps<Theme> }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const measure = useCallback(() => { const el = ref.current; if (el) setCut(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1); }, []);
  useEffect(() => { measure(); if (typeof ResizeObserver === 'undefined' || !ref.current) return undefined; const ro = new ResizeObserver(measure); ro.observe(ref.current); return () => ro.disconnect(); }, [measure, children]);
  const el = (
    <Box component="span" ref={ref} tabIndex={cut ? 0 : undefined} sx={{ display: lines > 1 ? '-webkit-box' : 'block', WebkitLineClamp: lines > 1 ? lines : undefined, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: lines > 1 ? 'normal' : 'nowrap', minWidth: 0, borderRadius: 0.5, ...focusRing, ...(sx as object) }}>{children}</Box>
  );
  return cut ? <Tooltip title={children} enterTouchDelay={0}>{el}</Tooltip> : el;
}

export function CopyButton({ value, label = 'Copy', size, iconSize = 18 }: { value: string; label?: string; size?: 'small' | 'medium' | 'large'; iconSize?: number }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <IconAction icon={done ? 'check' : 'copy'} label={done ? 'Copied' : label} size={size} iconSize={iconSize} color={done ? 'primary' : 'default'}
        onClick={async () => { if (await copyText(value)) { setDone(true); clearTimeout(timer.current); timer.current = setTimeout(() => setDone(false), 1400); } }} />
      <span role="status" style={visuallyHidden}>{done ? 'Copied to clipboard' : ''}</span>
    </>
  );
}

/* ------------------------------------------------------------------ DataList (virtualized listbox) */
export interface DataListProps<T> {
  /** Called once per instance when the data is beyond the measured recommended size (see limits.ts, LIMITS.md). */
  onLimitExceeded?: (r: ScaleResult) => void;
  items: T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, ctx: { index: number; selected: boolean; active: boolean }) => ReactNode;
  /** Fixed row height in px. Default: 56 (comfortable/compact) / 72 (touch). */
  rowHeight?: number;
  height?: number | string;
  selectedKey?: string | null;
  onSelect?: (item: T, index: number) => void;
  loading?: boolean;
  empty?: ReactNode;
  /** Called when scrolled within 3 rows of the end (infinite loading). */
  onEndReached?: () => void;
  'aria-label': string;
  divided?: boolean;
  sx?: SxProps<Theme>;
}
export function DataList<T>({ items, getKey, renderItem, rowHeight, height = 360, selectedKey, onSelect, loading, empty, onEndReached, divided = true, sx, onLimitExceeded, ...rest }: DataListProps<T>) {
  const { touch } = useSizes();
  const scaleRes = useScaleCheck('datalist', items.length, onLimitExceeded);
  const rh = rowHeight ?? (touch ? 72 : 56);
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [scrollTop, setScrollTop] = useState(0);
  const [active, setActive] = useState(0);
  const uid = useRef(`dl-${Math.random().toString(36).slice(2, 7)}`).current;
  const vh = size.height || (typeof height === 'number' ? height : 360);
  const r = virtualRange(items.length, rh, scrollTop, vh, 6);
  const ensure = (i: number) => {
    const el = ref.current; if (!el) return;
    const top = i * rh; if (top < el.scrollTop) el.scrollTop = top; else if (top + rh > el.scrollTop + el.clientHeight) el.scrollTop = top + rh - el.clientHeight;
  };
  const move = (i: number) => { const n = Math.max(0, Math.min(items.length - 1, i)); setActive(n); ensure(n); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const page = Math.max(1, Math.floor(vh / rh) - 1);
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(active + 1); break;
      case 'ArrowUp': e.preventDefault(); move(active - 1); break;
      case 'PageDown': e.preventDefault(); move(active + page); break;
      case 'PageUp': e.preventDefault(); move(active - page); break;
      case 'Home': e.preventDefault(); move(0); break;
      case 'End': e.preventDefault(); move(items.length - 1); break;
      case 'Enter': case ' ': if (items[active]) { e.preventDefault(); onSelect?.(items[active], active); } break;
      default:
    }
  };
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget; setScrollTop(el.scrollTop);
    if (onEndReached && el.scrollTop + el.clientHeight >= el.scrollHeight - rh * 3) onEndReached();
  };
  if (!items.length && !loading) return <Box sx={{ height, display: 'grid', placeItems: 'center', color: 'text.secondary', ...(sx as object) }}>{empty ?? <Typography variant="body2">Nothing to show</Typography>}</Box>;
  return (
    <>
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 0.5, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
    <Box ref={ref} role="listbox" tabIndex={0} aria-activedescendant={items[active] ? `${uid}-${active}` : undefined} aria-busy={loading || undefined} onKeyDown={onKey} onScroll={onScroll}
      sx={{ height, overflow: 'auto', position: 'relative', border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', backgroundColor: 'var(--mes-bg-card)', ...focusRing, ...(sx as object) }} {...rest}>
      <Box sx={{ height: r.total, position: 'relative' }}>
        <Box sx={{ position: 'absolute', top: r.offset, left: 0, right: 0 }}>
          {items.slice(r.start, r.end).map((item, k) => {
            const i = r.start + k;
            const key = getKey(item, i);
            const selected = selectedKey != null && selectedKey === key;
            return (
              <Box key={key} id={`${uid}-${i}`} role="option" aria-selected={selected} aria-setsize={items.length} aria-posinset={i + 1} onClick={() => { setActive(i); onSelect?.(item, i); }}
                sx={{ height: rh, boxSizing: 'border-box', display: 'flex', alignItems: 'center', px: 2, cursor: onSelect ? 'pointer' : 'default', borderBottom: divided ? '1px solid var(--mes-divider)' : 'none', backgroundColor: selected ? 'var(--mes-bg-selected)' : 'transparent', boxShadow: selected ? 'inset 3px 0 0 var(--mes-indicator)' : 'none', outline: i === active ? '2px solid var(--mes-focus)' : 'none', outlineOffset: -2, '&:hover': { backgroundColor: selected ? 'var(--mes-bg-selected)' : 'var(--mes-bg-hover)' }, '[role=listbox]:not(:focus) > * > * > &': { outline: 'none' } }}>
                <Box sx={{ minWidth: 0, flex: 1 }}>{renderItem(item, { index: i, selected, active: i === active })}</Box>
              </Box>
            );
          })}
        </Box>
      </Box>
      {loading ? <Box className="fz-skeleton" sx={{ position: 'sticky', bottom: 0, height: 4, borderRadius: 0 }} role="status" aria-label="Loading more" /> : null}
    </Box>
    </>
  );
}
export const List = DataList;

/* ------------------------------------------------------------------ KanbanBoard */
export interface KanbanColumn { id: string; title: ReactNode; wipLimit?: number; tone?: Tone }
export interface KanbanBoardProps<T extends KCard> {
  /** Called once per instance when the data is beyond the measured recommended size (see limits.ts, LIMITS.md). */
  onLimitExceeded?: (r: ScaleResult) => void;
  columns: KanbanColumn[];
  cards: T[];
  onChange: (cards: T[], move: { id: string; from: string; to: string; index: number }) => void;
  renderCard: (card: T, ctx: { grabbed: boolean; dragging: boolean }) => ReactNode;
  /** Plain-text label of a card for announcements and the Move menu. */
  cardLabel: (card: T) => string;
  /** Block moves into a full column (default: allow, but flag the column as over its WIP limit). */
  strictWip?: boolean;
  height?: number | string;
  emptyLabel?: string;
}
/** Columns with more cards than this are windowed (variable-height rows measured on mount, dragged / grabbed card pinned). */
export const KANBAN_VIRTUAL_MIN = 80;
function KanbanColumnBody({ colId, ids, pinned, register, lineIndex, dragIndex, renderRow }: { colId: string; ids: string[]; pinned: number[]; register: (el: HTMLElement | null, h: VarHeights | null) => void; lineIndex: number | null; dragIndex: number; renderRow: (i: number) => ReactNode }) {
  const v = useVirtualList({ count: ids.length, estimate: 76, keyOf: (i) => ids[i], pinned, overscan: 6 });
  useEffect(() => { register(v.scrollRef.current, v.heights); return () => register(null, null); }); // eslint-disable-line react-hooks/exhaustive-deps
  const lineTop = lineIndex == null ? null : v.offsetOf(Math.min(ids.length, lineIndex + (dragIndex >= 0 && dragIndex <= lineIndex ? 1 : 0)));
  return (
    <Box ref={v.scrollRef} data-kb-body data-virtual="true" data-col={colId} onScroll={v.onScroll} sx={{ flex: 1, overflowY: 'auto', px: 1, minHeight: 80, position: 'relative' }}>
      <Box sx={{ height: v.total + 8, position: 'relative' }}>
        {v.indices.map((i) => (
          <Box key={ids[i]} ref={v.measure(i)} sx={{ position: 'absolute', top: v.offsetOf(i), left: 0, right: 0, pb: 1 }}>{renderRow(i)}</Box>
        ))}
        {lineTop != null ? <Box aria-hidden sx={{ position: 'absolute', left: 0, right: 0, top: Math.max(0, lineTop - 5), height: 3, borderRadius: 2, backgroundColor: 'var(--mes-focus)', pointerEvents: 'none' }} /> : null}
      </Box>
    </Box>
  );
}

export function KanbanBoard<T extends KCard>({ columns, cards, onChange, renderCard, cardLabel, strictWip, height = 460, emptyLabel = 'No cards', onLimitExceeded }: KanbanBoardProps<T>) {
  const order = useMemo(() => columns.map((c) => c.id), [columns]);
  const scaleRes = useScaleCheck('kanban', cards.length, onLimitExceeded);
  const by = useMemo(() => groupByColumn(order, cards), [order, cards]);
  const limits = useMemo(() => Object.fromEntries(columns.map((c) => [c.id, c.wipLimit])), [columns]);
  const lookup = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const rootRef = useRef<HTMLDivElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: string; index: number } | null>(null);
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const snapshot = useRef<T[] | null>(null);
  const focusAfter = useRef<string | null>(null);
  const [live, announce] = useAnnouncer();
  const colTitle = (id: string) => { const c = columns.find((x) => x.id === id); return typeof c?.title === 'string' ? c.title : id; };
  const [menu, setMenu] = useState<{ el: HTMLElement; id: string } | null>(null);

  useEffect(() => {
    if (!focusAfter.current) return;
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(focusAfter.current)}"]`);
    focusAfter.current = null;
    el?.focus();
  }, [cards]);

  const apply = (id: string, to: string, index: number, say: boolean) => {
    const from = findCard(by, id); if (!from) return false;
    if (!canDrop(by, id, to, limits, !!strictWip)) { announce(`${colTitle(to)} is at its WIP limit of ${limits[to]}. Move blocked.`); return false; }
    const next = moveInList(cards, order, id, to, index);
    if (next.every((c, i) => c === cards[i])) return false;
    onChange(next, { id, from: from.columnId, to, index });
    focusAfter.current = id;
    if (say) { const len = (by[to]?.length || 0) + (from.columnId === to ? 0 : 1); announce(`${cardLabel(lookup.get(id)!)} moved to ${colTitle(to)}, position ${Math.min(index, len - 1) + 1} of ${len}.`); }
    return true;
  };

  const onCardKey = (e: KeyboardEvent<HTMLElement>, card: T) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (grabbed === card.id) { setGrabbed(null); snapshot.current = null; announce(`Dropped ${cardLabel(card)} in ${colTitle(card.columnId)}.`); }
      else { setGrabbed(card.id); snapshot.current = cards; const p = findCard(by, card.id)!; announce(`Picked up ${cardLabel(card)}, ${colTitle(p.columnId)} position ${p.index + 1} of ${by[p.columnId].length}. Use arrow keys to move, Space to drop, Escape to cancel.`); }
      return;
    }
    if (grabbed !== card.id) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (snapshot.current) { onChange(snapshot.current as T[], { id: card.id, from: card.columnId, to: card.columnId, index: 0 }); focusAfter.current = card.id; } setGrabbed(null); snapshot.current = null; announce('Move cancelled.'); return; }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const t = keyboardTarget(by, order, card.id, e.key as any);
      if (t) apply(card.id, t.columnId, t.index, true);
    }
  };

  /* Virtualized columns register their scroller + height tree so the drop index and auto-scroll work without every card in the DOM. */
  const bodies = useRef<Record<string, { el: HTMLElement | null; h: VarHeights | null }>>({});
  const insertIndex = (colEl: HTMLElement, y: number, id: string | null, col: string) => {
    const b = bodies.current[col];
    if (b?.h && b.el) {
      const ids = by[col] || [];
      const di = id ? ids.indexOf(id) : -1;
      return insertIndexAt(b.h, y - b.el.getBoundingClientRect().top + b.el.scrollTop, di >= 0 ? di : null);
    }
    const els = Array.from(colEl.querySelectorAll<HTMLElement>('[data-card-id]')).filter((n) => n.dataset.cardId !== id);
    let idx = els.length;
    for (let i = 0; i < els.length; i++) { const r = els[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { idx = i; break; } }
    return idx;
  };
  /* Auto-scroll while dragging near the top / bottom of a column or the left / right edge of the board (dragover repeats about every 50 ms). */
  const autoScroll = (e: DragEvent<HTMLElement>, col: string) => {
    const body = (bodies.current[col]?.el as HTMLElement | null) || (e.currentTarget.querySelector('[data-kb-body]') as HTMLElement | null);
    if (body) { const r = body.getBoundingClientRect(); const d = autoScrollDelta(e.clientY, r.top, r.bottom); if (d) body.scrollTop += d; }
    const root = rootRef.current;
    if (root) { const r = root.getBoundingClientRect(); const d = autoScrollDelta(e.clientX, r.left, r.right, 56, 22); if (d) root.scrollLeft += d; }
  };
  const dragOver = (e: DragEvent<HTMLElement>, col: string) => {
    if (!dragId) return;
    e.preventDefault();
    autoScroll(e, col);
    const ok = canDrop(by, dragId, col, limits, !!strictWip);
    e.dataTransfer.dropEffect = ok ? 'move' : 'none';
    setOver(ok ? { col, index: insertIndex(e.currentTarget, e.clientY, dragId, col) } : null);
  };
  const drop = (e: DragEvent<HTMLElement>, col: string) => {
    e.preventDefault();
    if (dragId && over) apply(dragId, col, over.index, true);
    setDragId(null); setOver(null);
  };

  const cardEl = (id: string, i: number, ids: string[], col: KanbanColumn) => {
    const card = lookup.get(id)!;
    const isGrab = grabbed === id;
    return (
      <Box data-card-id={id} draggable tabIndex={0} role="group" aria-roledescription="draggable card" aria-label={`${cardLabel(card)}, ${col.title}, ${i + 1} of ${ids.length}${isGrab ? ', grabbed' : ''}`}
                      onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }} onDragEnd={() => { setDragId(null); setOver(null); }}
                      onKeyDown={(e) => onCardKey(e, card)}
                      sx={{ position: 'relative', cursor: 'grab', opacity: dragId === id ? 0.4 : 1, borderRadius: 'var(--mes-radius-card)', outline: isGrab ? '3px solid var(--mes-focus)' : 'none', outlineOffset: 1, boxShadow: isGrab ? 'var(--mes-lift-2)' : undefined, transform: isGrab ? 'scale(1.015)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease), box-shadow var(--mes-dur-fast) var(--mes-ease)', ...focusRing, '&:active': { cursor: 'grabbing' } }}>
                      {renderCard(card, { grabbed: isGrab, dragging: dragId === id })}
                      <Box sx={{ position: 'absolute', top: 2, right: 2 }}>
                        <IconAction icon="more-vert" label={`Move ${cardLabel(card)} to column`} size="small" iconSize={16} tooltip={false} aria-haspopup="menu" onClick={(e) => setMenu({ el: e.currentTarget, id })} />
                      </Box>
                    </Box>
    );
  };

  return (
    <>
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 0.5, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
    <Box ref={rootRef} sx={{ display: 'flex', gap: 1.5, overflowX: 'auto', alignItems: 'stretch', height, pb: 1 }}>
      <span role="status" aria-live="assertive" style={visuallyHidden}>{live}</span>
      {columns.map((col) => {
        const ids = by[col.id] || [];
        const w = wipStatus(ids.length, col.wipLimit);
        const wc = w === 'over' ? sv('error') : w === 'at' ? sv('warning') : null;
        const tone = col.tone ? sv(toStatus(col.tone)) : null;
        return (
          <Box key={col.id} role="group" aria-label={`${typeof col.title === 'string' ? col.title : col.id}, ${ids.length} card${ids.length === 1 ? '' : 's'}${col.wipLimit ? `, WIP limit ${col.wipLimit}` : ''}${w === 'over' ? ', over limit' : ''}`}
            onDragOver={(e) => dragOver(e, col.id)} onDrop={(e) => drop(e, col.id)} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o?.col === col.id ? null : o)); }}
            sx={{ flex: '0 0 296px', minWidth: 260, display: 'flex', flexDirection: 'column', backgroundColor: 'var(--mes-bg-row-alt)', border: '1px solid', borderColor: over?.col === col.id ? 'var(--mes-focus)' : wc ? wc.border : 'var(--mes-divider)', borderTop: `4px solid ${tone ? tone.graphic : 'var(--mes-border-strong)'}`, borderRadius: 'var(--mes-radius-card)', transition: 'border-color var(--mes-dur-fast) var(--mes-ease)' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1 }}>
              <Typography variant="subtitle2" component="h4" sx={{ flex: 1 }} noWrap>{col.title}</Typography>
              <Box component="span" sx={{ fontSize: 12, fontWeight: 700, px: 0.875, py: 0.25, borderRadius: 999, backgroundColor: wc ? wc.soft : 'var(--mes-bg-table-header)', color: wc ? wc.fg : 'text.primary', border: `1px solid ${wc ? wc.border : 'var(--mes-divider)'}` }}>
                {ids.length}{col.wipLimit ? ` / ${col.wipLimit}` : ''}
              </Box>
            </Box>
            {ids.length > KANBAN_VIRTUAL_MIN ? (
              <KanbanColumnBody colId={col.id} ids={ids} pinned={[ids.indexOf(dragId ?? '\u0000'), ids.indexOf(grabbed ?? '\u0000')]} register={(el, h) => { bodies.current[col.id] = { el, h }; }}
                lineIndex={over?.col === col.id ? over.index : null} dragIndex={dragId ? ids.indexOf(dragId) : -1}
                renderRow={(i) => cardEl(ids[i], i, ids, col)} />
            ) : (
            <Box data-kb-body sx={{ flex: 1, overflowY: 'auto', px: 1, pb: 1, display: 'flex', flexDirection: 'column', gap: 1, minHeight: 80 }} ref={(el: HTMLElement | null) => { bodies.current[col.id] = { el, h: null }; }}>
              {ids.map((id, i) => (
                <Box key={id} sx={{ display: 'contents' }}>
                  {over?.col === col.id && over.index === i && dragId !== id ? <Box aria-hidden sx={{ height: 3, borderRadius: 2, backgroundColor: 'var(--mes-focus)', flex: 'none' }} /> : null}
                  {cardEl(id, i, ids, col)}
                </Box>
              ))}
              {over?.col === col.id && over.index >= ids.filter((x) => x !== dragId).length ? <Box aria-hidden sx={{ height: 3, borderRadius: 2, backgroundColor: 'var(--mes-focus)', flex: 'none' }} /> : null}
              {!ids.length ? <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>{emptyLabel}</Typography> : null}
            </Box>
            )}
          </Box>
        );
      })}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)} MenuListProps={{ 'aria-label': 'Move to column' }}>
        {menu ? columns.map((c) => {
          const cur = lookup.get(menu.id)?.columnId === c.id;
          const blocked = !canDrop(by, menu.id, c.id, limits, !!strictWip);
          return <MenuItem key={c.id} disabled={cur || blocked} onClick={() => { const id = menu.id; setMenu(null); apply(id, c.id, (by[c.id] || []).length, true); }}>{typeof c.title === 'string' ? c.title : c.id}{blocked && !cur ? ' (WIP limit)' : ''}</MenuItem>;
        }) : null}
      </Menu>
    </Box>
    </>
  );
}

/* ------------------------------------------------------------------ Calendar: MonthGrid + DayAgenda */
export interface CalEvent { id: string; title: string; start: Date; end?: Date; tone?: Tone; allDay?: boolean; detail?: string }
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export interface MonthGridProps { month: Date; onMonthChange: (m: Date) => void; events?: CalEvent[]; selectedDate?: Date; onSelectDate?: (d: Date) => void; weekStartsOn?: 0 | 1; today?: Date; maxEvents?: number; /** Called once per instance when the data is beyond the measured recommended size (see limits.ts, LIMITS.md). */ onLimitExceeded?: (r: ScaleResult) => void }
export function MonthGrid({ month, onMonthChange, events = [], selectedDate, onSelectDate, weekStartsOn = 0, today = new Date(), maxEvents = 3, onLimitExceeded }: MonthGridProps) {
  const { touch } = useSizes();
  const scaleRes = useScaleCheck('monthgrid', events.length, onLimitExceeded);
  const weeks = useMemo(() => monthMatrix(month.getFullYear(), month.getMonth(), weekStartsOn), [month, weekStartsOn]);
  const byDay = useMemo(() => { const m = new Map<string, CalEvent[]>(); events.forEach((e) => { const k = dayKey(e.start); (m.get(k) || m.set(k, []).get(k)!).push(e); }); m.forEach((v) => v.sort((a, b) => a.start.getTime() - b.start.getTime())); return m; }, [events]);
  const [focus, setFocus] = useState<Date>(selectedDate || startOfDay(today));
  const gridRef = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(false);
  const focusIn = isSameDay(focus, startOfDay(focus)) && focus.getMonth() === month.getMonth() && focus.getFullYear() === month.getFullYear() ? focus : new Date(month.getFullYear(), month.getMonth(), 1);
  useEffect(() => { if (moved) { gridRef.current?.querySelector<HTMLElement>(`[data-day="${dayKey(focus)}"]`)?.focus(); } }, [focus, moved, month]);
  const go = (d: Date) => { setMoved(true); setFocus(d); if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) onMonthChange(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const onKey = (e: KeyboardEvent<HTMLElement>, d: Date) => {
    const map: Record<string, Date> = { ArrowLeft: addDays(d, -1), ArrowRight: addDays(d, 1), ArrowUp: addDays(d, -7), ArrowDown: addDays(d, 7), PageUp: addMonths(d, -1), PageDown: addMonths(d, 1) };
    if (e.key === 'PageUp' || e.key === 'PageDown') { const t = map[e.key]; const dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); map[e.key] = new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), dim)); }
    if (map[e.key]) { e.preventDefault(); go(map[e.key]); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDate?.(d); }
  };
  const labels = Array.from({ length: 7 }, (_, i) => DOW[(i + weekStartsOn) % 7]);
  const title = month.toLocaleDateString([], { month: 'long', year: 'numeric' });
  return (
    <>
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 0.5, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
    <Box className="fz-card" sx={{ overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.5, py: 1, borderBottom: '1px solid var(--mes-divider)' }}>
        <Typography variant="subtitle1" component="h3" sx={{ flex: 1 }} aria-live="polite">{title}</Typography>
        <Button size="small" variant="outlined" onClick={() => { onMonthChange(new Date(today.getFullYear(), today.getMonth(), 1)); go(startOfDay(today)); }}>Today</Button>
        <IconAction icon="chevron-left" label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))} />
        <IconAction icon="chevron-right" label="Next month" onClick={() => onMonthChange(addMonths(month, 1))} />
      </Box>
      <Box ref={gridRef} role="grid" aria-label={title} sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
        <Box role="row" sx={{ display: 'contents' }}>
          {labels.map((l) => <Box key={l} role="columnheader" sx={{ textAlign: 'center', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'text.secondary', py: 0.75, backgroundColor: 'var(--mes-bg-table-header)', borderBottom: '1px solid var(--mes-divider)' }}>{l}</Box>)}
        </Box>
        {weeks.map((w, wi) => (
          <Box role="row" key={wi} sx={{ display: 'contents' }}>
            {w.map(({ date, inMonth }) => {
              const k = dayKey(date);
              const evs = byDay.get(k) || [];
              const isToday = isSameDay(date, today);
              const sel = selectedDate && isSameDay(date, selectedDate);
              const tab = isSameDay(date, focusIn);
              return (
                <Box key={k} role="gridcell" aria-selected={sel || undefined} sx={{ p: 0, borderRight: '1px solid var(--mes-divider)', borderBottom: '1px solid var(--mes-divider)', '&:nth-of-type(7n)': { borderRight: 0 } }}>
                  <Box component="button" type="button" data-day={k} tabIndex={tab ? 0 : -1} onClick={() => { setFocus(date); onSelectDate?.(date); }} onKeyDown={(e) => onKey(e, date)}
                    aria-label={`${date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${isToday ? ', today' : ''}, ${evs.length ? `${evs.length} event${evs.length === 1 ? '' : 's'}` : 'no events'}`}
                    sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 0.25, width: '100%', minHeight: touch ? 96 : 84, p: 0.75, cursor: 'pointer', backgroundColor: sel ? 'var(--mes-bg-selected)' : inMonth ? 'transparent' : 'var(--mes-bg-row-alt)', opacity: inMonth ? 1 : 0.65, ...focusRingInset, '&:hover': { backgroundColor: sel ? 'var(--mes-bg-selected)' : 'var(--mes-bg-hover)' } }}>
                    <Box component="span" sx={{ alignSelf: 'flex-start', minWidth: 24, height: 24, display: 'grid', placeItems: 'center', borderRadius: 999, fontSize: 13, fontWeight: isToday ? 700 : 500, px: 0.5, ...(isToday ? { backgroundColor: 'var(--mes-primary-dark)', color: 'var(--mes-bg-card)' } : null) }}>{date.getDate()}</Box>
                    {evs.slice(0, maxEvents).map((e) => { const c = sv(toStatus(e.tone || 'info')); return <Box component="span" key={e.id} sx={{ display: 'block', fontSize: 11, lineHeight: '16px', px: 0.5, borderRadius: 0.5, backgroundColor: c.soft, color: c.fg, borderLeft: `3px solid ${c.graphic}`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</Box>; })}
                    {evs.length > maxEvents ? <Box component="span" sx={{ fontSize: 11, color: 'text.secondary', px: 0.5 }}>+{evs.length - maxEvents} more</Box> : null}
                  </Box>
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>
    </Box>
    </>
  );
}
export const Calendar = MonthGrid;

export interface DayAgendaProps { date: Date; events: CalEvent[]; now?: Date; onEventClick?: (e: CalEvent) => void; emptyLabel?: string }
export function DayAgenda({ date, events, now = new Date(), onEventClick, emptyLabel = 'Nothing scheduled' }: DayAgendaProps) {
  const day = events.filter((e) => isSameDay(e.start, date));
  const allDay = day.filter((e) => e.allDay);
  const timed = day.filter((e) => !e.allDay).sort((a, b) => a.start.getTime() - b.start.getTime());
  const isToday = isSameDay(date, now);
  const nowIdx = isToday ? timed.findIndex((e) => e.start.getTime() > now.getTime()) : -1;
  const marker = (
    <Box key="now" role="separator" aria-label={`Now, ${fmtTime(now)}`} sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'var(--mes-status-error-fg)' }}>
      <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: 'var(--mes-status-error-graphic)' }} /><Typography variant="caption" sx={{ fontWeight: 700 }}>Now {fmtTime(now)}</Typography><Box aria-hidden sx={{ flex: 1, height: 2, backgroundColor: 'var(--mes-status-error-graphic)' }} />
    </Box>
  );
  const row = (e: CalEvent) => {
    const c = sv(toStatus(e.tone || 'info'));
    const inner = (<>
      <Box sx={{ width: 84, flex: 'none', fontSize: 12, color: 'text.secondary', pt: '2px' }}>{e.allDay ? 'All day' : <>{fmtTime(e.start)}{e.end ? <><br />{formatDuration(e.end.getTime() - e.start.getTime(), { maxUnits: 2 })}</> : null}</>}</Box>
      <Box sx={{ flex: 1, minWidth: 0, pl: 1.25, borderLeft: `4px solid ${c.graphic}` }}><Typography variant="subtitle2">{e.title}</Typography>{e.detail ? <Typography variant="caption" color="text.secondary">{e.detail}</Typography> : null}</Box>
    </>);
    return onEventClick ? <Box component="button" type="button" key={e.id} onClick={() => onEventClick(e)} sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', p: 1, borderRadius: 1, cursor: 'pointer', ...focusRing, '&:hover': { backgroundColor: 'var(--mes-bg-hover)' } }}>{inner}</Box> : <Box key={e.id} sx={{ display: 'flex', p: 1 }}>{inner}</Box>;
  };
  return (
    <Box className="fz-card" sx={{ p: 1.5 }}>
      <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>{date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}{isToday ? ' (today)' : ''}</Typography>
      {!day.length ? <Typography variant="body2" color="text.secondary">{emptyLabel}</Typography> : (
        <Box sx={{ display: 'grid', gap: 0.5 }}>
          {allDay.map(row)}
          {timed.map((e, i) => (<Box key={e.id} sx={{ display: 'contents' }}>{nowIdx === i ? marker : null}{row(e)}</Box>))}
          {isToday && nowIdx === -1 && timed.length ? marker : null}
        </Box>
      )}
    </Box>
  );
}

/* ------------------------------------------------------------------ FileDropzone */
export interface FileDropzoneProps { accept?: string; multiple?: boolean; maxSize?: number; maxFiles?: number; disabled?: boolean; label?: ReactNode; hint?: ReactNode; onFiles: (files: File[]) => void; onReject?: (rejected: { file: File; reason: string }[]) => void }
export function FileDropzone({ accept, multiple = true, maxSize, maxFiles, disabled, label = 'Drop files here or click to browse', hint, onFiles, onReject }: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<{ file: File; reason: string }[]>([]);
  const take = (list: FileList | File[] | null) => {
    if (!list || disabled) return;
    const ok: File[] = []; const bad: { file: File; reason: string }[] = [];
    Array.from(list).forEach((f) => {
      if (!matchesAccept(f.name, f.type, accept)) bad.push({ file: f, reason: `Type not allowed (${accept})` });
      else if (maxSize != null && f.size > maxSize) bad.push({ file: f, reason: `Larger than ${formatBytes(maxSize)}` });
      else ok.push(f);
    });
    const base = multiple ? files : [];
    let next = [...base, ...ok];
    if (maxFiles != null && next.length > maxFiles) { ok.slice(Math.max(0, maxFiles - base.length)).forEach((f) => bad.push({ file: f, reason: `Limit of ${maxFiles} files` })); next = next.slice(0, maxFiles); }
    setFiles(next); setRejected(bad);
    if (ok.length) onFiles(next);
    if (bad.length) onReject?.(bad);
  };
  const remove = (i: number) => { const n = files.filter((_, k) => k !== i); setFiles(n); onFiles(n); };
  return (
    <Box>
      <Box role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled || undefined} aria-label={typeof label === 'string' ? label : 'Add files'}
        onClick={() => !disabled && inputRef.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files); }}
        sx={{ display: 'grid', placeItems: 'center', textAlign: 'center', gap: 0.75, p: 3, minHeight: 120, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, borderRadius: 'var(--mes-radius-card)', border: '2px dashed', borderColor: drag ? 'var(--mes-focus)' : 'var(--mes-border-control)', backgroundColor: drag ? 'var(--mes-bg-hover)' : 'var(--mes-bg-card)', transition: 'background-color var(--mes-dur-fast) var(--mes-ease), border-color var(--mes-dur-fast) var(--mes-ease)', ...focusRing, '&:hover': { backgroundColor: 'var(--mes-bg-hover)' } }}>
        <Icon name="upload" size={28} color={drag ? 'var(--mes-focus)' : undefined} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{label}</Typography>
        {hint ? <Typography variant="caption" color="text.secondary">{hint}</Typography> : null}
        <input ref={inputRef} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      </Box>
      {rejected.length ? <Box role="alert" sx={{ mt: 1, color: 'var(--mes-status-error-fg)', fontSize: 13 }}>{rejected.map((r, i) => <div key={i}><b>{r.file.name}</b>: {r.reason}</div>)}</Box> : null}
      {files.length ? (
        <Box component="ul" aria-label="Selected files" sx={{ listStyle: 'none', m: 0, mt: 1, p: 0, display: 'grid', gap: 0.5 }}>
          {files.map((f, i) => (
            <Box component="li" key={f.name + i} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 0.5, pl: 1, border: '1px solid var(--mes-divider)', borderRadius: 1, backgroundColor: 'var(--mes-bg-card)' }}>
              <Icon name="file" size={18} /><Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>{f.name}</Typography><Typography variant="caption" color="text.secondary">{formatBytes(f.size)}</Typography>
              <IconAction icon="close" label={`Remove ${f.name}`} size="small" iconSize={16} onClick={() => remove(i)} />
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}
