import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import { api } from '../lib/live.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, Card, CardGrid, EmptyState, Errors, FormGrid, MONO, PageHead, SelectIn, TextIn, fmtAgo, parseLoose, useAction, isEnterprise, ENTERPRISE_OUTAGES } from '../components.jsx';

const PARAM_HINTS = {
  ms: 'reply delay', jitterMs: '± random', upS: 'seconds up', downS: 'seconds down', rate: '0..1 of requests',
  value: 'number', ratePerS: 'units per simulated s', probability: '0..1 per update', magnitude: '± size', sigma: 'σ', quality: 'bad or uncertain'
};
const QUICK = [
  ['powerOff', 'Power off'], ['commLoss', 'Comm loss'], ['refuse', 'Refuse connections'], ['latency', 'Slow replies (1.5 s)', { ms: 1500, jitterMs: 500 }],
  ['flap', 'Flapping link', { upS: 10, downS: 5 }], ['protocolError', '30 % error replies', { rate: 0.3 }], ['notRunning', 'Controller not running']
];
const tableH = (n, max = 10) => 32 + Math.max(2, Math.min(n, max)) * 32 + 44;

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
  const clearAll = () => run(async () => { await api('DELETE', '/api/faults'); notify(isEnterprise(meta) ? 'All outages ended' : 'All faults cleared'); });
  const quick = (t, p = {}) => run(async () => { await api('POST', '/api/faults', { target: 'device', type: t, params: p }); notify((isEnterprise(meta) ? 'Outage started: ' + (ENTERPRISE_OUTAGES[t] || t) : 'Fault started: ' + t)); });

  const label = f => (f.target === 'device' ? meta.deviceFaults[f.type]?.label : meta.tagFaults[f.type]?.label) || f.type;
  const targets = [{ value: 'device', label: 'Device (connection / controller)' }, ...state.tags.map(t => ({ value: t.id, label: t.id }))];
  const active = state.faults.active;

  if (isEnterprise(meta)) { return <Outages active={active} busy={busy} quick={quick} clear={clear} clearAll={clearAll} />; }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <PageHead title="Faults" question="Break the device the way real equipment breaks: bad sensors, a dead network, a stopped controller."
        actions={<Btn disabled={!active.length || busy} onClick={clearAll}>Clear all faults</Btn>} />
      <CardGrid>
        <Card title="Inject a fault">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <FormGrid>
              <SelectIn label="Target" value={target} onChange={e => setTarget(e.target.value)} options={targets} />
              <SelectIn label="Fault" value={types[type] ? type : ''} onChange={e => { setType(e.target.value); setParams({}); }} options={Object.entries(types).map(([k, v]) => ({ value: k, label: v.label }))} />
              {(types[type]?.params || []).map(k => (k === 'quality'
                ? <SelectIn key={k} label={k} hint={PARAM_HINTS[k]} value={params[k] || 'bad'} onChange={e => setParams({ ...params, [k]: e.target.value })} options={['bad', 'uncertain']} />
                : <TextIn key={k} label={k} hint={PARAM_HINTS[k]} value={params[k] ?? ''} onChange={e => setParams({ ...params, [k]: e.target.value })} />))}
              <TextIn label="Duration (s)" hint="Empty = until cleared" type="number" inputProps={{ min: 1 }} value={duration} onChange={e => setDuration(e.target.value)} />
            </FormGrid>
            <Box><Btn kind="primary" disabled={busy} onClick={inject}>Start fault</Btn></Box>
            <Errors error={err} />
          </Box>
        </Card>
        <Card title="Quick device faults" hint="One click; clear them from Active faults.">
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {QUICK.map(([t, l, p]) => <Btn key={t} onClick={() => quick(t, p)}>{l}</Btn>)}
          </Box>
        </Card>
      </CardGrid>

      <Card title="Active faults" pad={false}>
        {active.length ? (
          <DenseTable label="Active faults" rows={active} rowKey={f => String(f.id)} stateKey={false} pageSize={0} rowTone={() => 'warning'}
            columns={[
              { id: 'id', header: 'Id', width: 90, mono: true, value: f => f.id },
              { id: 'target', header: 'Target', width: 200, mono: true, value: f => f.target },
              { id: 'fault', header: 'Fault', width: 200, value: f => label(f) },
              { id: 'params', header: 'Params', minWidth: 160, mono: true, value: f => (Object.keys(f.params || {}).length ? JSON.stringify(f.params) : '—') },
              { id: 'source', header: 'Source', width: 110, value: f => f.source },
              { id: 'started', header: 'Started', width: 110, value: f => f.startedAt || 0, render: f => `${fmtAgo(f.startedAt)} ago` },
              { id: 'ends', header: 'Ends', width: 160, value: f => (f.durationS ? `after ${f.durationS} s (sim)` : 'when cleared') },
              { id: 'act', header: '', width: 90, sortable: false, value: () => '', render: f => <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Btn small kind="text" onClick={() => clear(f.id)}>Clear</Btn></Box> }
            ]}
            sx={{ height: tableH(active.length) }} />
        ) : <EmptyState compact title="No active faults" description="The device is healthy." />}
      </Card>

      <RandomFaults state={state} refresh={refresh} notify={notify} onError={onError} />
    </Box>
  );
}

/* An enterprise system's outages: the system or its network goes down, no tags or sensors to break. */
function Outages({ active, busy, quick, clear, clearAll }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <PageHead title="Outages" question="Take the system down the way production systems go down, and watch how the Fuuz flows calling it cope."
        actions={<Btn disabled={!active.length || busy} onClick={clearAll}>End all outages</Btn>} />
      <Card title="Start an outage" hint="One click; end it from Active outages.">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {Object.keys(ENTERPRISE_OUTAGES).map(t => <Btn key={t} disabled={busy} onClick={() => quick(t, QUICK.find(q => q[0] === t)?.[2])}>{ENTERPRISE_OUTAGES[t]}</Btn>)}
        </Box>
      </Card>
      <Card title="Active outages" pad={false}>
        {active.length ? (
          <DenseTable label="Active outages" rows={active} rowKey={f => String(f.id)} stateKey={false} pageSize={0} rowTone={() => 'warning'}
            columns={[
              { id: 'fault', header: 'Outage', minWidth: 220, value: f => ENTERPRISE_OUTAGES[f.type] || f.type },
              { id: 'source', header: 'Source', width: 110, value: f => f.source },
              { id: 'started', header: 'Started', width: 110, value: f => f.startedAt || 0, render: f => `${fmtAgo(f.startedAt)} ago` },
              { id: 'ends', header: 'Ends', width: 160, value: f => (f.durationS ? `after ${f.durationS} s` : 'when ended') },
              { id: 'act', header: '', width: 90, sortable: false, value: () => '', render: f => <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Btn small kind="text" onClick={() => clear(f.id)}>End</Btn></Box> }
            ]}
            sx={{ height: tableH(active.length) }} />
        ) : <EmptyState compact title="No outages" description="The system is up." />}
      </Card>
    </Box>
  );
}

function RandomFaults({ state, refresh, notify, onError }) {
  const { meta } = state;
  const [list, setList] = useState(state.faults.random || []);
  const [err, setErr] = useState(null);
  useEffect(() => { setList(state.faults.random || []); }, [JSON.stringify(state.faults.random)]);
  const up = (i, patch) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => { try { setErr(null); await api('PUT', '/api/faults/random', list); await refresh(); notify('Random faults saved'); } catch (e) { setErr(e); onError?.(e); } };
  const targets = ['device', ...state.tags.map(t => t.id)];
  return (
    <Card title="Random faults" hint="Start on their own with a mean time between failures (simulated time), and clear after their duration.">
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {list.length ? (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead><TableRow>
                <TableCell padding="checkbox">On</TableCell><TableCell>Target</TableCell><TableCell>Fault</TableCell><TableCell>Params (JSON)</TableCell>
                <TableCell>MTBF s</TableCell><TableCell>Duration min s</TableCell><TableCell>max s</TableCell><TableCell />
              </TableRow></TableHead>
              <TableBody>
                {list.map((d, i) => {
                  const types = d.target === 'device' ? meta.deviceFaults : meta.tagFaults;
                  const dur = typeof d.durationS === 'object' ? d.durationS : { min: d.durationS, max: d.durationS };
                  return (
                    <TableRow key={i}>
                      <TableCell padding="checkbox"><Checkbox size="small" checked={d.enabled !== false} onChange={e => up(i, { enabled: e.target.checked })} inputProps={{ 'aria-label': `Fault ${i + 1} enabled` }} /></TableCell>
                      <TableCell sx={{ minWidth: 160 }}><SelectIn ariaLabel={`Fault ${i + 1} target`} value={d.target} onChange={e => up(i, { target: e.target.value })} options={targets} /></TableCell>
                      <TableCell sx={{ minWidth: 180 }}><SelectIn ariaLabel={`Fault ${i + 1} type`} value={types[d.type] ? d.type : ''} onChange={e => up(i, { type: e.target.value })} options={Object.entries(types).map(([k, v]) => ({ value: k, label: v.label }))} /></TableCell>
                      <TableCell sx={{ minWidth: 180 }}><TextField size="small" fullWidth key={JSON.stringify(d.params || {})} defaultValue={JSON.stringify(d.params || {})} inputProps={{ style: MONO, 'aria-label': `Fault ${i + 1} params` }} onBlur={e => { try { up(i, { params: JSON.parse(e.target.value || '{}') }); } catch { /* keep */ } }} /></TableCell>
                      <TableCell><TextIn ariaLabel={`Fault ${i + 1} mean time between faults, s`} width={100} type="number" inputProps={{ min: 1 }} value={d.mtbfS ?? ''} onChange={e => up(i, { mtbfS: +e.target.value })} /></TableCell>
                      <TableCell><TextIn ariaLabel={`Fault ${i + 1} shortest duration, s`} width={100} type="number" inputProps={{ min: 1 }} value={dur.min ?? ''} onChange={e => up(i, { durationS: { min: +e.target.value, max: Math.max(+e.target.value, +(dur.max || 0)) } })} /></TableCell>
                      <TableCell><TextIn ariaLabel={`Fault ${i + 1} longest duration, s`} width={100} type="number" inputProps={{ min: 1 }} value={dur.max ?? ''} onChange={e => up(i, { durationS: { min: +(dur.min || 1), max: +e.target.value } })} /></TableCell>
                      <TableCell align="right"><Btn small kind="text" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</Btn></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        ) : <EmptyState compact title="No random faults" />}
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Btn small onClick={() => setList([...list, { target: 'device', type: 'commLoss', params: {}, mtbfS: 3600, durationS: { min: 10, max: 60 }, enabled: true }])}>Add random fault</Btn>
          <Btn small kind="primary" disabled={JSON.stringify(list) === JSON.stringify(state.faults.random || [])} onClick={save}>Save random faults</Btn>
        </Box>
        <Errors error={err} />
      </Box>
    </Card>
  );
}
