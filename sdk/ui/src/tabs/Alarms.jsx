import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { api } from '../lib/live.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, Card, EmptyState, Errors, FormGrid, PageHead, Pill, SelectIn, Severity, TextIn, fmtTime, fmtValue, useAction } from '../components.jsx';

/* height for a DenseTable showing up to `max` rows (header + rows + footer) */
const tableH = (n, max = 10) => 32 + Math.max(2, Math.min(n, max)) * 32 + 44;

/* Active alarms (raise / clear / ack), the device's alarm catalog, and history. */
export default function Alarms({ state, refresh, notify, onError }) {
  const [busy, run] = useAction(onError);
  const [history, setHistory] = useState([]);
  const [editing, setEditing] = useState(false);
  const loadHistory = async () => setHistory((await api('GET', '/api/alarms/history')).slice().reverse());
  useEffect(() => { loadHistory(); }, [state.alarms.active.length, JSON.stringify(state.alarms.active.map(a => [a.key, a.active, a.acked]))]);

  const act = (verb, id) => run(async () => { await api('POST', `/api/alarms/${encodeURIComponent(id)}/${verb}`, {}); });
  const ackAll = () => run(async () => { await api('POST', '/api/alarms/ack-all', {}); notify('All alarms acknowledged'); });
  const activeIds = new Set(state.alarms.active.filter(a => a.kind === 'catalog' && a.active).map(a => a.id));
  const active = state.alarms.active;
  const hist = history.slice(0, 200);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <PageHead title="Alarms" question="Raise the device's own alarms by hand, or let limits and device states raise them. Each app maps them to its protocol's native alarm form."
        actions={<Btn disabled={busy || !active.some(a => !a.acked)} onClick={ackAll}>Acknowledge all</Btn>} />

      <Card title="Active" hint="An alarm leaves this list once it has cleared and been acknowledged." pad={false}>
        {active.length ? (
          <DenseTable label="Active alarms" rows={active} rowKey={a => a.key} stateKey={false} pageSize={0}
            rowTone={a => (a.active && !a.acked ? 'error' : a.active ? 'warning' : null)}
            columns={[
              { id: 'sev', header: 'Severity', width: 100, value: a => a.severity, render: a => <Severity value={a.severity} /> },
              { id: 'code', header: 'Code', width: 110, mono: true, value: a => a.code },
              { id: 'text', header: 'Text', minWidth: 220, value: a => a.text },
              { id: 'src', header: 'Source', width: 180, mono: true, value: a => (a.kind === 'limit' ? `${a.tagId} ${a.limitType}` : 'catalog') },
              { id: 'value', header: 'Value', width: 110, numeric: true, value: a => (a.value === undefined || a.value === null ? '—' : fmtValue(a.value)) },
              { id: 'at', header: 'Raised', width: 100, value: a => a.activeAt || 0, render: a => fmtTime(a.activeAt) },
              { id: 'state', header: 'State', width: 170, sortable: false, value: a => (a.active ? 'active' : 'cleared'), render: a => (
                <Box sx={{ display: 'flex', gap: 0.5 }}>
                  {a.active ? <Pill tone="error" size="sm">ACTIVE</Pill> : <Pill tone="neutral" size="sm">cleared</Pill>}
                  {a.acked ? <Pill tone="neutral" size="sm">acked</Pill> : <Pill tone="warning" size="sm">unacked</Pill>}
                </Box>) },
              { id: 'act', header: '', width: 130, sortable: false, value: () => '', render: a => (
                <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end' }}>
                  {a.kind === 'catalog' && a.active && <Btn small kind="text" onClick={() => act('clear', a.id)}>Clear</Btn>}
                  {!a.acked && <Btn small kind="text" onClick={() => act('ack', a.key)}>Ack</Btn>}
                </Box>) }
            ]}
            sx={{ height: tableH(active.length) }} />
        ) : <EmptyState compact title="No alarms" description="The device is not alarming." />}
      </Card>

      <Card title="Alarm catalog" hint="The device's discrete alarms." right={<Btn small onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit catalog'}</Btn>} pad={editing}>
        {!editing && (state.alarms.catalog.length ? (
          <DenseTable label="Alarm catalog" rows={state.alarms.catalog} rowKey={c => c.id} stateKey={false} pageSize={0}
            rowTone={c => (activeIds.has(c.id) ? 'error' : null)}
            columns={[
              { id: 'sev', header: 'Severity', width: 100, value: c => c.severity, render: c => <Severity value={c.severity} /> },
              { id: 'id', header: 'Id', width: 200, mono: true, value: c => c.id },
              { id: 'code', header: 'Code', width: 110, mono: true, value: c => c.code },
              { id: 'text', header: 'Text', minWidth: 220, value: c => c.text },
              { id: 'cat', header: 'Category', width: 130, value: c => c.category },
              { id: 'act', header: '', width: 100, sortable: false, value: () => '', render: c => (
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {activeIds.has(c.id) ? <Btn small onClick={() => act('clear', c.id)}>Clear</Btn> : <Btn small kind="primary" onClick={() => act('raise', c.id)}>Raise</Btn>}
                </Box>) }
            ]}
            sx={{ height: tableH(state.alarms.catalog.length, 14) }} />
        ) : <EmptyState compact title="The catalog is empty" />)}
        {editing && <CatalogEditor catalog={state.alarms.catalog} onSaved={async () => { await refresh(); setEditing(false); notify('Catalog saved'); }} />}
      </Card>

      <AckTagsCard state={state} refresh={refresh} notify={notify} />

      <Card title="History" hint="Newest first, last 500 events." pad={false}>
        {hist.length ? (
          <DenseTable label="Alarm history" rows={hist} rowKey={(h, i) => String(i)} stateKey={false} pageSize={0}
            columns={[
              { id: 'at', header: 'Time', width: 100, value: h => h.at || 0, render: h => fmtTime(h.at) },
              { id: 'event', header: 'Event', width: 110, value: h => h.event },
              { id: 'code', header: 'Code', width: 110, mono: true, value: h => h.code },
              { id: 'text', header: 'Text', minWidth: 220, value: h => h.text },
              { id: 'value', header: 'Value', width: 120, numeric: true, value: h => (h.value === null || h.value === undefined ? '—' : fmtValue(h.value)) }
            ]}
            sx={{ height: tableH(hist.length, 12) }} />
        ) : <EmptyState compact title="Nothing yet" />}
      </Card>
    </Box>
  );
}

function CatalogEditor({ catalog, onSaved }) {
  const [list, setList] = useState(catalog.map(c => ({ ...c })));
  const [err, setErr] = useState(null);
  const up = (i, patch) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => { try { await api('PUT', '/api/alarms/catalog', list); onSaved(); } catch (e) { setErr(e); } };
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead><TableRow><TableCell>Id</TableCell><TableCell>Code</TableCell><TableCell>Text</TableCell><TableCell>Severity 1–1000</TableCell><TableCell>Category</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {list.map((c, i) => (
              <TableRow key={i}>
                <TableCell sx={{ minWidth: 160 }}><TextIn ariaLabel={`Alarm ${i + 1} id`} mono value={c.id} onChange={e => up(i, { id: e.target.value })} /></TableCell>
                <TableCell sx={{ minWidth: 100 }}><TextIn ariaLabel={`Alarm ${i + 1} code`} mono value={c.code ?? ''} onChange={e => up(i, { code: e.target.value })} /></TableCell>
                <TableCell sx={{ minWidth: 240 }}><TextIn ariaLabel={`Alarm ${i + 1} text`} value={c.text ?? ''} onChange={e => up(i, { text: e.target.value })} /></TableCell>
                <TableCell><TextIn ariaLabel={`Alarm ${i + 1} severity`} width={110} type="number" inputProps={{ min: 1, max: 1000 }} value={c.severity ?? 500} onChange={e => up(i, { severity: +e.target.value })} /></TableCell>
                <TableCell sx={{ minWidth: 120 }}><TextIn ariaLabel={`Alarm ${i + 1} category`} value={c.category ?? ''} onChange={e => up(i, { category: e.target.value })} /></TableCell>
                <TableCell align="right"><Btn small kind="text" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</Btn></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Btn small onClick={() => setList([...list, { id: 'ALARM_' + (list.length + 1), code: '', text: '', severity: 500, category: 'equipment' }])}>Add alarm</Btn>
        <Btn small kind="primary" onClick={save}>Save catalog</Btn>
      </Box>
      <Errors error={err} />
    </Box>
  );
}


const NUMERIC = new Set(['int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'float32', 'float64']);

/* The tags a client (Fuuz, through the gateway) writes to acknowledge alarms over this device's own protocol. */
function AckTagsCard({ state, refresh, notify }) {
  const cur = state.alarms.ackTags || {};
  const [d, setD] = useState(cur);
  const [err, setErr] = useState(null);
  useEffect(() => { setD(state.alarms.ackTags || {}); }, [state.alarms.ackTags?.tag, state.alarms.ackTags?.allTag]);
  const writable = state.tags.filter(t => !t.arrayLength && t.writable);
  const opts = list => list.map(t => ({ value: t.id, label: t.name && t.name !== t.id ? `${t.id} · ${t.name}` : t.id }));
  const dirty = (d.tag || '') !== (cur.tag || '') || (d.allTag || '') !== (cur.allTag || '');
  const save = async () => {
    setErr(null);
    try { await api('PUT', '/api/alarms/ack-tags', { tag: d.tag || undefined, allTag: d.allTag || undefined }); await refresh(); notify('Acknowledgment tags saved'); } catch (e) { setErr(e); }
  };
  return (
    <Card title="Acknowledge from a client" hint="A client acknowledges by writing an alarm id, code or key to the ack tag, or true to the ack-all tag. The simulator acknowledges the alarm and resets the tag.">
      <FormGrid min={240}>
        <SelectIn blank label="Ack tag (string or number)" hint="Write the alarm id, code or key" value={d.tag || ''} options={opts(writable.filter(t => t.dataType === 'string' || NUMERIC.has(t.dataType)))} onChange={e => setD(x => ({ ...x, tag: e.target.value }))} />
        <SelectIn blank label="Ack-all tag (bool)" hint="Write true to acknowledge every alarm" value={d.allTag || ''} options={opts(writable.filter(t => t.dataType === 'bool'))} onChange={e => setD(x => ({ ...x, allTag: e.target.value }))} />
      </FormGrid>
      <Errors error={err} />
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
        <Btn small kind="primary" disabled={!dirty} onClick={save}>Save</Btn>
        {dirty && <Btn small kind="text" onClick={() => setD(cur)}>Undo</Btn>}
      </Box>
    </Card>
  );
}
