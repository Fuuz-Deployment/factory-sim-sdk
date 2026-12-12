import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../src/engine.mjs';
import { coerceScalar } from '../src/types.mjs';
import { csvToTags, tagsToCsv, validateConfig, normalizeConfig } from '../src/config.mjs';
import { fakeClock, preset, APP } from './lib.mjs';

const make = (cfg = preset(), extra = {}) => { const clock = fakeClock(); return new Simulator(cfg, { app: APP, clock, ...extra }); };

test('the template preset validates', () => {
  assert.deepEqual(validateConfig(normalizeConfig(preset())), []);
});

test('coercion keeps every type in range', () => {
  assert.equal(coerceScalar('int16', 40000), 32767);
  assert.equal(coerceScalar('int16', -3.6), -4);
  assert.equal(coerceScalar('uint8', -1), 0);
  assert.equal(coerceScalar('bool', 0.7), true);
  assert.equal(coerceScalar('bool', 'false'), false);
  assert.equal(coerceScalar('float32', 0.1), Math.fround(0.1));
  assert.equal(coerceScalar('string', 'abcdef', 3), 'abc');
  assert.equal(coerceScalar('datetime', '2026-11-28T00:00:00Z'), Date.UTC(2026, 10, 28));
});

test('tags update at their own rates (device, group, per-tag)', () => {
  const sim = make();
  const seen = new Map();
  sim.on('values', b => { for (const v of b) { seen.set(v.id, (seen.get(v.id) || 0) + 1); } });
  sim.advance(10000);
  /* Speed is in the 200 ms group; it changes on nearly every update (noise) */
  assert.ok(seen.get('Speed') >= 45, 'Speed updates ~50 times in 10 s, got ' + seen.get('Speed'));
  /* Pressure is on the 1 s device rate and changes every update (sine) */
  assert.ok(seen.get('Pressure') >= 9 && seen.get('Pressure') <= 11, 'Pressure ~10, got ' + seen.get('Pressure'));
  /* Recipe is in the 5 s group and constant for 30 min: at most its first update counts */
  assert.ok((seen.get('Recipe') || 0) <= 1);
});

test('same seed, same values; different seed, different values', () => {
  const run = seed => { const c = preset(); c.device.seed = seed; const s = make(c); s.advance(5000); return s.get('Temperature').value; };
  assert.equal(run('a'), run('a'));
  assert.notEqual(run('a'), run('b'));
});

test('generators: expr follows the setpoint, follow lags, counter counts only when running', () => {
  const sim = make();
  sim.advance(3000);
  assert.ok(Math.abs(sim.get('Speed').value - 1200) < 20, 'Speed tracks SpeedSP');
  sim.write('SpeedSP', 600, 'client');
  sim.advance(500);
  assert.ok(Math.abs(sim.get('Speed').value - 600) < 20);
  /* MotorCurrent follows Speed*0.025+1.5 with tau 2 s, so right after the step it is still above the new target */
  assert.ok(sim.get('MotorCurrent').value > 600 * 0.025 + 1.5);
  sim.advance(20000);
  assert.ok(Math.abs(sim.get('MotorCurrent').value - (600 * 0.025 + 1.5)) < 0.6);
  const c0 = sim.get('BatchCount').value;
  sim.advance(60000);
  assert.ok(sim.get('BatchCount').value >= c0 + 2, 'counter advanced');
  sim.setState('Idle');
  const c1 = sim.get('BatchCount').value;
  sim.advance(60000);
  assert.equal(sim.get('BatchCount').value, c1, 'counter holds while Idle');
  assert.equal(sim.get('Mode').value, 2);
  assert.equal(sim.get('State').value, 'Idle');
});

test('noise never carries a value across its range (a stopped mixer reads 0, not -1.2)', () => {
  const sim = make();
  let min = Infinity, max = -Infinity;
  sim.on('values', b => { for (const v of b) { if (v.id === 'Speed') { min = Math.min(min, v.value); max = Math.max(max, v.value); } } });
  sim.write('SpeedSP', 0, 'client');
  sim.advance(20000);
  assert.ok(min >= 0, 'Speed at 0 rpm never reads below its range minimum, got ' + min);
  sim.write('SpeedSP', 1800, 'client');
  sim.advance(20000);
  assert.ok(max <= 1800, 'Speed at 1800 rpm never reads above its range maximum, got ' + max);
  assert.ok(max > 1790, 'noise still applies inside the range');
});

test('time factor speeds up process dynamics but not update cadence', () => {
  const c = preset(); c.device.timeFactor = 60;
  const sim = make(c);
  let n = 0;
  sim.on('values', b => { if (b.some(v => v.id === 'Pressure')) { n++; } });
  sim.advance(10000);
  assert.ok(n >= 9 && n <= 11, 'still ~1 update per second');
  assert.ok(sim.simT >= 599 && sim.simT <= 601, '10 s real = 600 s simulated');
});

test('array tags hold one value per element', () => {
  const sim = make();
  sim.advance(1500);
  const v = sim.get('ValvePositions').value;
  assert.equal(v.length, 4);
  assert.ok(v.every(x => Number.isInteger(x) && x >= 0 && x <= 100));
});

test('writes: read-only refused for clients, counter reset, coercion', () => {
  const sim = make();
  assert.throws(() => sim.write('Temperature', 1, 'client'), e => e.status === 403);
  sim.write('Temperature', 1, 'ui');   /* the UI may write anything */
  sim.advance(60000);
  sim.write('BatchCount', 0, 'client');
  assert.equal(sim.get('BatchCount').value, 0);
  sim.write('SpeedSP', '900.5', 'client');
  assert.equal(sim.get('SpeedSP').value, Math.fround(900.5));
});

test('tag faults: stuck, offset, quality, nan, flatline; clearing restores', () => {
  const sim = make();
  sim.advance(2000);
  const f = sim.injectFault({ target: 'Pressure', type: 'stuck' });
  const stuck = sim.get('Pressure').value;
  sim.advance(5000);
  assert.equal(sim.get('Pressure').value, stuck);
  sim.clearFault(f.id);
  sim.advance(2000);
  assert.notEqual(sim.get('Pressure').value, stuck);

  sim.injectFault({ target: 'Level', type: 'offset', params: { value: 1000 } });
  sim.advance(1100);
  assert.ok(sim.get('Level').value > 1000);
  sim.clearFaults('Level');

  sim.injectFault({ target: 'Temperature', type: 'quality', params: { quality: 'uncertain' } });
  sim.advance(1100);
  assert.equal(sim.get('Temperature').quality, 'uncertain');
  sim.clearFaults();
  sim.advance(1100);
  assert.equal(sim.get('Temperature').quality, 'good');

  sim.injectFault({ target: 'Pressure', type: 'nan' });
  sim.advance(1100);
  assert.ok(Number.isNaN(sim.get('Pressure').value));
  sim.clearFaults();

  sim.injectFault({ target: 'Speed', type: 'flatline', params: { value: 0 }, durationS: 3 });
  sim.advance(500);
  assert.equal(sim.get('Speed').value, 0);
  sim.advance(4000);
  assert.equal(sim.faults.list().length, 0, 'timed fault expired');
  assert.ok(sim.get('Speed').value > 100);
});

test('device faults drive link() and the run state', () => {
  const sim = make();
  const links = [];
  sim.on('link', l => links.push(l));
  assert.deepEqual([sim.link().powered, sim.link().accept, sim.link().up, sim.link().running], [true, true, true, true]);
  const off = sim.injectFault({ target: 'device', type: 'powerOff' });
  assert.equal(sim.link().powered, false);
  assert.equal(sim.link().running, false);
  assert.equal(links.length, 1);
  sim.clearFault(off.id);
  sim.injectFault({ target: 'device', type: 'latency', params: { ms: 200, jitterMs: 0 } });
  assert.equal(sim.link().latencyMs, 200);
  sim.injectFault({ target: 'device', type: 'protocolError', params: { rate: 1 } });
  assert.equal(sim.link().error, true);
  sim.clearFaults();
  sim.injectFault({ target: 'device', type: 'flap', params: { upS: 2, downS: 1 } });
  sim.advance(1000); assert.equal(sim.link().up, true);
  sim.advance(1500); assert.equal(sim.link().up, false);
  sim.advance(1000); assert.equal(sim.link().up, true);
});

test('STOP freezes values but accepts writes', () => {
  const sim = make();
  sim.advance(2000);
  sim.setDevice({ run: 'stop' });
  const p = sim.get('Pressure').value;
  sim.advance(10000);
  assert.equal(sim.get('Pressure').value, p);
  sim.write('SpeedSP', 100, 'client');
  assert.equal(sim.get('SpeedSP').value, 100);
  sim.setDevice({ run: 'run' });
  sim.advance(2000);
  assert.notEqual(sim.get('Pressure').value, p);
});

test('limit alarms: raise, deadband, ack, removal', () => {
  const c = preset();
  c.tags.find(t => t.id === 'Temperature').generator = { type: 'manual', value: 65 };
  const sim = make(c);
  sim.advance(1100);
  sim.write('Temperature', 73, 'ui');
  const hi = () => sim.alarms.list().find(a => a.limitType === 'hi' && a.tagId === 'Temperature');
  assert.ok(hi()?.active, 'hi raised');
  sim.write('Temperature', 71.8, 'ui');
  assert.ok(hi().active, 'still active inside the deadband');
  sim.write('Temperature', 71.0, 'ui');
  assert.equal(hi().active, false, 'cleared below limit - deadband');
  sim.ackAlarm(hi().key);
  assert.equal(hi(), undefined, 'cleared + acked = gone');
});

test('alarm delay: the condition must hold for delayS', () => {
  const c = preset();
  c.tags.find(t => t.id === 'MotorCurrent').generator = { type: 'manual', value: 10 };
  const sim = make(c);
  sim.write('MotorCurrent', 50, 'ui');
  const a = () => sim.alarms.list().find(x => x.tagId === 'MotorCurrent');
  assert.equal(a(), undefined, 'not yet (delay 3 s)');
  sim.advance(3500);
  assert.ok(a()?.active);
});

test('catalog alarms and model-state alarms', () => {
  const sim = make();
  sim.raiseAlarm('LOW_AIR');
  assert.ok(sim.alarms.list().find(a => a.id === 'LOW_AIR' && a.active));
  sim.clearAlarm('LOW_AIR');
  sim.ackAlarm('LOW_AIR');
  assert.equal(sim.alarms.list().find(a => a.id === 'LOW_AIR'), undefined);
  assert.throws(() => sim.raiseAlarm('NOPE'), e => e.status === 404);
  sim.setState('Fault');
  assert.ok(sim.alarms.list().find(a => a.id === 'MOTOR_OVERLOAD' && a.active), 'Fault state raises its alarm');
  sim.setState('Running');
  assert.equal(sim.alarms.list().find(a => a.id === 'MOTOR_OVERLOAD').active, false);
});

test('the state model moves on its own and can be held', () => {
  const sim = make();
  const states = new Set();
  sim.on('state', e => states.add(e.state));
  sim.setDevice({ timeFactor: 100 });
  sim.advance(600000);
  assert.ok(states.size >= 2, 'visited several states: ' + [...states]);
  sim.setState('Idle', true);
  sim.advance(600000);
  assert.equal(sim.model.state, 'Idle', 'held');
  sim.releaseState();
  sim.advance(600000);
  assert.ok(sim.model.state !== 'Idle' || states.size > 1);
});

test('scenarios run on simulated time and stopping clears their faults', () => {
  const sim = make();
  sim.runScenario('sensor-failure');
  assert.equal(sim.faults.list().length, 1);
  sim.advance(61000);
  assert.equal(sim.faults.list().length, 2);
  sim.stopScenario('sensor-failure');
  assert.equal(sim.faults.list().length, 0);

  sim.runScenario('estop');
  assert.equal(sim.isRunning(), false);
  assert.ok(sim.alarms.list().find(a => a.id === 'ESTOP'));
  sim.advance(36000);
  assert.equal(sim.isRunning(), true);
  assert.equal(sim.scenarios.list(sim.simT).length, 0, 'finished');
});

test('random faults start and clear themselves', () => {
  const c = preset();
  c.randomFaults = [{ target: 'Pressure', type: 'offset', params: { value: 5 }, mtbfS: 10, durationS: 5 }];
  const sim = make(c);
  let started = 0, ended = 0;
  sim.on('fault', e => { if (e.op === 'started') { started++; } if (e.op === 'ended') { ended++; } });
  sim.advance(120000);
  assert.ok(started >= 3, 'several onsets: ' + started);
  assert.ok(ended >= started - 1);
});

test('live edits: add, update keeps value, remove, follow guard, structure events', () => {
  const sim = make();
  const ops = [];
  sim.on('structure', e => ops.push(e.op));
  sim.addTag({ id: 'Flow', name: 'Tank.Flow', dataType: 'float32', generator: { type: 'constant', value: 12.5 } });
  sim.advance(1100);
  assert.equal(sim.get('Flow').value, 12.5);
  assert.throws(() => sim.addTag({ id: 'Flow' }), e => e.status === 409);
  assert.throws(() => sim.addTag({ id: '9bad' }), e => e.status === 400);
  sim.advance(60000);
  const n = sim.get('BatchCount').value;
  sim.updateTag('BatchCount', { description: 'batches since reset' });
  assert.equal(sim.get('BatchCount').value, n, 'edit does not reset the counter');
  assert.throws(() => sim.removeTag('Speed'), e => e.status === 409, 'MotorCurrent follows Speed');
  sim.removeTag('Flow');
  assert.equal(sim.get('Flow'), null);
  assert.deepEqual(ops, ['add', 'update', 'remove']);
});

test('device rename and identity edits emit device events and persist', () => {
  const sim = make();
  let dev = null, saves = 0;
  sim.on('device', e => { dev = e; });
  sim.on('config', () => saves++);
  sim.setDevice({ name: 'MIXER-7', identity: { serial: 'X1' } });
  assert.equal(dev.device.name, 'MIXER-7');
  assert.equal(dev.device.identity.serial, 'X1');
  assert.equal(dev.device.identity.vendor, 'Example Co', 'identity is merged');
  assert.ok(saves >= 1);
  assert.throws(() => sim.setDevice({ updateMs: 10 }), e => e.status === 400);
});

test('app address validation is enforced', () => {
  const validateAddress = t => (t.address?.path ? [] : ['path is required']);
  const sim = make(preset(), { validateAddress });
  assert.throws(() => sim.addTag({ id: 'X', dataType: 'bool' }), e => /path is required/.test(e.message));
  sim.addTag({ id: 'X', dataType: 'bool', address: { path: 'A/X' } });
});

test('CSV round trip', () => {
  const tags = preset().tags;
  const back = csvToTags(tagsToCsv(normalizeConfig({ tags }).tags));
  assert.equal(back.length, tags.length);
  const s = back.find(t => t.id === 'Speed');
  assert.equal(s.group, 'fast');
  assert.deepEqual(s.generator, { type: 'expr', expr: "state == 'Running' ? SpeedSP : 0" });
  assert.equal(back.find(t => t.id === 'ValvePositions').arrayLength, 4);
  assert.equal(back.find(t => t.id === 'MotorCurrent').alarms[0].limit, 40);
});

test('import replace and invalid config are rejected cleanly', () => {
  const sim = make();
  sim.importTags([{ id: 'Only', dataType: 'int32', generator: { type: 'constant', value: 7 } }], 'replace');
  assert.equal(sim.tags().length, 1);
  const bad = preset(); bad.tags[0].dataType = 'complex';
  assert.throws(() => sim.importConfig(bad), e => e.status === 400 && Array.isArray(e.details));
  assert.equal(sim.tags().length, 1, 'a rejected import leaves the running config alone');
});

test('app settings: validated, merged or replaced, emitted, exported', () => {
  const validateSettings = s => (s.wordOrder && !['lowFirst', 'highFirst'].includes(s.wordOrder) ? ['wordOrder must be lowFirst or highFirst'] : []);
  const c = preset(); c.settings = { wordOrder: 'lowFirst', unitId: 1 };
  const sim = make(c, { validateSettings });
  let ev = null;
  sim.on('settings', e => { ev = e; });
  assert.deepEqual(sim.setSettings({ wordOrder: 'highFirst' }), { wordOrder: 'highFirst', unitId: 1 });
  assert.equal(ev.prev.wordOrder, 'lowFirst');
  assert.throws(() => sim.setSettings({ wordOrder: 'middle' }), e => e.status === 400);
  assert.deepEqual(sim.setSettings({ unitId: 2 }, true), { unitId: 2 });
  assert.deepEqual(sim.exportConfig().settings, { unitId: 2 });
});

test('array tags keep per-element literal values through updates and edits', () => {
  const sim = make();
  sim.addTag({ id: 'Regs', dataType: 'int16', arrayLength: 4, generator: { type: 'manual', value: [1, 2, 3, 4] } });
  sim.advance(2100);
  assert.deepEqual(sim.get('Regs').value, [1, 2, 3, 4]);
  sim.write('Regs', [5, 6, 7, 8], 'ui');
  sim.updateTag('Regs', { description: 'edited' });
  sim.advance(2100);
  assert.deepEqual(sim.get('Regs').value, [5, 6, 7, 8]);
});

test('scenario steps can change app settings; validateAddress sees the other tags and settings', () => {
  const seen = [];
  const validateAddress = (t, ctx) => { seen.push(ctx); return []; };
  const c = preset(); c.settings = { putGet: true };
  c.scenarios.push({ id: 'block', steps: [{ atS: 0, action: 'settings', settings: { putGet: false } }, { atS: 5, action: 'settings', settings: { putGet: true } }] });
  const sim = make(c, { validateAddress });
  assert.ok(seen.length && Array.isArray(seen[0].tags) && seen[0].settings.putGet === true);
  sim.addTag({ id: 'Z', dataType: 'bool' });
  assert.ok(!seen.at(-1).tags.some(t => t.id === 'Z') && seen.at(-1).tags.length === c.tags.length);
  sim.runScenario('block');
  assert.equal(sim.cfg.settings.putGet, false);
  sim.advance(5100);
  assert.equal(sim.cfg.settings.putGet, true);
});
