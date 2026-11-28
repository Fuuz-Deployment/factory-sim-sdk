import React, { useState } from 'react';
import { api } from '../lib/live.js';
import { Card, Errors, Field, PageHead, download, useAction } from '../components.jsx';

/* Export / import the whole config, tags as CSV, and reset to a preset. Saving is automatic. */
export default function Config({ state, refresh, notify, onError }) {
  const presets = state.meta.presets || [];
  const [preset, setPreset] = useState(state.device?.preset || presets[0]?.id || '');
  const [mode, setMode] = useState('merge');
  const [err, setErr] = useState(null);
  const [busy, run] = useAction(e => { setErr(e); onError(e); });

  const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(f); });
  const importConfig = file => run(async () => { setErr(null); const cfg = JSON.parse(await readFile(file)); await api('POST', '/api/config/import', cfg); await refresh(); notify('Config imported'); });
  const importTags = file => run(async () => {
    setErr(null);
    const text = await readFile(file);
    const r = file.name.endsWith('.json') ? await api('POST', '/api/tags/import?mode=' + mode, JSON.parse(text)) : await api('POST', '/api/tags/import?mode=' + mode, text, 'text/csv');
    await refresh();
    notify(`Imported: ${r.tags} tags${r.droppedReferences ? `, ${r.droppedReferences} scenario / random-fault references dropped` : ''}`);
  });
  const reset = () => run(async () => {
    if (!confirm(`Reset to preset "${preset}"? Every tag, alarm, scenario and the device name go back to the preset. Export first if you want to keep this config.`)) { return; }
    await api('POST', '/api/config/reset', { preset });
    await refresh();
    notify('Reset to ' + preset);
  });

  return (
    <div className="stack">
      <PageHead title="Config" question="Every change is saved automatically to the container's volume. Export to keep a copy or move it to another simulator." />
      <div className="grid2">
        <Card title="Whole config" hint="Device, tags, groups, model, alarms, scenarios, random faults.">
          <div className="row">
            <button className="btn primary" onClick={() => download('/api/config/export')}>Export JSON</button>
            <label className="btn">Import JSON<input type="file" accept=".json,application/json" hidden onChange={e => e.target.files[0] && importConfig(e.target.files[0])} /></label>
          </div>
        </Card>
        <Card title="Tags only" hint="CSV columns: id, name, description, dataType, arrayLength, unit, min, max, writable, updateMs, group, decimals, generator, alarms, address (JSON cells).">
          <div className="stack">
            <div className="row">
              <button className="btn" onClick={() => download('/api/tags?format=csv')}>Export CSV</button>
              <select className="select" value={mode} onChange={e => setMode(e.target.value)} aria-label="Import mode">
                <option value="merge">Merge (add new, replace same id)</option>
                <option value="replace">Replace all tags</option>
              </select>
              <label className="btn">Import CSV / JSON<input type="file" accept=".csv,.json,text/csv,application/json" hidden onChange={e => e.target.files[0] && importTags(e.target.files[0])} /></label>
            </div>
          </div>
        </Card>
        <Card title="Reset to a preset" hint="The predefined devices this app ships with.">
          <div className="stack">
            <Field label="Preset">
              <select className="select" value={preset} onChange={e => setPreset(e.target.value)}>
                {presets.map(p => <option key={p.id} value={p.id}>{p.title} ({p.tags} tags)</option>)}
              </select>
            </Field>
            {presets.find(p => p.id === preset)?.description && <div className="muted">{presets.find(p => p.id === preset).description}</div>}
            <div className="row"><button className="btn" disabled={busy || !preset} onClick={reset}>Reset to preset</button></div>
          </div>
        </Card>
      </div>
      <Errors error={err} />
    </div>
  );
}
