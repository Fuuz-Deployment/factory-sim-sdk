/* COPY of apps/qms-compliance/_shared/colorSource.ts. Do not edit here. */
/* GENERATED COPY of screens/_shared/theme/colorSource.ts (comments stripped: the screens have design size budgets; read the canonical file) -- edit the canonical file and run _shared/theme/syncColorSource.mjs */
/* shared-ui: same as the /colorSource.ts most mesIsa95 screens deploy (2026-11-28 snapshot, 70 screens with the coil copy) except the lines marked
 * `shared-ui:`. The MES reads the inline_colorSource flow in every useColorSource() call; here that is opt-in (`fromFlow`), because a screen that does not
 * declare the flow breaks when it is read (the oeeKitPilot finding). The source can also come in as data (`given`), and a theme provider passes
 * the source it resolved to the themes nested in it (ColorSourceContext), so only the outermost one reads the flow. */

import { contrastOfLuminance, relativeLuminance } from '../colorMath';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
export type ColorSource = 'system' | 'fixed';
export type CsMode = 'light' | 'dark';
export type Accents = {
  primary: string; primaryHover: string; onPrimary: string; secondary: string; secondaryBorder: string; onSecondary: string;
  secondaryFill: string; onSecondaryFill: string; destructive: string; onDestructive: string; selected: string; selectedBar: string; focus: string; link: string;
};
export type StateColor = { fg: string; bg: string; fill: string; label: string };
export type Tenant = { primary: string; secondary?: string | null };
export const COLOR_SOURCE = {
  configId: 'mesUiColorSource',
  moduleId: 'configuration',
  values: ['system', 'fixed'] as ColorSource[],
  defaultValue: 'fixed' as ColorSource,
};
export function parseColorSource(configJson: unknown): ColorSource | null {
  let v: unknown = configJson;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch {  } }
  const s = typeof v === 'string' ? v : v && typeof v === 'object' ? (v as any).value : null;
  return s === 'system' || s === 'fixed' ? s : null;
}
const hex6 = (c: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number];
  const r = /^rgba?\(([^)]+)\)$/i.exec(String(c || '').trim());
  if (r) { const p = r[1].split(',').map((x) => parseFloat(x)); return [p[0], p[1], p[2]]; }
  const s = /^#?([0-9a-f]{3})$/i.exec(String(c || '').trim());
  if (s) return [0, 1, 2].map((i) => parseInt(s[1][i] + s[1][i], 16)) as [number, number, number];
  return null;
};
const toHex = (rgb: number[]) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
export function luminance(c: string): number { const x = hex6(c); return x ? relativeLuminance(x[0], x[1], x[2]) : 0; }
export function contrast(a: string, b: string): number { return contrastOfLuminance(luminance(a), luminance(b)); }
export function mix(a: string, b: string, t: number): string { const x = hex6(a), y = hex6(b); return x && y ? toHex(x.map((v, i) => v * (1 - t) + y[i] * t)) : a; }
export const isColor = (c: unknown): c is string => typeof c === 'string' && !!hex6(c);
export function readableOn(c: string, bg: string, min = 4.6): string {
  if (!isColor(c)) return c;
  let x = toHex(hex6(c)!);
  const toward = luminance(bg) > 0.4 ? '#000000' : '#FFFFFF';
  for (let i = 0; i < 80 && contrast(x, bg) < min; i++) x = mix(x, toward, 0.04);
  return x;
}
export const inkOn = (fill: string, dark = '#111827') => (contrast(fill, '#FFFFFF') >= contrast(fill, dark) ? '#FFFFFF' : dark);
export const BASE = {
  light: { page: '#EEF1F4', card: '#FFFFFF', raised: '#FFFFFF', header: '#E4E9EE', rowAlt: '#F6F8FA', hover: '#EAF0F7', divider: '#CDD5DE', control: '#7D8A99', strong: '#5B6675',
           text: '#16202B', muted: '#46525F', disabled: '#6B7684', disabledBg: '#E4E9EE', scrim: 'rgba(17,22,28,0.60)' },
  dark:  { page: '#11161C', card: '#1A2129', raised: '#252E39', header: '#252E39', rowAlt: '#1E262F', hover: '#24303D', divider: '#334150', control: '#7A889A', strong: '#97A3B1',
           text: '#E8EDF2', muted: '#B3BECA', disabled: '#8794A3', disabledBg: '#252E39', scrim: 'rgba(0,0,0,0.72)' },
};
export const HOST = { light: '#FFFFFF', dark: '#333132' };
export const STATUS: Record<CsMode, Record<'ok' | 'warning' | 'alarm' | 'info' | 'neutral', StateColor>> = {
  light: {
    ok:      { fg: '#1B6E33', bg: '#E3F3E7', fill: '#1E7B3A', label: 'Running / OK' },
    warning: { fg: '#8A5200', bg: '#FFF1D6', fill: '#A66300', label: 'Warning / idle' },
    alarm:   { fg: '#A8231A', bg: '#FDE4E1', fill: '#B3261E', label: 'Down / alarm' },
    info:    { fg: '#1D5A9E', bg: '#E1ECF9', fill: '#2563A8', label: 'Info' },
    neutral: { fg: '#4A5563', bg: '#E8ECF0', fill: '#5B6675', label: 'Planned / neutral' },
  },
  dark: {
    ok:      { fg: '#7FD49A', bg: '#16301F', fill: '#2E9A50', label: 'Running / OK' },
    warning: { fg: '#F2C063', bg: '#3A2B0F', fill: '#C98A12', label: 'Warning / idle' },
    alarm:   { fg: '#FF9C92', bg: '#3D1714', fill: '#D2392F', label: 'Down / alarm' },
    info:    { fg: '#8DBBF2', bg: '#14273F', fill: '#3478C4', label: 'Info' },
    neutral: { fg: '#B6C0CC', bg: '#252D37', fill: '#8693A3', label: 'Planned / neutral' },
  },
};
const NON_BLUE = {
  light: { secondary: '#FFFFFF', secondaryBorder: '#7D8A99', onSecondary: '#16202B', secondaryFill: '#2E3A47', onSecondaryFill: '#FFFFFF', destructive: '#B3261E', onDestructive: '#FFFFFF' },
  dark:  { secondary: '#1A2129', secondaryBorder: '#7A889A', onSecondary: '#E8EDF2', secondaryFill: '#C9D2DC', onSecondaryFill: '#11161C', destructive: '#E5534B', onDestructive: '#0B1520' },
};
type Blue = Pick<Accents, 'primary' | 'primaryHover' | 'onPrimary' | 'selected' | 'selectedBar' | 'focus' | 'link'>;
export const BLUES: Record<'current' | 'signal' | 'cobalt' | 'azure', Record<CsMode, Blue>> = {
  current: {
    light: { primary: '#1F5C99', primaryHover: '#184A7D', onPrimary: '#FFFFFF', selected: '#DCE8F5', selectedBar: '#1F5C99', focus: '#1F5C99', link: '#1A5A9C' },
    dark:  { primary: '#6AA6E6', primaryHover: '#8BBAEC', onPrimary: '#0B1520', selected: '#1D3550', selectedBar: '#6AA6E6', focus: '#8BBAEC', link: '#8BBAEC' },
  },
  signal: {
    light: { primary: '#0A5BD3', primaryHover: '#094DB3', onPrimary: '#FFFFFF', selected: '#DDE8F9', selectedBar: '#0A5BD3', focus: '#0A5BD3', link: '#0A5BD3' },
    dark:  { primary: '#4C97FF', primaryHover: '#6CAAFF', onPrimary: '#0B1520', selected: '#284265', selectedBar: '#4C97FF', focus: '#79B1FF', link: '#70ACFF' },
  },
  cobalt: {
    light: { primary: '#0047C2', primaryHover: '#003CA5', onPrimary: '#FFFFFF', selected: '#DBE5F6', selectedBar: '#0047C2', focus: '#0047C2', link: '#0047C2' },
    dark:  { primary: '#5E92FF', primaryHover: '#7BA6FF', onPrimary: '#0B1520', selected: '#2D4165', selectedBar: '#5E92FF', focus: '#86ADFF', link: '#7EA8FF' },
  },
  azure: {
    light: { primary: '#006FD6', primaryHover: '#005EB6', onPrimary: '#FFFFFF', selected: '#DBEBF9', selectedBar: '#006FD6', focus: '#006FD6', link: '#006BCD' },
    dark:  { primary: '#3AA8FF', primaryHover: '#5DB8FF', onPrimary: '#0B1520', selected: '#234765', selectedBar: '#3AA8FF', focus: '#6BBEFF', link: '#61B9FF' },
  },
};
export const BLUE_CHOICE: keyof typeof BLUES = 'azure';
export const FIXED: Record<CsMode, Accents> = {
  light: { ...NON_BLUE.light, ...BLUES[BLUE_CHOICE].light },
  dark: { ...NON_BLUE.dark, ...BLUES[BLUE_CHOICE].dark },
};
export function systemAccents(tenant: Tenant | null | undefined, mode: CsMode): Accents {
  const B = BASE[mode], F = FIXED[mode];
  if (!tenant || !isColor(tenant.primary)) return { ...F };
  const p = toHex(hex6(tenant.primary)!);
  const fill = mode === 'light' ? readableOn(p, '#FFFFFF', 4.6) : readableOn(p, B.card, 4.6);
  const onFill = inkOn(fill, mode === 'light' ? '#111827' : '#0B1520');
  const text = readableOn(readableOn(readableOn(p, B.card, 4.6), B.page, 4.6), HOST[mode], 4.6);
  const focus = readableOn(readableOn(p, B.card, 3.2), HOST[mode], 3.2);
  let selected = mode === 'light' ? mix(p, '#FFFFFF', 0.86) : mix(p, B.card, 0.72);
  for (let i = 0; i < 40 && (contrast(B.text, selected) < 4.6 || contrast(B.muted, selected) < 4.6); i++) selected = mix(selected, B.card, 0.15);
  const bar = readableOn(focus, selected, 3.2);
  const sec = tenant.secondary && isColor(tenant.secondary) ? toHex(hex6(tenant.secondary)!) : null;
  const secFill = sec ? (mode === 'light' ? readableOn(sec, '#FFFFFF', 4.6) : readableOn(sec, B.card, 4.6)) : F.secondaryFill;
  return { ...F, primary: fill, primaryHover: mode === 'light' ? mix(fill, '#000000', 0.15) : mix(fill, '#FFFFFF', 0.18), onPrimary: onFill,
    selected, selectedBar: bar, focus, link: text, secondaryFill: secFill, onSecondaryFill: inkOn(secFill, mode === 'light' ? '#111827' : '#0B1520') };
}
export function accentsFor(source: ColorSource, mode: CsMode, tenant?: Tenant | null): Accents {
  return source === 'system' ? systemAccents(tenant, mode) : { ...FIXED[mode] };
}
export function colorsFor(source: ColorSource, mode: CsMode, tenant?: Tenant | null) {
  return { source, mode, base: BASE[mode], status: STATUS[mode], accents: accentsFor(source, mode, tenant) };
}
export function tenantColors(outer?: any): Tenant | null {
  const pick = (t: any) => (t && isColor(t?.palette?.primary?.main) ? { primary: t.palette.primary.main, secondary: isColor(t?.palette?.secondary?.main) ? t.palette.secondary.main : null } : null);
  try { const h = pick((globalThis as any).fuuz?.theme); if (h) return h; } catch {  }
  return pick(outer);
}
export function forcedColorSource(): ColorSource | null {
  try {
    const g: any = globalThis as any;
    const w = parseColorSource(g.__MES_COLOR_SOURCE__);
    if (w) return w;
    return parseColorSource(new URLSearchParams(g.location?.search || '').get('mesColorSource'));
  } catch { return null; }
}
export const COLOR_SOURCE_FLOW_ID = 'inline_colorSource';
declare const useDataFlow: any;
let cached: ColorSource | null = null;
export function provideColorSource(v: ColorSource | null) { cached = v; }
export function colorSourceFromFlow(r: unknown): ColorSource {
  const d: any = r && typeof r === 'object' && (r as any).data && typeof (r as any).data === 'object' ? (r as any).data : r;
  return parseColorSource(d) || COLOR_SOURCE.defaultValue;
}
/** Calls the screen's colour-source flow only when `enabled`. `enabled` must stay constant for the life of the component (it gates a hook). */
function useFlow(a: { flowId: string }, enabled: boolean): any { return enabled && typeof useDataFlow === 'function' ? useDataFlow(a) : null; }
/** shared-ui: the colour source a KitTheme / ColorSourceTheme resolved, for the themes nested inside it (null outside any provider). */
export const ColorSourceContext = createContext<ColorSource | null>(null);
/** `fromFlow` (default false): read the colour source from the screen's `inline_colorSource` flow. A screen that does not declare that flow must leave it off, or the platform reports the flow as not loaded.
 *  shared-ui: `given` = the source as data ('system' | 'fixed', or the flow's / the configuration's answer; parsed with parseColorSource). Order: forced
 *  (window.__MES_COLOR_SOURCE__, ?mesColorSource=) > given > the flow (fromFlow) > the nearest provider's source > cached > 'fixed'. */
export function useColorSource(fromFlow = false, given?: unknown): ColorSource {
  const forced = forcedColorSource();
  const inherited = useContext(ColorSourceContext); /* shared-ui */
  const [v, setV] = useState<ColorSource>(() => forced || cached || COLOR_SOURCE.defaultValue);
  const flow = useFlow({ flowId: COLOR_SOURCE_FLOW_ID }, fromFlow);
  useEffect(() => {
    if (forced || cached || !flow || typeof flow.execute !== 'function') return;
    try { void Promise.resolve(flow.execute({})).catch(() => undefined); } catch {  }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (forced || !flow || flow.isLoading) return;
    if (flow.error) { cached = cached || COLOR_SOURCE.defaultValue; return; }
    if (flow.data !== undefined) { const x = colorSourceFromFlow(flow.data); cached = x; setV(x); }
  }, [flow?.data, flow?.error, flow?.isLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = given === undefined || given === null ? null : parseColorSource(given) || colorSourceFromFlow(given); /* shared-ui: given as data */
  return forced || data || (fromFlow ? v : inherited || v);
}
export function pTokensPalette(P: any, mode: CsMode, source: ColorSource, tenant?: Tenant | null): any {
  const { base: B, status: S, accents: A } = colorsFor(source, mode, tenant);
  const st = (s: StateColor) => ({ fg: s.fg, bg: s.fill, border: s.fill, ink: inkOn(s.fill, mode === 'light' ? '#111827' : '#0B1520'), soft: s.bg, graphic: s.fill });
  const out = JSON.parse(JSON.stringify(P));
  out.primary = { main: A.primary, dark: mode === 'light' ? A.primaryHover : A.primary, light: mode === 'light' ? A.selected : A.primaryHover, ink: A.onPrimary, text: A.link, hover: A.primaryHover, graphic: A.focus };
  out.secondary = { main: A.secondaryFill, dark: mode === 'light' ? mix(A.secondaryFill, '#000000', 0.25) : mix(A.secondaryFill, '#000000', 0.12), light: mix(A.secondaryFill, mode === 'light' ? '#FFFFFF' : '#000000', 0.3), ink: A.onSecondaryFill };
  out.background = { ...out.background, page: B.page, card: B.card, raised: B.raised, tableHeader: B.header, rowAlt: B.rowAlt, hover: B.hover, selected: A.selected, scrim: B.scrim };
  out.text = { ...out.text, primary: B.text, secondary: B.muted, disabled: B.disabled, onPrimary: A.onPrimary, link: A.link };
  out.divider = B.divider;
  out.border = { ...out.border, control: B.control, strong: B.strong };
  out.focus = A.focus;
  out.indicator = A.selectedBar;
  out.status = { ...out.status, ok: st(S.ok), warning: st(S.warning), error: st(S.alarm), info: st(S.info), neutral: st(S.neutral) };
  if (out.chart) out.chart = { ...out.chart, surface: B.card, grid: B.divider, axis: B.control, label: B.muted };
  return out;
}
const shortHash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export function colorVariant(MES_TOKENS: any, source: ColorSource, tenant?: Tenant | null, from = 'P'): string {
  const V = MES_TOKENS?.variants?.[from];
  if (!V) return from;
  const tkey = source === 'system' && tenant && isColor(tenant.primary) ? '~' + shortHash(tenant.primary + '|' + (tenant.secondary || '')) : '';
  const key = `${from}~${source}${tkey}`;
  if (MES_TOKENS.variants[key]) return key;
  const nv = JSON.parse(JSON.stringify(V));
  nv.name = `${V.name} -- colour source ${source}`;
  for (const mode of ['light', 'dark'] as CsMode[]) {
    if (!nv.themes?.[mode]) continue;
    nv.themes[mode].palette = pTokensPalette(V.themes[mode].palette, mode, source, tenant);
    const B = BASE[mode];
    for (const [lvl, e] of Object.entries(nv.themes[mode].elevation || {}) as [string, any][]) if (typeof e.border === 'string' && e.border !== 'none') e.border = e.border.replace(/#[0-9a-f]{6}/i, lvl === '1' ? B.divider : B.strong);
  }
  MES_TOKENS.variants[key] = nv;
  return key;
}
export function useMesColorVariant(MES_TOKENS: any, outer?: any, fromFlow = false, given?: unknown): string {
  const source = useColorSource(fromFlow, given);
  const tenant = tenantColors(outer);
  return useMemo(() => colorVariant(MES_TOKENS, source, tenant), [source, tenant?.primary, tenant?.secondary]); // eslint-disable-line react-hooks/exhaustive-deps
}
export function platformPalette(outerPalette: any, source: ColorSource): Record<string, any> {
  const mode: CsMode = outerPalette?.mode === 'dark' ? 'dark' : 'light';
  const tenant = isColor(outerPalette?.primary?.main) ? { primary: outerPalette.primary.main, secondary: outerPalette?.secondary?.main } : null;
  const { base: B, status: S, accents: A } = colorsFor(source, mode, tenant);
  const state = (s: StateColor) => ({ main: s.fill, light: s.bg, dark: s.fg, contrastText: inkOn(s.fill, mode === 'light' ? '#111827' : '#0B1520') });
  const out: Record<string, any> = {
    primary: { main: A.primary, dark: A.primaryHover, light: A.selected, contrastText: A.onPrimary },
    secondary: { main: A.secondaryFill, dark: mix(A.secondaryFill, '#000000', 0.2), light: mix(A.secondaryFill, '#FFFFFF', 0.3), contrastText: A.onSecondaryFill },
    success: state(S.ok), warning: state(S.warning), error: state(S.alarm), info: state(S.info),
  };
  if (source === 'fixed') {
    out.background = { default: B.page, paper: B.card };
    out.text = { primary: B.text, secondary: B.muted, disabled: B.disabled };
    out.divider = B.divider;
    out.action = { hover: B.hover, selected: A.selected, focus: B.hover, disabled: B.disabled, disabledBackground: B.disabledBg };
  } else {
    const grounds = [outerPalette?.background?.paper, outerPalette?.background?.default, HOST[mode]].filter(isColor) as string[];
    const onHost = (c: string) => grounds.reduce((x, g) => readableOn(x, g, 4.6), c);
    const ink = mode === 'light' ? '#111827' : '#0B1520';
    const pm = onHost(A.primary), sm = onHost(A.secondaryFill);
    out.primary = { ...out.primary, main: pm, contrastText: inkOn(pm, ink) };
    out.secondary = { ...out.secondary, main: sm, contrastText: inkOn(sm, ink) };
    if (mode === 'light') out.text = { disabled: 'rgba(0, 0, 0, 0.55)' };
  }
  return out;
}
export const focusFor = (source: ColorSource, mode: CsMode, tenant?: Tenant | null) => accentsFor(source, mode, tenant).focus;
