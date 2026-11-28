import React, { useState } from 'react';
import { api } from '../lib/live.js';
import { Card, Errors, Modal, PageHead, fmtDuration, useAction } from '../components.jsx';

const EXAMPLE = {
  id: 'new-scenario', name: 'New scenario', description: '',
  steps: [
    { atS: 0, action: 'fault', fault: { target: 'device', type: 'latency', params: { ms: 500 }, durationS: 60 } },
    { atS: 10, action: 'alarm', id: '<catalog alarm id>' },
    { atS: 30, action: 'clearFaults' }
  ]
};

/* Run, stop and edit scripted sequences of faults, alarms, writes and state changes. */
export default function Scenarios({ state, refresh, notify, onError }) {
  const [busy, run] = useAction(onError);
  const [edit, setEdit] = useState(null);   /* { index, text } */
  const running = new Map(state.scenarios.running.map(r => [r.id, r]));

  const start = id => run(async () => { await api('POST', `/api/scenarios/${id}/run`, {}); notify('Started ' + id); });
  const stop = id => run(async () => { await api('POST', `/api/scenarios/${id}/stop`, {}); notify('Stopped ' + id + ' (its faults are cleared)'); });
  const remove = i => run(async () => { if (!confirm('Delete this scenario?')) { return; } await api('PUT', '/api/scenarios', state.scenarios.defined.filter((_, j) => j !== i)); await refresh(); });

  return (
    <div className="stack">
      <PageHead title="Scenarios" question="One click to replay a failure story. Steps run on simulated time; stopping a run clears the faults it started."
        actions={<button className="btn primary" onClick={() => setEdit({ index: -1, text: JSON.stringify(EXAMPLE, null, 2) })}>New scenario</button>} />
      <div className="grid2">
        {state.scenarios.defined.map((s, i) => {
          const r = running.get(s.id);
          return (
            <Card key={s.id} title={s.name || s.id} hint={s.id} right={r
              ? <button className="btn small" disabled={busy} onClick={() => stop(s.id)}>Stop</button>
              : <button className="btn primary small" disabled={busy} onClick={() => start(s.id)}>Run</button>}>
              <div className="stack" style={{ gap: 8 }}>
                {s.description && <div className="muted">{s.description}</div>}
                {r && <div className="banner info">Running: {fmtDuration(r.elapsedS)} in, {r.remaining} of {r.total} steps to go.</div>}
                <table className="dense">
                  <tbody>
                    {(s.steps || []).map((st, j) => <tr key={j}><td className="num faint" style={{ width: 60 }}>{st.atS} s</td><td>{describe(st)}</td></tr>)}
                  </tbody>
                </table>
                <div className="row">
                  <button className="btn text small" onClick={() => setEdit({ index: i, text: JSON.stringify(s, null, 2) })}>Edit</button>
                  <button className="btn text small" onClick={() => remove(i)}>Delete</button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      {!state.scenarios.defined.length && <div className="card empty">No scenarios yet.</div>}
      {edit && <ScenarioEditor {...edit} state={state} refresh={refresh} notify={notify} onClose={() => setEdit(null)} />}
    </div>
  );
}

function describe(s) {
  switch (s.action) {
    case 'fault': return `Fault ${s.fault?.type} on ${s.fault?.target}${s.fault?.params && Object.keys(s.fault.params).length ? ' ' + JSON.stringify(s.fault.params) : ''}${s.fault?.durationS ? ` for ${s.fault.durationS} s` : ''}`;
    case 'clearFaults': return 'Clear this run\'s faults' + (s.target ? ' on ' + s.target : '');
    case 'alarm': return 'Raise alarm ' + s.id;
    case 'clearAlarm': return 'Clear alarm ' + s.id;
    case 'write': return `Write ${JSON.stringify(s.value)} to ${s.tag}`;
    case 'state': return 'Hold state ' + s.state;
    case 'releaseState': return 'Release state to automatic';
    case 'run': return 'Controller RUN';
    case 'stop': return 'Controller STOP';
    default: return JSON.stringify(s);
  }
}

function ScenarioEditor({ index, text: initial, state, refresh, notify, onClose }) {
  const [text, setText] = useState(initial);
  const [err, setErr] = useState(null);
  const save = async () => {
    try {
      const s = JSON.parse(text);
      const list = state.scenarios.defined.slice();
      if (index < 0) { list.push(s); } else { list[index] = s; }
      await api('PUT', '/api/scenarios', list);
      await refresh();
      notify('Scenario saved');
      onClose();
    } catch (e) { setErr(e); }
  };
  return (
    <Modal wide title={index < 0 ? 'New scenario' : 'Edit scenario'} onClose={onClose} foot={<><button className="btn text" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <p className="muted" style={{ margin: 0 }}>Actions: {state.meta.stepActions.join(', ')}. A fault step takes {'{ target, type, params, durationS }'}; target is "device" or a tag id.</p>
      <textarea className="input" style={{ minHeight: 360 }} value={text} onChange={e => setText(e.target.value)} spellCheck={false} />
      <Errors error={err} />
    </Modal>
  );
}
