/*
 * UI smoke test: the built UI is served by a running simulator (the template app), the page
 * references its bundle, and the bundle and fonts load. Run after `vite build` (npm test does both).
 * The pages themselves were checked by hand in a browser; this guards the build and the serving path.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main } from '../../apps/_template/src/main.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-smoke-'));
const ctx = await main({ env: { STATE_FILE: path.join(tmp, 'c.json'), UI_PORT: '0', UI_HOST: '127.0.0.1' }, handleSignals: false, protocolPort: 0 });
const base = `http://127.0.0.1:${ctx.port}`;
try {
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<div id="root">/, 'index.html served');
  /* relative paths (vite base './'): the same page works at / and under a proxy's prefix (the launch panel's /probe/<port>/) */
  const js = html.match(/src="\.(\/assets\/index-[^"]+\.js)"/)?.[1];
  const css = html.match(/href="\.(\/assets\/index-[^"]+\.css)"/)?.[1];
  assert.ok(js && css, 'bundle referenced, relative to the page');
  assert.doesNotMatch(html, /(src|href)="\//, 'no root-absolute asset path');
  const r = await fetch(base + js);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
  const cssText = await (await fetch(base + css)).text();
  const font = cssText.match(/url\(\.\/([^)]+\.woff2)\)/)?.[1];
  assert.ok(font, 'fonts bundled, relative to the stylesheet');
  assert.equal((await fetch(`${base}/assets/${font}`)).status, 200);
  assert.equal((await fetch(base + '/fuuz.svg')).status, 200);
  /* deep links fall back to index.html */
  assert.match(await (await fetch(base + '/tags')).text(), /<div id="root">/);
  console.log('ui smoke: ok');
} finally {
  await ctx.server.close();
  await ctx.shutdown();
  fs.rmSync(tmp, { recursive: true, force: true });
}
