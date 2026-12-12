/* Tag Browser paths and the gateway heartbeat: plain logic, run with `node --test test/*.test.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsePath, buildTree, sortedChildren } from '../src/lib/browse.js';
import { gatewayLink } from '../src/lib/gateway.js';

test('browse paths follow each protocol', () => {
  const p = (address, name = 'x') => browsePath({ id: 'x', name, address });
  assert.deepEqual(p({ path: 'AREA-RECEIVING/LINE-RCV/RCV01/MilkTemp' }), ['AREA-RECEIVING', 'LINE-RCV', 'RCV01', 'MilkTemp']);
  assert.deepEqual(p({ device: 'IMM-01', metric: 'MachineStatus/Running' }), ['IMM-01', 'MachineStatus', 'Running']);
  assert.deepEqual(p({ robot: 'PM-01', field: 'Battery' }), ['PM-01', 'Battery']);
  assert.deepEqual(p({ tagPath: 'Motor[3].Amps' }), ['Motor', '[3]', 'Amps']);
  assert.deepEqual(p({ tagPath: 'Line.Speed' }), ['Line', 'Speed']);
  assert.deepEqual(p({ parentId: 'cbus-l3', attribute: 'state' }), ['cbus-l3', 'state']);
  assert.deepEqual(p({ component: 'cont1', category: 'CONDITION', name: 'MachineCondition' }), ['cont1', 'CONDITION', 'MachineCondition']);
  assert.deepEqual(p({ area: 'DB', db: 1 }, '"Line".Running'), ['Line', 'Running']);
  assert.deepEqual(p({ table: 'inputRegister', address: 1 }, 'SITE.PUE'), ['SITE', 'PUE']);
  assert.deepEqual(p({ unit: 2, table: 'holdingRegister', address: 29 }, 'meter name'), ['Unit 2 · Holding registers', 'meter name']);
  assert.deepEqual(p({}, 'Plain'), ['Plain']);
});

test('tree puts folders first and counts tags under each', () => {
  const tags = [
    { id: 'b', name: 'Line.Speed', address: { tagPath: 'Line.Speed' } },
    { id: 'a', name: 'Line.State', address: { tagPath: 'Line.State' } },
    { id: 'c', name: 'Top', address: {} },
    { id: 'd', name: 'Line.Motor.Amps', address: { tagPath: 'Line.Motor.Amps' } }
  ];
  const root = buildTree(tags);
  const top = sortedChildren(root);
  assert.deepEqual(top.map(n => n.name), ['Line', 'Top']);
  assert.equal(top[0].count, 3);
  assert.deepEqual(sortedChildren(top[0]).map(n => n.name), ['Motor', 'Speed', 'State']);
});

test('gateway heartbeat states', () => {
  const now = 1_000_000;
  assert.equal(gatewayLink([], null, now).tone, 'offline');
  assert.equal(gatewayLink([], { fuuz: { gatewayName: 'gw' } }, now).tone, 'error');
  const gw = (ago) => [{ gateway: true, host: 'fuuz-sim-enip-logix-gateway-1.plant-floor', lastRequestAt: now - ago * 1000, ratePerS: 1 }];
  assert.equal(gatewayLink(gw(1), null, now).tone, 'ok');
  assert.equal(gatewayLink(gw(10), null, now).tone, 'warning');
  assert.equal(gatewayLink(gw(60), null, now).tone, 'error');
  assert.match(gatewayLink(gw(1), null, now).detail, /^fuuz-sim-enip-logix-gateway-1: /);
  assert.equal(gatewayLink([{ gateway: false, lastRequestAt: now }], null, now).tone, 'offline');
  /* the installer's gateway is the heartbeat; another gateway polling the same device is named apart */
  const two = [{ gateway: true, host: 'fuuz-sims-gateway-gateway-1.plant-floor', lastRequestAt: now - 60000, ratePerS: 0 },
    { gateway: true, host: 'sandbox-gw-gateway-1.plant-floor', lastRequestAt: now, ratePerS: 2 }];
  const l = gatewayLink(two, { fuuz: { gatewayName: 'sims-gateway' } }, now);
  assert.equal(l.tone, 'error');
  assert.match(l.detail, /^sims-gateway: last request 60 s ago, 0\.0 requests\/s\. Another gateway also polls this simulator: sandbox-gw-gateway-1$/);
  assert.equal(gatewayLink(two, null, now).tone, 'ok');
});
