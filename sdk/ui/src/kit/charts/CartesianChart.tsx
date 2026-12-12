/*
 * CartesianChart: one engine for line, step, area, column/bar, range bar, scatter, bubble, band (range area), candlestick and
 * OHLC series on linear / time / utc / log / sqrt / pow / symlog / categorical (band, point) x axes, with any number of y axes
 * (any scale type, reversible), stacking (offsets none / diverging / expand / silhouette / wiggle, orders none / reverse /
 * appearance / ascending / descending / insideOut), value-driven colour (piecewise, continuous, ordinal colour maps, gradients,
 * patterns), curves, labels, reference lines / areas / points, zoom (wheel, drag, pinch, slider, range buttons, keyboard), brush
 * selection, highlight scopes with fading, keyboard navigation with aria-live announcements, tooltips (axis / item), click events,
 * localization and export. Marks draw on canvas (fast at 100k points); axes, grid, crosshair and annotations are SVG.
 *
 * Specialised charts (SPC, box plot, waterfall, pareto, combo, timeseries...) are thin wrappers that build series + annotations
 * for this engine. Every option added beyond the original API is optional and backward compatible.
 */
/* Limits (scale): cartesian-line, cartesian-area, cartesian-line-gaps, cartesian-scatter, cartesian-bar. Recommended / hard maximum, what happens beyond, and the pattern for bigger data are in limits.ts and LIMITS.md (measured with tools/scaleLab.cjs); the component warns once per instance and shows a small notice (onLimitExceeded) when data goes past the recommended size. */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CanvasLayer, ChartFrame, TipRows, compact, useChartTheme } from './ChartFrame';
import type { ChartApi, ExportFormat, FrameContext, LegendItem, LegendMark, NumFmt } from './ChartFrame';
import { clamp, colorRamp, parseColor, scaleBand, scaleLinear, scaleLog, scalePoint, scalePow, scaleSqrt, scaleSymlog, scaleTime, scaleUtc, timeFormat, timeTickFormat } from './scale';
import type { Scale } from './scale';
import { nearestIndex } from './stats';
import { readableColor, seriesColor } from './chartTheme';
import type { ChartTheme } from './chartTheme';
import { colorForValue, gradientStops, pickByMode, resolvePalette } from './colorRules';
import type { ColorMap } from './colorRules';
import { stackSeries } from './stackLogic';
import type { StackOffset, StackOrder } from './stackLogic';
import { applyOps, curveOps, resolveCurve } from './curves';
import type { CurveType } from './curves';
import { sampleIndices } from './sampling';
import type { SamplingKind } from './sampling';
import { announce, nextFocus } from './a11yLogic';
import type { FocusPos } from './a11yLogic';
import { clampWindow, panWindow, resolveRange, zoomWindow } from './zoomLogic';
import type { RangeButton } from './zoomLogic';
import { compareX, logSafe, toNum, toXValue, planBandLabels, dedupeTickLabels, fitText, thinTicks, applyDomainLimit, autoRotation, bandTickFracs, barSlotLayout, brushRect, candleWidth, declutter, distToRect, extentOf, groupSpans, inRect, labelText, markVisible, pickTicks, pinchFactor, previewPath, rotatedExtent, sortTooltipRows } from './cartesianLogic';
import type { BandLabelPlan, BrushDirection, DomainLimit, Rect, TooltipSort } from './cartesianLogic';
import { BrushOverlay, ChartToolbar, LiveRegion, ZoomSlider, rangeActions } from './ChartExtras';
import type { ToolbarAction } from './ChartExtras';
import { interpolate, useChartLocale } from './chartLocale';
import { useScaleCheck } from '../scaleNotice';
import { buildMorph, ease, lerp, sampleMorph, useAnimationConfig, useMorphProgress, useResolvedAnimation } from './animation';
import type { AnimationConfig, Morph } from './animation';
import { aggregateBars, dedupeByCell, densityAt, densityGrid, densityLevel } from './scatterBin';
import type { Density } from './scatterBin';
import type { ScaleResult } from '../limits';
import { maxOf, pushAll } from './safeMath';

/* ---------------------------------------------------------------- public types */

export type Accessor<D, V> = string | ((d: D, i: number) => V);
export type SeriesType = 'line' | 'step' | 'area' | 'bar' | 'scatter' | 'bubble' | 'band' | 'rangeBar' | 'candlestick' | 'ohlc';
export type XKind = 'linear' | 'time' | 'utc' | 'log' | 'sqrt' | 'pow' | 'symlog' | 'band' | 'point';
export type YScaleKind = 'linear' | 'log' | 'sqrt' | 'pow' | 'symlog';
export type MarkShape = 'circle' | 'square' | 'triangle' | 'triangle-down' | 'diamond' | 'cross' | 'star' | 'wye' | 'circle-hollow' | 'square-hollow' | 'triangle-hollow' | string;

export interface HighlightScope { highlight?: 'none' | 'item' | 'series'; fade?: 'none' | 'series' | 'global'; }
export interface ItemId { seriesId: string; dataIndex?: number; }
export type SeriesColorMap = ColorMap & { /** Which value drives the colour: y (default), x, or z (the series' colorBy values). */ axis?: 'x' | 'y' | 'z' };
export type SeriesPattern = 'stripes' | 'dots' | 'cross' | 'grid';

export interface CartesianSeries<D = any> {
  id: string;
  /** Legend / tooltip text (or a function of the location). */
  name?: string;
  label?: string | ((location: 'legend' | 'tooltip') => string);
  type?: SeriesType;
  data: D[];
  x?: Accessor<D, number | string | Date>;
  y?: Accessor<D, number | null | undefined>;
  /** Lower edge for `band` and `rangeBar` series (upper edge = y). */
  y0?: Accessor<D, number | null | undefined>;
  /** Bubble size accessor. */
  size?: Accessor<D, number>;
  /** `ohlc` / `candlestick`: returns [open, high, low, close] or { open, high, low, close } (also o/h/l/c). */
  ohlc?: Accessor<D, number[] | { open?: number; high?: number; low?: number; close?: number; o?: number; h?: number; l?: number; c?: number }>;
  /** Third value per point (scatter / bubble colour by value with a `colorMap` whose axis is 'z'). */
  colorBy?: Accessor<D, number>;
  color?: string;
  /** 'left' / 'right' or the id of an axis declared in `yAxes`. */
  axis?: string;
  /** Series sharing a stack key stack on top of each other (needs `stacked` on the chart). Lines stack only when this is set. */
  stack?: string;
  stackOffset?: StackOffset;
  stackOrder?: StackOrder;
  dash?: number[];
  width?: number;
  /** Marker shape, or false to hide. Auto: shown when there are few points. */
  marker?: MarkShape | false;
  /** MUI-style mark visibility: true, false, 'start', 'end' or a predicate on the point index. */
  showMark?: boolean | 'start' | 'end' | ((p: { index: number }) => boolean);
  /** Marker radius in px (default 3.5 on lines, 4 on scatter). */
  markSize?: number;
  /** Interpolation: linear, monotoneX, monotoneY, catmullRom, natural, bumpX, bumpY, step, stepBefore, stepAfter, stepMiddle. */
  curve?: CurveType;
  /** Legacy flag for curve: 'monotoneX'. */
  smooth?: boolean;
  /** Bridge gaps (null values) with a straight connection instead of breaking the line. */
  connectNulls?: boolean;
  /** Area fill baseline: 'min', 'max' or a value (default 0). Not used for stacked areas. */
  baseline?: 'min' | 'max' | number;
  fillOpacity?: number;
  /** Two colours: vertical gradient fill for areas (top, bottom) and bars (tip, base). */
  gradient?: [string, string];
  /** Hatch pattern fill (bars and areas) for colour-blind redundancy. */
  pattern?: SeriesPattern;
  /** Value labels. true or 'value' = formatted value; a function returns the text (null hides). */
  labels?: boolean | 'value' | ((v: number, ctx: { dataIndex: number }) => string | null | undefined);
  /** Bars: 'outside' (default) or 'center'. Other series: 'above' (default) or 'below'. */
  labelPlacement?: 'outside' | 'center' | 'above' | 'below';
  unit?: string;
  /** Tooltip / label value text; return null to hide the row. */
  valueFormatter?: (v: number | null, ctx: { dataIndex: number }) => string | null | undefined;
  /** Per-point colour (bars / scatter), e.g. highlight a violation. */
  pointColor?: (d: D, i: number) => string | undefined;
  /** Value-driven colour: piecewise thresholds, continuous ramp or ordinal values. Strokes/fills become gradients along the axis. */
  colorMap?: SeriesColorMap;
  /** Hidden from the legend (helper series such as limits). */
  hideFromLegend?: boolean;
  /** Bars on a numeric/time x axis: bar width in x data units (e.g. histogram bin width). */
  barWidth?: number;
  /** Bar series sharing a barGroup draw in the same slot (overlap) instead of side by side. */
  barGroup?: string;
  /** Smallest drawn bar thickness in px (ignored for zero/null values and stacked series). */
  minBarSize?: number;
  /** Candles: colours when close >= open / close < open (string or function of the mode). */
  upColor?: string | ((mode: 'light' | 'dark') => string);
  downColor?: string | ((mode: 'light' | 'dark') => string);
  /** Highlight / fade behaviour on hover for this series (overrides the chart default). */
  highlightScope?: HighlightScope;
  disableHighlight?: boolean;
}

/** Custom tooltip content: return a node to replace the default, null to suppress it, undefined for the default. */
export interface TooltipInfo {
  title: ReactNode;
  label?: string;
  points: { series: string; name: string; color: string; value: number; index: number; datum: any; x: number }[];
}

export interface RefLine { axis: 'x' | 'y' | 'y2'; /** Target a y axis declared in yAxes. */ axisId?: string; value: number | string | Date; label?: string; color?: string; dash?: number[]; width?: number; labelAlign?: 'start' | 'middle' | 'end'; spacing?: { x?: number; y?: number }; labelStyle?: { fontSize?: number; fontWeight?: number | string; fill?: string }; }
export interface RefBand { axis: 'x' | 'y' | 'y2'; axisId?: string; from: number | string | Date; to: number | string | Date; color?: string; opacity?: number; label?: string; }
/** A rectangle bounded on x, y or both (omitted = the full axis). */
export interface RefArea { x?: [number | string | Date, number | string | Date]; y?: [number, number]; axisId?: string; color?: string; opacity?: number; label?: string; }
export interface RefPoint { x: number | string | Date; y: number; axisId?: string; r?: number; color?: string; stroke?: string; label?: string; }

export interface AxisCommon {
  title?: string;
  /** Tick / tooltip text. `ctx.location`: 'tick', 'tooltip' or 'zoom-slider-tooltip'. */
  format?: (v: any, ctx?: { location: 'tick' | 'tooltip' | 'zoom-slider-tooltip' }) => string;
  reverse?: boolean;
  min?: number | null;
  max?: number | null;
  /** 'nice' (default for y), 'strict' (exact data extent, default for x) or a function. */
  domainLimit?: DomainLimit;
  tickNumber?: number;
  tickMinStep?: number;
  /** Show only these tick values, or those the predicate accepts. */
  tickInterval?: number[] | ((v: number, index: number) => boolean);
  /** Tick mark length in px (default 4 on x, 0 on y). */
  tickSize?: number;
  disableLine?: boolean;
  disableTicks?: boolean;
  tickLabelStyle?: { fontSize?: number; fontWeight?: number | string; fill?: string };
  labelStyle?: { fontSize?: number; fontWeight?: number | string; fill?: string };
  /** Hide this axis' value in the tooltip header (x axis). */
  hideTooltip?: boolean;
  /** Colour the axis from a colour map (bars / lines / areas on this axis). Wins over a series colorMap. */
  colorMap?: ColorMap;
}
export interface XAxisSpec extends AxisCommon {
  scale?: XKind;
  position?: 'bottom' | 'top' | 'none';
  /** Band / point axes: where the tick line sits in the band, and where the label sits. */
  tickPlacement?: 'start' | 'middle' | 'end' | 'extremes';
  tickLabelPlacement?: 'tick' | 'middle';
  /** Degrees (negative rotates counter-clockwise), or 'auto' to rotate only when labels collide. */
  tickLabelRotate?: number | 'auto';
  /** Show every n-th label on a band axis, or those the predicate accepts (by category index). */
  tickLabelInterval?: number | ((index: number) => boolean);
  /** Grouped band axes: each entry adds a row of group labels (e.g. month -> quarter). */
  groups?: { getValue: (category: string, index: number) => string }[];
  exponent?: number;
  constant?: number;
  /** Fixed height in px for the axis band, or 'auto'. */
  height?: number | 'auto';
}
export interface YAxisSpec extends AxisCommon {
  id: string;
  position?: 'left' | 'right' | 'none';
  scale?: YScaleKind;
  exponent?: number;
  constant?: number;
  /** Fixed width in px for the axis band, or 'auto'. */
  width?: number | 'auto';
  /** Colour of the axis line, ticks and labels (pair an axis with its series). */
  color?: string;
}

export interface AxisHighlightSpec { x?: 'line' | 'band' | 'none'; y?: 'line' | 'none'; /** Show the hovered x value as a tag on the axis. */ label?: boolean; }
export interface TooltipSpec {
  /** 'axis' (default): every series at the hovered x. 'item': only the hovered item. 'none'. */
  trigger?: 'axis' | 'item' | 'none';
  sort?: TooltipSort;
  /** Where the tooltip sits: at the pointer (default), at the hovered mark, or at the top of the chart. */
  anchor?: 'pointer' | 'node' | 'chart';
  hideHeader?: boolean;
  /** Controlled: true shows the tooltip for `item` / `axisIndex` (hover is ignored), false hides it always, undefined = hover driven. */
  open?: boolean;
  item?: ItemId;
  axisIndex?: number;
  /** Pixel position inside the chart that overrides the anchor (controlled tooltips). */
  position?: { x: number; y: number };
  /** Custom content (same contract as renderTooltip). */
  content?: (info: TooltipInfo) => ReactNode | null | undefined;
}
export interface ZoomInteraction {
  /** Wheel zoom: 'ctrl' (default, ctrl/cmd + wheel), 'always', or false. */
  wheel?: 'ctrl' | 'always' | false;
  /** Plain drag: 'select' (default, zoom to the dragged range), 'pan', or false. Shift/alt-drag always pans. */
  drag?: 'select' | 'pan' | false;
  pinch?: boolean;
  /** Double click / double tap resets the zoom (default true). */
  doubleClickReset?: boolean;
  keyboard?: boolean;
  /** Wheel with shift (or horizontal wheel) pans when zoomed (default true). */
  panWheel?: boolean;
  /** Touch: tap, then drag vertically (up zooms in, down zooms out). Default false. */
  tapAndDrag?: boolean;
  /** Animate zoom changes that come from buttons, keys, ranges and resets (default true; drags and wheel stay direct). */
  animate?: boolean;
}
export interface BrushSelection { /** Selected x range in data units (or category indexes). */ x: [number, number]; /** Selected y range on the first y axis. */ y: [number, number]; /** Pixel rectangle. */ rect: Rect; /** Items inside the rectangle. */ items: { seriesId: string; dataIndex: number }[]; }
export interface BrushSpec { enabled?: boolean; direction?: BrushDirection; onChange?: (sel: BrushSelection | null) => void; /** Keep the rectangle after release (default true). */ persist?: boolean; /** Hide the tooltip while brushing (default true). */ preventTooltip?: boolean; }
export interface ZoomSliderSpec { height?: number; showTooltip?: boolean | 'hover'; /** Draw the series as a mini preview inside the track (true = all, or series ids). */ preview?: boolean | string[]; }

export interface ItemClickInfo { type: SeriesType; seriesId: string; dataIndex: number; datum: any; value: number; }
export interface AxisClickInfo { dataIndex: number; axisValue: number | string | Date; seriesValues: Record<string, number | null>; }

export interface CartesianChartProps {
  series: CartesianSeries[];
  title?: ReactNode;
  subtitle?: ReactNode;
  height?: number | string;
  xKind?: XKind;
  /** x axis options (ticks, placement, groups, rotation, reverse, domainLimit, colorMap...). The flat props below stay supported. */
  xAxis?: XAxisSpec;
  /** y axes. Series pick one with `axis: id`. 'left' and 'right' exist implicitly. */
  yAxes?: YAxisSpec[];
  /** Force x domain [min,max] (numeric/time), otherwise from data. */
  xDomain?: [number, number];
  yDomain?: [number | null, number | null];
  y2Domain?: [number | null, number | null];
  yLog?: boolean;
  /** Stack bar/area series (and lines with a stack key). 'percent' normalises each x to 100. */
  stacked?: boolean | 'percent';
  stackOffset?: StackOffset;
  stackOrder?: StackOrder;
  /** Label the total above every bar stack (true or a formatter). */
  stackTotals?: boolean | ((total: number) => string);
  /** Horizontal bars (category axis on the left). Only for a band x axis with bar series. */
  horizontal?: boolean;
  xTitle?: string;
  yTitle?: string;
  y2Title?: string;
  xFormat?: (v: any) => string;
  yFormat?: NumFmt;
  y2Format?: NumFmt;
  tooltipFormat?: NumFmt;
  /** true = both, 'x' = vertical lines, 'y' = horizontal lines (default), or { vertical, horizontal }. */
  grid?: boolean | 'x' | 'y' | { vertical?: boolean; horizontal?: boolean };
  legend?: boolean | 'top' | 'bottom' | 'right' | 'left';
  legendMark?: LegendMark;
  legendDirection?: 'horizontal' | 'vertical';
  /** Controlled / initial hidden series ids, and the change callback. */
  hiddenItems?: string[];
  initialHiddenItems?: string[];
  onHiddenItemsChange?: (ids: string[]) => void;
  zoom?: boolean;
  zoomInteraction?: ZoomInteraction;
  zoomMinSpan?: number;
  zoomMaxSpan?: number;
  /** 'discard' (default): the y domain follows the visible x window. 'keep': y stays fitted to all data. */
  zoomFilterMode?: 'keep' | 'discard';
  /** Which axes zoom: 'x' (default), 'y' or 'xy' (drag selects a rectangle; alt+wheel zooms y; shift+arrow up/down pans y). */
  zoomAxes?: 'x' | 'y' | 'xy';
  /** Controlled / change callback for the y zoom window of the first y axis (null = full extent). */
  yZoomDomain?: [number, number] | null;
  onYZoomChange?: (z: [number, number] | null) => void;
  /** Dense bar charts (a band axis with more categories than pixels): 'auto' (default) bins bars per pixel with min/max/mean, 'off' draws every bar. */
  barAggregation?: 'auto' | 'off';
  /** Scatter: above this many visible points draw one mark per occupied pixel cell (default 8000). */
  scatterBinAbove?: number;
  /** Scatter: above this many visible points draw a density heatmap instead of marks (default 150000). */
  scatterDensityAbove?: number;
  /** Fires when the tooltip opens / moves / closes (hover, keyboard or controlled). */
  onTooltipChange?: (s: { open: boolean; item: ItemId | null; axisIndex: number | null }) => void;
  /** Overview slider under the plot. */
  zoomSlider?: boolean | ZoomSliderSpec;
  /** Controlled zoom window (null = full extent). When given, the chart does not keep its own zoom state. */
  zoomDomain?: [number, number] | null;
  initialZoom?: [number, number] | null;
  onZoomChange?: (z: [number, number] | null) => void;
  /** Toolbar with zoom in / out / reset and the range buttons. */
  showToolbar?: boolean;
  rangeButtons?: RangeButton[];
  brush?: BrushSpec;
  crosshair?: boolean;
  axisHighlight?: AxisHighlightSpec;
  tooltip?: TooltipSpec;
  /** Default highlight / fade behaviour on hover. */
  highlightScope?: HighlightScope;
  /** Controlled highlighted item (e.g. from a legend elsewhere) and the change callback (fires on hover too). */
  highlightedItem?: ItemId | null;
  onHighlightChange?: (item: ItemId | null) => void;
  /** Controlled highlighted x index (sync several charts), and the callback fired when the pointer crosses to another x. */
  highlightedAxis?: { axisId?: string; dataIndex: number }[];
  onHighlightedAxisChange?: (axis: { axisId: string; dataIndex: number }[]) => void;
  refLines?: RefLine[];
  refBands?: RefBand[];
  refAreas?: RefArea[];
  refPoints?: RefPoint[];
  /** Include zero in the y domain (default true when bars/areas are present). */
  includeZero?: boolean;
  /** Bar corner radius. */
  barRadius?: number;
  /** Fraction of the band left empty between groups (0-1, default 0.25). */
  barGap?: number;
  /** Gap between bars inside one category as a ratio of the bar width (negative = overlap). Default: touching. */
  barInnerGap?: number;
  /** Smallest drawn bar thickness in px for every bar series. */
  minBarSize?: number;
  /** Fires for the nearest data point under the pointer (legacy, any distance). Prefer onItemClick. */
  onPointClick?: (info: { series: string; index: number; datum: any }) => void;
  /** Fires only when a mark (bar, point, line, area, candle) is under the pointer. */
  onItemClick?: (info: ItemClickInfo) => void;
  /** Fires on every click inside the plot with the x index under the pointer and all series values there. */
  onAxisClick?: (info: AxisClickInfo) => void;
  /** Scatter hit radius in px (default 14), or 'item' = only the marker itself. */
  hitRadius?: number | 'item';
  /** Keyboard navigation between data points (default true). */
  disableKeyboardNavigation?: boolean;
  /** Series colour palette: array or function of the light/dark mode. */
  colors?: string[] | ((mode: 'light' | 'dark') => string[]);
  /** Plot margins in px. */
  margin?: Partial<{ top: number; right: number; bottom: number; left: number }>;
  /** Clip marks to the plot area (default true) with an outward offset in px (default 6, so edge markers and strokes are not cut). */
  clip?: boolean;
  clipOffset?: number;
  /** Data reduction for dense lines: 'lttb' (default), 'minmax', 'm4' or 'none'. */
  sampling?: SamplingKind;
  loading?: boolean;
  /** Keep the old chart visible (dimmed, slim progress bar) while new data loads. */
  refreshing?: boolean;
  /** Defer drawing until near the viewport (default true). */
  lazy?: boolean;
  error?: string | null;
  emptyText?: string;
  summary?: string;
  exportName?: string;
  exportFormats?: ExportFormat[];
  /** Receives imperative export methods (exportAsImage / exportAsSvg / exportAsPrint / exportAsCsv). */
  apiRef?: React.MutableRefObject<ChartApi | null>;
  /** Extra header controls. */
  actions?: ReactNode;
  /** Set false to skip the entry animation (streaming / frequently updated data). */
  /** Entry + data-update animation: false, true, or a config (duration, easing, stagger, maxPoints). Updates tween by point identity. */
  animate?: boolean | AnimationConfig;
  /** Minimum left plot margin in px (aligns stacked panels that share an x axis). */
  minLeft?: number;
  /** Custom tooltip body; see TooltipInfo. */
  renderTooltip?: (info: TooltipInfo) => ReactNode | null | undefined;
  /** Rendered over the plot SVG with the live scales (custom annotations). */
  overlay?: (ctx: PlotGeometry) => ReactNode;
  /** Rendered under the marks (backgrounds, custom bands) with the live scales. */
  underlay?: (ctx: PlotGeometry) => ReactNode;
  /** Decimate lines when visible points exceed this many per plot pixel x (default 2). */
  maxPointsPerPixel?: number;
  noExport?: boolean;
  /** Called once per instance when the data is beyond the measured recommended size (see limits.ts, LIMITS.md). */
  onLimitExceeded?: (r: ScaleResult) => void;
  /** A scale check made by a wrapper chart (Histogram, Candlestick, SPC ...) that replaces this chart's own. */
  scale?: ScaleResult;
  sx?: React.CSSProperties;
}

export interface PlotGeometry {
  x: Scale<any>; y: Scale<number>; y2?: Scale<number>;
  /** Every y axis scale by id. */
  yAxes: Record<string, Scale<number>>;
  plot: { left: number; top: number; width: number; height: number };
  theme: ChartTheme;
}

/* ---------------------------------------------------------------- prepared data */

interface Prepared {
  s: CartesianSeries;
  i: number;
  type: SeriesType;
  color: string;
  axisId: string;
  n: number;
  /** x as number: epoch-ms / value, or category index for band axes. */
  xs: Float64Array;
  /** y (top). NaN = gap. For stacked series this is the stacked top. */
  ys: Float64Array;
  /** Baseline (stack base, band lower, or 0). */
  y0s: Float64Array;
  /** Raw (unstacked) values, for the tooltip. */
  raw: Float64Array;
  sz?: Float64Array;
  zs?: Float64Array;
  /** OHLC: open, high, low (close = raw). */
  oh?: { o: Float64Array; h: Float64Array; l: Float64Array };
  stackKey?: string;
  stacked?: boolean;
  /** Per-point opacity while a data-update animation is running (enter / exit). */
  alpha?: Float64Array;
  /** The settled item this animated copy was made from. */
  orig?: Prepared;
}

const get = <D,>(d: D, a: Accessor<D, any> | undefined, i: number, fallbackKeys: string[], idx: number): any => {
  if (typeof a === 'function') return a(d, i);
  if (typeof a === 'string') return (d as any)?.[a];
  if (Array.isArray(d)) return (d as any)[idx];
  for (const k of fallbackKeys) if (d != null && (d as any)[k] !== undefined) return (d as any)[k];
  return undefined;
};
const toX = (v: any, kind: XKind): number => toXValue(v, kind === 'time' || kind === 'utc' ? kind : 'num');
const BAR_LIKE = new Set<SeriesType>(['bar', 'rangeBar']);
const isPoint = (t: SeriesType) => t === 'scatter' || t === 'bubble';

interface PrepOpts { stackOffset?: StackOffset; stackOrder?: StackOrder; palette?: string[]; }

function ohlcOf(v: any): [number, number, number, number] {
  if (Array.isArray(v)) return [toNum(v[0]), toNum(v[1]), toNum(v[2]), toNum(v[3])];
  if (v && typeof v === 'object') return [toNum(v.open ?? v.o), toNum(v.high ?? v.h), toNum(v.low ?? v.l), toNum(v.close ?? v.c)];
  return [NaN, NaN, NaN, NaN];
}

function prepare(series: CartesianSeries[], xKind: XKind, stacked: boolean | 'percent', theme: ChartTheme, o: PrepOpts = {}): { items: Prepared[]; categories: string[] } {
  const categories: string[] = [];
  const catIndex = new Map<string, number>();
  const addCat = (c: string) => { let k = catIndex.get(c); if (k === undefined) { k = categories.length; categories.push(c); catIndex.set(c, k); } return k; };
  const bandish = xKind === 'band' || xKind === 'point';
  const items: Prepared[] = series.map((s, i) => {
    const n = s.data.length;
    const type = s.type || 'line';
    const xs = new Float64Array(n), ys = new Float64Array(n), y0s = new Float64Array(n), raw = new Float64Array(n);
    const sz = type === 'bubble' ? new Float64Array(n) : undefined;
    const zs = s.colorBy !== undefined ? new Float64Array(n) : undefined;
    const isOhlc = type === 'candlestick' || type === 'ohlc';
    const oh = isOhlc ? { o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n) } : undefined;
    const hasStart = type === 'band' || type === 'rangeBar' || (type === 'bar' && s.y0 !== undefined);
    for (let k = 0; k < n; k++) {
      const d = s.data[k];
      const xv = get(d, s.x, k, ['x', 'label', 'name', 'time', 't'], 0);
      xs[k] = bandish ? addCat(String(xv instanceof Date ? xv.toISOString() : xv)) : toX(xv, xKind);
      if (isOhlc) {
        const [oo, hh, ll, cc] = ohlcOf(get(d, s.ohlc, k, ['ohlc'], 1));
        oh!.o[k] = oo; oh!.h[k] = hh; oh!.l[k] = ll; ys[k] = cc; raw[k] = cc; y0s[k] = oo;
      } else {
        const yv = toNum(get(d, s.y, k, type === 'rangeBar' ? ['end', 'y', 'value', 'v'] : ['y', 'value', 'v'], 1));
        ys[k] = yv; raw[k] = yv;
        y0s[k] = hasStart ? toNum(get(d, s.y0, k, ['start', 'y0', 'low', 'lo'], 2)) : 0;
      }
      if (sz) sz[k] = toNum(get(d, s.size, k, ['size', 'r', 'z'], 2));
      if (zs) zs[k] = toNum(get(d, s.colorBy, k, ['z', 'c'], 2));
    }
    // Keep numeric x ascending (binary-search hover + downsampling rely on it).
    if (!bandish && n > 1) {
      let sorted = true;
      for (let k = 1; k < n; k++) if (compareX(xs[k - 1], xs[k]) > 0) { sorted = false; break; }
      if (!sorted && !isPoint(type)) {
        const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => compareX(xs[a], xs[b]));
        const re = (src: Float64Array) => { const t = order.map((k) => src[k]); order.forEach((_, k) => { src[k] = t[k]; }); };
        [xs, ys, y0s, raw].forEach(re);
        if (oh) [oh.o, oh.h, oh.l].forEach(re);
        if (zs) re(zs);
        s = { ...s, data: order.map((k) => s.data[k]) };
      }
    }
    return { s, i, type, color: o.palette ? s.color || o.palette[i % o.palette.length] : seriesColor(theme, i, s.color), axisId: s.axis || 'left', n, xs, ys, y0s, raw, sz, zs, oh };
  });

  if (stacked) {
    const groups = new Map<string, Prepared[]>();
    for (const it of items) {
      const family = it.type === 'bar' ? 'bar' : it.type === 'area' ? 'area' : (it.type === 'line' || it.type === 'step') && it.s.stack ? 'line' : null;
      if (!family) continue;
      const key = `${it.axisId}|${family}|${it.s.stack || 'default'}`;
      it.stackKey = key; it.stacked = true;
      (groups.get(key) || groups.set(key, []).get(key)!).push(it);
    }
    groups.forEach((g) => {
      const xsSet = new Set<number>();
      for (const it of g) for (let k = 0; k < it.n; k++) xsSet.add(it.xs[k]);
      const xsU = Array.from(xsSet).sort((a, b) => a - b);
      const at = new Map(xsU.map((x, i) => [x, i]));
      const values = g.map((it) => { const row = new Array<number>(xsU.length).fill(NaN); for (let k = 0; k < it.n; k++) row[at.get(it.xs[k])!] = it.raw[k]; return row; });
      const lead = g.find((it) => it.s.stackOffset) || g[0];
      const lead2 = g.find((it) => it.s.stackOrder) || g[0];
      const offset: StackOffset = stacked === 'percent' ? 'expand' : lead.s.stackOffset || o.stackOffset || 'diverging';
      const res = stackSeries(values, { offset, order: lead2.s.stackOrder || o.stackOrder || 'none' });
      const mul = stacked === 'percent' ? 100 : 1;
      g.forEach((it, gi) => {
        for (let k = 0; k < it.n; k++) {
          const cell = res[gi][at.get(it.xs[k])!];
          if (!isFinite(cell[1])) { it.ys[k] = NaN; it.y0s[k] = NaN; continue; }
          it.y0s[k] = cell[0] * mul; it.ys[k] = cell[1] * mul;
        }
      });
    });
  }
  return { items, categories };
}

/* ---------------------------------------------------------------- drawing helpers */

export function drawMarker(ctx: CanvasRenderingContext2D, shape: string, x: number, y: number, r: number, color: string, surface: string) {
  const hollow = shape.endsWith('-hollow');
  const base = hollow ? shape.slice(0, -7) : shape;
  ctx.beginPath();
  switch (base) {
    case 'square': ctx.rect(x - r, y - r, r * 2, r * 2); break;
    case 'triangle': ctx.moveTo(x, y - r * 1.15); ctx.lineTo(x + r * 1.05, y + r * 0.8); ctx.lineTo(x - r * 1.05, y + r * 0.8); ctx.closePath(); break;
    case 'triangle-down': ctx.moveTo(x, y + r * 1.15); ctx.lineTo(x + r * 1.05, y - r * 0.8); ctx.lineTo(x - r * 1.05, y - r * 0.8); ctx.closePath(); break;
    case 'diamond': ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.3, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r * 1.3, y); ctx.closePath(); break;
    case 'star': for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.55 : r * 1.35; const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); break;
    case 'wye': { const t = r * 0.55; ctx.moveTo(x - t, y - r * 1.2); ctx.lineTo(x, y - t * 0.2); ctx.lineTo(x + t, y - r * 1.2); ctx.lineTo(x + r * 0.2, y - r * 0.1); ctx.lineTo(x + r * 0.2, y + r * 1.2); ctx.lineTo(x - r * 0.2, y + r * 1.2); ctx.lineTo(x - r * 0.2, y - r * 0.1); ctx.closePath(); break; }
    case 'cross': ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); break;
    default: ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  if (base === 'cross') { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); return; }
  if (hollow) { ctx.fillStyle = surface; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.75; ctx.stroke(); }
  else { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = surface; ctx.lineWidth = 1; ctx.stroke(); }
}

const patternCache = new Map<string, CanvasPattern | null>();
function makePattern(c: CanvasRenderingContext2D, kind: SeriesPattern, color: string, bg: string): CanvasPattern | null {
  const key = `${kind}|${color}|${bg}`;
  if (patternCache.has(key)) return patternCache.get(key)!;
  const t = document.createElement('canvas'); t.width = 8; t.height = 8;
  const g = t.getContext('2d');
  if (!g) return null;
  g.fillStyle = bg; g.fillRect(0, 0, 8, 8);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 1.6;
  if (kind === 'stripes') { g.beginPath(); g.moveTo(-1, 9); g.lineTo(9, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(7, 9); g.lineTo(9, 7); g.stroke(); }
  else if (kind === 'dots') { g.beginPath(); g.arc(4, 4, 1.6, 0, Math.PI * 2); g.fill(); }
  else if (kind === 'cross') { g.beginPath(); g.moveTo(0, 0); g.lineTo(8, 8); g.moveTo(8, 0); g.lineTo(0, 8); g.stroke(); }
  else { g.beginPath(); g.moveTo(0, 4); g.lineTo(8, 4); g.moveTo(4, 0); g.lineTo(4, 8); g.stroke(); }
  const p = c.createPattern(t, 'repeat');
  patternCache.set(key, p);
  return p;
}

/** Tweens the visible x domain between zoom windows (programmatic changes only; `directRef` marks drag / wheel updates that must snap). */
function useAnimatedDomain(target: [number, number], zoomed: boolean, duration: number, easing: AnimationConfig['easing'], directRef: { current: number }): [number, number] {
  const [v, setV] = useState<[number, number]>(target);
  const cur = useRef<[number, number]>(target);
  const wasZoomed = useRef(zoomed);
  const sig = `${target[0]}|${target[1]}`;
  useEffect(() => {
    const from = cur.current;
    const snap = !duration || (!zoomed && !wasZoomed.current) || performance.now() - directRef.current < 150 || (from[0] === target[0] && from[1] === target[1]) || !isFinite(from[0] + from[1]);
    wasZoomed.current = zoomed;
    if (snap) { cur.current = target; setV(target); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = ease(easing, (now - t0) / duration);
      const nv: [number, number] = [lerp(from[0], target[0], t), lerp(from[1], target[1], t)];
      cur.current = nv; setV(nv);
      if (now - t0 < duration) raf = requestAnimationFrame(step); else { cur.current = target; setV(target); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return v;
}

/* ---------------------------------------------------------------- component */

const M = { top: 8, right: 20, bottom: 8, left: 8 };
const SLIDER_H = 30;

export function CartesianChart(props: CartesianChartProps) {
  const { series, stacked = false } = props;
  const pts = series.reduce((a, s) => a + s.data.length, 0);
  const own = useScaleCheck(series.some((s) => s.type === 'scatter' || s.type === 'bubble') ? 'cartesian-scatter' : props.xKind === 'band' ? 'cartesian-bar' : 'cartesian-line', pts, props.onLimitExceeded);
  const scaleRes = props.scale ?? own;
  const loc = useChartLocale();
  const theme0 = useChartTheme();
  const hiddenControlled = props.hiddenItems !== undefined;
  const [hiddenInner, setHiddenInner] = useState<Set<string>>(() => new Set(props.initialHiddenItems || []));
  const hidden = useMemo(() => (hiddenControlled ? new Set(props.hiddenItems) : hiddenInner), [hiddenControlled, props.hiddenItems, hiddenInner]);
  const onHiddenChange = props.onHiddenItemsChange;
  const setHidden = useCallback((next: Set<string>) => { if (!hiddenControlled) setHiddenInner(next); onHiddenChange?.(Array.from(next)); }, [hiddenControlled, onHiddenChange]);
  const [zoomInner, setZoomInner] = useState<[number, number] | null>(props.initialZoom ?? null);
  const zoomControlled = props.zoomDomain !== undefined;
  const zoom = zoomControlled ? props.zoomDomain! : zoomInner;
  const onZoomChange = props.onZoomChange;
  const setZoom = useCallback((z: [number, number] | null) => { if (!zoomControlled) setZoomInner(z); onZoomChange?.(z); }, [zoomControlled, onZoomChange]);
  const yZoomControlled = props.yZoomDomain !== undefined;
  const [yZoomInner, setYZoomInner] = useState<[number, number] | null>(null);
  const yZoom = yZoomControlled ? props.yZoomDomain! : yZoomInner;
  const onYZoomChange = props.onYZoomChange;
  const setYZoom = useCallback((z: [number, number] | null) => { if (!yZoomControlled) setYZoomInner(z); onYZoomChange?.(z); }, [yZoomControlled, onYZoomChange]);
  const xKind: XKind = props.xAxis?.scale || props.xKind || 'linear';

  const toggle = useCallback((id: string) => { const n = new Set(hidden); n.has(id) ? n.delete(id) : n.add(id); setHidden(n); }, [hidden, setHidden]);
  const isolate = useCallback((id: string) => {
    const all = series.filter((s) => !s.hideFromLegend).map((s) => s.id);
    const only = all.every((a) => a === id || hidden.has(a));
    setHidden(only ? new Set() : new Set(all.filter((a) => a !== id)));
  }, [series, hidden, setHidden]);

  const exportRows = useCallback(() => {
    const rows: (string | number | null)[][] = [['series', 'x', 'y']];
    series.forEach((s) => s.data.forEach((d, k) => {
      const x = get(d, s.x, k, ['x', 'label', 'name', 'time', 't'], 0);
      const y = s.type === 'candlestick' || s.type === 'ohlc' ? ohlcOf(get(d, s.ohlc, k, ['ohlc'], 1))[3] : get(d, s.y, k, ['y', 'value', 'v'], 1);
      rows.push([seriesLabel(s, 'legend'), x instanceof Date ? x.toISOString() : x, y ?? null]);
    }));
    return rows;
  }, [series]);

  const pos = props.legend === 'bottom' || props.legend === 'right' || props.legend === 'left' ? props.legend : 'top';
  const legendSeries = series.filter((s) => !s.hideFromLegend);
  const showLegend = props.legend !== false && legendSeries.length > 0 && (legendSeries.length > 1 || props.legend === true);

  // toolbar: zoom in/out/reset + range buttons (extent from the data)
  const needExtent = !!props.showToolbar || !!props.rangeButtons?.length;
  const extent = useMemo<[number, number]>(() => {
    if (!needExtent) return [0, 1];
    if (xKind === 'band' || xKind === 'point') { const set = new Set<string>(); series.forEach((s) => s.data.forEach((d, k) => { const v = get(d, s.x, k, ['x', 'label', 'name', 'time', 't'], 0); set.add(String(v instanceof Date ? v.toISOString() : v)); })); return [0, Math.max(0, set.size - 1)]; }
    const arrs: number[][] = series.map((s) => s.data.map((d, k) => toX(get(d, s.x, k, ['x', 'label', 'name', 'time', 't'], 0), xKind)));
    return extentOf(arrs);
  }, [needExtent, series, xKind]);
  const toolbar = props.showToolbar || props.rangeButtons?.length ? (() => {
    const acts: ToolbarAction[] = [];
    const minS = props.zoomMinSpan ?? 0, maxS = props.zoomMaxSpan ?? Infinity;
    if (props.showToolbar) {
      const cur: [number, number] = zoom || extent;
      acts.push({ id: 'zin', label: loc.text.zoomIn, icon: 'zoomIn', disabled: !props.zoom, onClick: () => setZoom(zoomWindow(cur, extent, 0.6, 0.5, minS, maxS)) });
      acts.push({ id: 'zout', label: loc.text.zoomOut, icon: 'zoomOut', disabled: !props.zoom || !zoom, onClick: () => setZoom(zoomWindow(cur, extent, 1 / 0.6, 0.5, minS, maxS)) });
      acts.push({ id: 'zreset', label: loc.text.resetZoom, icon: 'reset', disabled: !zoom && !yZoom, onClick: () => { setZoom(null); setYZoom(null); } });
    }
    if (props.rangeButtons?.length) pushAll(acts, rangeActions(props.rangeButtons, zoom, extent, (b) => setZoom(resolveRange(b.range, extent, xKind)), xKind));
    return <ChartToolbar actions={acts} theme={theme0} label={loc.text.chart} />;
  })() : null;

  const isEmpty = series.every((s) => s.data.length === 0);
  return (
    <ChartFrame scale={scaleRes}
      title={props.title} subtitle={props.subtitle} height={props.height} loading={props.loading} refreshing={props.refreshing} lazy={props.lazy} error={props.error} empty={isEmpty} emptyText={props.emptyText}
      exportRows={exportRows} exportName={props.exportName} exportFormats={props.exportFormats} apiRef={props.apiRef} summary={props.summary} noExport={props.noExport} sx={props.sx}
      legendPosition={pos} legendMark={props.legendMark} legendDirection={props.legendDirection} onLegendToggle={toggle} onLegendIsolate={isolate}
      actions={
        <>
          {toolbar}
          {!props.showToolbar && (zoom || yZoom) && <button type="button" onClick={() => { setZoom(null); setYZoom(null); }} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, padding: '2px 8px', border: '1px solid currentColor', borderRadius: 12, opacity: 0.8 }}>{loc.text.resetZoom}</button>}
          {props.actions}
        </>
      }
      legend={showLegend ? (theme) => { const pal = resolvePalette(props.colors, theme.mode); return legendSeries.map((s) => { const i = series.indexOf(s); const isLine = s.type === 'line' || s.type === 'step' || !s.type; return { id: s.id, name: seriesLabel(s, 'legend'), color: s.color || (pal ? pal[i % pal.length] : seriesColor(theme, i)), dash: s.dash || (isLine ? theme.dash[i % theme.dash.length] : undefined), hidden: hidden.has(s.id) } as LegendItem; }); } : undefined}
    >
      {(ctx) => (
        <Plot {...props} zoomEnabled={!!props.zoom} stacked={stacked} xKind={xKind} ctx={ctx} hidden={hidden} zoom={zoom} setZoom={setZoom} yZoom={yZoom} setYZoom={setYZoom} showLegend={showLegend} onLegend={toggle} />
      )}
    </ChartFrame>
  );
}

function seriesLabel(s: CartesianSeries, loc: 'legend' | 'tooltip'): string {
  return typeof s.label === 'function' ? s.label(loc) : s.label || s.name || s.id;
}

/* The legend needs the theme (series colours), so it is rendered by Plot's parent frame via legend items built here. */
interface PlotProps extends Omit<CartesianChartProps, 'zoom'> { ctx: FrameContext; hidden: Set<string>; zoom: [number, number] | null; yZoom: [number, number] | null; setYZoom: (z: [number, number] | null) => void; zoomEnabled?: boolean; setZoom: (z: [number, number] | null) => void; showLegend: boolean; onLegend: (id: string) => void; xKind: XKind; }

type HoverState = { x: number; y: number; pts: { it: Prepared; j: number }[]; mx: number; my: number; label?: string; xv?: number; item?: { it: Prepared; j: number } | null };

const Plot = memo(function Plot(p: PlotProps) {
  const { ctx, hidden } = p;
  const { theme, width, height } = ctx;
  const loc = useChartLocale();
  const palette = useMemo(() => resolvePalette(p.colors, theme.mode), [p.colors, theme.mode]);
  const prepared = useMemo(() => prepare(p.series, p.xKind, p.stacked || false, theme, { stackOffset: p.stackOffset, stackOrder: p.stackOrder, palette }), [p.series, p.xKind, p.stacked, p.stackOffset, p.stackOrder, theme, palette]);
  const all = prepared.items;
  const items = useMemo(() => all.filter((it) => !hidden.has(it.s.id)), [all, hidden]);
  const cats = prepared.categories;
  const bandish = p.xKind === 'band' || p.xKind === 'point';
  const horizontal = !!p.horizontal && p.xKind === 'band';
  const xs_ = p.xAxis || {};
  const fx = p.xFormat || (xs_.format ? (v: any) => xs_.format!(v, { location: 'tick' }) : undefined);
  const xTitle = p.xTitle ?? xs_.title;
  const xReverse = !!xs_.reverse;
  const xPos = xs_.position || 'bottom';
  const tick = xs_.tickLabelStyle?.fontSize ?? theme.fontSize.tick;
  const mg = { top: p.margin?.top ?? M.top, right: p.margin?.right ?? M.right, bottom: p.margin?.bottom ?? M.bottom, left: p.margin?.left ?? M.left };
  const nfmt = useMemo<NumFmt>(() => (v) => loc.formatNumber(v), [loc]);
  const tipFmt: NumFmt = p.tooltipFormat || nfmt;
  const lblFmt: NumFmt = useMemo(() => (v) => loc.formatNumber(v, { maximumFractionDigits: 1 }), [loc]);

  /* ---- x domain */
  const xExtent = useMemo<[number, number]>(() => {
    if (bandish) return [0, Math.max(0, cats.length - 1)];
    let lo = Infinity, hi = -Infinity;
    for (const it of all) for (let k = 0; k < it.n; k++) { const x = it.xs[k]; if (x < lo) lo = x; if (x > hi) hi = x; }
    return isFinite(lo) ? [lo, hi] : [0, 1];
  }, [all, cats.length, bandish]);
  const xDomTarget: [number, number] = useMemo(() => {
    if (p.zoom) return p.zoom;
    const d: [number, number] = p.xDomain || [xs_.min ?? xExtent[0], xs_.max ?? xExtent[1]];
    return typeof xs_.domainLimit === 'function' || xs_.domainLimit === 'nice' ? applyDomainLimit(d[0], d[1], xs_.domainLimit) : d;
  }, [p.zoom, p.xDomain, xs_.min, xs_.max, xs_.domainLimit, xExtent]);
  /** Timestamp of the last direct (drag / wheel / pinch / slider) zoom change: those never animate. */
  const directZoomRef = useRef(0);
  const zoomAnim = useResolvedAnimation(p.zoomInteraction?.animate === false ? false : p.animate, 1);
  const xDom = useAnimatedDomain(xDomTarget, !!p.zoom, zoomAnim ? Math.min(260, zoomAnim.duration) : 0, zoomAnim?.easing, directZoomRef);

  /** Visible category index window on band / point axes (zoom shows a slice of the categories). */
  const bandWin = useMemo<[number, number]>(() => {
    const n = cats.length;
    if (!bandish || !n) return [0, Math.max(0, n - 1)];
    let lo = Math.max(0, Math.ceil(xDom[0] - 1e-9)), hi = Math.min(n - 1, Math.floor(xDom[1] + 1e-9));
    if (hi < lo) { lo = hi = Math.max(0, Math.min(n - 1, Math.round((xDom[0] + xDom[1]) / 2))); }
    return [lo, hi];
  }, [bandish, cats.length, xDom]);

  /* ---- y axes: specs -> used axes with domains, formats and widths */
  const axisSpecs = useMemo<YAxisSpec[]>(() => {
    const base: YAxisSpec[] = [
      { id: 'left', position: 'left', title: p.yTitle, format: p.yFormat as any, min: p.yDomain?.[0] ?? undefined, max: p.yDomain?.[1] ?? undefined, scale: p.yLog ? 'log' : 'linear' },
      { id: 'right', position: 'right', title: p.y2Title, format: p.y2Format as any, min: p.y2Domain?.[0] ?? undefined, max: p.y2Domain?.[1] ?? undefined },
    ];
    const map = new Map(base.map((a) => [a.id, a]));
    for (const a of p.yAxes || []) map.set(a.id, { ...(map.get(a.id) || { position: 'left' as const }), ...a });
    return Array.from(map.values());
  }, [p.yTitle, p.yFormat, p.yDomain, p.yLog, p.y2Title, p.y2Format, p.y2Domain, p.yAxes]);

  const measure = useMemo(() => {
    let c: CanvasRenderingContext2D | null = null;
    try { c = document.createElement('canvas').getContext('2d'); } catch { /* ignore */ }
    return (t: string, size = tick) => { if (!c) return t.length * 6.5; c.font = `${size}px ${theme.font}`; return c.measureText(t).width; };
  }, [tick, theme.font]);

  const axisOf = useCallback((id: string) => (axisSpecs.find((a) => a.id === id) ? id : 'left'), [axisSpecs]);
  const usedIds = useMemo(() => { const s = new Set<string>(); for (const it of items) s.add(axisOf(it.axisId)); if (!s.size) s.add('left'); return s; }, [items, axisOf]);

  const primaryId = useMemo(() => axisSpecs.find((a) => usedIds.has(a.id))?.id ?? 'left', [axisSpecs, usedIds]);
  const yDomainFor = useCallback((a: YAxisSpec, ignoreZoom = false): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    const mine = items.filter((it) => axisOf(it.axisId) === a.id);
    const noZero = mine.some((it) => it.stackKey && (p.stackOffset === 'silhouette' || p.stackOffset === 'wiggle' || it.s.stackOffset === 'silhouette' || it.s.stackOffset === 'wiggle'));
    const isLog = a.scale === 'log';
    const zeroish = !isLog && (p.includeZero ?? (!noZero && mine.some((it) => it.type === 'bar' || it.type === 'area'))); // 0 is not on a log axis
    const keepAll = p.zoomFilterMode === 'keep';
    for (const it of mine) {
      for (let k = 0; k < it.n; k++) {
        if (!keepAll && (bandish ? it.xs[k] < bandWin[0] || it.xs[k] > bandWin[1] : it.xs[k] < xDom[0] || it.xs[k] > xDom[1])) continue;
        const cands = [it.ys[k]];
        if (it.type === 'band' || it.type === 'rangeBar' || it.type === 'bar' || it.type === 'area') cands.push(it.y0s[k]);
        if (it.oh) cands.push(it.oh.h[k], it.oh.l[k]);
        for (const y of cands) if (isLog ? logSafe(y) : isFinite(y)) { if (y < lo) lo = y; if (y > hi) hi = y; }
      }
    }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (zeroish) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const targetsHere = (r: { axis: string; axisId?: string }) => (r.axisId ? r.axisId === a.id : (r.axis === 'y' && a.id === 'left') || (r.axis === 'y2' && a.id === 'right'));
    for (const r of p.refLines || []) if ((r.axis === 'y' || r.axis === 'y2') && targetsHere(r)) { const v = toNum(r.value); if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    let mn: number | null = a.min ?? null, mx: number | null = a.max ?? null;
    if (p.stacked === 'percent' && mn == null && mx == null) { mn = 0; mx = 100; }
    const log = a.scale === 'log';
    const lim = applyDomainLimit(mn ?? lo, mx ?? hi, a.domainLimit ?? 'nice', 6, log);
    const res: [number, number] = [mn ?? lim[0], mx ?? lim[1]];
    return !ignoreZoom && p.yZoom && a.id === primaryId ? p.yZoom : res;
  }, [items, axisOf, p.yZoom, primaryId, p.includeZero, p.refLines, p.stacked, p.stackOffset, p.zoomFilterMode, bandish, xDom, bandWin]);

  const yFullDom = useMemo<[number, number]>(() => yDomainFor(axisSpecs.find((a) => a.id === primaryId) || axisSpecs[0], true), [yDomainFor, axisSpecs, primaryId]);
  const axisInfo = useMemo(() => {
    const used = axisSpecs.filter((a) => usedIds.has(a.id));
    const info = used.map((spec) => {
      const dom = yDomainFor(spec);
      const fmt: NumFmt = (spec.format as NumFmt) || ((v) => (loc.locale.startsWith('en') ? compact(v) : loc.formatCompact(v)));
      const side: 'left' | 'right' | 'none' = spec.position || 'left';
      const labelW = side === 'none' ? 0 : Math.max(0, maxOf(makeValueScale(spec, dom, [0, 1]).ticks(6).map((t) => measure(fmt(t), spec.tickLabelStyle?.fontSize ?? tick))));
      const w = side === 'none' ? 0 : typeof spec.width === 'number' ? spec.width : labelW + 8 + (spec.title ? 18 : 0) + (spec.tickSize ? spec.tickSize : 0);
      return { spec, dom, fmt, side, labelW, w, offset: 0 };
    });
    let l = 0, r = 0;
    for (const a of info) { if (a.side === 'left') { a.offset = l; l += a.w; } else if (a.side === 'right') { a.offset = r; r += a.w; } }
    return { list: info, sumLeft: l, sumRight: r };
  }, [axisSpecs, usedIds, yDomainFor, loc, measure, tick]);
  const primary = axisInfo.list[0];

  /* ---- layout */
  const catCap = Math.min(160, Math.max(60, width * 0.35));
  const catW = useMemo(() => (horizontal ? Math.min(catCap, cats.length > 5000 ? catCap : Math.max(0, maxOf(cats.map((c) => measure(c))))) : 0), [horizontal, cats, measure, catCap]);
  const left = horizontal ? Math.max(p.minLeft ?? 0, mg.left + catW + 8 + (p.yTitle ? 18 : 0)) : Math.max(p.minLeft ?? 0, mg.left + axisInfo.sumLeft);
  const right = mg.right + (horizontal ? 0 : axisInfo.sumRight);
  const plotW = Math.max(10, width - left - right);

  const hasSlider = !!p.zoomSlider && !!p.zoomEnabled;
  const sliderSpec: ZoomSliderSpec = typeof p.zoomSlider === 'object' ? p.zoomSlider : {};
  const sliderH = hasSlider ? (sliderSpec.height ?? SLIDER_H) + 14 : 0;

  const buildX = useCallback((rng: [number, number]): Scale<any> => {
    const r: [number, number] = xReverse && !bandish ? [rng[1], rng[0]] : rng;
    if (bandish) {
      // analytic band / point layout (same math as scale.ts banded()): no per-category arrays, so a million categories cost nothing
      const [w0, w1] = bandWin;
      const nn = w1 - w0 + 1;
      const isPointScale = p.xKind === 'point';
      const padInner = isPointScale ? 0 : p.barGap ?? 0.25, padOuter = isPointScale ? 0.5 : 0.1;
      const total = rng[1] - rng[0];
      let step: number, bw: number, start: number;
      if (!isPointScale) { step = total / Math.max(1, nn - padInner + padOuter * 2); bw = step * (1 - padInner); start = rng[0] + (total - step * (nn - padInner)) / 2; }
      else { step = nn > 1 ? total / (nn - 1 + padOuter * 2) : 0; bw = 0; start = rng[0] + (nn > 1 ? step * padOuter : total / 2); }
      const idx = (v: number) => { const i = Math.round(v); return xReverse ? w0 + w1 - i : i; };
      const f = ((v: number) => { const i = idx(v); return i < w0 || i > w1 ? NaN : start + step * (i - w0); }) as Scale<any>;
      f.kind = isPointScale ? 'point' : 'band'; f.domain = cats; f.range = rng; f.bandwidth = bw; f.ticks = () => Array.from({ length: Math.min(nn, 5000) }, (_, i) => w0 + i);
      f.invert = (px: number) => { const i = Math.max(0, Math.min(nn - 1, Math.floor((px - start + (step - bw) / 2) / (step || 1)))); return xReverse ? w1 - i : w0 + i; };
      f.copy = () => f;
      return f;
    }
    switch (p.xKind) {
      case 'time': return scaleTime(xDom, r);
      case 'utc': return scaleUtc(xDom, r);
      case 'log': return scaleLog(xDom, r);
      case 'sqrt': return scaleSqrt(xDom, r);
      case 'pow': return scalePow(xDom, r, xs_.exponent ?? 2);
      case 'symlog': return scaleSymlog(xDom, r, xs_.constant ?? 1);
      default: return scaleLinear(xDom, r);
    }
  }, [bandish, cats, p.xKind, p.barGap, xDom, xReverse, xs_.exponent, xs_.constant, bandWin]);

  // x tick labels (needs the plot width) decide the rotation and so the bottom margin
  const xTickInfo = useMemo(() => {
    const prov = buildX([left, left + plotW]);
    const slot = bandish ? (cats.length ? plotW / (bandWin[1] - bandWin[0] + 1) : plotW) : Math.max(40, plotW / Math.max(2, Math.floor(plotW / 90)));
    const fmtT: (v: any) => string = fx || (p.xKind === 'time' ? timeFormat(xDom[1] - xDom[0]) : p.xKind === 'utc' ? timeFormat(xDom[1] - xDom[0], true) : bandish ? (i: any) => String(cats[Math.round(i)] ?? '') : (v: number) => (loc.locale.startsWith('en') ? compact(v) : loc.formatCompact(v)));
    let ticks: number[];
    let labelCap = Infinity, rotAuto = false;
    let bandPlan: BandLabelPlan | null = null;
    if (bandish) {
      const w0 = bandWin[0], w1 = bandWin[1], cnt = w1 - w0 + 1;
      const lbl = xs_.tickLabelInterval;
      ticks = [];
      if (typeof lbl === 'function') { for (let i = w0; i <= w1; i++) if (lbl(i)) ticks.push(i); }
      else if (typeof lbl === 'number') { const s = Math.max(1, lbl); for (let i = w0; i <= w1; i++) if (i % s === 0) ticks.push(i); }
      else {
        const rotSpec0 = xs_.tickLabelRotate;
        const wantRot = typeof rotSpec0 === 'number' && rotSpec0 !== 0;
        // natural label width: the widest of up to ~200 labels spread over the window
        let W = 0;
        const sampleStep = Math.max(1, Math.floor(cnt / 200));
        for (let i = w0; i <= w1; i += sampleStep) W = Math.max(W, measure(fmtT(i), tick));
        const slotPx = plotW / Math.max(1, cnt);
        rotAuto = !horizontal && rotSpec0 === 'auto' && W > Math.max(30, slotPx - 8);
        if (horizontal) { labelCap = catCap; const fit = Math.max(1, Math.floor((height - 40) / 16)); const stride = cnt > fit ? Math.ceil(cnt / fit) : 1; for (let i = w0; i <= w1; i += stride) ticks.push(i); }
        else if (wantRot || rotSpec0 === 'auto') {
          const plan = planBandLabels({ W, slot: slotPx, tickH: tick, maxBand: Math.max(36, height * 0.32), spec: rotSpec0 === 'auto' ? 'auto' : (rotSpec0 as number) });
          bandPlan = plan; labelCap = plan.cap;
          for (let i = w0; i <= w1; i += plan.stride) ticks.push(i);
        } else {
          // horizontal labels: thin so each label has room for its natural width (capped), then truncate to the room it has
          const S = Math.max(44, Math.min(130, Math.min(W, 140) + 10));
          const maxLabels = Math.max(1, Math.floor(plotW / S));
          const stride = cnt > maxLabels ? Math.ceil(cnt / maxLabels) : 1;
          labelCap = Math.max(30, Math.min(140, stride * slotPx - 8));
          for (let i = w0; i <= w1; i += stride) ticks.push(i);
        }
      }
    } else ticks = prov.ticks(xs_.tickNumber ?? Math.max(2, Math.floor(plotW / 90))) as number[];
    ticks = pickTicks(ticks, { interval: xs_.tickInterval, minStep: xs_.tickMinStep });
    if (!bandish && !horizontal && !xs_.tickInterval) ticks = thinTicks(ticks, (t) => prov(t), (t) => measure(fmtT(t), tick) + 10, 6);
    const fmtU = !fx && (p.xKind === 'time' || p.xKind === 'utc') ? timeTickFormat(ticks, xDom[1] - xDom[0], p.xKind === 'utc') : fmtT;
    if (!bandish) ticks = dedupeTickLabels(ticks, fmtU);
    const labels = ticks.map((t) => (bandish && isFinite(labelCap) ? fitText(fmtU(t), labelCap, (s) => measure(s, tick)) : fmtU(t)));
    const widths = labels.map((t) => measure(t, tick));
    const rotSpec = xs_.tickLabelRotate;
    const angle = horizontal ? 0 : bandPlan ? bandPlan.angle : bandish && rotAuto ? -90 : rotSpec === 'auto' && bandish ? 0 : rotSpec === 'auto' ? autoRotation(widths, bandish ? slot * Math.max(1, ticks.length ? (bandWin[1] - bandWin[0] + 1) / ticks.length : 1) : slot, tick) : typeof rotSpec === 'number' ? rotSpec : 0;
    const labelH = typeof xs_.height === 'number' ? xs_.height - 8 - (xTitle ? 18 : 0) : bandPlan && bandPlan.stagger ? tick * 2 + 4 : angle ? rotatedExtent(widths.reduce((m, w) => Math.max(m, w), 0), tick, angle) : tick;
    return { ticks, labels, widths, angle, labelH, fmtT, stagger: !!bandPlan?.stagger, stride: bandPlan?.stride ?? 1, total: bandish ? bandWin[1] - bandWin[0] + 1 : ticks.length };
  }, [buildX, left, plotW, bandish, cats, bandWin, catCap, fx, p.xKind, xDom, loc, xs_.tickLabelInterval, xs_.tickLabelRotate, xs_.tickNumber, xs_.tickInterval, xs_.tickMinStep, xs_.height, horizontal, height, tick, measure, xTitle]);
  const xFmt = xTickInfo.fmtT;
  const groupRows = bandish && xs_.groups?.length ? xs_.groups.length : 0;
  const axisBand = xPos === 'none' ? 0 : xTickInfo.labelH + 8 + (xTitle ? 18 : 0) + groupRows * 22 + (groupRows ? 4 : 0);
  const floatTb = !!p.zoomEnabled && !horizontal && !p.zoomSlider && !p.showToolbar; // floating zoom buttons get their own strip above the plot so they never cover data
  const top = mg.top + (xPos === 'top' ? axisBand : 0) + (floatTb ? FLOAT_TB_H : 0);
  const bottom = mg.bottom + (xPos === 'bottom' ? axisBand : 0) + sliderH;
  const plot = { left, top, width: plotW, height: Math.max(10, height - top - bottom) };
  const plotRect: Rect = { x: plot.left, y: plot.top, w: plot.width, h: plot.height };

  /* ---- scales */
  const xScale = useMemo<Scale<any>>(() => buildX(horizontal ? [plot.top, plot.top + plot.height] : [plot.left, plot.left + plot.width]), [buildX, horizontal, plot.top, plot.height, plot.left, plot.width]);
  const bandOff = p.xKind === 'band' ? (xScale.bandwidth || 0) / 2 : 0;

  const yScales = useMemo(() => {
    const out: Record<string, Scale<number>> = {};
    for (const a of axisInfo.list) {
      const r: [number, number] = horizontal ? [plot.left, plot.left + plot.width] : [plot.top + plot.height, plot.top];
      out[a.spec.id] = makeValueScale(a.spec, a.dom, a.spec.reverse ? [r[1], r[0]] : r);
    }
    return out;
  }, [axisInfo, horizontal, plot.left, plot.top, plot.width, plot.height]);
  const firstId = axisInfo.list[0].spec.id;
  const ysc = useCallback((id: string) => yScales[axisOf(id)] || yScales[firstId], [yScales, axisOf, firstId]);
  const yScale = yScales.left || yScales[firstId];
  const y2Scale = yScales.right;

  /* ---- bar layout: group index per x slot */
  const barGroups = useMemo(() => {
    const keys: string[] = [];
    const groupOf = new Map<Prepared, number>();
    for (const it of items) {
      if (!BAR_LIKE.has(it.type)) continue;
      const key = it.stackKey ? `${it.stackKey}` : it.s.barGroup ? `g:${it.s.barGroup}` : `s:${it.s.id}`;
      let g = keys.indexOf(key);
      if (g < 0) { g = keys.length; keys.push(key); }
      groupOf.set(it, g);
    }
    return { count: keys.length, groupOf };
  }, [items]);

  /** Pixel rectangle of the bar at data index j (prog < 1 = mid entry animation). */
  const barRect = useCallback((it: Prepared, j: number, prog = 1): Rect | null => {
    const sc = ysc(it.axisId);
    const yv = it.ys[j];
    if (!isFinite(yv)) return null;
    const group = barGroups.groupOf.get(it) ?? (it.orig ? barGroups.groupOf.get(it.orig) : undefined) ?? 0;
    const bw = xScale.bandwidth || (it.s.barWidth ? Math.max(1, Math.abs(xScale(xDom[0] + it.s.barWidth) - xScale(xDom[0]))) : Math.max(3, (plot.width / Math.max(1, it.n)) * 0.7));
    const lay = barSlotLayout(barGroups.count, bw, p.barInnerGap);
    const zeroPx = sc(Math.max(Math.min(sc.domain[0], sc.domain[1]), Math.min(0, Math.max(sc.domain[0], sc.domain[1]))));
    const start = xScale(it.xs[j]) - (xScale.bandwidth ? 0 : bw / 2) + group * lay.step;
    const hasBase = it.stacked || it.type === 'rangeBar' || (it.s.y0 !== undefined && isFinite(it.y0s[j]));
    const baseV = hasBase ? sc(it.y0s[j]) : zeroPx;
    let tip = sc(yv);
    tip = prog < 1 ? baseV + (tip - baseV) * prog : tip;
    let a = Math.min(baseV, tip), b = Math.max(baseV, tip);
    const min = it.s.minBarSize ?? p.minBarSize;
    if (min && !it.stacked && b - a < min && it.raw[j] !== 0) { if (tip <= baseV) a = b - min; else b = a + min; }
    return horizontal ? { x: a, y: start, w: Math.max(1, b - a), h: lay.w } : { x: start, y: a, w: lay.w, h: Math.max(1, b - a) };
  }, [ysc, barGroups, xScale, xDom, plot.width, p.barInnerGap, p.minBarSize, horizontal]);

  /** Pixel position of the mark (bar tip / point) for hit tests, tooltips and focus. */
  const markPx = useCallback((it: Prepared, j: number) => {
    const sc = ysc(it.axisId);
    if (BAR_LIKE.has(it.type)) { const r = barRect(it, j); return r ? (horizontal ? { x: r.x + r.w, y: r.y + r.h / 2 } : { x: r.x + r.w / 2, y: r.y }) : { x: NaN, y: NaN }; }
    const x = xScale(it.xs[j]) + (isPoint(it.type) ? 0 : bandOff);
    return horizontal ? { x: sc(it.ys[j]), y: x } : { x, y: sc(it.ys[j]) };
  }, [ysc, barRect, xScale, bandOff, horizontal]);

  /* ---- highlight state */
  const [hoverItem, setHoverItem] = useState<ItemId | null>(null);
  const [focus, setFocus] = useState<FocusPos | null>(null);
  const [note, setNote] = useState('');
  const activeItem: ItemId | null = p.highlightedItem !== undefined ? p.highlightedItem : hoverItem;
  const anyScope = !!p.highlightScope || items.some((it) => it.s.highlightScope);
  const hlSig = anyScope && activeItem ? `${activeItem.seriesId}|${activeItem.dataIndex ?? ''}` : '';
  const stateOf = (it: Prepared, j?: number): 'highlighted' | 'faded' | 'none' => {
    const sc = it.s.disableHighlight ? undefined : it.s.highlightScope || p.highlightScope;
    if (!activeItem || !sc) return 'none';
    const hl = sc.highlight ?? 'none', fd = sc.fade ?? 'none';
    if (hl === 'none') return 'none';
    const same = activeItem.seriesId === it.s.id;
    const hit = hl === 'series' ? same : same && (j === undefined || activeItem.dataIndex === undefined || activeItem.dataIndex === j);
    if (hit) return 'highlighted';
    if (fd === 'global') return 'faded';
    if (fd === 'series' && same) return 'faded';
    return 'none';
  };

  /* ---- entry animation + data-update morph (shared animation core, charts/animation.ts) */
  const [prog, setProg] = useState(1);
  const totalPts = useMemo(() => all.reduce((a, it) => a + it.n, 0), [all]);
  // Re-animate only when the data really changed (a parent re-rendering with a new but identical series array must not restart it)
  const dataSig = useMemo(() => all.map((it) => { let h = 0; for (let k = 0; k < it.n; k++) { const v = it.ys[k]; if (isFinite(v)) h += v * ((k % 7) + 1); } return `${it.s.id}|${it.type}|${it.n}|${Math.round(h * 100)}`; }).join(';'), [all]);
  const hasData = totalPts > 0;
  const animCfg = useResolvedAnimation(p.animate, totalPts);
  useEffect(() => {
    if (!animCfg || !hasData) { setProg(1); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => { const k = Math.min(1, Math.max(0, (now - t0 - animCfg.delay) / animCfg.duration)); setProg(k >= 1 ? 1 : ease(animCfg.easing, k)); if (k < 1) raf = requestAnimationFrame(step); };
    setProg(0); raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [hasData, animCfg]);

  // data updates: tween every series between what was shown and the new data, matched by point identity (x value / category)
  const morph = useMorphProgress(dataSig, p.animate, totalPts, true);
  const [sigSeen, setSigSeen] = useState(dataSig);
  const freshChange = sigSeen !== dataSig;
  useEffect(() => { setSigSeen(dataSig); }, [dataSig]);
  const shownRef = useRef(new Map<string, { type: SeriesType; keys: ArrayLike<number | string>; ys: Float64Array; y0s: Float64Array }>());
  const catIdxCache = useMemo(() => ({ m: null as Map<string, number> | null }), [cats]);
  const catIdx = { get: (k: string) => { if (!catIdxCache.m) catIdxCache.m = new Map(cats.map((c0, i) => [c0, i])); return catIdxCache.m.get(k); } };
  const morphPlan = useMemo(() => {
    if (!animCfg) return null;
    const plan = new Map<string, { y: Morph; y0: Morph }>();
    for (const it of items) {
      if (it.oh || isPoint(it.type)) continue;
      const old = shownRef.current.get(it.s.id);
      if (!old || old.type !== it.type) continue;
      const newKeys: ArrayLike<number | string> = bandish ? Array.from(it.xs, (k) => cats[k]) : it.xs;
      plan.set(it.s.id, { y: buildMorph(old.keys, old.ys, newKeys, it.ys), y0: buildMorph(old.keys, old.y0s, newKeys, it.y0s) });
    }
    return plan.size ? plan : null;
  }, [dataSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const morphing = !!morphPlan && !!morph.cfg && (freshChange || morph.animating);
  const drawItems = useMemo(() => {
    if (!morphing || !morphPlan) return items;
    const itemT = (i: number, n: number) => (freshChange ? 0 : morph.item(i, n));
    return items.map((it) => {
      const pl = morphPlan.get(it.s.id);
      if (!pl) return it;
      const from = BAR_LIKE.has(it.type) ? 'baseline' : 'neighbor';
      const sy = sampleMorph(pl.y, freshChange ? 0 : morph.t, from, 0, itemT), s0 = sampleMorph(pl.y0, freshChange ? 0 : morph.t, from, 0, itemT);
      const keep: number[] = [];
      for (let i = 0; i < pl.y.keys.length; i++) if (!(bandish && pl.y.kind[i] === 2)) keep.push(i);
      const m = keep.length;
      const xs = new Float64Array(m), ys = new Float64Array(m), y0s = new Float64Array(m), alpha = new Float64Array(m);
      for (let q = 0; q < m; q++) { const i = keep[q]; const key = pl.y.keys[i]; xs[q] = bandish ? (catIdx.get(key as string) ?? NaN) : (key as number); ys[q] = sy.vals[i]; y0s[q] = s0.vals[i]; alpha[q] = sy.alpha[i]; }
      return { ...it, n: m, xs, ys, y0s, raw: ys, alpha, orig: it, s: { ...it.s, pointColor: undefined, labels: false } } as Prepared;
    });
  }, [morphing, morph.t, morph.elapsed, freshChange, items, morphPlan, bandish, catIdxCache]); // eslint-disable-line react-hooks/exhaustive-deps
  useMemo(() => {
    if (!animCfg) return;
    shownRef.current = new Map(drawItems.map((it) => [it.s.id, { type: it.type, keys: bandish ? Array.from(it.xs, (k) => cats[k]) : it.xs, ys: it.ys, y0s: it.y0s }]));
  }, [drawItems, animCfg, bandish, cats]);

  /* ---- colour rules (axis colorMap > series colorMap > pointColor > series colour) */
  const colorMapOf = (it: Prepared): { map: ColorMap; axis: 'x' | 'y' | 'z' } | null => {
    const spec = axisInfo.list.find((a) => a.spec.id === axisOf(it.axisId))?.spec;
    if (spec?.colorMap) return { map: spec.colorMap, axis: 'y' };
    if (xs_.colorMap) return { map: xs_.colorMap, axis: 'x' };
    if (it.s.colorMap) return { map: it.s.colorMap, axis: it.s.colorMap.axis || (it.zs ? 'z' : 'y') };
    return null;
  };
  const pointColorOf = (it: Prepared, j: number): string => {
    const cm = colorMapOf(it);
    if (cm) {
      const v = cm.axis === 'x' ? (bandish ? cats[Math.round(it.xs[j])] : it.xs[j]) : cm.axis === 'z' ? it.zs?.[j] : it.raw[j];
      const c = colorForValue(cm.map, v, undefined);
      if (c) return c;
    }
    return it.s.pointColor?.(it.s.data[j], j) || it.color;
  };

  /* ---- canvas draw */
  const draw = useCallback((c: CanvasRenderingContext2D) => {
    c.save();
    const off = p.clipOffset ?? 6; // marks and strokes sitting on the plot edge (first / last point, y extremes) must not be cut in half
    if (p.clip !== false) { c.beginPath(); c.rect(plot.left - off, plot.top - off, plot.width + off * 2, plot.height + off * 2); c.clip(); }
    const reveal = prog < 1;
    const drawArea = (a: { x?: [any, any]; y?: [number, number]; axisId?: string; color?: string; opacity?: number }) => {
      const sc = ysc(a.axisId || 'left');
      let x0 = plot.left, x1 = plot.left + plot.width, y0 = plot.top, y1 = plot.top + plot.height;
      const xp = (v: any) => xScale(bandish ? cats.indexOf(String(v)) : toX(v, p.xKind));
      if (a.x) { const m = xp(a.x[0]), n = xp(a.x[1]); if (horizontal) { y0 = Math.min(m, n); y1 = Math.max(m, n); } else { x0 = Math.min(m, n); x1 = Math.max(m, n); } }
      if (a.y) { const m = sc(a.y[0]), n = sc(a.y[1]); if (horizontal) { x0 = Math.min(m, n); x1 = Math.max(m, n); } else { y0 = Math.min(m, n); y1 = Math.max(m, n); } }
      if (![x0, x1, y0, y1].every(isFinite)) return;
      c.globalAlpha = a.opacity ?? 0.14; c.fillStyle = a.color || theme.status.warning; c.fillRect(x0, y0, x1 - x0, y1 - y0); c.globalAlpha = 1;
    };
    for (const b of p.refBands || []) {
      if (b.axis === 'x') drawArea({ x: [b.from, b.to], color: b.color, opacity: b.opacity });
      else drawArea({ y: [toNum(b.from), toNum(b.to)], axisId: b.axisId || (b.axis === 'y2' ? 'right' : 'left'), color: b.color, opacity: b.opacity });
    }
    for (const a of p.refAreas || []) drawArea(a);
    const maxPts = Math.max(1, plot.width) * (p.maxPointsPerPixel ?? 2);
    const sampling = p.sampling ?? 'lttb';
    const barTotals = new Map<string, { x: number; top: number; total: number }>();
    const late: (() => void)[] = [];
    densityRef.current.clear();

    for (const it of drawItems) {
      const sc = ysc(it.axisId);
      const ink = it.color;
      const st = stateOf(it);
      const baseAlpha = st === 'faded' ? 0.22 : 1;
      let from = 0, to = it.n;
      if (!bandish && it.n > 2 && !isPoint(it.type)) {
        from = Math.max(0, nearestIndexLE(it.xs, xDom[0]) - 1);
        to = Math.min(it.n, nearestIndexLE(it.xs, xDom[1]) + 2);
      }
      let idx: number[] | null = null;
      if ((it.type === 'line' || it.type === 'area' || it.type === 'step') && to - from > maxPts) {
        const k = sampleIndices(sampling, it.xs.subarray(from, to), it.ys.subarray(from, to), Math.floor(maxPts));
        if (k) idx = k.map((q) => q + from);
      }
      const winN = bandWin[1] - bandWin[0] + 1;
      const aggOn = BAR_LIKE.has(it.type) && (p.barAggregation ?? 'auto') !== 'off' && p.xKind === 'band' && !horizontal && !it.stacked && !xReverse && !it.alpha && it.n === cats.length && it.xs[0] === 0 && it.xs[it.n - 1] === it.n - 1 && winN > plot.width * 0.9;
      const cnt = aggOn ? 0 : idx ? idx.length : to - from;
      const px = new Float64Array(cnt), py = new Float64Array(cnt), pb = new Float64Array(cnt);
      const isMark = !BAR_LIKE.has(it.type) && !isPoint(it.type);
      for (let k = 0; k < cnt; k++) {
        const j = idx ? idx[k] : from + k;
        px[k] = xScale(it.xs[j]) + (isMark ? bandOff : 0);
        py[k] = isFinite(it.ys[j]) ? sc(it.ys[j]) : NaN;
        pb[k] = isFinite(it.y0s[j]) ? sc(it.y0s[j]) : NaN;
      }
      c.globalAlpha = baseAlpha;
      const sweep = reveal && (it.type === 'line' || it.type === 'step' || it.type === 'area' || it.type === 'band');
      if (sweep) { c.save(); c.beginPath(); c.rect(plot.left, plot.top, plot.width * prog, plot.height); c.clip(); }

      // colour map -> gradient along y or x
      const cm = colorMapOf(it);
      let gradient: CanvasGradient | null = null;
      if (cm && cm.map.type !== 'ordinal' && (it.type === 'line' || it.type === 'step' || it.type === 'area' || it.type === 'band') && !horizontal) {
        if (cm.axis === 'y') {
          const yb = plot.top + plot.height, yt = plot.top;
          gradient = c.createLinearGradient(0, yb, 0, yt);
          for (const s of gradientStops(cm.map, [sc.invert!(yb) as number, sc.invert!(yt) as number])) gradient.addColorStop(s.offset, s.color);
        } else if (cm.axis === 'x' && !bandish) {
          const xl = plot.left, xr = plot.left + plot.width;
          gradient = c.createLinearGradient(xl, 0, xr, 0);
          for (const s of gradientStops(cm.map, [xScale.invert!(xl) as number, xScale.invert!(xr) as number])) gradient.addColorStop(s.offset, s.color);
        }
      }
      const lineInk: string | CanvasGradient = gradient || ink;
      const curve = resolveCurve(it.s.curve, it.s.smooth, it.type);
      const emph = st === 'highlighted' ? 1.2 : 0;

      if (it.type === 'band') {
        c.globalAlpha = baseAlpha * (it.s.fillOpacity ?? 0.22); c.fillStyle = lineInk;
        c.beginPath();
        let started = false;
        for (let k = 0; k < cnt; k++) { if (!isFinite(py[k]) || !isFinite(pb[k])) continue; started ? c.lineTo(px[k], py[k]) : (c.moveTo(px[k], py[k]), started = true); }
        for (let k = cnt - 1; k >= 0; k--) if (isFinite(py[k]) && isFinite(pb[k])) c.lineTo(px[k], pb[k]);
        c.closePath(); c.fill(); c.globalAlpha = baseAlpha;
      } else if (it.type === 'area') {
        const dmin = Math.min(sc.domain[0], sc.domain[1]), dmax = Math.max(sc.domain[0], sc.domain[1]);
        const sol = it.s.baseline === 'min' ? dmin : it.s.baseline === 'max' ? dmax : typeof it.s.baseline === 'number' ? it.s.baseline : Math.max(dmin, Math.min(0, dmax));
        const base = it.stacked ? null : sc(sol);
        const fo = it.s.fillOpacity ?? (it.stacked ? 0.55 : 0.38);
        if (it.s.pattern) c.fillStyle = makePattern(c, it.s.pattern, ink, theme.surface) || ink;
        else if (gradient) { c.fillStyle = gradient; c.globalAlpha = baseAlpha * Math.min(1, fo + 0.1); }
        else if (it.s.gradient) { const g = c.createLinearGradient(0, plot.top, 0, plot.top + plot.height); g.addColorStop(0, withAlpha(it.s.gradient[0], Math.min(1, fo + 0.2))); g.addColorStop(1, withAlpha(it.s.gradient[1], 0.05)); c.fillStyle = g; }
        else if (it.stacked) c.fillStyle = withAlpha(ink, fo);
        else { const g = c.createLinearGradient(0, plot.top, 0, plot.top + plot.height); g.addColorStop(0, withAlpha(ink, fo)); g.addColorStop(1, withAlpha(ink, 0.04)); c.fillStyle = g; }
        c.beginPath();
        let run = -1;
        for (let k = 0; k <= cnt; k++) {
          const ok = k < cnt && isFinite(py[k]);
          if (ok && run < 0) run = k;
          if ((!ok || k === cnt) && run >= 0) {
            applyOps(c, curveOps(px, py, curve, run, k, false));
            for (let q = k - 1; q >= run; q--) c.lineTo(px[q], base ?? pb[q]);
            c.closePath();
            run = -1;
          }
        }
        c.fill(); c.globalAlpha = baseAlpha;
        c.beginPath(); applyOps(c, curveOps(px, py, curve, 0, cnt, !!it.s.connectNulls));
        c.strokeStyle = lineInk; c.lineWidth = (it.s.width ?? 1.75) + emph; c.lineJoin = 'round'; c.setLineDash([]); c.stroke();
      } else if (it.type === 'line' || it.type === 'step') {
        c.beginPath();
        applyOps(c, curveOps(px, py, curve, 0, cnt, !!it.s.connectNulls));
        c.strokeStyle = lineInk; c.lineWidth = (it.s.width ?? 2) + emph; c.lineJoin = 'round'; c.lineCap = 'round';
        c.setLineDash(it.s.dash || theme.dash[it.i % theme.dash.length] || []);
        c.stroke(); c.setLineDash([]);
      }

      if (it.type === 'line' || it.type === 'step' || it.type === 'area') {
        const auto = cnt <= 80 && plot.width / Math.max(1, cnt) > 14 && !(it.stacked && it.type === 'area');
        const mode = it.s.showMark !== undefined ? it.s.showMark : it.s.marker === false ? false : it.s.marker !== undefined ? true : undefined;
        const shape = typeof it.s.marker === 'string' ? it.s.marker : theme.markers[it.i % theme.markers.length];
        const r = (it.s.markSize ?? 3.5) + (st === 'highlighted' ? 1 : 0);
        for (let k = 0; k < cnt; k++) if (isFinite(py[k])) {
          const j = idx ? idx[k] : from + k;
          if (!markVisible(mode, j, it.n, auto)) continue;
          drawMarker(c, shape, px[k], py[k], r, cm ? pointColorOf(it, j) : it.s.pointColor?.(it.s.data[j], j) || ink, theme.surface);
        }
      }
      if (sweep) c.restore();

      if (isPoint(it.type)) {
        const shape = typeof it.s.marker === 'string' ? it.s.marker : it.type === 'scatter' ? theme.markers[it.i % theme.markers.length] : 'circle';
        const szScale = it.sz ? bubbleScale(it.sz, 5, Math.min(22, plot.width / 14)) : null;
        const r0 = it.s.markSize ?? 4;
        const binAbove = p.scatterBinAbove ?? 8000, densAbove = p.scatterDensityAbove ?? 150000;
        if (cnt > densAbove && !it.sz) {
          // density heatmap fallback: millions of points become a count per 4px cell
          const dg = densityGrid(px, py, { x: plot.left, y: plot.top, w: plot.width, h: plot.height }, 4);
          densityRef.current.set(it.s.id, { d: dg, name: seriesLabel(it.s, 'tooltip') });
          const ramp = colorRamp(theme.sequential);
          c.globalAlpha = baseAlpha;
          for (let cy = 0; cy < dg.rows; cy++) for (let cx = 0; cx < dg.cols; cx++) {
            const n = dg.counts[cy * dg.cols + cx];
            if (!n) continue;
            c.fillStyle = ramp(0.25 + 0.75 * densityLevel(n, dg.max));
            c.fillRect(plot.left + cx * dg.cell, plot.top + cy * dg.cell, dg.cell, dg.cell);
          }
        } else {
          let kList: number[] | null = null;
          if (cnt > binAbove) kList = dedupeByCell(px, py, cnt > 60000 ? 2 : 1.5).index; // one mark per occupied cell: sparse outliers stay visible
          const total = kList ? kList.length : cnt;
          const big = total > 3000;
          for (let q = 0; q < total; q++) {
            const k = kList ? kList[q] : q;
            if (!isFinite(py[k]) || !isFinite(px[k])) continue;
            const j = from + k;
            const pc = pointColorOf(it, j);
            const hs = stateOf(it, j);
            c.globalAlpha = hs === 'faded' ? 0.22 : baseAlpha;
            if (it.type === 'bubble' && szScale) { c.globalAlpha *= 0.72; c.fillStyle = pc; c.beginPath(); c.arc(px[k], py[k], szScale(it.sz![j]), 0, Math.PI * 2); c.fill(); c.globalAlpha = hs === 'faded' ? 0.22 : baseAlpha; c.strokeStyle = pc; c.lineWidth = hs === 'highlighted' ? 2.5 : 1; c.stroke(); }
            else if (big) { c.globalAlpha *= 0.6; c.fillStyle = pc; c.fillRect(px[k] - 1.5, py[k] - 1.5, 3, 3); }
            else drawMarker(c, shape, px[k], py[k], r0 + (hs === 'highlighted' ? 1.5 : 0), pc, theme.surface);
          }
        }
      } else if (BAR_LIKE.has(it.type)) {
        const gr = it.s.gradient;
        const rad = p.barRadius ?? 2;
        if (aggOn) {
          // more bars than pixels: one column per ~2px with the min-max range behind the mean (what the screen can actually resolve)
          const dmin = Math.min(sc.domain[0], sc.domain[1]), dmax = Math.max(sc.domain[0], sc.domain[1]);
          const zeroY = sc(Math.max(dmin, Math.min(0, dmax)));
          const bk = aggregateBars(it.ys, bandWin[0], bandWin[1], Math.max(1, Math.floor(plot.width / 2)));
          const bwPx = plot.width / bk.length;
          for (let i = 0; i < bk.length; i++) {
            const b = bk[i];
            if (!b.count) continue;
            const x = plot.left + i * bwPx, w = Math.max(1, bwPx - 0.5);
            const yHi = sc(b.max), yLo = sc(b.min), ym = sc(b.mean);
            c.globalAlpha = baseAlpha * 0.3; c.fillStyle = ink; c.fillRect(x, Math.min(yHi, yLo), w, Math.max(1, Math.abs(yLo - yHi)));
            c.globalAlpha = baseAlpha; c.fillStyle = ink; c.fillRect(x, Math.min(ym, zeroY), w, Math.max(1, Math.abs(zeroY - ym)));
          }
        } else for (let k = 0; k < cnt; k++) {
          const j = idx ? idx[k] : from + k;
          const rc = barRect(it, j, reveal ? prog : 1);
          if (!rc) continue;
          const bs = stateOf(it, j);
          c.globalAlpha = (bs === 'faded' ? 0.22 : baseAlpha) * (it.alpha ? Math.max(0, Math.min(1, it.alpha[j])) : 1);
          const col = pointColorOf(it, j);
          const upBar = it.type === 'rangeBar' ? it.raw[j] >= it.y0s[j] : it.raw[j] >= 0;
          if (it.s.pattern) c.fillStyle = makePattern(c, it.s.pattern, col, theme.surface) || col;
          else if (gr) { const g = horizontal ? c.createLinearGradient(rc.x + rc.w, 0, rc.x, 0) : c.createLinearGradient(0, upBar ? rc.y : rc.y + rc.h, 0, upBar ? rc.y + rc.h : rc.y); g.addColorStop(0, gr[0]); g.addColorStop(1, gr[1]); c.fillStyle = g; }
          else c.fillStyle = col;
          const r = Math.min(rad, (horizontal ? rc.h : rc.w) / 2);
          if (horizontal) roundRect(c, rc.x, rc.y, rc.w, rc.h, r, 'h');
          else roundRect(c, rc.x, rc.y, rc.w, rc.h, r, 'v', upBar);
          if (bs === 'highlighted') { c.strokeStyle = theme.text; c.globalAlpha = 0.9; c.lineWidth = 1.5; c.strokeRect(rc.x + 0.75, rc.y + 0.75, rc.w - 1.5, rc.h - 1.5); }
        }
      } else if (it.oh) {
        const cw = xScale.bandwidth ? Math.min(28, xScale.bandwidth * 0.7) : candleWidth(Array.from(px), 0.6, 28);
        const upC = pickByMode(it.s.upColor, theme.mode, theme.status.ok), dnC = pickByMode(it.s.downColor, theme.mode, theme.status.error);
        for (let k = 0; k < cnt; k++) {
          const j = idx ? idx[k] : from + k;
          const o = it.oh.o[j], h = it.oh.h[j], l = it.oh.l[j], cl = it.raw[j];
          if (![o, h, l, cl].every(isFinite)) continue;
          const col = cl >= o ? upC : dnC;
          const cx = px[k], yo = sc(o), yh = sc(h), yl = sc(l), yc = sc(cl);
          c.globalAlpha = stateOf(it, j) === 'faded' ? 0.22 : baseAlpha;
          c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.4; c.lineCap = 'butt';
          c.beginPath(); c.moveTo(cx, yh); c.lineTo(cx, yl); c.stroke();
          if (it.type === 'ohlc') { c.beginPath(); c.moveTo(cx - cw / 2, yo); c.lineTo(cx, yo); c.moveTo(cx, yc); c.lineTo(cx + cw / 2, yc); c.stroke(); }
          else c.fillRect(cx - cw / 2, Math.min(yo, yc), cw, Math.max(1.5, Math.abs(yc - yo)));
        }
      }
      c.globalAlpha = 1;

      // value labels
      if (it.s.labels && !reveal) late.push(() => {
        const fmt = (v: number, j: number) => String(it.s.valueFormatter ? it.s.valueFormatter(v, { dataIndex: j }) ?? '' : (p.yFormat || lblFmt)(v));
        c.font = `${theme.fontSize.label}px ${theme.font}`; c.fillStyle = theme.text; c.textBaseline = 'bottom'; c.textAlign = 'center';
        const placeBelow = it.s.labelPlacement === 'below';
        if (BAR_LIKE.has(it.type)) {
          for (let k = 0; k < cnt; k++) {
            const j = idx ? idx[k] : from + k;
            const rc = barRect(it, j); if (!rc) continue;
            const txt = labelText(it.s.labels, it.raw[j], j, fmt);
            if (!txt) continue;
            const tw = c.measureText(txt).width;
            const center = it.s.labelPlacement === 'center' || (it.stacked && it.s.labelPlacement !== 'outside');
            c.fillStyle = center ? inkOnFill(pointColorOf(it, j), theme) : theme.text;
            if (horizontal) { if (center && rc.w < tw + 6) continue; c.textAlign = center ? 'center' : 'left'; c.textBaseline = 'middle'; c.fillText(txt, center ? rc.x + rc.w / 2 : rc.x + rc.w + 4, rc.y + rc.h / 2); }
            else if (center) { if (rc.h < 16 || rc.w < tw + 4) continue; c.textBaseline = 'middle'; c.fillText(txt, rc.x + rc.w / 2, rc.y + rc.h / 2); }
            else if (rc.h > 8 || !it.stacked) { c.textBaseline = 'bottom'; c.fillText(txt, rc.x + rc.w / 2, rc.y - 2); }
          }
        } else {
          const cs: number[] = [], ws: number[] = [], ts: string[] = [], ks: number[] = [];
          for (let k = 0; k < cnt; k++) { if (!isFinite(py[k])) continue; const j = idx ? idx[k] : from + k; const t = labelText(it.s.labels, it.raw[j], j, fmt); if (!t) continue; cs.push(px[k]); ws.push(c.measureText(t).width); ts.push(t); ks.push(k); }
          for (const q of declutter(cs, ws, 6)) {
            const k = ks[q];
            c.textBaseline = placeBelow ? 'top' : 'bottom';
            c.lineWidth = 3; c.strokeStyle = theme.surface; c.strokeText(ts[q], px[k], py[k] + (placeBelow ? 8 : -8));
            c.fillStyle = theme.text; c.fillText(ts[q], px[k], py[k] + (placeBelow ? 8 : -8));
          }
        }
      });

      // stack totals bookkeeping
      if (it.stacked && BAR_LIKE.has(it.type) && p.stackTotals) {
        for (let k = 0; k < cnt; k++) {
          const j = idx ? idx[k] : from + k;
          if (!isFinite(it.ys[j])) continue;
          const rc = barRect(it, j); if (!rc) continue;
          const key = `${it.stackKey}|${it.xs[j]}`;
          const tip = horizontal ? rc.x + rc.w : rc.y;
          const cur = barTotals.get(key);
          if (!cur) barTotals.set(key, { x: horizontal ? rc.y + rc.h / 2 : rc.x + rc.w / 2, top: tip, total: it.raw[j] });
          else { cur.total += it.raw[j]; cur.top = horizontal ? Math.max(cur.top, tip) : Math.min(cur.top, tip); }
        }
      }
    }
    if (p.stackTotals && !reveal) late.push(() => {
      const tf = typeof p.stackTotals === 'function' ? p.stackTotals : p.yFormat || lblFmt;
      c.font = `600 ${theme.fontSize.label}px ${theme.font}`; c.fillStyle = theme.text; c.textAlign = 'center';
      barTotals.forEach((t) => { if (horizontal) { c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(tf(t.total), t.top + 4, t.x); } else { c.textBaseline = 'bottom'; c.fillText(tf(t.total), t.x, t.top - 3); } });
    });
    c.restore();
    c.save(); c.globalAlpha = 1; for (const f of late) f(); c.restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prog, items, xScale, yScales, plot.left, plot.top, plot.width, plot.height, theme, p.refBands, p.refAreas, p.stacked, barGroups, horizontal, xDom, p.barRadius, p.yFormat, p.maxPointsPerPixel, p.sampling, p.clip, p.clipOffset, p.stackTotals, hlSig, drawItems, p.scatterBinAbove, p.scatterDensityAbove, p.barAggregation, bandWin, axisInfo, xs_.colorMap, barRect, nfmt, lblFmt]);

  /* ---- hover */
  const [hover, setHover] = useState<HoverState | null>(null);
  const raf = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ mode: 'select' | 'pan' | 'brush' | 'tapzoom'; x0: number; y0: number; x1: number; y1: number; pan?: [number, number]; panY?: [number, number] } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; x1: number; y0: number; y1: number } | null>(null);
  const [brushR, setBrushR] = useState<Rect | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchPrev = useRef<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const lastAxisIdx = useRef<number>(-2);
  const densityRef = useRef(new Map<string, { d: Density; name: string }>());
  const dragMoved = useRef(false);
  const trig = p.tooltip?.trigger || 'axis';
  const zi = { wheel: 'ctrl', drag: 'select', pinch: true, doubleClickReset: true, keyboard: true, panWheel: true, tapAndDrag: false, animate: true, ...(p.zoomInteraction || {}) } as Required<ZoomInteraction>;
  const brushOn = !!p.brush?.enabled;

  const find = useCallback((mx: number, my: number): HoverState | null => {
    if (mx < plot.left || mx > plot.left + plot.width || my < plot.top || my > plot.top + plot.height) return null;
    const scatterPx = p.hitRadius === 'item' ? 8 : (p.hitRadius ?? 14);
    if (bandish) {
      const idx = horizontal ? xScale.invert!(my) : xScale.invert!(mx);
      const pts = items.map((it) => { const j = it.xs[idx] === idx ? idx : Array.prototype.indexOf.call(it.xs, idx); return j >= 0 ? { it, j } : null; }).filter(Boolean) as { it: Prepared; j: number }[];
      const anchor = xScale(idx) + (xScale.bandwidth || 0) / 2;
      return { x: horizontal ? plot.left : anchor, y: horizontal ? anchor : plot.top, pts, mx, my, label: cats[idx], xv: idx };
    }
    const hasXY = items.some((it) => isPoint(it.type));
    if (hasXY) {
      let best = scatterPx * scatterPx, bj: { it: Prepared; j: number } | null = null, bx = 0, by = 0;
      for (const it of items) {
        if (!isPoint(it.type)) continue;
        const sc = ysc(it.axisId);
        for (let k = 0; k < it.n; k++) {
          const dx = xScale(it.xs[k]) - mx, dy = sc(it.ys[k]) - my;
          const d = dx * dx + dy * dy;
          if (d < best) { best = d; bj = { it, j: k }; bx = xScale(it.xs[k]); by = sc(it.ys[k]); }
        }
      }
      if (bj) return { x: bx, y: by, pts: [bj], mx, my, item: bj };
      if (items.every((it) => isPoint(it.type))) return null;
    }
    const xv = xScale.invert!(mx) as number;
    let bestD = Infinity, bestX = NaN;
    for (const it of items) {
      if (isPoint(it.type) || !it.n) continue;
      const j = nearestIndex(it.xs, xv);
      const d = Math.abs(xScale(it.xs[j]) - mx);
      if (d < bestD) { bestD = d; bestX = it.xs[j]; }
    }
    if (!isFinite(bestX) || bestD > 60) return null;
    const pts = items.filter((it) => !isPoint(it.type) && it.n).map((it) => ({ it, j: nearestIndex(it.xs, bestX) })).filter((o) => Math.abs(o.it.xs[o.j] - bestX) <= (xDom[1] - xDom[0]) * 0.02 + 1e-9 || o.it.n < 3);
    return { x: xScale(bestX), y: plot.top, pts, mx, my, xv: bestX };
  }, [plot.left, plot.top, plot.width, plot.height, bandish, items, xScale, horizontal, cats, xDom, p.hitRadius, ysc]);

  /** The single item nearest to the pointer among the axis matches, with the pixel distance. */
  const pickItem = useCallback((h: HoverState): { it: Prepared; j: number; dist: number } | null => {
    let best: { it: Prepared; j: number; dist: number } | null = null;
    for (const { it, j } of h.pts) {
      let dist: number;
      if (BAR_LIKE.has(it.type)) { const r = barRect(it, j); if (!r) continue; dist = distToRect(r, h.mx, h.my); }
      else if (it.oh) { const sc = ysc(it.axisId); const x0 = xScale(it.xs[j]) + bandOff; const yh = sc(it.oh.h[j]), yl = sc(it.oh.l[j]); const cw = Math.min(14, (xScale.bandwidth || 20) * 0.35); dist = distToRect({ x: x0 - cw, y: Math.min(yh, yl), w: cw * 2, h: Math.abs(yl - yh) }, h.mx, h.my); }
      else if (it.type === 'area' || it.type === 'band') { const sc = ysc(it.axisId); const a = sc(it.ys[j]), b = sc(it.y0s[j]); const lo = Math.min(a, isFinite(b) ? b : a), hi = Math.max(a, isFinite(b) ? b : a); dist = h.my >= lo && h.my <= hi ? 0 : Math.min(Math.abs(h.my - lo), Math.abs(h.my - hi)); }
      else { const q = markPx(it, j); if (!isFinite(q.x) || !isFinite(q.y)) continue; dist = Math.hypot(q.x - h.mx, q.y - h.my); }
      if (!best || dist < best.dist) best = { it, j, dist };
    }
    return best;
  }, [barRect, markPx, ysc, xScale, bandOff]);

  const hitLimit = (it: Prepared) => (BAR_LIKE.has(it.type) || it.oh ? 2 : isPoint(it.type) ? (p.hitRadius === 'item' ? 8 : p.hitRadius ?? 14) : it.type === 'area' || it.type === 'band' ? 4 : 12);

  const minSpanX = Math.max(p.zoomMinSpan ?? 0, bandish ? 1 : (xExtent[1] - xExtent[0]) / 5000);
  const zoomAxes = p.zoomAxes || 'x';
  const canZoomX = !!p.zoomEnabled && !horizontal && zoomAxes !== 'y';
  const canZoomY = !!p.zoomEnabled && !horizontal && zoomAxes !== 'x';
  const direct = () => { directZoomRef.current = performance.now(); };
  /** Announces a zoom window change to screen readers: "Showing 5% to 95% of the horizontal axis". */
  const announceWin = (w: [number, number] | null, ext: [number, number] = xExtent, axis: 'horizontal' | 'vertical' = 'horizontal') => {
    const span = ext[1] - ext[0] || 1;
    const s = w ? Math.round(((w[0] - ext[0]) / span) * 100) : 0, e = w ? Math.round(((w[1] - ext[0]) / span) * 100) : 100;
    setNote(interpolate(loc.text.zoomRange, { start: `${s}%`, end: `${e}%`, axis }) + (note.endsWith('\u200b') ? '' : '\u200b'));
  };
  /** Sets the zoom window; keepSpan pans instead. Returns the new window. */
  const applyDomain = (d: [number, number], keepSpan = false): [number, number] | null => {
    const [e0, e1] = xExtent;
    const minSpan = Math.max(minSpanX, p.xKind === 'time' || p.xKind === 'utc' ? 1000 : 1e-9);
    const w = keepSpan ? panWindow(p.zoom || [e0, e1], xExtent, d[0] - (p.zoom ? p.zoom[0] : e0)) : clampWindow(d, xExtent, minSpan, p.zoomMaxSpan ?? Infinity);
    p.setZoom(w);
    return w;
  };
  const zoomBy = (factor: number, anchor = 0.5) => { const w = zoomWindow(xDom, xExtent, factor, anchor, minSpanX, p.zoomMaxSpan ?? Infinity); p.setZoom(w); return w; };
  const minSpanY = (yFullDom[1] - yFullDom[0]) / 1000;
  const yWin: [number, number] = p.yZoom || yFullDom;
  const zoomByY = (factor: number, anchorFromBottom = 0.5) => { const w = zoomWindow(yWin, yFullDom, factor, anchorFromBottom, minSpanY); p.setYZoom(w); return w; };
  const panByY = (delta: number) => { const w = panWindow(yWin, yFullDom, delta); p.setYZoom(w); return w; };
  const wheelRef = useRef<(e: WheelEvent) => void>();
  wheelRef.current = (e: WheelEvent) => {
    if (!canZoomX && !canZoomY) return;
    const r = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (mx < plot.left || mx > plot.left + plot.width || my < plot.top || my > plot.top + plot.height) return;
    const mod = e.ctrlKey || e.metaKey;
    const wheelOn = zi.wheel === 'always' || (zi.wheel === 'ctrl' && mod);
    const factor = Math.exp(e.deltaY * 0.0025);
    if (canZoomY && (e.altKey || !canZoomX) && wheelOn) { e.preventDefault(); direct(); zoomByY(factor, 1 - (my - plot.top) / plot.height); }
    else if (canZoomX && wheelOn) { e.preventDefault(); direct(); zoomBy(factor, (mx - plot.left) / plot.width) }
    else if (canZoomX && zi.panWheel && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
      if (!p.zoom) return; e.preventDefault(); direct();
      const span = xDom[1] - xDom[0]; const dv = ((e.deltaX || e.deltaY) / plot.width) * span; applyDomain([xDom[0] + dv, xDom[1] + dv], true);
    }
  };
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const h = (e: WheelEvent) => wheelRef.current?.(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  const navItems = useMemo(() => items.filter((it) => !it.s.hideFromLegend && it.n > 0), [items]);
  const counts = useMemo(() => navItems.map((it) => it.n), [navItems]);

  const tfRows = (h: HoverState) => {
    const rows = h.pts.map(({ it, j }) => {
      const val = it.raw[j];
      let text: string | null;
      if (it.s.valueFormatter) { const v = it.s.valueFormatter(isFinite(val) ? val : null, { dataIndex: j }); text = v == null ? null : v; }
      else if (it.oh) text = `O ${tipFmt(it.oh.o[j])}  H ${tipFmt(it.oh.h[j])}  L ${tipFmt(it.oh.l[j])}  C ${tipFmt(val)}`;
      else if (isFinite(val)) {
        const range = (it.type === 'band' || it.type === 'rangeBar' || (it.type === 'bar' && it.s.y0 !== undefined)) && isFinite(it.y0s[j]);
        text = `${range ? `${tipFmt(it.y0s[j])} – ${tipFmt(val)}` : tipFmt(val)}${it.s.unit ? ' ' + it.s.unit : ''}${it.type === 'bubble' && it.sz ? ` (size ${tipFmt(it.sz[j])})` : ''}`;
      } else text = '—';
      return { it, j, color: pointColorOf(it, j), label: seriesLabel(it.s, 'tooltip'), value: val, text };
    }).filter((r) => r.text !== null);
    return sortTooltipRows(rows, p.tooltip?.sort);
  };

  /** Hover over a density-heatmap scatter: show the point count of the cell instead of a nearest-point tooltip. */
  const densityHover = (mx: number, my: number): boolean => {
    if (!densityRef.current.size) return false;
    if (!inRect(plotRect, mx, my)) { clearHover(); return true; }
    const rows: { label: string; value: string }[] = [];
    densityRef.current.forEach((v) => { const n = densityAt(v.d, mx, my); if (n > 0) rows.push({ label: v.name, value: `${n.toLocaleString()} points` }); });
    setHover(null);
    if (!rows.length) { ctx.tooltip.hide(); return true; }
    ctx.tooltip.show(mx, my, <TipRows title="Density" rows={rows} />);
    return true;
  };

  const showTip = (h: HoverState, at?: { x: number; y: number }, force = false) => {
    if (p.tooltip?.open === false) { ctx.tooltip.hide(); return; }
    if (!force && p.tooltip?.open === true && (p.tooltip.item || p.tooltip.axisIndex != null)) return; // controlled: the effect below owns it
    if (trig === 'none' || (brushOn && p.brush?.preventTooltip !== false && dragRef.current?.mode === 'brush')) { ctx.tooltip.hide(); return; }
    const sub: HoverState = trig === 'item' ? { ...h, pts: h.item ? [h.item] : [] } : h;
    if (!sub.pts.length) { ctx.tooltip.hide(); return; }
    const first = sub.pts[0];
    const rawTitle = h.label ?? (h.xv !== undefined ? xFmtFull(h.xv, p.xKind, xFmt) : xFmtFull(first.it.xs[first.j], p.xKind, xFmt));
    const title = p.tooltip?.hideHeader || xs_.hideTooltip ? null : xs_.format && !p.xFormat ? xs_.format(h.label !== undefined ? h.label : h.xv ?? first.it.xs[first.j], { location: 'tooltip' }) : rawTitle;
    let tx = h.mx, ty = h.my;
    const an = p.tooltip?.anchor || 'pointer';
    if (an === 'node') { const q = markPx(first.it, first.j); if (isFinite(q.x)) { tx = q.x; ty = q.y; } }
    else if (an === 'chart') { tx = h.x; ty = plot.top; }
    if (at) { tx = at.x; ty = at.y; }
    const rt = p.tooltip?.content ?? p.renderTooltip;
    if (rt) {
      const custom = rt({ title: title ?? '', label: h.label, points: sub.pts.map(({ it, j }) => ({ series: it.s.id, name: seriesLabel(it.s, 'tooltip'), color: pointColorOf(it, j), value: it.raw[j], index: j, datum: it.s.data[j], x: it.xs[j] })) });
      if (custom === null) { ctx.tooltip.hide(); return; }
      if (custom !== undefined) { ctx.tooltip.show(tx, ty, custom); return; }
    }
    const rows = tfRows(sub);
    if (!rows.length) { ctx.tooltip.hide(); return; }
    ctx.tooltip.show(tx, ty, <TipRows title={title} rows={rows.map((r) => ({ color: r.color, label: r.label, value: r.text }))} />);
  };

  const clearHover = () => {
    if (hover) p.onTooltipChange?.({ open: false, item: null, axisIndex: null });
    setHover(null); ctx.tooltip.hide();
    if (hoverItem) { setHoverItem(null); p.onHighlightChange?.(null); }
    if (lastAxisIdx.current !== -2) { lastAxisIdx.current = -2; p.onHighlightedAxisChange?.([]); }
  };
  const updateHover = (h: HoverState | null) => {
    if (!h || !h.pts.length) { clearHover(); return; }
    const picked = h.item ?? (() => { const q = pickItem(h); return q ? { it: q.it, j: q.j } : null; })();
    h.item = picked;
    setHover(h);
    const id: ItemId | null = picked ? { seriesId: picked.it.s.id, dataIndex: picked.j } : null;
    if (id?.seriesId !== hoverItem?.seriesId || id?.dataIndex !== hoverItem?.dataIndex) { setHoverItem(id); p.onHighlightChange?.(id); }
    const ai = bandish ? (h.xv ?? -1) : picked ? picked.j : h.pts[0]?.j ?? -1;
    if (ai !== lastAxisIdx.current) { lastAxisIdx.current = ai; p.onHighlightedAxisChange?.(ai >= 0 ? [{ axisId: 'x', dataIndex: ai }] : []); }
    showTip(h);
    p.onTooltipChange?.({ open: p.tooltip?.open !== false, item: id, axisIndex: ai >= 0 ? ai : null });
  };

  // controlled tooltip: open / item / axisIndex / position props drive it, hover does not
  const tipItemKey = p.tooltip?.item ? `${p.tooltip.item.seriesId}:${p.tooltip.item.dataIndex ?? 0}` : '';
  useEffect(() => {
    const t = p.tooltip;
    if (t?.open === false) { ctx.tooltip.hide(); return; }
    if (!t || t.open !== true) return;
    let it: Prepared | undefined, j = 0;
    if (t.item) { it = items.find((x) => x.s.id === t.item!.seriesId); j = t.item.dataIndex ?? 0; }
    else if (t.axisIndex != null) { it = items.find((x) => !isPoint(x.type) && t.axisIndex! < x.n); j = t.axisIndex; }
    if (!it || j < 0 || j >= it.n) { ctx.tooltip.hide(); return; }
    const q = markPx(it, j);
    if (!isFinite(q.x) || !isFinite(q.y)) { ctx.tooltip.hide(); return; }
    const h0 = find(clamp(q.x, plot.left + 1, plot.left + plot.width - 1), clamp(q.y, plot.top + 1, plot.top + plot.height - 1));
    if (!h0) { ctx.tooltip.hide(); return; }
    h0.item = { it, j }; h0.mx = q.x; h0.my = q.y;
    showTip(h0, t.position, true);
    p.onTooltipChange?.({ open: true, item: { seriesId: it.s.id, dataIndex: j }, axisIndex: j });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.tooltip?.open, tipItemKey, p.tooltip?.axisIndex, p.tooltip?.position?.x, p.tooltip?.position?.y, items, plot.left, plot.top, plot.width, plot.height]);

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if ((canZoomX || canZoomY) && zi.keyboard) {
      const span = xDom[1] - xDom[0];
      if (k === '+' || k === '=') { e.preventDefault(); if (canZoomX) announceWin(zoomBy(0.6)); if (canZoomY) { const w = zoomByY(0.6); if (!canZoomX) announceWin(w, yFullDom, 'vertical'); } return; }
      if (k === '-' || k === '_') { e.preventDefault(); if (canZoomX) announceWin(zoomBy(1 / 0.6)); if (canZoomY) { const w = zoomByY(1 / 0.6); if (!canZoomX) announceWin(w, yFullDom, 'vertical'); } return; }
      if (k === '0') { e.preventDefault(); p.setZoom(null); p.setYZoom(null); announceWin(null); return; }
      if (k === 'Escape') { e.preventDefault(); p.setZoom(null); p.setYZoom(null); setBrushR(null); p.brush?.onChange?.(null); announceWin(null); return; }
      if (e.shiftKey && canZoomX && (k === 'ArrowLeft' || k === 'ArrowRight') && p.zoom) { e.preventDefault(); const dv = (k === 'ArrowLeft' ? -1 : 1) * span * 0.2; announceWin(applyDomain([xDom[0] + dv, xDom[1] + dv], true)); return; }
      if (e.shiftKey && canZoomY && p.yZoom && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); announceWin(panByY((k === 'ArrowUp' ? 1 : -1) * (yWin[1] - yWin[0]) * 0.2), yFullDom, 'vertical'); return; }
    } else if (k === 'Escape') { setBrushR(null); p.brush?.onChange?.(null); }
    if (p.disableKeyboardNavigation) return;
    if (k === 'Enter' || k === ' ') {
      if (focus && navItems[focus.s]) {
        e.preventDefault();
        const it = navItems[focus.s]; const j = Math.min(focus.i, it.n - 1);
        p.onItemClick?.({ type: it.type, seriesId: it.s.id, dataIndex: j, datum: it.s.data[j], value: it.raw[j] });
        p.onPointClick?.({ series: it.s.id, index: j, datum: it.s.data[j] });
      }
      return;
    }
    const nf = nextFocus(focus, { key: k, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }, counts, { rtl: loc.rtl });
    if (!nf) return;
    e.preventDefault();
    const it = navItems[nf.s];
    const j = nf.i;
    if (p.zoom && !bandish) { const x = it.xs[j]; if (x < xDom[0] || x > xDom[1]) { const span = xDom[1] - xDom[0]; applyDomain([x - span / 2, x + span / 2], true); } }
    setFocus(nf);
    const q = markPx(it, j);
    const h0 = find(isFinite(q.x) ? clamp(q.x, plot.left + 1, plot.left + plot.width - 1) : plot.left + 1, isFinite(q.y) ? clamp(q.y, plot.top + 1, plot.top + plot.height - 1) : plot.top + 1);
    if (h0) { h0.item = { it, j }; h0.mx = isFinite(q.x) ? q.x : h0.mx; h0.my = isFinite(q.y) ? q.y : h0.my; updateHover(h0); }
    const lab = bandish ? cats[Math.round(it.xs[j])] : xFmtFull(it.xs[j], p.xKind, xFmt);
    setNote(announce(loc.text.itemDescription, { series: seriesLabel(it.s, 'tooltip'), label: lab, value: isFinite(it.raw[j]) ? tipFmt(it.raw[j]) : '', index: j, count: it.n, seriesIndex: nf.s, seriesCount: navItems.length }));
  };

  const emitBrush = (rc: Rect | null) => {
    if (!p.brush?.onChange) return;
    if (!rc || rc.w < 2 || rc.h < 2) { p.brush.onChange(null); return; }
    const inv = (px: number) => xScale.invert!(px) as number;
    const xr: [number, number] = horizontal ? [Math.min(inv(rc.y), inv(rc.y + rc.h)), Math.max(inv(rc.y), inv(rc.y + rc.h))] : [Math.min(inv(rc.x), inv(rc.x + rc.w)), Math.max(inv(rc.x), inv(rc.x + rc.w))];
    const sc0 = ysc(firstId);
    const yv = horizontal ? [sc0.invert!(rc.x), sc0.invert!(rc.x + rc.w)] : [sc0.invert!(rc.y + rc.h), sc0.invert!(rc.y)];
    const sel: BrushSelection['items'] = [];
    for (const it of items) for (let j = 0; j < it.n; j++) { const q = markPx(it, j); if (isFinite(q.x) && inRect(rc, q.x, q.y)) sel.push({ seriesId: it.s.id, dataIndex: j }); }
    p.brush.onChange({ x: xr, y: [Math.min(yv[0], yv[1]), Math.max(yv[0], yv[1])], rect: rc, items: sel });
  };

  const onMove = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: mx, y: my });
    if (pointers.current.size === 2 && zi.pinch && canZoomX) {
      const [a, b] = Array.from(pointers.current.values());
      const cur = { a, b };
      if (pinchPrev.current) { const { factor, cx } = pinchFactor(pinchPrev.current, cur); if (Math.abs(factor - 1) > 0.002) { direct(); zoomBy(factor, clamp((cx - plot.left) / plot.width, 0, 1)); } }
      pinchPrev.current = cur; dragRef.current = null; setDrag(null);
      return;
    }
    const d = dragRef.current;
    if (d) {
      if (d.mode === 'tapzoom') {
        const dy = my - d.y1; d.y1 = my; d.x1 = mx;
        direct();
        if (canZoomX) zoomBy(Math.exp(dy * 0.012), clamp((d.x0 - plot.left) / plot.width, 0, 1)); else zoomByY(Math.exp(dy * 0.012), 1 - (d.y0 - plot.top) / plot.height);
        return;
      }
      if (d.mode === 'pan' && d.pan) {
        d.x1 = mx; d.y1 = my; // so onUp sees the pointer travel and suppresses the click that follows a pan
        direct();
        if (canZoomX) { const span = d.pan[1] - d.pan[0]; const dv = ((mx - d.x0) / plot.width) * span * (xReverse ? -1 : 1); applyDomain([d.pan[0] - dv, d.pan[1] - dv], true); }
        if (canZoomY && d.panY) { const span = d.panY[1] - d.panY[0]; const dv = ((my - d.y0) / plot.height) * span; p.setYZoom(clampWindow([d.panY[0] + dv, d.panY[1] + dv], yFullDom, span, span)); }
        return;
      }
      d.x1 = clamp(mx, plot.left, plot.left + plot.width); d.y1 = clamp(my, plot.top, plot.top + plot.height);
      if (d.mode === 'brush') { const rc = brushRect({ x: d.x0, y: d.y0 }, { x: d.x1, y: d.y1 }, plotRect, p.brush?.direction || 'xy'); setBrushR(rc); emitBrush(rc); return; }
      setDrag({ x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 }); return;
    }
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { if (!densityHover(mx, my)) updateHover(find(mx, my)); });
  };
  const onLeave = (e?: React.PointerEvent) => { cancelAnimationFrame(raf.current); pointers.current.clear(); pinchPrev.current = null; if (e && e.pointerType === 'touch') return; /* a tap ends with a pointerleave: keep the tooltip / hover for the click that follows */ if (!dragRef.current) clearHover(); };

  const inSlider = (target: EventTarget) => !!(target as Element).closest?.('[data-zoom-slider]');
  const onDown = (e: React.PointerEvent) => {
    if (inSlider(e.target)) return;
    const r = svgRef.current!.getBoundingClientRect();
    const mxr = e.clientX - r.left, myr = e.clientY - r.top;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') { pointers.current.set(e.pointerId, { x: mxr, y: myr }); if (pointers.current.size === 2) { const [a, b] = Array.from(pointers.current.values()); pinchPrev.current = { a, b }; } }
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && pointers.current.size < 2) { if (inRect(plotRect, mxr, myr)) updateHover(find(mxr, myr)); else clearHover(); } // touch has no pointermove before a tap: hit-test on contact so the tooltip and click work
    if (e.button !== 0 || !inRect(plotRect, mxr, myr)) return;
    const mx = clamp(mxr, plot.left, plot.left + plot.width), my = clamp(myr, plot.top, plot.top + plot.height);
    if (brushOn) { dragRef.current = { mode: 'brush', x0: mx, y0: my, x1: mx, y1: my }; setBrushR(null); (e.target as Element).setPointerCapture?.(e.pointerId); return; }
    if (!canZoomX && !canZoomY) return;
    const touch = e.pointerType === 'touch';
    if (touch && zi.tapAndDrag) {
      const now = performance.now(), lt = lastTap.current;
      if (lt && now - lt.t < 320 && Math.hypot(lt.x - mx, lt.y - my) < 32) { lastTap.current = null; dragRef.current = { mode: 'tapzoom', x0: mx, y0: my, x1: mx, y1: my }; (e.target as Element).setPointerCapture?.(e.pointerId); return; }
      lastTap.current = { t: now, x: mx, y: my };
    }
    const wantPan = e.shiftKey || zi.drag === 'pan' || (touch && !!(p.zoom || p.yZoom));
    if (wantPan) { if (!p.zoom && !p.yZoom) return; dragRef.current = { mode: 'pan', x0: mx, y0: my, x1: mx, y1: my, pan: [xDom[0], xDom[1]], panY: [yWin[0], yWin[1]] }; }
    else if (zi.drag === 'select') dragRef.current = { mode: 'select', x0: mx, y0: my, x1: mx, y1: my };
    else return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinchPrev.current = null;
    const d = dragRef.current;
    dragRef.current = null; setDrag(null);
    dragMoved.current = !!d && Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 4;
    if (d && d.mode === 'select') {
      if (canZoomX && Math.abs(d.x1 - d.x0) > 8) {
        const a = xScale.invert!(Math.min(d.x0, d.x1)) as number, b = xScale.invert!(Math.max(d.x0, d.x1)) as number;
        p.setZoom(clampWindow(a <= b ? [a, b] : [b, a], xExtent, minSpanX, p.zoomMaxSpan ?? Infinity));
      }
      if (canZoomY && Math.abs(d.y1 - d.y0) > 8) {
        const sc0 = ysc(primaryId);
        const lo = sc0.invert!(Math.max(d.y0, d.y1)) as number, hi = sc0.invert!(Math.min(d.y0, d.y1)) as number;
        p.setYZoom(clampWindow([lo, hi], yFullDom, minSpanY, Infinity));
      }
    }
    if (d && d.mode === 'brush') {
      if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) < 4) { setBrushR(null); p.brush?.onChange?.(null); }
      else if (p.brush?.persist === false) setBrushR(null);
    }
  };
  const onClick = (e?: React.MouseEvent) => {
    if (dragMoved.current) { dragMoved.current = false; return; }
    // hit-test the click position itself: React state `hover` can lag a just-made pointer move (or be absent on a touch tap)
    let h: HoverState | null = hover;
    if (e && svgRef.current && (e.clientX || e.clientY)) {
      const r = svgRef.current.getBoundingClientRect();
      h = find(e.clientX - r.left, e.clientY - r.top);
    }
    if (!h || !h.pts.length) return;
    const picked = h.item ?? (() => { const q0 = pickItem(h); return q0 ? { it: q0.it, j: q0.j } : null; })();
    if (p.onAxisClick) {
      const values: Record<string, number | null> = {};
      for (const { it, j } of h.pts) values[it.s.id] = isFinite(it.raw[j]) ? it.raw[j] : null;
      const ref = h.pts[0];
      p.onAxisClick({ dataIndex: bandish ? Math.round(h.xv ?? 0) : ref.j, axisValue: bandish ? cats[Math.round(h.xv ?? 0)] : ref.it.xs[ref.j], seriesValues: values });
    }
    if (p.onItemClick && picked) {
      const q = pickItem(h);
      if (q && q.it === picked.it && q.j === picked.j && q.dist <= hitLimit(q.it)) p.onItemClick({ type: q.it.type, seriesId: q.it.s.id, dataIndex: q.j, datum: q.it.s.data[q.j], value: q.it.raw[q.j] });
    }
    if (p.onPointClick) { const best = h.pts[0]; p.onPointClick({ series: best.it.s.id, index: best.j, datum: best.it.s.data[best.j] }); }
  };

  /* ---- axes (memoised: hover re-renders must not rebuild them) */
  const axes = useMemo(() => {
    const els: ReactNode[] = [];
    const g = p.grid;
    const gridX = g === true || g === 'x' || (typeof g === 'object' && !!g.vertical);
    const gridY = typeof g === 'object' ? !!g.horizontal : g !== false && g !== 'x';
    const gridCol = theme.grid, axisCol = theme.axis, lab = theme.label;
    const lstyle = (s?: { fontSize?: number; fontWeight?: number | string; fill?: string }, dflt?: string) => ({ fontSize: s?.fontSize ?? tick, fontWeight: s?.fontWeight, fill: readableColor(theme, s?.fill ?? dflt ?? lab) });
    const xTicks = xTickInfo.ticks, xLabels = xTickInfo.labels;
    const xAtTop = xPos === 'top';
    const axisY = xAtTop ? plot.top : plot.top + plot.height;
    const tsz = xs_.tickSize ?? 4;
    const fr = bandish ? bandTickFracs(xs_.tickPlacement, xs_.tickLabelPlacement) : null;
    if (horizontal) {
      const a = primary;
      const sc = yScales[a.spec.id];
      (sc.ticks(Math.max(2, Math.floor(plot.width / 90))) as number[]).forEach((t) => { const x = sc(t); if (gridY) els.push(<line fill="none" key={`gy${t}`} x1={x} x2={x} y1={plot.top} y2={plot.top + plot.height} stroke={gridCol} strokeWidth={1} opacity={0.7} />); els.push(<text key={`ty${t}`} x={x} y={plot.top + plot.height + tick + 6} textAnchor="middle" fontSize={tick} fill={lab} fontFamily={theme.font}>{a.fmt(t)}</text>); });
      xTicks.forEach((t, i) => els.push(<text key={`tx${t}`} x={plot.left - 8} y={xScale(t) + xScale.bandwidth / 2} textAnchor="end" dominantBaseline="middle" {...lstyle(xs_.tickLabelStyle)} fontFamily={theme.font}>{xLabels[i]}</text>));
    } else {
      for (const a of axisInfo.list) {
        if (a.side === 'none') continue;
        const sc = yScales[a.spec.id];
        let yt = pickTicks(sc.ticks(a.spec.tickNumber ?? Math.max(2, Math.floor(plot.height / 38))) as number[], { interval: a.spec.tickInterval, minStep: a.spec.tickMinStep });
        if (!a.spec.tickInterval) yt = thinTicks(yt, (t) => sc(t), (a.spec.tickLabelStyle?.fontSize ?? tick) + 4, 2);
        yt = dedupeTickLabels(yt, a.fmt); // never two identical labels (flat / integer-range domains)
        const col = a.spec.color;
        const xEdge = a.side === 'left' ? plot.left - a.offset : plot.left + plot.width + a.offset;
        const isFirst = a === primary;
        const ts = a.spec.tickSize || 0;
        yt.forEach((t) => {
          const y = sc(t);
          if (gridY && isFirst) els.push(<line fill="none" key={`gy${t}`} x1={plot.left} x2={plot.left + plot.width} y1={y} y2={y} stroke={gridCol} strokeWidth={1} opacity={0.7} />);
          if (ts && !a.spec.disableTicks) els.push(<line fill="none" key={`tk${a.spec.id}${t}`} x1={xEdge} x2={xEdge + (a.side === 'left' ? -ts : ts)} y1={y} y2={y} stroke={col || axisCol} />);
          els.push(<text key={`ty${a.spec.id}${t}`} x={a.side === 'left' ? xEdge - 8 - ts : xEdge + 8 + ts} y={y} textAnchor={a.side === 'left' ? 'end' : 'start'} dominantBaseline="middle" {...lstyle(a.spec.tickLabelStyle, col)} fontFamily={theme.font}>{a.fmt(t)}</text>);
        });
        if (!a.spec.disableLine) els.push(<line fill="none" key={`al${a.spec.id}`} x1={xEdge} x2={xEdge} y1={plot.top} y2={plot.top + plot.height} stroke={col || axisCol} opacity={col ? 0.9 : 0.6} strokeWidth={col ? 1.5 : 1} />);
        if (a.spec.title) els.push(<text key={`at${a.spec.id}`} transform={`translate(${a.side === 'left' ? xEdge - a.w + 12 : xEdge + a.w - 6} ${plot.top + plot.height / 2}) rotate(${a.side === 'left' ? -90 : 90})`} textAnchor="middle" fontSize={12} fill={readableColor(theme, col || lab)} fontFamily={theme.font} fontWeight={500}>{fitText(a.spec.title, plot.height - 8, (s) => measure(s, 12))}</text>);
      }
      if (xPos !== 'none') {
        xTicks.forEach((t, i) => {
          const bw = p.xKind === 'band' ? xScale.bandwidth : 0;
          const x0 = xScale(t);
          const tf = fr ? fr.tick(i, xTicks.length) : null;
          const lf = fr ? fr.label(i, xTicks.length) : 0;
          const tx = fr ? (tf === null ? null : x0 + bw * tf) : x0;
          const lx = fr ? x0 + bw * lf : x0;
          if (gridX && tx !== null) els.push(<line fill="none" key={`gx${t}`} x1={tx} x2={tx} y1={plot.top} y2={plot.top + plot.height} stroke={gridCol} strokeWidth={1} opacity={0.5} />);
          if (tx !== null && !xs_.disableTicks && tsz > 0) els.push(<line fill="none" key={`tk${t}`} x1={tx} x2={tx} y1={axisY} y2={axisY + (xAtTop ? -tsz : tsz)} stroke={axisCol} />);
          const ty = xAtTop ? axisY - 6 : axisY + tick + 6;
          const ang = xTickInfo.angle;
          const st = lstyle(xs_.tickLabelStyle);
          if (ang) {
            // a rotated label (anchored at its end) reaches left by width*cos(angle): truncate it to stay inside the chart, and drop it if almost nothing would remain
            const rr = Math.abs(ang) * Math.PI / 180; const reach = ang < 0 ? lx - 2 : width - 2 - lx; const room = Math.cos(rr) > 0.02 ? (reach - tick * Math.sin(rr)) / Math.cos(rr) : Infinity;
            let txt = xLabels[i]; const w0t = xTickInfo.widths[i] || 0;
            if (w0t > room) { if (room < 44) return; txt = fitText(xLabels[i], room, (s) => measure(s, tick)); }
            els.push(<text key={`tx${t}`} transform={`translate(${lx} ${xAtTop ? axisY - 6 : axisY + 8}) rotate(${ang})`} textAnchor={ang < 0 ? 'end' : 'start'} dominantBaseline="middle" {...st} fontFamily={theme.font}>{txt}</text>);
          } else { const lw = xTickInfo.widths[i] || 0; const x0 = lx - lw / 2; const over = x0 < 2 || x0 + lw > width - 2; const ty2 = xTickInfo.stagger && i % 2 === 1 ? ty + tick + 2 : ty; if (over) els.push(<text key={`tx${t}`} x={clamp(x0, 2, Math.max(2, width - 2 - lw))} y={ty2} textAnchor="start" {...st} fontFamily={theme.font}>{xLabels[i]}</text>); else els.push(<text key={`tx${t}`} x={lx} y={ty2} textAnchor="middle" {...st} fontFamily={theme.font}>{xLabels[i]}</text>); }
        });
        if (groupRows) xs_.groups!.forEach((grp, gi) => {
          groupSpans(cats, grp.getValue).forEach((s2, si) => {
            const a = xScale(s2.from), b = xScale(s2.to) + xScale.bandwidth;
            const lo = Math.min(a, b), hi = Math.max(a, b);
            const rowY = axisY + (xAtTop ? -1 : 1) * (xTickInfo.labelH + 22 + gi * 22);
            els.push(<text key={`gr${gi}-${si}`} x={(lo + hi) / 2} y={rowY + 3} textAnchor="middle" fontSize={tick} fill={lab} fontFamily={theme.font} fontWeight={600}>{s2.label}</text>);
            els.push(<line fill="none" key={`gl${gi}-${si}`} x1={lo + 2} x2={hi - 2} y1={rowY - 9} y2={rowY - 9} stroke={axisCol} opacity={0.5} />);
          });
        });
      }
    }
    if (!xs_.disableLine && xPos !== 'none') els.push(<line fill="none" key="ax" x1={plot.left} x2={plot.left + plot.width} y1={axisY} y2={axisY} stroke={axisCol} data-label-stride={xTickInfo.stride > 1 ? xTickInfo.stride : undefined}>{xTickInfo.stride > 1 ? <title>{`Showing every ${xTickInfo.stride}${xTickInfo.stride === 2 ? 'nd' : xTickInfo.stride === 3 ? 'rd' : 'th'} of ${xTickInfo.total} labels`}</title> : null}</line>);
    if (!horizontal && primary.dom[0] < 0 && primary.dom[1] > 0 && primary.spec.scale !== 'log') { const z = yScales[primary.spec.id](0); els.push(<line fill="none" key="zero" x1={plot.left} x2={plot.left + plot.width} y1={z} y2={z} stroke={axisCol} strokeWidth={1.25} />); }
    if (xTitle && xPos !== 'none') { const st = lstyle(xs_.labelStyle); els.push(<text key="xt" x={plot.left + plot.width / 2} y={xAtTop ? 12 : height - 4 - sliderH} textAnchor="middle" fontSize={xs_.labelStyle?.fontSize ?? 12} fill={st.fill} fontFamily={theme.font} fontWeight={st.fontWeight ?? 500}>{fitText(xTitle, plot.width - 8, (s) => measure(s, 12))}</text>); }
    if (horizontal && p.yTitle) els.push(<text key="yt" transform={`translate(12 ${plot.top + plot.height / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill={lab} fontFamily={theme.font} fontWeight={500}>{fitText(p.yTitle, plot.height - 8, (s) => measure(s, 12))}</text>);
    return els;
  }, [p.grid, p.xKind, cats, plot.left, plot.top, plot.width, plot.height, xScale, yScales, axisInfo, theme, horizontal, xTickInfo, xTitle, xPos, xs_, height, tick, sliderH, groupRows, bandish, primary, p.yTitle]);

  const refEls = useMemo(() => (p.refLines || []).map((r, i) => {
    const col = r.color || theme.status.error;
    const dash = (r.dash || [6, 4]).join(' ');
    const ls = { fontSize: r.labelStyle?.fontSize ?? 11, fontWeight: r.labelStyle?.fontWeight ?? 500, fill: readableColor(theme, r.labelStyle?.fill ?? col) };
    const sx = r.spacing?.x ?? 0, sy = r.spacing?.y ?? 0;
    const al = r.labelAlign || (r.axis === 'x' ? 'start' : 'end');
    if (r.axis === 'x') {
      const v = bandish ? cats.indexOf(String(r.value)) : toX(r.value, p.xKind);
      const x = xScale(v) + (p.xKind === 'band' ? xScale.bandwidth / 2 : 0);
      if (!isFinite(x)) return null; // unknown category / outside the zoom window / non-numeric value: never write NaN into SVG attributes
      if (horizontal) return <g key={i}><line x1={plot.left} x2={plot.left + plot.width} y1={x} y2={x} stroke={col} strokeDasharray={dash} strokeWidth={r.width ?? 1.5} />{r.label && <text x={plot.left + plot.width - 4 + sx} y={x - 4 + sy} textAnchor="end" {...ls} fontFamily={theme.font}>{r.label}</text>}</g>;
      if (x < plot.left || x > plot.left + plot.width) return null;
      const ty = al === 'start' ? plot.top + 12 : al === 'middle' ? plot.top + plot.height / 2 : plot.top + plot.height - 6;
      return <g key={i}><line x1={x} x2={x} y1={plot.top} y2={plot.top + plot.height} stroke={col} strokeDasharray={dash} strokeWidth={r.width ?? 1.5} />{r.label && <text x={x + 4 + sx} y={ty + sy} {...ls} fontFamily={theme.font}>{r.label}</text>}</g>;
    }
    const sc = yScales[r.axisId ? axisOf(r.axisId) : r.axis === 'y2' ? 'right' : 'left'] || yScale;
    const v = sc(toNum(r.value));
    if (!isFinite(v)) return null;
    if (horizontal) return <g key={i}><line x1={v} x2={v} y1={plot.top} y2={plot.top + plot.height} stroke={col} strokeDasharray={dash} strokeWidth={r.width ?? 1.5} />{r.label && <text x={v + 4 + sx} y={plot.top + 12 + sy} {...ls} fontFamily={theme.font}>{r.label}</text>}</g>;
    if (v < plot.top - 1 || v > plot.top + plot.height + 1) return null;
    const tx = al === 'start' ? plot.left + 4 : al === 'middle' ? plot.left + plot.width / 2 : plot.left + plot.width - 4;
    return <g key={i}><line x1={plot.left} x2={plot.left + plot.width} y1={v} y2={v} stroke={col} strokeDasharray={dash} strokeWidth={r.width ?? 1.5} />{r.label && <text x={tx + sx} y={v - 4 + sy} textAnchor={al === 'start' ? 'start' : al === 'middle' ? 'middle' : 'end'} {...ls} fontFamily={theme.font}>{r.label}</text>}</g>;
  }), [p.refLines, p.xKind, cats, xScale, yScales, yScale, plot.left, plot.top, plot.width, plot.height, horizontal, theme, bandish, axisOf]);

  const refMarks = useMemo(() => {
    const out: ReactNode[] = [];
    const xp = (v: any) => xScale(bandish ? cats.indexOf(String(v)) : toX(v, p.xKind));
    (p.refAreas || []).forEach((a, i) => { if (!a.label) return; const sc = yScales[axisOf(a.axisId || 'left')] || yScale; const x = a.x ? Math.min(xp(a.x[0]), xp(a.x[1])) : plot.left; const y = a.y ? Math.min(sc(a.y[0]), sc(a.y[1])) : plot.top; if (!isFinite(x) || !isFinite(y)) return; out.push(<text key={`ra${i}`} x={Math.max(plot.left, x) + 4} y={Math.max(plot.top, y) + 12} fontSize={11} fill={theme.label} fontFamily={theme.font}>{a.label}</text>); });
    (p.refBands || []).forEach((b, i) => { if (!b.label) return; const sc = yScales[axisOf(b.axis === 'y2' ? 'right' : b.axisId || 'left')] || yScale; const y = b.axis === 'x' ? plot.top : Math.min(sc(toNum(b.from)), sc(toNum(b.to))); const x = b.axis === 'x' ? Math.min(xp(b.from), xp(b.to)) : plot.left; if (!isFinite(x) || !isFinite(y)) return; out.push(<text key={`rb${i}`} x={x + 4} y={y + 12} fontSize={11} fill={theme.label} fontFamily={theme.font}>{b.label}</text>); });
    (p.refPoints || []).forEach((pt, i) => { const sc = yScales[axisOf(pt.axisId || 'left')] || yScale; const x = xp(pt.x) + bandOff, y = sc(pt.y); if (!isFinite(x) || !isFinite(y)) return; out.push(<g key={`rp${i}`}><circle cx={x} cy={y} r={pt.r ?? 6} fill={pt.color || theme.status.info} stroke={pt.stroke || theme.surface} strokeWidth={2} />{pt.label && <text x={x + (pt.r ?? 6) + 4} y={y + 4} fontSize={11} fill={theme.text} fontFamily={theme.font}>{pt.label}</text>}</g>); });
    return out;
  }, [p.refAreas, p.refBands, p.refPoints, xScale, yScales, yScale, plot.left, plot.top, theme, bandish, cats, axisOf, bandOff]);

  const geom: PlotGeometry = { x: xScale, y: yScale, y2: y2Scale, yAxes: yScales, plot, theme };

  /* ---- controlled highlighted axis (sync across charts) */
  const ctrlAxis = p.highlightedAxis && p.highlightedAxis.length ? p.highlightedAxis[0] : null;
  const ctrlHover = useMemo<HoverState | null>(() => {
    if (!ctrlAxis) return null;
    const j = ctrlAxis.dataIndex;
    const pts = items.filter((it) => !isPoint(it.type) && j < it.n && j >= 0).map((it) => ({ it, j }));
    if (!pts.length) return null;
    const x = xScale(pts[0].it.xs[j]) + (p.xKind === 'band' ? (xScale.bandwidth || 0) / 2 : 0);
    return { x: horizontal ? plot.left : x, y: horizontal ? x : plot.top, pts, mx: x, my: plot.top, xv: bandish ? pts[0].it.xs[j] : undefined };
  }, [ctrlAxis, items, xScale, p.xKind, bandish, horizontal, plot.left, plot.top]);
  const shown = hover || ctrlHover;
  const ah = p.axisHighlight || {};
  const xMode = ah.x || (p.crosshair === false ? 'none' : p.xKind === 'band' ? 'band' : 'line');
  const yMode = ah.y || 'none';
  const activeMark = activeItem ? items.find((it) => it.s.id === activeItem.seriesId) : undefined;
  const activeJ = activeItem?.dataIndex;
  const focusRing = focus && navItems[focus.s] ? { it: navItems[focus.s], j: Math.min(focus.i, navItems[focus.s].n - 1) } : null;
  const sliderPreview = useMemo(() => {
    if (!hasSlider || bandish) return undefined;
    const want = Array.isArray(sliderSpec.preview) ? sliderSpec.preview : sliderSpec.preview === false ? [] : null;
    const src = items.filter((it) => !isPoint(it.type) && !it.s.hideFromLegend && (want === null || want.includes(it.s.id))).slice(0, 3);
    return src.map((it) => ({ d: previewPath(it.xs, it.ys, xExtent, extentOf([it.ys]), plot.width, sliderSpec.height ?? SLIDER_H), color: it.color }));
  }, [hasSlider, bandish, sliderSpec.preview, sliderSpec.height, items, xExtent, plot.width]);
  const sliderFmt = (v: number) => (xs_.format ? xs_.format(bandish ? cats[Math.round(v)] : v, { location: 'zoom-slider-tooltip' }) : bandish ? String(cats[Math.round(v)] ?? '') : xFmtFull(v, p.xKind, xFmt));

  return (
    <>
      {p.underlay && <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} aria-hidden="true">{p.underlay(geom)}</svg>}
      <CanvasLayer width={width} height={height} draw={draw} deps={[draw]} />
      <svg ref={svgRef} width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, touchAction: 'pan-y', outline: 'none', cursor: dragRef.current?.mode === 'pan' ? 'grabbing' : brushOn ? 'crosshair' : canZoomX && zi.drag === 'select' ? 'crosshair' : (p.onItemClick || p.onPointClick) && hover ? 'pointer' : 'default' }}
        onPointerMove={onMove} onPointerLeave={onLeave} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp} onClick={(e) => onClick(e)} onDoubleClick={(e) => { if (!inSlider(e.target) && zi.doubleClickReset) { p.setZoom(null); p.setYZoom(null); } }}
        tabIndex={p.disableKeyboardNavigation && !p.zoomEnabled ? undefined : 0} onKeyDown={onKey}
        onFocus={() => { if (!focus && !p.disableKeyboardNavigation && navItems.length) setNote(`${p.summary || (typeof p.title === 'string' ? p.title : loc.text.chart)}. ${navItems.length} series. Use the arrow keys to move between data points.`); }}
        onBlur={() => { setFocus(null); clearHover(); }}
        role="img" aria-roledescription="chart" aria-label={p.summary || (typeof p.title === 'string' ? p.title : loc.text.chart)}>
        <g>{axes}</g>
        <g>{refEls}</g>
        <g>{refMarks}</g>
        {p.overlay && <g>{p.overlay(geom)}</g>}
        {shown && xMode !== 'none' && (
          <g pointerEvents="none">
            {horizontal ? <line x1={plot.left} x2={plot.left + plot.width} y1={shown.y} y2={shown.y} stroke={theme.axis} strokeDasharray="3 3" />
              : xMode === 'band' && p.xKind === 'band' ? <rect x={shown.x - (xScale.bandwidth / 2)} y={plot.top} width={xScale.bandwidth} height={plot.height} fill={theme.text} opacity={0.06} />
              : <line x1={shown.x} x2={shown.x} y1={plot.top} y2={plot.top + plot.height} stroke={theme.axis} strokeDasharray="3 3" />}
            {!horizontal && ah.label && shown.xv !== undefined && <g><rect x={shown.x - 28} y={plot.top + plot.height + 2} width={56} height={16} rx={3} fill={theme.focus} /><text x={shown.x} y={plot.top + plot.height + 14} textAnchor="middle" fontSize={11} fill={theme.surface} fontFamily={theme.font} fontWeight={600}>{bandish ? cats[Math.round(shown.xv)] : xFmt(shown.xv)}</text></g>}
          </g>
        )}
        {shown && yMode === 'line' && !horizontal && <line pointerEvents="none" x1={plot.left} x2={plot.left + plot.width} y1={shown.my} y2={shown.my} stroke={theme.axis} strokeDasharray="3 3" />}
        {shown && (
          <g pointerEvents="none">
            {shown.pts.filter(({ it }) => !BAR_LIKE.has(it.type) && !it.oh && it.type !== 'band').map(({ it, j }) => { const q = markPx(it, j); return isFinite(q.x) && isFinite(q.y) ? <circle key={it.s.id} cx={q.x} cy={q.y} r={5} fill={pointColorOf(it, j)} stroke={theme.surface} strokeWidth={2} /> : null; })}
          </g>
        )}
        {activeMark && activeJ !== undefined && BAR_LIKE.has(activeMark.type) && (() => { const r = barRect(activeMark, activeJ); return r ? <rect pointerEvents="none" x={r.x - 1} y={r.y - 1} width={r.w + 2} height={r.h + 2} fill="none" stroke={theme.text} strokeWidth={1.5} rx={2} opacity={0.85} /> : null; })()}
        {focusRing && (() => { const { it, j } = focusRing; if (BAR_LIKE.has(it.type)) { const r = barRect(it, j); return r ? <rect pointerEvents="none" x={r.x - 2} y={r.y - 2} width={r.w + 4} height={r.h + 4} fill="none" stroke={theme.focus} strokeWidth={2.5} rx={3} /> : null; } const q = markPx(it, j); return isFinite(q.x) ? <circle pointerEvents="none" cx={q.x} cy={q.y} r={9} fill="none" stroke={theme.focus} strokeWidth={2.5} /> : null; })()}
        {drag && <rect x={canZoomX ? Math.min(drag.x0, drag.x1) : plot.left} y={canZoomY ? Math.min(drag.y0, drag.y1) : plot.top} width={canZoomX ? Math.abs(drag.x1 - drag.x0) : plot.width} height={canZoomY ? Math.abs(drag.y1 - drag.y0) : plot.height} fill={theme.focus} opacity={0.15} stroke={theme.focus} pointerEvents="none" />}
        <BrushOverlay rect={brushR} theme={theme} />
        {hasSlider && (
          <ZoomSlider x={plot.left} y={height - (sliderSpec.height ?? SLIDER_H) - 6} width={plot.width} height={sliderSpec.height ?? SLIDER_H} extent={xExtent} value={p.zoom} onChange={(w) => { direct(); p.setZoom(w); }} onAnnounce={(w) => announceWin(w)} theme={theme} preview={sliderPreview}
            format={sliderFmt} showTooltip={sliderSpec.showTooltip ?? 'hover'} minSpan={minSpanX} maxSpan={p.zoomMaxSpan} stepPct={bandish && cats.length > 1 ? 100 / (cats.length - 1) : 1} />
        )}
        <rect x={plot.left} y={plot.top} width={plot.width} height={plot.height} fill="transparent" />
      </svg>
      {p.zoomEnabled && (canZoomX || canZoomY) && !p.zoomSlider && !p.showToolbar && (
        <div style={{ position: 'absolute', right: plot.left + plot.width < width ? width - (plot.left + plot.width) + 6 : 6, top: 2, display: 'flex', gap: 2, background: theme.surface, border: `1px solid ${theme.divider}`, borderRadius: 4, padding: 1 }}>
          {[['−', loc.text.zoomOut, () => { if (canZoomX) zoomBy(1 / 0.6); if (canZoomY) zoomByY(1 / 0.6); }], ['+', loc.text.zoomIn, () => { if (canZoomX) zoomBy(0.6); if (canZoomY) zoomByY(0.6); }], ['⤢', loc.text.resetZoom, () => { p.setZoom(null); p.setYZoom(null); }]].map(([t, l, f]: any) => (
            <button key={l} type="button" aria-label={l} title={`${l}  (ctrl/⌘+wheel, shift+drag pans, drag selects)`} onClick={f} style={{ all: 'unset', cursor: 'pointer', width: 22, height: 22, textAlign: 'center', lineHeight: '22px', fontSize: 14, color: theme.label, borderRadius: 3 }}
              onMouseEnter={(e) => { e.currentTarget.style.background = theme.statusSoft.neutral; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>{t}</button>
          ))}
        </div>
      )}
      <LiveRegion text={note} />
    </>
  );
});

/** Height of the strip reserved above the plot for the floating zoom buttons. */
const FLOAT_TB_H = 30;

/* ---------------------------------------------------------------- local helpers */

/** Creates the scale for a y axis spec over `dom` -> `range`. */
function makeValueScale(spec: YAxisSpec, dom: [number, number], range: [number, number]): Scale<number> {
  switch (spec.scale) {
    case 'log': return scaleLog(dom, range);
    case 'sqrt': return scaleSqrt(dom, range);
    case 'pow': return scalePow(dom, range, spec.exponent ?? 2);
    case 'symlog': return scaleSymlog(dom, range, spec.constant ?? 1);
    default: return scaleLinear(dom, range);
  }
}

/** Readable label colour on a filled mark; parses every format scale.ts understands (hex 3/4/6/8, rgb, hsl, named), mid gray when it cannot. */
export function inkOnFill(bg: string, theme: { mode: 'light' | 'dark' }): string {
  const c = parseColor(bg);
  const [r, g, b] = c ?? [128, 128, 128];
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 150 ? '#141414' : theme.mode === 'dark' && L < 60 ? '#F5F5F5' : '#FFFFFF';
}

function nearestIndexLE(a: ArrayLike<number>, v: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= v) lo = mid + 1; else hi = mid; }
  return lo;
}

function bubbleScale(sz: Float64Array, rMin: number, rMax: number) {
  let hi = 0;
  for (let i = 0; i < sz.length; i++) if (sz[i] > hi) hi = sz[i];
  const s = scaleSqrt([0, hi || 1], [rMin, rMax]);
  return (v: number) => s(Math.max(0, v));
}

/** `color` (any CSS colour scale.ts can parse: hex 3/4/6/8, rgb(a), hsl(a), named) at opacity `a`; unparseable input is returned unchanged. */
export function withAlpha(color: string, a: number): string {
  const c = parseColor(color.trim());
  if (!c) return color;
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, dir: 'v' | 'h', up = true) {
  c.beginPath();
  if (r <= 0.5) { c.rect(x, y, w, h); c.fill(); return; }
  if (dir === 'v') {
    const [tl, tr, br, bl] = up ? [r, r, 0, 0] : [0, 0, r, r];
    c.moveTo(x + tl, y); c.lineTo(x + w - tr, y); c.quadraticCurveTo(x + w, y, x + w, y + tr); c.lineTo(x + w, y + h - br); c.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    c.lineTo(x + bl, y + h); c.quadraticCurveTo(x, y + h, x, y + h - bl); c.lineTo(x, y + tl); c.quadraticCurveTo(x, y, x + tl, y);
  } else {
    c.moveTo(x, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x, y + h);
  }
  c.closePath(); c.fill();
}

function xFmtFull(v: number, kind: XKind, fallback: (v: any) => string): string {
  if (kind === 'time' || kind === 'utc') {
    const d = new Date(v);
    const p2 = (n: number) => (n < 10 ? '0' + n : '' + n);
    if (kind === 'utc') return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }
  return kind === 'band' || kind === 'point' ? fallback(v) : isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '';
}

export default CartesianChart;
