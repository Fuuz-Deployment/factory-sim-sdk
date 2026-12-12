import React, { Suspense } from 'react';
import Box from '@mui/material/Box';
import { Card, PageHead, Btn, useAction, isEnterprise } from '../components.jsx';
import { api } from '../lib/live.js';
import { viewFor, hasOwnView, signals } from '../views/index.js';
import { useHmi } from '../views/panel.jsx';

/*
 * The device as it would look in the cabinet and on the line: a drawing of the hardware whose LEDs,
 * displays and tower light follow the live simulator state, above the process it runs. The buttons
 * drive the same API as the other pages, so the drawing can be watched reacting.
 */
export default function LiveView({ state, notify, onError }) {
  const [busy, run] = useAction(onError);
  const appId = state.meta?.app?.id;
  const View = viewFor(appId);
  const s = { ...signals(state), settingsFamily: state.settings?.family };
  const hmi = useHmi(state, notify, onError);
  const d = state.device || {};
  const unacked = state.alarms.active.filter(a => !a.acked);
  const setRun = v => run(async () => { await api('PUT', '/api/device', { run: v }); notify(v === 'run' ? 'Controller to RUN' : 'Controller to PROGRAM / stop'); });
  const ackAll = () => run(async () => { await api('POST', '/api/alarms/ack-all', {}); notify('Alarms acknowledged'); });
  if (isEnterprise(state.meta)) {
    /* an enterprise system: its own screens (orders, stock, the console), no controller, run state or tower light */
    return (
      <Box>
        <PageHead title="System View" question="What is in the system right now, and what clients and its own users are doing in it. Everything Fuuz reads or posts shows up here." />
        <Card pad={false} sx={{ overflow: 'hidden', bgcolor: 'var(--mes-bg-surface)' }}>
          <Box sx={{ p: 1.5 }}>
            <Suspense fallback={<Box sx={{ p: 4, color: 'text.secondary' }}>Loading…</Box>}><View s={s} state={state} settings={state.settings || {}} hmi={hmi} /></Suspense>
          </Box>
        </Card>
      </Box>
    );
  }
  return (
    <Box>
      <PageHead title="Live View" question={hasOwnView(appId)
        ? 'The controller in its cabinet and the process it runs. Every LED, display and the tower light follow the live simulator state. The operator panel works: press START, STOP, RESET or the E-stop, or tap a blue setpoint to change it.'
        : 'A generic controller drawing with live LEDs, tower light and readouts. This simulator has no device-specific drawing yet.'}
        actions={<>
          {d.run === 'run'
            ? <Btn disabled={busy} onClick={() => setRun('stop')}>Stop (PROGRAM)</Btn>
            : <Btn kind="primary" disabled={busy} onClick={() => setRun('run')}>Run</Btn>}
          <Btn disabled={busy || !unacked.length} onClick={ackAll}>Acknowledge alarms{unacked.length ? ` (${unacked.length})` : ''}</Btn>
        </>} />
      <Card pad={false} sx={{ overflow: 'hidden', bgcolor: 'var(--mes-bg-surface)' }}>
        <Box sx={{ p: 1.5 }}>
          <Suspense fallback={<Box sx={{ p: 4, color: 'text.secondary' }}>Loading the device drawing…</Box>}><View s={s} state={state} settings={state.settings || {}} hmi={hmi} /></Suspense>
        </Box>
      </Card>
      <Box sx={{ mt: 1, fontSize: 12, color: 'text.secondary' }}>
        Tower light: red flashing = new alarm or fault, red steady = acknowledged, amber = attention (starved, blocked, warning), green = running, blue = stopped.
        Port LEDs flicker while clients poll. Drawings are original illustrations, not vendor artwork.
      </Box>
    </Box>
  );
}
