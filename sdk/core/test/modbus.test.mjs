/* The shared Modbus TCP server: framing, dispatch, exceptions, atomic writes, unit policy, connection limits,
   link faults and rate-limited rejected-write logging. The client is a raw MBAP socket written here. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { Simulator } from '../src/engine.mjs';
import { createModbusServer, ModbusError } from '../src/modbus.mjs';
import { preset, APP } from './lib.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* a register map: HR 0-1 SpeedSP (float32, high word first), HR 2 Small (int16, writable), HR 3 Mode (read-only),
   HR 10-12 Regs[3]; coils 0 Flag (writable), 1 AgitatorOn (read-only) */
function makeSim() {
  const cfg = preset();
  cfg.tags.push(
    { id: 'Regs', name: 'Regs', dataType: 'int16', arrayLength: 3, writable: true, range: { min: 0, max: 1000 }, generator: { type: 'manual', value: [1, 2, 3] } },
    { id: 'Flag', name: 'Flag', dataType: 'bool', writable: true, generator: { type: 'manual', value: false } },
    { id: 'Small', name: 'Small', dataType: 'int16', writable: true, generator: { type: 'manual', value: 5 } }
  );
  const sim = new Simulator(cfg, { app: APP, quietRejects: true });
  sim.write('SpeedSP', 100, 'ui');
  return sim;
}

const f32 = v => { const b = Buffer.alloc(4); b.writeFloatBE(v); return [b.readUInt16BE(0), b.readUInt16BE(2)]; };
const unf32 = ([h, l]) => { const b = Buffer.alloc(4); b.writeUInt16BE(h, 0); b.writeUInt16BE(l, 2); return b.readFloatBE(0); };
const s16 = w => (w > 0x7FFF ? w - 0x10000 : w);

function handler(sim) {
  const HR = { 0: ['SpeedSP', 'f32', 0], 1: ['SpeedSP', 'f32', 1], 2: ['Small', 'i16'], 3: ['Mode', 'i16'], 10: ['Regs', 'i16', 0, 0], 11: ['Regs', 'i16', 0, 1], 12: ['Regs', 'i16', 0, 2] };
  const CO = { 0: 'Flag', 1: 'AgitatorOn' };
  const val = (id, idx) => { const v = sim.get(id).value; return idx === undefined ? v : v[idx]; };
  return {
    readWords(table, start, qty) {
      return Array.from({ length: qty }, (_, i) => {
        const e = HR[start + i];
        if (!e) { return 0; }
        if (e[1] === 'f32') { return f32(val(e[0]))[e[2]]; }
        return (e[3] !== undefined ? val(e[0], e[3]) : val(e[0])) & 0xFFFF;
      });
    },
    readBits(table, start, qty) { return Array.from({ length: qty }, (_, i) => !!(CO[start + i] && val(CO[start + i]))); },
    writeWords(start, values) {
      const pending = new Map();
      values.forEach((w, i) => {
        const e = HR[start + i];
        if (!e) { throw Object.assign(new ModbusError(2, `HR ${start + i} not mapped`), { address: start + i }); }
        if (e[1] === 'f32') { const cur = pending.get(e[0]) || f32(val(e[0])); cur[e[2]] = w; pending.set(e[0], cur); }
        else if (e[3] !== undefined) { const cur = pending.get(e[0]) || [...val(e[0])]; cur[e[3]] = s16(w); pending.set(e[0], cur); }
        else { pending.set(e[0], s16(w)); }
      });
      /* decode first, then one all-or-none write */
      sim.writeMany([...pending].map(([id, v]) => ({ id, value: id === 'SpeedSP' ? unf32(v) : v })), 'client');
    },
    writeBits(start, values) {
      sim.writeMany(values.map((b, i) => { const id = CO[start + i]; if (!id) { throw new ModbusError(2, 'coil not mapped'); } return { id, value: b }; }), 'client');
    },
    identity: () => ({ vendorName: 'ACME', productCode: 'X1', revision: '1.0' })
  };
}

/* raw client: one request at a time */
async function connect(port) {
  const sock = net.connect(port, '127.0.0.1');
  await new Promise((res, rej) => { sock.once('connect', res); sock.once('error', rej); });
  let buf = Buffer.alloc(0), waiting = null, tid = 0;
  sock.on('data', d => { buf = Buffer.concat([buf, d]); if (waiting && buf.length >= 6 && buf.length >= 6 + buf.readUInt16BE(4)) { const n = 6 + buf.readUInt16BE(4); const f = buf.subarray(0, n); buf = buf.subarray(n); const w = waiting; waiting = null; w(f); } });
  const closed = new Promise(res => sock.once('close', res));
  const send = (pdu, unit = 1, ms = 600) => new Promise(res => {
    const h = Buffer.alloc(7); h.writeUInt16BE(++tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(pdu.length + 1, 4); h[6] = unit;
    const timer = setTimeout(() => { waiting = null; res(null); }, ms);
    waiting = f => { clearTimeout(timer); res({ tid: f.readUInt16BE(0), unit: f[6], pdu: f.subarray(7) }); };
    sock.write(Buffer.concat([h, Buffer.from(pdu)]));
  });
  return { sock, send, closed, close: () => sock.destroy() };
}
const pdu = (fc, ...words) => { const b = Buffer.alloc(1 + words.length * 2); b[0] = fc; words.forEach((w, i) => b.writeUInt16BE(w, 1 + i * 2)); return b; };
const fc16 = (start, words) => Buffer.concat([pdu(16, start, words.length), Buffer.from([words.length * 2]), Buffer.from(words.flatMap(w => [w >> 8, w & 0xFF]))]);
const fc15 = (start, bits) => { const n = Math.ceil(bits.length / 8); const b = Buffer.alloc(n); bits.forEach((x, i) => { if (x) { b[i >> 3] |= 1 << (i & 7); } }); return Buffer.concat([pdu(15, start, bits.length), Buffer.from([n]), b]); };
const words = r => Array.from({ length: r.pdu[1] / 2 }, (_, i) => r.pdu.readUInt16BE(2 + i * 2));

let sim, srv, settings;
const rejectLines = [];
before(async () => {
  sim = makeSim();
  settings = { unit: { policy: 'any', unitId: 1 }, conn: { max: 2, whenFull: 'closeOldest' } };
  srv = await createModbusServer(sim, {
    port: 0, host: '127.0.0.1', functions: [1, 2, 3, 4, 5, 6, 15, 16, 23, 43], handler: handler(sim),
    unitPolicy: () => settings.unit, connections: () => settings.conn,
    rejectLog: (level, line) => rejectLines.push([level, line])
  });
});
after(async () => { await srv.close(); sim.stop(); });

test('reads: FC3 words, FC1 coils, transaction id and unit echoed', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  const r = await c.send(pdu(3, 0, 4), 9);
  assert.equal(r.unit, 9); assert.equal(r.pdu[0], 3);
  const w = words(r);
  assert.equal(unf32(w.slice(0, 2)), 100); assert.equal(w[2], 5);
  sim.write('Flag', true, 'ui');
  const b = await c.send(pdu(1, 0, 2));
  assert.deepEqual([...b.pdu], [1, 1, 0b01]);
});

test('exceptions: 01 unknown function, 03 bad quantity, 02 beyond 65535', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  assert.deepEqual([...(await c.send(Buffer.from([8, 0, 0, 0, 0]))).pdu], [0x88, 1]);
  assert.deepEqual([...(await c.send(pdu(3, 0, 126))).pdu], [0x83, 3]);
  assert.deepEqual([...(await c.send(pdu(3, 65535, 2))).pdu], [0x83, 2]);
  assert.deepEqual([...(await c.send(pdu(5, 0, 0x1234))).pdu], [0x85, 3]);
});

test('FC16 is all or none: a bad value or a read-only register anywhere changes nothing', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  sim.write('Small', 5, 'ui'); sim.write('Regs', [1, 2, 3], 'ui');
  /* Small = 7 is fine, Regs[0] = 2000 is out of range (0..1000) */
  let r = await c.send(fc16(10, [2000, 9, 9]));
  assert.deepEqual([...r.pdu], [0x90, 3]);
  r = await c.send(fc16(2, [7, 0]));               /* Small ok, Mode read-only */
  assert.deepEqual([...r.pdu], [0x90, 2]);
  r = await c.send(fc16(0, [...f32(Number.NaN), 7]));
  assert.deepEqual([...r.pdu], [0x90, 3], 'NaN float');
  assert.equal(sim.get('Small').value, 5);
  assert.deepEqual(sim.get('Regs').value, [1, 2, 3]);
  assert.equal(sim.get('SpeedSP').value, 100);
  r = await c.send(fc16(0, [...f32(250), 7]));
  assert.equal(r.pdu[0], 16);
  assert.equal(sim.get('SpeedSP').value, 250); assert.equal(sim.get('Small').value, 7);
});

test('FC15 is all or none; FC5 and FC6 single writes', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  sim.write('Flag', false, 'ui');
  assert.deepEqual([...(await c.send(fc15(0, [true, true]))).pdu], [0x8F, 2]);
  assert.equal(sim.get('Flag').value, false, 'coil 0 not written when coil 1 is read-only');
  assert.equal((await c.send(pdu(5, 0, 0xFF00))).pdu[0], 5);
  assert.equal(sim.get('Flag').value, true);
  assert.equal((await c.send(pdu(6, 2, 0xFFFE))).pdu[0], 6);
  assert.equal(sim.get('Small').value, -2);
});

test('FC23 writes first, then reads; FC43 device identification', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  const req = Buffer.concat([pdu(23, 10, 3, 10, 1), Buffer.from([2, 0, 42])]);
  const r = await c.send(req);
  assert.equal(r.pdu[0], 23);
  assert.deepEqual(words(r), [42, 2, 3]);
  const id = await c.send(Buffer.from([43, 14, 1, 0]));
  assert.equal(id.pdu[0], 43); assert.equal(id.pdu[6], 3);
  assert.match(id.pdu.toString('latin1'), /ACME/);
});

test('rejected writes: counted per register, first warns, then a summary', async t => {
  const c = await connect(srv.port); t.after(() => c.close());
  srv.rejects.flush(); rejectLines.length = 0;
  for (let i = 0; i < 4; i++) { await c.send(pdu(6, 50, 1)); }      /* unmapped HR 50 → 02 */
  assert.equal(rejectLines.filter(l => l[0] === 'warn').length, 1);
  assert.match(rejectLines[0][1], /unit 1 holding register 50/);
  assert.match(srv.rejects.flush(), /3 more rejected writes .*holding register 50 exception 02 ×3/);
  /* value rejections are counted by the simulator per tag */
  assert.ok(sim.writeRejectsView().byTag.Regs['out-of-range'] >= 1);
});

test('unit policy strict ignores other unit ids', async t => {
  const c = await connect(srv.port); t.after(() => { c.close(); settings.unit = { policy: 'any', unitId: 1 }; });
  settings.unit = { policy: 'strict', unitId: 3 };
  assert.equal(await c.send(pdu(3, 0, 1), 1, 300), null);
  assert.equal((await c.send(pdu(3, 0, 1), 3)).pdu[0], 3);
});

test('custom unit resolution: no reply, exception, or a resolved unit', async () => {
  const s2 = makeSim();
  const seen = [];
  const srv2 = await createModbusServer(s2, {
    port: 0, host: '127.0.0.1', handler: { ...handler(s2), readWords: (t, st, q, req) => { seen.push(req.unit); return new Array(q).fill(req.unitId); } },
    unitFirst: false,
    unit: unitId => (unitId === 0 ? null : unitId === 9 ? { exception: 0x0B, why: 'no answer' } : { unit: 'U' + unitId }),
    rejectLog: () => {}
  });
  const c = await connect(srv2.port);
  assert.equal(await c.send(pdu(3, 0, 1), 0, 300), null);
  assert.deepEqual([...(await c.send(pdu(3, 0, 1), 9)).pdu], [0x83, 0x0B]);
  assert.deepEqual(words(await c.send(pdu(3, 0, 1), 4)), [4]);
  assert.deepEqual(seen, ['U4']);
  c.close(); await srv2.close(); s2.stop();
});

test('connection limit: closeOldest drops the oldest, refuse closes the new one', async () => {
  const a = await connect(srv.port), b = await connect(srv.port);
  await sleep(50);
  const c = await connect(srv.port);
  await a.closed;
  assert.equal((await c.send(pdu(3, 0, 1))).pdu[0], 3);
  b.close(); c.close(); await sleep(50);
  settings.conn = { max: 1, whenFull: 'refuse' };
  const d = await connect(srv.port);
  await sleep(30);
  const e = await connect(srv.port);
  await e.closed;
  assert.equal((await d.send(pdu(3, 0, 1))).pdu[0], 3, 'the existing connection keeps working');
  d.close();
  settings.conn = { max: 2, whenFull: 'closeOldest' };
  await sleep(50);
});

test('bad MBAP closes the connection', async () => {
  const c = await connect(srv.port);
  c.sock.write(Buffer.from([0, 1, 0, 7, 0, 6, 1, 3, 0, 0, 0, 1]));   /* protocol id 7 */
  await c.closed;
});

test('link faults: protocolError answers 04, latency delays, powerOff closes the port, commLoss answers nothing', async () => {
  let c = await connect(srv.port);
  const pe = sim.injectFault({ target: 'device', type: 'protocolError', params: { rate: 1 } });
  assert.deepEqual([...(await c.send(pdu(3, 0, 1))).pdu], [0x83, 4]);
  sim.clearFault(pe.id);
  const lat = sim.injectFault({ target: 'device', type: 'latency', params: { ms: 150, jitterMs: 0 } });
  const t0 = Date.now();
  await c.send(pdu(3, 0, 1));
  assert.ok(Date.now() - t0 >= 140);
  sim.clearFault(lat.id);
  const cl = sim.injectFault({ target: 'device', type: 'commLoss' });
  await c.closed;
  sim.clearFault(cl.id);
  await sleep(30);
  c = await connect(srv.port);
  const off = sim.injectFault({ target: 'device', type: 'powerOff' });
  await c.closed;
  await sleep(30);
  assert.equal(srv.listening, false);
  sim.clearFault(off.id);
  await sleep(50);
  assert.equal(srv.listening, true);
  c = await connect(srv.port);
  assert.equal((await c.send(pdu(3, 0, 1))).pdu[0], 3);
  c.close();
});
