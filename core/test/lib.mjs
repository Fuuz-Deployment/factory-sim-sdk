/* Test helpers: a settable fake clock and the template preset as a fixture. */
import fs from 'node:fs';

export function fakeClock(start = Date.UTC(2026, 10, 28, 8, 0, 0)) {
  let t = start;
  const f = () => t;
  f.advance = ms => { t += ms; };
  return f;
}

export const presetUrl = new URL('../../apps/_template/presets/example-device.json', import.meta.url);
export const preset = () => JSON.parse(fs.readFileSync(presetUrl, 'utf8'));

export const APP = { id: 'test', title: 'Test', protocol: 'none', version: '0.0.0' };
