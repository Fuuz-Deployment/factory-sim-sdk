import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { api } from '../lib/live.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, ConfirmDialog, Errors, FormGrid, JsonArea, Modal, MONO, PageHead, Pill, SectionTitle, SelectIn, Sparkline, TextIn, Toggle, Wide, fmtTime, fmtValue, parseLoose, useAction, useTick } from '../components.jsx';

const LIMIT_DEFAULT = { type: 'hi', limit: 0, deadband: 0, delayS: 0, severity: 500, text: '' };
const QUALITY_TONE = { good: 'ok', uncertain: 'warning', bad: 'error' };

/* Live tag table with add / edit / clone / delete / write. Address fields come from the app (/api/meta). */
export default function Tags({ state, historyRef, notify, onError }) {
  const { meta } = state;
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);    /* { mode: 'add'|'edit', tag } */
  const [writing, setWriting] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, run] = useAction(onError);
  useTick(1000);

  const faulted = useMemo(() => new Map(state.faults.active.filter(f => f.target !== 'device').map(f => [f.target, f.type])), [state.faults.active]);
  const addrFields = (meta.addressFields || []).slice(0, 3);
  const rows = state.tags.filter(t => !q || (t.id + ' ' + t.name + ' ' + JSON.stringify(t.address || {})).toLowerCase().includes(q.toLowerCase()));
  const rateOf = t => (t.updateMs ? t.updateMs + ' ms' : t.group ? t.group + ' · ' + t.intervalMs + ' ms' : t.intervalMs + ' ms');

  const del = t => run(async () => { await api('DELETE', '/api/tags/' + t.id); notify('Deleted ' + t.id); });

  const columns = [
    { id: 'tag', header: 'Tag', minWidth: 200, value: t => t.id, render: t => (
      <Box sx={{ minWidth: 0, lineHeight: 1.2 }}>
        <Box sx={{ ...MONO, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.id}</Box>
        {t.name !== t.id && <Typography variant="caption" color="text.secondary" noWrap component="div">{t.name}</Typography>}
      </Box>
    ) },
    ...addrFields.map(f => ({ id: 'addr_' + f.key, header: f.label || f.key, width: 140, mono: true, value: t => fmtAddr(t.address?.[f.key]) })),
    { id: 'type', header: 'Type', width: 80, mono: true, value: t => t.dataType + (t.arrayLength ? `[${t.arrayLength}]` : '') },
    { id: 'value', header: 'Value', width: 150, numeric: true, value: t => (typeof t.value === 'number' ? t.value : fmtValue(t.value, t)), title: t => JSON.stringify(t.value),
      render: t => <Box component="span" sx={MONO}>{fmtValue(t.value, t)}{t.unit ? ' ' + t.unit : ''}</Box> },
    { id: 'trend', header: 'Trend', width: 92, sortable: false, value: () => '', render: t => <Sparkline values={historyRef.current.get(t.id)} width={72} height={20} /> },
    { id: 'quality', header: 'Quality', width: 150, value: t => t.quality, render: t => (
      <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
        <Pill size="sm" tone={QUALITY_TONE[t.quality] || 'neutral'}>{t.quality}</Pill>
        {faulted.has(t.id) && <Pill size="sm" tone="warning">{faulted.get(t.id)}</Pill>}
      </Box>
    ) },
    { id: 'ts', header: 'Updated', width: 90, value: t => t.ts || 0, render: t => fmtTime(t.ts) },
    { id: 'rate', header: 'Rate', width: 120, value: t => rateOf(t) },
    { id: 'rw', header: 'RW', width: 56, value: t => (t.writable ? 'RW' : 'R') },
    { id: 'actions', header: '', width: 224, pin: 'right', sortable: false, value: () => '', render: t => (
      <Box sx={{ display: 'flex', gap: 0.25, '& .MuiButton-root': { minWidth: 0, px: 1 } }} onClick={e => e.stopPropagation()}>
        <Btn small kind="text" onClick={() => setWriting(t)}>Write</Btn>
        <Btn small kind="text" onClick={() => setEdit({ mode: 'edit', tag: t })}>Edit</Btn>
        <Btn small kind="text" onClick={() => setEdit({ mode: 'add', tag: { ...strip(t), id: t.id + '_copy', name: t.name + ' (copy)' } })}>Clone</Btn>
        <Btn small kind="text" color="error" disabled={busy} onClick={() => setDeleting(t)}>Delete</Btn>
      </Box>
    ) }
  ];

  return (
    <Box>
      <PageHead title="Tags" question={`${state.tags.length} tags. Values update live; edits take effect immediately and the protocol server sees them.`}
        actions={<>
          <TextIn placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} width={240} />
          <Btn kind="primary" onClick={() => setEdit({ mode: 'add', tag: blankTag(meta) })}>Add tag</Btn>
        </>} />
      <DenseTable label="Tags" rows={rows} rowKey={t => t.id} columns={columns} rowHeight={40}
        rowTone={t => (t.quality === 'bad' ? 'error' : t.quality === 'uncertain' || faulted.has(t.id) ? 'warning' : null)}
        empty={q ? 'No tags match.' : 'No tags yet.'}
        sx={{ height: 'calc(100vh - 230px)', minHeight: 360 }} />
      {edit && <TagEditor meta={meta} groups={state.groups} tags={state.tags} {...edit} onClose={() => setEdit(null)} notify={notify} />}
      {writing && <WriteDialog tag={state.tags.find(t => t.id === writing.id) || writing} onClose={() => setWriting(null)} notify={notify} />}
      <ConfirmDialog open={!!deleting} danger title={deleting ? `Delete tag ${deleting.id}?` : ''} body='Clients reading it will get "not found".' confirmLabel="Delete"
        onConfirm={() => { const t = deleting; setDeleting(null); if (t) { del(t); } }} onCancel={() => setDeleting(null)} />
    </Box>
  );
}

const fmtAddr = v => (v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const strip = t => { const { value, quality, ts, intervalMs, ...rest } = t; return structuredClone(rest); };
const num = v => (v === '' ? undefined : +v);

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
    <Modal title={'Write ' + tag.id} onClose={onClose} foot={<><Btn kind="text" onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={submit}>Write</Btn></>}>
      <Typography variant="body2" color="text.secondary">Writes as the UI (allowed even on read-only tags). Stateful generators continue from the value: a counter restarts from it, a random walk wanders on from it. Stateless ones (sine, ramp) overwrite it at the next update.</Typography>
      <TextIn autoFocus mono label={`Value (${tag.dataType}${tag.arrayLength ? `[${tag.arrayLength}]` : ''}, JSON for arrays)`} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { submit(); } }} />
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
      foot={<><Btn kind="text" onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={save}>{mode === 'add' ? 'Add tag' : 'Save'}</Btn></>}>
      <FormGrid>
        <TextIn mono label="Id" hint="Letters, digits, _ ; used in expressions" value={t.id} disabled={mode === 'edit'} onChange={e => set({ id: e.target.value })} />
        <TextIn label="Name" value={t.name} onChange={e => set({ name: e.target.value })} />
        <SelectIn label="Data type" value={t.dataType} onChange={e => set({ dataType: e.target.value })} options={meta.dataTypes} />
        <TextIn label="Array length" hint="Empty = scalar" type="number" inputProps={{ min: 1 }} value={t.arrayLength ?? ''} onChange={e => set({ arrayLength: num(e.target.value) })} />
        <TextIn label="Unit" value={t.unit || ''} onChange={e => set({ unit: e.target.value })} />
        <TextIn label="Range min" type="number" inputProps={{ step: 'any' }} value={t.range?.min ?? ''} onChange={e => set({ range: { ...t.range, min: num(e.target.value) } })} />
        <TextIn label="Range max" type="number" inputProps={{ step: 'any' }} value={t.range?.max ?? ''} onChange={e => set({ range: { ...t.range, max: num(e.target.value) } })} />
        <TextIn label="Decimals" type="number" inputProps={{ min: 0, max: 10 }} value={t.decimals ?? ''} onChange={e => set({ decimals: num(e.target.value) })} />
        <SelectIn label="Client access" value={t.writable ? 'rw' : 'r'} onChange={e => set({ writable: e.target.value === 'rw' })} options={[{ value: 'r', label: 'Read only' }, { value: 'rw', label: 'Read / write' }]} />
        <SelectIn label="Update rate" value={rateMode}
          onChange={e => { const m = e.target.value; set({ updateMs: m === 'custom' ? (t.updateMs || 1000) : undefined, group: m === 'group' ? (t.group || groups[0]?.id) : undefined }); }}
          options={[{ value: 'device', label: 'Device default' }, ...(groups.length ? [{ value: 'group', label: 'Rate group' }] : []), { value: 'custom', label: 'Custom' }]} />
        {rateMode === 'group' && <SelectIn label="Group" value={t.group} onChange={e => set({ group: e.target.value })} options={groups.map(g => ({ value: g.id, label: `${g.name || g.id} (${g.updateMs} ms)` }))} />}
        {rateMode === 'custom' && <TextIn label="Update ms" type="number" inputProps={{ min: 50, step: 50 }} value={t.updateMs} onChange={e => set({ updateMs: +e.target.value })} />}
        <TextIn label="Noise σ" hint="Gaussian, added each update" type="number" inputProps={{ step: 'any', min: 0 }} value={t.noise?.sigma ?? ''} onChange={e => set({ noise: e.target.value === '' ? undefined : { sigma: +e.target.value } })} />
        <Wide><TextIn label="Description" value={t.description || ''} onChange={e => set({ description: e.target.value })} /></Wide>
      </FormGrid>

      <SectionTitle>Address ({meta.app.protocol})</SectionTitle>
      {!advanced && (
        <FormGrid>
          {(meta.addressFields || []).map(f => (f.type === 'select'
            ? <SelectIn key={f.key} blank label={f.label} hint={f.hint} value={t.address?.[f.key] ?? ''} onChange={e => set({ address: { ...t.address, [f.key]: e.target.value } })} options={f.options || []} />
            : <TextIn key={f.key} mono={f.mono !== false} label={f.label} hint={f.hint} type={f.type === 'number' ? 'number' : 'text'} placeholder={f.placeholder} value={t.address?.[f.key] ?? ''}
                onChange={e => set({ address: { ...t.address, [f.key]: f.type === 'number' ? num(e.target.value) : e.target.value } })} />))}
          {!(meta.addressFields || []).length && <Typography variant="body2" color="text.secondary">This app defines no address fields.</Typography>}
        </FormGrid>
      )}
      {advanced && <JsonArea value={addrJson} onChange={e => setAddrJson(e.target.value)} />}
      <Toggle label="Edit address as JSON" checked={advanced}
        onChange={e => { setAdvanced(e.target.checked); if (e.target.checked) { setAddrJson(JSON.stringify(t.address || {}, null, 2)); } else { try { set({ address: JSON.parse(addrJson) }); } catch { /* keep form */ } } }} />

      <SectionTitle>Value generator</SectionTitle>
      <FormGrid>
        <SelectIn label="Type" value={gen.type} onChange={e => set({ generator: { type: e.target.value } })} options={Object.entries(meta.generatorTypes).map(([k, v]) => ({ value: k, label: v.label }))} />
        {gt.fields.map(f => <GenField key={f} name={f} gen={gen} setGen={setGen} tags={tags} />)}
      </FormGrid>
      <Typography variant="caption" color="text.secondary">
        Expressions see <Box component="span" sx={MONO}>t</Box> (simulated s), <Box component="span" sx={MONO}>dt</Box>, <Box component="span" sx={MONO}>state</Box>, and every tag id, e.g. <Box component="span" sx={MONO}>state == 'Running' ? SpeedSP : 0</Box>. Functions: min, max, abs, sqrt, exp, log, pow, sin, cos, floor, ceil, round, clamp, lerp, step, rand, gauss.
      </Typography>

      <SectionTitle>Limit alarms</SectionTitle>
      {(t.alarms || []).length > 0 && (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead><TableRow>{['Type', 'Limit', 'Deadband', 'Delay s', 'Severity', 'Code', 'Text', ''].map((h, i) => <TableCell key={i}>{h}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {(t.alarms || []).map((a, i) => {
                const up = patch => set({ alarms: t.alarms.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <TableRow key={i}>
                    <TableCell sx={{ minWidth: 110 }}><SelectIn ariaLabel={`Limit alarm ${i + 1} type`} value={a.type} onChange={e => up({ type: e.target.value })} options={meta.limitTypes} /></TableCell>
                    <TableCell><TextIn ariaLabel={`Limit alarm ${i + 1} limit`} width={100} type="number" inputProps={{ step: 'any' }} value={a.limit ?? ''} onChange={e => up({ limit: +e.target.value })} /></TableCell>
                    <TableCell><TextIn ariaLabel={`Limit alarm ${i + 1} deadband`} width={100} type="number" inputProps={{ step: 'any' }} value={a.deadband ?? ''} onChange={e => up({ deadband: +e.target.value })} /></TableCell>
                    <TableCell><TextIn ariaLabel={`Limit alarm ${i + 1} delay, s`} width={90} type="number" inputProps={{ step: 'any' }} value={a.delayS ?? ''} onChange={e => up({ delayS: +e.target.value })} /></TableCell>
                    <TableCell><TextIn ariaLabel={`Limit alarm ${i + 1} severity`} width={90} type="number" inputProps={{ min: 1, max: 1000 }} value={a.severity ?? ''} onChange={e => up({ severity: +e.target.value })} /></TableCell>
                    <TableCell><TextIn ariaLabel={`Limit alarm ${i + 1} code`} width={110} mono value={a.code ?? ''} onChange={e => up({ code: e.target.value || undefined })} /></TableCell>
                    <TableCell sx={{ minWidth: 180 }}><TextIn ariaLabel={`Limit alarm ${i + 1} text`} value={a.text ?? ''} onChange={e => up({ text: e.target.value || undefined })} /></TableCell>
                    <TableCell><Btn small kind="text" color="error" onClick={() => set({ alarms: t.alarms.filter((_, j) => j !== i) })}>Remove</Btn></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      )}
      <Box><Btn small onClick={() => set({ alarms: [...(t.alarms || []), { ...LIMIT_DEFAULT }] })}>Add limit alarm</Btn></Box>
      <Errors error={err} />
    </Modal>
  );
}

const GEN_HINTS = {
  periodS: 'seconds (simulated)', phaseDeg: 'degrees', duty: '0..1', stepSigma: 'σ per simulated second', revert: '0..1 pull to mean',
  ratePerS: 'counts per simulated second', increment: 'added per count', when: "expression, e.g. state == 'Running'", rollover: 'wrap at this value',
  dwellS: 'seconds per step', values: 'comma list (steps) or JSON map { state: value } (state)', tauS: 'lag time constant, s', value: 'initial value', default: 'when no state matches'
};

/* edited as text, parsed on blur (a half-typed list or JSON map is not a value yet) */
function ValuesField({ gen, setGen }) {
  const v = gen.values;
  const [text, setText] = useState(() => (Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : (v ?? '')));
  return (
    <Wide>
      <TextIn mono label="Values" hint={GEN_HINTS.values} value={text} onChange={e => setText(e.target.value)} onBlur={e => {
        const s = e.target.value.trim();
        if (gen.type === 'state') { try { setGen({ values: JSON.parse(s || '{}') }); } catch { /* leave */ } } else { setGen({ values: s.split(',').map(x => parseLoose(x.trim())).filter(x => x !== undefined) }); }
      }} />
    </Wide>
  );
}

function GenField({ name, gen, setGen, tags }) {
  const v = gen[name];
  if (name === 'tag') {
    return <SelectIn blank label="Follows tag" value={v || ''} onChange={e => setGen({ tag: e.target.value })} options={tags.map(t => t.id)} />;
  }
  if (name === 'values') { return <ValuesField gen={gen} setGen={setGen} />; }
  const isText = name === 'expr' || name === 'when';
  const field = (
    <TextIn mono={isText} label={name} hint={GEN_HINTS[name]} value={v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v))}
      onChange={e => setGen({ [name]: isText ? e.target.value : parseLoose(e.target.value) })} />
  );
  return name === 'expr' ? <Wide>{field}</Wide> : field;
}
