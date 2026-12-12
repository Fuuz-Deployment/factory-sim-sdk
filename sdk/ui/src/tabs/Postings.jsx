import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import { api } from '../lib/live.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Banner, Btn, Card, CardGrid, EmptyState, Errors, Field, FormGrid, Icon, MONO, Modal, PageHead, Pill, ProgressBar, SectionTitle, SelectIn, TextIn, Toggle, Wide, fmtTime, useAction, useConfirm } from '../components.jsx';

/*
 * Production posting: every N units of a counter the simulator posts production, a message with the quantity and its
 * context (cases, bottles, SKU, lot…), for a Fuuz flow that prints a label. The engine is core/src/postings.mjs.
 */

const NUMERIC = new Set(['int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'float32', 'float64']);
const STATE_TONE = { posted: 'ok', acked: 'ok', waiting: 'warning', queued: 'info', dropped: 'error' };
const STATE_LABEL = { posted: 'Posted', acked: 'Acknowledged', waiting: 'Waiting for ack', queued: 'Queued', dropped: 'Dropped' };

const C = ({ children }) => <Box component="code" sx={{ ...MONO, px: 0.5, borderRadius: 0.5, bgcolor: 'var(--mes-bg-hover)' }}>{children}</Box>;

const blank = tags => {
  const counter = tags.find(t => NUMERIC.has(t.dataType) && !t.arrayLength && /count|good|bottle|case|parts|total/i.test(t.id)) || tags.find(t => NUMERIC.has(t.dataType) && !t.arrayLength);
  return { id: 'PostProduction', name: 'Post production', enabled: true, counter: counter?.id || '', everyN: 100, fields: [{ name: 'Quantity', expr: 'qty' }] };
};

/* height for a DenseTable showing up to `max` rows (header + rows + footer) */
const tableH = (n, max = 10) => 32 + Math.max(2, Math.min(n, max)) * 32 + 44;

export default function Postings({ state, notify, onError }) {
  const [busy, run] = useAction(onError);
  const confirm = useConfirm();
  const [edit, setEdit] = useState(null);   /* { index, def } */
  /* events carry each posting and handshake step; the count between postings is re-read every second */
  const [polled, setPolled] = useState(null);
  useEffect(() => {
    let alive = true;
    const poll = async () => { if (document.hidden) { return; } try { const r = await api('GET', '/api/postings'); if (alive) { setPolled(r); } } catch { /* offline: the socket shows it */ } };
    poll();
    const t = setInterval(poll, 1000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  useEffect(() => { setPolled(null); }, [state.postings]);
  const p = polled || state.postings || { defined: [], status: [], history: [] };
  const status = new Map((p.status || []).map(s => [s.id, s]));
  const topicPrefix = state.meta?.postingTopic;

  const save = async list => { await api('PUT', '/api/postings', list); };
  const postNow = id => run(async () => { const m = await api('POST', `/api/postings/${id}/post`, {}); notify(`Posted #${m.seq}: ${m.qty} units`); });
  const ack = id => run(async () => { await api('POST', `/api/postings/${id}/ack`, {}); notify('Acknowledged'); });
  const toggle = (i, on) => run(async () => { await save(p.defined.map((d, j) => (j === i ? { ...d, enabled: on } : d))); notify(on ? 'Posting on' : 'Posting off'); });
  const remove = i => run(async () => { if (!await confirm({ title: `Delete posting ${p.defined[i]?.id}?`, body: 'Its mirror tags stay; they just stop updating.', danger: true, confirmLabel: 'Delete' })) { return; } await save(p.defined.filter((_, j) => j !== i)); notify('Deleted'); });

  return (
    <Box>
      <PageHead title="Production posting" question="Every N units the simulator posts production: a message with the quantity and its context (cases, bottles, SKU, lot) for a Fuuz flow that prints a label."
        actions={<Btn kind="primary" onClick={() => setEdit({ index: -1, def: blank(state.tags) })}>New posting</Btn>} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {p.defined.length ? (
          <CardGrid min={420}>
            {p.defined.map((d, i) => {
              const s = status.get(d.id) || {};
              const last = p.history.find(h => h.posting === d.id);
              return (
                <Card key={d.id} title={d.name || d.id} hint={d.id} right={<>
                  <Toggle label={d.enabled !== false ? 'On' : 'Off'} checked={d.enabled !== false} disabled={busy} onChange={e => toggle(i, e.target.checked)} inputProps={{ 'aria-label': `Posting ${d.id} on` }} />
                  <Btn small kind="primary" disabled={busy || !(s.sinceLast > 0)} title="Post the units counted since the last posting" onClick={() => postNow(d.id)}>Post now</Btn>
                </>}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                    <Box>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography variant="body2"><b>{s.sinceLast ?? 0}</b> of {s.everyN ?? d.everyN} units</Typography>
                        <Typography variant="caption" color="text.secondary">{d.enabled === false ? 'off' : `next posting in ${Math.max(0, (s.everyN ?? d.everyN) - (s.sinceLast ?? 0))}`}</Typography>
                      </Box>
                      <ProgressBar value={Math.min(100, ((s.sinceLast ?? 0) / (s.everyN || d.everyN || 1)) * 100)} tone="info" height={6} />
                    </Box>
                    <Typography variant="body2" color="text.secondary">
                      Counts <C>{d.counter}</C> (now {s.count ?? '—'}), every {d.everyN} units{d.everyNTag ? <> or the value of <C>{d.everyNTag}</C></> : null}. Postings so far: {s.seq ?? 0}.
                    </Typography>
                    {d.ack && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="body2" color="text.secondary">Handshake <C>{d.request}</C> → <C>{d.ack}</C>:</Typography>
                        {s.waiting ? <Pill tone="warning" size="sm" dot pulse>#{s.waiting} waiting for ack</Pill> : <Pill tone="ok" size="sm" dot>idle</Pill>}
                        {s.queued > 0 && <Pill tone="info" size="sm">{s.queued} queued</Pill>}
                        {s.waiting && <Btn small disabled={busy} onClick={() => ack(d.id)}>Acknowledge</Btn>}
                      </Box>
                    )}
                    <DenseTable label={`${d.id} fields`} rows={d.fields || []} rowKey={f => f.name} stateKey={false} pageSize={0} sx={{ height: tableH((d.fields || []).length, 8) }}
                      columns={[
                        { id: 'name', header: 'Field', width: 120, value: f => f.name },
                        { id: 'expr', header: 'Expression', mono: true, minWidth: 140, value: f => f.expr },
                        { id: 'tag', header: 'Mirror tag', mono: true, width: 150, value: f => f.tag || '' },
                        { id: 'last', header: 'Last value', mono: true, minWidth: 110, value: f => (last ? JSON.stringify(last.context?.[f.name]) : '') }
                      ]} />
                    {topicPrefix && <Typography variant="body2" color="text.secondary">MQTT: <C>{topicPrefix}/{d.topic || 'PostProduction'}</C></Typography>}
                    {s.fieldErrors > 0 && <Banner kind="warning">{s.fieldErrors} field value{s.fieldErrors > 1 ? 's' : ''} could not be worked out (see Protocol Log).</Banner>}
                    <Box sx={{ display: 'flex', gap: 1, pt: 0.5 }}>
                      <Btn small kind="text" onClick={() => setEdit({ index: i, def: d })}>Edit</Btn>
                      <Btn small kind="text" color="error" disabled={busy} onClick={() => remove(i)}>Delete</Btn>
                    </Box>
                  </Box>
                </Card>
              );
            })}
          </CardGrid>
        ) : <EmptyState title="No production postings" description="A posting watches a counter and, every N units, posts a message with the quantity and its context for a label-printing flow." action={{ label: 'New posting', onClick: () => setEdit({ index: -1, def: blank(state.tags) }) }} />}

        <Card title="Recent postings" hint="The newest first; the message a Fuuz flow receives is on the right.">
          {p.history.length ? (
            <DenseTable label="Recent postings" rows={p.history.slice(0, 100)} rowKey={h => h.posting + '#' + h.seq} stateKey={false} pageSize={0} sx={{ height: tableH(p.history.length, 12) }}
              rowTone={h => (h.state === 'dropped' ? 'error' : h.state === 'waiting' ? 'warning' : null)}
              columns={[
                { id: 'time', header: 'Time', width: 90, value: h => Date.parse(h.timestamp), render: h => fmtTime(Date.parse(h.timestamp)) },
                { id: 'posting', header: 'Posting', width: 160, value: h => h.posting + (h.source === 'manual' ? ' (manual)' : '') },
                { id: 'seq', header: '#', numeric: true, width: 60, value: h => h.seq },
                { id: 'qty', header: 'Qty', numeric: true, width: 70, value: h => h.qty },
                { id: 'state', header: 'State', width: 110, value: h => STATE_LABEL[h.state] || h.state, render: h => <Pill size="sm" tone={STATE_TONE[h.state] || 'neutral'}>{STATE_LABEL[h.state] || h.state}</Pill> },
                { id: 'context', header: 'Context', mono: true, minWidth: 260, value: h => JSON.stringify(h.context) }
              ]} />
          ) : <Typography variant="body2" color="text.secondary">Nothing posted yet.</Typography>}
        </Card>
      </Box>
      {edit && <PostingEditor {...edit} state={state} topicPrefix={topicPrefix} onClose={() => setEdit(null)} notify={notify} />}
    </Box>
  );
}

function PostingEditor({ index, def, state, topicPrefix, onClose, notify }) {
  const [d, setD] = useState(() => structuredClone({ ...def, fields: def.fields || [] }));
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setD(x => { const n = { ...x }; if (v === '' || v === undefined) { delete n[k]; } else { n[k] = v; } return n; });
  const setField = (i, k, v) => setD(x => ({ ...x, fields: x.fields.map((f, j) => { if (j !== i) { return f; } const n = { ...f, [k]: v }; if (k === 'tag' && !v) { delete n.tag; } return n; }) }));
  const tags = state.tags.filter(t => !t.arrayLength);
  const opts = list => list.map(t => ({ value: t.id, label: t.name && t.name !== t.id ? `${t.id} · ${t.name}` : t.id }));
  const numeric = opts(tags.filter(t => NUMERIC.has(t.dataType)));
  const bools = opts(tags.filter(t => t.dataType === 'bool'));
  const writableBools = opts(tags.filter(t => t.dataType === 'bool' && t.writable));
  const all = opts(tags);

  const save = async () => {
    setSaving(true);
    try {
      const out = { ...d, everyN: d.everyN === '' ? NaN : Number(d.everyN) };
      const list = state.postings.defined.slice();
      if (index < 0) { list.push(out); } else { list[index] = out; }
      await api('PUT', '/api/postings', list);
      notify('Posting saved');
      onClose();
    } catch (e) { setErr(e); } finally { setSaving(false); }
  };

  return (
    <Modal wide title={index < 0 ? 'New production posting' : 'Edit production posting'} onClose={onClose}
      foot={<><Btn kind="text" onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={saving} onClick={save}>Save</Btn></>}>
      <FormGrid min={220}>
        <TextIn mono label="Id" hint="Letters, digits, _" value={d.id} disabled={index >= 0} onChange={e => set('id', e.target.value)} />
        <TextIn label="Name" value={d.name || ''} onChange={e => set('name', e.target.value)} />
        <SelectIn label="Counter tag" hint="Counts units up; a drop restarts the count" value={d.counter || ''} options={numeric} onChange={e => set('counter', e.target.value)} />
        <TextIn label="Post every N units" type="number" inputProps={{ min: 1, step: 1 }} value={d.everyN ?? ''} onChange={e => setD(x => ({ ...x, everyN: e.target.value }))} />
        <SelectIn blank label="N from a tag (optional)" hint="A client can change N by writing this tag; 0 = use the number above" value={d.everyNTag || ''} options={numeric} onChange={e => set('everyNTag', e.target.value)} />
        <Field label="On"><Toggle label={d.enabled !== false ? 'Posting is on' : 'Posting is off'} checked={d.enabled !== false} onChange={e => setD(x => ({ ...x, enabled: e.target.checked }))} /></Field>
      </FormGrid>

      <SectionTitle sx={{ mt: 0 }}>Context fields</SectionTitle>
      <Typography variant="body2" color="text.secondary">
        Each field is worked out when the posting fires. Use <C>qty</C> (units in this posting), <C>seq</C> (posting number), <C>count</C> (the counter), <C>everyN</C>, <C>device</C>, or any tag id;
        functions such as <C>floor(qty / 12)</C> for cases. Pick a tag to also write the value there, so PLC protocols carry it.
      </Typography>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {d.fields.map((f, i) => (
          <Box key={i} sx={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) minmax(160px, 2fr) minmax(160px, 1.5fr) auto', gap: 1, alignItems: 'center' }}>
            <TextIn mono ariaLabel={`Field ${i + 1} name`} placeholder="Name, e.g. Cases" value={f.name} onChange={e => setField(i, 'name', e.target.value)} />
            <TextIn mono ariaLabel={`Field ${i + 1} expression`} placeholder="Expression, e.g. floor(qty / 12)" value={f.expr} onChange={e => setField(i, 'expr', e.target.value)} />
            <SelectIn blank ariaLabel={`Field ${i + 1} mirror tag`} value={f.tag || ''} options={all} onChange={e => setField(i, 'tag', e.target.value)} />
            <IconButton size="small" aria-label={`Remove field ${f.name || i + 1}`} title="Remove field" onClick={() => setD(x => ({ ...x, fields: x.fields.filter((_, j) => j !== i) }))}><Icon name="close" size={16} /></IconButton>
          </Box>
        ))}
        <Box><Btn small onClick={() => setD(x => ({ ...x, fields: [...x.fields, { name: '', expr: '' }] }))}>Add field</Btn></Box>
      </Box>

      <SectionTitle sx={{ mt: 0 }}>Handshake (optional)</SectionTitle>
      <Typography variant="body2" color="text.secondary">
        For PLC-style posting: the simulator writes the fields, sets <b>Request</b>; the flow reads them, prints, then writes <b>Ack</b> = true. The simulator clears both and presents the next waiting posting.
        Without a handshake each posting just overwrites the field tags.
      </Typography>
      <FormGrid min={220}>
        <SelectIn blank label="Request tag (bool)" value={d.request || ''} options={bools} onChange={e => set('request', e.target.value)} />
        <SelectIn blank label="Ack tag (bool, read / write)" value={d.ack || ''} options={writableBools} onChange={e => set('ack', e.target.value)} />
        <SelectIn blank label="Posting number tag" hint="Gets seq on every posting" value={d.seq || ''} options={numeric} onChange={e => set('seq', e.target.value)} />
        {topicPrefix && <TextIn mono label="MQTT topic" hint={`Published under ${topicPrefix}/ (QoS 1, not retained)`} placeholder="PostProduction" value={d.topic || ''} onChange={e => set('topic', e.target.value)} />}
        <Wide><TextIn label="Description" value={d.description || ''} onChange={e => set('description', e.target.value)} /></Wide>
      </FormGrid>
      <Errors error={err} />
    </Modal>
  );
}
