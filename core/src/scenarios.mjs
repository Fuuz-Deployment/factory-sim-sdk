/*
 * scenarios.mjs — named, timed scripts of faults, alarms, writes and state changes.
 *
 * scenario = { id, name, description, steps: [
 *   { atS: 0,  action: 'fault', fault: { target: 'device'|<tagId>, type, params, durationS } },
 *   { atS: 5,  action: 'clearFaults', target?: 'device'|<tagId> },   // only faults this run started
 *   { atS: 5,  action: 'alarm', id: '<catalog id>' },
 *   { atS: 20, action: 'clearAlarm', id: '<catalog id>' },
 *   { atS: 2,  action: 'write', tag: '<tagId>', value: 42 },
 *   { atS: 0,  action: 'state', state: 'Fault' },                     // hold a model state
 *   { atS: 30, action: 'releaseState' },                              // back to automatic
 *   { atS: 0,  action: 'run' | 'stop' }                               // controller run / stop
 *   { atS: 0,  action: 'settings', settings: { putGet: false } }        // merge into the app settings
 * ] }
 * atS is simulated seconds from the start of the run. Stopping a run clears the faults it started.
 */

export const STEP_ACTIONS = ['fault', 'clearFaults', 'alarm', 'clearAlarm', 'write', 'state', 'releaseState', 'run', 'stop', 'settings'];

export function validateSteps(steps, { tagIds, alarmIds, states }) {
  const errs = [];
  if (!Array.isArray(steps)) { return ['steps must be an array']; }
  steps.forEach((s, i) => {
    const p = `steps[${i}]: `;
    if (!STEP_ACTIONS.includes(s?.action)) { errs.push(p + 'unknown action ' + JSON.stringify(s?.action)); return; }
    if (!(+s.atS >= 0)) { errs.push(p + 'atS must be >= 0'); }
    if (s.action === 'fault' && (!s.fault || (s.fault.target !== 'device' && !tagIds.has(s.fault.target)))) { errs.push(p + 'fault.target must be "device" or a tag id'); }
    if ((s.action === 'alarm' || s.action === 'clearAlarm') && !alarmIds.has(s.id)) { errs.push(p + 'unknown alarm ' + s.id); }
    if (s.action === 'write' && !tagIds.has(s.tag)) { errs.push(p + 'unknown tag ' + s.tag); }
    if (s.action === 'state' && !states.has(s.state)) { errs.push(p + 'unknown state ' + s.state); }
    if (s.action === 'settings' && (!s.settings || typeof s.settings !== 'object' || Array.isArray(s.settings))) { errs.push(p + 'settings must be an object'); }
  });
  return errs;
}

export class ScenarioRunner {
  constructor() { this.runs = new Map(); }   /* scenarioId -> { startSim, pending: [steps], faults: Set } */

  start(scn, simT) {
    const steps = [...(scn.steps || [])].sort((a, b) => (+a.atS) - (+b.atS));
    const run = { id: scn.id, name: scn.name || scn.id, startSim: simT, pending: steps, faults: new Set(), total: steps.length };
    this.runs.set(scn.id, run);
    return run;
  }

  /* Steps due now, removed from the pending list. */
  due(simT) {
    const out = [];
    for (const run of this.runs.values()) {
      while (run.pending.length && simT - run.startSim >= +run.pending[0].atS) { out.push({ run, step: run.pending.shift() }); }
    }
    return out;
  }

  finished() { const done = []; for (const [id, r] of this.runs) { if (!r.pending.length) { done.push(r); this.runs.delete(id); } } return done; }

  stop(id) { const r = this.runs.get(id); this.runs.delete(id); return r || null; }

  list(simT) { return [...this.runs.values()].map(r => ({ id: r.id, name: r.name, elapsedS: simT - r.startSim, remaining: r.pending.length, total: r.total })); }
}
