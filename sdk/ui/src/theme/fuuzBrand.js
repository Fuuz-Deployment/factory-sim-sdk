/*
 * The Fuuz brand theme for every simulator UI, matching the launch panel (sims/portal/site/index.html).
 *
 * The vendored kit (./kit) is a byte copy of the shared-ui kit and must not be edited, so this file registers one
 * more token variant, 'F', next to the kit's 'P' (platform amber) and the app mounts <KitTheme variant="F">.
 * Everything the kit draws (MUI parts, --mes-* CSS variables, charts, pills, tables, the side nav) then follows
 * the brand: Midnight ground, Electric Violet emphasis, Spring Green only for focus (the brand's action color),
 * Inter body, Space Grotesk titles and numerals, JetBrains Mono for values.
 *
 * The device drawings in ./views keep their own realistic hardware colors on purpose: they are illustrations
 * of the equipment, not chrome.
 */
import { MES_TOKENS } from '../kit/theme/DenseTheme';

export const VARIANT = 'F';

/* the launch panel's tokens, for chrome outside the kit (app bar, status strip) */
export const BRAND = {
  violet: '#4E25E2', violetHi: '#6A47F0', deepViolet: '#2A0880', midnight: '#05050D', spring: '#4BF486',
  raised: '#0A0818', panel: '#0C0A1C', node: '#141031', violetPanel: '#1B1442',
  border: '#221E40', borderStrong: '#2E2A52',
  text: '#FFFFFF', text2: '#B3B2C1', muted: '#8E8CA1', faint: '#686582',
  ok: '#3BB96D', warn: '#F9BF33', err: '#F67C83', info: '#5779D2'
};

export const FONTS = {
  body: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  display: "'Space Grotesk', Inter, system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace"
};

const clone = o => JSON.parse(JSON.stringify(o));

/* status token: fg = text on the page, bg = solid fill, ink = text on the fill, soft = tinted badge ground */
const st = (fg, bg, border, ink, soft, graphic = fg) => ({ fg, bg, border, ink, soft, graphic });

const DARK = {
  primary: { main: '#4E25E2', dark: '#2A0880', light: '#6A47F0', ink: '#FFFFFF', text: '#A28BFF', hover: '#6A47F0', graphic: '#7B5CF5' },
  secondary: { main: '#1B1442', dark: '#141031', light: '#2E2A52', ink: '#FFFFFF' },
  background: { page: '#05050D', card: '#0C0A1C', raised: '#141031', tableHeader: '#0A0818', rowAlt: '#0A0818', hover: '#16123A', selected: '#231A5E', scrim: 'rgba(5,5,13,0.78)' },
  text: { primary: '#FFFFFF', secondary: '#B3B2C1', disabled: '#8E8CA1', onPrimary: '#FFFFFF', link: '#A28BFF' },
  divider: '#221E40',
  border: { control: '#4A4578', strong: '#5C578C' },
  focus: '#4BF486',
  indicator: '#7B5CF5',
  status: {
    ok: st('#5BD38A', '#3BB96D', '#3BB96D', '#05050D', '#0D2619'),
    warning: st('#F9BF33', '#F9BF33', '#D9A21F', '#05050D', '#2A2110'),
    error: st('#F67C83', '#F67C83', '#E0646C', '#05050D', '#2E121C'),
    info: st('#8FA6E8', '#5779D2', '#5779D2', '#FFFFFF', '#121A38'),
    neutral: st('#B3B2C1', '#8E8CA1', '#5C578C', '#05050D', '#16123A'),
    idle: st('#4DD0E1', '#3CC4D6', '#2FB0C2', '#05050D', '#0B2630'),
    stopped: st('#FABECC', '#F49AB0', '#E07F98', '#05050D', '#2E1424'),
    setup: st('#B9A8F7', '#7B5CF5', '#6A47F0', '#FFFFFF', '#1E1648'),
    maintenance: st('#FFA060', '#FF8A3D', '#E8782E', '#05050D', '#2E1A0C'),
    offline: st('#8E8CA1', '#686582', '#4A4578', '#FFFFFF', '#121026')
  },
  chart: {
    surface: '#0C0A1C', grid: '#221E40', axis: '#686582', label: '#B3B2C1',
    series: ['#7B5CF5', '#5779D2', '#6FEF95', '#F9BF33', '#F67C83', '#FABECC', '#4DD0E1', '#B3B2C1'],
    sequential: ['#120E2E', '#1E1652', '#2A1E78', '#3A28A6', '#4E25E2', '#7B5CF5', '#B9A8F7'],
    diverging: ['#F67C83', '#C45A66', '#6E3443', '#221E40', '#3A3A8A', '#5779D2', '#8FA6E8']
  }
};

const LIGHT = {
  primary: { main: '#4E25E2', dark: '#2A0880', light: '#DCD3FC', ink: '#FFFFFF', text: '#4E25E2', hover: '#3F1BC4', graphic: '#4E25E2' },
  secondary: { main: '#05050D', dark: '#000000', light: '#2E2A52', ink: '#FFFFFF' },
  background: { page: '#F4F3FA', card: '#FFFFFF', raised: '#FFFFFF', tableHeader: '#ECEAF6', rowAlt: '#F8F7FC', hover: '#EFEBFE', selected: '#DCD3FC', scrim: 'rgba(5,5,13,0.55)' },
  text: { primary: '#05050D', secondary: '#45425E', disabled: '#6E6B85', onPrimary: '#FFFFFF', link: '#4E25E2' },
  divider: '#DCDAE8',
  border: { control: '#8E8CA1', strong: '#6E6B85' },
  focus: '#4E25E2',
  indicator: '#4E25E2'
};

function registerFuuzVariant() {
  if (MES_TOKENS.variants[VARIANT]) { return; }
  const V = clone(MES_TOKENS.variants.P);
  V.name = 'Fuuz brand (launch panel)';
  V.source = 'fuuz-design brand tokens: Midnight, Electric Violet, Spring Green focus; Inter, Space Grotesk, JetBrains Mono';
  const T = V.typography;
  T.fontFamily = FONTS.body;
  T.displayFamily = FONTS.display;
  T.monoFamily = FONTS.mono;
  T.weights = { light: 300, regular: 400, medium: 500, semibold: 700 };
  /* denser than the platform: the launch panel sets 13px body text */
  Object.assign(T.scale.body, { size: 14, lineHeight: 20 });
  Object.assign(T.scale.supporting, { size: 13, lineHeight: 19 });
  Object.assign(T.scale.table, { size: 13, lineHeight: 19 });
  Object.assign(T.scale.tableHead, { size: 11, weight: 500, letterSpacing: '0.08em' });
  Object.assign(T.scale.caption, { size: 12 });
  for (const k of ['pageTitle', 'sectionTitle', 'kpiSm', 'kpiMd', 'kpiLg', 'kpiHmi']) { T.scale[k].family = 'display'; }
  Object.assign(T.scale.pageTitle, { size: 22, weight: 700, lineHeight: 28, letterSpacing: '-0.02em' });
  Object.assign(T.scale.sectionTitle, { size: 14, weight: 500, lineHeight: 20 });
  for (const k of ['kpiSm', 'kpiMd', 'kpiLg', 'kpiHmi']) { T.scale[k].weight = 700; }
  V.shape.radius = { control: 6, chip: 6, card: 12, dialog: 12, pill: 999 };

  const dark = V.themes.dark;
  dark.palette = { ...dark.palette, ...DARK, chart: { ...dark.palette.chart, ...DARK.chart } };
  /* depth from surface steps and 1px borders, no shadows (brand rule) */
  dark.elevation = {
    0: { shadow: 'none', surface: 'page', border: 'none' },
    1: { shadow: 'none', surface: 'card', border: '1px solid #221E40' },
    2: { shadow: 'none', surface: 'raised', border: '1px solid #2E2A52' },
    3: { shadow: '0 12px 32px rgba(0,0,0,0.6)', surface: 'raised', border: '1px solid #2E2A52' }
  };
  const light = V.themes.light;
  light.palette = { ...light.palette, ...LIGHT, chart: { ...light.palette.chart, surface: '#FFFFFF', grid: '#E4E2EF', series: ['#4E25E2', ...light.palette.chart.series.slice(1)] } };
  light.elevation[1].border = '1px solid #DCDAE8';
  MES_TOKENS.variants[VARIANT] = V;
}

registerFuuzVariant();
