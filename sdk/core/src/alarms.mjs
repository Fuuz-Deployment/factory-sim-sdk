/*
 * alarms.mjs — limit alarms on tags and the device's discrete alarm catalog.
 *
 * One runtime record per alarm: { key, kind: 'limit'|'catalog', id, tagId?, code, text, severity,
 * category, active, acked, activeAt, clearedAt, ackedAt, value? }. An alarm stays in the active list
 * until it has cleared AND been acknowledged (ISA-18.2 style); `active` is the condition itself.
 *
 * Limit alarms (tag.alarms[]): { type: hihi|hi|lo|lolo|deviation|discrete, limit, deadband,
 * delayS, severity, text, code, setpoint (deviation: tag id or number), on (discrete: value) }.
 * Catalog alarms (config.alarms[]): { id, code, text, severity, category } raised by the UI, the
 * API, a scenario or the app's device model.
 *
 * Each app maps these records to its protocol's native form (A&C events, MTConnect Conditions,
 * Logix alarm bits, ALM[] registers…); the core only keeps the state and emits changes.
 */

export const LIMIT_TYPES = ['hihi', 'hi', 'lo', 'lolo', 'deviation', 'discrete'];
const DEFAULT_SEVERITY = { hihi: 800, hi: 500, lo: 500, lolo: 800, deviation: 500, discrete: 500 };
const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v !== null && v !== undefined ? +v : d);

export function validateLimit(a) {
  const errs = [];
  if (!LIMIT_TYPES.includes(a?.type)) { errs.push('unknown alarm type ' + JSON.stringify(a?.type)); return errs; }
  if (a.type !== 'discrete' && !Number.isFinite(+a.limit)) { errs.push(a.type + ' needs a numeric limit'); }
  return errs;
}

export class Alarms {
  constructor(historySize = 500) {
    this.records = new Map();   /* key -> record */
    this.catalog = new Map();   /* id -> catalog def */
    this.history = [];
    this.historySize = historySize;
    this._pending = new Map();  /* limit key -> sim time the condition first became true (delay) */
  }

  setCatalog(defs) {
    this.catalog = new Map((defs || []).map(d => [d.id, d]));
    for (const [k, r] of this.records) { if (r.kind === 'catalog' && !this.catalog.has(r.id)) { this.records.delete(k); } }
  }

  _push(rec, event, now) {
    this.history.push({ at: now, event, key: rec.key, id: rec.id, code: rec.code, text: rec.text, severity: rec.severity, tagId: rec.tagId ?? null, value: rec.value ?? null });
    if (this.history.length > this.historySize) { this.history.splice(0, this.history.length - this.historySize); }
  }

  _set(key, base, active, now, value) {
    let r = this.records.get(key);
    const changes = [];
    if (active) {
      if (!r || !r.active) {
        r = { ...base, key, active: true, acked: false, activeAt: now, clearedAt: null, ackedAt: null, value };
        this.records.set(key, r);
        this._push(r, 'raised', now);
        changes.push({ op: 'raised', alarm: r });
      } else if (value !== undefined) { r.value = value; }
    } else if (r && r.active) {
      r.active = false; r.clearedAt = now; if (value !== undefined) { r.value = value; }
      this._push(r, 'cleared', now);
      changes.push({ op: 'cleared', alarm: r });
      if (r.acked) { this.records.delete(key); changes.push({ op: 'removed', alarm: r }); }
    }
    return changes;
  }

  raise(id, now, overrides = {}) {
    const d = this.catalog.get(id);
    if (!d) { return null; }
    return this._set('cat:' + id, { kind: 'catalog', id, code: d.code ?? id, text: overrides.text ?? d.text ?? id, severity: num(d.severity, 500), category: d.category ?? null }, true, now);
  }

  clear(id, now) { return this._set(id.startsWith('cat:') || id.startsWith('lim:') ? id : 'cat:' + id, {}, false, now); }

  ack(key, now) {
    const r = this.records.get(key) || this.records.get('cat:' + key);
    if (!r || r.acked) { return []; }
    r.acked = true; r.ackedAt = now;
    this._push(r, 'acked', now);
    const out = [{ op: 'acked', alarm: r }];
    if (!r.active) { this.records.delete(r.key); out.push({ op: 'removed', alarm: r }); }
    return out;
  }

  /* Acknowledge by any reference a client knows: the record key, the catalog / limit id, or the alarm code.
   * Returns [] when nothing unacknowledged matches. */
  ackRef(ref, now) {
    const want = String(ref ?? '').trim();
    if (!want) { return []; }
    const out = [];
    for (const r of [...this.records.values()]) {
      if (!r.acked && (r.key === want || String(r.id) === want || String(r.code) === want)) { out.push(...this.ack(r.key, now)); }
    }
    return out;
  }

  ackAll(now) { const out = []; for (const k of [...this.records.keys()]) { out.push(...this.ack(k, now)); } return out; }

  /* Evaluate a tag's limit alarms against its (faulted) value. */
  evaluate(tag, value, simT, now, tagValues) {
    const out = [];
    if (!Array.isArray(tag.alarms) || !tag.alarms.length || Array.isArray(value)) { return out; }
    tag.alarms.forEach((a, i) => {
      const key = 'lim:' + tag.id + ':' + (a.id || a.type + i);
      const r = this.records.get(key);
      const db = num(a.deadband, 0);
      const lim = num(a.limit, 0);
      const v = typeof value === 'boolean' ? (value ? 1 : 0) : num(value, NaN);
      let cond;
      switch (a.type) {
        case 'hihi': case 'hi': cond = r?.active ? v > lim - db : v > lim; break;
        case 'lo': case 'lolo': cond = r?.active ? v < lim + db : v < lim; break;
        case 'deviation': {
          const sp = typeof a.setpoint === 'string' ? num(tagValues[a.setpoint], 0) : num(a.setpoint, 0);
          const d = Math.abs(v - sp);
          cond = r?.active ? d > lim - db : d > lim;
          break;
        }
        case 'discrete': cond = value === (a.on ?? true) || (typeof a.on === 'number' && v === a.on); break;
        default: cond = false;
      }
      if (Number.isNaN(v) && a.type !== 'discrete') { cond = false; }
      const delay = num(a.delayS, 0);
      if (!cond) { this._pending.delete(key); }
      else if (!r?.active && delay > 0) {
        if (!this._pending.has(key)) { this._pending.set(key, simT); }
        if (simT - this._pending.get(key) < delay) { cond = false; }
      }
      out.push(...this._set(key, {
        kind: 'limit', id: a.id || (tag.id + '.' + a.type), tagId: tag.id, limitType: a.type,
        code: a.code ?? (tag.id + '_' + a.type.toUpperCase()), text: a.text ?? `${tag.name || tag.id} ${a.type.toUpperCase()}`,
        severity: num(a.severity, DEFAULT_SEVERITY[a.type]), category: a.category ?? 'process'
      }, cond, now, value));
    });
    return out;
  }

  /* Drop records for a removed tag. */
  dropTag(tagId) { for (const k of [...this.records.keys()]) { if (k.startsWith('lim:' + tagId + ':')) { this.records.delete(k); } } }

  list() { return [...this.records.values()]; }
}
