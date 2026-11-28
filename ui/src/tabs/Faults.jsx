import React, { useEffect, useState } from 'react';
import { api } from '../lib/live.js';
import { Card, Errors, Field, PageHead, fmtAgo, parseLoose, useAction } from '../components.jsx';

const PARAM_HINTS = {
  ms: 'reply delay', jitterMs: '± random', upS: 'seconds up', downS: 'seconds down', rate: '0..1 of requests',
  value: 'number', ratePerS: 'units per simulated s', probability: '0..1 per update', magnitude: '± size', sigma: 'σ', quality: 'bad or uncertain'
};

/* Inject / clear faults, and the random (MTBF) fault schedule. */
export default function Faults({ state, refresh, notify, onError }) {
  const { meta } = state;
  const [busy, run] = useAction(onError);
  const [target, setTarget] = useState('device');
  const types = target === 'device' ? meta.deviceFaults : meta.tagFaults;
  const [type, setType] = useState(Object.keys(meta.deviceFaults)[0]);
  const [params, setParams] = useState({});
  const [duration, setDuration] = useState('');
  const [err, setErr] = useState(null);
  useEffect(() => { if (!types[type]) { setType(Object.keys(types)[0]); setParams({}); } }, [target]);

  const inject = () => run(async () => {
    setErr(null);
    try {
      const p = {};
      for (const k of types[type]?.params || []) { if (params[k] !== undefined && params[k] !== '') { p[k] = parseLoose(params[k]); } }
      await api('POST', '/api/faults', { target, type, params: p, durationS: duration ? +duration : undefined });
      notify('Fault started: ' + type + ' on ' + target);
    } catch (e) { setErr(e); }
  });
  const clear = id => run(async () => { await api('DELETE', '/api/faults/' + id); });
  const clearAll = () => run(async () => { await api('DELETE', '/api/faults'); notify('All faults cleared'); });
  const quick = (t, p = {}) => run(async () => { await api('POST', '/api/faults', { target: 'device', type: t, params: p }); notify('Fault started: ' + t); });

  const label = f => (f.target === 'device' ? meta.deviceFaults[f.type]?.label : meta.tagFaults[f.type]?.label) || f.type;

  return (
    <div className="stack">
      <PageHead title="Faults" question="Break the device the way real equipment breaks: bad sensors, a dead network, a stopped controller."
        actions={<button className="btn" disabled={!state.faults.active.length || busy} onClick={clearAll}>Clear all faults</button>} />
      <div className="grid2">
        <Card title="Inject a fault">
          <div className="stack">
            <div className="form-grid">
              <Field label="Target"><select className="select" value={target} onChange={e => setTarget(e.target.value)}><option value="device">Device (connection / controller)</option>{state.tags.map(t => <option key={t.id} value={t.id}>{t.id}</option>)}</select></Field>
              <Field label="Fault"><select className="select" value={type} onChange={e => { setType(e.target.value); setParams({}); }}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
              {(types[type]?.params || []).map(k => (
                <Field key={k} label={k} hint={PARAM_HINTS[k]}>
                  {k === 'quality'
                    ? <select className="select" value={params[k] || 'bad'} onChange={e => setParams({ ...params, [k]: e.target.value })}><option>bad</option><option>uncertain</option></select>
                    : <input className="input" value={params[k] ?? ''} onChange={e => setParams({ ...params, [k]: e.target.value })} />}
                </Field>
              ))}
              <Field label="Duration (s)" hint="Empty = until cleared"><input className="input" type="number" min="1" value={duration} onChange={e => setDuration(e.target.value)} /></Field>
            </div>
            <div className="row"><button className="btn primary" disabled={busy} onClick={inject}>Start fault</button></div>
            <Errors error={err} />
          </div>
        </Card>
        <Card title="Quick device faults">
          <div className="row">
            <button className="btn" onClick={() => quick('powerOff')}>Power off</button>
            <button className="btn" onClick={() => quick('commLoss')}>Comm loss</button>
            <button className="btn" onClick={() => quick('refuse')}>Refuse connections</button>
            <button className="btn" onClick={() => quick('latency', { ms: 1500, jitterMs: 500 })}>Slow replies (1.5 s)</button>
            <button className="btn" onClick={() => quick('flap', { upS: 10, downS: 5 })}>Flapping link</button>
            <button className="btn" onClick={() => quick('protocolError', { rate: 0.3 })}>30 % error replies</button>
            <button className="btn" onClick={() => quick('notRunning')}>Controller not running</button>
          </div>
        </Card>
      </div>

      <Card title="Active faults" pad={false}>
        <table className="dense">
          <thead><tr><th>Id</th><th>Target</th><th>Fault</th><th>Params</th><th>Source</th><th>Started</th><th>Ends</th><th /></tr></thead>
          <tbody>
            {state.faults.active.map(f => (
              <tr key={f.id}>
                <td className="mono">{f.id}</td><td className="mono">{f.target}</td><td>{label(f)}</td>
                <td className="mono">{Object.keys(f.params || {}).length ? JSON.stringify(f.params) : '—'}</td>
                <td>{f.source}</td><td className="faint">{fmtAgo(f.startedAt)} ago</td>
                <td className="faint">{f.durationS ? `after ${f.durationS} s (sim)` : 'when cleared'}</td>
                <td className="actions"><button className="btn text small" onClick={() => clear(f.id)}>Clear</button></td>
              </tr>
            ))}
            {!state.faults.active.length && <tr><td colSpan={8} className="empty">No active faults. The device is healthy.</td></tr>}
          </tbody>
        </table>
      </Card>

      <RandomFaults state={state} refresh={refresh} notify={notify} onError={onError} />
    </div>
  );
}

function RandomFaults({ state, refresh, notify, onError }) {
  const { meta } = state;
  const [list, setList] = useState(state.faults.random || []);
  const [err, setErr] = useState(null);
  useEffect(() => { setList(state.faults.random || []); }, [JSON.stringify(state.faults.random)]);
  const up = (i, patch) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => { try { setErr(null); await api('PUT', '/api/faults/random', list); await refresh(); notify('Random faults saved'); } catch (e) { setErr(e); onError?.(e); } };
  return (
    <Card title="Random faults" hint="Start on their own with a mean time between failures (simulated time), and clear after their duration.">
      <table className="dense">
        <thead><tr><th>On</th><th>Target</th><th>Fault</th><th>Params (JSON)</th><th>MTBF s</th><th>Duration min s</th><th>max s</th><th /></tr></thead>
        <tbody>
          {list.map((d, i) => {
            const types = d.target === 'device' ? meta.deviceFaults : meta.tagFaults;
            const dur = typeof d.durationS === 'object' ? d.durationS : { min: d.durationS, max: d.durationS };
            return (
              <tr key={i}>
                <td><input type="checkbox" checked={d.enabled !== false} onChange={e => up(i, { enabled: e.target.checked })} /></td>
                <td><select className="select compact" value={d.target} onChange={e => up(i, { target: e.target.value })}><option value="device">device</option>{state.tags.map(t => <option key={t.id}>{t.id}</option>)}</select></td>
                <td><select className="select compact" value={d.type} onChange={e => up(i, { type: e.target.value })}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></td>
                <td><input className="input mono" defaultValue={JSON.stringify(d.params || {})} onBlur={e => { try { up(i, { params: JSON.parse(e.target.value || '{}') }); } catch { /* keep */ } }} /></td>
                <td><input className="input num-in" type="number" min="1" value={d.mtbfS ?? ''} onChange={e => up(i, { mtbfS: +e.target.value })} /></td>
                <td><input className="input num-in" type="number" min="1" value={dur.min ?? ''} onChange={e => up(i, { durationS: { min: +e.target.value, max: Math.max(+e.target.value, +(dur.max || 0)) } })} /></td>
                <td><input className="input num-in" type="number" min="1" value={dur.max ?? ''} onChange={e => up(i, { durationS: { min: +(dur.min || 1), max: +e.target.value } })} /></td>
                <td><button className="btn text small" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button></td>
              </tr>
            );
          })}
          {!list.length && <tr><td colSpan={8} className="empty">No random faults.</td></tr>}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn small" onClick={() => setList([...list, { target: 'device', type: 'commLoss', params: {}, mtbfS: 3600, durationS: { min: 10, max: 60 }, enabled: true }])}>Add random fault</button>
        <button className="btn primary small" disabled={JSON.stringify(list) === JSON.stringify(state.faults.random || [])} onClick={save}>Save random faults</button>
      </div>
      <Errors error={err} />
    </Card>
  );
}
