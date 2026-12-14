import React, { Suspense } from 'react';
import Box from '@mui/material/Box';
import { Card, PageHead, Btn, Segmented, useAction, isEnterprise } from '../components.jsx';
import { api } from '../lib/live.js';
import { viewFor, hasOwnView, signals } from '../views/index.js';
import { useHmi } from '../views/panel.jsx';
import { floorFor, has3D, webglAvailable } from '../plant3d/index.js';

/*
 * The device as it would look in the cabinet and on the line: a drawing of the hardware whose LEDs,
 * displays and tower light follow the live simulator state, above the process it runs. The buttons
 * drive the same API as the other pages, so the drawing can be watched reacting.
 */
const stored = () => { try { return localStorage.getItem('plant-sims.liveview') || '3d'; } catch { return '3d'; } };
const SCENE = { overflowX: 'auto', WebkitOverflowScrolling: 'touch', '& > .fz-scene': { minWidth: { xs: 880, md: 0 } } };

export default function LiveView({ state, notify, onError }) {
  const [busy, run] = useAction(onError);
  const appId = state.meta?.app?.id;
  const View = viewFor(appId);
  const s = { ...signals(state), settingsFamily: state.settings?.family };
  const hmi = useHmi(state, notify, onError);
  const [mode, setMode] = React.useState(stored);
  const can3D = has3D(appId) && webglAvailable();
  const show3D = can3D && mode === '3d';
  const Floor = show3D ? floorFor(appId) : null;
  const pickMode = m => { setMode(m); try { localStorage.setItem('plant-sims.liveview', m); } catch { /* blocked */ } };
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
          <Box sx={SCENE}>
            <Box className="fz-scene" sx={{ p: 1.5 }}>
              <Suspense fallback={<Box sx={{ p: 4, color: 'text.secondary' }}>Loading…</Box>}><View s={s} state={state} settings={state.settings || {}} hmi={hmi} /></Suspense>
            </Box>
          </Box>
        </Card>
      </Box>
    );
  }
  return (
    <Box>
      <PageHead title="Live View" question={show3D
        ? 'The plant in 3D, live: every machine, lamp, flow and label follows the simulator. Drag to orbit, scroll or pinch to zoom, and tap a machine to change its setpoint.'
        : hasOwnView(appId)
        ? 'The controller in its cabinet and the process it runs. Every LED, display and the tower light follow the live simulator state. The operator panel works: press START, STOP, RESET or the E-stop, or tap a blue setpoint to change it.'
        : 'A generic controller drawing with live LEDs, tower light and readouts. This simulator has no device-specific drawing yet.'}
        actions={<>
          {can3D && <Segmented aria-label="Live View style" value={show3D ? '3d' : '2d'} onChange={pickMode} options={[{ value: '3d', label: '3D floor', title: 'The plant in 3D: orbit, zoom, live tags over each machine' }, { value: '2d', label: 'Drawing', title: 'The controller cabinet, operator panel and process drawing' }]} />}
          {d.run === 'run'
            ? <Btn disabled={busy} onClick={() => setRun('stop')}>Stop (PROGRAM)</Btn>
            : <Btn kind="primary" disabled={busy} onClick={() => setRun('run')}>Run</Btn>}
          <Btn disabled={busy || !unacked.length} onClick={ackAll}>Acknowledge alarms{unacked.length ? ` (${unacked.length})` : ''}</Btn>
        </>} />
      {show3D ? (
        <Suspense fallback={<Box sx={{ p: 4, color: 'text.secondary' }}>Loading the 3D plant floor…</Box>}><Floor s={s} state={state} hmi={hmi} /></Suspense>
      ) : (
      <Card pad={false} sx={{ overflow: 'hidden', bgcolor: 'var(--mes-bg-surface)' }}>
        {/* on a phone the drawing keeps a readable size and pans sideways instead of shrinking to a thumbnail */}
        <Box sx={SCENE}>
          <Box className="fz-scene" sx={{ p: 1.5 }}>
            <Suspense fallback={<Box sx={{ p: 4, color: 'text.secondary' }}>Loading the device drawing…</Box>}><View s={s} state={state} settings={state.settings || {}} hmi={hmi} /></Suspense>
          </Box>
        </Box>
      </Card>
      )}
      {!show3D && <Box sx={{ display: { xs: 'block', md: 'none' }, mt: 0.75, fontSize: 12, color: 'text.secondary' }}>Swipe the drawing sideways to see all of it.</Box>}
      <Box sx={{ mt: 1, fontSize: 12, color: 'text.secondary' }}>
        Tower light: red flashing = new alarm or fault, red steady = acknowledged, amber = attention (starved, blocked, warning), green = running, blue = stopped.
        Port LEDs flicker while clients poll. Drawings are original illustrations, not vendor artwork.
      </Box>
    </Box>
  );
}
