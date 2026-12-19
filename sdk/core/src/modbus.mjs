/*
 * modbus.mjs — the shared Modbus TCP server: MBAP framing, function-code dispatch, exception replies,
 * connection limits, unit-id policy, link faults and decoded logging. The register map stays in the app:
 * it hands in a small handler and this module does the wire.
 *
 *   const server = await createModbusServer(sim, {
 *     port: 502, host: '0.0.0.0',
 *     functions: [1, 2, 3, 4, 5, 6, 15, 16],                 // + 23 (read/write multiple), 43 (device id)
 *     handler: {
 *       readBits(table, start, qty, req)   → boolean[]       // table 'coil' | 'discreteInput'
 *       readWords(table, start, qty, req)  → number[]        // table 'holdingRegister' | 'inputRegister'
 *       writeBits(start, values, req)                         // boolean[]; all or nothing
 *       writeWords(start, values, req)                        // number[];  all or nothing
 *       identity?(req) → { vendorName, productCode, revision, vendorUrl, productName, modelName, userApplicationName }
 *     },
 *     unitPolicy: () => ({ policy: 'any' | 'strict', unitId: 1 }),        // or unit: (unitId, req) => …
 *     connections: () => ({ max: 8, whenFull: 'closeOldest' | 'refuse', idleTimeoutS: 0 })
 *   });
 *
 * Handlers throw ModbusError(code, why) for an exception reply: 02 illegal address, 03 illegal value, 04 device
 * failure. An Error with a write `reason` (what sim.write / sim.writeMany throw) maps through MODBUS_EXCEPTION
 * (unknown / not-writable → 02, type-mismatch / non-finite / out-of-range → 03). Anything else is 04.
 * A write handler must decode and validate every value of the request first (sim.validateWrite, or one
 * sim.writeMany for the whole request) and write only when all pass, so a refused request changes nothing.
 *
 * req = { client, unitId, unit, fc, pdu, start?, qty? }: unit is what the unit policy resolved.
 *
 * Unit-id policy. unitPolicy() 'any' answers every unit id, 'strict' ignores (no reply) ids other than
 * unitId. For more (a gateway with several serial units) pass unit(unitId, req), sync or async, returning
 *   true | undefined        answer as this unit id          { unit, unitId? }   answer, req.unit = unit
 *   null | false            no reply                         { exception, why }  answer with that exception
 * unitFirst (default true) resolves the unit before the link faults; false resolves it after the latency.
 *
 * Link faults (sim.link()): not powered closes the port, commLoss / flap drop connections and answer nothing,
 * refuse closes new connections, latency delays each reply, protocolError answers 04.
 *
 * Hooks: onException(req, code, why) (e.g. raise a controller alarm), afterReply(req, out) → Promise (e.g. serial
 * bus time behind a gateway), limits (object or req => object: readBits readWords writeBits writeWords
 * rwReadWords rwWriteWords), exceptionText 'hex' (0B) | 'dec' (11), unsupported (the 01 reason text).
 *
 * Rejected writes (exceptions 02 / 03 on a write function) are counted per unit / table / register and logged
 * rate-limited: the first per register at once, the rest as one summary every 10 s (server.rejects.view()).
 */
import net from 'node:net';
import { MODBUS_EXCEPTION, WriteRejects } from './writes.mjs';

export class ModbusError extends Error { constructor(code, msg) { super(msg || 'exception ' + code); this.code = code; } }

export const MODBUS_FUNCTIONS = { 1: 'Read Coils', 2: 'Read Discrete Inputs', 3: 'Read Holding Registers', 4: 'Read Input Registers', 5: 'Write Single Coil', 6: 'Write Single Register', 15: 'Write Multiple Coils', 16: 'Write Multiple Registers', 23: 'Read/Write Multiple Registers', 43: 'Read Device Identification' };
const TABLE = { 1: 'coil', 2: 'discreteInput', 3: 'holdingRegister', 4: 'inputRegister' };
const WRITE_FCS = new Set([5, 6, 15, 16, 23]);
const DEFAULT_LIMITS = { readBits: 2000, readWords: 125, writeBits: 1968, writeWords: 123, rwReadWords: 125, rwWriteWords: 121 };
const DEVICE_ID_OBJECTS = ['vendorName', 'productCode', 'revision', 'vendorUrl', 'productName', 'modelName', 'userApplicationName'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function describePdu(fc, pdu) {
  if (fc === 43) { return `FC43/${pdu[1]} Read Device Identification code ${pdu[2]} object ${pdu[3]}`; }
  if (pdu.length < 5) { return `FC${fc}`; }
  const a = pdu.readUInt16BE(1), q = pdu.readUInt16BE(3);
  if (fc <= 4 || fc === 15 || fc === 16) { return `FC${fc} ${MODBUS_FUNCTIONS[fc]} @${a} x${q}`; }
  if (fc === 5) { return `FC5 Write Single Coil @${a} = ${q === 0xFF00 ? 'ON' : q === 0 ? 'OFF' : '0x' + q.toString(16)}`; }
  if (fc === 6) { return `FC6 Write Single Register @${a} = ${q}`; }
  if (fc === 23 && pdu.length >= 9) { return `FC23 Read/Write Multiple Registers read @${a} x${q} write @${pdu.readUInt16BE(5)} x${pdu.readUInt16BE(7)}`; }
  return `FC${fc}`;
}

/* FC43 / MEI 14 reply: basic (1: objects 0-2), regular (2: 0-6), extended (3: answered at the regular level),
   specific (4: one object, 02 when it is not there) */
export function deviceIdReply(identity, pdu) {
  const code = pdu[2], first = pdu[3];
  const objs = DEVICE_ID_OBJECTS.map((k, i) => [i, String(identity?.[k] ?? '')]).filter(([, v]) => v !== '');
  let pick;
  if (code === 1) { pick = objs.filter(([i]) => i <= 2); }
  else if (code === 2 || code === 3) { pick = objs.filter(([i]) => i <= 6); }
  else if (code === 4) { pick = objs.filter(([i]) => i === first); if (!pick.length) { throw new ModbusError(2, 'object ' + first + ' not available'); } }
  else { throw new ModbusError(3, 'read device id code ' + code); }
  if (code !== 4) { pick = pick.filter(([i]) => i >= first); if (!pick.length) { pick = objs.filter(([i]) => i <= (code === 1 ? 2 : 6)); } }
  const body = pick.map(([i, v]) => { const b = Buffer.from(v, 'latin1'); return Buffer.concat([Buffer.from([i, b.length]), b]); });
  const conformity = objs.some(([i]) => i > 2) ? 0x82 : 0x81;
  return Buffer.concat([Buffer.from([43, 14, code, conformity, 0, 0, pick.length]), ...body]);
}

export async function createModbusServer(sim, opts = {}) {
  const handler = opts.handler || {};
  let port = opts.port ?? +(process.env.PROTOCOL_PORT || 502);
  const host = opts.host || '0.0.0.0';
  const label = opts.protocol || 'Modbus TCP';
  const excText = code => (opts.exceptionText === 'dec' ? String(code).padStart(2, '0') : code.toString(16).padStart(2, '0').toUpperCase());
  const functionsFor = req => (typeof opts.functions === 'function' ? opts.functions(req) : opts.functions) || [1, 2, 3, 4, 5, 6, 15, 16];
  const limitsFor = req => ({ ...DEFAULT_LIMITS, ...(typeof opts.limits === 'function' ? opts.limits(req) : opts.limits || {}) });
  const connCfg = () => ({ max: 8, whenFull: 'closeOldest', idleTimeoutS: 0, ...(opts.connections?.() || {}) });
  const unitFirst = opts.unitFirst !== false;
  const conns = new Map();       /* socket -> client handle, insertion order = age */
  let server = null;

  const rejects = new WriteRejects({
    intervalMs: opts.rejectLogMs ?? 10000,
    log: opts.rejectLog || ((level, line) => { sim.log.add({ dir: level === 'warn' ? 'error' : 'info', summary: line }); if (opts.quietRejects !== true) { console.warn(`[${sim.app.id}] ${line}`); } })
  });

  const log = (client, dir, summary, detail = null) => { if (sim.log.on) { sim.log.add({ dir, client: client?.id ?? null, summary, detail }); } };

  function exception(req, code, why) {
    req.client.error(`exception ${excText(code)} on FC${req.fc}: ${why}`);
    if (WRITE_FCS.has(req.fc) && (code === 2 || code === 3) && !req.counted) {
      const where = req.at ?? req.start;
      const id = `unit ${req.unitId} ${req.fc === 5 || req.fc === 15 ? 'coil' : 'holding register'} ${where}`;
      rejects.record({ id, reason: 'exception ' + excText(code), message: `${id}: ${why}`, source: 'FC' + req.fc });
    }
    try { opts.onException?.(req, code, why); } catch { /* a hook never breaks the reply */ }
    const b = Buffer.from([(req.fc | 0x80) & 0xFF, code]);
    b.why = why;
    return b;
  }

  async function resolveUnit(req) {
    if (opts.unit) { return opts.unit(req.unitId, req); }
    const p = opts.unitPolicy?.() || { policy: 'any' };
    if (p.policy === 'strict' && req.unitId !== +p.unitId) { log(req.client, 'error', `unit ${req.unitId} ignored (strict, expecting ${p.unitId})`); return null; }
    return true;
  }

  /* → a PDU Buffer, or null for no reply */
  async function handle(client, unitId, pdu) {
    const req = { client, unitId, unit: null, fc: pdu[0], pdu };
    const applyUnit = r => {
      if (r === null || r === false) { return 'drop'; }
      if (r && typeof r === 'object' && r.exception) { return exception(req, r.exception, r.why || 'unit ' + unitId); }
      if (r && typeof r === 'object') { req.unit = r.unit ?? null; if (r.unitId !== undefined) { req.unitId = r.unitId; } }
      return null;
    };
    if (unitFirst) { const u = applyUnit(await resolveUnit(req)); if (u === 'drop') { return null; } if (u) { return u; } }
    const l = sim.link();
    if (l.latencyMs) { await sleep(l.latencyMs); }
    if (!sim.link().up) { return null; }
    if (!unitFirst) { const u = applyUnit(await resolveUnit(req)); if (u === 'drop') { return null; } if (u) { return u; } }
    let out;
    if (l.error) { out = exception(req, 4, 'injected device failure'); }
    else {
      try { out = await dispatch(req); }
      catch (e) {
        if (e?.address !== undefined) { req.at = e.address; }
        if (e instanceof ModbusError) { out = exception(req, e.code, e.message); }
        else if (e?.reason && MODBUS_EXCEPTION[e.reason]) { req.counted = true; out = exception(req, MODBUS_EXCEPTION[e.reason], e.message); }
        else { sim.log.add({ dir: 'error', client: client.id, summary: 'internal error: ' + e.message }); out = exception(req, 4, e.message); }
      }
    }
    if (opts.afterReply) { await opts.afterReply(req, out); }
    return out;
  }

  async function dispatch(req) {
    const { pdu, fc } = req;
    if (!functionsFor(req).includes(fc)) { throw new ModbusError(1, opts.unsupported || `function ${fc} not supported`); }
    const L = limitsFor(req);
    const head = () => { if (pdu.length !== 5) { throw new ModbusError(3, 'bad length'); } req.start = pdu.readUInt16BE(1); req.qty = pdu.readUInt16BE(3); };
    const beyond = (start, qty) => { if (start + qty > 65536) { throw new ModbusError(2, 'beyond 65535'); } };
    const words = (list, n) => { const out = Buffer.alloc(2 + n * 2); out[0] = fc; out[1] = n * 2; list.forEach((w, i) => out.writeUInt16BE(w & 0xFFFF, 2 + i * 2)); return out; };
    switch (fc) {
      case 1: case 2: {
        head();
        if (req.qty < 1 || req.qty > L.readBits) { throw new ModbusError(3, 'quantity ' + req.qty); }
        beyond(req.start, req.qty);
        const bits = await handler.readBits(TABLE[fc], req.start, req.qty, req);
        const out = Buffer.alloc(2 + Math.ceil(req.qty / 8));
        out[0] = fc; out[1] = Math.ceil(req.qty / 8);
        bits.forEach((b, i) => { if (b) { out[2 + (i >> 3)] |= 1 << (i & 7); } });
        return out;
      }
      case 3: case 4: {
        head();
        if (req.qty < 1 || req.qty > L.readWords) { throw new ModbusError(3, `quantity ${req.qty} (max ${L.readWords})`); }
        beyond(req.start, req.qty);
        return words(await handler.readWords(TABLE[fc], req.start, req.qty, req), req.qty);
      }
      case 5: {
        head();
        if (req.qty !== 0xFF00 && req.qty !== 0) { throw new ModbusError(3, 'coil value must be FF00 or 0000'); }
        const v = req.qty === 0xFF00;
        req.qty = 1;
        await handler.writeBits(req.start, [v], req);
        return pdu.subarray(0, 5);
      }
      case 6: {
        head();
        const v = req.qty;
        req.qty = 1;
        await handler.writeWords(req.start, [v], req);
        return pdu.subarray(0, 5);
      }
      case 15: {
        if (pdu.length < 6) { throw new ModbusError(3, 'bad length'); }
        const start = req.start = pdu.readUInt16BE(1), qty = req.qty = pdu.readUInt16BE(3), n = pdu[5];
        if (qty < 1 || qty > L.writeBits || n !== Math.ceil(qty / 8) || pdu.length !== 6 + n) { throw new ModbusError(3, 'bad quantity / byte count'); }
        beyond(start, qty);
        await handler.writeBits(start, Array.from({ length: qty }, (_, i) => !!(pdu[6 + (i >> 3)] & (1 << (i & 7)))), req);
        return pdu.subarray(0, 5);
      }
      case 16: {
        if (pdu.length < 6) { throw new ModbusError(3, 'bad length'); }
        const start = req.start = pdu.readUInt16BE(1), qty = req.qty = pdu.readUInt16BE(3), n = pdu[5];
        if (qty < 1 || qty > L.writeWords || n !== qty * 2 || pdu.length !== 6 + n) { throw new ModbusError(3, 'bad quantity / byte count'); }
        beyond(start, qty);
        await handler.writeWords(start, Array.from({ length: qty }, (_, i) => pdu.readUInt16BE(6 + i * 2)), req);
        return pdu.subarray(0, 5);
      }
      case 23: {
        /* Read/Write Multiple Registers: the write happens first */
        if (pdu.length < 10) { throw new ModbusError(3, 'bad length'); }
        const rs = pdu.readUInt16BE(1), rq = pdu.readUInt16BE(3), ws = pdu.readUInt16BE(5), wq = pdu.readUInt16BE(7), n = pdu[9];
        if (rq < 1 || rq > L.rwReadWords || wq < 1 || wq > L.rwWriteWords || n !== wq * 2 || pdu.length !== 10 + n) { throw new ModbusError(3, 'bad quantity / byte count'); }
        beyond(ws, wq); beyond(rs, rq);
        req.start = ws; req.qty = wq;
        await handler.writeWords(ws, Array.from({ length: wq }, (_, i) => pdu.readUInt16BE(10 + i * 2)), req);
        return words(await handler.readWords('holdingRegister', rs, rq, req), rq);
      }
      case 43: {
        if (pdu[1] !== 14 || pdu.length < 4) { throw new ModbusError(1, 'FC43 not supported'); }
        if (handler.deviceId) { return handler.deviceId(pdu, req); }
        return deviceIdReply(handler.identity?.(req) || {}, pdu);
      }
      default: throw new ModbusError(1, opts.unsupported || `function ${fc} not supported`);
    }
  }

  /* when full, close the oldest connection (or refuse the new one: whenFull 'refuse'); → false = refuse */
  function makeRoom(incoming) {
    const c = connCfg();
    const max = Math.max(1, +c.max || 8);
    if (conns.size + incoming <= max) { return true; }
    if (c.whenFull === 'refuse') { return incoming === 0; }
    while (conns.size + incoming > max && conns.size) {
      const [oldest, cl] = conns.entries().next().value;
      sim.log.add({ dir: 'info', client: cl.id, summary: `connection limit ${max}${opts.limitName ? ' (' + opts.limitName + ')' : ''}: closing the oldest connection` });
      conns.delete(oldest); cl.close(); oldest.destroy();
    }
    return true;
  }

  function onConnection(sock) {
    if (!sim.link().accept) { sock.destroy(); return; }
    if (!makeRoom(1)) { sim.log.add({ dir: 'info', summary: `connection limit ${connCfg().max}: refused ${sock.remoteAddress}` }); sock.destroy(); return; }
    const client = sim.clients.add({ protocol: label, remote: `${sock.remoteAddress}:${sock.remotePort}`, info: {}, kick: () => sock.destroy() });
    conns.set(sock, client);
    const idle = +connCfg().idleTimeoutS || 0;
    if (idle > 0) { sock.setTimeout(idle * 1000, () => { log(client, 'info', 'idle timeout'); sock.destroy(); }); }
    let buf = Buffer.alloc(0);
    let chain = Promise.resolve();
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 7) {
        const tid = buf.readUInt16BE(0), pid = buf.readUInt16BE(2), len = buf.readUInt16BE(4);
        if (pid !== 0 || len < 2 || len > 254) { sim.log.add({ dir: 'error', client: client.id, summary: `bad MBAP (protocol ${pid}, length ${len}): closing` }); sock.destroy(); return; }
        if (buf.length < 6 + len) { break; }
        const unit = buf[6];
        const pdu = Buffer.from(buf.subarray(7, 6 + len));
        buf = buf.subarray(6 + len);
        chain = chain.then(async () => {
          client.request();
          if (opts.clientUnitInfo !== false) { client.update({ info: { unit } }); }
          const summary = (opts.describe || describePdu)(pdu[0], pdu);
          log(client, 'in', `unit ${unit} tid ${tid} ${summary}`);
          const out = await handle(client, unit, pdu);
          if (!out || sock.destroyed) { return; }
          const h = Buffer.alloc(7);
          h.writeUInt16BE(tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(out.length + 1, 4); h[6] = unit;
          sock.write(Buffer.concat([h, out]));
          if (sim.log.on) {
            const isExc = out[0] & 0x80;
            log(client, isExc ? 'error' : 'out', isExc ? `exception ${excText(out[1])} (${out.why || ''}) for unit ${unit} ${summary}` : `OK unit ${unit} ${summary}`, out.length <= 64 ? out.toString('hex') : out.subarray(0, 64).toString('hex') + '…');
          }
        }).catch(e => sim.log.add({ dir: 'error', client: client.id, summary: e.message }));
      }
    });
    const done = () => { if (conns.delete(sock)) { client.close(); } };
    sock.on('close', done);
    sock.on('error', done);
  }

  const listen = () => new Promise((res, rej) => {
    server = net.createServer(onConnection);
    server.once('error', rej);
    server.listen(port, host, () => { port = server.address().port; res(); });
  });
  const closePort = () => new Promise(res => {
    for (const s of conns.keys()) { s.destroy(); }
    if (!server) { return res(); }
    const s = server; server = null;
    s.close(() => res());
  });
  const onLink = async l => {
    if (!l.powered) { if (server) { await closePort(); sim.log.add({ dir: 'info', summary: `power off: ${label} port closed` }); } return; }
    if (!server) { await listen(); sim.log.add({ dir: 'info', summary: 'power on: listening on ' + port }); }
    if (!l.up) { for (const s of conns.keys()) { s.destroy(); } }
  };
  const onSettings = () => { if (opts.enforceOnSettings !== false && connCfg().whenFull !== 'refuse') { makeRoom(0); } };
  sim.on('link', onLink);
  sim.on('settings', onSettings);

  if (sim.link().powered) { await listen(); }
  return {
    get port() { return port; },
    get listening() { return !!server; },
    connections: () => conns.size,
    rejects,
    close: async () => { sim.off('link', onLink); sim.off('settings', onSettings); rejects.stop(); await closePort(); }
  };
}
