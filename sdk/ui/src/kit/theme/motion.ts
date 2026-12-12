/*
 * Motion + interaction tokens shared by every kit component. Written as --mes-* CSS variables by KitTheme
 * (kitTheme.tsx) and also exported for JS use (MUI sx, canvas animation).
 * Durations are short on purpose: this is an operations UI, feedback must feel instant.
 */
export const MOTION = {
  dur: { instant: 80, fast: 120, base: 180, slow: 280, slower: 420 },
  ease: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    emphasized: 'cubic-bezier(0.3, 0, 0, 1.15)',
    decelerate: 'cubic-bezier(0, 0, 0, 1)',
    accelerate: 'cubic-bezier(0.3, 0, 1, 1)',
  },
} as const;

/** Layering scale so drawers, popovers, toasts and tooltips never fight. Matches MUI's defaults where they exist. */
export const Z = { sticky: 2, drawer: 1200, modal: 1300, snackbar: 1400, tooltip: 1500, chart: 5 } as const;

/** `transition: ${t('background-color', 'border-color')}` */
export const t = (...props: string[]) => props.map((p) => `${p} ${MOTION.dur.fast}ms ${MOTION.ease.standard}`).join(', ');

/** Hover styles available to KitTheme. `subtle` = colour/border only, `lift` adds a 1px raise + shadow, `none` disables effects. */
export type HoverStyle = 'subtle' | 'lift' | 'none';
export type FontChoice = 'mes' | 'host' | (string & {});

/** Named font stacks for `font` (apps normally keep 'mes' = the platform's Roboto stack, or 'host' = follow the running tenant theme). */
export const FONT_STACKS = {
  roboto: "Roboto, 'Helvetica Neue', Helvetica, Arial, -apple-system, 'Segoe UI', system-ui, sans-serif",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, system-ui, sans-serif",
  mono: "'Roboto Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
} as const;
