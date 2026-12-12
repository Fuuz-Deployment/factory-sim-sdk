import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api, BASE } from '../lib/live.js';
import { byHost } from '../lib/gateway.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, Card, CardGrid, CopyButton, Errors, MONO, PageHead, Pill, SelectIn, download, useAction, useConfirm, isEnterprise } from '../components.jsx';

/*
 * Where this simulator runs (host, addresses, endpoints: what a Fuuz gateway should point at), who is
 * connected, and the config itself: export / import the whole config, tags as CSV, reset to a preset.
 * Saving is automatic.
 */

/* a two-column definition list */
/* height for a DenseTable showing up to `max` rows (header + rows + footer) */
const tableH = (n, max = 8) => 32 + Math.max(2, Math.min(n, max)) * 32 + 44;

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
  const confirm = useConfirm();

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
    if (!await confirm({ title: `Reset to preset "${preset}"?`, body: 'Every tag, alarm, scenario and the device name go back to the preset. Export first if you want to keep this config.', danger: true, confirmLabel: 'Reset' })) { return; }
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
  const ent = isEnterprise(state.meta);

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
            <Typography variant="body2" color="text.secondary">This simulator's core does not report its host yet (rebuild its image to update it). Its UI is at {location.origin + BASE + '/'}.</Typography>
          )}
        </Card>

        <Card title="Endpoints" hint="What clients connect to.">
          <Facts rows={[
            ['Config UI', <Copyable text={location.origin + BASE + '/'} />],
            ...endpoints.map(e => [e.label, <Copyable text={e.url} />]),
            !endpoints.length && ['Protocol', <Typography variant="body2" color="text.secondary" component="span">This app does not list endpoints.</Typography>]
          ]} />
        </Card>

        <Card title="Connected clients" hint={`${clients.length} connected over ${state.meta.app.protocol || 'the protocol'}.`}>
          {clients.length ? (
            <DenseTable label="Connected clients" rows={byHost(clients)} rowKey={g => g.key} stateKey={false} pageSize={0} sx={{ height: tableH(byHost(clients).length) }}
              columns={[
                { id: 'host', header: 'Host', minWidth: 140, value: g => shortHost(g.first.host) },
                { id: 'ip', header: 'IP', mono: true, width: 150, value: g => g.first.ip || g.first.remote },
                { id: 'protocol', header: 'Protocol', width: 120, value: g => g.first.protocol },
                { id: 'sessions', header: 'Sessions', numeric: true, width: 90, value: g => g.sessions },
                { id: 'role', header: 'Role', width: 100, value: g => (g.gateway ? 'Gateway' : ''), render: g => (g.gateway ? <Pill size="sm" tone="ok">Gateway</Pill> : null) }
              ]} />
          ) : <Typography variant="body2" color="text.secondary">No clients connected.</Typography>}
          {clients.length > 0 && !resolved && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>Host names and gateway detection need the updated simulator core (rebuild this simulator's image).</Typography>}
        </Card>

        <Card title="Whole config" hint={ent ? 'System identity, users and settings.' : 'Device, tags, groups, model, alarms, scenarios, random faults.'}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Btn kind="primary" onClick={() => download('/api/config/export')}>Export JSON</Btn>
            <FileButton label="Import JSON" accept=".json,application/json" onFile={importConfig} />
          </Box>
        </Card>

        {!ent && <Card title="Tags only" hint="Export or import the tag list as CSV or JSON.">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography variant="caption" color="text.secondary">CSV columns: id, name, description, dataType, arrayLength, unit, min, max, writable, updateMs, group, decimals, generator, alarms, address (JSON cells).</Typography>
            <SelectIn label="Import mode" value={mode} onChange={e => setMode(e.target.value)}
              options={[{ value: 'merge', label: 'Merge (add new, replace same id)' }, { value: 'replace', label: 'Replace all tags' }]} />
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Btn onClick={() => download('/api/tags?format=csv')}>Export CSV</Btn>
              <FileButton label="Import CSV / JSON" accept=".csv,.json,text/csv,application/json" onFile={importTags} />
            </Box>
          </Box>
        </Card>}

        <Card title="Reset to a preset" hint={ent ? 'The predefined systems this app ships with, with their seed data.' : 'The predefined devices this app ships with.'}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <SelectIn label="Preset" value={preset} onChange={e => setPreset(e.target.value)} options={presets.map(p => ({ value: p.id, label: ent ? p.title : `${p.title} (${p.tags} tags)` }))} />
            {presetInfo?.description && <Typography variant="body2" color="text.secondary">{presetInfo.description}</Typography>}
            <Box><Btn kind="danger" disabled={busy || !preset} onClick={reset}>Reset to preset</Btn></Box>
          </Box>
        </Card>
      </CardGrid>
      {err && <Box sx={{ mt: 2 }}><Errors error={err} /></Box>}
    </Box>
  );
}
