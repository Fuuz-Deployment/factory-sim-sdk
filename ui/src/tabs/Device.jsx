import React, { useEffect, useState } from 'react';
import { api } from '../lib/live.js';
import { Card, Errors, Field, PageHead, Segmented, useAction, fmtDuration } from '../components.jsx';

/*
 * App-defined settings (meta.settingsFields: [{ key, label, type: text|number|select|bool, options, hint }]),
 * plus a JSON editor for everything (nested settings such as per-device options).
 */
function Settings({ state, notify, onError }) {
  const fields = state.meta.settingsFields || [];
  const [form, setForm] = useState(state.settings || {});
  const [json, setJson] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { setForm(state.settings || {}); }, [JSON.stringify(state.settings)]);
  if (!fields.length && !Object.keys(state.settings || {}).length) { return null; }
  const save = async body => {
    try { setErr(null); await api('PUT', '/api/settings' + (json !== null ? '?replace=1' : ''), body); setJson(null); notify('Settings saved'); } catch (e) { setErr(e); onError?.(e); }
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(state.settings || {});
  return (
    <Card title="Protocol settings" hint="Options this simulator adds on top of the common ones."
      right={<button className="btn text small" onClick={() => setJson(json === null ? JSON.stringify(state.settings || {}, null, 2) : null)}>{json === null ? 'Edit as JSON' : 'Back to form'}</button>}>
      <div className="stack">
        {json === null ? (
          <div className="form-grid">
            {fields.map(f => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                {f.type === 'select'
                  ? <select className="select" value={form[f.key] ?? ''} onChange={e => setForm({ ...form, [f.key]: e.target.value })}>{(f.options || []).map(o => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select>
                  : f.type === 'bool'
                    ? <label className="switch"><input type="checkbox" checked={!!form[f.key]} onChange={e => setForm({ ...form, [f.key]: e.target.checked })} /> {form[f.key] ? 'On' : 'Off'}</label>
                    : <input className={'input' + (f.mono ? ' mono' : '')} type={f.type === 'number' ? 'number' : 'text'} value={form[f.key] ?? ''} onChange={e => setForm({ ...form, [f.key]: f.type === 'number' ? (e.target.value === '' ? undefined : +e.target.value) : e.target.value })} />}
              </Field>
            ))}
            {!fields.length && <span className="muted">Edit these as JSON.</span>}
          </div>
        ) : <textarea className="input" style={{ minHeight: 220 }} value={json} onChange={e => setJson(e.target.value)} spellCheck={false} />}
        <div className="row">
          <button className="btn primary small" disabled={json === null && !dirty} onClick={() => { if (json === null) { save(form); } else { try { save(JSON.parse(json)); } catch (e) { setErr(e); } } }}>Save settings</button>
        </div>
        <Errors error={err} />
      </div>
    </Card>
  );
}

/* Device identity (rename = the identity the protocol reports), run control, state model, rates. */
export default function Device({ state, refresh, notify, onError }) {
  const d = state.device;
  const meta = state.meta;
  const [busy, run] = useAction(onError);
  const [form, setForm] = useState(null);
  const [groups, setGroups] = useState(state.groups);

  useEffect(() => { setForm({ name: d.name, description: d.description || '', identity: { ...(d.identity || {}) }, updateMs: d.updateMs, timeFactor: d.timeFactor }); }, [d.name, d.description, JSON.stringify(d.identity), d.updateMs, d.timeFactor]);
  useEffect(() => { setGroups(state.groups); }, [JSON.stringify(state.groups)]);
  if (!form) { return null; }

  const idFields = meta.identityFields?.length ? meta.identityFields : Object.keys(form.identity).map(k => ({ key: k, label: k, type: 'text' }));
  const dirty = form.name !== d.name || form.description !== (d.description || '') || JSON.stringify(form.identity) !== JSON.stringify(d.identity || {}) || +form.updateMs !== d.updateMs || +form.timeFactor !== d.timeFactor;
  const save = () => run(async () => {
    await api('PUT', '/api/device', { name: form.name, description: form.description, identity: form.identity, updateMs: +form.updateMs, timeFactor: +form.timeFactor });
    notify('Device saved');
  });
  const setRun = r => run(async () => { await api('PUT', '/api/device', { run: r }); notify(r === 'run' ? 'Controller running' : 'Controller stopped: values frozen'); });
  const setStateTo = s => run(async () => { await api('POST', '/api/device/state', { state: s, hold: true }); });
  const release = () => run(async () => { await api('POST', '/api/device/state', { release: true }); });
  const power = on => run(async () => {
    if (on) { for (const f of state.faults.active.filter(f => f.target === 'device' && f.type === 'powerOff')) { await api('DELETE', '/api/faults/' + f.id); } notify('Power on'); }
    else { await api('POST', '/api/faults', { target: 'device', type: 'powerOff' }); notify('Power off: the protocol port is closed'); }
  });
  const saveGroups = () => run(async () => { await api('PUT', '/api/groups', groups.map(g => ({ ...g, updateMs: +g.updateMs }))); await refresh(); notify('Rate groups saved'); });
  const idSet = (k, v) => setForm(f => ({ ...f, identity: { ...f.identity, [k]: v } }));
  const powered = d.link?.powered !== false;

  return (
    <div className="stack">
      <PageHead title="Device" question="What the client sees: name, identity, run state, and how often values change."
        actions={<button className="btn primary" disabled={!dirty || busy} onClick={save}>Save device</button>} />
      <div className="grid2">
        <Card title="Identity" hint="Renaming changes what the protocol reports (controller name, device name, node id…).">
          <div className="form-grid">
            <Field label="Device name"><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Description"><input className="input" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Field>
            {idFields.map(f => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                {f.type === 'select'
                  ? <select className="select" value={form.identity[f.key] ?? ''} onChange={e => idSet(f.key, e.target.value)}>{(f.options || []).map(o => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select>
                  : <input className={'input' + (f.mono ? ' mono' : '')} type={f.type === 'number' ? 'number' : 'text'} value={form.identity[f.key] ?? ''} onChange={e => idSet(f.key, f.type === 'number' ? +e.target.value : e.target.value)} />}
              </Field>
            ))}
          </div>
        </Card>

        <Card title="Endpoints" hint="Point a client here.">
          <div className="stack" style={{ gap: 8 }}>
            {(meta.endpoints || []).map(e => (
              <div className="endpoint" key={e.url}><span className="k">{e.label}</span><span style={{ flex: 1 }}>{e.url}</span>
                <button className="btn text small" onClick={() => { navigator.clipboard?.writeText(e.url); notify('Copied'); }}>Copy</button></div>
            ))}
            {!meta.endpoints?.length && <span className="muted">This app does not list endpoints.</span>}
            {meta.notes && <p className="muted" style={{ margin: 0 }}>{meta.notes}</p>}
            <div className="kv"><span className="k">Uptime</span><span>{fmtDuration(d.uptimeS)}</span><span className="k">Simulated time</span><span>{fmtDuration(d.simTimeS)}</span><span className="k">Seed</span><span className="mono">{d.seed}</span></div>
          </div>
        </Card>

        <Card title="Run control" hint="STOP freezes every value (writes are still accepted), as on a controller in STOP / PROGRAM.">
          <div className="stack">
            <div className="row">
              <Segmented label="Run state" value={d.run} onChange={setRun} options={[{ value: 'run', label: 'Run' }, { value: 'stop', label: 'Stop' }]} />
              <Segmented label="Power" value={powered ? 'on' : 'off'} onChange={v => power(v === 'on')} options={[{ value: 'on', label: 'Power on' }, { value: 'off', label: 'Power off', title: 'Closes the protocol port' }]} />
            </div>
            <div>
              <div className="section-title" style={{ marginTop: 8 }}>Device state{d.stateHeld ? ' · held by hand' : ' · automatic'}</div>
              <div className="state-buttons">
                {d.states.map(s => <button key={s} className="btn small" aria-pressed={d.state === s} onClick={() => setStateTo(s)}>{s}</button>)}
                {d.stateHeld && <button className="btn text small" onClick={release}>Release to automatic</button>}
              </div>
            </div>
          </div>
        </Card>

        <Settings state={state} notify={notify} onError={onError} />

        <Card title="Rates" hint="Real-time update cadence. Time acceleration speeds up the process, not the update rate.">
          <div className="stack">
            <div className="form-grid">
              <Field label="Default update rate (ms)" hint="Tags without their own rate or group"><input className="input" type="number" min="50" step="50" value={form.updateMs} onChange={e => setForm({ ...form, updateMs: e.target.value })} /></Field>
              <Field label="Time acceleration (×)" hint="1 = real time; 60 = a minute per second"><input className="input" type="number" min="0.01" step="any" value={form.timeFactor} onChange={e => setForm({ ...form, timeFactor: e.target.value })} /></Field>
            </div>
            <div className="section-title">Rate groups</div>
            <table className="dense">
              <thead><tr><th>Id</th><th>Name</th><th>Update ms</th><th>Tags</th><th /></tr></thead>
              <tbody>
                {groups.map((g, i) => (
                  <tr key={i}>
                    <td><input className="input mono" style={{ width: 110 }} value={g.id} onChange={e => setGroups(groups.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)))} /></td>
                    <td><input className="input" value={g.name || ''} onChange={e => setGroups(groups.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                    <td><input className="input num-in" type="number" min="50" step="50" value={g.updateMs} onChange={e => setGroups(groups.map((x, j) => (j === i ? { ...x, updateMs: e.target.value } : x)))} /></td>
                    <td className="num">{state.tags.filter(t => t.group === g.id).length}</td>
                    <td className="actions"><button className="btn text small" onClick={() => setGroups(groups.filter((_, j) => j !== i))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row">
              <button className="btn small" onClick={() => setGroups([...groups, { id: 'group' + (groups.length + 1), name: '', updateMs: 1000 }])}>Add group</button>
              <button className="btn primary small" disabled={busy || JSON.stringify(groups) === JSON.stringify(state.groups)} onClick={saveGroups}>Save groups</button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
