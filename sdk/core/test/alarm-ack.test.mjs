/* Alarm acknowledgment from a client over the device protocol: Fuuz writes the ack tag, the simulator acks. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../src/engine.mjs';
import { fakeClock, APP } from './lib.mjs';

const cfg = () => ({
  device: { name: 'LINE-01', updateMs: 100 },
  tags: [
    { id: 'Temp', dataType: 'float32', generator: { type: 'manual', value: 20 }, alarms: [{ id: 'HiTemp', type: 'hi', limit: 80, code: 'T-HI' }] },
    { id: 'Alarm_Ack', dataType: 'string', writable: true, generator: { type: 'manual', value: '' } },
    { id: 'Alarm_AckCode', dataType: 'uint32', writable: true, generator: { type: 'manual', value: 0 } },
    { id: 'Alarm_AckAll', dataType: 'bool', writable: true, generator: { type: 'manual', value: false } },
    { id: 'Count', dataType: 'uint32', generator: { type: 'manual', value: 0 } }
  ],
  alarms: [{ id: 'Jam', code: 101, text: 'Conveyor jam', severity: 700 }, { id: 'Door', code: 102, text: 'Guard door open' }],
  alarmAck: { tag: 'Alarm_Ack', allTag: 'Alarm_AckAll' }
});
const make = (c = cfg()) => { const sim = new Simulator(c, { app: APP, clock: fakeClock() }); sim.advance(100); const ev = []; sim.on('alarm', e => ev.push(e)); return { sim, ev }; };

test('writing a catalog id, a code or a limit id acks the alarm and resets the tag', () => {
  const { sim, ev } = make();
  sim.raiseAlarm('Jam'); sim.raiseAlarm('Door');
  sim.write('Temp', 90, 'ui');
  assert.equal(sim.alarms.list().filter(a => !a.acked).length, 3);
  sim.write('Alarm_Ack', 'Jam', 'client');
  assert.equal(sim.get('Alarm_Ack').value, '');
  assert.ok(sim.alarms.list().find(a => a.id === 'Jam').acked);
  sim.write('Alarm_Ack', '102', 'client');               /* by code */
  assert.ok(sim.alarms.list().find(a => a.id === 'Door').acked);
  sim.write('Alarm_Ack', 'T-HI', 'client');              /* limit alarm, by code */
  assert.ok(sim.alarms.list().find(a => a.kind === 'limit').acked);
  assert.deepEqual(ev.filter(e => e.op === 'acked').map(e => e.alarm.id), ['Jam', 'Door', 'HiTemp']);
  sim.write('Alarm_Ack', 'Nope', 'client');
  assert.match(sim.log.entries.at(-1).summary, /no unacknowledged alarm matches/);
});

test('a numeric ack tag takes the code; the all tag acks everything and drops back to false', () => {
  const c = cfg(); c.alarmAck = { tag: 'Alarm_AckCode', allTag: 'Alarm_AckAll' };
  const { sim } = make(c);
  sim.raiseAlarm('Jam'); sim.raiseAlarm('Door');
  sim.write('Alarm_AckCode', 101, 'client');
  assert.equal(sim.get('Alarm_AckCode').value, 0);
  assert.deepEqual(sim.alarms.list().map(a => [a.id, a.acked]), [['Jam', true], ['Door', false]]);
  sim.write('Alarm_AckAll', true, 'client');
  assert.equal(sim.get('Alarm_AckAll').value, false);
  assert.ok(sim.alarms.list().every(a => a.acked));
  sim.clearAlarm('Jam');
  assert.equal(sim.alarms.list().find(a => a.id === 'Jam'), undefined);   /* cleared and acked: gone */
});

test('validation and guards: wrong types refused, ack tags cannot be removed or made read-only, export keeps them', () => {
  const { sim } = make();
  assert.throws(() => sim.setAlarmAck({ tag: 'Alarm_AckAll' }), e => e.status === 400 && /string or numeric/.test(e.message));
  assert.throws(() => sim.setAlarmAck({ allTag: 'Alarm_Ack' }), /bool tag/);
  assert.throws(() => sim.setAlarmAck({ tag: 'Count' }), /writable/);
  assert.throws(() => sim.setAlarmAck({ tag: 'Nope' }), /no tag Nope/);
  assert.throws(() => sim.removeTag('Alarm_Ack'), e => e.status === 409 && /alarm acknowledgment/.test(e.message));
  assert.throws(() => sim.updateTag('Alarm_AckAll', { writable: false }), e => e.status === 400 && /alarm acknowledgment/.test(e.message));
  assert.deepEqual(sim.exportConfig().alarmAck, { tag: 'Alarm_Ack', allTag: 'Alarm_AckAll' });
  assert.deepEqual(sim.setAlarmAck({}), {});
  const r = sim.importTags([{ id: 'Other', dataType: 'uint32' }], 'replace');
  assert.equal(r.tags, 1);
});
