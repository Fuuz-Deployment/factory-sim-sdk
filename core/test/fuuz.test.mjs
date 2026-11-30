/* The "Connect to Fuuz" setup: meta.fuuz from the install compose's env, and the gateway status probe. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startSim, fuuzSetup } from '../src/index.mjs';

const appDir = new URL('../../apps/_template/', import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'simfuuz-'));
const ctxs = [];
after(async () => { for (const c of ctxs) { await c.shutdown(); } fs.rmSync(tmp, { recursive: true, force: true }); });

const start = async (env, name) => {
  const ctx = await startSim({
    app: { id: 'template', title: 'Template', protocol: 'none', version: '0.1.0' }, appDir, defaultPreset: 'example-device', handleSignals: false,
    env: { STATE_FILE: path.join(tmp, name + '.json'), UI_PORT: '0', UI_HOST: '127.0.0.1', ...env }
  });
  ctxs.push(ctx);
  return `http://127.0.0.1:${ctx.port}`;
};

test('fuuzSetup: null without a gateway name; devices parsed', () => {
  assert.equal(fuuzSetup({}), null);
  const f = fuuzSetup({ FUUZ_GATEWAY_NAME: 'sims-x-gateway', FUUZ_DEVICES: 'a=172.30.0.31:44818, b' });
  assert.equal(f.gatewayName, 'sims-x-gateway');
  assert.deepEqual(f.devices, [{ id: 'a', address: '172.30.0.31:44818' }, { id: 'b', address: '' }]);
  assert.equal(f.role, 'Plant Simulators');
});

test('a sim run from the repo has no Connect guide', async () => {
  const base = await start({}, 'plain');
  assert.equal((await (await fetch(base + '/api/meta')).json()).fuuz, null);
  assert.equal((await fetch(base + '/api/fuuz/status')).status, 404);
});

test('an installed sim: meta.fuuz (without the internal probe URL) and the gateway probe up / down', async () => {
  const gw = http.createServer((req, res) => res.end('gateway'));
  await new Promise(r => gw.listen(0, '127.0.0.1', r));
  const probe = `http://127.0.0.1:${gw.address().port}`;
  const base = await start({ FUUZ_GATEWAY_NAME: 'sims-x-gateway', FUUZ_GATEWAY_URL: 'http://localhost:5799', FUUZ_GATEWAY_PROBE: probe, FUUZ_DASHBOARD_ROUTE: '/a/b' }, 'installed');
  const m = (await (await fetch(base + '/api/meta')).json()).fuuz;
  assert.equal(m.gatewayName, 'sims-x-gateway');
  assert.equal(m.gatewayUrl, 'http://localhost:5799');
  assert.equal(m.dashboardRoute, '/a/b');
  assert.equal('gatewayProbe' in m, false);
  let s = await (await fetch(base + '/api/fuuz/status')).json();
  assert.equal(s.gateway.up, true);
  assert.equal(s.clients, 0);
  await new Promise(r => gw.close(r));
  s = await (await fetch(base + '/api/fuuz/status')).json();
  assert.equal(s.gateway.up, false);
});
