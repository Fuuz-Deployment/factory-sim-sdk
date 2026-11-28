/*
 * model.mjs — the device's state machine.
 *
 * The default model reads config.model:
 *   { initial: 'Running',
 *     states: { Running: { dwellS: { min: 600, max: 1800 }, next: { Idle: 3, Fault: 1 } },
 *               Idle:    { dwellS: 60, next: { Running: 1 } },
 *               Fault:   { dwellS: { min: 30, max: 120 }, next: { Running: 1 }, alarm: 'SERVO_OVERLOAD' } } }
 * A state without `next` (or with auto: false) is held until someone sets another state.
 * `alarm` raises that catalog alarm while the state is current.
 *
 * An app can replace this with its own model: any object with { state, tick(dtS, sim), set(state),
 * states() } (CNC execution, PackML, Logix run/program …). Generators see `state` either way.
 */

const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v !== null && v !== undefined ? +v : d);

export class StateModel {
  constructor(cfg, rng) {
    this.cfg = cfg && cfg.states && Object.keys(cfg.states).length ? cfg : { initial: 'Running', states: { Running: {} } };
    this.rng = rng;
    this.state = this.cfg.initial && this.cfg.states[this.cfg.initial] ? this.cfg.initial : Object.keys(this.cfg.states)[0];
    this.since = 0;            /* sim seconds in the current state */
    this.dwell = this._dwell(this.state);
    this.auto = true;          /* false while a state is held by hand */
  }

  states() { return Object.keys(this.cfg.states); }

  _dwell(s) {
    const d = this.cfg.states[s]?.dwellS;
    if (d === undefined) { return Infinity; }
    return typeof d === 'object' ? this.rng.uniform(num(d.min, 60), num(d.max, 600)) : num(d, 60);
  }

  /* Returns the new state when it changed, else null. */
  tick(dtS) {
    this.since += dtS;
    const def = this.cfg.states[this.state] || {};
    if (!this.auto || def.auto === false || !def.next || this.since < this.dwell) { return null; }
    const opts = Object.entries(def.next).filter(([s, w]) => this.cfg.states[s] && num(w) > 0).map(([s, w]) => ({ s, weight: num(w) }));
    if (!opts.length) { return null; }
    return this._enter(this.rng.weighted(opts).s);
  }

  set(state, hold = true) {
    if (!this.cfg.states[state]) { throw Object.assign(new Error('unknown state ' + state), { status: 400 }); }
    this.auto = !hold;
    return this._enter(state);
  }

  release() { this.auto = true; }

  _enter(s) {
    const prev = this.state;
    this.state = s; this.since = 0; this.dwell = this._dwell(s);
    return prev === s ? null : s;
  }

  alarmFor(s) { return this.cfg.states[s]?.alarm || null; }
}
