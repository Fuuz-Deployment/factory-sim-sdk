/*
 * Chart theme: resolves the MES design tokens (--mes-* CSS custom properties written by MesGlobalStyles)
 * into plain colour strings, so charts draw the same on canvas, in SVG and in PNG exports
 * (none of those understand var()). Falls back to the light "P" palette when the tokens are absent.
 */
import { contrastOfLuminance, relativeLuminance } from '../colorMath';

export interface ChartTheme {
  mode: 'light' | 'dark';
  font: string;
  mono: string;
  surface: string;
  grid: string;
  axis: string;
  label: string;
  text: string;
  textSecondary: string;
  divider: string;
  focus: string;
  primary: string;
  series: string[];
  sequential: string[];
  diverging: string[];
  status: { ok: string; warning: string; error: string; info: string; neutral: string; idle: string; stopped: string; setup: string; maintenance: string; offline: string };
  statusSoft: { ok: string; warning: string; error: string; info: string; neutral: string };
  /** Dash patterns, one per series (colour-blind safe redundancy). */
  dash: number[][];
  markers: string[];
  fontSize: { tick: number; label: number; title: number; value: number };
}

const LIGHT: ChartTheme = {
  mode: 'light',
  font: "Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif",
  mono: "'Roboto Mono', ui-monospace, Menlo, Consolas, monospace",
  surface: '#FFFFFF', grid: '#D0D0D0', axis: '#6B6B6B', label: '#424242', text: '#141414', textSecondary: '#3D3D3D', divider: '#BDBDBD',
  focus: '#0B3D91', primary: '#FF9804',
  series: ['#0072B2', '#CC7824', '#056130', '#B264F7', '#F20D80', '#6F5A06', '#089B96', '#595959'],
  sequential: ['#E8F1FA', '#C4DDF2', '#9CC6E8', '#74B0DD', '#4A93CF', '#1F63A3', '#0A3F7A'],
  diverging: ['#8A4100', '#D07A2A', '#EDB77E', '#F1F1F1', '#8DB6DD', '#2F72B0', '#0A4C8C'],
  status: { ok: '#188B3F', warning: '#A8690B', error: '#D92C26', info: '#2677D9', neutral: '#4A4A4A', idle: '#1B8598', stopped: '#D92680', setup: '#6E26D9', maintenance: '#C35822', offline: '#2B2B2B' },
  statusSoft: { ok: '#DDF3E3', warning: '#FFF1C2', error: '#FBE3E1', info: '#E1EEFB', neutral: '#E9E9E9' },
  dash: [[], [6, 3], [2, 3], [10, 3, 2, 3], [], [6, 3], [2, 3], [10, 3, 2, 3]],
  markers: ['circle', 'square', 'triangle', 'diamond', 'cross', 'circle-hollow', 'square-hollow', 'triangle-down'],
  fontSize: { tick: 12, label: 12, title: 16, value: 14 },
};

const DARK_OVERRIDES: Partial<ChartTheme> = {
  mode: 'dark', surface: '#222222', grid: '#454545', axis: '#9A9A9A', label: '#C8C8C8', text: '#F5F5F5', textSecondary: '#D2D2D2', divider: '#4A4A4A', focus: '#8CC8FF',
  series: ['#56B4E9', '#CC7824', '#0CE471', '#A055F6', '#E40C4D', '#E4B90C', '#308191', '#B5B5B5'],
  sequential: ['#14283D', '#1B4468', '#256394', '#3C8DCB', '#5AA3DE', '#8DC3F0', '#C4E1FA'],
  diverging: ['#F0A55B', '#C9803C', '#8A5A2C', '#3A3A3A', '#2F6290', '#4C94D1', '#8EC4F2'],
  status: { ok: '#5ED67C', warning: '#FFD04D', error: '#FF9890', info: '#7FBFFF', neutral: '#C9C9C9', idle: '#4DD0E1', stopped: '#FF8FC0', setup: '#C4A3FF', maintenance: '#FFA060', offline: '#B8B8B8' },
  statusSoft: { ok: '#14301C', warning: '#3A2E05', error: '#3D1513', info: '#112B45', neutral: '#333333' },
};

export const FALLBACK_CHART_THEME: ChartTheme = LIGHT;

let cacheKey = '';
let cacheVal: ChartTheme = LIGHT;

/** Reads the tokens from `el` (or the document root). Cheap; memoised on the token values that change with mode/variant. */
export function resolveChartTheme(el?: Element | null): ChartTheme {
  try {
    const target = el || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!target || typeof getComputedStyle === 'undefined') return LIGHT;
    const cs = getComputedStyle(target);
    const v = (name: string) => cs.getPropertyValue(name).trim();
    const key = [v('--mes-chart-surface'), v('--mes-chart-1'), v('--mes-primary'), v('--mes-font'), v('--mes-chart-grid')].join('|');
    if (key === cacheKey) return cacheVal;
    const hasTokens = !!v('--mes-chart-1');
    let base = LIGHT;
    if (hasTokens) {
      const surface = v('--mes-chart-surface');
      const dark = isDarkColor(surface);
      base = { ...LIGHT, ...(dark ? DARK_OVERRIDES : {}) } as ChartTheme;
      const pick = (name: string, fb: string) => v(name) || fb;
      const series = Array.from({ length: 8 }, (_, i) => pick(`--mes-chart-${i + 1}`, base.series[i]));
      const seq = Array.from({ length: 7 }, (_, i) => pick(`--mes-seq-${i + 1}`, base.sequential[i]));
      const div = Array.from({ length: 7 }, (_, i) => pick(`--mes-div-${i + 1}`, base.diverging[i]));
      const st = (n: string, fb: string) => pick(`--mes-status-${n}-graphic`, fb);
      const soft = (n: string, fb: string) => pick(`--mes-status-${n}-soft`, fb);
      base = {
        ...base,
        font: pick('--mes-font', base.font), mono: pick('--mes-font-mono', base.mono),
        surface: pick('--mes-chart-surface', base.surface), grid: pick('--mes-chart-grid', base.grid), axis: pick('--mes-chart-axis', base.axis), label: pick('--mes-chart-label', base.label),
        text: pick('--mes-text-primary', base.text), textSecondary: pick('--mes-text-secondary', base.textSecondary), divider: pick('--mes-divider', base.divider),
        focus: pick('--mes-focus', base.focus), primary: pick('--mes-primary', base.primary),
        series, sequential: seq, diverging: div,
        status: { ok: st('ok', base.status.ok), warning: st('warning', base.status.warning), error: st('error', base.status.error), info: st('info', base.status.info), neutral: st('neutral', base.status.neutral), idle: st('idle', base.status.idle), stopped: st('stopped', base.status.stopped), setup: st('setup', base.status.setup), maintenance: st('maintenance', base.status.maintenance), offline: st('offline', base.status.offline) },
        statusSoft: { ok: soft('ok', base.statusSoft.ok), warning: soft('warning', base.statusSoft.warning), error: soft('error', base.statusSoft.error), info: soft('info', base.statusSoft.info), neutral: soft('neutral', base.statusSoft.neutral) },
      };
    } else {
      // No tokens: infer light/dark from the page so charts stay legible on a dark host.
      const bg = cs.backgroundColor;
      if (isDarkColor(bg)) base = { ...LIGHT, ...DARK_OVERRIDES } as ChartTheme;
    }
    cacheKey = key;
    cacheVal = base;
    return base;
  } catch {
    return LIGHT;
  }
}

function isDarkColor(c: string): boolean {
  const m = /^#([0-9a-f]{6})/i.exec(c.trim());
  let r = 255, g = 255, b = 255;
  if (m) { const n = parseInt(m[1], 16); r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255; }
  else { const p = /rgba?\(([^)]+)\)/.exec(c); if (p) { const a = p[1].split(/[ ,]+/).map(Number); if (a.length >= 3 && !(a.length > 3 && a[3] === 0)) { r = a[0]; g = a[1]; b = a[2]; } } }
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** WCAG contrast ratio of two colours (hex or rgb()). */
export function contrastRatio(a: string, b: string): number {
  const lum = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); let r = 0, g = 0, bl = 0; if (m) { const n = parseInt(m[1], 16); r = (n >> 16) & 255; g = (n >> 8) & 255; bl = n & 255; } else { const p = /rgba?\(([^)]+)\)/.exec(c); if (p) { const v = p[1].split(/[ ,]+/).map(Number); r = v[0]; g = v[1]; bl = v[2]; } } return relativeLuminance(r, g, bl); };
  return contrastOfLuminance(lum(a), lum(b));
}

/**
 * A readable version of `color` for TEXT drawn on `bg` (default: the chart surface): nudges the colour toward the theme text colour
 * until it reaches `min` contrast (4.5:1). Series colours are tuned for marks (3:1), so any label coloured by a series must go through this.
 */
export function readableColor(t: ChartTheme, color: string, bg: string = t.surface, min = 4.5): string {
  if (contrastRatio(color, bg) >= min) return color;
  const hex = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const a = hex(color), b = hex(t.text);
  if (!a || !b) return t.text;
  for (let k = 1; k <= 20; k++) {
    const f = k / 20;
    const c = '#' + a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, '0')).join('');
    if (contrastRatio(c, bg) >= min) return c;
  }
  return t.text;
}

/** Colour for series i (wraps), honouring an explicit override. */
export const seriesColor = (t: ChartTheme, i: number, override?: string) => override || t.series[i % t.series.length];
