/*
 * engine.mjs — the Simulator: one device's tags, state model, faults, alarms and scenarios.
 *
 * Clocks. Update cadence is REAL time (a client polling every second sees a new value every
 * second, whatever the time factor). Process dynamics run on SIMULATED time: simT advances by
 * realDt × timeFactor, and generators, the state model, fault durations, random-fault clocks and
 * scenario steps all use simT.
 *
 * Run state. When the controller is not running (device.run = 'stop', or a notRunning or powerOff
 * fault), values freeze: generators and the model do not advance, as on a PLC in STOP. Writes are
 * still accepted (a Logix in PROGRAM mode takes writes); faults, alarms and scenarios keep going.
 *
 * Events (protocol servers and the API listen):
 *   'values'    [{ id, value, quality, ts }]           changed tags, one batch per tick
 *   'structure' { op: 'add'|'update'|'remove'|'reload', tag? }
 *   'device'    { device, changed: [keys] }             rename, identity, rates, run state
 *   'state'     { state, prev }                         model state change
 *   'run'       { running }                             controller running or not
 *   'link'      link()                                  power / connectivity changed (close sockets!)
 *   'alarm'     { op, alarm }   'fault' { op, fault }   'scenario' { op, run }
 *   'posting'   { op: 'posted'|'waiting'|'acked'|'dropped'|'defined', posting, topic?, message }   (postings.mjs)
 *   'client'    { op, client }  'log' entry             (clients.mjs)
 *   'config'    —                                       anything persisted changed (save it)
 */
import { EventEmitter } from 'node:events';
import { Rng } from './rng.mjs';
import { coerce, jsonValue, defaultValue, isNumericType, DATA_TYPES } from './types.mjs';
import { makeGenerator } from './generators.mjs';
import { Faults, validateFault, TAG_FAULTS, DEVICE_FAULTS } from './faults.mjs';
import { Alarms } from './alarms.mjs';
import { StateModel } from './model.mjs';
import { ScenarioRunner, validateSteps } from './scenarios.mjs';
import { Clients, ProtocolLog } from './clients.mjs';
import { normalizeConfig, normalizeTag, validateConfig, validateTag, alarmAckTags, validateAlarmAck, MIN_UPDATE_MS } from './config.mjs';
import { Postings, validatePostings, postingTags } from './postings.mjs';
import { checkWrite, writeError, WriteRejects } from './writes.mjs';

export const BASE_TICK_MS = 50;

const httpError = (status, message, details) => Object.assign(new Error(message), { status, details });
const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v !== null && v !== undefined ? +v : d);
const sameValue = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) { if (a.length !== b.length) { return false; } for (let i = 0; i < a.length; i++) { if (!Object.is(a[i], b[i])) { return false; } } return true; }
  return Object.is(a, b);
};

export class Simulator extends EventEmitter {
  /*
   * opts: { app: { id, title, protocol, version }, validateAddress?, validateIdentity?,
   *         modelFactory?: (cfg.model, rng, sim) => model, clock?: () => ms, presets?: { id: config } }
   */
  constructor(config, opts = {}) {
    super();
    this.setMaxListeners(100);
    this.app = opts.app || { id: 'sim', title: 'Simulator', protocol: '', version: '0.0.0' };
    /* an image built by the release workflow knows its release (SIM_VERSION); a dev run keeps the app's own */
    if (process.env.SIM_VERSION) { this.app = { ...this.app, version: process.env.SIM_VERSION }; }
    this.opts = opts;
    this.clock = opts.clock || Date.now;
    this.clients = new Clients((e, d) => this.emit(e, d));
    this.log = new ProtocolLog((e, d) => this.emit(e, d));
    this.startedAt = this.clock();
    this.timer = null;
    /* rejected client writes: counted per tag and reason, logged rate-limited (writes.mjs) */
    this.writeRejects = new WriteRejects({
      clock: this.clock,
      intervalMs: opts.rejectLogMs ?? 10000,
      log: opts.rejectLog || ((level, line) => {
        this.log.add({ dir: level === 'warn' ? 'error' : 'info', summary: line });
        if (opts.quietRejects !== true) { console.warn(`[${this.app.id}] ${line}`); }
      })
    });
    this.load(config, true);
  }

  /* ── loading ─────────────────────────────────────────────────────────────────────────── */

  validate(cfg) {
    return validateConfig(cfg, { validateAddress: this.opts.validateAddress, validateIdentity: this.opts.validateIdentity, validateSettings: this.opts.validateSettings });
  }

  /* App-defined settings (payload style, word order, security…). Emits 'settings' { settings, prev }. */
  setSettings(patch, replace = false) {
    const next = replace ? { ...(patch || {}) } : { ...this.cfg.settings, ...(patch || {}) };
    const errs = this.validate({ ...this.cfg, settings: next });
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    const prev = this.cfg.settings;
    this.cfg.settings = next;
    this.emit('settings', { settings: next, prev });
    this._changed();
    return next;
  }

  load(config, first = false) {
    const cfg = normalizeConfig(config);
    const errs = this.validate(cfg);
    if (errs.length) { throw httpError(400, 'invalid config: ' + errs.slice(0, 5).map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg = cfg;
    this.rng = new Rng(cfg.device.seed, 'device');
    this.simT = 0;
    this.lastReal = this.clock();
    this.values = Object.create(null);
    this.rts = new Map();
    for (const t of cfg.tags) { this._addRuntime(t); }
    this.model = this.opts.modelFactory ? this.opts.modelFactory(cfg.model, this.rng.fork('model'), this) : new StateModel(cfg.model, this.rng.fork('model'));
    this.faults = new Faults(this.rng.fork('faults'));
    this.faults.setRandom(cfg.randomFaults, 0);
    this.alarms = new Alarms();
    this.alarms.setCatalog(cfg.alarms);
    this.scenarios = new ScenarioRunner();
    this.postings = new Postings(this);
    this._running = this.isRunning();
    this._link = this._linkKey();
    if (!first) { this.emit('structure', { op: 'reload' }); this.emit('device', { device: this.deviceView(), changed: ['*'] }); this._changed(); }
    const a = this.model.alarmFor?.(this.model.state);
    if (a) { this.alarms.raise(a, this.clock()); }
  }

  _addRuntime(t) {
    const rng = this.rng.fork('tag/' + t.id);
    const n = t.arrayLength || 0;
    /* array tags: one generator per element; a literal array value seeds each element with its own entry */
    const elSpec = i => (Array.isArray(t.generator?.value) ? { ...t.generator, value: t.generator.value[i] ?? t.generator.value[t.generator.value.length - 1] } : t.generator);
    const gens = n ? Array.from({ length: n }, (_, i) => makeGenerator(elSpec(i), rng.fork('el/' + i))) : [makeGenerator(t.generator, rng)];
    const init = t.generator?.value !== undefined ? coerce(t, t.generator.value) : defaultValue(t);
    const rt = { tag: t, gens, rng, value: init, trueValue: init, quality: 'good', ts: this.clock(), nextDue: 0, lastSimT: this.simT ?? 0 };
    this.rts.set(t.id, rt);
    this.values[t.id] = init;
    return rt;
  }

  /* ── clock ───────────────────────────────────────────────────────────────────────────── */

  start() {
    if (this.timer) { return this; }
    this.lastReal = this.clock();
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { this.log.add({ dir: 'error', summary: 'tick failed: ' + e.message }); } }, BASE_TICK_MS);
    return this;
  }

  stop() { if (this.timer) { clearInterval(this.timer); this.timer = null; } this.writeRejects.stop(); this.clients.kickAll(); }

  /* Test helper: advance a fake clock in base ticks. `clock` must be a settable fake. */
  advance(ms, step = BASE_TICK_MS) { for (let t = 0; t < ms; t += step) { this.opts.clock.advance(step); this.tick(); } }

  intervalOf(t) {
    if (t.updateMs) { return Math.max(MIN_UPDATE_MS, +t.updateMs); }
    if (t.group) { const g = this.cfg.groups.find(x => x.id === t.group); if (g) { return Math.max(MIN_UPDATE_MS, +g.updateMs); } }
    return Math.max(MIN_UPDATE_MS, +this.cfg.device.updateMs);
  }

  tick() {
    const now = this.clock();
    const dtReal = Math.max(0, now - this.lastReal);
    this.lastReal = now;
    const dtSim = (dtReal / 1000) * num(this.cfg.device.timeFactor, 1);
    this.simT += dtSim;

    /* faults (expire / random onsets) */
    const fx = this.faults.tick(this.simT, now, new Set(this.rts.keys()));
    for (const f of fx.ended) { this.emit('fault', { op: 'ended', fault: f }); }
    for (const f of fx.started) { this.emit('fault', { op: 'started', fault: f }); }

    /* scenario steps */
    for (const { run, step } of this.scenarios.due(this.simT)) { this._runStep(run, step); }
    for (const r of this.scenarios.finished()) { this.emit('scenario', { op: 'finished', run: { id: r.id, name: r.name } }); }

    this._checkRunAndLink();
    const running = this._running;

    /* model */
    if (running) {
      const prev = this.model.state;
      const ns = this.model.tick(dtSim, this);
      if (ns) { this._stateChanged(prev, ns); }
    }

    /* tags */
    const batch = [];
    for (const rt of this.rts.values()) {
      if (now < rt.nextDue) { continue; }
      const iv = this.intervalOf(rt.tag);
      rt.nextDue = rt.nextDue && now - rt.nextDue < iv ? rt.nextDue + iv : now + iv;
      const ch = this._update(rt, now, running);
      if (ch) { batch.push(ch); }
    }
    if (batch.length) { this.emit('values', batch); }

    /* production postings (after the counters moved; the handshake also runs while stopped) */
    this.postings.tick();
  }

  _update(rt, now, running) {
    const t = rt.tag;
    const dt = this.simT - rt.lastSimT;
    rt.lastSimT = this.simT;
    const numeric = isNumericType(t.dataType);
    let raw = rt.trueValue;
    if (running) {
      const ctx = { t: this.simT, dt, state: this.model.state, tags: this.values, index: 0 };
      raw = rt.gens.length > 1 || t.arrayLength
        ? rt.gens.map((g, i) => { ctx.index = i; return this._post(t, g.next(ctx), rt.rng, numeric); })
        : this._post(t, rt.gens[0].next(ctx), rt.rng, numeric);
      rt.trueValue = raw;
    }
    /* faults apply even when frozen (stuck / quality / flatline are visible on a stopped PLC too) */
    let quality = 'good';
    let value;
    const applyOne = (v, prev) => { const r = this.faults.apply(t.id, v, prev, dt, numeric); if (r.quality) { quality = r.quality; } return r.value; };
    if (Array.isArray(raw)) { value = raw.map((v, i) => applyOne(v, Array.isArray(rt.value) ? rt.value[i] : v)); } else { value = applyOne(raw, rt.value); }
    if (numeric && t.decimals !== undefined && !Array.isArray(value) && Number.isFinite(value)) { const p = 10 ** (+t.decimals); value = Math.round(value * p) / p; }
    value = coerce(t, value);
    const changed = !sameValue(value, rt.value) || quality !== rt.quality;
    rt.value = value; rt.quality = quality;
    this.values[t.id] = value;
    for (const c of this.alarms.evaluate(t, value, this.simT, now, this.values)) { this.emit('alarm', c); }
    if (!changed) { return null; }
    rt.ts = now;
    return { id: t.id, value, quality, ts: now };
  }

  _post(t, v, rng, numeric) {
    if (!numeric) { return v; }
    let x = num(v, NaN);
    if (Number.isNaN(x) && typeof v === 'boolean') { x = v ? 1 : 0; }
    const sigma = num(t.noise?.sigma, 0);
    if (sigma > 0 && Number.isFinite(x)) {
      /* noise never carries a value across the tag's range: a stopped line (speed 0, range 0..400) reads 0, not -1.2.
         A generator value already outside the range is left as it is (faults such as outOfRange apply after this). */
      const lo = num(t.range?.min, -Infinity), hi = num(t.range?.max, Infinity);
      const y = x + sigma * rng.normal();
      x = x >= lo && y < lo ? lo : x <= hi && y > hi ? hi : y;
    }
    return x;
  }

  /* ── run state and link ──────────────────────────────────────────────────────────────── */

  isRunning() { return this.cfg.device.run === 'run' && !this.faults?.device('notRunning') && !this.faults?.device('powerOff'); }

  /*
   * What the protocol server should do right now. Call per connection attempt / per request:
   *   powered   false → close the listener / refuse at TCP level (device is off)
   *   accept    false → refuse NEW connections
   *   up        false → drop existing connections, answer nothing (comm loss / flap down)
   *   latencyMs delay this reply by that much (sampled per call)
   *   error     true  → answer this request with the protocol's error reply (sampled per call)
   *   running   the controller is running (RUN vs STOP / PROGRAM / E-stop)
   */
  link() {
    const f = this.faults;
    const powered = !f.device('powerOff');
    const lat = f.device('latency');
    const pe = f.device('protocolError');
    const up = powered && !f.device('commLoss') && this._flapUp();
    return {
      powered,
      accept: powered && up && !f.device('refuse'),
      up,
      latencyMs: lat ? Math.max(0, num(lat.params.ms, 500) + num(lat.params.jitterMs, 0) * (this.rng.next() * 2 - 1)) : 0,
      error: pe ? this.rng.chance(num(pe.params.rate, 0.2)) : false,
      running: this.isRunning()
    };
  }

  _flapUp() {
    const fl = this.faults.device('flap');
    if (!fl) { return true; }
    const upS = Math.max(0.1, num(fl.params.upS, 10)), downS = Math.max(0.1, num(fl.params.downS, 5));
    const ph = ((this.clock() - fl.startedAt) / 1000) % (upS + downS);
    return ph < upS;
  }

  _linkKey() { const f = this.faults; return [!f.device('powerOff'), !f.device('commLoss') && this._flapUp(), !f.device('refuse')].join(); }

  _checkRunAndLink() {
    const r = this.isRunning();
    if (r !== this._running) { this._running = r; this.emit('run', { running: r }); }
    const k = this._linkKey();
    if (k !== this._link) { this._link = k; this.emit('link', this.link()); }
  }

  _stateChanged(prev, ns) {
    const now = this.clock();
    const pa = this.model.alarmFor?.(prev), na = this.model.alarmFor?.(ns);
    if (pa && pa !== na) { for (const c of this.alarms.clear(pa, now)) { this.emit('alarm', c); } }
    if (na) { for (const c of this.alarms.raise(na, now) || []) { this.emit('alarm', c); } }
    this.emit('state', { state: ns, prev });
  }

  /* ── views ───────────────────────────────────────────────────────────────────────────── */

  deviceView() {
    return {
      ...this.cfg.device,
      preset: this.cfg.preset || null,
      state: this.model.state,
      states: this.model.states(),
      stateHeld: this.model.auto === false,
      running: this.isRunning(),
      simTimeS: this.simT,
      uptimeS: (this.clock() - this.startedAt) / 1000,
      link: this.link()
    };
  }

  tagView(id) {
    const rt = this.rts.get(id);
    if (!rt) { return null; }
    return { ...rt.tag, value: jsonValue(rt.tag, rt.value), quality: rt.quality, ts: rt.ts, intervalMs: this.intervalOf(rt.tag) };
  }

  tagsView() { return [...this.rts.keys()].map(id => this.tagView(id)); }

  /* Raw (non-JSON) access for protocol servers. */
  get(id) { const rt = this.rts.get(id); return rt ? { value: rt.value, quality: rt.quality, ts: rt.ts, tag: rt.tag } : null; }
  tag(id) { return this.rts.get(id)?.tag || null; }
  tags() { return [...this.rts.values()].map(r => r.tag); }

  snapshot() {
    return {
      app: this.app, device: this.deviceView(), tags: this.tagsView(), groups: this.cfg.groups,
      alarms: { active: this.alarms.list(), catalog: this.cfg.alarms, ackTags: this.cfg.alarmAck || {} },
      faults: { active: this.faults.list(), random: this.cfg.randomFaults },
      scenarios: { defined: this.cfg.scenarios, running: this.scenarios.list(this.simT) },
      model: this.cfg.model, settings: this.cfg.settings, clients: this.clients.list(),
      postings: this.postingsView()
    };
  }

  /* ── mutations (all persisted ones end in _changed) ──────────────────────────────────── */

  _changed() { this.emit('config'); }

  setDevice(patch = {}) {
    const allowed = ['name', 'description', 'identity', 'updateMs', 'timeFactor', 'run', 'seed'];
    const next = { ...this.cfg.device };
    const changed = [];
    for (const k of allowed) {
      if (patch[k] === undefined) { continue; }
      next[k] = k === 'identity' ? { ...next.identity, ...patch.identity } : (k === 'updateMs' || k === 'timeFactor' ? +patch[k] : patch[k]);
      changed.push(k);
    }
    const errs = this.validate({ ...this.cfg, device: next });
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg.device = next;
    if (changed.includes('seed')) { this.load(this.cfg); return this.deviceView(); }
    if (changed.includes('updateMs')) { for (const rt of this.rts.values()) { rt.nextDue = 0; } }
    this._checkRunAndLink();
    this.emit('device', { device: this.deviceView(), changed });
    this._changed();
    return this.deviceView();
  }

  setState(state, hold = true) {
    const prev = this.model.state;
    const ns = this.model.set(state, hold);
    if (ns) { this._stateChanged(prev, ns); }
    this.emit('device', { device: this.deviceView(), changed: ['state'] });
    return this.deviceView();
  }

  releaseState() { this.model.release?.(); this.emit('device', { device: this.deviceView(), changed: ['state'] }); return this.deviceView(); }

  setModel(model) {
    const errs = this.validate({ ...this.cfg, model });
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg.model = model;
    this.model = this.opts.modelFactory ? this.opts.modelFactory(model, this.rng.fork('model'), this) : new StateModel(model, this.rng.fork('model'));
    this.emit('device', { device: this.deviceView(), changed: ['model'] });
    this._changed();
    return this.cfg.model;
  }

  setGroups(groups) {
    const errs = this.validate({ ...this.cfg, groups });
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg.groups = groups;
    for (const rt of this.rts.values()) { rt.nextDue = 0; }
    this._changed();
    return groups;
  }

  _tagCtx(extraIds = []) {
    return { tagIds: new Set([...this.rts.keys(), ...extraIds]), groups: new Set(this.cfg.groups.map(g => g.id)), validateAddress: this.opts.validateAddress, tags: this.cfg.tags, settings: this.cfg.settings };
  }

  addTag(t) {
    const tag = normalizeTag(t || {});
    if (this.rts.has(tag.id)) { throw httpError(409, 'tag ' + tag.id + ' already exists'); }
    const errs = validateTag(tag, this._tagCtx([tag.id]));
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    this.cfg.tags.push(tag);
    this._addRuntime(tag);
    this.emit('structure', { op: 'add', tag });
    this._changed();
    return this.tagView(tag.id);
  }

  updateTag(id, patch) {
    const rt = this.rts.get(id);
    if (!rt) { throw httpError(404, 'no tag ' + id); }
    if (patch.id && patch.id !== id) { throw httpError(400, 'tag id cannot change (delete and add instead)'); }
    const tag = normalizeTag({ ...rt.tag, ...patch, id });
    const errs = validateTag(tag, this._tagCtx());
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    const perr = validatePostings(this.cfg.postings, new Map([...this.rts].map(([k, r]) => [k, k === id ? tag : r.tag])));
    if (perr.length) { throw httpError(400, 'this change breaks a production posting: ' + perr.map(e => e.path + ': ' + e.message).join('; '), perr); }
    const aerr = validateAlarmAck(this.cfg.alarmAck, new Map([...this.rts].map(([k, r]) => [k, k === id ? tag : r.tag])));
    if (aerr.length) { throw httpError(400, 'this change breaks alarm acknowledgment: ' + aerr.join('; '), aerr); }
    const i = this.cfg.tags.findIndex(x => x.id === id);
    this.cfg.tags[i] = tag;
    const prev = rt.value;
    const fresh = this._addRuntime(tag);
    /* keep the current value when the type still fits, so an edit does not reset a counter */
    if (rt.tag.dataType === tag.dataType && !!rt.tag.arrayLength === !!tag.arrayLength) { fresh.value = fresh.trueValue = coerce(tag, prev); fresh.gens.forEach((g, i) => g.set(Array.isArray(fresh.value) ? fresh.value[i] : fresh.value)); this.values[id] = fresh.value; }
    this.alarms.dropTag(id);
    this.emit('structure', { op: 'update', tag, prev: rt.tag });
    this._changed();
    return this.tagView(id);
  }

  removeTag(id) {
    if (!this.rts.has(id)) { throw httpError(404, 'no tag ' + id); }
    const users = this.cfg.tags.filter(t => t.id !== id && t.generator?.type === 'follow' && t.generator.tag === id).map(t => t.id);
    if (users.length) { throw httpError(409, 'tag ' + id + ' is followed by ' + users.join(', ')); }
    const posts = this.cfg.postings.filter(p => postingTags(p).includes(id)).map(p => p.id);
    if (posts.length) { throw httpError(409, 'tag ' + id + ' is used by production posting ' + posts.join(', ')); }
    if (alarmAckTags(this.cfg.alarmAck).includes(id)) { throw httpError(409, 'tag ' + id + ' is used for alarm acknowledgment (Alarms tab)'); }
    const tag = this.rts.get(id).tag;
    this.rts.delete(id);
    delete this.values[id];
    this.cfg.tags = this.cfg.tags.filter(t => t.id !== id);
    for (const f of this.faults.forTarget(id)) { this.faults.clear(f.id); this.emit('fault', { op: 'cleared', fault: f }); }
    this.alarms.dropTag(id);
    this.emit('structure', { op: 'remove', tag });
    this._changed();
    return { removed: id };
  }

  /*
   * mode 'merge': add new ids, replace existing; 'replace': the list becomes the whole tag set.
   * Scenario steps and random faults that point at tags no longer present are dropped (and counted).
   */
  importTags(list, mode = 'merge') {
    const incoming = (list || []).map(normalizeTag);
    const tags = mode === 'replace' ? incoming : [...this.cfg.tags.filter(t => !incoming.some(n => n.id === t.id)), ...incoming];
    const ids = new Set(tags.map(t => t.id));
    const keepStep = s => !((s.action === 'fault' && s.fault?.target !== 'device' && !ids.has(s.fault?.target)) || (s.action === 'write' && !ids.has(s.tag)) || (s.action === 'clearFaults' && s.target && s.target !== 'device' && !ids.has(s.target)));
    let dropped = 0;
    const scenarios = this.cfg.scenarios.map(s => { const steps = (s.steps || []).filter(keepStep); dropped += (s.steps || []).length - steps.length; return { ...s, steps }; });
    const randomFaults = this.cfg.randomFaults.filter(f => { const ok = f.target === 'device' || ids.has(f.target); if (!ok) { dropped++; } return ok; });
    const postings = this.cfg.postings.filter(p => { const ok = postingTags(p).every(id => ids.has(id)); if (!ok) { dropped++; } return ok; });
    const alarmAck = Object.fromEntries(Object.entries(this.cfg.alarmAck || {}).filter(([, t]) => { const ok = ids.has(t); if (!ok) { dropped++; } return ok; }));
    this.load({ ...this.cfg, tags, scenarios, randomFaults, postings, alarmAck });
    return { tags: tags.length, droppedReferences: dropped };
  }

  /*
   * Writes. A 'client' write (a protocol client) must hit a writable tag with a value of the tag's type,
   * finite, inside its data type and its range { min, max }; the UI, scenarios and the model write any
   * tag. validateWrite() only checks: → { ok: true, id } or { ok: false, id, reason, status, message },
   * reason one of 'unknown' (404) 'not-writable' (403) 'type-mismatch' 'non-finite' 'out-of-range' (400).
   * write() and writeMany() throw an Error with that status and reason (and rejected[]) and count it.
   */
  validateWrite(id, value, source = 'client') {
    const client = source === 'client';
    return checkWrite(id, this.rts.get(id)?.tag || null, value, { writable: client, values: client });
  }

  /* count a rejection a protocol server made itself (e.g. after validateWrite), so the counters and the log see it */
  rejectWrite(r, source = 'client') { this.writeRejects.record({ ...r, source }); }

  write(id, value, source = 'client') {
    const c = this.validateWrite(id, value, source);
    if (!c.ok) { this.rejectWrite(c, source); throw writeError([c]); }
    return this._applyWrite(id, value, source);
  }

  /* One request's writes, all or none: [{ id, value }] are all validated first; any rejection throws
   * (err.rejected lists every one) and nothing is written. → [{ id, value }] as written. */
  writeMany(list, source = 'client') {
    const checks = (list || []).map(w => this.validateWrite(w?.id, w?.value, source));
    const bad = checks.filter(c => !c.ok);
    if (bad.length) { for (const c of bad) { this.rejectWrite(c, source); } throw writeError(bad); }
    return list.map(w => this._applyWrite(w.id, w.value, source));
  }

  writeRejectsView() { return this.writeRejects.view(); }

  _applyWrite(id, value, source) {
    const rt = this.rts.get(id);
    const v = coerce(rt.tag, value);
    if (Array.isArray(v)) { rt.gens.forEach((g, i) => g.set(v[i])); } else { rt.gens[0].set(v); }
    rt.value = rt.trueValue = v;
    rt.quality = 'good';
    rt.ts = this.clock();
    this.values[id] = v;
    for (const c of this.alarms.evaluate(rt.tag, v, this.simT, rt.ts, this.values)) { this.emit('alarm', c); }
    this.emit('values', [{ id, value: v, quality: 'good', ts: rt.ts, source }]);
    if (source !== 'alarmAck') { this._alarmAckWrite(id, v); }
    return { id, value: jsonValue(rt.tag, v) };
  }

  /* A client (Fuuz, through the gateway) acknowledges over the device's own protocol: it writes an alarm
   * key, id or code to alarmAck.tag, or true to alarmAck.allTag. The simulator acks and resets the tag. */
  _alarmAckWrite(id, v) {
    const a = this.cfg.alarmAck || {};
    if (id === a.tag && v !== '' && v !== 0) {
      const ch = this.alarms.ackRef(v, this.clock());
      for (const x of ch) { this.emit('alarm', x); }
      this.log.add({ dir: ch.length ? 'in' : 'error', summary: ch.length ? `alarm ack ${v} via ${id}` : `alarm ack ${v} via ${id}: no unacknowledged alarm matches` });
      this.write(id, typeof v === 'string' ? '' : 0, 'alarmAck');
    } else if (id === a.allTag && v === true) {
      for (const x of this.alarms.ackAll(this.clock())) { this.emit('alarm', x); }
      this.log.add({ dir: 'in', summary: `alarm ack all via ${id}` });
      this.write(id, false, 'alarmAck');
    }
  }

  /* faults */
  injectFault(f, source = 'manual') {
    const fault = { ...f, target: f.target ?? 'device' };
    const errs = validateFault(fault, new Set(this.rts.keys()));
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    const started = this.faults.start({ ...fault, source }, this.simT, this.clock());
    this.emit('fault', { op: 'started', fault: started });
    this._checkRunAndLink();
    return started;
  }

  clearFault(id) {
    const f = this.faults.clear(id);
    if (!f) { throw httpError(404, 'no fault ' + id); }
    this.emit('fault', { op: 'cleared', fault: f });
    this._checkRunAndLink();
    return f;
  }

  clearFaults(target = null) {
    const out = [];
    for (const f of this.faults.list()) { if (!target || f.target === target) { this.faults.clear(f.id); out.push(f); this.emit('fault', { op: 'cleared', fault: f }); } }
    this._checkRunAndLink();
    return out;
  }

  setRandomFaults(defs) {
    const errs = (defs || []).flatMap((d, i) => validateFault(d, new Set(this.rts.keys())).map(e => `[${i}] ` + e));
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    this.cfg.randomFaults = defs || [];
    this.faults.setRandom(this.cfg.randomFaults, this.simT);
    this._changed();
    return this.cfg.randomFaults;
  }

  /* alarms */
  raiseAlarm(id, overrides) {
    const c = this.alarms.raise(id, this.clock(), overrides);
    if (c === null) { throw httpError(404, 'no alarm ' + id + ' in the catalog'); }
    for (const x of c) { this.emit('alarm', x); }
    return this.alarms.list();
  }

  clearAlarm(id) { for (const x of this.alarms.clear(id, this.clock())) { this.emit('alarm', x); } return this.alarms.list(); }
  ackAlarm(key) { for (const x of this.alarms.ack(key, this.clock())) { this.emit('alarm', x); } return this.alarms.list(); }
  ackAllAlarms() { for (const x of this.alarms.ackAll(this.clock())) { this.emit('alarm', x); } return this.alarms.list(); }

  setAlarmCatalog(defs) {
    const errs = this.validate({ ...this.cfg, alarms: defs });
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg.alarms = defs;
    this.alarms.setCatalog(defs);
    this._changed();
    return defs;
  }

  /* scenarios */
  setScenarios(list) {
    const ctx = { tagIds: new Set(this.rts.keys()), alarmIds: new Set(this.cfg.alarms.map(a => a.id)), states: new Set(this.model.states()) };
    const errs = (list || []).flatMap(s => (s.id ? validateSteps(s.steps, ctx) : ['id is required']).map(e => (s.id || '?') + ': ' + e));
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    this.cfg.scenarios = list || [];
    this._changed();
    return this.cfg.scenarios;
  }

  runScenario(id) {
    const s = this.cfg.scenarios.find(x => x.id === id);
    if (!s) { throw httpError(404, 'no scenario ' + id); }
    if (this.scenarios.runs.has(id)) { this.stopScenario(id); }
    const run = this.scenarios.start(s, this.simT);
    this.emit('scenario', { op: 'started', run: { id, name: run.name } });
    for (const { run: r, step } of this.scenarios.due(this.simT)) { this._runStep(r, step); }
    return this.scenarios.list(this.simT);
  }

  stopScenario(id) {
    const r = this.scenarios.stop(id);
    if (!r) { throw httpError(404, 'scenario ' + id + ' is not running'); }
    for (const fid of r.faults) { const f = this.faults.clear(fid); if (f) { this.emit('fault', { op: 'cleared', fault: f }); } }
    this._checkRunAndLink();
    this.emit('scenario', { op: 'stopped', run: { id, name: r.name } });
    return this.scenarios.list(this.simT);
  }

  _runStep(run, s) {
    try {
      switch (s.action) {
        case 'fault': run.faults.add(this.injectFault(s.fault, 'scenario:' + run.id).id); break;
        case 'clearFaults': for (const fid of [...run.faults]) { const f = this.faults.list().find(x => x.id === fid); if (f && (!s.target || f.target === s.target)) { this.clearFault(fid); run.faults.delete(fid); } } break;
        case 'alarm': this.raiseAlarm(s.id); break;
        case 'clearAlarm': this.clearAlarm(s.id); break;
        case 'write': this.write(s.tag, s.value, 'scenario'); break;
        case 'state': this.setState(s.state, true); break;
        case 'releaseState': this.releaseState(); break;
        case 'run': this.setDevice({ run: 'run' }); break;
        case 'stop': this.setDevice({ run: 'stop' }); break;
        case 'settings': this.setSettings(s.settings); break;
      }
      this.log.add({ dir: 'info', summary: `scenario ${run.id}: ${s.action}` });
    } catch (e) {
      this.log.add({ dir: 'error', summary: `scenario ${run.id}: ${s.action} failed: ${e.message}` });
    }
  }

  /* production postings */
  postingsView() { return { defined: this.cfg.postings, status: this.postings.list(), history: this.postings.history }; }

  setPostings(list) {
    const errs = validatePostings(list, this.rts.size ? new Map([...this.rts].map(([id, r]) => [id, r.tag])) : new Map());
    if (errs.length) { throw httpError(400, errs.map(e => e.path + ': ' + e.message).join('; '), errs); }
    this.cfg.postings = list || [];
    this.postings.set(this.cfg.postings);
    this.emit('posting', { op: 'defined' });
    this._changed();
    return this.postingsView();
  }

  postNow(id) { return this.postings.postNow(id); }

  /* alarm acknowledgment tags */
  setAlarmAck(a) {
    const v = { ...(a?.tag ? { tag: a.tag } : {}), ...(a?.allTag ? { allTag: a.allTag } : {}) };
    const errs = validateAlarmAck(v, new Map([...this.rts].map(([id, r]) => [id, r.tag])));
    if (errs.length) { throw httpError(400, errs.join('; '), errs); }
    this.cfg.alarmAck = v;
    this._changed();
    return v;
  }
  ackPosting(id) { return this.postings.ack(id); }

  /* config */
  exportConfig() { return structuredClone(this.cfg); }
  importConfig(cfg) { this.load(cfg); return this.exportConfig(); }
}

export { TAG_FAULTS, DEVICE_FAULTS, DATA_TYPES };
