/* Client write validation (typed reasons), batch writes (all or none), rejected-write counters and their log. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../src/engine.mjs';
import { createApi } from '../src/api.mjs';
import { checkValue, WriteRejects, MODBUS_EXCEPTION, OPCUA_STATUS } from '../src/writes.mjs';
import { fakeClock, preset, APP } from './lib.mjs';

const make = (lines = []) => {
  const cfg = preset();
  cfg.tags.push(
    { id: 'Regs', name: 'Regs', dataType: 'int16', arrayLength: 3, writable: true, generator: { type: 'manual', value: [1, 2, 3] } },
    { id: 'Flag', name: 'Flag', dataType: 'bool', writable: true, generator: { type: 'manual', value: false } },
    { id: 'Note', name: 'Note', dataType: 'string', maxLength: 8, writable: true, generator: { type: 'manual', value: '' } },
    { id: 'When', name: 'When', dataType: 'datetime', writable: true, generator: { type: 'manual', value: 0 } },
    { id: 'Small', name: 'Small', dataType: 'int16', writable: true, generator: { type: 'manual', value: 0 } }
  );
  return new Simulator(cfg, { app: APP, clock: fakeClock(), rejectLog: (level, line) => lines.push([level, line]) });
};

test('validateWrite gives a typed reason with the old status', () => {
  const sim = make();
  const r = (id, v) => { const c = sim.validateWrite(id, v, 'client'); return c.ok ? 'ok' : `${c.reason}/${c.status}`; };
  assert.equal(r('Nope', 1), 'unknown/404');
  assert.equal(r('Temperature', 1), 'not-writable/403');
  assert.equal(r('SpeedSP', 900), 'ok');
  assert.equal(r('SpeedSP', '900.5'), 'ok');
  assert.equal(r('SpeedSP', 'fast'), 'type-mismatch/400');
  assert.equal(r('SpeedSP', { v: 1 }), 'type-mismatch/400');
  assert.equal(r('SpeedSP', NaN), 'non-finite/400');
  assert.equal(r('SpeedSP', Infinity), 'non-finite/400');
  assert.equal(r('SpeedSP', 'NaN'), 'non-finite/400');
  assert.equal(r('SpeedSP', 1800.5), 'out-of-range/400', 'above range.max');
  assert.equal(r('SpeedSP', -1), 'out-of-range/400', 'below range.min');
  assert.equal(r('Small', 40000), 'out-of-range/400', 'outside int16');
  assert.equal(r('BatchCount', -1), 'out-of-range/400', 'outside uint32');
  assert.equal(r('Regs', [4, 5, 6]), 'ok');
  assert.equal(r('Regs', [4, 5, 6, 7]), 'out-of-range/400', 'more elements than the array');
  assert.equal(r('Regs', [4, 'x']), 'type-mismatch/400');
  assert.equal(r('Small', [5]), 'ok', 'a one-element array for a scalar');
  assert.equal(r('Small', [5, 6]), 'type-mismatch/400');
  assert.equal(r('Flag', true), 'ok'); assert.equal(r('Flag', 'off'), 'ok'); assert.equal(r('Flag', 1), 'ok');
  assert.equal(r('Flag', 'maybe'), 'type-mismatch/400');
  assert.equal(r('Note', 12), 'ok'); assert.equal(r('Note', null), 'type-mismatch/400');
  assert.equal(r('When', '2026-12-01T00:00:00Z'), 'ok'); assert.equal(r('When', 'someday'), 'type-mismatch/400');
  /* the UI and scenarios are not held to the client rules */
  assert.ok(sim.validateWrite('Temperature', 500, 'ui').ok);
  assert.equal(sim.validateWrite('Nope', 1, 'ui').reason, 'unknown');
});

test('write() throws the reason and keeps the value; 403 / 404 unchanged', () => {
  const sim = make();
  const before = sim.get('SpeedSP').value;
  assert.throws(() => sim.write('SpeedSP', 5000, 'client'), e => e.status === 400 && e.reason === 'out-of-range' && /maximum 1800/.test(e.message));
  assert.equal(sim.get('SpeedSP').value, before);
  assert.throws(() => sim.write('Temperature', 1, 'client'), e => e.status === 403 && e.reason === 'not-writable' && e.message === 'tag Temperature is read-only');
  assert.throws(() => sim.write('Nope', 1, 'client'), e => e.status === 404 && e.message === 'no tag Nope');
  sim.write('SpeedSP', 1200, 'client');
  assert.equal(sim.get('SpeedSP').value, 1200);
});

test('writeMany applies all or none', () => {
  const sim = make();
  const out = sim.writeMany([{ id: 'SpeedSP', value: 1000 }, { id: 'Regs', value: [7, 8, 9] }, { id: 'Flag', value: true }], 'client');
  assert.deepEqual(out.map(o => o.id), ['SpeedSP', 'Regs', 'Flag']);
  assert.equal(sim.get('SpeedSP').value, 1000);
  assert.deepEqual(sim.get('Regs').value, [7, 8, 9]);
  assert.throws(() => sim.writeMany([{ id: 'SpeedSP', value: 500 }, { id: 'Regs', value: [1, 1, 1] }, { id: 'Small', value: NaN }, { id: 'Temperature', value: 2 }], 'client'), e => {
    assert.equal(e.rejected.length, 2);
    assert.deepEqual(e.rejected.map(r => r.reason), ['non-finite', 'not-writable']);
    assert.equal(e.reason, 'non-finite'); assert.equal(e.status, 400);
    return true;
  });
  assert.equal(sim.get('SpeedSP').value, 1000, 'nothing written');
  assert.deepEqual(sim.get('Regs').value, [7, 8, 9]);
});

test('rejections are counted per tag and reason; the first warns, the rest are summarized', () => {
  const lines = [];
  const sim = make(lines);
  for (let i = 0; i < 5; i++) { assert.throws(() => sim.write('SpeedSP', 9999, 'client')); }
  assert.throws(() => sim.write('Temperature', 1, 'client'));
  assert.throws(() => sim.writeMany([{ id: 'SpeedSP', value: 'x' }], 'client'));
  const v = sim.writeRejectsView();
  assert.equal(v.total, 7);
  assert.deepEqual(v.byTag, { SpeedSP: { 'out-of-range': 5, 'type-mismatch': 1 }, Temperature: { 'not-writable': 1 } });
  assert.equal(v.last.reason, 'type-mismatch');
  assert.equal(lines.filter(l => l[0] === 'warn').length, 3, 'one warning per tag/reason');
  const summary = sim.writeRejects.flush();
  assert.match(summary, /4 more rejected writes in the last 10 s: SpeedSP out-of-range ×4/);
  assert.equal(lines.at(-1)[0], 'info');
  /* still rejecting: no new warning, the next summary; quiet afterwards: the next one warns again */
  assert.throws(() => sim.write('SpeedSP', 9999, 'client'));
  assert.equal(lines.filter(l => l[0] === 'warn').length, 3);
  assert.match(sim.writeRejects.flush(), /1 more rejected write in the last 10 s/);
  assert.equal(sim.writeRejects.flush(), null);
  assert.throws(() => sim.write('SpeedSP', 9999, 'client'));
  assert.equal(lines.filter(l => l[0] === 'warn').length, 4);
  sim.stop();
});

test('the summary timer fires on its own', async () => {
  const lines = [];
  const r = new WriteRejects({ intervalMs: 30, log: (level, line) => lines.push(level + ' ' + line) });
  r.record({ id: 'A', reason: 'out-of-range', message: 'A: too big' });
  r.record({ id: 'A', reason: 'out-of-range', message: 'A: too big' });
  r.record({ id: 'A', reason: 'out-of-range', message: 'A: too big' });
  await new Promise(res => setTimeout(res, 80));
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^info 2 more rejected writes .*A out-of-range ×2/);
  r.stop();
});

test('reason maps for the protocols', () => {
  assert.equal(MODBUS_EXCEPTION['not-writable'], 2); assert.equal(MODBUS_EXCEPTION['out-of-range'], 3);
  assert.equal(OPCUA_STATUS['not-writable'], 'BadNotWritable'); assert.equal(OPCUA_STATUS['type-mismatch'], 'BadTypeMismatch'); assert.equal(OPCUA_STATUS['out-of-range'], 'BadOutOfRange');
  assert.equal(checkValue({ dataType: 'float32' }, 1e39).reason, 'out-of-range');
});

test('/api/health reports rejected writes; API errors carry the reason', async t => {
  const sim = make();
  const api = createApi(sim, {});
  await new Promise(r => api.server.listen(0, '127.0.0.1', r));
  t.after(async () => { sim.stop(); await api.close(); });
  const base = `http://127.0.0.1:${api.server.address().port}`;
  assert.throws(() => sim.write('SpeedSP', -5, 'client'));
  const h = await (await fetch(base + '/api/health')).json();
  assert.equal(h.ok, true);
  assert.equal(h.rejectedWrites.total, 1);
  assert.deepEqual(h.rejectedWrites.byTag, { SpeedSP: { 'out-of-range': 1 } });
  const r = await (await fetch(base + '/api/writes/rejected')).json();
  assert.equal(r.total, 1);
  const res = await fetch(base + '/api/tags/Nope/write', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"value":1}' });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).reason, 'unknown');
});
