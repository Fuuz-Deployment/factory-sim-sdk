/* Pure helpers for pills: status text -> tone, humanizing, custom-colour ink. */
import { contrastOfLuminance, relativeLuminance } from '../colorMath';
export type PillTone = 'neutral' | 'primary' | 'ok' | 'warning' | 'error' | 'info' | 'idle' | 'stopped' | 'setup' | 'maintenance' | 'offline' | 'custom';

const MAP: [RegExp, PillTone][] = [
  [/^(running|run|active|ok|good|pass|passed|complete|completed|done|approved|released|shipped|delivered|closed|resolved|success|succeeded|healthy|online|available|ready|in.?spec|accepted|paid)$/, 'ok'],
  [/^(pending|waiting|on.?hold|hold|review|in.?review|awaiting|warning|warn|slow|degraded|overdue|expiring|partial|at.?risk|needs.?attention|late)$/, 'warning'],
  [/^(failed|fail|error|rejected|down|fault|faulted|alarm|critical|breakdown|cancelled|canceled|denied|expired|blocked|nonconforming|nc|out.?of.?spec|recalled|quarantined|overdue.?critical)$/, 'error'],
  [/^(in.?progress|processing|open|new.?info|info|scheduled|planned|queued|started|running.?late|assigned|submitted)$/, 'info'],
  [/^(idle|standby|starved|paused|waiting.?on.?material)$/, 'idle'],
  [/^(stopped|stop|e.?stop|aborted|halted|suspended)$/, 'stopped'],
  [/^(setup|set.?up|changeover|cleaning|calibration|calibrating|trial)$/, 'setup'],
  [/^(maintenance|pm|repair|service|servicing|inspection)$/, 'maintenance'],
  [/^(offline|off|unknown|disabled|inactive|archived|retired|no.?data|disconnected)$/, 'offline'],
  [/^(draft|new|created|todo|to.?do|none|n\/a|default)$/, 'neutral'],
];

/** Maps a free-text status to a pill tone (unknown -> neutral). */
export function toneFor(status: unknown): PillTone {
  const s = String(status ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!s) return 'neutral';
  const compact = s.replace(/ /g, '');
  for (const [re, tone] of MAP) if (re.test(s) || re.test(compact)) return tone;
  return 'neutral';
}

/** "ON_HOLD" / "onHold" / "on-hold" -> "On hold". */
export function humanize(v: unknown): string {
  const s = String(v ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

const NAMED: Record<string, string> = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', orange: 'ffa500', purple: '800080', pink: 'ffc0cb', gray: '808080', grey: '808080', navy: '000080', teal: '008080', maroon: '800000', olive: '808000', lime: '00ff00', aqua: '00ffff', cyan: '00ffff', magenta: 'ff00ff', silver: 'c0c0c0', brown: 'a52a2a', gold: 'ffd700', indigo: '4b0082', violet: 'ee82ee', coral: 'ff7f50', salmon: 'fa8072', crimson: 'dc143c', turquoise: '40e0d0', tan: 'd2b48c', beige: 'f5f5dc', khaki: 'f0e68c', lavender: 'e6e6fa', ivory: 'fffff0', rebeccapurple: '663399' };
const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [clamp255((r + m) * 255), clamp255((g + m) * 255), clamp255((b + m) * 255)];
}
/** Parses hex (3/4/6/8 digits), rgb()/rgba() (commas, spaces, '/', percents), hsl()/hsla() and ~30 named colours. Returns [r,g,b,a] or null (e.g. var(--x)). */
export function parseCssColor(input: string): [number, number, number, number] | null {
  const c = String(input ?? '').trim().toLowerCase();
  if (!c) return null;
  if (c === 'transparent') return [0, 0, 0, 0];
  const nm = NAMED[c]; if (nm) { const n = parseInt(nm, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]; }
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m && [3, 4, 6, 8].includes(m[1].length)) {
    let h = m[1]; if (h.length <= 4) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16); const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(c);
  if (m) {
    const parts = m[2].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const num = (t: string, scale = 1) => (t.endsWith('%') ? (parseFloat(t) / 100) * scale : parseFloat(t));
    const a = parts.length > 3 ? Math.max(0, Math.min(1, parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]))) : 1;
    if (m[1].startsWith('rgb')) { const r = clamp255(num(parts[0], 255)), g = clamp255(num(parts[1], 255)), b = clamp255(num(parts[2], 255)); return [r, g, b, a]; }
    const [r, g, b] = hslToRgb(parseFloat(parts[0]), num(parts[1]), num(parts[2])); return [r, g, b, a];
  }
  return null;
}

const INK_DARK = '#141414', INK_LIGHT = '#ffffff';
const toHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('');
const relLum = relativeLuminance;
export const contrastOf = (a: [number, number, number], b: [number, number, number]) => contrastOfLuminance(relLum(...a), relLum(...b));

/**
 * Solid-fill resolution for ANY css colour: picks the ink (near-black or white) with the higher WCAG contrast and, when neither reaches
 * `min` (default 4.5), darkens or lightens the fill in small steps until one does. Unparseable input (var(), garbage) returns null so the
 * caller can fall back to a token tone. Translucent colours are blended over `surface` first.
 */
export function resolvePillFill(color: string, surface: [number, number, number] = [255, 255, 255], min = 4.5): { fill: string; ink: string; ratio: number } | null {
  const p = parseCssColor(color); if (!p) return null;
  const a = p[3];
  let rgb: [number, number, number] = [p[0] * a + surface[0] * (1 - a), p[1] * a + surface[1] * (1 - a), p[2] * a + surface[2] * (1 - a)].map(clamp255) as [number, number, number];
  const dark: [number, number, number] = [20, 20, 20], light: [number, number, number] = [255, 255, 255];
  const best = (c: [number, number, number]) => { const d = contrastOf(c, dark), l = contrastOf(c, light); return d >= l ? { ink: INK_DARK, ratio: d } : { ink: INK_LIGHT, ratio: l }; };
  let r = best(rgb);
  for (let k = 0; k < 40 && r.ratio < min; k++) {
    // move away from mid-luminance, toward whichever extreme this colour is already closer to
    const towardLight = relLum(...rgb) > 0.179;
    rgb = rgb.map((v) => clamp255(towardLight ? v + (255 - v) * 0.08 : v * 0.92)) as [number, number, number];
    r = best(rgb);
  }
  return { fill: toHex(...rgb), ink: r.ink, ratio: r.ratio };
}

export function hexToRgb(c: string): [number, number, number] | null {
  const p = parseCssColor(c); return p ? [p[0], p[1], p[2]] : null;
}
export const luminance = (c: string): number => { const r = hexToRgb(c); return r ? relLum(...r) : 0.5; };
/** Black or white text for a filled custom colour (WCAG contrast; any CSS colour). */
export function inkFor(bg: string): string {
  const r = resolvePillFill(bg); return r ? r.ink : INK_DARK;
}
