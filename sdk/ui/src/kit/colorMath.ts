/* WCAG 2 colour maths, the one copy. Ten modules carried their own sRGB linearisation, relative luminance and contrast ratio (same formula,
   same 0.03928 threshold); they now call these and keep their own colour PARSING and fallbacks, which differ on purpose (hex only, any CSS
   colour, rgb() objects; 0, 0.5 or 21 for an unknown colour). Self-contained (no imports) so any module can import it, like safeMath.ts. */

/** One 0..255 sRGB channel -> linear light 0..1 (WCAG 2 definition). */
export function srgbToLinear(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance of a 0..255 sRGB colour (0 = black, 1 = white). */
export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/** WCAG contrast ratio (1..21) of two relative luminances, in either order. */
export function contrastOfLuminance(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
