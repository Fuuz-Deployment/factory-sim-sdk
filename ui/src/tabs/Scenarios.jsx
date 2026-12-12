import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api } from '../lib/live.js';
import { Btn, Card, CardGrid, EmptyState, Errors, JsonArea, Modal, PageHead, Banner, Pill, ProgressBar, fmtDuration, useAction, useConfirm } from '../components.jsx';

const EXAMPLE = {
  id: 'new-scenario', name: 'New scenario', description: '',
  steps: [
    { atS: 0, action: 'fault', fault: { target: 'device', type: 'latency', params: { ms: 500 }, durationS: 60 } },
    { atS: 10, action: 'alarm', id: '<catalog alarm id>' },
    { atS: 30, action: 'clearFaults' }
  ]
};

/* Run, stop and edit scripted sequences of faults, alarms, writes and state changes. */
export default function Scenarios({ state, refresh, notify, onError }) {
  const [busy, run] = useAction(onError);
  const confirm = useConfirm();
  const [edit, setEdit] = useState(null);   /* { index, text } */
  const running = new Map(state.scenarios.running.map(r => [r.id, r]));

  const start = id => run(async () => { await api('POST', `/api/scenarios/${id}/run`, {}); notify('Started ' + id); });
  const stop = id => run(async () => { await api('POST', `/api/scenarios/${id}/stop`, {}); notify('Stopped ' + id + ' (its faults are cleared)'); });
  const remove = i => run(async () => { if (!await confirm({ title: `Delete scenario ${state.scenarios.defined[i]?.name || ''}?`.replace(' ?', '?'), danger: true, confirmLabel: 'Delete' })) { return; } await api('PUT', '/api/scenarios', state.scenarios.defined.filter((_, j) => j !== i)); await refresh(); });

  return (
    <Box>
      <PageHead title="Scenarios" question="One click to replay a failure story. Steps run on simulated time; stopping a run clears the faults it started."
        actions={<Btn kind="primary" onClick={() => setEdit({ index: -1, text: JSON.stringify(EXAMPLE, null, 2) })}>New scenario</Btn>} />
      {state.scenarios.defined.length ? (
        <CardGrid min={360}>
          {state.scenarios.defined.map((s, i) => {
            const r = running.get(s.id);
            return (
              <Card key={s.id} title={s.name || s.id} hint={s.id} right={<>
                {r && <Pill tone="info" size="sm" pulse dot>Running</Pill>}
                {r
                  ? <Btn small disabled={busy} onClick={() => stop(s.id)}>Stop</Btn>
                  : <Btn small kind="primary" disabled={busy} onClick={() => start(s.id)}>Run</Btn>}
              </>}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%' }}>
                  {s.description && <Typography variant="body2" color="text.secondary">{s.description}</Typography>}
                  {r && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                      <Typography variant="caption" color="text.secondary">{fmtDuration(r.elapsedS)} in, {r.remaining} of {r.total} steps to go</Typography>
                      <ProgressBar value={r.total ? ((r.total - r.remaining) / r.total) * 100 : 0} tone="info" height={6} />
                    </Box>
                  )}
                  <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr)', columnGap: 1.5, rowGap: 0.75, fontSize: 13 }}>
                    {(s.steps || []).map((st, j) => (
                      <React.Fragment key={j}>
                        <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{st.atS} s</Box>
                        <Box component="li" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{describe(st)}</Box>
                      </React.Fragment>
                    ))}
                  </Box>
                  <Box sx={{ display: 'flex', gap: 1, mt: 'auto', pt: 1 }}>
                    <Btn small kind="text" onClick={() => setEdit({ index: i, text: JSON.stringify(s, null, 2) })}>Edit</Btn>
                    <Btn small kind="text" color="error" onClick={() => remove(i)}>Delete</Btn>
                  </Box>
                </Box>
              </Card>
            );
          })}
        </CardGrid>
      ) : <EmptyState title="No scenarios yet" description="A scenario replays a failure story: faults, alarms, writes and state changes on simulated time." action={{ label: 'New scenario', onClick: () => setEdit({ index: -1, text: JSON.stringify(EXAMPLE, null, 2) }) }} />}
      {edit && <ScenarioEditor {...edit} state={state} refresh={refresh} notify={notify} onClose={() => setEdit(null)} />}
    </Box>
  );
}

function describe(s) {
  switch (s.action) {
    case 'fault': return `Fault ${s.fault?.type} on ${s.fault?.target}${s.fault?.params && Object.keys(s.fault.params).length ? ' ' + JSON.stringify(s.fault.params) : ''}${s.fault?.durationS ? ` for ${s.fault.durationS} s` : ''}`;
    case 'clearFaults': return 'Clear this run\'s faults' + (s.target ? ' on ' + s.target : '');
    case 'alarm': return 'Raise alarm ' + s.id;
    case 'clearAlarm': return 'Clear alarm ' + s.id;
    case 'write': return `Write ${JSON.stringify(s.value)} to ${s.tag}`;
    case 'state': return 'Hold state ' + s.state;
    case 'releaseState': return 'Release state to automatic';
    case 'run': return 'Controller RUN';
    case 'stop': return 'Controller STOP';
    default: return JSON.stringify(s);
  }
}

function ScenarioEditor({ index, text: initial, state, refresh, notify, onClose }) {
  const [text, setText] = useState(initial);
  const [err, setErr] = useState(null);
  const save = async () => {
    try {
      const s = JSON.parse(text);
      const list = state.scenarios.defined.slice();
      if (index < 0) { list.push(s); } else { list[index] = s; }
      await api('PUT', '/api/scenarios', list);
      await refresh();
      notify('Scenario saved');
      onClose();
    } catch (e) { setErr(e); }
  };
  return (
    <Modal wide title={index < 0 ? 'New scenario' : 'Edit scenario'} onClose={onClose} foot={<><Btn kind="text" onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={save}>Save</Btn></>}>
      <Banner kind="info">Actions: {state.meta.stepActions.join(', ')}. A fault step takes {'{ target, type, params, durationS }'}; target is "device" or a tag id.</Banner>
      <JsonArea label="Scenario (JSON)" minRows={18} value={text} onChange={e => setText(e.target.value)} />
      <Errors error={err} />
    </Modal>
  );
}
