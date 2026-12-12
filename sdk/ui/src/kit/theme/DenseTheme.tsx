/* COPY of apps/qms-compliance/_shared/DenseTheme.tsx (itself a generated copy of the monorepo canonical screens/_shared/theme/DenseThemeP.tsx). Do not edit here: add behavior in kitTheme.tsx; re-copy when the canonical theme changes.
 * Byte-identical (below this header) to the /DenseTheme.tsx most mesIsa95 screens deploy (2026-11-28 snapshot, 39 screens), except the lines marked
 * `shared-ui:`: the MesThemeOptions that make the other deployed variants of the P theme reachable (theme/MIGRATING.md). Without options the output is unchanged. */
/* GENERATED COPY of screens/_shared/theme/DenseThemeP.tsx -- the canonical P theme of the MES UI standard (colorSourceRecipe.mjs --to-p) */
/* CANONICAL P THEME for the MES UI standard sweep (Craig 2026-10-14: visual-refresh waves 3-5 folded in). Copied unchanged from
 * feature/visual-refresh-wave2 (85d09e930) screens/_shared/theme/DenseTheme.tsx (blob 0166afeceb7af18a85d6116f5ebfa6eacb640027): tokens with the 1.1.3 font stack.
 * colorSourceRecipe.mjs --to-p writes it as a screen's DenseTheme.tsx; the colour source comes in through ColorSourceTheme.tsx.
 * TWO CHANGES against that blob, both touch density only: a clickable chip is 48 px tall (was 36), a button at least 48 px wide (was minWidth 0).
 * THIRD (E 2026-10-15, Craig's multi-chip rule, every density): the components go through withMultiChip() (./multiChip.ts): a multi-select chip
 * field wraps its chips inside and grows in height from the single-line control height; it never overflows over its neighbours. */
/* Canonical MES theme (ISA-95 visual refresh, variant P only; platform palette, Roboto, 14px table / 16px body). Same exports as the old dense theme.
 * Source: tokens/tokens.json (md5 64d8bd9ab1f076425623c874eeb5ad80) -> tokens/build.mjs --only=P.
 *
 * What changed against the current DenseTheme:
 *  - The theme is BUILT FROM TOKENS (palette, layered surfaces, status, chart, typography, shape, elevation, density) instead of
 *    patching the host theme: the screens look the same in every tenant and every host (clean slate; only direction and breakpoints
 *    are read from the host theme, plus palette.mode: light or dark).
 *  - Two variants live in this file: P (platform, refined: DEFAULT) and B (brand-aligned). The variant is chosen by
 *    window.__MES_VARIANT__ ('P' | 'B'), or ?mesVariant=B in the URL, or the `variant` prop; default 'P'.
 *  - Same exports as before (DENSE_OVERRIDES, contrastOnWhite, readablePrimary, deepen, denseTheme, DenseTheme (named and default),
 *    ToggleButtonGroup) so sync.mjs and the default-import call sites keep working. NEW exports:
 *    MES_TOKENS, resolveVariant, mesCssVars, useMes, statusStyle, MesGlobalStyles.
 *  - Density: <DenseTheme density="compact"|"comfortable"|"touch"> (default compact, 30px rows, 32px controls). Touch screens that
 *    were excluded from DenseTheme can now opt in with density="touch" (56px controls, 48px minimum targets).
 *  - Every colour pair used by the theme is proven by tokens/check-contrast.mjs (0 required failures).
 */
import { relativeLuminance } from '../colorMath';
import { Children, cloneElement, isValidElement, useMemo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import MuiToggleButtonGroup from '@mui/material@5.18.0/ToggleButtonGroup';
import type { ToggleButtonGroupProps } from '@mui/material@5.18.0/ToggleButtonGroup';
import GlobalStyles from '@mui/material@5.18.0/GlobalStyles';
import { alpha, createTheme, ThemeProvider, useTheme } from '@mui/material@5.18.0/styles';
import type { Theme, ThemeOptions } from '@mui/material@5.18.0/styles';
import { withMultiChip } from './multiChip';

/* ======================================================================== tokens (generated from tokens.json) */
// BEGIN GENERATED TOKENS
export const MES_TOKENS: any = { "$schema": "ISA-95 MES visual refresh tokens v1 (see CHANGELOG.md). Single source of truth: tokens.css, theme.refresh.tsx, CONTRAST-TABLE.md are generated from this file; check-contrast.mjs proves every ratio.", "version": "1.0.0", "variants": { "P": { "name": "Platform, refined (recommended default)", "source": "fuuz-design --fp-* platform tokens: amber + charcoal; fixes washed-out text, flat surface layering, weak borders", "typography": { "fontFamily": "Roboto, 'Helvetica Neue', Helvetica, Arial, -apple-system, 'Segoe UI', system-ui, sans-serif", "monoFamily": "'Roboto Mono', ui-monospace, Menlo, Consolas, monospace", "weights": { "light": 300, "regular": 400, "medium": 500, "semibold": 600 }, "numerals": "tabular-nums lining-nums", "scale": { "pageTitle": { "size": 28, "weight": 400, "lineHeight": 36, "letterSpacing": "0", "min": 24 }, "sectionTitle": { "size": 18, "weight": 500, "lineHeight": 26, "letterSpacing": "0", "min": 16 }, "body": { "size": 16, "weight": 400, "lineHeight": 24, "letterSpacing": "0", "min": 14 }, "supporting": { "size": 14, "weight": 400, "lineHeight": 20, "letterSpacing": "0.01em", "min": 13 }, "table": { "size": 14, "weight": 400, "lineHeight": 20, "letterSpacing": "0", "min": 13 }, "tableHead": { "size": 12, "weight": 600, "lineHeight": 16, "letterSpacing": "0.04em", "textTransform": "uppercase", "min": 12 }, "caption": { "size": 12, "weight": 400, "lineHeight": 16, "letterSpacing": "0.02em", "min": 12 }, "button": { "size": 14, "weight": 500, "lineHeight": 20, "letterSpacing": "0.02em", "min": 14 }, "buttonTouch": { "size": 18, "weight": 500, "lineHeight": 24, "letterSpacing": "0.02em", "min": 16 }, "kpiSm": { "size": 24, "weight": 500, "lineHeight": 28, "letterSpacing": "-0.01em", "min": 20 }, "kpiMd": { "size": 36, "weight": 500, "lineHeight": 40, "letterSpacing": "-0.01em", "min": 28 }, "kpiLg": { "size": 56, "weight": 500, "lineHeight": 60, "letterSpacing": "-0.02em", "min": 40 }, "kpiHmi": { "size": 96, "weight": 500, "lineHeight": 100, "letterSpacing": "-0.02em", "min": 64 } } }, "shape": { "radius": { "control": 4, "chip": 4, "card": 6, "dialog": 8, "pill": 999 } }, "spacing": { "base": 4, "scale": [ 0, 4, 8, 12, 16, 24, 32, 48, 64 ] }, "density": { "compact": { "rowHeight": 30, "controlHeight": 32, "inputPadY": 6, "cellPadX": 10, "minTarget": 24, "use": "dense tables, desktop supervisors (28-32px rows)" }, "comfortable": { "rowHeight": 40, "controlHeight": 40, "inputPadY": 9, "cellPadX": 12, "minTarget": 32, "use": "default forms and detail screens" }, "touch": { "rowHeight": 56, "controlHeight": 56, "inputPadY": 16, "cellPadX": 16, "minTarget": 48, "use": "HMI / tablet / floor: targets >=48, primary workflow controls 56" } }, "themes": { "light": { "palette": { "primary": { "main": "#FF9804", "dark": "#8A5600", "light": "#FFC266", "ink": "#1F1F1F", "text": "#633E00", "hover": "#E88800", "graphic": "#AD690B" }, "secondary": { "main": "#2B2B2B", "dark": "#141414", "light": "#5E5E5E", "ink": "#FFFFFF" }, "background": { "page": "#E4E4E4", "card": "#FFFFFF", "raised": "#FFFFFF", "tableHeader": "#D9D9D9", "rowAlt": "#EDEDED", "hover": "#FFEBC2", "selected": "#FFD98F", "scrim": "rgba(20,20,20,0.60)" }, "text": { "primary": "#141414", "secondary": "#3D3D3D", "disabled": "#5C5C5C", "onPrimary": "#1F1F1F", "link": "#084789" }, "divider": "#BDBDBD", "border": { "control": "#6B6B6B", "strong": "#8A8A8A" }, "focus": "#0B3D91", "indicator": "#8A5600", "status": { "ok": { "fg": "#096C2A", "bg": "#1B7A34", "border": "#2E8B47", "ink": "#FFFFFF", "soft": "#DDF3E3", "graphic": "#188B3F" }, "warning": { "fg": "#914A03", "bg": "#FFC20E", "border": "#A87400", "ink": "#1F1F1F", "soft": "#FFF1C2", "graphic": "#A8690B" }, "error": { "fg": "#BC1610", "bg": "#C62828", "border": "#C62828", "ink": "#FFFFFF", "soft": "#FBE3E1", "graphic": "#D92C26" }, "info": { "fg": "#105BB7", "bg": "#1565C0", "border": "#1565C0", "ink": "#FFFFFF", "soft": "#E1EEFB", "graphic": "#2677D9" }, "neutral": { "fg": "#4A4A4A", "bg": "#5E5E5E", "border": "#767676", "ink": "#FFFFFF", "soft": "#E9E9E9", "graphic": "#4A4A4A" }, "idle": { "fg": "#0A6871", "bg": "#00778A", "border": "#00778A", "ink": "#FFFFFF", "soft": "#D9F1F4", "graphic": "#1B8598" }, "stopped": { "fg": "#B71063", "bg": "#AD1457", "border": "#AD1457", "ink": "#FFFFFF", "soft": "#FBE0EC", "graphic": "#D92680" }, "setup": { "fg": "#6A14EB", "bg": "#6A3FB5", "border": "#6A3FB5", "ink": "#FFFFFF", "soft": "#ECE3FA", "graphic": "#6E26D9" }, "maintenance": { "fg": "#A03E0E", "bg": "#B54700", "border": "#B54700", "ink": "#FFFFFF", "soft": "#FCE5D6", "graphic": "#C35822" }, "offline": { "fg": "#2B2B2B", "bg": "#2B2B2B", "border": "#6B6B6B", "ink": "#FFFFFF", "soft": "#E4E4E4", "graphic": "#2B2B2B" } }, "chart": { "surface": "#FFFFFF", "grid": "#D0D0D0", "axis": "#6B6B6B", "label": "#424242", "series": [ "#0072B2", "#CC7824", "#056130", "#B264F7", "#F20D80", "#6F5A06", "#089B96", "#595959" ], "seriesDash": [ "solid", "6 3", "2 3", "10 3 2 3", "solid", "6 3", "2 3", "10 3 2 3" ], "seriesMarker": [ "circle", "square", "triangle", "diamond", "cross", "circle-hollow", "square-hollow", "triangle-down" ], "sequential": [ "#E8F1FA", "#C4DDF2", "#9CC6E8", "#74B0DD", "#4A93CF", "#1F63A3", "#0A3F7A" ], "diverging": [ "#8A4100", "#D07A2A", "#EDB77E", "#F1F1F1", "#8DB6DD", "#2F72B0", "#0A4C8C" ] } }, "elevation": { "0": { "shadow": "none", "surface": "page", "border": "none" }, "1": { "shadow": "0 1px 2px rgba(0,0,0,0.16), 0 1px 3px rgba(0,0,0,0.12)", "surface": "card", "border": "1px solid #BDBDBD" }, "2": { "shadow": "0 3px 8px rgba(0,0,0,0.20), 0 1px 3px rgba(0,0,0,0.14)", "surface": "raised", "border": "1px solid #8A8A8A" }, "3": { "shadow": "0 12px 32px rgba(0,0,0,0.30), 0 4px 10px rgba(0,0,0,0.18)", "surface": "raised", "border": "1px solid #8A8A8A" } } }, "dark": { "palette": { "primary": { "main": "#FF9804", "dark": "#CC7A00", "light": "#FFB74D", "ink": "#1A1A1A", "text": "#FFB02E", "hover": "#FFAB33", "graphic": "#FF9804" }, "secondary": { "main": "#D6D6D6", "dark": "#B8B8B8", "light": "#EDEDED", "ink": "#141414" }, "background": { "page": "#101010", "card": "#222222", "raised": "#303030", "tableHeader": "#3A3A3A", "rowAlt": "#2D2D2D", "hover": "#3D3426", "selected": "#45330F", "scrim": "rgba(0,0,0,0.72)" }, "text": { "primary": "#F5F5F5", "secondary": "#D2D2D2", "disabled": "#ABABAB", "onPrimary": "#1A1A1A", "link": "#7CB8FF" }, "divider": "#4A4A4A", "border": { "control": "#8C8C8C", "strong": "#A8A8A8" }, "focus": "#8CC8FF", "indicator": "#FFB02E", "status": { "ok": { "fg": "#5ED67C", "bg": "#4CC96C", "border": "#3FAF5C", "ink": "#101010", "soft": "#14301C", "graphic": "#5ED67C" }, "warning": { "fg": "#FFD04D", "bg": "#FFC20E", "border": "#D9A400", "ink": "#1A1A1A", "soft": "#3A2E05", "graphic": "#FFD04D" }, "error": { "fg": "#FF9890", "bg": "#FF6659", "border": "#E5584D", "ink": "#1A1A1A", "soft": "#3D1513", "graphic": "#FF9890" }, "info": { "fg": "#7FBFFF", "bg": "#5AA9F5", "border": "#4C98E0", "ink": "#101010", "soft": "#112B45", "graphic": "#7FBFFF" }, "neutral": { "fg": "#C9C9C9", "bg": "#A6A6A6", "border": "#8A8A8A", "ink": "#101010", "soft": "#333333", "graphic": "#C9C9C9" }, "idle": { "fg": "#4DD0E1", "bg": "#3CC4D6", "border": "#2FB0C2", "ink": "#101010", "soft": "#0F3238", "graphic": "#4DD0E1" }, "stopped": { "fg": "#FF8FC0", "bg": "#F06AA6", "border": "#E0589A", "ink": "#101010", "soft": "#3F1229", "graphic": "#FF8FC0" }, "setup": { "fg": "#C4A3FF", "bg": "#AD84F5", "border": "#9468E6", "ink": "#101010", "soft": "#2A1850", "graphic": "#C4A3FF" }, "maintenance": { "fg": "#FFA060", "bg": "#FF8A3D", "border": "#E8782E", "ink": "#101010", "soft": "#3A1D08", "graphic": "#FFA060" }, "offline": { "fg": "#B8B8B8", "bg": "#8A8A8A", "border": "#8A8A8A", "ink": "#101010", "soft": "#2D2D2D", "graphic": "#B8B8B8" } }, "chart": { "surface": "#222222", "grid": "#454545", "axis": "#9A9A9A", "label": "#C8C8C8", "series": [ "#56B4E9", "#CC7824", "#0CE471", "#A055F6", "#E40C4D", "#E4B90C", "#308191", "#B5B5B5" ], "seriesDash": [ "solid", "6 3", "2 3", "10 3 2 3", "solid", "6 3", "2 3", "10 3 2 3" ], "seriesMarker": [ "circle", "square", "triangle", "diamond", "cross", "circle-hollow", "square-hollow", "triangle-down" ], "sequential": [ "#14283D", "#1B4468", "#256394", "#3C8DCB", "#5AA3DE", "#8DC3F0", "#C4E1FA" ], "diverging": [ "#F0A55B", "#C9803C", "#8A5A2C", "#3A3A3A", "#2F6290", "#4C94D1", "#8EC4F2" ] } }, "elevation": { "0": { "shadow": "none", "surface": "page", "border": "none" }, "1": { "shadow": "none", "surface": "card", "border": "1px solid #4A4A4A" }, "2": { "shadow": "0 2px 6px rgba(0,0,0,0.5)", "surface": "raised", "border": "1px solid #5A5A5A" }, "3": { "shadow": "0 8px 24px rgba(0,0,0,0.6)", "surface": "tableHeader", "border": "1px solid #6A6A6A" } } } } } } };
// END GENERATED TOKENS

export type MesVariant = 'P' | 'B';
export type MesMode = 'light' | 'dark';
export type MesDensity = 'compact' | 'comfortable' | 'touch';
export type MesStatus = 'ok' | 'warning' | 'error' | 'info' | 'neutral' | 'idle' | 'stopped' | 'setup' | 'maintenance' | 'offline';

// BEGIN GENERATED CSSVARS
/** Flattens one variant + mode of the tokens into --mes-* CSS custom properties (same function drives tokens.css and the runtime <GlobalStyles>). */
export function mesCssVars(variant: any, mode: MesMode): Record<string, string> {
  const V = variant;
  const P = V.themes[mode].palette;
  const o: Record<string, string> = {};
  const kebab = (s: string) => s.replace(/([A-Z])/g, '-$1').toLowerCase();
  const put = (k: string, v: any) => { o['--mes-' + k] = String(v); };
  for (const [k, v] of (Object.entries as (o: any) => [string, any][])(P.primary)) put('primary' + (k === 'main' ? '' : '-' + k), v);
  for (const [k, v] of (Object.entries as (o: any) => [string, any][])(P.secondary)) put('secondary' + (k === 'main' ? '' : '-' + k), v);
  for (const [k, v] of (Object.entries as (o: any) => [string, any][])(P.background)) put('bg-' + kebab(k), v);
  for (const [k, v] of (Object.entries as (o: any) => [string, any][])(P.text)) put('text-' + kebab(k), v);
  put('divider', P.divider); put('border-control', P.border.control); put('border-strong', P.border.strong);
  put('focus', P.focus); put('indicator', P.indicator);
  for (const [n, st] of (Object.entries as (o: any) => [string, any][])(P.status)) for (const [k, v] of (Object.entries as (o: any) => [string, any][])(st)) put('status-' + n + '-' + k, v);
  put('chart-surface', P.chart.surface); put('chart-grid', P.chart.grid); put('chart-axis', P.chart.axis); put('chart-label', P.chart.label);
  P.chart.series.forEach((c: string, i: number) => put('chart-' + (i + 1), c));
  P.chart.sequential.forEach((c: string, i: number) => put('seq-' + (i + 1), c));
  P.chart.diverging.forEach((c: string, i: number) => put('div-' + (i + 1), c));
  for (const [lvl, e] of (Object.entries as (o: any) => [string, any][])(P ? V.themes[mode].elevation : {})) { put('elev-' + lvl + '-shadow', e.shadow); put('elev-' + lvl + '-border', e.border); put('elev-' + lvl + '-surface', 'var(--mes-bg-' + kebab(e.surface) + ')'); }
  const T = V.typography;
  put('font', T.fontFamily); put('font-mono', T.monoFamily); put('font-display', T.displayFamily || T.fontFamily); put('numerals', T.numerals);
  for (const [k, s] of (Object.entries as (o: any) => [string, any][])(T.scale)) { const n = kebab(k); put('fs-' + n, s.size + 'px'); put('fw-' + n, s.weight); put('lh-' + n, s.lineHeight + 'px'); put('ls-' + n, s.letterSpacing); }
  for (const [k, r] of (Object.entries as (o: any) => [string, any][])(V.shape.radius)) put('radius-' + k, r + 'px');
  V.spacing.scale.forEach((s: number) => put('space-' + s, s + 'px'));
  for (const [k, d] of (Object.entries as (o: any) => [string, any][])(V.density)) { put('row-' + k, d.rowHeight + 'px'); put('control-' + k, d.controlHeight + 'px'); put('target-' + k, d.minTarget + 'px'); }
  return o;
}
// END GENERATED CSSVARS

/** 'P' unless window.__MES_VARIANT__ or ?mesVariant= says 'B'. Never throws (sandbox iframes may block location access). */
export function resolveVariant(): MesVariant {
  try {
    const g: any = globalThis as any;
    const w = g.__MES_VARIANT__;
    if (MES_TOKENS.variants[w]) return w;
    const q = new URLSearchParams(g.location?.search || '').get('mesVariant');
    if (q && MES_TOKENS.variants[q]) return q as MesVariant;
  } catch { /* fall through */ }
  return (MES_TOKENS.variants.P ? 'P' : 'B') as MesVariant;
}

/* ======================================================================== colour helpers (kept: legacy exports) */
const MIN_CONTRAST = 4.6;
const hexRgb = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number];
  const r = /^rgba?\(([^)]+)\)$/i.exec(c.trim());
  if (r) { const p = r[1].split(',').map((x) => parseFloat(x)); return [p[0], p[1], p[2]]; }
  return null;
};
const lum = ([r, g, b]: [number, number, number]) => relativeLuminance(r, g, b);
/** Contrast of a colour against the platform's greyest light card (kept for old callers). */
export const contrastOnWhite = (c: string): number => {
  const rgb = hexRgb(c);
  return rgb ? (lum([244, 244, 244]) + 0.05) / (lum(rgb) + 0.05) : 21;
};
/** Darkens a colour in equal steps until it reads 4.6:1 on white. Legacy helper: the token theme no longer needs it. */
export function readablePrimary(color: string): string {
  const rgb = hexRgb(color);
  if (!rgb || contrastOnWhite(color) >= MIN_CONTRAST) return color;
  let cur = rgb;
  for (let i = 0; i < 40 && contrastOnWhite(`rgb(${cur.join(',')})`) < MIN_CONTRAST; i++) cur = cur.map((v) => Math.max(0, Math.round(v * 0.97))) as [number, number, number];
  return '#' + cur.map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function deepen(color: string, factor = 0.88): string {
  const rgb = hexRgb(color);
  if (!rgb) return color;
  return '#' + rgb.map((v) => Math.max(0, Math.round(v * factor)).toString(16).padStart(2, '0')).join('');
}
const ratio = (a: string, b: string): number => {
  const x = hexRgb(a), y = hexRgb(b);
  if (!x || !y) return 1;
  const p = lum(x), q = lum(y);
  return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
};
/** Whichever of white / near-black reads better on a fill (used to derive MUI contrastText for the status palette). */
const bestInk = (fill: string, dark: string, light = '#FFFFFF') => (ratio(fill, light) >= ratio(fill, dark) ? light : dark);

/* ======================================================================== theme */
const STATUS_OF_MUI: Record<string, MesStatus> = { success: 'ok', warning: 'warning', error: 'error', info: 'info', default: 'neutral', primary: 'info', secondary: 'neutral' };

/** Look up a status (ok, warning, error, info, neutral, idle, stopped, setup, maintenance, offline) in the active theme: { fg, bg, border, ink, soft }. */
export function statusStyle(theme: Theme, name: MesStatus) {
  const m = (theme as any).mes;
  return (m?.status?.[name] || m?.status?.neutral) as { fg: string; bg: string; border: string; ink: string; soft: string };
}
/** The tokens behind the active theme: { variant, mode, density, palette, typography, shape, elevation, density }. */
export function useMes() {
  return (useTheme() as any).mes as { variant: MesVariant; mode: MesMode; densityName: MesDensity; palette: any; status: any; chart: any; typography: any; shape: any; elevation: any; density: any; spacing: any };
}

function font(t: any, k: string, family?: boolean) {
  const s = t.scale[k];
  const fam = s.family === 'display' && t.displayFamily ? t.displayFamily : t.fontFamily;
  return { fontFamily: fam, fontSize: s.size, fontWeight: s.weight, lineHeight: `${s.lineHeight}px`, letterSpacing: s.letterSpacing, ...(s.textTransform ? { textTransform: s.textTransform } : {}) };
}

/** shared-ui: the deployed variants of the P theme, as options. Every default reproduces the theme above unchanged.
 *  - multiChip (default true): false = the components are NOT wrapped by withMultiChip() (the /DenseTheme.tsx the CMMS, Andon, Work Center Board,
 *    Notification Channels, Receiving Control Panel and Strategy Designer screens deploy).
 *  - inputFocus (default 'border'): 'halo' = a focused outlined input also gets a 2px translucent outline and keeps the global focus ring on its
 *    <input> (the coil module's coil/MesTheme.tsx and Strategy Designer's guided/DenseTheme.tsx).
 *  - touchChipDelete (default true since 2026-11-28; was false): in touch density a deletable chip is a 48px target too and its delete icon gets a
 *    48px hit area (Role Manager's rm/DenseTheme.tsx). MUI passes `onDelete` to the style callback as a boolean, so the old rule never saw it and
 *    deletable chips stayed small on touch screens. false = the old look (every other deployed MES DenseTheme). Compact / standard: no change. */
export interface MesThemeOptions { multiChip?: boolean; inputFocus?: 'border' | 'halo'; touchChipDelete?: boolean }

export function buildMesTheme(variantKey: MesVariant, mode: MesMode, densityName: MesDensity = 'compact', outer?: Theme, opts: MesThemeOptions = {}): Theme {
  const multi = opts.multiChip !== false, halo = opts.inputFocus === 'halo', chipDel = opts.touchChipDelete !== false; /* shared-ui: options */
  const V = MES_TOKENS.variants[variantKey];
  const P = V.themes[mode].palette;
  const B = P.background;
  const T = V.typography;
  const R = V.shape.radius;
  const D = V.density[densityName];
  const comfy = V.density.comfortable;
  const touch = V.density.touch;
  const E = V.themes[mode].elevation;
  const dark = mode === 'dark';
  const shadowOf = (lvl: string) => (E[lvl].shadow === 'none' ? 'none' : E[lvl].shadow);
  const surfaceOf = (lvl: string) => B[E[lvl].surface];
  const statusMain = (n: MesStatus) => {
    const s = P.status[n];
    return { main: s.fg, light: s.soft, dark: s.border, contrastText: bestInk(s.fg, mode === 'light' ? '#1F1F1F' : '#101010'), graphic: s.graphic };
  };
  const inputH = D.controlHeight;
  const cellPadY = Math.max(2, Math.floor((D.rowHeight - 20 - 1) / 2));
  const ring = { outline: `3px solid ${P.focus}`, outlineOffset: 2 };
  const touchish = densityName === 'touch';
  const G = P.primary.graphic as string; /* graphic-safe accent: >= 3:1 against every surface. primary.main stays the FILL colour of buttons. */
  const onG = bestInk(G, mode === 'light' ? '#1F1F1F' : '#101010');
  const stepFill = dark ? G : (P.primary.dark as string);
  const onStep = bestInk(stepFill, mode === 'light' ? '#1F1F1F' : '#101010');
  const bodyFont = font(T, touchish ? 'body' : 'supporting');

  const options: ThemeOptions = {
    direction: outer?.direction,
    breakpoints: outer?.breakpoints ? { values: outer.breakpoints.values } : undefined,
    palette: {
      mode,
      primary: { main: P.primary.main, light: P.primary.light, dark: P.primary.hover, contrastText: P.primary.ink, graphic: P.primary.graphic },
      secondary: { main: P.secondary.main, light: P.secondary.light, dark: P.secondary.dark, contrastText: P.secondary.ink },
      success: statusMain('ok'),
      warning: statusMain('warning'),
      error: statusMain('error'),
      info: statusMain('info'),
      background: { default: B.page, paper: B.card },
      text: { primary: P.text.primary, secondary: P.text.secondary, disabled: P.text.disabled },
      divider: P.divider,
      action: { active: P.text.secondary, hover: alpha(P.text.primary, 0.06), selected: B.selected, disabled: P.text.disabled, disabledBackground: alpha(P.text.primary, dark ? 0.16 : 0.1), focus: alpha(P.text.primary, 0.12), hoverOpacity: 0.06 },
      contrastThreshold: 4.5,
    } as any,
    shape: { borderRadius: R.control },
    typography: {
      fontFamily: T.fontFamily,
      fontSize: 14,
      htmlFontSize: 16,
      fontWeightLight: T.weights.light, fontWeightRegular: T.weights.regular, fontWeightMedium: T.weights.medium, fontWeightBold: T.weights.semibold,
      /* MUI variant map, matched to how the screens really use them (grep of variant= over every screen src folder and the coil module):
       * caption 796, body2 548, subtitle2 160, h6 55, overline 47, h5 40, subtitle1 28, body1 19, h4 13, h3 9, h2 1.
       * h4 = page title (UX standard 28px); h5 = KPI numerals and card titles (24px; screens add their own fontWeight, 700 on workCenterBoard);
       * h6 = section titles (20px). h1-h3 are larger display steps nobody uses much. Table text is 14px (body2); body1 16px is for prose and forms. */
      h1: { ...font(T, 'pageTitle'), fontSize: 36, lineHeight: '44px' },
      h2: { ...font(T, 'pageTitle'), fontSize: 32, lineHeight: '40px' },
      h3: { ...font(T, 'pageTitle'), fontSize: 28, lineHeight: '36px', fontWeight: T.weights.medium },
      h4: font(T, 'pageTitle'),
      h5: { ...font(T, 'kpiSm'), fontWeight: T.weights.medium },
      h6: { ...font(T, 'sectionTitle'), fontSize: 20, lineHeight: '26px' },
      subtitle1: { ...font(T, 'body'), fontWeight: T.weights.medium },
      subtitle2: { ...font(T, 'supporting'), fontWeight: T.weights.medium },
      body1: font(T, 'body'),
      body2: font(T, 'supporting'),
      caption: font(T, 'caption'),
      overline: font(T, 'tableHead'),
      button: { ...font(T, 'button'), textTransform: 'none' },
      kpiSm: font(T, 'kpiSm'), kpiMd: font(T, 'kpiMd'), kpiLg: font(T, 'kpiLg'), kpiHmi: font(T, 'kpiHmi'),
    } as any,
    components: (multi ? withMultiChip : (c: any, _o?: any) => c)({ /* shared-ui: multiChip option */
      MuiCssBaseline: { styleOverrides: { body: { backgroundColor: B.page, color: P.text.primary, fontVariantNumeric: 'tabular-nums lining-nums' } } },
      /* ---- surfaces */
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: ({ ownerState }: any) => {
            const el = ownerState?.elevation ?? 0;
            const lvl = ownerState?.variant === 'outlined' ? '1' : el === 0 ? '1' : el <= 2 ? '1' : el <= 8 ? '2' : '3';
            return { backgroundImage: 'none', backgroundColor: surfaceOf(lvl), color: P.text.primary, boxShadow: shadowOf(lvl), border: E[lvl].border === 'none' ? undefined : E[lvl].border };
          },
          rounded: { borderRadius: R.card },
        },
      },
      MuiCard: { styleOverrides: { root: { borderRadius: R.card, backgroundColor: B.card, boxShadow: shadowOf('1'), border: E['1'].border } } },
      MuiCardHeader: { styleOverrides: { root: { padding: '12px 16px' }, title: font(T, 'sectionTitle'), subheader: { ...font(T, 'supporting'), color: P.text.secondary } } },
      MuiCardContent: { styleOverrides: { root: { padding: 16, '&:last-child': { paddingBottom: 16 } } } },
      MuiDialog: { styleOverrides: { paper: { backgroundColor: B.raised, border: E['3'].border, borderRadius: R.dialog, boxShadow: shadowOf('3') } } },
      MuiDialogTitle: { styleOverrides: { root: { ...font(T, 'sectionTitle'), padding: '16px 24px 8px' } } },
      MuiBackdrop: { styleOverrides: { root: { backgroundColor: B.scrim } } },
      MuiPopover: { styleOverrides: { paper: { backgroundColor: B.raised, border: E['2'].border, boxShadow: shadowOf('2') } } },
      MuiMenu: { styleOverrides: { list: { paddingTop: 2, paddingBottom: 2 }, paper: { backgroundColor: B.raised, border: E['2'].border, boxShadow: shadowOf('2') } } },
      MuiMenuItem: { styleOverrides: { root: { minHeight: Math.max(D.rowHeight, 30), ...font(T, touchish ? 'body' : 'supporting'), '&:hover': { backgroundColor: B.hover }, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: B.selected, boxShadow: `inset 3px 0 0 ${P.indicator}` }, '&.Mui-focusVisible': { ...ring, outlineOffset: -3 } } } },
      MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: P.text.primary, color: B.card, ...font(T, 'supporting'), fontSize: 13, lineHeight: '18px', padding: '6px 10px', borderRadius: R.control }, arrow: { color: P.text.primary } } },
      MuiDivider: { styleOverrides: { root: { borderColor: P.divider } } },
      /* ---- buttons */
      MuiButtonBase: { styleOverrides: { root: { '&.Mui-focusVisible': ring } } },
      MuiButton: {
        defaultProps: { size: touchish ? 'large' : 'small', disableElevation: true },
        styleOverrides: {
          root: { borderRadius: R.control, textTransform: 'none', minWidth: touchish ? D.minTarget : 0, /* touch: a button is at least one target wide (E 2026-10-15) */ ...font(T, 'button'), '&.Mui-focusVisible': ring },
          sizeSmall: { minHeight: D.controlHeight, padding: `0 ${D.cellPadX}px` },
          sizeMedium: { minHeight: comfy.controlHeight, padding: `0 ${comfy.cellPadX + 4}px` },
          sizeLarge: { minHeight: touch.controlHeight, padding: `0 ${touch.cellPadX + 8}px`, ...font(T, 'buttonTouch') },
          containedPrimary: { backgroundColor: P.primary.main, color: P.primary.ink, border: `1px solid ${dark ? P.primary.light : P.primary.dark}`, '&:hover': { backgroundColor: P.primary.hover } },
          containedSecondary: { backgroundColor: P.secondary.main, color: P.secondary.ink, border: `1px solid ${P.border.strong}`, '&:hover': { backgroundColor: P.secondary.dark } },
          outlined: { borderColor: P.border.control, color: P.text.primary, '&:hover': { borderColor: P.text.primary, backgroundColor: B.hover } },
          outlinedPrimary: { borderColor: P.border.control, color: P.primary.text },
          textPrimary: { color: P.primary.text, '&:hover': { backgroundColor: B.hover } },
          text: { color: P.text.primary },
          /* the generic text / outlined colour rules above must not flatten the semantic colours (Delete = color="error") */
          ...Object.fromEntries((['error', 'warning', 'success', 'info'] as const).flatMap((c) => { const st = P.status[({ success: 'ok' } as any)[c] || c]; return [['text' + c[0].toUpperCase() + c.slice(1), { color: st.fg, '&:hover': { backgroundColor: B.hover } }], ['outlined' + c[0].toUpperCase() + c.slice(1), { color: st.fg, borderColor: st.border, '&:hover': { borderColor: st.fg, backgroundColor: B.hover } }]]; })),
          '&.Mui-disabled': { color: P.text.disabled },
        } as any,
      },
      MuiButtonGroup: { defaultProps: { size: touchish ? 'large' : 'small', disableElevation: true } },
      MuiIconButton: { defaultProps: { size: touchish ? 'large' : 'small' }, styleOverrides: { root: { color: P.text.secondary, '&:hover': { backgroundColor: B.hover, color: P.text.primary }, '&.Mui-focusVisible': ring }, sizeSmall: { width: Math.max(D.controlHeight, 28), height: Math.max(D.controlHeight, 28) }, sizeLarge: { width: touch.minTarget + 8, height: touch.minTarget + 8 } } },
      MuiToggleButton: {
        defaultProps: { size: touchish ? 'large' : 'small' },
        styleOverrides: { root: { ...font(T, 'button'), textTransform: 'none', color: P.text.secondary, borderColor: P.border.control, '&:hover': { backgroundColor: B.hover }, '&.Mui-selected, &.Mui-selected:hover': { color: P.text.primary, backgroundColor: B.selected, fontWeight: T.weights.semibold, boxShadow: `inset 0 -3px 0 ${P.indicator}` }, '&.Mui-focusVisible': ring }, sizeSmall: { minHeight: D.controlHeight }, sizeLarge: { minHeight: touch.controlHeight } },
      },
      MuiToggleButtonGroup: { defaultProps: { size: touchish ? 'large' : 'small' } },
      MuiTabs: { styleOverrides: { root: { minHeight: comfy.controlHeight }, indicator: { height: 3, backgroundColor: G } } },
      MuiCircularProgress: { styleOverrides: { colorPrimary: { color: G } } },
      /* the step NUMBER is 12px bold text on the active/completed circle: it needs 4.5:1, which the graphic amber in light mode (#AD690B, white 4.37:1) cannot give; light mode uses primary.dark (#8A5600: white 6.16:1, 4.8:1 against the page) and dark mode keeps the graphic amber (ink on it 8.8:1). */
      MuiStepIcon: { styleOverrides: { root: { color: P.border.control, '&.Mui-active, &.Mui-completed': { color: stepFill }, '& .MuiStepIcon-text': { fill: onStep, fontWeight: T.weights.medium } } } },
      MuiStepConnector: { styleOverrides: { line: { borderColor: P.border.control } } },
      MuiSlider: { styleOverrides: { root: { color: G }, rail: { backgroundColor: P.border.control, opacity: 1 }, track: { backgroundColor: G, borderColor: G }, thumb: { backgroundColor: G, border: `2px solid ${B.card}`, '&.Mui-focusVisible': ring } } },
      MuiTab: { styleOverrides: { root: { ...font(T, 'button'), textTransform: 'none', minHeight: touchish ? touch.controlHeight : comfy.controlHeight, color: P.text.secondary, '&.Mui-selected': { color: P.text.primary, fontWeight: T.weights.semibold }, '&:hover': { color: P.text.primary, backgroundColor: B.hover }, '&.Mui-focusVisible': { ...ring, outlineOffset: -3 } } } },
      /* ---- inputs */
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiFormControl: { defaultProps: { size: 'small' } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { ...font(T, touchish ? 'body' : 'supporting'), fontSize: touchish ? 18 : 14, borderRadius: R.control, backgroundColor: B.card, minHeight: inputH, '& .MuiOutlinedInput-notchedOutline': { borderColor: P.border.control }, '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: P.text.primary }, '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: P.focus, borderWidth: 2 }, ...(halo ? { '&.Mui-focused': { outline: `2px solid ${alpha(P.focus, 0.35)}`, outlineOffset: 1 } } : {}), /* shared-ui: inputFocus 'halo' */ '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: P.status.error.border, borderWidth: 2 }, '&.Mui-disabled': { backgroundColor: alpha(P.text.primary, 0.05) } },
          input: { paddingTop: D.inputPadY, paddingBottom: D.inputPadY, ...(halo ? {} : { '&:focus-visible': { outline: 'none' } }), '&::placeholder': { color: P.text.disabled, opacity: 1 } },
          multiline: { paddingTop: D.inputPadY, paddingBottom: D.inputPadY },
        },
      },
      MuiInputBase: { styleOverrides: { root: { fontSize: touchish ? 18 : 14 }, input: { '&::placeholder': { color: P.text.disabled, opacity: 1 } } } },
      MuiSelect: { styleOverrides: { select: { paddingTop: D.inputPadY, paddingBottom: D.inputPadY } } },
      MuiAutocomplete: { defaultProps: { size: 'small' }, styleOverrides: { listbox: { paddingTop: 2, paddingBottom: 2 }, option: { minHeight: Math.max(D.rowHeight, 30), ...font(T, touchish ? 'body' : 'supporting'), '&[aria-selected="true"]': { backgroundColor: B.selected }, '&.Mui-focused': { backgroundColor: B.hover } }, inputRoot: { paddingTop: '0px !important', paddingBottom: '0px !important' }, input: { paddingTop: `${D.inputPadY}px !important`, paddingBottom: `${D.inputPadY}px !important` } } },
      MuiInputLabel: { styleOverrides: { root: { fontSize: 14, color: P.text.secondary, '&.Mui-focused': { color: P.text.primary }, '&.Mui-error': { color: P.status.error.fg } }, shrink: { fontSize: 13 } } },
      MuiFormControlLabel: { styleOverrides: { label: font(T, touchish ? 'body' : 'supporting') } },
      MuiFormHelperText: { styleOverrides: { root: { ...font(T, 'caption'), color: P.text.secondary, '&.Mui-error': { color: P.status.error.fg } } } },
      MuiCheckbox: { defaultProps: { size: touchish ? 'medium' : 'small' }, styleOverrides: { root: { color: P.border.control, padding: touchish ? 12 : 6, '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: G }, '&.Mui-focusVisible': ring } } },
      MuiRadio: { defaultProps: { size: touchish ? 'medium' : 'small' }, styleOverrides: { root: { color: P.border.control, padding: touchish ? 12 : 6, '&.Mui-checked': { color: G }, '&.Mui-focusVisible': ring } } },
      MuiSwitch: { defaultProps: { size: touchish ? 'medium' : 'small' }, styleOverrides: { track: { backgroundColor: P.border.control, opacity: 1 }, switchBase: { '&.Mui-checked': { color: onG }, '&.Mui-checked + .MuiSwitch-track': { backgroundColor: G, opacity: 1 }, '&.Mui-focusVisible': ring } } },
      /* ---- tables */
      MuiTable: { defaultProps: { size: 'small' } },
      MuiTableCell: {
        styleOverrides: {
          root: { ...font(T, 'table'), color: P.text.primary, padding: `${cellPadY}px ${D.cellPadX}px`, borderBottom: `1px solid ${P.divider}`, fontVariantNumeric: 'tabular-nums lining-nums' },
          head: { ...font(T, 'tableHead'), backgroundColor: B.tableHeader, color: P.text.primary, borderBottom: `2px solid ${P.border.strong}`, whiteSpace: 'nowrap' },
          stickyHeader: { backgroundColor: B.tableHeader },
          sizeSmall: { padding: `${cellPadY}px ${D.cellPadX}px` },
        },
      },
      MuiTableBody: { styleOverrides: { root: { '& .MuiTableRow-root:nth-of-type(even)': { backgroundColor: B.rowAlt }, '& .MuiTableRow-root:hover': { backgroundColor: B.hover }, '& .MuiTableRow-root.Mui-selected, & .MuiTableRow-root.Mui-selected:hover': { backgroundColor: B.selected }, '& .MuiTableRow-root.Mui-selected > .MuiTableCell-root:first-of-type': { boxShadow: `inset 3px 0 0 ${P.indicator}` } } } },
      MuiTableRow: { styleOverrides: { root: { height: D.rowHeight, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: B.selected } } } },
      MuiTableSortLabel: { styleOverrides: { root: { color: P.text.primary, '&.Mui-active': { color: P.text.primary }, '&:hover': { color: P.text.primary } }, icon: { color: P.text.primary + ' !important' } } },
      MuiTablePagination: { styleOverrides: { root: { ...font(T, 'supporting') }, selectLabel: font(T, 'supporting'), displayedRows: font(T, 'supporting') } },
      /* ---- chips, alerts, progress */
      MuiChip: {
        styleOverrides: {
          root: ({ ownerState }: any) => {
            const st = P.status[STATUS_OF_MUI[ownerState?.color || 'default']] || P.status.neutral;
            const filled = ownerState?.variant === 'filled';
            const isPrimary = ownerState?.color === 'primary';
            /* MES UI standard (E 2026-10-15): in touch density a CLICKABLE chip is a target, so it gets the 48 px minimum (D.minTarget); a status-only chip keeps 36 px */
            const tappable = touchish && (ownerState?.clickable || typeof ownerState?.onClick === 'function' || (chipDel ? !!ownerState?.onDelete : typeof ownerState?.onDelete === 'function')); /* shared-ui: touchChipDelete */
            const base: any = { height: tappable ? Math.max(48, D.minTarget) : touchish ? 36 : 24, borderRadius: R.chip, ...font(T, 'caption'), fontWeight: T.weights.medium, '&.Mui-focusVisible': ring };
            if (isPrimary) return { ...base, ...(filled ? { backgroundColor: P.primary.main, color: P.primary.ink, border: `1px solid ${dark ? P.primary.light : P.primary.dark}` } : { borderColor: P.primary.text, color: P.primary.text }) };
            return { ...base, ...(filled ? (ownerState?.color === 'default' || !ownerState?.color ? { backgroundColor: B.tableHeader, color: P.text.primary, border: `1px solid ${P.border.control}` } : { backgroundColor: st.bg, color: st.ink, border: `1px solid ${st.border}` }) : { backgroundColor: st.soft, color: st.fg, borderColor: st.border }) };
          },
          label: { paddingLeft: 8, paddingRight: 8 },
          deleteIcon: chipDel ? ({ ownerState }: any) => ({ color: 'inherit', opacity: 0.8, ...(touchish ? { boxSizing: 'border-box', width: Math.max(48, D.minTarget), height: Math.max(48, D.minTarget), padding: (Math.max(48, D.minTarget) - (ownerState?.size === 'small' ? 16 : 22)) / 2, margin: '0 0 0 -8px' } : {}) }) : { color: 'inherit', opacity: 0.8 }, /* shared-ui: touchChipDelete */
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: ({ ownerState }: any) => { const st = P.status[STATUS_OF_MUI[ownerState?.severity || 'info']]; return { ...font(T, 'supporting'), backgroundColor: st.soft, color: P.text.primary, border: `1px solid ${st.border}`, borderLeft: `6px solid ${st.border}`, '& .MuiAlert-icon': { color: st.fg } }; },
          standardInfo: {}, standardError: {}, standardWarning: {}, standardSuccess: {},
        },
      },
      MuiLinearProgress: { styleOverrides: { root: { height: 6, borderRadius: 3 }, colorPrimary: { backgroundColor: P.divider }, barColorPrimary: { backgroundColor: G }, colorSecondary: { backgroundColor: P.divider } } },
      MuiLink: { defaultProps: { underline: 'always' }, styleOverrides: { root: { color: P.text.link, '&.Mui-focusVisible': ring } } },
      MuiListItemButton: { styleOverrides: { root: { '&:hover': { backgroundColor: B.hover }, '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: B.selected, boxShadow: `inset 3px 0 0 ${P.indicator}` }, '&.Mui-focusVisible': { ...ring, outlineOffset: -3 } } } },
      MuiAppBar: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundColor: dark ? B.raised : P.secondary.main, color: dark ? P.text.primary : P.secondary.ink, boxShadow: 'none', borderBottom: `1px solid ${P.border.strong}` } } },
    }, { minHeight: inputH, touch: touchish }) as any,
  };
  const theme: any = createTheme(options);
  theme.mes = { variant: variantKey, mode, densityName, palette: P, status: P.status, chart: P.chart, typography: T, shape: V.shape, elevation: E, density: V.density, spacing: V.spacing };
  return theme as Theme;
}

/* ======================================================================== legacy-shaped exports */
/** Kept for sync.mjs / old imports: the density-only overrides of the previous DenseTheme, now sourced from the active density tokens (compact). */
export const DENSE_OVERRIDES: ThemeOptions = (() => {
  const t = buildMesTheme('P', 'light', 'compact') as any;
  return { components: t.components } as ThemeOptions;
})();

/** Host theme in, MES theme out (same signature as before). The mode comes from the host theme; the variant from resolveVariant(). */
export function denseTheme(outer: Theme, variant: MesVariant = resolveVariant(), density: MesDensity = 'compact', options?: MesThemeOptions /* shared-ui */): Theme {
  const mode: MesMode = outer?.palette?.mode === 'dark' ? 'dark' : 'light';
  return buildMesTheme(variant, mode, density, outer, options);
}

/** Global styles: --mes-* CSS variables (for SVG, srcdoc HTML and non-MUI markup), the 3px focus ring on every focusable element, tabular figures,
 *  and reduced motion. Rendered by <DenseTheme>; mount it yourself only if you build the theme without the wrapper. */
export function MesGlobalStyles({ variant, mode, ring }: { variant: MesVariant; mode: MesMode; ring: string }) {
  const vars = useMemo(() => mesCssVars(MES_TOKENS.variants[variant], mode), [variant, mode]);
  return (
    <GlobalStyles
      styles={{
        ':root': vars,
        'body, .MuiTypography-root, .MuiTableCell-root, .MuiInputBase-root': { fontVariantNumeric: 'tabular-nums lining-nums' },
        ':where(a, button, input, select, textarea, [tabindex]):focus-visible': { outline: `3px solid ${ring}`, outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': { '*, *::before, *::after': { animationDuration: '0.01ms !important', animationIterationCount: '1 !important', transitionDuration: '0.01ms !important', scrollBehavior: 'auto !important' } },
      }}
    />
  );
}

export function DenseTheme({ children, variant, density = 'compact', mode, options }: { children: ReactNode; variant?: MesVariant; density?: MesDensity; mode?: MesMode; options?: MesThemeOptions /* shared-ui */ }) {
  const outer = useTheme();
  const v = variant || resolveVariant();
  const m: MesMode = mode || (outer?.palette?.mode === 'dark' ? 'dark' : 'light');
  const { multiChip, inputFocus, touchChipDelete } = options || {}; /* shared-ui: memo on the option values, not the object */
  const theme = useMemo(() => buildMesTheme(v, m, density, outer, { multiChip, inputFocus, touchChipDelete }), [outer, v, m, density, multiChip, inputFocus, touchChipDelete]);
  return (
    <ThemeProvider theme={theme}>
      <MesGlobalStyles variant={v} mode={m} ring={MES_TOKENS.variants[v].themes[m].palette.focus} />
      {children}
    </ThemeProvider>
  );
}

export default DenseTheme;

/* Drop-in ToggleButtonGroup for the sandbox (unchanged logic: the stock group's context does not reach its buttons in the sandbox). */
export function ToggleButtonGroup(props: ToggleButtonGroupProps) {
  const { value, exclusive, onChange, children, size, color, disabled, fullWidth, ...rest } = props;
  const items = Children.map(children, (child) => {
    if (!isValidElement(child) || (child.props as any).value === undefined) return child;
    const el = child as ReactElement<any>;
    const v = el.props.value;
    const selected = exclusive ? value === v : Array.isArray(value) && value.includes(v);
    return cloneElement(el, {
      selected: el.props.selected ?? selected,
      size: el.props.size ?? size,
      color: el.props.color ?? color,
      disabled: el.props.disabled ?? disabled,
      fullWidth: el.props.fullWidth ?? fullWidth,
      onChange: (e: any, val: any) => {
        if (el.props.onChange) el.props.onChange(e, val);
        if (onChange) {
          if (exclusive) onChange(e, selected ? null : v);
          else {
            const cur: any[] = Array.isArray(value) ? value : [];
            onChange(e, selected ? cur.filter((x) => x !== v) : [...cur, v]);
          }
        }
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
      },
    });
  });
  return (
    <MuiToggleButtonGroup {...rest} value={value} exclusive={exclusive} size={size} color={color} disabled={disabled} fullWidth={fullWidth}>
      {items}
    </MuiToggleButtonGroup>
  );
}
