/* SIM_API_TOKEN: writes need the token, reads and the live feed do not. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSim } from '../src/index.mjs';

const appDir = fileURLToPath(new URL('../../apps/_template/', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-token-'));
let ctx, base;

before(async () => {
  ctx = await startSim({
    app: { id: 'template', title: 'Template', protocol: 'none', version: '0.1.0' },
    appDir, defaultPreset: 'example-device', handleSignals: false,
    env: { STATE_FILE: path.join(tmp, 'state.json'), UI_PORT: '0', UI_HOST: '127.0.0.1', SIM_API_TOKEN: 's3cret-token' }
  });
  base = `http://127.0.0.1:${ctx.port}`;
});
after(async () => { await ctx.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); });

const put = headers => fetch(base + '/api/device', { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ description: 'changed' }) });

test('writes need the token; reads do not; meta says a token is required', async () => {
  assert.equal((await fetch(base + '/api/device')).status, 200);
  assert.equal((await (await fetch(base + '/api/meta')).json()).tokenRequired, true);
  const no = await put({});
  assert.equal(no.status, 401);
  assert.equal((await no.json()).code, 'token');
  assert.equal((await put({ 'x-sim-token': 'wrong' })).status, 401);
  assert.equal((await put({ 'x-sim-token': 's3cret-token' })).status, 200);
  assert.equal((await put({ authorization: 'Bearer s3cret-token' })).status, 200);
});

test('a token header of the right length but another byte length is refused, and the simulator keeps running', async () => {
  /* 12 characters like the real token, 13 bytes as UTF-8: the old compare threw here and ended the process */
  assert.equal((await put({ 'x-sim-token': 's3cret-tokeé' })).status, 401);
  assert.equal((await put({ 'x-sim-token': 's3cret-token' })).status, 200);
});
