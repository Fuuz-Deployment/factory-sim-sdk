/* Panels: SlidePanel (left/right drawer, modal or pinned, resizable, dirty guard), BottomSheet, SplitPane, CollapsiblePanel,
 * RichTooltip and InfoPopover. Pointer + keyboard resizing share one separator implementation. */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as RKeyboardEvent, PointerEvent as RPointerEvent, ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Collapse from '@mui/material@5.18.0/Collapse';
import Drawer from '@mui/material@5.18.0/Drawer';
import Popover from '@mui/material@5.18.0/Popover';
import Tooltip from '@mui/material@5.18.0/Tooltip';
import Typography from '@mui/material@5.18.0/Typography';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import { Icon, IconAction } from './icons';
import { useDirtyGuard } from './Dialogs';
import { clamp } from './format';
import { focusRing, safeGet, safeSet, useControllable, useElementSize, useSizes } from './hooks';

/* ------------------------------------------------------------------ separator (drag + keyboard) */
interface SeparatorProps {
  orientation: 'vertical' | 'horizontal'; // the LINE's orientation: vertical line resizes widths
  value: number; min: number; max: number;
  onChange: (v: number) => void;
  /** pointer: given the pointer delta in px since drag start (along the resize axis), return the new value */
  startValue: () => number;
  sign: 1 | -1;
  label: string;
  onReset?: () => void;
  sx?: SxProps<Theme>;
}
function Separator({ orientation, value, min, max, onChange, startValue, sign, label, onReset, sx }: SeparatorProps) {
  const { touch } = useSizes();
  const drag = useRef<{ x: number; v: number } | null>(null);
  const vertical = orientation === 'vertical';
  const down = (e: RPointerEvent<HTMLDivElement>) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: vertical ? e.clientX : e.clientY, v: startValue() }; };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (!drag.current) return; const d = (vertical ? e.clientX : e.clientY) - drag.current.x; onChange(clamp(drag.current.v + d * sign, min, max)); };
  const up = (e: RPointerEvent<HTMLDivElement>) => { drag.current = null; try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* already released */ } };
  const key = (e: RKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const inc = vertical ? 'ArrowRight' : 'ArrowDown', dec = vertical ? 'ArrowLeft' : 'ArrowUp';
    let next: number | null = null;
    if (e.key === inc) next = value + step * sign; else if (e.key === dec) next = value - step * sign;
    else if (e.key === 'Home') next = sign === 1 ? min : max; else if (e.key === 'End') next = sign === 1 ? max : min;
    else if (e.key === 'Enter' && onReset) { e.preventDefault(); onReset(); return; }
    if (next != null) { e.preventDefault(); onChange(clamp(next, min, max)); }
  };
  const hit = touch ? 24 : 10;
  return (
    <Box role="separator" aria-orientation={orientation} aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)} tabIndex={0}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onDoubleClick={onReset}
      sx={{ flex: 'none', position: 'relative', touchAction: 'none', cursor: vertical ? 'col-resize' : 'row-resize', [vertical ? 'width' : 'height']: hit, [vertical ? 'mx' : 'my']: `${-hit / 2 + 0.5}px`, zIndex: 3, display: 'grid', placeItems: 'center', outline: 'none',
        '&::before': { content: '""', [vertical ? 'width' : 'height']: 3, [vertical ? 'height' : 'width']: 40, borderRadius: 2, backgroundColor: 'var(--mes-border-strong)', opacity: 0.6, transition: 'opacity var(--mes-dur-fast) var(--mes-ease), background-color var(--mes-dur-fast) var(--mes-ease)' },
        '&:hover::before, &:active::before': { opacity: 1, backgroundColor: 'var(--mes-primary-graphic)' }, '&:focus-visible::before': { opacity: 1, backgroundColor: 'var(--mes-focus)', [vertical ? 'width' : 'height']: 5 }, ...(sx as object) }} />
  );
}

/* ------------------------------------------------------------------ SlidePanel */
export interface SlidePanelProps {
  open: boolean;
  onClose: () => void;
  side?: 'left' | 'right';
  /** modal = overlay with focus trap + scrim (default); pinned = sits in the layout beside the content (table + slide-in pattern). */
  mode?: 'modal' | 'pinned';
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Replaces the default title row. */
  header?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  /** Persist the dragged width in localStorage under this key. */
  storageKey?: string;
  /** Unsaved changes: closing asks for confirmation. */
  dirty?: boolean;
  'aria-label'?: string;
  sx?: SxProps<Theme>;
}
export function SlidePanel({ open, onClose, side = 'right', mode = 'modal', title, subtitle, header, footer, children, width = 440, minWidth = 320, maxWidth = 900, resizable = true, storageKey, dirty, sx, ...rest }: SlidePanelProps) {
  const uid = useId();
  const { touch } = useSizes();
  const [w, setW] = useState(() => { const s = storageKey ? Number(safeGet(storageKey)) : 0; return s >= minWidth && s <= maxWidth ? s : width; });
  const setWidth = useCallback((v: number) => { setW(v); if (storageKey) safeSet(storageKey, String(Math.round(v))); }, [storageKey]);
  const guard = useDirtyGuard(dirty, onClose);
  const paperRef = useRef<HTMLElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(open);
  const canResize = resizable && !touch;

  // pinned mode: manual focus management + keep content mounted until the close transition ends
  useEffect(() => {
    if (mode !== 'pinned') return undefined;
    if (open) { setMounted(true); prevFocus.current = document.activeElement as HTMLElement; const t = setTimeout(() => paperRef.current?.focus({ preventScroll: true }), 30); return () => clearTimeout(t); }
    const t = setTimeout(() => setMounted(false), 220);
    if (prevFocus.current && document.contains(prevFocus.current)) prevFocus.current.focus({ preventScroll: true });
    return () => clearTimeout(t);
  }, [open, mode]);

  const titleRow = header ?? (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1, minHeight: touch ? 72 : 56, borderBottom: '1px solid var(--mes-divider)', flex: 'none' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {title ? <Typography id={`${uid}-t`} variant="h6" component="h2" noWrap>{title}</Typography> : null}
        {subtitle ? <Typography variant="caption" color="text.secondary" component="div" noWrap>{subtitle}</Typography> : null}
      </Box>
      <IconAction icon="close" label="Close panel" onClick={guard.request} />
    </Box>
  );
  const content = (
    <>
      {titleRow}
      <Box sx={{ flex: 1, overflow: 'auto', p: 2, minHeight: 0 }}>{children}</Box>
      {footer ? <Box sx={{ flex: 'none', px: 2, py: 1.25, borderTop: '1px solid var(--mes-divider)', display: 'flex', gap: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'var(--mes-bg-row-alt)' }}>{footer}</Box> : null}
    </>
  );
  const handle = canResize ? (
    <Separator orientation="vertical" value={w} min={minWidth} max={maxWidth} onChange={setWidth} startValue={() => w} sign={side === 'right' ? -1 : 1} label="Resize panel" onReset={() => setWidth(width)}
      sx={{ position: 'absolute', top: 0, bottom: 0, [side === 'right' ? 'left' : 'right']: 0, m: 0, [side === 'right' ? 'transform' : 'marginRight']: undefined }} />
  ) : null;

  if (mode === 'pinned') {
    return (
      <>
        <Box component="aside" ref={paperRef} tabIndex={-1} role="complementary" aria-label={rest['aria-label'] || (typeof title === 'string' ? title : 'Details')} aria-hidden={!open || undefined} hidden={!open && !mounted}
          onKeyDown={(e: RKeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); guard.request(); } }}
          sx={{ order: side === 'left' ? -1 : 1, flex: 'none', position: 'relative', overflow: 'hidden', width: open ? w : 0, minWidth: 0, maxWidth: '100%', transition: 'width var(--mes-dur-base) var(--mes-ease)', borderLeft: side === 'right' && open ? '1px solid var(--mes-divider)' : 'none', borderRight: side === 'left' && open ? '1px solid var(--mes-divider)' : 'none', backgroundColor: 'var(--mes-bg-card)', outline: 'none', visibility: open || mounted ? 'visible' : 'hidden', ...(sx as object) }}>
          <Box sx={{ width: w, maxWidth: '100vw', height: '100%', display: 'flex', flexDirection: 'column' }}>{mounted || open ? content : null}</Box>
          {open ? handle : null}
        </Box>
        {guard.node}
      </>
    );
  }
  return (
    <>
      <Drawer anchor={side} open={open} onClose={guard.request}
        PaperProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': title ? `${uid}-t` : undefined, 'aria-label': title ? undefined : rest['aria-label'] || 'Panel', sx: { width: `min(${w}px, 100vw)`, maxWidth: '100vw', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'visible', ...(sx as object) } }} ModalProps={{ keepMounted: false }}>
        {handle}
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden' }}>{content}</Box>
      </Drawer>
      {guard.node}
    </>
  );
}

/* ------------------------------------------------------------------ BottomSheet */
export interface BottomSheetProps { open: boolean; onClose: () => void; title?: ReactNode; children?: ReactNode; footer?: ReactNode; maxHeight?: string; dirty?: boolean }
/** Touch-first sheet: swipe the handle down (or tap the close button / scrim / Esc) to dismiss. */
export function BottomSheet({ open, onClose, title, children, footer, maxHeight = '85vh', dirty }: BottomSheetProps) {
  const uid = useId();
  const guard = useDirtyGuard(dirty, onClose);
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const down = (e: RPointerEvent<HTMLDivElement>) => { start.current = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (start.current != null) setDy(Math.max(0, e.clientY - start.current)); };
  const end = () => { if (start.current != null) { const far = dy > 110; start.current = null; setDy(0); if (far) guard.request(); } };
  return (
    <>
      <Drawer anchor="bottom" open={open} onClose={guard.request} PaperProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': title ? `${uid}-t` : undefined, 'aria-label': title ? undefined : 'Sheet', sx: { maxHeight, borderRadius: '16px 16px 0 0', transform: dy ? `translateY(${dy}px) !important` : undefined, transition: dy ? 'none' : undefined, display: 'flex', flexDirection: 'column' } }}>
        <Box onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} sx={{ touchAction: 'none', cursor: 'grab', display: 'grid', placeItems: 'center', height: 32, flex: 'none' }} aria-hidden>
          <Box sx={{ width: 48, height: 5, borderRadius: 3, backgroundColor: 'var(--mes-border-strong)' }} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', px: 2, pb: 1, flex: 'none' }}>
          <Typography id={`${uid}-t`} variant="h6" component="h2" sx={{ flex: 1 }}>{title}</Typography>
          <IconAction icon="close" label="Close sheet" onClick={guard.request} />
        </Box>
        <Box sx={{ overflow: 'auto', px: 2, pb: 2, flex: 1, minHeight: 0 }}>{children}</Box>
        {footer ? <Box sx={{ px: 2, py: 1.5, borderTop: '1px solid var(--mes-divider)', display: 'flex', gap: 1, justifyContent: 'flex-end', flex: 'none' }}>{footer}</Box> : null}
      </Drawer>
      {guard.node}
    </>
  );
}

/* ------------------------------------------------------------------ SplitPane */
export interface SplitPaneProps {
  first: ReactNode;
  second: ReactNode;
  /** side by side (default) or stacked. */
  direction?: 'horizontal' | 'vertical';
  /** Initial size of the FIRST pane in px. */
  defaultSize?: number;
  minFirst?: number;
  minSecond?: number;
  /** Persist the divider position in localStorage. */
  storageKey?: string;
  height?: number | string;
  label?: string;
  sx?: SxProps<Theme>;
}
export function SplitPane({ first, second, direction = 'horizontal', defaultSize = 320, minFirst = 160, minSecond = 200, storageKey, height = 360, label = 'Resize panes', sx }: SplitPaneProps) {
  const horizontal = direction === 'horizontal';
  const [ref, box] = useElementSize<HTMLDivElement>();
  const [size, setSize] = useState(() => { const s = storageKey ? Number(safeGet(storageKey)) : 0; return s > 0 ? s : defaultSize; });
  const total = horizontal ? box.width : box.height;
  const max = Math.max(minFirst, (total || 99999) - minSecond);
  const cur = clamp(size, minFirst, max);
  const set = useCallback((v: number) => { setSize(v); if (storageKey) safeSet(storageKey, String(Math.round(v))); }, [storageKey]);
  return (
    <Box ref={ref} sx={{ display: 'flex', flexDirection: horizontal ? 'row' : 'column', height, minHeight: 0, border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', overflow: 'hidden', backgroundColor: 'var(--mes-bg-card)', ...(sx as object) }}>
      <Box sx={{ flex: 'none', [horizontal ? 'width' : 'height']: cur, overflow: 'auto', minWidth: 0, minHeight: 0 }}>{first}</Box>
      <Separator orientation={horizontal ? 'vertical' : 'horizontal'} value={cur} min={minFirst} max={max} onChange={set} startValue={() => cur} sign={1} label={label} onReset={() => set(defaultSize)} sx={{ backgroundColor: 'transparent', borderLeft: horizontal ? '1px solid var(--mes-divider)' : 'none', borderTop: horizontal ? 'none' : '1px solid var(--mes-divider)' }} />
      <Box sx={{ flex: 1, overflow: 'auto', minWidth: 0, minHeight: 0 }}>{second}</Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ CollapsiblePanel */
export interface CollapsiblePanelProps { title: ReactNode; children: ReactNode; defaultOpen?: boolean; open?: boolean; onOpenChange?: (o: boolean) => void; actions?: ReactNode; badge?: ReactNode; sx?: SxProps<Theme> }
export function CollapsiblePanel({ title, children, defaultOpen = true, open, onOpenChange, actions, badge, sx }: CollapsiblePanelProps) {
  const [isOpen, setOpen] = useControllable(open, defaultOpen, onOpenChange);
  const uid = useId();
  const { touch } = useSizes();
  return (
    <Box sx={{ border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', backgroundColor: 'var(--mes-bg-card)', overflow: 'hidden', ...(sx as object) }}>
      <Box sx={{ display: 'flex', alignItems: 'center', backgroundColor: 'var(--mes-bg-table-header)' }}>
        <Box component="button" type="button" id={`${uid}-h`} aria-expanded={isOpen} aria-controls={`${uid}-b`} onClick={() => setOpen(!isOpen)}
          sx={{ all: 'unset', boxSizing: 'border-box', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1, px: 1.5, minHeight: touch ? 56 : 40, cursor: 'pointer', fontWeight: 600, fontSize: 14, ...focusRing, '&:focus-visible': { outline: '3px solid var(--mes-focus)', outlineOffset: -3 }, '&:hover': { backgroundColor: 'var(--mes-state-hover)' } }}>
          <Icon name="chevron-right" size={18} style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform var(--mes-dur-fast) var(--mes-ease)' }} />
          <span>{title}</span>{badge}
        </Box>
        {actions ? <Box sx={{ pr: 1, display: 'flex', gap: 0.5 }}>{actions}</Box> : null}
      </Box>
      <Collapse in={isOpen}><Box id={`${uid}-b`} role="region" aria-labelledby={`${uid}-h`} sx={{ p: 1.5 }}>{children}</Box></Collapse>
    </Box>
  );
}

/* ------------------------------------------------------------------ popovers */
/** Hover/focus tooltip that can hold structured content (interactive: the pointer may move into it). */
export function RichTooltip({ title, content, children, placement = 'top' }: { title?: ReactNode; content: ReactNode; children: React.ReactElement; placement?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip placement={placement} arrow enterTouchDelay={0} leaveTouchDelay={4000}
      title={<Box sx={{ p: 0.25, maxWidth: 280 }}>{title ? <Typography variant="subtitle2" sx={{ color: 'inherit', mb: 0.25 }}>{title}</Typography> : null}<Typography variant="body2" component="div" sx={{ color: 'inherit', fontSize: 13, lineHeight: '18px' }}>{content}</Typography></Box>}
      componentsProps={{ tooltip: { sx: { maxWidth: 320, padding: '8px 12px' } } }}>
      {children}
    </Tooltip>
  );
}

/** "i" icon button that opens a click popover (works with touch + keyboard; Esc closes and focus returns). */
export function InfoPopover({ title, children, label = 'More information' }: { title?: ReactNode; children: ReactNode; label?: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const uid = useId();
  return (
    <>
      <IconAction icon="info" label={label} size="small" iconSize={16} aria-haspopup="dialog" aria-expanded={!!anchor} aria-controls={anchor ? uid : undefined} onClick={(e) => setAnchor(e.currentTarget)} />
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} PaperProps={{ id: uid, role: 'dialog', 'aria-label': typeof title === 'string' ? title : label, sx: { p: 2, maxWidth: 340 } } as any}>
        {title ? <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{title}</Typography> : null}
        <Typography variant="body2" component="div">{children}</Typography>
      </Popover>
    </>
  );
}
