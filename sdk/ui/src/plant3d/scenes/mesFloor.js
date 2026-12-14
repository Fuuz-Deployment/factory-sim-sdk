/*
 * The MES (opcua-mes) as a 3D floor: the four work centers it schedules (MIX01 mixer, FILL01 filling line, PACK01
 * case packer and palletizer, ASSY01 assembly benches) with their state and current job from the same tags as
 * views/MesView.jsx, the shop-floor andon board, and the server room with the MES and database servers.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head, textTone } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [34, 22];
const WCS = ['MIX01', 'FILL01', 'PACK01', 'ASSY01'];
const TONE = { ok: 0x22e060, warn: 0xffb020, err: 0xff3020, info: 0x3a8aff, '': 0x6d747b };

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 8));
  add(E.walkway(M, -16.5, 1.2, 16.5, 3.4));
  /* MIX01 */
  const mixer = add(E.vessel(M, { r: 1.2, h: 2.6, legH: 1.0, liquid: 0xe8d6a8, agitator: true, jacket: true }), -12.4, 0, -4.6);
  const mixPump = add(E.pump(M), -10, 0, -2.6);
  const pMix = P([[-12.4, 0.5, -3.4], [-12.4, 0.3, -2.6], [-10.6, 0.3, -2.6], [-9.4, 0.3, -2.6], [-8.6, 0.3, -2.6], [-8.6, 2.8, -2.6], [-7.2, 2.8, -1.4], [-7.2, 2.4, -1.4]], { r: 0.06, flowColor: 0xe8d6a8 });
  /* FILL01 and PACK01 on one line */
  const line = productLine(k, M, { x0: -8.6, x1: 7.6, z: -1.4, item: 'bottle', stations: [{ x: -7.2, w: 2.2, d: 1.8, starts: true }, { x: -3.8, w: 1.6, d: 1.4, adds: 'cap' }, { x: 1.4, w: 2.8, d: 2.0, h: 2.3, consumes: true }] });
  const pal = add(E2.palletizer(M), 5.6, 0, -1.6);
  /* ASSY01 */
  const benches = [0, 1, 2].map(i => add(E2.workbench(M, { w: 2.2, d: 0.9 }), 10.6 + i * 2.6, 0, -4.2));
  const fitters = [0, 1, 2].map(i => add(E2.worker(M), 10.6 + i * 2.6, 0, -3.2, Math.PI));
  const asLamp = add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 2.4 }), 14.8, 0, -5.0);
  const mxLamp = add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 2.6 }), -14.2, 0, -6.0);
  /* andon and server room */
  const andon = add(E2.andonBoard(M, { w: 5, h: 1.3 }), 0, 1.8, -8.6);
  add(E.mesh(new THREE.BoxGeometry(8, 3, 0.12), M.glass), 11.6, 1.5, 4.6);
  add(E.mesh(new THREE.BoxGeometry(0.12, 3, 5), M.glass), 7.6, 1.5, 7.1);
  const racks = [0, 1, 2].map(i => add(E2.serverRack(M, { h: 2.2 }), 9.6 + i * 1.0, 0, 8.4, Math.PI));
  const crac = add(E2.utilityCabinet(M, { w: 1.6, h: 2.0, d: 0.8 }), 14.6, 0, 8.4, Math.PI);
  const t = { wc: [tag([-12.4, 5.2, -4.6]), tag([-5.4, 3.0, -1.4]), tag([3.6, 3.4, -1.4]), tag([13.2, 2.8, -4.2])], srv: tag([10.6, 3.0, 8.4]), andon: tag([0, 5.4, -8.6]) };
  const run = [false, false, false, false];
  k.onFrame((dt, tm) => {
    if (run[2]) { pal.userData.robot.userData.pose(Math.sin(tm * 1.4) * 1.3, -0.35 + Math.sin(tm * 2.8) * 0.15, -0.6); }
    fitters.forEach((w, i) => { w.rotation.y = Math.PI + (run[3] ? Math.sin(tm * 1.5 + i) * 0.4 : 0); });
  });

  function update(s) {
    const n = id => s.num(id), tx = id => s.tag(id), on = s.powered && s.running;
    const tones = WCS.map((k2, i) => {
      run[i] = on && s.bool(`${k2}_Running`);
      const down = s.active.some(a => a.id === `WC_DOWN_${k2}`), st = String(tx(`${k2}_State`) || '');
      const tn = down ? 'err' : run[i] ? 'ok' : textTone(st);
      setTag(t.wc[i], head(String(tx(`${k2}_Name`) || k2), st || (run[i] ? 'Running' : 'Idle'), tn) + row('Job', String(tx(`${k2}_CurrentJobOrderID`) || '—')) + row('Item · lot', `${tx(`${k2}_CurrentItem`) || '—'} · ${tx(`${k2}_CurrentLot`) || ''}`) + row('Good / planned', `${f(n(`${k2}_QtyGood`), 0)} / ${f(n(`${k2}_QtyPlanned`), 0)}`) + row('OEE', `${f(n(`${k2}_OEE`), 1)} %`), down ? 'err' : '');
      return tn;
    });
    mixer.userData.setRun?.(run[0]); mixPump.userData.setRun(run[0]); pMix.userData.setFlow(run[0] && run[1]);
    mixer.userData.setLevel?.(0.6);
    line.setRun(run[1], 0.45);
    lamp(line.stations[0], tones[1] === 'info' ? '' : tones[1]); lamp(line.stations[1], tones[1] === 'info' ? '' : tones[1]); lamp(line.stations[2], tones[2] === 'info' ? '' : tones[2]);
    const st = tn => (s.powered ? { [tn === 'err' ? 'red' : tn === 'warn' ? 'amber' : tn === 'ok' ? 'green' : 'blue']: tn === 'err' ? 'blink' : 'on' } : {});
    mxLamp.userData.set(st(tones[0])); asLamp.userData.set(st(tones[3]));
    const worst = tones.includes('err') ? 'err' : tones.includes('warn') ? 'warn' : tones.includes('ok') ? 'ok' : '';
    andon.userData.setColor(TONE[worst]);
    setTag(t.andon, head(`Shift ${tx('Shift_Name') || ''}`, String(tx('Shift_Crew') || ''), worst) + row('Jobs', `${f(n('Info_RunningJobs'), 0)} running · ${f(n('Info_JobOrderCount'), 0)} total`) + row('Last dispatch', `${tx('Dispatch_LastJobOrderID') || '—'} ${tx('Dispatch_ResultText') || ''}`));
    const db = s.bool('Info_DatabaseOnline');
    racks.forEach((r, i) => { r.userData.setLoad(s.powered ? 0.25 + 0.1 * i : 0); r.userData.setAlarm(i === 1 && !db); });
    crac.userData.setScreen(s.powered ? 0x39d87a : 0);
    setTag(t.srv, head(String(tx('Info_SystemName') || 'MES'), db ? 'Database online' : 'Database offline', db ? 'ok' : 'err') + row('MES time', String(tx('Info_MesTime') || '—')), db ? '' : 'err');
  }
  return { update, pick: {} };
}
