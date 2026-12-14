import React from 'react';
import Box from '@mui/material/Box';
import { BRAND, FONTS } from './fuuzBrand.js';

/*
 * The launch panel's status badge (portal .badge): small, uppercase, tracked, a tinted ground and a 1px border in
 * the status color. tone: ok | warn | err | info | neutral. Readable on the Midnight bar and on dark pages; on the
 * light theme it uses the page's own ink for neutral.
 */
const TONES = {
  ok: { c: BRAND.ok, b: 'rgba(59,185,109,.35)', g: 'rgba(59,185,109,.10)' },
  warn: { c: BRAND.warn, b: 'rgba(249,191,51,.35)', g: 'rgba(249,191,51,.10)' },
  err: { c: BRAND.err, b: 'rgba(246,124,131,.40)', g: 'rgba(246,124,131,.10)' },
  info: { c: '#8FA6E8', b: 'rgba(87,121,210,.45)', g: 'rgba(87,121,210,.12)' },
  violet: { c: '#B9A8F7', b: 'rgba(106,71,240,.5)', g: 'rgba(78,37,226,.18)' },
  neutral: { c: BRAND.muted, b: BRAND.borderStrong, g: BRAND.node }
};

export function BrandBadge({ tone = 'neutral', children, title }) {
  const t = TONES[tone] || TONES.neutral;
  return (
    <Box component="span" title={title} sx={{
      display: 'inline-flex', alignItems: 'center', gap: 0.5, flex: 'none', font: `500 10.5px/1 ${FONTS.body}`, letterSpacing: '.08em', textTransform: 'uppercase',
      px: '7px', py: '4px', borderRadius: '6px', whiteSpace: 'nowrap', color: t.c, border: `1px solid ${t.b}`, bgcolor: t.g
    }}>{children}</Box>
  );
}

/* a free-text device state (Running, Faulted, Starved, Held…) to a badge tone, as the launch panel colors its cards */
export function stateTone(state, d = {}) {
  const s = String(state || '');
  if (d.fault || /fault|error|e-?stop|abort|down|trip|alarm/i.test(s)) { return 'err'; }
  if (/starv|block|held|hold|pause|warn|setup|clean|cip|change/i.test(s)) { return 'warn'; }
  if (/stop|idle|off|standby|ready/i.test(s)) { return 'neutral'; }
  if (/run|produc|execut|auto|online|active|cycle|busy|fill/i.test(s)) { return 'ok'; }
  return 'info';
}
