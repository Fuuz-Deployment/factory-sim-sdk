/*
 * postings.mjs — production postings ("post production every N units"), for label-printing exercises.
 *
 * Every N units of a counter tag the simulator posts production: one message with context fields
 * (quantity, cases, bottles, lot, SKU, work order…) that a Fuuz flow turns into a label.
 *
 * posting = {
 *   id, name, enabled (default true),
 *   counter:   tag id of a numeric tag that counts units up (a drop = the counter was reset; counting restarts)
 *   everyN:    units per posting (>= 1)
 *   everyNTag: optional numeric tag that overrides everyN while it holds a value >= 1 (so a client can change N)
 *   fields:    [ { name, expr, tag? } ]  expr over the tag ids plus qty, seq, count, everyN, device;
 *              tag = also write the value into this tag (so PLC protocols carry it)
 *   seq:       optional tag that carries the posting number
 *   request, ack: optional bool tags for the PLC handshake (both or neither, see below)
 *   topic:     optional; MQTT simulators publish the message there (under their topic prefix)
 * }
 *
 * Delivery. Every posting emits sim event 'posting' { op: 'posted', posting, message } (then 'waiting' / 'acked' / 'dropped'
 * with a handshake) (MQTT apps publish the message),
 * and is kept in the history (API, UI). With request/ack tags it is also the classic PLC handshake: the context
 * fields and seq are written to their tags, request = true; the client reads them, writes ack = true; the simulator
 * clears request and ack ('acked') and presents the next waiting posting. Postings that arrive while one is waiting
 * queue up (at most MAX_QUEUE; the oldest is dropped beyond that, 'dropped').
 */
import { compile, parse } from './expr.mjs';
import { isNumericType } from './types.mjs';

export const MAX_QUEUE = 100;
const MAX_PER_TICK = 100;
const HISTORY = 100;
const ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(['qty', 'seq', 'count', 'everyN', 'device']);

const httpError = (status, message) => Object.assign(new Error(message), { status });

export function normalizePosting(p = {}) {
  const out = {
    id: p.id,
    name: p.name || p.id,
    enabled: p.enabled !== false,
    counter: p.counter,
    everyN: Number.isFinite(+p.everyN) && p.everyN !== '' && p.everyN !== null ? +p.everyN : 100,
    fields: (Array.isArray(p.fields) ? p.fields : []).map(f => {
      const x = { name: f?.name, expr: f?.expr === undefined || f?.expr === null ? '' : String(f.expr) };
      if (f?.tag) { x.tag = f.tag; }
      return x;
    })
  };
  for (const k of ['everyNTag', 'seq', 'request', 'ack', 'topic', 'description']) { if (p[k] !== undefined && p[k] !== null && p[k] !== '') { out[k] = p[k]; } }
  return out;
}

/* every tag a posting reads or writes */
export const postingTags = p => [p.counter, p.everyNTag, p.seq, p.request, p.ack, ...(p.fields || []).map(f => f.tag)].filter(Boolean);

/* tags: Map id → tag. Returns a list of messages (empty = valid). */
export function validatePosting(p, tags) {
  const errs = [];
  const tag = id => tags.get(id);
  if (!ID.test(p.id || '')) { errs.push('id must be letters, digits and _ (not starting with a digit)'); }
  if (!p.counter) { errs.push('counter is required'); }
  else if (!tag(p.counter)) { errs.push('counter: no tag ' + p.counter); }
  else if (!isNumericType(tag(p.counter).dataType) || tag(p.counter).arrayLength) { errs.push('counter: ' + p.counter + ' is not a numeric scalar tag'); }
  if (!(Number.isInteger(p.everyN) && p.everyN >= 1 && p.everyN <= 1e9)) { errs.push('everyN must be a whole number from 1 to 1,000,000,000'); }
  if (p.everyNTag && !tag(p.everyNTag)) { errs.push('everyNTag: no tag ' + p.everyNTag); }
  else if (p.everyNTag && !isNumericType(tag(p.everyNTag).dataType)) { errs.push('everyNTag: ' + p.everyNTag + ' is not numeric'); }
  if (p.seq && !tag(p.seq)) { errs.push('seq: no tag ' + p.seq); }
  if (!!p.request !== !!p.ack) { errs.push('request and ack go together: set both tags or neither'); }
  for (const k of ['request', 'ack']) {
    if (!p[k]) { continue; }
    const t = tag(p[k]);
    if (!t) { errs.push(`${k}: no tag ${p[k]}`); } else if (t.dataType !== 'bool' || t.arrayLength) { errs.push(`${k}: ${p[k]} must be a bool tag`); }
  }
  if (p.ack && tag(p.ack) && !tag(p.ack).writable) { errs.push('ack: ' + p.ack + ' must be writable by clients (Client access: read / write)'); }
  if (p.request && p.request === p.ack) { errs.push('request and ack must be different tags'); }
  const names = new Set();
  p.fields.forEach((f, i) => {
    const at = `fields[${i}]`;
    if (!ID.test(f.name || '')) { errs.push(`${at}: name must be letters, digits and _ (e.g. Quantity, Cases)`); }
    else if (names.has(f.name)) { errs.push(`${at}: duplicate name ${f.name}`); }
    names.add(f.name);
    if (!f.expr.trim()) { errs.push(`${at}${f.name ? ' ' + f.name : ''}: expression is required (e.g. qty)`); }
    else { try { parse(f.expr); } catch (e) { errs.push(`${at} ${f.name}: ${e.message}`); } }
    if (f.tag && !tag(f.tag)) { errs.push(`${at} ${f.name}: no tag ${f.tag}`); }
    if (f.tag && [p.request, p.ack, p.seq, p.counter].includes(f.tag)) { errs.push(`${at} ${f.name}: tag ${f.tag} is already used by this posting`); }
  });
  return errs;
}

export function validatePostings(list, tags) {
  const errs = [];
  const ids = new Set();
  (list || []).forEach((p, i) => {
    const at = p?.id || `[${i}]`;
    if (ids.has(p?.id)) { errs.push({ path: 'postings.' + at, message: 'duplicate posting id ' + p.id }); }
    ids.add(p?.id);
    for (const m of validatePosting(normalizePosting(p), tags)) { errs.push({ path: 'postings.' + at, message: m }); }
  });
  return errs;
}

/* Runtime for all postings of one simulator. */
export class Postings {
  constructor(sim) {
    this.sim = sim;
    this.history = [];
    this.rt = new Map();
    this.seqs = new Map();          /* survives set() so numbers keep counting up when a posting is edited */
    const rng = sim.rng.fork('postings');
    this.exprRng = { rand: () => rng.next(), gauss: () => rng.normal() };
    this.set(sim.cfg.postings || []);
  }

  set(list) {
    const old = this.rt;
    this.rt = new Map();
    for (const raw of list) {
      const p = normalizePosting(raw);
      const prev = old.get(p.id);
      /* a new posting starts counting from the counter's value at its first tick: a model that starts mid-shift
         (18 000 bottles already counted) must not post 150 labels at once */
      const keep = prev && prev.def.counter === p.counter && prev.base !== null;
      this.rt.set(p.id, {
        def: p,
        fns: p.fields.map(f => { try { return compile(f.expr, this.exprRng); } catch { return () => undefined; } }),
        base: keep ? prev.base : null,
        queue: prev ? prev.queue : [],
        current: prev ? prev.current : null,
        lastCount: keep ? prev.lastCount : null,
        errors: 0
      });
    }
  }

  _count(p) { const v = Number(this.sim.values[p.counter]); return Number.isFinite(v) ? v : 0; }

  everyN(r) {
    const t = r.def.everyNTag;
    if (t) { const v = Math.floor(Number(this.sim.values[t])); if (v >= 1) { return v; } }
    return r.def.everyN;
  }

  tick() {
    for (const r of this.rt.values()) {
      if (!r.def.enabled) { r.base = r.lastCount = this._count(r.def); continue; }
      const c = this._count(r.def);
      if (r.base === null) { r.base = r.lastCount = c; this._handshake(r); continue; }
      if (c < r.lastCount) { r.base = c; }                       /* counter reset (new job, shift) */
      r.lastCount = c;
      const n = this.everyN(r);
      let fired = 0;
      while (c - r.base >= n && fired < MAX_PER_TICK) { r.base += n; this._post(r, n, r.base); fired++; }
      if (c - r.base >= n) { r.base = c - ((c - r.base) % n); }  /* far behind (huge jump): skip, don't flood */
      this._handshake(r);
    }
  }

  /* "Post now": a short posting with the units counted since the last one. */
  postNow(id) {
    const r = this.rt.get(id);
    if (!r) { throw httpError(404, 'no posting ' + id); }
    const c = this._count(r.def);
    if (r.base === null) { r.base = r.lastCount = c; }
    const qty = c - r.base;
    if (!(qty > 0)) { throw httpError(409, 'no units counted since the last posting of ' + id); }
    r.base = c;
    r.lastCount = c;
    const m = this._post(r, qty, c, 'manual');
    this._handshake(r);
    return m;
  }

  /* Acknowledge from the UI, as a client writing the ack tag would. */
  ack(id) {
    const r = this.rt.get(id);
    if (!r) { throw httpError(404, 'no posting ' + id); }
    if (!r.def.ack) { throw httpError(409, id + ' has no handshake (request / ack tags)'); }
    if (!r.current) { throw httpError(409, 'nothing waiting for an acknowledgement on ' + id); }
    this.sim.write(r.def.ack, true, 'ui');
    this._handshake(r);
    return this.view(id);
  }

  _post(r, qty, count, source = 'count') {
    const p = r.def;
    const seq = (this.seqs.get(p.id) || 0) + 1;
    this.seqs.set(p.id, seq);
    const ctx = { ...this.sim.values, qty, seq, count, everyN: this.everyN(r), device: this.sim.cfg.device.name };
    const context = {};
    p.fields.forEach((f, i) => {
      let v;
      try { v = r.fns[i](ctx); } catch { v = undefined; }
      if (typeof v === 'number' && !Number.isFinite(v)) { v = undefined; }
      if (v === undefined) { r.errors++; this.sim.log.add({ dir: 'error', summary: `posting ${p.id}: field ${f.name} (${f.expr}) has no value` }); }
      context[f.name] = v === undefined ? null : v;
    });
    const message = { type: 'PostProduction', posting: p.id, name: p.name, device: this.sim.cfg.device.name, seq, timestamp: new Date(this.sim.clock()).toISOString(), counter: p.counter, count, qty, source, context };
    this.history.unshift({ ...message, state: p.ack ? 'queued' : 'posted' });
    if (this.history.length > HISTORY) { this.history.length = HISTORY; }
    if (p.ack) {
      r.queue.push(message);
      if (r.queue.length > MAX_QUEUE) {
        const d = r.queue.shift();
        this._mark(d, 'dropped');
        this.sim.log.add({ dir: 'error', summary: `posting ${p.id}: #${d.seq} dropped, ${MAX_QUEUE} postings waiting for ${p.ack}` });
        this.sim.emit('posting', { op: 'dropped', posting: p.id, message: d });
      }
    } else {
      this._present(r, message);
    }
    this.sim.log.add({ dir: 'info', summary: `posting ${p.id} #${seq}: ${qty} units (count ${count})` });
    this.sim.emit('posting', { op: 'posted', posting: p.id, topic: p.topic || null, message });
    return message;
  }

  /* write the message into the posting's tags */
  _present(r, m) {
    const p = r.def;
    const w = (id, v) => { try { this.sim.write(id, v, 'posting'); } catch (e) { this.sim.log.add({ dir: 'error', summary: `posting ${p.id}: write ${id} failed: ${e.message}` }); } };
    p.fields.forEach(f => { if (f.tag && m.context[f.name] !== null) { w(f.tag, m.context[f.name]); } });
    if (p.seq) { w(p.seq, m.seq); }
  }

  _handshake(r) {
    const p = r.def;
    if (!p.ack) { return; }
    if (r.current && this.sim.values[p.ack]) {
      const m = r.current;
      r.current = null;
      this.sim.write(p.ack, false, 'posting');
      this.sim.write(p.request, false, 'posting');
      this._mark(m, 'acked');
      this.sim.emit('posting', { op: 'acked', posting: p.id, message: m });
      return;      /* request stays low for at least one tick, so a client sees the edge before the next one */
    }
    if (!r.current && this.sim.values[p.ack]) { this.sim.write(p.ack, false, 'posting'); }
    if (!r.current && r.queue.length) {
      r.current = r.queue.shift();
      this._present(r, r.current);
      this.sim.write(p.request, true, 'posting');
      this._mark(r.current, 'waiting');
      this.sim.emit('posting', { op: 'waiting', posting: p.id, message: r.current });
    }
  }

  _mark(m, state) { const h = this.history.find(x => x.posting === m.posting && x.seq === m.seq); if (h) { h.state = state; } }

  view(id) {
    const r = this.rt.get(id);
    if (!r) { return null; }
    const c = this._count(r.def);
    const n = this.everyN(r);
    return { id, enabled: r.def.enabled, count: c, sinceLast: r.base === null ? 0 : Math.max(0, c - r.base), everyN: n, seq: this.seqs.get(id) || 0, waiting: r.current ? r.current.seq : null, queued: r.queue.length, fieldErrors: r.errors };
  }

  list() { return [...this.rt.keys()].map(id => this.view(id)); }
}
