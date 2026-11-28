import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/live.js';
import { Errors, Field, Modal, PageHead, Sparkline, fmtTime, fmtValue, parseLoose, useAction } from '../components.jsx';

const LIMIT_DEFAULT = { type: 'hi', limit: 0, deadband: 0, delayS: 0, severity: 500, text: '' };

/* Live tag table with add / edit / clone / delete / write. Address fields come from the app (/api/meta). */
export default function Tags({ state, historyRef, notify, onError }) {
  const { meta } = state;
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);    /* { mode: 'add'|'edit', tag } */
  const [writing, setWriting] = useState(null);
  const [, setTick] = useState(0);
  const [busy, run] = useAction(onError);
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 1000); return () => clearInterval(t); }, []);

  const faulted = useMemo(() => new Map(state.faults.active.filter(f => f.target !== 'device').map(f => [f.target, f.type])), [state.faults.active]);
  const addrKeys = (meta.addressFields || []).slice(0, 3).map(f => f.key);
  const rows = state.tags.filter(t => !q || (t.id + ' ' + t.name + ' ' + JSON.stringify(t.address || {})).toLowerCase().includes(q.toLowerCase()));
  const rateOf = t => (t.updateMs ? t.updateMs + ' ms' : t.group ? t.group + ' · ' + t.intervalMs + ' ms' : t.intervalMs + ' ms');

  const del = t => run(async () => { if (!confirm(`Delete tag ${t.id}? Clients reading it will get "not found".`)) { return; } await api('DELETE', '/api/tags/' + t.id); notify('Deleted ' + t.id); });

  return (
    <div className="stack">
      <PageHead title="Tags" question={`${state.tags.length} tags. Values update live; edits take effect immediately and the protocol server sees them.`}
        actions={<>
          <input className="input" placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} style={{ width: 220 }} />
          <button className="btn primary" onClick={() => setEdit({ mode: 'add', tag: blankTag(meta) })}>Add tag</button>
        </>} />
      <div className="card table-wrap">
        <table className="dense">
          <thead><tr>
            <th>Tag</th>{addrKeys.map(k => <th key={k}>{(meta.addressFields.find(f => f.key === k) || {}).label || k}</th>)}
            <th>Type</th><th className="r">Value</th><th>Trend</th><th>Quality</th><th>Updated</th><th>Rate</th><th>RW</th><th />
          </tr></thead>
          <tbody>
            {rows.map(t => (
              <tr key={t.id} className={'q-' + t.quality + (faulted.has(t.id) ? ' faulted' : '')}>
                <td><div className="mono">{t.id}</div>{t.name !== t.id && <div className="faint" style={{ fontSize: 11 }}>{t.name}</div>}</td>
                {addrKeys.map(k => <td key={k} className="mono">{fmtAddr(t.address?.[k])}</td>)}
                <td className="mono">{t.dataType}{t.arrayLength ? `[${t.arrayLength}]` : ''}</td>
                <td className="v r" title={JSON.stringify(t.value)}>{fmtValue(t.value, t)} <span className="faint">{t.unit}</span></td>
                <td><Sparkline values={historyRef.current.get(t.id)} /></td>
                <td>{t.quality}{faulted.has(t.id) && <span className="badge warn" style={{ marginLeft: 6 }}>{faulted.get(t.id)}</span>}</td>
                <td className="faint">{fmtTime(t.ts)}</td>
                <td className="faint nowrap">{rateOf(t)}</td>
                <td>{t.writable ? 'RW' : 'R'}</td>
                <td className="actions">
                  <button className="btn text small" onClick={() => setWriting(t)}>Write</button>
                  <button className="btn text small" onClick={() => setEdit({ mode: 'edit', tag: t })}>Edit</button>
                  <button className="btn text small" onClick={() => setEdit({ mode: 'add', tag: { ...strip(t), id: t.id + '_copy', name: t.name + ' (copy)' } })}>Clone</button>
                  <button className="btn text small" disabled={busy} onClick={() => del(t)}>Delete</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={10 + addrKeys.length} className="empty">No tags match.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <TagEditor meta={meta} groups={state.groups} tags={state.tags} {...edit} onClose={() => setEdit(null)} notify={notify} />}
      {writing && <WriteDialog tag={state.tags.find(t => t.id === writing.id) || writing} onClose={() => setWriting(null)} notify={notify} />}
    </div>
  );
}

const fmtAddr = v => (v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const strip = t => { const { value, quality, ts, intervalMs, ...rest } = t; return structuredClone(rest); };

function blankTag(meta) {
  const address = {};
  for (const f of meta.addressFields || []) { if (f.default !== undefined) { address[f.key] = f.default; } }
  return { id: '', name: '', description: '', dataType: 'float32', unit: '', writable: false, generator: { type: 'sine', min: 0, max: 100, periodS: 60 }, alarms: [], address };
}

function WriteDialog({ tag, onClose, notify }) {
  const [v, setV] = useState(JSON.stringify(tag.value));
  const [err, setErr] = useState(null);
  const submit = async () => {
    try { let val; try { val = JSON.parse(v); } catch { val = v; } await api('POST', `/api/tags/${tag.id}/write`, { value: val }); notify(`Wrote ${tag.id}`); onClose(); } catch (e) { setErr(e); }
  };
  return (
    <Modal title={'Write ' + tag.id} onClose={onClose} foot={<><button className="btn text" onClick={onClose}>Cancel</button><button className="btn primary" onClick={submit}>Write</button></>}>
      <p className="muted" style={{ margin: 0 }}>Writes as the UI (allowed even on read-only tags). Stateful generators continue from the value: a counter restarts from it, a random walk wanders on from it. Stateless ones (sine, ramp) overwrite it at the next update.</p>
      <Field label={`Value (${tag.dataType}${tag.arrayLength ? `[${tag.arrayLength}]` : ''}, JSON for arrays)`}><input className="input mono" autoFocus value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { submit(); } }} /></Field>
      <Errors error={err} />
    </Modal>
  );
}

function TagEditor({ meta, groups, tags, mode, tag: initial, onClose, notify }) {
  const [t, setT] = useState(() => strip(initial));
  const [err, setErr] = useState(null);
  const [advanced, setAdvanced] = useState(false);
  const [addrJson, setAddrJson] = useState(JSON.stringify(initial.address || {}, null, 2));
  const set = patch => setT(x => ({ ...x, ...patch }));
  const gen = t.generator || { type: 'manual' };
  const setGen = patch => set({ generator: { ...gen, ...patch } });
  const gt = meta.generatorTypes[gen.type] || { fields: [] };
  const rateMode = t.updateMs ? 'custom' : t.group ? 'group' : 'device';

  const save = async () => {
    try {
      const body = { ...t };
      if (advanced) { body.address = JSON.parse(addrJson || '{}'); }
      if (rateMode !== 'custom') { delete body.updateMs; }
      if (rateMode !== 'group') { delete body.group; }
      if (body.range && body.range.min === undefined && body.range.max === undefined) { delete body.range; }
      if (mode === 'add') { await api('POST', '/api/tags', body); notify('Added ' + body.id); } else { await api('PUT', '/api/tags/' + initial.id, body); notify('Saved ' + body.id); }
      onClose();
    } catch (e) { setErr(e); }
  };

  return (
    <Modal wide title={mode === 'add' ? 'Add tag' : 'Edit ' + initial.id} onClose={onClose}
      foot={<><button className="btn text" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>{mode === 'add' ? 'Add tag' : 'Save'}</button></>}>
      <div className="form-grid">
        <Field label="Id" hint="Letters, digits, _ ; used in expressions"><input className="input mono" value={t.id} disabled={mode === 'edit'} onChange={e => set({ id: e.target.value })} /></Field>
        <Field label="Name"><input className="input" value={t.name} onChange={e => set({ name: e.target.value })} /></Field>
        <Field label="Data type"><select className="select" value={t.dataType} onChange={e => set({ dataType: e.target.value })}>{meta.dataTypes.map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Array length" hint="Empty = scalar"><input className="input" type="number" min="1" value={t.arrayLength ?? ''} onChange={e => set({ arrayLength: e.target.value === '' ? undefined : +e.target.value })} /></Field>
        <Field label="Unit"><input className="input" value={t.unit || ''} onChange={e => set({ unit: e.target.value })} /></Field>
        <Field label="Range min"><input className="input" type="number" step="any" value={t.range?.min ?? ''} onChange={e => set({ range: { ...t.range, min: e.target.value === '' ? undefined : +e.target.value } })} /></Field>
        <Field label="Range max"><input className="input" type="number" step="any" value={t.range?.max ?? ''} onChange={e => set({ range: { ...t.range, max: e.target.value === '' ? undefined : +e.target.value } })} /></Field>
        <Field label="Decimals"><input className="input" type="number" min="0" max="10" value={t.decimals ?? ''} onChange={e => set({ decimals: e.target.value === '' ? undefined : +e.target.value })} /></Field>
        <Field label="Client access"><select className="select" value={t.writable ? 'rw' : 'r'} onChange={e => set({ writable: e.target.value === 'rw' })}><option value="r">Read only</option><option value="rw">Read / write</option></select></Field>
        <Field label="Update rate">
          <select className="select" value={rateMode} onChange={e => { const m = e.target.value; set({ updateMs: m === 'custom' ? (t.updateMs || 1000) : undefined, group: m === 'group' ? (t.group || groups[0]?.id) : undefined }); }}>
            <option value="device">Device default</option>{groups.length > 0 && <option value="group">Rate group</option>}<option value="custom">Custom</option>
          </select>
        </Field>
        {rateMode === 'group' && <Field label="Group"><select className="select" value={t.group} onChange={e => set({ group: e.target.value })}>{groups.map(g => <option key={g.id} value={g.id}>{g.name || g.id} ({g.updateMs} ms)</option>)}</select></Field>}
        {rateMode === 'custom' && <Field label="Update ms"><input className="input" type="number" min="50" step="50" value={t.updateMs} onChange={e => set({ updateMs: +e.target.value })} /></Field>}
        <Field label="Noise σ" hint="Gaussian, added each update"><input className="input" type="number" step="any" min="0" value={t.noise?.sigma ?? ''} onChange={e => set({ noise: e.target.value === '' ? undefined : { sigma: +e.target.value } })} /></Field>
        <Field label="Description" wide><input className="input" value={t.description || ''} onChange={e => set({ description: e.target.value })} /></Field>
      </div>

      <div className="section-title">Address ({meta.app.protocol})</div>
      {!advanced && (
        <div className="form-grid">
          {(meta.addressFields || []).map(f => (
            <Field key={f.key} label={f.label} hint={f.hint}>
              {f.type === 'select'
                ? <select className="select" value={t.address?.[f.key] ?? ''} onChange={e => set({ address: { ...t.address, [f.key]: e.target.value } })}><option value="" />{(f.options || []).map(o => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select>
                : <input className={'input' + (f.mono !== false ? ' mono' : '')} type={f.type === 'number' ? 'number' : 'text'} value={t.address?.[f.key] ?? ''} placeholder={f.placeholder} onChange={e => set({ address: { ...t.address, [f.key]: f.type === 'number' ? (e.target.value === '' ? undefined : +e.target.value) : e.target.value } })} />}
            </Field>
          ))}
          {!(meta.addressFields || []).length && <span className="muted">This app defines no address fields.</span>}
        </div>
      )}
      {advanced && <textarea className="input" value={addrJson} onChange={e => setAddrJson(e.target.value)} />}
      <label className="switch"><input type="checkbox" checked={advanced} onChange={e => { setAdvanced(e.target.checked); if (e.target.checked) { setAddrJson(JSON.stringify(t.address || {}, null, 2)); } else { try { set({ address: JSON.parse(addrJson) }); } catch { /* keep form */ } } }} /> Edit address as JSON</label>

      <div className="section-title">Value generator</div>
      <div className="form-grid">
        <Field label="Type"><select className="select" value={gen.type} onChange={e => set({ generator: { type: e.target.value } })}>{Object.entries(meta.generatorTypes).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        {gt.fields.map(f => <GenField key={f} name={f} gen={gen} setGen={setGen} tags={tags} />)}
      </div>
      <p className="faint" style={{ margin: 0, fontSize: 12 }}>Expressions see <span className="mono">t</span> (simulated s), <span className="mono">dt</span>, <span className="mono">state</span>, and every tag id, e.g. <span className="mono">state == 'Running' ? SpeedSP : 0</span>. Functions: min, max, abs, sqrt, exp, log, pow, sin, cos, floor, ceil, round, clamp, lerp, step, rand, gauss.</p>

      <div className="section-title">Limit alarms</div>
      <div className="table-wrap">
      <table className="dense">
        <thead><tr><th>Type</th><th>Limit</th><th>Deadband</th><th>Delay s</th><th>Severity</th><th>Code</th><th>Text</th><th /></tr></thead>
        <tbody>
          {(t.alarms || []).map((a, i) => {
            const up = patch => set({ alarms: t.alarms.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <tr key={i}>
                <td><select className="select compact" value={a.type} onChange={e => up({ type: e.target.value })}>{meta.limitTypes.map(x => <option key={x}>{x}</option>)}</select></td>
                <td><input className="input num-in" type="number" step="any" value={a.limit ?? ''} onChange={e => up({ limit: +e.target.value })} /></td>
                <td><input className="input num-in" type="number" step="any" value={a.deadband ?? ''} onChange={e => up({ deadband: +e.target.value })} /></td>
                <td><input className="input num-in" type="number" step="any" value={a.delayS ?? ''} onChange={e => up({ delayS: +e.target.value })} /></td>
                <td><input className="input num-in" type="number" min="1" max="1000" value={a.severity ?? ''} onChange={e => up({ severity: +e.target.value })} /></td>
                <td><input className="input mono" style={{ width: 110 }} value={a.code ?? ''} onChange={e => up({ code: e.target.value || undefined })} /></td>
                <td><input className="input" value={a.text ?? ''} onChange={e => up({ text: e.target.value || undefined })} /></td>
                <td><button className="btn text small" onClick={() => set({ alarms: t.alarms.filter((_, j) => j !== i) })}>Remove</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      <div><button className="btn small" onClick={() => set({ alarms: [...(t.alarms || []), { ...LIMIT_DEFAULT }] })}>Add limit alarm</button></div>
      <Errors error={err} />
    </Modal>
  );
}

const GEN_HINTS = {
  periodS: 'seconds (simulated)', phaseDeg: 'degrees', duty: '0..1', stepSigma: 'σ per simulated second', revert: '0..1 pull to mean',
  ratePerS: 'counts per simulated second', increment: 'added per count', when: "expression, e.g. state == 'Running'", rollover: 'wrap at this value',
  dwellS: 'seconds per step', values: 'comma list (steps) or JSON map { state: value } (state)', tauS: 'lag time constant, s', value: 'initial value', default: 'when no state matches'
};

function GenField({ name, gen, setGen, tags }) {
  const v = gen[name];
  if (name === 'tag') {
    return <Field label="Follows tag"><select className="select" value={v || ''} onChange={e => setGen({ tag: e.target.value })}><option value="" />{tags.map(t => <option key={t.id}>{t.id}</option>)}</select></Field>;
  }
  if (name === 'values') {
    const text = Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : (v ?? '');
    return (
      <Field label="Values" wide hint={GEN_HINTS.values}>
        <input className="input mono" defaultValue={text} onBlur={e => {
          const s = e.target.value.trim();
          if (gen.type === 'state') { try { setGen({ values: JSON.parse(s || '{}') }); } catch { /* leave */ } } else { setGen({ values: s.split(',').map(x => parseLoose(x.trim())).filter(x => x !== undefined) }); }
        }} />
      </Field>
    );
  }
  const isText = name === 'expr' || name === 'when';
  return (
    <Field label={name} wide={name === 'expr'} hint={GEN_HINTS[name]}>
      <input className={'input' + (isText ? ' mono' : '')} value={v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v))}
        onChange={e => setGen({ [name]: isText ? e.target.value : parseLoose(e.target.value) })} />
    </Field>
  );
}
