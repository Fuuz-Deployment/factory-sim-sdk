/* Navigation: PageHeader, TabsBar/TabPanel, SegmentedControl, SideNav, CommandPalette, Pagination, Accordion, TreeView, MenuButton. */
/* Limits (scale): treeview-expanded, commandpalette. Recommended / hard maximum, what happens beyond, and the pattern for bigger data are in limits.ts and LIMITS.md (measured with tools/scaleLab.cjs); the component warns once per instance and shows a small notice (onLimitExceeded) when data goes past the recommended size. */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Checkbox from '@mui/material@5.18.0/Checkbox';
import Collapse from '@mui/material@5.18.0/Collapse';
import Dialog from '@mui/material@5.18.0/Dialog';
import Menu from '@mui/material@5.18.0/Menu';
import MenuItem from '@mui/material@5.18.0/MenuItem';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import Typography from '@mui/material@5.18.0/Typography';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import { Icon, IconAction } from './icons';
import type { IconName } from './icons';
import { Breadcrumbs } from './Status';
import type { Crumb } from './Status';
import { Spinner } from './Feedback';
import { clamp, pageList } from './format';
import { rankItems } from './fuzzy';
import { checkStates, flattenTree, toggleCheck, treeKeyNav, virtualRange } from './treeLogic';
import type { CheckState, LazyChildren, TreeNodeLike } from './treeLogic';
import { focusRing, focusRingInset, safeGet, safeSet, useControllable, useElementSize, useSizes, visuallyHidden } from './hooks';
import { useScaleCheck, ScaleNotice } from '../scaleNotice';
import { countNodes } from '../safeMath';
import type { ScaleResult } from '../limits';

/** Brings `el` into view by scrolling ONLY `box` (never the page or other ancestors, unlike scrollIntoView). */
export function scrollWithin(box: HTMLElement, el: HTMLElement, axis: 'x' | 'y' = 'x', pad = 8) {
  const b = box.getBoundingClientRect(); const r = el.getBoundingClientRect();
  if (axis === 'x') { if (r.left < b.left + pad) box.scrollLeft += r.left - b.left - pad; else if (r.right > b.right - pad) box.scrollLeft += r.right - b.right + pad; }
  else { if (r.top < b.top) box.scrollTop += r.top - b.top; else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom; }
}

/* ------------------------------------------------------------------ PageHeader */
export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumbs?: Crumb[];
  actions?: ReactNode;
  /** A <TabsBar/> rendered under the title. */
  tabs?: ReactNode;
  /** Stick to the top of the scroll area and shrink once the page scrolls. */
  sticky?: boolean;
  /** Extra content under the title row (filters, status). */
  children?: ReactNode;
  sx?: SxProps<Theme>;
}
export function PageHeader({ title, subtitle, breadcrumbs, actions, tabs, sticky, children, sx }: PageHeaderProps) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [condensed, setCondensed] = useState(false);
  useEffect(() => {
    if (!sticky || !sentinel.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setCondensed(!e.isIntersecting), { threshold: [1] });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [sticky]);
  const small = sticky && condensed;
  return (
    <>
      {sticky ? <div ref={sentinel} aria-hidden style={{ height: 1, marginBottom: -1 }} /> : null}
      <Box component="header" sx={{ position: sticky ? 'sticky' : 'static', top: 0, zIndex: sticky ? 'var(--mes-z-sticky, 2)' as any : 'auto', backgroundColor: 'var(--mes-bg-page)', pt: small ? 1 : 2, borderBottom: tabs || small ? '1px solid var(--mes-divider)' : 'none', boxShadow: small ? 'var(--mes-lift-1)' : 'none', transition: 'padding var(--mes-dur-base) var(--mes-ease), box-shadow var(--mes-dur-base) var(--mes-ease)', ...(sx as object) }}>
        {breadcrumbs?.length && !small ? <Box sx={{ mb: 0.5 }}><Breadcrumbs items={breadcrumbs} /></Box> : null}
        <Box sx={{ display: 'flex', alignItems: small ? 'center' : 'flex-start', gap: 2, flexWrap: 'wrap', pb: tabs ? 0.5 : small ? 1 : 1.5 }}>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography variant={small ? 'h6' : 'h4'} component="h1" sx={{ transition: 'font-size var(--mes-dur-base) var(--mes-ease)' }} noWrap={small}>{title}</Typography>
            {subtitle && !small ? <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{subtitle}</Typography> : null}
          </Box>
          {actions ? <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</Box> : null}
        </Box>
        {children && !small ? <Box sx={{ pb: 1.5 }}>{children}</Box> : null}
        {tabs}
      </Box>
    </>
  );
}

/* ------------------------------------------------------------------ TabsBar */
export interface TabDef { id: string; label: ReactNode; count?: number; badge?: ReactNode; icon?: IconName; disabled?: boolean }
export interface TabsBarProps { tabs: TabDef[]; value: string; onChange: (id: string) => void; 'aria-label'?: string; idPrefix?: string; sx?: SxProps<Theme> }
export function TabsBar({ tabs, value, onChange, idPrefix = 'tabs', sx, ...rest }: TabsBarProps) {
  const { touch } = useSizes();
  const listRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const measure = useCallback(() => { const el = listRef.current; if (el) setEdge({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 }); }, []);
  useEffect(() => { measure(); const el = listRef.current; if (!el || typeof ResizeObserver === 'undefined') return undefined; const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect(); }, [measure, tabs.length]);
  useEffect(() => { const box = listRef.current; const el = box?.querySelector<HTMLElement>('[aria-selected="true"]'); if (box && el) scrollWithin(box, el, 'x'); }, [value, edge.left, edge.right]); // strip only (re-run when the arrow buttons change the strip width): never moves the page
  const enabled = tabs.filter((t) => !t.disabled);
  const onKey = (e: KeyboardEvent<HTMLElement>, id: string) => {
    const i = enabled.findIndex((t) => t.id === id);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % enabled.length; else if (e.key === 'ArrowLeft') n = (i - 1 + enabled.length) % enabled.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = enabled.length - 1;
    if (n < 0) return;
    e.preventDefault();
    onChange(enabled[n].id);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(enabled[n].id)}"]`)?.focus());
  };
  const scroll = (d: number) => listRef.current?.scrollBy({ left: d * 200, behavior: 'smooth' });
  return (
    <Box sx={{ position: 'relative', display: 'flex', alignItems: 'stretch', ...(sx as object) }}>
      {edge.left ? <IconAction icon="chevron-left" label="Scroll tabs left" size="small" onClick={() => scroll(-1)} sx={{ alignSelf: 'center' }} /> : null}
      <Box ref={listRef} role="tablist" aria-label={rest['aria-label']} onScroll={measure} sx={{ display: 'flex', overflowX: 'auto', flex: 1, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
        {tabs.map((t) => {
          const sel = t.id === value;
          return (
            <Box key={t.id} component="button" type="button" role="tab" id={`${idPrefix}-tab-${t.id}`} data-tab={t.id} aria-selected={sel} aria-controls={`${idPrefix}-panel-${t.id}`} disabled={t.disabled} tabIndex={sel ? 0 : -1}
              onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, t.id)}
              sx={{ all: 'unset', boxSizing: 'border-box', position: 'relative', flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 0.75, minHeight: touch ? 56 : 44, px: 2, cursor: 'pointer', fontSize: touch ? 16 : 14, fontWeight: sel ? 700 : 500, color: sel ? 'text.primary' : 'text.secondary', whiteSpace: 'nowrap', ...focusRingInset, '&::after': { content: '""', position: 'absolute', left: 8, right: 8, bottom: 0, height: 3, borderRadius: '3px 3px 0 0', backgroundColor: sel ? 'var(--mes-primary-graphic)' : 'transparent', transition: 'background-color var(--mes-dur-fast) var(--mes-ease)' }, '&:hover:not(:disabled)': { backgroundColor: 'var(--mes-bg-hover)', color: 'text.primary' }, '&:disabled': { opacity: 0.45, cursor: 'not-allowed' } }}>
              {t.icon ? <Icon name={t.icon} size={18} /> : null}{t.label}
              {t.count != null ? <Box component="span" sx={{ fontSize: 11, fontWeight: 700, px: 0.75, minWidth: 20, textAlign: 'center', borderRadius: 999, backgroundColor: sel ? 'var(--mes-primary-dark)' : 'var(--mes-bg-table-header)', color: sel ? 'var(--mes-bg-card)' : 'text.primary', lineHeight: '18px' }}>{t.count}</Box> : null}
              {t.badge}
            </Box>
          );
        })}
      </Box>
      {edge.right ? <IconAction icon="chevron-right" label="Scroll tabs right" size="small" onClick={() => scroll(1)} sx={{ alignSelf: 'center' }} /> : null}
    </Box>
  );
}
export function TabPanel({ idPrefix = 'tabs', id, value, children, keepMounted }: { idPrefix?: string; id: string; value: string; children: ReactNode; keepMounted?: boolean }) {
  const on = id === value;
  return <Box role="tabpanel" id={`${idPrefix}-panel-${id}`} aria-labelledby={`${idPrefix}-tab-${id}`} hidden={!on} tabIndex={0} sx={{ outline: 'none', ...focusRing }}>{on || keepMounted ? children : null}</Box>;
}

/* ------------------------------------------------------------------ SegmentedControl */
export interface SegmentOption { value: string; label: ReactNode; icon?: IconName; disabled?: boolean }
export function SegmentedControl({ options, value, onChange, size, fullWidth, ...rest }: { options: SegmentOption[]; value: string; onChange: (v: string) => void; size?: 'sm' | 'md'; fullWidth?: boolean; 'aria-label': string }) {
  const { touch, control } = useSizes();
  const ref = useRef<HTMLDivElement>(null);
  const enabled = options.filter((o) => !o.disabled);
  const h = touch ? 56 : size === 'sm' ? Math.min(control, 28) : control;
  const key = (e: KeyboardEvent<HTMLElement>, v: string) => {
    const i = enabled.findIndex((o) => o.value === v);
    let n = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % enabled.length; else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + enabled.length) % enabled.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = enabled.length - 1;
    if (n < 0) return;
    e.preventDefault(); onChange(enabled[n].value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(enabled[n].value)}"]`)?.focus());
  };
  return (
    <Box ref={ref} role="radiogroup" aria-label={rest['aria-label']} sx={{ display: fullWidth ? 'flex' : 'inline-flex', p: '3px', gap: '2px', borderRadius: 'var(--mes-radius-control)', backgroundColor: 'var(--mes-bg-table-header)', border: '1px solid var(--mes-border-control)' }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Box key={o.value} component="button" type="button" role="radio" aria-checked={sel} data-seg={o.value} disabled={o.disabled} tabIndex={sel ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={(e) => key(e, o.value)}
            sx={{ all: 'unset', boxSizing: 'border-box', flex: fullWidth ? 1 : 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.75, minHeight: h - 8, minWidth: touch ? 48 : 0, px: touch ? 2 : 1.5, borderRadius: 'calc(var(--mes-radius-control) - 1px)', cursor: 'pointer', fontSize: touch ? 16 : 13, fontWeight: sel ? 700 : 500, color: sel ? 'text.primary' : 'text.secondary', backgroundColor: sel ? 'var(--mes-bg-card)' : 'transparent', boxShadow: sel ? 'var(--mes-lift-1), inset 0 -3px 0 var(--mes-indicator)' : 'none', transition: 'background-color var(--mes-dur-fast) var(--mes-ease), box-shadow var(--mes-dur-fast) var(--mes-ease)', ...focusRing, '&:hover:not(:disabled)': { backgroundColor: sel ? 'var(--mes-bg-card)' : 'var(--mes-state-hover)', color: 'text.primary' }, '&:disabled': { opacity: 0.45, cursor: 'not-allowed' } }}>
            {o.icon ? <Icon name={o.icon} size={16} /> : null}{o.label}
          </Box>
        );
      })}
    </Box>
  );
}

/* ------------------------------------------------------------------ SideNav */
export interface NavItem { id: string; label: string; icon?: IconName; badge?: string | number; disabled?: boolean; children?: NavItem[] }
export interface NavSection { id?: string; title?: string; collapsible?: boolean; items: NavItem[] }
export interface SideNavProps { sections: NavSection[]; activeId: string; onSelect: (id: string) => void; collapsed?: boolean; onCollapsedChange?: (c: boolean) => void; header?: ReactNode; footer?: ReactNode; width?: number; collapsedWidth?: number; 'aria-label'?: string; sx?: SxProps<Theme> }
export function SideNav({ sections, activeId, onSelect, collapsed, onCollapsedChange, header, footer, width = 248, collapsedWidth = 64, sx, ...rest }: SideNavProps) {
  const { touch } = useSizes();
  const [isCollapsed, setCollapsed] = useControllable(collapsed, (() => { try { return !!window.matchMedia?.('(max-width: 600px)').matches; } catch { return false; } })(), onCollapsedChange); // phones start icon-only
  const [closedSections, setClosedSections] = useState<Set<string>>(new Set());
  const hasActive = (it: NavItem): boolean => it.id === activeId || !!it.children?.some(hasActive);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(sections.flatMap((s) => s.items).filter((i) => i.children && hasActive(i)).map((i) => i.id)));
  const rowH = touch ? 56 : 40;
  const renderItem = (it: NavItem, depth: number): ReactNode => {
    const group = !!it.children?.length;
    const open = group && openGroups.has(it.id) && !isCollapsed;
    const active = it.id === activeId;
    const within = group && hasActive(it);
    const btn = (
      <Box component="button" type="button" disabled={it.disabled} aria-current={active ? 'page' : undefined} aria-expanded={group ? open : undefined}
        onClick={() => { if (group) { if (isCollapsed) { setCollapsed(false); setOpenGroups((s) => new Set(s).add(it.id)); } else setOpenGroups((s) => { const n = new Set(s); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; }); } else onSelect(it.id); }}
        sx={{ all: 'unset', boxSizing: 'border-box', position: 'relative', display: 'flex', alignItems: 'center', gap: 1.5, width: '100%', minHeight: rowH, pl: isCollapsed ? 0 : 1.5 + depth * 2, pr: isCollapsed ? 0 : 1, justifyContent: isCollapsed ? 'center' : 'flex-start', cursor: 'pointer', borderRadius: 1, fontSize: touch ? 16 : 14, fontWeight: active || within ? 600 : 400, color: active ? 'text.primary' : 'text.secondary', backgroundColor: active ? 'var(--mes-bg-selected)' : 'transparent', ...focusRingInset, '&::before': { content: '""', position: 'absolute', left: 0, top: 6, bottom: 6, width: 4, borderRadius: 2, backgroundColor: active ? 'var(--mes-indicator)' : 'transparent' }, '&:hover:not(:disabled)': { backgroundColor: active ? 'var(--mes-bg-selected)' : 'var(--mes-bg-hover)', color: 'text.primary' }, '&:disabled': { opacity: 0.45, cursor: 'not-allowed' } }}>
        {it.icon ? <Icon name={it.icon} size={touch ? 24 : 20} /> : <Box sx={{ width: touch ? 24 : 20 }} />}
        {isCollapsed ? <span style={visuallyHidden}>{it.label}</span> : <Box component="span" sx={{ flex: 1, minWidth: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label}</Box>}
        {!isCollapsed && it.badge != null ? <Box component="span" sx={{ fontSize: 11, fontWeight: 700, px: 0.75, minWidth: 20, textAlign: 'center', borderRadius: 999, backgroundColor: 'var(--mes-status-error-bg)', color: 'var(--mes-status-error-ink)', lineHeight: '18px' }}>{it.badge}</Box> : null}
        {isCollapsed && it.badge != null ? <Box component="span" aria-hidden sx={{ position: 'absolute', top: 6, right: 12, width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--mes-status-error-bg)' }} /> : null}
        {group && !isCollapsed ? <Icon name="chevron-down" size={16} style={{ transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} /> : null}
      </Box>
    );
    return (
      <Box component="li" key={it.id} sx={{ listStyle: 'none' }}>
        {isCollapsed ? <Tooltip title={it.label} placement="right" arrow>{btn}</Tooltip> : btn}
        {group ? <Collapse in={open} unmountOnExit><Box component="ul" sx={{ m: 0, p: 0 }}>{it.children!.map((c) => renderItem(c, depth + 1))}</Box></Collapse> : null}
      </Box>
    );
  };
  return (
    <Box component="nav" aria-label={rest['aria-label'] || 'Main navigation'} sx={{ width: isCollapsed ? collapsedWidth : width, flex: 'none', display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--mes-bg-card)', borderRight: '1px solid var(--mes-divider)', transition: 'width var(--mes-dur-base) var(--mes-ease)', overflow: 'hidden', ...(sx as object) }}>
      {header ? <Box sx={{ px: isCollapsed ? 0 : 1.5, py: 1.5, display: 'flex', justifyContent: isCollapsed ? 'center' : 'flex-start', borderBottom: '1px solid var(--mes-divider)', flex: 'none' }}>{header}</Box> : null}
      <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1, px: 0.75 }}>
        {sections.map((s, si) => {
          const sid = s.id || `s${si}`;
          const closed = !!s.title && s.collapsible && closedSections.has(sid) && !isCollapsed;
          return (
            <Box key={sid} sx={{ mb: 1 }}>
              {s.title && !isCollapsed ? (
                s.collapsible ? (
                  <Box component="button" type="button" aria-expanded={!closed} onClick={() => setClosedSections((x) => { const n = new Set(x); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; })}
                    sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 0.5, width: '100%', minHeight: touch ? 48 : 28, px: 1.5, cursor: 'pointer', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary', borderRadius: 1, ...focusRingInset, '&:hover': { color: 'text.primary' } }}>
                    <Icon name="chevron-down" size={12} style={{ transform: closed ? 'rotate(-90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />{s.title}
                  </Box>
                ) : <Typography variant="overline" sx={{ display: 'block', px: 1.5, color: 'text.secondary' }}>{s.title}</Typography>
              ) : si > 0 && isCollapsed ? <Box aria-hidden sx={{ height: '1px', backgroundColor: 'var(--mes-divider)', mx: 1, mb: 1 }} /> : null}
              <Collapse in={!closed}><Box component="ul" sx={{ m: 0, p: 0, display: 'grid', gap: '2px' }}>{s.items.map((it) => renderItem(it, 0))}</Box></Collapse>
            </Box>
          );
        })}
      </Box>
      <Box sx={{ flex: 'none', borderTop: '1px solid var(--mes-divider)', p: 0.75, display: 'grid', gap: 0.5 }}>
        {footer && !isCollapsed ? footer : null}
        <Tooltip title={isCollapsed ? 'Expand sidebar' : ''} placement="right">
          <Box component="button" type="button" aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!isCollapsed} onClick={() => setCollapsed(!isCollapsed)}
            sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.5, minHeight: rowH, px: isCollapsed ? 0 : 1.5, justifyContent: isCollapsed ? 'center' : 'flex-start', cursor: 'pointer', borderRadius: 1, fontSize: 13, color: 'text.secondary', ...focusRingInset, '&:hover': { backgroundColor: 'var(--mes-bg-hover)', color: 'text.primary' } }}>
            <Icon name={isCollapsed ? 'chevrons-right' : 'chevrons-left'} size={20} />{isCollapsed ? null : 'Collapse'}
          </Box>
        </Tooltip>
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ CommandPalette */
export interface Command { id: string; title: string; subtitle?: string; group?: string; icon?: IconName; /** e.g. "G then D" */ shortcut?: string; keywords?: string[]; perform: () => void }
export interface CommandPaletteProps { /** Called once per instance when the command count is beyond the measured recommended size (see limits.ts, LIMITS.md). */ onLimitExceeded?: (r: ScaleResult) => void; open: boolean; onOpenChange: (o: boolean) => void; commands: Command[]; placeholder?: string; /** localStorage key for recent command ids. */ recentKey?: string; /** Listen for Cmd/Ctrl+K (default true). */ hotkey?: boolean; maxRecent?: number }
const isMac = () => { try { return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent); } catch { return false; } };

function highlightIdx(text: string, idx: number[]): ReactNode {
  if (!idx.length) return text;
  const set = new Set(idx); const out: ReactNode[] = []; let buf = ''; let on = false;
  const flush = () => { if (buf) out.push(on ? <mark key={out.length} style={{ background: 'transparent', color: 'var(--mes-text-primary)', fontWeight: 700, textDecoration: 'underline' }}>{buf}</mark> : buf); buf = ''; };
  for (let i = 0; i < text.length; i++) { const m = set.has(i); if (m !== on) { flush(); on = m; } buf += text[i]; }
  flush();
  return <>{out}</>;
}

const MAX_PALETTE_ROWS = 100;
export function CommandPalette({ open, onOpenChange, commands, placeholder = 'Type a command or search...', recentKey = 'fz-cmd-recent', hotkey = true, maxRecent = 5, onLimitExceeded }: CommandPaletteProps) {
  const uid = useId();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const { touch } = useSizes();

  useEffect(() => {
    if (!hotkey) return undefined;
    const on = (e: globalThis.KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); onOpenChange(!open); } };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [hotkey, open, onOpenChange]);
  useEffect(() => { if (open) { setQ(''); setActive(0); try { setRecent(JSON.parse(safeGet(recentKey) || '[]')); } catch { setRecent([]); } } }, [open, recentKey]);

  const allRows = useMemo(() => {
    const byId = new Map(commands.map((c) => [c.id, c]));
    if (!q.trim()) {
      const rec = recent.map((id) => byId.get(id)).filter(Boolean) as Command[];
      const recSet = new Set(rec.map((c) => c.id));
      const list: { cmd: Command; group: string; idx: number[] }[] = rec.map((cmd) => ({ cmd, group: 'Recent', idx: [] }));
      commands.filter((c) => !recSet.has(c.id)).forEach((cmd) => list.push({ cmd, group: cmd.group || 'Commands', idx: [] }));
      return list;
    }
    const ranked = rankItems(commands, q, (c) => [c.title, c.subtitle || '', ...(c.keywords || []), c.group || '']);
    const order: string[] = []; const groups = new Map<string, { cmd: Command; group: string; idx: number[] }[]>();
    ranked.forEach((r) => { const g = r.item.group || 'Commands'; if (!groups.has(g)) { groups.set(g, []); order.push(g); } groups.get(g)!.push({ cmd: r.item, group: g, idx: r.field === 0 ? r.indices : [] }); });
    return order.flatMap((g) => groups.get(g)!);
  }, [commands, q, recent]);
  // a palette never needs thousands of rows on screen: rendering every match of 100k commands took 22 s per keystroke (tools/scaleLab.cjs)
  const rows = useMemo(() => (allRows.length > MAX_PALETTE_ROWS ? allRows.slice(0, MAX_PALETTE_ROWS) : allRows), [allRows]);
  const scaleRes = useScaleCheck('commandpalette', commands.length, onLimitExceeded);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => { const box = listRef.current; const el = box?.querySelector<HTMLElement>(`[data-i="${active}"]`); if (box && el) scrollWithin(box, el, 'y'); }, [active]);

  const run = (c: Command) => {
    const next = [c.id, ...recent.filter((x) => x !== c.id)].slice(0, maxRecent);
    safeSet(recentKey, JSON.stringify(next));
    onOpenChange(false);
    setTimeout(() => c.perform(), 0);
  };
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (rows.length ? (a + 1) % rows.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (rows.length ? (a - 1 + rows.length) % rows.length : 0)); }
    else if (e.key === 'Home' && e.ctrlKey) { e.preventDefault(); setActive(0); }
    else if (e.key === 'End' && e.ctrlKey) { e.preventDefault(); setActive(Math.max(0, rows.length - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[active]) run(rows[active].cmd); }
  };
  let lastGroup = '';
  const mod = isMac() ? 'Cmd' : 'Ctrl';
  return (
    <Dialog open={open} onClose={() => onOpenChange(false)} fullWidth maxWidth="sm" aria-label="Command palette" sx={{ '& .MuiDialog-container': { alignItems: 'flex-start' } }} PaperProps={{ sx: { mt: '10vh', overflow: 'hidden' } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, borderBottom: '1px solid var(--mes-divider)' }}>
        <Icon name="search" size={20} color="var(--mes-text-secondary)" />
        <Box component="input" autoFocus value={q} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)} onKeyDown={onKey} placeholder={placeholder} role="combobox" aria-expanded="true" aria-controls={`${uid}-list`} aria-activedescendant={rows[active] ? `${uid}-o${active}` : undefined} aria-autocomplete="list" aria-label="Search commands" spellCheck={false} autoComplete="off"
          sx={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'text.primary', fontFamily: 'inherit', fontSize: touch ? 18 : 16, height: touch ? 64 : 52, '&::placeholder': { color: 'text.disabled' } }} />
        <Box component="kbd" sx={kbdSx}>Esc</Box>
      </Box>
      <Box ref={listRef} id={`${uid}-list`} role="listbox" aria-label="Commands" sx={{ maxHeight: '50vh', overflowY: 'auto', py: 0.5 }}>
        {rows.length === 0 ? <Box role="status" sx={{ p: 3, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>No commands match &ldquo;{q}&rdquo;</Box> : null}
        {rows.map((r, i) => {
          const header = r.group !== lastGroup ? r.group : null; lastGroup = r.group;
          const isActive = i === active;
          return (
            <Box key={`${r.group}-${r.cmd.id}`} sx={{ display: 'contents' }}>
              {header ? <Typography role="presentation" variant="overline" sx={{ display: 'block', px: 2, pt: 1, color: 'text.secondary' }}>{header}</Typography> : null}
              <Box id={`${uid}-o${i}`} data-i={i} role="option" aria-selected={isActive} onMouseMove={() => { if (!isActive) setActive(i); }} onClick={() => run(r.cmd)}
                sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, minHeight: touch ? 56 : 44, cursor: 'pointer', backgroundColor: isActive ? 'var(--mes-bg-selected)' : 'transparent', boxShadow: isActive ? 'inset 3px 0 0 var(--mes-indicator)' : 'none' }}>
                <Icon name={r.cmd.icon || 'command'} size={18} color="var(--mes-text-secondary)" />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>{highlightIdx(r.cmd.title, r.idx)}</Typography>
                  {r.cmd.subtitle ? <Typography variant="caption" color="text.secondary" noWrap component="div">{r.cmd.subtitle}</Typography> : null}
                </Box>
                {r.cmd.shortcut ? <Box component="kbd" sx={kbdSx}>{r.cmd.shortcut}</Box> : null}
              </Box>
            </Box>
          );
        })}
      </Box>
      {allRows.length > rows.length ? <Box role="note" sx={{ px: 2, py: 0.5, borderTop: '1px solid var(--mes-divider)', fontSize: 12, color: 'text.secondary' }}>Showing the first {MAX_PALETTE_ROWS} of {allRows.length.toLocaleString()} matches. Keep typing to narrow the list.</Box> : null}
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 2, py: 0.5, borderTop: '1px solid var(--mes-divider)' }}><ScaleNotice result={scaleRes} /></Box> : null}
      <Box sx={{ display: 'flex', gap: 2, px: 2, py: 0.75, borderTop: '1px solid var(--mes-divider)', fontSize: 12, color: 'text.secondary', backgroundColor: 'var(--mes-bg-row-alt)' }}>
        <span><Box component="kbd" sx={kbdSx}>Up</Box> <Box component="kbd" sx={kbdSx}>Down</Box> navigate</span><span><Box component="kbd" sx={kbdSx}>Enter</Box> run</span><span style={{ marginLeft: 'auto' }}><Box component="kbd" sx={kbdSx}>{mod}+K</Box> toggle</span>
      </Box>
      <span role="status" style={visuallyHidden}>{rows.length} result{rows.length === 1 ? '' : 's'}</span>
    </Dialog>
  );
}
const kbdSx = { fontFamily: 'var(--mes-font-mono)', fontSize: 11, px: 0.75, py: 0.125, borderRadius: 0.75, border: '1px solid var(--mes-border-control)', borderBottomWidth: 2, backgroundColor: 'var(--mes-bg-card)', color: 'text.secondary' } as const;

/* ------------------------------------------------------------------ Pagination */
export interface PaginationProps { page: number; onPageChange: (p: number) => void; /** Provide pageCount, or total + pageSize. */ pageCount?: number; total?: number; pageSize?: number; pageSizes?: number[]; onPageSizeChange?: (n: number) => void; siblings?: number }
export function Pagination({ page, onPageChange, pageCount, total, pageSize = 25, pageSizes = [10, 25, 50, 100], onPageSizeChange, siblings = 1 }: PaginationProps) {
  const { touch } = useSizes();
  const [navRef, navSize] = useElementSize<HTMLDivElement>();
  const narrow = navSize.width > 0 && navSize.width < 520; // phones: fewer page buttons, no first/last
  const count = pageCount ?? Math.max(1, Math.ceil((total || 0) / pageSize));
  const p = clamp(page, 1, count);
  const sz = touch ? 48 : 32;
  const btn = (label: string, to: number, icon: IconName, disabled: boolean) => <IconAction icon={icon} label={label} size="small" disabled={disabled} onClick={() => onPageChange(to)} tooltip={false} sx={{ width: sz, height: sz }} />;
  const from = total != null ? (total === 0 ? 0 : (p - 1) * pageSize + 1) : null;
  const to = total != null ? Math.min(total, p * pageSize) : null;
  return (
    <Box component="nav" ref={navRef} aria-label="Pagination" sx={{ display: 'flex', alignItems: 'center', gap: narrow ? 1 : 2, flexWrap: 'wrap', justifyContent: 'space-between' }}>
      <Typography variant="body2" color="text.secondary" aria-live="polite">{total != null ? `${from}–${to} of ${total.toLocaleString()}` : `Page ${p} of ${count}`}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        {narrow ? null : btn('First page', 1, 'chevrons-left', p === 1)}{btn('Previous page', p - 1, 'chevron-left', p === 1)}
        {pageList(p, count, narrow ? 0 : siblings).map((n, i) => n == null ? <Box key={`e${i}`} aria-hidden sx={{ width: sz, textAlign: 'center', color: 'text.secondary' }}>&hellip;</Box> : (
          <Box key={n} component="button" type="button" aria-label={`Page ${n}`} aria-current={n === p ? 'page' : undefined} onClick={() => onPageChange(n)}
            sx={{ all: 'unset', boxSizing: 'border-box', minWidth: sz, height: sz, px: 0.75, display: 'grid', placeItems: 'center', borderRadius: 'var(--mes-radius-control)', cursor: 'pointer', fontSize: touch ? 16 : 13, fontWeight: n === p ? 700 : 500, backgroundColor: n === p ? 'var(--mes-primary-dark)' : 'transparent', color: n === p ? 'var(--mes-bg-card)' : 'text.primary', ...focusRing, '&:hover': { backgroundColor: n === p ? 'var(--mes-primary-dark)' : 'var(--mes-bg-hover)' } }}>{n}</Box>
        ))}
        {btn('Next page', p + 1, 'chevron-right', p === count)}{narrow ? null : btn('Last page', count, 'chevrons-right', p === count)}
      </Box>
      {onPageSizeChange ? (
        <Box component="label" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontSize: 13, color: 'text.secondary' }}>Rows
          <Box component="select" value={pageSize} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onPageSizeChange(Number(e.target.value))} sx={{ height: sz, px: 1, borderRadius: 'var(--mes-radius-control)', border: '1px solid var(--mes-border-control)', backgroundColor: 'var(--mes-bg-card)', color: 'text.primary', fontFamily: 'inherit', fontSize: touch ? 16 : 13 }}>
            {pageSizes.map((n) => <option key={n} value={n}>{n}</option>)}
          </Box>
        </Box>
      ) : <span />}
    </Box>
  );
}

/* ------------------------------------------------------------------ Accordion */
export interface AccordionItem { id: string; title: ReactNode; subtitle?: ReactNode; icon?: IconName; content: ReactNode; disabled?: boolean }
export function Accordion({ items, multiple, defaultOpen = [], open, onOpenChange, headingLevel = 3 }: { items: AccordionItem[]; multiple?: boolean; defaultOpen?: string[]; open?: string[]; onOpenChange?: (ids: string[]) => void; headingLevel?: 2 | 3 | 4 }) {
  const uid = useId();
  const { touch } = useSizes();
  const [ids, setIds] = useControllable<string[]>(open, defaultOpen, onOpenChange);
  const ref = useRef<HTMLDivElement>(null);
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : multiple ? [...ids, id] : [id]);
  const key = (e: KeyboardEvent<HTMLElement>, i: number) => {
    const heads = Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-acc-head]:not(:disabled)') || []);
    const at = heads.indexOf(e.currentTarget as HTMLElement);
    let n = -1;
    if (e.key === 'ArrowDown') n = (at + 1) % heads.length; else if (e.key === 'ArrowUp') n = (at - 1 + heads.length) % heads.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = heads.length - 1;
    if (n >= 0) { e.preventDefault(); heads[n]?.focus(); }
  };
  return (
    <Box ref={ref} sx={{ border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', overflow: 'hidden', backgroundColor: 'var(--mes-bg-card)' }}>
      {items.map((it, i) => {
        const on = ids.includes(it.id);
        return (
          <Box key={it.id} sx={{ borderTop: i ? '1px solid var(--mes-divider)' : 'none' }}>
            <Typography component={`h${headingLevel}` as any} sx={{ m: 0, font: 'inherit' }}>
              <Box component="button" type="button" data-acc-head id={`${uid}-h-${it.id}`} aria-expanded={on} aria-controls={`${uid}-p-${it.id}`} disabled={it.disabled} onClick={() => toggle(it.id)} onKeyDown={(e) => key(e, i)}
                sx={{ all: 'unset', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.25, width: '100%', minHeight: touch ? 64 : 48, px: 2, cursor: 'pointer', ...focusRingInset, '&:hover:not(:disabled)': { backgroundColor: 'var(--mes-bg-hover)' }, '&:disabled': { opacity: 0.5, cursor: 'not-allowed' } }}>
                {it.icon ? <Icon name={it.icon} size={20} /> : null}
                <Box sx={{ flex: 1, minWidth: 0, textAlign: 'left' }}><Typography variant="subtitle2" component="div">{it.title}</Typography>{it.subtitle ? <Typography variant="caption" color="text.secondary" component="div">{it.subtitle}</Typography> : null}</Box>
                <Icon name="chevron-down" size={18} style={{ transform: on ? 'rotate(180deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />
              </Box>
            </Typography>
            <Collapse in={on}><Box id={`${uid}-p-${it.id}`} role="region" aria-labelledby={`${uid}-h-${it.id}`} sx={{ px: 2, pb: 2, pt: 0.5 }}>{it.content}</Box></Collapse>
          </Box>
        );
      })}
    </Box>
  );
}

/* ------------------------------------------------------------------ TreeView */
export interface TreeNode extends TreeNodeLike { id: string; label: ReactNode; secondary?: ReactNode; icon?: IconName; disabled?: boolean; children?: TreeNode[] }
export interface TreeViewProps {
  /** Called once per instance when the data is beyond the measured recommended size (see limits.ts, LIMITS.md). */
  onLimitExceeded?: (r: ScaleResult) => void;
  nodes: TreeNode[];
  'aria-label': string;
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  selected?: string | null;
  onSelect?: (id: string, node: TreeNode) => void;
  /** Show tri-state checkboxes. `checked` holds leaf ids. */
  checkboxes?: boolean;
  checked?: string[];
  onCheckedChange?: (ids: string[]) => void;
  /** Lazy children: nodes with `hasChildren: true` and no `children` call this on first expand. */
  loadChildren?: (node: TreeNode) => Promise<TreeNode[]>;
  height?: number | string;
  rowHeight?: number;
}
export function TreeView({ nodes, expanded, defaultExpanded = [], onExpandedChange, selected, onSelect, checkboxes, checked, onCheckedChange, loadChildren, height = 320, rowHeight, onLimitExceeded, ...rest }: TreeViewProps) {
  const { touch, row } = useSizes();
  const scaleRes = useScaleCheck('treeview-expanded', useMemo(() => nodes.reduce((a, n) => a + countNodes(n as { children?: unknown[] }), 0), [nodes]), onLimitExceeded);
  const uid = useId();
  const rh = rowHeight ?? Math.max(row, touch ? 56 : 32);
  const [exp, setExp] = useControllable<string[]>(expanded, defaultExpanded, onExpandedChange);
  const [chk, setChk] = useControllable<string[]>(checked, [], onCheckedChange);
  const [lazy, setLazy] = useState<LazyChildren<TreeNode>>({});
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [focusId, setFocusId] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [ref, size] = useElementSize<HTMLDivElement>();
  const expSet = useMemo(() => new Set(exp), [exp]);
  const chkSet = useMemo(() => new Set(chk), [chk]);
  const rows = useMemo(() => flattenTree(nodes, expSet, lazy), [nodes, expSet, lazy]);
  const states = useMemo(() => (checkboxes ? checkStates(nodes, chkSet, lazy) : new Map<string, CheckState>()), [checkboxes, nodes, chkSet, lazy]);
  const cur = focusId && rows.some((r) => r.id === focusId) ? focusId : rows[0]?.id ?? null;
  const vh = size.height || (typeof height === 'number' ? height : 320);
  const r = virtualRange(rows.length, rh, scrollTop, vh, 6);

  const ensure = (id: string) => { const i = rows.findIndex((x) => x.id === id); const el = ref.current; if (i < 0 || !el) return; const top = i * rh; if (top < el.scrollTop) el.scrollTop = top; else if (top + rh > el.scrollTop + el.clientHeight) el.scrollTop = top + rh - el.clientHeight; };
  const expand = async (id: string, node: TreeNode) => {
    setExp(exp.includes(id) ? exp : [...exp, id]);
    if (loadChildren && node.hasChildren && !node.children && !lazy[id]) {
      setLoading((s) => new Set(s).add(id));
      try { const kids = await loadChildren(node); setLazy((l) => ({ ...l, [id]: kids })); } finally { setLoading((s) => { const n = new Set(s); n.delete(id); return n; }); }
    }
  };
  const collapse = (id: string) => setExp(exp.filter((x) => x !== id));
  const find = (id: string) => rows.find((x) => x.id === id)!;
  const check = (id: string) => setChk([...toggleCheck(nodes, chkSet, id, lazy)]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!cur) return;
    const k = e.key;
    if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(k)) {
      e.preventDefault();
      const nav = treeKeyNav(rows, cur, k as any);
      if (nav.expand) void expand(nav.expand, find(nav.expand).node);
      else if (nav.collapse) collapse(nav.collapse);
      else if (nav.focus) { setFocusId(nav.focus); ensure(nav.focus); }
    } else if (k === 'Enter') { e.preventDefault(); const rw = find(cur); if (!rw.node.disabled) onSelect?.(cur, rw.node); }
    else if (k === ' ') { e.preventDefault(); const rw = find(cur); if (checkboxes && !rw.node.disabled) check(cur); else if (!rw.node.disabled) onSelect?.(cur, rw.node); }
    else if (k === '*') { e.preventDefault(); rows.filter((x) => x.parentId === find(cur).parentId && x.hasChildren).forEach((x) => void expand(x.id, x.node)); }
  };
  return (
    <>
      {scaleRes.level !== 'ok' ? <Box sx={{ px: 0.5, py: 0.25 }}><ScaleNotice result={scaleRes} /></Box> : null}
    <Box ref={ref} role="tree" tabIndex={0} aria-label={rest['aria-label']} aria-multiselectable={checkboxes || undefined} aria-activedescendant={cur ? `${uid}-${cur}` : undefined} onKeyDown={onKey} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      sx={{ height, overflow: 'auto', position: 'relative', border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', backgroundColor: 'var(--mes-bg-card)', ...focusRing, '&:not(:focus-visible) [data-active=true]': { outline: 'none' } }}>
      <Box sx={{ height: r.total, position: 'relative' }}>
        <Box sx={{ position: 'absolute', top: r.offset, left: 0, right: 0 }}>
          {rows.slice(r.start, r.end).map((rw) => {
            const st = states.get(rw.id);
            const sel = selected === rw.id;
            const act = rw.id === cur;
            const busy = loading.has(rw.id);
            return (
              <Box key={rw.id} id={`${uid}-${rw.id}`} role="treeitem" data-active={act} aria-level={rw.depth + 1} aria-posinset={rw.posInSet} aria-setsize={rw.setSize} aria-expanded={rw.hasChildren ? rw.expanded : undefined} aria-selected={checkboxes ? st === 'checked' : sel} aria-checked={checkboxes ? (st === 'mixed' ? 'mixed' : st === 'checked') : undefined} aria-disabled={rw.node.disabled || undefined} aria-busy={busy || undefined}
                onClick={() => { setFocusId(rw.id); if (!rw.node.disabled) onSelect?.(rw.id, rw.node); }}
                sx={{ height: rh, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 0.5, pl: `${8 + rw.depth * (touch ? 24 : 18)}px`, pr: 1, cursor: rw.node.disabled ? 'not-allowed' : 'pointer', opacity: rw.node.disabled ? 0.5 : 1, backgroundColor: sel ? 'var(--mes-bg-selected)' : 'transparent', boxShadow: sel ? 'inset 3px 0 0 var(--mes-indicator)' : 'none', outline: act ? '2px solid var(--mes-focus)' : 'none', outlineOffset: -2, fontSize: touch ? 16 : 14, '&:hover': { backgroundColor: sel ? 'var(--mes-bg-selected)' : 'var(--mes-bg-hover)' } }}>
                <Box component="span" aria-hidden onClick={(e) => { e.stopPropagation(); if (rw.hasChildren) { rw.expanded ? collapse(rw.id) : void expand(rw.id, rw.node); } }} sx={{ width: touch ? 32 : 20, height: touch ? 32 : 20, display: 'grid', placeItems: 'center', flex: 'none', borderRadius: 0.5, '&:hover': rw.hasChildren ? { backgroundColor: 'var(--mes-state-hover)' } : undefined }}>
                  {busy ? <Spinner size={14} /> : rw.hasChildren ? <Icon name="chevron-right" size={16} style={{ transform: rw.expanded ? 'rotate(90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} /> : null}
                </Box>
                {checkboxes ? <Checkbox size="small" tabIndex={-1} checked={st === 'checked'} indeterminate={st === 'mixed'} disabled={rw.node.disabled} onClick={(e) => e.stopPropagation()} onChange={() => check(rw.id)} inputProps={{ 'aria-hidden': true, tabIndex: -1 }} sx={{ p: touch ? 1 : 0.25 }} /> : null}
                {rw.node.icon ? <Icon name={rw.node.icon} size={touch ? 22 : 18} color="var(--mes-text-secondary)" /> : null}
                <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: sel ? 600 : 400 }}>{rw.node.label}</Box>
                {rw.node.secondary ? <Typography variant="caption" color="text.secondary" component="span" noWrap>{rw.node.secondary}</Typography> : null}
              </Box>
            );
          })}
        </Box>
      </Box>
    </Box>
    </>
  );
}

/* ------------------------------------------------------------------ MenuButton */
export type MenuEntry = { id: string; label: string; icon?: IconName; shortcut?: string; disabled?: boolean; /** Why it is disabled; shown as a tooltip and read by screen readers. */ disabledReason?: string; danger?: boolean; onSelect?: () => void } | { divider: true; id?: string };
export interface MenuButtonProps { items: MenuEntry[]; label?: ReactNode; icon?: IconName; /** Required for icon-only buttons. */ 'aria-label'?: string; variant?: 'text' | 'outlined' | 'contained'; endIcon?: boolean; disabled?: boolean }
export function MenuButton({ items, label, icon, variant = 'outlined', endIcon = true, disabled, ...rest }: MenuButtonProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const uid = useId();
  const close = () => setAnchor(null);
  const aria = { 'aria-haspopup': 'menu' as const, 'aria-expanded': !!anchor, 'aria-controls': anchor ? uid : undefined };
  return (
    <>
      {label ? (
        <Button variant={variant} disabled={disabled} onClick={(e) => setAnchor(e.currentTarget)} startIcon={icon ? <Icon name={icon} size={18} /> : undefined} endIcon={endIcon ? <Icon name="chevron-down" size={16} /> : undefined} aria-label={rest['aria-label']} {...aria}>{label}</Button>
      ) : <IconAction icon={icon || 'more-vert'} label={rest['aria-label'] || 'Actions'} disabled={disabled} onClick={(e) => setAnchor(e.currentTarget)} {...aria} />}
      <Menu id={uid} anchorEl={anchor} open={!!anchor} onClose={close} MenuListProps={{ 'aria-label': rest['aria-label'] || (typeof label === 'string' ? label : 'Actions') }}>
        {items.map((it, i) => {
          if ('divider' in it) return <Box key={it.id || `d${i}`} component="li" role="separator" sx={{ height: '1px', my: 0.5, backgroundColor: 'var(--mes-divider)', listStyle: 'none' }} />;
          const item = (
            <MenuItem key={it.id} disabled={it.disabled} onClick={() => { close(); it.onSelect?.(); }} sx={it.danger ? { color: 'var(--mes-status-error-fg)' } : undefined}>
              {it.icon ? <Box component="span" sx={{ display: 'inline-flex', mr: 1.5, color: it.danger ? 'inherit' : 'text.secondary' }}><Icon name={it.icon} size={18} /></Box> : null}
              <Box component="span" sx={{ flex: 1 }}>{it.label}{it.disabled && it.disabledReason ? <span style={visuallyHidden}> (unavailable: {it.disabledReason})</span> : null}</Box>
              {it.shortcut ? <Box component="kbd" sx={{ ...kbdSx, ml: 3 }}>{it.shortcut}</Box> : null}
            </MenuItem>
          );
          return it.disabled && it.disabledReason ? <Tooltip key={it.id} title={it.disabledReason} placement="left"><span>{item}</span></Tooltip> : item;
        })}
      </Menu>
    </>
  );
}
