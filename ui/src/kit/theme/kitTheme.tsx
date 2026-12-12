/*
 * KitTheme: the one provider kit screens mount. It is the MES token theme (DenseTheme copy) + the tenant colour
 * source (colorSource copy) + this refinement layer:
 *   - font choice: 'mes' (Roboto stack, default) | 'host' (follow the running platform theme) | any CSS font stack
 *   - hover/press/focus effects on every interactive MUI part, motion tokens, themed scrollbars, selection colour,
 *     skeleton shimmer, and reusable utility classes (.fz-interactive, .fz-hover-lift, .fz-skeleton)
 *   - extra --mes-* CSS variables for non-MUI parts (charts, chat, canvases): motion, lift shadows, state overlays
 * Light/dark, density (compact | comfortable | touch) and reduced motion are all honored.
 */
import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import GlobalStyles from '@mui/material@5.18.0/GlobalStyles';
import { alpha, createTheme, ThemeProvider, useTheme } from '@mui/material@5.18.0/styles';
import type { Theme } from '@mui/material@5.18.0/styles';
import { DenseTheme, MES_TOKENS, MesGlobalStyles, buildMesTheme, resolveVariant } from './DenseTheme';
import type { MesDensity, MesMode, MesThemeOptions, MesVariant } from './DenseTheme';
import { ColorSourceContext, colorVariant, inkOn, readableOn, tenantColors, useColorSource } from './colorSource';
import type { ColorSource } from './colorSource';
import { FONT_STACKS, MOTION, Z } from './motion';
import type { FontChoice, HoverStyle } from './motion';

export interface KitThemeProps {
  children: ReactNode;
  density?: MesDensity;
  /** Defaults to the host theme's light/dark. */
  mode?: MesMode;
  variant?: MesVariant;
  font?: FontChoice;
  hover?: HoverStyle;
  /** Read the colour source from the screen's `inline_colorSource` flow (the screen must declare that flow). Default false: fixed palette, no flow needed. Keep it constant for the life of the component. */
  colorSourceFlow?: boolean;
  /** The colour source as data ('system' | 'fixed', or the inline_colorSource answer, CONTRACTS.md section 10) when the screen already has it. Wins over the flow. */
  colorSource?: ColorSource | unknown;
  /** The deployed MES variants of the P theme (theme/DenseTheme.tsx MesThemeOptions). Default: none, the theme is unchanged. */
  mesOptions?: MesThemeOptions;
}

/** The colour source (flow / data / the nearest provider) and the P token variant it selects, as the MES ColorSourceTheme computes it (useMesColorVariant). */
function useColorSourceVariant(outer: any, fromFlow: boolean, given: unknown): { source: ColorSource; variant: string } {
  const source = useColorSource(fromFlow, given);
  const tenant = tenantColors(outer);
  const variant = useMemo(() => colorVariant(MES_TOKENS, source, tenant), [source, tenant?.primary, tenant?.secondary]); // eslint-disable-line react-hooks/exhaustive-deps
  return { source, variant };
}

export interface KitContextValue { density: MesDensity; mode: MesMode; hover: HoverStyle; touch: boolean; }
const KitCtx = createContext<KitContextValue>({ density: 'compact', mode: 'light', hover: 'subtle', touch: false });
/** Density / mode / hover choice of the nearest KitTheme (for components that size themselves). */
export const useKit = () => useContext(KitCtx);

/** Replaces the font family on the theme and on every typography variant that sets its own. */
function withFont(theme: any, family: string) {
  const typo: any = { fontFamily: family };
  for (const [k, v] of Object.entries(theme.typography)) if (v && typeof v === 'object' && (v as any).fontFamily) typo[k] = { ...(v as any), fontFamily: family };
  return typo;
}

export function buildKitOverrides(base: Theme, o: { font: FontChoice; hostFont?: string }) {
  const P: any = (base as any).mes?.palette; const B = P?.background;
  const accent = P ? readablePrimaryText(P, B) : undefined;
  const components: any = accent ? { MuiButton: { styleOverrides: { textPrimary: { color: accent }, outlinedPrimary: { color: accent } } }, MuiLink: { styleOverrides: { root: { '&.MuiTypography-colorPrimary': { color: accent } } } } } : undefined;
  const family = o.font === 'host' ? o.hostFont || (base as any).typography.fontFamily : o.font === 'mes' || !o.font ? undefined : FONT_STACKS[o.font as keyof typeof FONT_STACKS] || o.font;
  return ({ ...(family ? { typography: withFont(base, family) } : {}), ...(components ? { components } : {}) } as any);
}

/** Accent text (links, text/outlined buttons, primary pills) must reach 4.5:1 on BOTH the page and the card surface; the token palette alone gives 4.15:1 for the blue accent on the grey page. */
export function readablePrimaryText(P: any, B: any): string {
  const c: string = P.primary.text;
  try { return readableOn(readableOn(c, B.page, 4.6), B.card, 4.6); } catch { return c; }
}

export function KitGlobalStyles({ theme, hover, family }: { theme: Theme; hover: HoverStyle; family?: string }) {
  const mes = (theme as any).mes;
  const P = mes.palette;
  const B = P.background;
  const dark = P.text.primary === '#F5F5F5' || theme.palette.mode === 'dark';
  const { dur, ease } = MOTION;
  const move = (...props: string[]) => props.map((p) => `${p} var(--mes-dur-fast) var(--mes-ease)`).join(', ');
  const shadow1 = dark ? '0 1px 0 rgba(255,255,255,0.04), 0 2px 6px rgba(0,0,0,0.5)' : '0 1px 2px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.12)';
  const shadow2 = dark ? '0 4px 12px rgba(0,0,0,0.6)' : '0 4px 10px rgba(0,0,0,0.22), 0 1px 3px rgba(0,0,0,0.14)';
  const vars: Record<string, string> = {
    '--mes-dur-instant': `${dur.instant}ms`, '--mes-dur-fast': `${dur.fast}ms`, '--mes-dur-base': `${dur.base}ms`, '--mes-dur-slow': `${dur.slow}ms`, '--mes-dur-slower': `${dur.slower}ms`,
    '--mes-ease': ease.standard, '--mes-ease-emphasized': ease.emphasized, '--mes-ease-decelerate': ease.decelerate, '--mes-ease-accelerate': ease.accelerate,
    '--mes-state-hover': alpha(P.text.primary, 0.06), '--mes-state-press': alpha(P.text.primary, 0.12), '--mes-state-focus': alpha(P.focus, 0.18),
    '--mes-lift-1': shadow1, '--mes-lift-2': shadow2,
    '--mes-z-drawer': String(Z.drawer), '--mes-z-modal': String(Z.modal), '--mes-z-snackbar': String(Z.snackbar), '--mes-z-tooltip': String(Z.tooltip),
    '--mes-primary-text': readablePrimaryText(P, B),
    '--mes-primary-ink-ok': inkOn(P.primary.main, dark ? '#101010' : '#141414'),
    ...(family ? { '--mes-font': family } : {}),
  };
  const tracks = '.MuiButton-root, .MuiIconButton-root, .MuiChip-root, .MuiListItemButton-root, .MuiTab-root, .MuiMenuItem-root, .MuiToggleButton-root, .MuiCardActionArea-root, .MuiLink-root, .fz-interactive';
  const canHover = '@media (hover: hover) and (pointer: fine)';
  const effects: Record<string, any> = {};
  if (hover !== 'none') {
    effects[canHover] = {
      '.MuiButton-contained:not(.Mui-disabled):hover': { boxShadow: hover === 'lift' ? 'var(--mes-lift-1)' : 'none' },
      '.MuiButton-outlined:not(.Mui-disabled):hover, .MuiIconButton-root:not(.Mui-disabled):hover': { boxShadow: 'none' },
      '.MuiChip-clickable:hover, .MuiChip-deletable:hover': { filter: dark ? 'brightness(1.15)' : 'brightness(0.96)' },
      '.fz-interactive:hover': { backgroundColor: B.hover, borderColor: P.border.strong },
      '.fz-card.fz-interactive:hover, .fz-hover-lift:hover': { borderColor: P.primary.graphic, boxShadow: 'var(--mes-lift-2)', ...(hover === 'lift' ? { transform: 'translateY(-1px)' } : {}) },
      '.MuiTableBody-root .MuiTableRow-root:hover': { transition: 'background-color var(--mes-dur-instant) linear' },
    };
    effects['.MuiButton-root:active:not(.Mui-disabled), .fz-interactive:active'] = { transform: 'translateY(0.5px)', filter: dark ? 'brightness(1.1)' : 'brightness(0.94)' };
  }
  return (
    <GlobalStyles
      styles={{
        ':root': vars,
        [tracks]: { transition: move('background-color', 'border-color', 'color', 'box-shadow', 'transform', 'filter') },
        '.fz-card': { borderRadius: mes.shape.radius.card, border: `1px solid ${P.divider}`, backgroundColor: B.card, color: P.text.primary, transition: move('border-color', 'box-shadow', 'transform', 'background-color') },
        '.fz-interactive': { cursor: 'pointer', userSelect: 'none' },
        '.fz-interactive:focus-visible': { outline: `3px solid ${P.focus}`, outlineOffset: 2 },
        '.fz-skeleton': { background: `linear-gradient(90deg, ${B.rowAlt} 0%, ${B.hover} 50%, ${B.rowAlt} 100%)`, backgroundSize: '200% 100%', animation: 'fz-shimmer 1.4s ease-in-out infinite', borderRadius: 4 },
        '@keyframes fz-shimmer': { '0%': { backgroundPosition: '200% 0' }, '100%': { backgroundPosition: '-200% 0' } },
        '@keyframes fz-spin': { to: { transform: 'rotate(360deg)' } },
        '@keyframes fz-fade-in': { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } },
        '.fz-enter': { animation: 'fz-fade-in var(--mes-dur-base) var(--mes-ease-decelerate) both' },
        '::selection': { backgroundColor: alpha(P.primary.main, 0.38), color: 'inherit' },
        '*': { scrollbarWidth: 'thin', scrollbarColor: `${P.border.strong} transparent` },
        '*::-webkit-scrollbar': { width: 10, height: 10 },
        '*::-webkit-scrollbar-thumb': { backgroundColor: alpha(P.border.strong, 0.7), borderRadius: 6, border: '2px solid transparent', backgroundClip: 'content-box' },
        '*::-webkit-scrollbar-thumb:hover': { backgroundColor: P.border.strong, backgroundClip: 'content-box' },
        '*::-webkit-scrollbar-track': { background: 'transparent' },
        ...effects,
        '@media (prefers-reduced-motion: reduce)': { '.fz-skeleton, .fz-enter': { animation: 'none' }, '.fz-hover-lift:hover, .MuiButton-root:active': { transform: 'none !important' } },
      }}
    />
  );
}

export function KitTheme({ children, density = 'compact', mode, variant, font = 'mes', hover = 'subtle', colorSourceFlow = false, colorSource, mesOptions }: KitThemeProps) {
  const outer = useTheme();
  const cs = useColorSourceVariant(outer, colorSourceFlow, colorSource);
  const v: MesVariant = variant || (cs.variant as MesVariant) || resolveVariant();
  const m: MesMode = mode || (outer?.palette?.mode === 'dark' ? 'dark' : 'light');
  const hostFont = (outer as any)?.typography?.fontFamily as string | undefined;
  const { multiChip, inputFocus, touchChipDelete } = mesOptions || {};
  const theme = useMemo(() => {
    const base = buildMesTheme(v, m, density, outer, { multiChip, inputFocus, touchChipDelete });
    const extra = buildKitOverrides(base, { font, hostFont });
    return Object.keys(extra).length ? (Object.assign(createTheme(base, extra), { mes: (base as any).mes }) as Theme) : base;
  }, [v, m, density, outer, font, hostFont, multiChip, inputFocus, touchChipDelete]);
  const family = (theme as any).typography?.fontFamily as string;
  const ctx = useMemo<KitContextValue>(() => ({ density, mode: m, hover, touch: density === 'touch' }), [density, m, hover]);
  return (
    <ThemeProvider theme={theme}>
      <MesGlobalStyles variant={v} mode={m} ring={MES_TOKENS.variants[v].themes[m].palette.focus} />
      <KitGlobalStyles theme={theme} hover={hover} family={font === 'mes' ? undefined : family} />
      <ColorSourceContext.Provider value={cs.source}>
        <KitCtx.Provider value={ctx}>
          {/* display:contents adds no box (layout is untouched) but text inside the kit inherits the token text colour instead of the host page's, which is black in dark mode */}
          <div className="fz-kit" data-density={density} style={{ display: 'contents', color: (theme as any).mes?.palette?.text?.primary }}>{children}</div>
        </KitCtx.Provider>
      </ColorSourceContext.Provider>
    </ThemeProvider>
  );
}

export default KitTheme;

export interface ColorSourceThemeProps {
  children: ReactNode;
  density?: MesDensity;
  mode?: MesMode;
  /** Ignored, as in the MES: the colour source picks the variant. */
  variant?: MesVariant;
  /** Read the colour source from the screen's `inline_colorSource` flow. Default false (kit rule, see colorSource.ts); the MES file always reads it.
   *  Only the outermost instance needs it: nested instances take the source of the one around them. Keep it constant for the life of the component. */
  colorSourceFlow?: boolean;
  /** The colour source as data (wins over the flow). */
  colorSource?: ColorSource | unknown;
  /** The deployed MES variants of the P theme (MesThemeOptions). */
  options?: MesThemeOptions;
}

/** The MES look, exactly: the drop-in for an MES screen's /ColorSourceTheme.tsx ("the live P DenseTheme with the tenant's colour source
 *  (mesUiColorSource)", written by colorSourceRecipe.mjs). Same theme, same --mes-* variables and global styles as the MES file; none of
 *  KitTheme's refinement layer (hover / motion effects, scrollbars, accent-text fix, the .fz-kit wrapper). It also provides useKit() and the
 *  colour source to nested themes, neither of which renders anything. See theme/MIGRATING.md. */
export function ColorSourceTheme({ children, density = 'compact', mode, colorSourceFlow = false, colorSource, options }: ColorSourceThemeProps) {
  const outer = useTheme();
  const cs = useColorSourceVariant(outer, colorSourceFlow, colorSource);
  const m: MesMode = mode || (outer?.palette?.mode === 'dark' ? 'dark' : 'light');
  const ctx = useMemo<KitContextValue>(() => ({ density, mode: m, hover: 'none', touch: density === 'touch' }), [density, m]);
  return (
    <ColorSourceContext.Provider value={cs.source}>
      <KitCtx.Provider value={ctx}>
        <DenseTheme density={density} mode={mode} variant={cs.variant as MesVariant} options={options}>{children}</DenseTheme>
      </KitCtx.Provider>
    </ColorSourceContext.Provider>
  );
}
