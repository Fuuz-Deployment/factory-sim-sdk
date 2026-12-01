import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api } from '../lib/live.js';
import { byHost } from '../lib/gateway.js';
import { Btn, Card, CardGrid, CopyButton, Errors, MONO, PageHead, Pill, SelectIn, download, useAction } from '../components.jsx';

/*
 * Where this simulator runs (host, addresses, endpoints: what a Fuuz gateway should point at), who is
 * connected, and the config itself: export / import the whole config, tags as CSV, reset to a preset.
 * Saving is automatic.
 */

/* a two-column definition list */
function Facts({ rows }) {
  return (
    <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '6px 16px', m: 0, fontSize: 13, alignItems: 'center' }}>
      {rows.filter(Boolean).map(([k, v]) => (
        <React.Fragment key={k}>
          <Typography component="dt" variant="body2" color="text.secondary">{k}</Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{v}</Typography>
        </React.Fragment>
      ))}
    </Box>
  );
}

const Copyable = ({ text }) => (
  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
    <Box component="span" sx={MONO}>{text}</Box><CopyButton value={text} label={'Copy ' + text} size="small" iconSize={14} />
  </Box>
);

/* a file picker shown as a kit button */
function FileButton({ label, accept, onFile, kind }) {
  return (
    <Btn kind={kind} component="label">
      {label}
      <input type="file" accept={accept} hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) { onFile(f); } }} />
    </Btn>
  );
}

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

  const host = state.meta.host;
  const endpoints = state.meta.endpoints || [];
  const clients = state.clients || [];
  const resolved = clients.some(c => 'host' in c);
  const shortHost = h => (h ? h.replace(/\.plant-floor$/, '') : '—');
  const presetInfo = presets.find(p => p.id === preset);

  return (
    <Box>
      <PageHead title="Config" question="Where this simulator runs, who is connected, and its configuration. Every change is saved automatically to the container's volume; export to keep a copy or move it to another simulator." />
      <CardGrid>
        <Card title="Host" hint="Point the Fuuz gateway at one of these addresses.">
          {host ? (
            <Facts rows={[
              ['Host name', <Copyable text={host.hostname} />],
              ...(host.addresses || []).map(a => [`IP (${a.iface})`, <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}><Copyable text={a.address} />{a.cidr && <Box component="span" sx={{ ...MONO, color: 'text.secondary' }}>{a.cidr}</Box>}</Box>]),
              !(host.addresses || []).length && ['IP', '—'],
              ['Runs in', <Pill size="sm" tone={host.container ? 'info' : 'neutral'}>{host.container ? 'Docker container' : 'Host process'}</Pill>],
              ['Platform', `${host.platform || '—'} · Node ${host.node || '—'}`]
            ]} />
          ) : (
            <Typography variant="body2" color="text.secondary">This simulator's core does not report its host yet (rebuild its image to update it). Its UI is at {location.origin}.</Typography>
          )}
        </Card>

        <Card title="Endpoints" hint="What clients connect to.">
          <Facts rows={[
            ['Config UI', <Copyable text={location.origin} />],
            ...endpoints.map(e => [e.label, <Copyable text={e.url} />]),
            !endpoints.length && ['Protocol', <Typography variant="body2" color="text.secondary" component="span">This app does not list endpoints.</Typography>]
          ]} />
        </Card>

        <Card title="Connected clients" hint={`${clients.length} connected over ${state.meta.app.protocol || 'the protocol'}.`}>
          {clients.length ? (
            <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, '& th': { textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'text.secondary', pb: 0.5, borderBottom: '1px solid var(--mes-divider)' }, '& td': { py: 0.75, pr: 1, borderBottom: '1px solid var(--mes-divider)', verticalAlign: 'middle' }, '& tr:last-child td': { borderBottom: 0 } }}>
              <thead><tr><th>Host</th><th>IP</th><th>Protocol</th><th style={{ textAlign: 'right' }}>Sessions</th><th /></tr></thead>
              <tbody>
                {byHost(clients).map(g => (
                  <tr key={g.key}>
                    <td style={{ overflowWrap: 'anywhere' }}>{shortHost(g.first.host)}</td>
                    <td><Box component="span" sx={MONO}>{g.first.ip || g.first.remote}</Box></td>
                    <td>{g.first.protocol}</td>
                    <td style={{ textAlign: 'right' }}>{g.sessions}</td>
                    <td style={{ textAlign: 'right' }}>{g.gateway && <Pill size="sm" tone="ok">Gateway</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </Box>
          ) : <Typography variant="body2" color="text.secondary">No clients connected.</Typography>}
          {clients.length > 0 && !resolved && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>Host names and gateway detection need the updated simulator core (rebuild this simulator's image).</Typography>}
        </Card>

        <Card title="Whole config" hint="Device, tags, groups, model, alarms, scenarios, random faults.">
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Btn kind="primary" onClick={() => download('/api/config/export')}>Export JSON</Btn>
            <FileButton label="Import JSON" accept=".json,application/json" onFile={importConfig} />
          </Box>
        </Card>

        <Card title="Tags only" hint="Export or import the tag list as CSV or JSON.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography variant="caption" color="text.secondary">CSV columns: id, name, description, dataType, arrayLength, unit, min, max, writable, updateMs, group, decimals, generator, alarms, address (JSON cells).</Typography>
            <SelectIn label="Import mode" value={mode} onChange={e => setMode(e.target.value)}
              options={[{ value: 'merge', label: 'Merge (add new, replace same id)' }, { value: 'replace', label: 'Replace all tags' }]} />
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Btn onClick={() => download('/api/tags?format=csv')}>Export CSV</Btn>
              <FileButton label="Import CSV / JSON" accept=".csv,.json,text/csv,application/json" onFile={importTags} />
            </Box>
          </Box>
        </Card>

        <Card title="Reset to a preset" hint="The predefined devices this app ships with.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <SelectIn label="Preset" value={preset} onChange={e => setPreset(e.target.value)} options={presets.map(p => ({ value: p.id, label: `${p.title} (${p.tags} tags)` }))} />
            {presetInfo?.description && <Typography variant="body2" color="text.secondary">{presetInfo.description}</Typography>}
            <Box><Btn kind="danger" disabled={busy || !preset} onClick={reset}>Reset to preset</Btn></Box>
          </Box>
        </Card>
      </CardGrid>
      {err && <Box sx={{ mt: 2 }}><Errors error={err} /></Box>}
    </Box>
  );
}
