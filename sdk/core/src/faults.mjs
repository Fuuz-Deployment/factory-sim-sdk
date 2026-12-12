/*
 * faults.mjs — tag faults (a data-quality layer over the true value) and device faults (what the
 * protocol server does to its clients).
 *
 * A fault: { id, target: 'device' | <tagId>, type, params, durationS?, source, startedAt, endsAt }.
 * Tag faults are applied in apply() to every update of the target tag. Device faults are read by
 * the protocol server through link() (see engine.mjs), which turns them into one answer per
 * request: refuse the connection, drop it, delay the reply, send an error, or answer normally.
 *
 * Random faults ({ type, target, params, mtbfS, durationS: {min,max} }) start on an exponential
 * clock (mean mtbfS of simulated time) and clear themselves after their duration.
 */

export const TAG_FAULTS = {
  stuck:      { label: 'Stuck at current value', params: [] },
  offset:     { label: 'Offset', params: ['value'] },
  drift:      { label: 'Drift', params: ['ratePerS'] },
  spike:      { label: 'Spikes', params: ['probability', 'magnitude'] },
  noise:      { label: 'Noise burst', params: ['sigma'] },
  flatline:   { label: 'Flatline', params: ['value'] },
  outOfRange: { label: 'Out of range', params: ['value'] },
  quality:    { label: 'Bad / uncertain quality', params: ['quality'] },
  nan:        { label: 'NaN', params: [] }
};

export const DEVICE_FAULTS = {
  powerOff:      { label: 'Power off (port closed)', params: [] },
  commLoss:      { label: 'Communication loss (accept, then drop)', params: [] },
  refuse:        { label: 'Refuse new connections', params: [] },
  latency:       { label: 'Latency / jitter', params: ['ms', 'jitterMs'] },
  flap:          { label: 'Intermittent disconnects', params: ['upS', 'downS'] },
  protocolError: { label: 'Protocol error replies', params: ['rate'] },
  notRunning:    { label: 'Controller not running (STOP / PROGRAM / E-stop)', params: [] }
};

const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v !== null && v !== undefined ? +v : d);

export function validateFault(f, tagIds) {
  const errs = [];
  if (!f || typeof f !== 'object') { return ['fault must be an object']; }
  if (f.target === 'device') {
    if (!DEVICE_FAULTS[f.type]) { errs.push('unknown device fault ' + JSON.stringify(f.type)); }
  } else {
    if (!tagIds.has(f.target)) { errs.push('unknown fault target ' + JSON.stringify(f.target)); }
    if (!TAG_FAULTS[f.type]) { errs.push('unknown tag fault ' + JSON.stringify(f.type)); }
  }
  const d = f.durationS;
  if (d !== undefined && d !== null) {
    const ok = typeof d === 'object' ? num(d.min, NaN) > 0 && num(d.max, NaN) >= num(d.min, NaN) : num(d, NaN) > 0;
    if (!ok) { errs.push('durationS must be > 0 (or { min, max } with 0 < min <= max)'); }
  }
  if (f.mtbfS !== undefined && !(num(f.mtbfS, NaN) > 0)) { errs.push('mtbfS must be > 0'); }
  return errs;
}

export class Faults {
  constructor(rng) {
    this.rng = rng;
    this.active = new Map();     /* id -> fault */
    this.seq = 0;
    this.random = [];            /* config: random fault definitions */
    this._randomNext = [];       /* sim time of next onset per definition */
    this._tagState = new Map();  /* faultId -> per-fault state (stuck value, drift accumulator) */
  }

  start(f, simT, now) {
    const id = f.id || ('F' + (++this.seq));
    const fault = {
      id, target: f.target, type: f.type, params: { ...(f.params || {}) },
      durationS: f.durationS ? num(f.durationS) : null, source: f.source || 'manual',
      startedAt: now, simStart: simT, endsAtSim: f.durationS ? simT + num(f.durationS) : null
    };
    this.active.set(id, fault);
    return fault;
  }

  clear(id) { const f = this.active.get(id); if (f) { this.active.delete(id); this._tagState.delete(id); } return f || null; }

  list() { return [...this.active.values()]; }

  forTarget(target) { const out = []; for (const f of this.active.values()) { if (f.target === target) { out.push(f); } } return out; }

  device(type) { for (const f of this.active.values()) { if (f.target === 'device' && f.type === type) { return f; } } return null; }

  setRandom(defs, simT) {
    this.random = Array.isArray(defs) ? defs : [];
    this._randomNext = this.random.map(d => simT + this.rng.exp(Math.max(1, num(d.mtbfS, 3600))));
  }

  /* Expire timed faults and start random ones. Returns { started: [], ended: [] }. */
  tick(simT, now, tagIds) {
    const started = [], ended = [];
    for (const f of [...this.active.values()]) {
      if (f.endsAtSim !== null && simT >= f.endsAtSim) { this.clear(f.id); ended.push(f); }
    }
    for (let i = 0; i < this.random.length; i++) {
      const d = this.random[i];
      if (d.enabled === false) { continue; }
      if (simT >= this._randomNext[i]) {
        const dur = d.durationS && typeof d.durationS === 'object' ? this.rng.uniform(num(d.durationS.min, 10), num(d.durationS.max, 60)) : num(d.durationS, 30);
        const ok = d.target === 'device' ? !!DEVICE_FAULTS[d.type] : (tagIds.has(d.target) && !!TAG_FAULTS[d.type]);
        if (ok) { started.push(this.start({ target: d.target, type: d.type, params: d.params, durationS: dur, source: 'random' }, simT, now)); }
        this._randomNext[i] = simT + dur + this.rng.exp(Math.max(1, num(d.mtbfS, 3600)));
      }
    }
    return { started, ended };
  }

  /*
   * Apply the tag's faults to a freshly generated value.
   * Returns { value, quality } (quality null = unchanged). Numbers only; non-numeric tags get
   * stuck / quality / flatline (as their literal value).
   */
  apply(tagId, value, prevValue, dt, numeric) {
    let quality = null;
    for (const f of this.active.values()) {
      if (f.target !== tagId) { continue; }
      const p = f.params;
      switch (f.type) {
        case 'stuck': {
          if (!this._tagState.has(f.id)) { this._tagState.set(f.id, prevValue); }
          value = this._tagState.get(f.id);
          break;
        }
        case 'quality': quality = p.quality === 'uncertain' ? 'uncertain' : 'bad'; break;
        case 'flatline': value = numeric ? num(p.value, 0) : (p.value ?? value); break;
        case 'outOfRange': if (numeric) { value = num(p.value, 1e6); } break;
        case 'nan': if (numeric) { value = NaN; } break;
        case 'offset': if (numeric) { value += num(p.value, 0); } break;
        case 'drift': {
          if (!numeric) { break; }
          const acc = (this._tagState.get(f.id) || 0) + num(p.ratePerS, 0.1) * (dt || 0);
          this._tagState.set(f.id, acc);
          value += acc;
          break;
        }
        case 'spike': if (numeric && this.rng.chance(num(p.probability, 0.1))) { value += (this.rng.chance(0.5) ? 1 : -1) * num(p.magnitude, 100); } break;
        case 'noise': if (numeric) { value += num(p.sigma, 1) * this.rng.normal(); } break;
      }
    }
    return { value, quality };
  }
}
