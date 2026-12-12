/*
 * ChartFrame: the shell every chart renders into. Provides
 *  - responsive sizing (ResizeObserver), resolved chart theme, DPR-aware <CanvasLayer>
 *  - title / subtitle / legend (click toggles a series, double-click isolates it) / actions
 *  - a cheap imperative tooltip (moves never re-render the chart)
 *  - PNG / CSV export, loading + empty + error states, and an accessible summary
 * No MUI dependency: charts stay light and draw identically in every host.
 */
import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { resolveChartTheme } from './chartTheme';
import { downloadBlob as dl, exportImage, exportPrint, exportSvg, rasterize, toCsv as toCsvExport } from './chartExport';
import { downloadXlsx } from './xlsxLite';
import { useChartLocale } from './chartLocale';
import { stepFocus } from './shapeLogic';
import type { ChartTheme } from './chartTheme';
import { ScaleNotice } from '../scaleNotice';
import type { ScaleResult } from '../limits';

/* ---------------------------------------------------------------- hooks */

export function useElementSize<T extends HTMLElement>(): [React.RefObject<T>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (w: number, h: number) => setSize((s) => (Math.abs(s.width - w) < 0.5 && Math.abs(s.height - h) < 0.5 ? s : { width: Math.floor(w), height: Math.floor(h) }));
    apply(el.clientWidth, el.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => apply(r.width, r.height)); // one layout per frame while resizing
    });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return [ref, size];
}

/** Theme tracking: re-resolves when the host flips light/dark or the colour variant changes. */
export function useChartTheme(ref?: React.RefObject<Element>): ChartTheme {
  const [theme, setTheme] = useState<ChartTheme>(() => resolveChartTheme(ref?.current));
  useEffect(() => {
    const refresh = () => setTheme((prev) => { const next = resolveChartTheme(ref?.current); return next === prev ? prev : next; });
    refresh();
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const mo = new MutationObserver(refresh);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mui-color-scheme'] });
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    if (document.body) mo.observe(document.body, { childList: true });
    let mq: MediaQueryList | null = null;
    try { mq = window.matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', refresh); } catch { /* ignore */ }
    return () => { mo.disconnect(); try { mq?.removeEventListener('change', refresh); } catch { /* ignore */ } };
  }, [ref]);
  return theme;
}

/* ---------------------------------------------------------------- canvas */

export interface CanvasLayerProps {
  width: number;
  height: number;
  /** Called whenever size, DPR or `deps` change. Coordinates are CSS pixels. */
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  deps: unknown[];
  style?: CSSProperties;
}

export function CanvasLayer({ width, height, draw, deps, style }: CanvasLayerProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c || width <= 0 || height <= 0) return;
    const dpr = Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const pw = Math.round(width * dpr), ph = Math.round(height * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, ...deps]);
  return <canvas ref={ref} style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none', ...style }} />;
}

/* ---------------------------------------------------------------- tooltip */

export interface TooltipHandle { show: (x: number, y: number, content: ReactNode) => void; hide: () => void; }

const TooltipLayer = forwardRef<TooltipHandle, { theme: ChartTheme; bounds: { width: number; height: number } }>(function TooltipLayer({ theme }, handle) {
  /* position:fixed in viewport coordinates, so the tip is not clipped by the chart box
     (small gauges) nor covered by neighbouring charts. Clamped to the viewport. */
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useImperativeHandle(handle, () => ({ show: (x, y, content) => setTip({ x, y, content }), hide: () => { setTip(null); setPos(null); } }), []);
  useLayoutEffect(() => {
    if (!tip || !el.current || !anchor.current) return;
    const box = anchor.current.parentElement!.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = el.current.offsetWidth, h = el.current.offsetHeight;
    const px = box.left + tip.x, py = box.top + tip.y;
    let left = px + 14 + w > vw ? px - w - 14 : px + 14;
    let top = py + 14 + h > vh ? py - h - 14 : py + 14;
    left = Math.max(4, Math.min(left, vw - w - 4));
    top = Math.max(4, Math.min(top, vh - h - 4));
    setPos((o) => (o && o.left === left && o.top === top ? o : { left, top }));
  }, [tip]);
  return (
    <>
      <span ref={anchor} aria-hidden="true" style={{ display: 'none' }} />
      {tip && (
        <div
          ref={el}
          role="tooltip"
          style={{
            position: 'fixed', left: pos ? pos.left : 0, top: pos ? pos.top : 0, visibility: pos ? 'visible' : 'hidden', pointerEvents: 'none', zIndex: 2147483000, maxWidth: 320,
            background: theme.surface, color: theme.text, border: `1px solid ${theme.divider}`, borderRadius: 4,
            boxShadow: `0 3px 8px ${theme.grid}`, padding: '6px 10px', fontFamily: theme.font, fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap',
          }}
        >
          {tip.content}
        </div>
      )}
    </>
  );
});

/** Rows for a tooltip body. */
export function TipRows({ title, rows }: { title?: ReactNode; rows: { color?: string; label: ReactNode; value: ReactNode; dash?: boolean }[] }) {
  return (
    <div>
      {title != null && <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>}
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {r.color && <span style={{ width: 10, height: 10, borderRadius: 2, background: r.color, flex: '0 0 auto' }} />}
            <span>{r.label}</span>
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500, marginLeft: 12 }}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- legend */

export interface LegendItem { id: string; name: string; color: string; dash?: number[]; marker?: string; hidden?: boolean; }
export type LegendMark = 'line' | 'square' | 'circle';

export function Legend({ items, theme, onToggle, onIsolate, position = 'top', markType = 'line', direction, label = 'Legend' }: { items: LegendItem[]; theme: ChartTheme; onToggle?: (id: string) => void; onIsolate?: (id: string) => void; position?: 'top' | 'bottom' | 'right' | 'left'; markType?: LegendMark; direction?: 'horizontal' | 'vertical'; label?: string }) {
  if (!items.length) return null;
  const col = direction ? direction === 'vertical' : position === 'right' || position === 'left';
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', flexDirection: col ? 'column' : 'row', gap: col ? 4 : '4px 14px', padding: col ? (position === 'left' ? '4px 12px 4px 0' : '4px 0 4px 12px') : '4px 0', fontFamily: theme.font, fontSize: 12, color: theme.label }}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          aria-pressed={!it.hidden}
          onClick={() => onToggle?.(it.id)}
          onDoubleClick={() => onIsolate?.(it.id)}
          style={{ all: 'unset', cursor: onToggle ? 'pointer' : 'default', display: 'inline-flex', alignItems: 'center', gap: 6, opacity: it.hidden ? 0.4 : 1, textDecoration: it.hidden ? 'line-through' : 'none', padding: '2px 4px', borderRadius: 3, outlineOffset: 1 }}
          onFocus={(e) => { e.currentTarget.style.outline = `2px solid ${theme.focus}`; }}
          onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
        >
          <svg width="18" height="10" aria-hidden="true">
            {markType === 'square' ? <rect x="4" y="1" width="9" height="9" rx="2" fill={it.color} />
              : markType === 'circle' ? <circle cx="9" cy="5" r="4.5" fill={it.color} />
              : <line x1="0" y1="5" x2="18" y2="5" stroke={it.color} strokeWidth="2.5" strokeDasharray={it.dash?.length ? it.dash.join(' ') : undefined} />}
          </svg>
          <span>{it.name}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- export */

export const downloadBlob = dl;

/** Composites every canvas + inline SVG inside `root` into one PNG (SVG must use resolved colours, never var()). */
export async function renderPng(root: HTMLElement, theme: ChartTheme, scale = 2): Promise<Blob | null> {
  return rasterize(root, theme.surface, scale, 'image/png');
}

/** CSV text for the chart export (BOM, quoted cells, formula-neutralized text); same as chartExport.toCsv. */
export const toCsvText = toCsvExport;

/* ---------------------------------------------------------------- frame */

export interface FrameContext {
  width: number;
  height: number;
  theme: ChartTheme;
  tooltip: TooltipHandle;
}
const Ctx = createContext<FrameContext | null>(null);
export const useFrame = () => useContext(Ctx);

export type ExportFormat = 'png' | 'jpeg' | 'svg' | 'csv' | 'xlsx' | 'print';

/** Imperative handle (apiRef): programmatic exports. */
export interface ChartApi {
  exportAsImage: (opts?: { type?: 'image/png' | 'image/jpeg' | 'image/webp'; quality?: number; pixelRatio?: number }) => Promise<void>;
  exportAsSvg: () => void;
  exportAsPrint: () => Promise<void>;
  exportAsCsv: () => void;
  exportAsExcel: (opts?: { fileName?: string; includeHeaders?: boolean; escapeFormulas?: boolean }) => void;
}

export interface ChartFrameProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Plot-area height in px, or '100%' to fill the parent. Default 300. */
  height?: number | string;
  legend?: LegendItem[] | ((theme: ChartTheme) => LegendItem[]);
  legendPosition?: 'top' | 'bottom' | 'right' | 'left';
  /** Legend swatch: 'line' (default), 'square' or 'circle'. */
  legendMark?: LegendMark;
  legendDirection?: 'horizontal' | 'vertical';
  onLegendToggle?: (id: string) => void;
  onLegendIsolate?: (id: string) => void;
  /** Extra controls rendered in the header (e.g. a range selector). */
  actions?: ReactNode;
  footer?: ReactNode;
  /** Result of useScaleCheck(): shows a small notice under the chart when the data is beyond its measured recommended size (see limits.ts). */
  scale?: ScaleResult;
  loading?: boolean;
  /** Data is being re-fetched but the old chart should stay visible (dimmed, with a slim progress bar). */
  refreshing?: boolean;
  /** Defer drawing until the chart scrolls near the viewport (default true): pages with many charts open instantly. */
  lazy?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
  /** Rows for the CSV export and the accessible data table: first row = headers. */
  exportRows?: () => (string | number | null | undefined)[][];
  exportName?: string;
  /** Short text read by screen readers. */
  summary?: string;
  /** Hide the export menu. */
  noExport?: boolean;
  /** Entries in the export menu (default png, svg, csv, print). */
  exportFormats?: ExportFormat[];
  /** Filled with imperative export methods once mounted. */
  apiRef?: React.MutableRefObject<ChartApi | null>;
  sx?: CSSProperties;
  children: (ctx: FrameContext) => ReactNode;
}

export function ChartFrame(p: ChartFrameProps) {
  const root = useRef<HTMLDivElement>(null);
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const theme = useChartTheme(root);
  const tip = useRef<TooltipHandle>(null);
  const tooltip = useMemo<TooltipHandle>(() => ({ show: (x, y, c) => tip.current?.show(x, y, c), hide: () => tip.current?.hide() }), []);
  const [menu, setMenu] = useState(false);
  const menuWrap = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const menuItems = () => (menuWrap.current ? Array.from(menuWrap.current.querySelectorAll<HTMLElement>('[role="menuitem"]')) : []);
  // ARIA menu-button pattern: focus the first item on open, close on outside pointerdown, Escape (refocus trigger) or focus leaving
  useEffect(() => {
    if (!menu) return;
    menuItems()[0]?.focus();
    const down = (e: PointerEvent) => { if (menuWrap.current && !menuWrap.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [menu]);
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (!menu) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(false); menuBtn.current?.focus(); return; }
    if (e.key === 'Tab') { setMenu(false); return; }
    const items = menuItems();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const nxt = stepFocus(at, items.length, e.key === 'ArrowRight' || e.key === 'ArrowLeft' ? '' : e.key);
    if (nxt != null) { e.preventDefault(); items[nxt]?.focus(); }
  };
  const [seen, setSeen] = useState(p.lazy === false || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !root.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(root.current);
    return () => io.disconnect();
  }, [seen]);
  const fill = p.height === '100%';
  const h = typeof p.height === 'number' ? p.height : fill ? undefined : 300;

  const loc = useChartLocale();
  const T = loc.text;
  const name = p.exportName || 'chart';
  const csvNow = useCallback(() => {
    if (!p.exportRows) return;
    dl(`${name}.csv`, new Blob([toCsvText(p.exportRows())], { type: 'text/csv;charset=utf-8' }));
  }, [p, name]);
  const api = useMemo<ChartApi>(() => ({
    exportAsImage: async (o) => { if (boxRef.current) await exportImage(boxRef.current, theme.surface, name, o); },
    exportAsSvg: () => { if (boxRef.current) exportSvg(boxRef.current, theme.surface, name); },
    exportAsPrint: async () => { if (boxRef.current) await exportPrint(boxRef.current, theme.surface, typeof p.title === 'string' ? p.title : name); },
    exportAsCsv: csvNow,
    exportAsExcel: (o) => { if (p.exportRows) downloadXlsx(o?.fileName || name, p.exportRows(), { sheetName: typeof p.title === 'string' ? p.title : name, includeHeaders: o?.includeHeaders, escapeFormulas: o?.escapeFormulas }); },
  }), [boxRef, theme.surface, name, p.title, csvNow]);
  useEffect(() => { if (p.apiRef) { p.apiRef.current = api; return () => { if (p.apiRef) p.apiRef.current = null; }; } }, [api, p.apiRef]);
  const run = (f: () => unknown) => () => { setMenu(false); void f(); };
  const formats = (p.exportFormats || ['png', 'svg', 'csv', 'print']).filter((f) => (f !== 'csv' && f !== 'xlsx') || p.exportRows);

  const ctx: FrameContext = { width: size.width, height: size.height, theme, tooltip };
  const showState = p.loading || p.error || p.empty;
  const pending = !seen && !showState;
  const legendItems = typeof p.legend === 'function' ? p.legend(theme) : p.legend;
  const legendEl = legendItems && legendItems.length > 0 && (
    <Legend items={legendItems} theme={theme} onToggle={p.onLegendToggle} onIsolate={p.onLegendIsolate} position={p.legendPosition} markType={p.legendMark} direction={p.legendDirection} label={T.legend} />
  );
  const pos = p.legendPosition || 'top';

  return (
    <div
      ref={root}
      className="fz-chart"
      role="figure"
      aria-label={p.summary || (typeof p.title === 'string' ? p.title : T.chart)}
      dir={loc.rtl ? 'rtl' : undefined}
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', width: '100%', height: fill ? '100%' : undefined, minHeight: 0, background: 'transparent', color: theme.text, fontFamily: theme.font, boxSizing: 'border-box', ...p.sx }}
    >
      {(p.title || p.subtitle || p.actions || (!p.noExport && !showState)) && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {p.title && <div style={{ fontSize: theme.fontSize.title, fontWeight: 500, lineHeight: '22px', color: theme.text }}>{p.title}</div>}
            {p.subtitle && <div style={{ fontSize: 12, color: theme.label, lineHeight: '16px' }}>{p.subtitle}</div>}
          </div>
          {p.actions}
          {!p.noExport && !showState && (
            <div ref={menuWrap} style={{ position: 'relative' }} onKeyDown={onMenuKey}
              onBlur={(e) => { const to = e.relatedTarget as Node | null; if (menu && to && menuWrap.current && !menuWrap.current.contains(to)) setMenu(false); }}>
              <button ref={menuBtn} type="button" aria-label={T.exportChart} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} style={{ all: 'unset', cursor: 'pointer', padding: '2px 6px', borderRadius: 3, color: theme.label, fontSize: 16, lineHeight: '20px' }}>⋯</button>
              {menu && (
                <div role="menu" style={{ position: 'absolute', right: 0, top: 24, zIndex: 6, background: theme.surface, border: `1px solid ${theme.divider}`, borderRadius: 4, boxShadow: `0 3px 8px ${theme.grid}`, minWidth: 140, padding: '4px 0' }}>
                  {formats.map((f) => (
                    <MenuItem key={f} theme={theme} onClick={run(f === 'png' ? () => api.exportAsImage() : f === 'jpeg' ? () => api.exportAsImage({ type: 'image/jpeg' }) : f === 'svg' ? api.exportAsSvg : f === 'print' ? api.exportAsPrint : f === 'xlsx' ? () => api.exportAsExcel() : api.exportAsCsv)}>
                      {f === 'png' ? T.downloadPng : f === 'jpeg' ? T.downloadJpeg : f === 'svg' ? T.downloadSvg : f === 'print' ? T.print : f === 'xlsx' ? T.downloadXlsx : T.downloadCsv}
                    </MenuItem>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {pos === 'top' && legendEl}
      <div style={{ display: 'flex', flex: fill ? 1 : undefined, minHeight: 0 }}>
        {pos === 'left' && legendEl}
        <div ref={boxRef} style={{ position: 'relative', flex: 1, minWidth: 0, height: h, minHeight: fill ? 0 : undefined, overflow: 'hidden' }}>
          {showState || pending ? (
            <StateMessage theme={theme} loading={p.loading || pending} error={p.error} text={p.emptyText} loc={loc.text} />
          ) : (
            size.width > 0 && size.height > 0 && (
              <div className="fzc-fade" style={{ position: 'absolute', inset: 0, opacity: p.refreshing ? 0.55 : 1, transition: 'opacity 160ms ease', pointerEvents: p.refreshing ? 'none' : undefined }}>
                <Ctx.Provider value={ctx}>{p.children(ctx)}</Ctx.Provider>
              </div>
            )
          )}
          {p.refreshing && !showState && <div aria-hidden="true" className="fzc-bar" style={{ background: `linear-gradient(90deg, transparent, ${theme.primary}, transparent)` }} />}
          <style>{FZC_CSS}</style>
          <TooltipLayer ref={tip} theme={theme} bounds={size} />
        </div>
        {pos === 'right' && legendEl}
      </div>
      {pos === 'bottom' && legendEl}
      {p.scale && p.scale.level !== 'ok' ? <div style={{ padding: '2px 4px' }}><ScaleNotice result={p.scale} /></div> : null}
      {p.footer}
    </div>
  );
}

function MenuItem({ children, onClick, theme }: { children: ReactNode; onClick: () => void; theme: ChartTheme }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} style={{ all: 'unset', display: 'block', width: '100%', boxSizing: 'border-box', cursor: 'pointer', padding: '6px 14px', fontSize: 13, color: theme.text }}
      onMouseEnter={(e) => { e.currentTarget.style.background = theme.statusSoft.neutral; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
      {children}
    </button>
  );
}

const FZC_CSS = '@keyframes fzc-fade{from{opacity:0}to{opacity:1}}.fzc-fade{animation:fzc-fade 220ms ease-out both}@keyframes fzc-bar{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}.fzc-bar{position:absolute;left:0;top:0;height:2px;width:100%;animation:fzc-bar 1.1s ease-in-out infinite}@keyframes fzc-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}@media (prefers-reduced-motion:reduce){.fzc-fade,.fzc-bar{animation:none}.fzc-sk{animation:none!important}}';

/** Chart-shaped skeleton: gridlines, axis stubs and a shimmering silhouette, so loading never collapses the layout or flashes a spinner. */
function Skeleton({ theme }: { theme: ChartTheme }) {
  const bars = [0.45, 0.7, 0.55, 0.85, 0.6, 0.75, 0.4, 0.65, 0.5, 0.8];
  const shimmer = { backgroundImage: `linear-gradient(90deg, ${theme.grid} 0%, ${theme.statusSoft.neutral} 50%, ${theme.grid} 100%)`, backgroundSize: '200% 100%', animation: 'fzc-shimmer 1.4s ease-in-out infinite' } as const;
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, padding: '8px 12px 24px 40px', boxSizing: 'border-box' }}>
      {[0, 1, 2, 3].map((i) => <div key={i} style={{ position: 'absolute', left: 40, right: 12, top: `${8 + i * 24}%`, height: 1, background: theme.grid, opacity: 0.5 }} />)}
      {[0, 1, 2, 3].map((i) => <div key={i} className="fzc-sk" style={{ position: 'absolute', left: 8, top: `calc(${8 + i * 24}% - 5px)`, width: 22, height: 10, borderRadius: 3, ...shimmer }} />)}
      <div style={{ position: 'absolute', left: 40, right: 12, top: 8, bottom: 24, display: 'flex', alignItems: 'flex-end', gap: '2.5%' }}>
        {bars.map((b, i) => <div key={i} className="fzc-sk" style={{ flex: 1, height: `${b * 100}%`, borderRadius: '3px 3px 0 0', opacity: 0.8, ...shimmer, animationDelay: `${i * 60}ms` }} />)}
      </div>
      <div style={{ position: 'absolute', left: 40, right: 12, bottom: 6, display: 'flex', justifyContent: 'space-between' }}>
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="fzc-sk" style={{ width: 28, height: 8, borderRadius: 3, ...shimmer }} />)}
      </div>
    </div>
  );
}

function StateMessage({ theme, loading, error, text, loc }: { theme: ChartTheme; loading?: boolean; error?: string | null; text?: string; loc: { loading: string; noData: string } }) {
  if (loading && !error) return <><Skeleton theme={theme} /><style>{FZC_CSS}</style><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }} role="status">{loc.loading}</span></>;
  return (
    <div className="fzc-fade" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8, color: error ? theme.status.error : theme.label, fontSize: 13, textAlign: 'center', padding: 12 }}>
      <style>{FZC_CSS}</style>
      {error ? <span role="alert">{error}</span> : <span>{text || loc.noData}</span>}
    </div>
  );
}

/* ---------------------------------------------------------------- shared number formatting */

export type NumFmt = (v: number) => string;

/** Compact human number: 1.2k, 3.4M, 0.25, 12. Keeps `digits` significant decimals. */
export function compact(v: number, digits = 1): string {
  if (!isFinite(v)) return '';
  const a = Math.abs(v);
  if (a >= 1e9) return trim(v / 1e9, digits) + 'B';
  if (a >= 1e6) return trim(v / 1e6, digits) + 'M';
  if (a >= 1e4) return trim(v / 1e3, digits) + 'k';
  if (a >= 100) return String(Math.round(v));
  if (a === 0) return '0';
  if (a >= 1) return trim(v, digits);
  return trim(v, Math.max(digits, 2 - Math.floor(Math.log10(a))));
}
const trim = (v: number, d: number) => { const s = v.toFixed(d); return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s; };

/** Full-precision tooltip number with thousands separators. */
export function full(v: number, max = 4): string {
  if (!isFinite(v)) return '';
  return v.toLocaleString('en-US', { maximumFractionDigits: max });
}
