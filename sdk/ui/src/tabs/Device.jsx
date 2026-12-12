import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import { api } from '../lib/live.js';
import {
  Btn, Card, CardGrid, CopyButton, Errors, Icon, FormGrid, JsonArea, MONO, PageHead, SectionTitle, Segmented, SelectIn, Span, TextIn, Toggle,
  useAction, fmtDuration, isEnterprise
} from '../components.jsx';

/* a label / value list (endpoint facts, uptime) */
function Facts({ rows }) {
  return (
    <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '6px 16px', m: 0 }}>
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <Typography component="dt" variant="body2" color="text.secondary">{k}</Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{v}</Typography>
        </React.Fragment>
      ))}
    </Box>
  );
}

/* an unset select shows its first option, as the native select did (the app's default) */
const first = f => f.options?.[0]?.value ?? f.options?.[0] ?? '';
const hasSettings = state => !!((state.meta.settingsFields || []).length || Object.keys(state.settings || {}).length);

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
  if (!hasSettings(state)) { return null; }
  const save = async body => {
    try { setErr(null); await api('PUT', '/api/settings' + (json !== null ? '?replace=1' : ''), body); setJson(null); notify('Settings saved'); } catch (e) { setErr(e); onError?.(e); }
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(state.settings || {});
  return (
    <Card title={isEnterprise(state.meta) ? 'System settings and users' : 'Protocol settings'} hint={isEnterprise(state.meta) ? 'System id, client, logon users and the background activity.' : 'Options this simulator adds on top of the common ones.'}
      right={<Btn small kind="text" onClick={() => setJson(json === null ? JSON.stringify(state.settings || {}, null, 2) : null)}>{json === null ? 'Edit as JSON' : 'Back to form'}</Btn>}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {json === null ? (
          <FormGrid>
            {fields.map(f => (
              f.type === 'select'
                ? <SelectIn key={f.key} label={f.label} hint={f.hint} value={form[f.key] ?? first(f)} onChange={e => setForm({ ...form, [f.key]: e.target.value })} options={f.options || []} />
                : f.type === 'bool'
                  ? <Box key={f.key}>
                      <Toggle label={f.label} checked={!!form[f.key]} onChange={e => setForm({ ...form, [f.key]: e.target.checked })} />
                      {f.hint && <Typography variant="caption" color="text.secondary" component="div" sx={{ fontSize: 11 }}>{f.hint}</Typography>}
                    </Box>
                  : <TextIn key={f.key} label={f.label} hint={f.hint} mono={f.mono} type={f.type === 'number' ? 'number' : 'text'} value={form[f.key] ?? ''}
                      onChange={e => setForm({ ...form, [f.key]: f.type === 'number' ? (e.target.value === '' ? undefined : +e.target.value) : e.target.value })} />
            ))}
            {!fields.length && <Typography variant="body2" color="text.secondary">Edit these as JSON.</Typography>}
          </FormGrid>
        ) : <JsonArea minRows={10} value={json} onChange={e => setJson(e.target.value)} />}
        <Box>
          <Btn small kind="primary" disabled={json === null && !dirty} onClick={() => { if (json === null) { save(form); } else { try { save(JSON.parse(json)); } catch (e) { setErr(e); } } }}>Save settings</Btn>
        </Box>
        <Errors error={err} />
      </Box>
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
  const setGroup = (i, patch) => setGroups(groups.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const ent = isEnterprise(meta);
  return (
    <Box>
      <PageHead title={ent ? 'System & Users' : 'Device'} question={ent ? 'What the system reports about itself, where clients connect, and the logon users Fuuz can use.' : 'What the client sees: name, identity, run state, and how often values change.'}
        actions={<Btn kind="primary" disabled={!dirty || busy} onClick={save}>{ent ? 'Save system' : 'Save device'}</Btn>} />
      <CardGrid>
        <Card title="Identity" hint={ent ? 'What the system reports about itself.' : 'Renaming changes what the protocol reports (controller name, device name, node id…).'}>
          <FormGrid min={180}>
            <TextIn label={ent ? 'System name' : 'Device name'} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            <TextIn label="Description" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            {idFields.map(f => (
              f.type === 'select'
                ? <SelectIn key={f.key} label={f.label} hint={f.hint} value={form.identity[f.key] ?? first(f)} onChange={e => idSet(f.key, e.target.value)} options={f.options || []} />
                : <TextIn key={f.key} label={f.label} hint={f.hint} mono={f.mono} type={f.type === 'number' ? 'number' : 'text'} value={form.identity[f.key] ?? ''}
                    onChange={e => idSet(f.key, f.type === 'number' ? +e.target.value : e.target.value)} />
            ))}
          </FormGrid>
        </Card>

        <Card title="Endpoints" hint="Point a client here.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {(meta.endpoints || []).map(e => (
              <Box key={e.url} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.75, borderBottom: '1px solid var(--mes-divider)' }}>
                <Typography variant="body2" color="text.secondary" sx={{ minWidth: 88, flex: 'none' }}>{e.label}</Typography>
                <Box title={e.url} sx={{ ...MONO, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.url}</Box>
                <CopyButton value={e.url} label={'Copy ' + e.label} />
              </Box>
            ))}
            {!meta.endpoints?.length && <Typography variant="body2" color="text.secondary">This app does not list endpoints.</Typography>}
            {meta.notes && <Typography variant="body2" color="text.secondary">{meta.notes}</Typography>}
            <Facts rows={ent ? [['Uptime', fmtDuration(d.uptimeS)]] : [['Uptime', fmtDuration(d.uptimeS)], ['Simulated time', fmtDuration(d.simTimeS)], ['Seed', <Box component="span" sx={MONO}>{d.seed}</Box>]]} />
          </Box>
        </Card>

        {!ent && <Card title="Run control" hint="STOP freezes every value (writes are still accepted), as on a controller in STOP / PROGRAM.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
              <Segmented label="Run state" value={d.run} onChange={setRun} options={[{ value: 'run', label: 'Run' }, { value: 'stop', label: 'Stop' }]} />
              <Segmented label="Power" value={powered ? 'on' : 'off'} onChange={v => power(v === 'on')} options={[{ value: 'on', label: 'Power on' }, { value: 'off', label: 'Power off', title: 'Closes the protocol port' }]} />
            </Box>
            <SectionTitle>Device state{d.stateHeld ? ' · held by hand' : ' · automatic'}</SectionTitle>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {d.states.map(s => <Btn key={s} small kind={d.state === s ? 'primary' : undefined} aria-pressed={d.state === s} onClick={() => setStateTo(s)}>{s}</Btn>)}
              {d.stateHeld && <Btn small kind="text" onClick={release}>Release to automatic</Btn>}
            </Box>
          </Box>
        </Card>}

        {hasSettings(state) && <Span><Settings state={state} notify={notify} onError={onError} /></Span>}

        {!ent && <Card title="Rates" hint="Real-time update cadence. Time acceleration speeds up the process, not the update rate.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <FormGrid min={180}>
              <TextIn label="Default update rate (ms)" hint="Tags without their own rate or group" type="number" inputProps={{ min: 50, step: 50 }} value={form.updateMs} onChange={e => setForm({ ...form, updateMs: e.target.value })} />
              <TextIn label="Time acceleration (×)" hint="1 = real time; 60 = a minute per second" type="number" inputProps={{ min: 0.01, step: 'any' }} value={form.timeFactor} onChange={e => setForm({ ...form, timeFactor: e.target.value })} />
            </FormGrid>
            <SectionTitle>Rate groups</SectionTitle>
            <Box role="table" aria-label="Rate groups" sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr) 92px 44px 32px', gap: '8px 8px', alignItems: 'center' }}>
              {['Id', 'Name', 'Update ms', 'Tags', ''].map((h, i) => <Typography key={i} role="columnheader" variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: i === 3 ? 'right' : 'left' }}>{h}</Typography>)}
              {groups.map((g, i) => (
                <React.Fragment key={i}>
                  <TextIn mono ariaLabel={`Group ${i + 1} id`} value={g.id} onChange={e => setGroup(i, { id: e.target.value })} />
                  <TextIn ariaLabel={`Group ${i + 1} name`} value={g.name || ''} onChange={e => setGroup(i, { name: e.target.value })} />
                  <TextIn ariaLabel={`Group ${i + 1} update ms`} type="number" inputProps={{ min: 50, step: 50 }} value={g.updateMs} onChange={e => setGroup(i, { updateMs: e.target.value })} />
                  <Typography variant="body2" sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{state.tags.filter(t => t.group === g.id).length}</Typography>
                  <IconButton size="small" aria-label={'Remove group ' + g.id} title="Remove group" onClick={() => setGroups(groups.filter((_, j) => j !== i))}><Icon name="close" size={16} /></IconButton>
                </React.Fragment>
              ))}
              {!groups.length && <Typography variant="body2" color="text.secondary" sx={{ gridColumn: '1 / -1' }}>No rate groups.</Typography>}
            </Box>
            <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
              <Btn small onClick={() => setGroups([...groups, { id: 'group' + (groups.length + 1), name: '', updateMs: 1000 }])}>Add group</Btn>
              <Btn small kind="primary" disabled={busy || JSON.stringify(groups) === JSON.stringify(state.groups)} onClick={saveGroups}>Save groups</Btn>
            </Box>
          </Box>
        </Card>}
      </CardGrid>
    </Box>
  );
}
