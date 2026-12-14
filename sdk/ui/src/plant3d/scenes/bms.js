/*
 * The office and light-assembly building (bms-building) as a 3D floor, bound to the same tags as views/BmsView.jsx.
 *   left     the plant room: chiller, chilled, condenser and hot water pumps, boiler, building controller
 *   back     the two air handlers on their platform and the cooling tower, with ducts and water mains
 *   right    the eight zones as rooms; each floor glows with its space temperature, the ceiling panels with the
 *            lighting level, and the people in it come and go with the occupancy. Tap a room, an AHU or the
 *            chiller to change its setpoint.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [32, 22];
const ZONES = [
  ['Z101', 'Office North'], ['Z102', 'Office South'], ['Z103', 'Office Core'], ['Z104', 'Conference'],
  ['Z201', 'Assembly East'], ['Z202', 'Assembly West'], ['Z203', 'QA Lab'], ['Z204', 'Break Room']
];
const MODES = ['Unoccupied', 'Occupied', 'Warm-up', 'Cool-down', 'Stopped', 'Fire shutdown'];
const CHW = 0x3a8aff, HW = 0xe0503a, CW = 0x3fbf8a;

/* space temperature against its band → floor color */
function zoneColor(t, lo, hi) {
  if (!Number.isFinite(t) || !t) { return 0x6a7076; }
  if (lo && t < lo - 1) { return 0x3a7ad8; }
  if (hi && t > hi + 2) { return 0xd8463a; }
  if (hi && t > hi) { return 0xe0a02a; }
  return 0x3fb96a;
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 7));
  add(E.walkway(M, -15.5, -10.5, -4.6, 10.5));

  /* ---- plant room ---- */
  const ch = add(E2.chiller(M), -11.6, 0, -5.4);
  stage.pickable(ch, 'chiller');
  const pumps = ['CHWP1', 'CWP1', 'HWP1'].map((p, i) => add(E.pump(M), -13.6 + i * 1.6, 0, -1.6));
  const blr = add(E2.boiler(M), -12, 0, 2.6);
  const bas = add(E2.utilityCabinet(M, { w: 1.0, h: 2.0, d: 0.45, color: 0xd9dcd8 }), -6.6, 0, 8.6, Math.PI);
  const meter = add(E2.utilityCabinet(M, { w: 0.8, h: 1.6, d: 0.35, color: 0x9aa1a7 }), -8.4, 0, 8.6, Math.PI);
  add(E2.worker(M), -9.4, 0, 6.6, 2.4);

  /* ---- air side: AHU platform and cooling tower ---- */
  const deck = new THREE.MeshStandardMaterial({ color: 0x7d858c, roughness: 0.7, metalness: 0.5 });
  add(E.mesh(new THREE.BoxGeometry(17, 0.2, 3.4), deck), 5.6, 2.6, -8.8);
  for (const x of [-2.6, 5.6, 13.8]) { for (const z of [-10.2, -7.4]) { add(E.mesh(new THREE.BoxGeometry(0.2, 2.6, 0.2), M.yellow), x, 1.3, z); } }
  const ahus = [1, 2].map(n => add(E2.ahu(M, { len: 6.4 }), 1.4 + (n - 1) * 8.4, 2.7, -8.8));
  ahus.forEach((a, i) => stage.pickable(a, `ahu${i + 1}`));
  const ct = add(E2.coolingTower(M), -11.8, 0, -9.0);
  /* supply duct along the back of the rooms, with a drop into each */
  const duct = new THREE.MeshStandardMaterial({ color: 0xc4c9cd, roughness: 0.35, metalness: 0.7 });
  const supply = [0, 1].map(i => P([[1.4 + i * 8.4 - 3.2, 3.8, -8.8], [1.4 + i * 8.4 - 3.2, 3.8, -6.6], [-3 + i * 9.4, 3.8, -6.6], [7.2 + i * 8.4, 3.8, -6.6]], { r: 0.28, mat: duct, flowColor: 0xe8f4ff }));
  /* water mains */
  const pChw = P([[-10, 1.2, -5.4], [-4.6, 1.2, -5.4], [-4.6, 3.2, -7.6], [12, 3.2, -7.6]], { r: 0.09, mat: new THREE.MeshStandardMaterial({ color: CHW, roughness: 0.4 }), flowColor: 0x9cc8ff });
  const pHw = P([[-10.8, 0.9, 2.6], [-4.2, 0.9, 2.6], [-4.2, 3.4, -7.9], [12, 3.4, -7.9]], { r: 0.08, mat: new THREE.MeshStandardMaterial({ color: HW, roughness: 0.4 }), flowColor: 0xffb0a0 });
  const pCw = P([[-11.6, 1.8, -6.4], [-11.6, 1.8, -7.6], [-11.8, 2.8, -7.6]], { r: 0.1, mat: new THREE.MeshStandardMaterial({ color: CW, roughness: 0.4 }), flowColor: 0xa8f0d0 });

  /* ---- zones: a 4 x 2 block of rooms ---- */
  const wall = new THREE.MeshStandardMaterial({ color: 0xe9e7e2, roughness: 0.85 });
  const glass = M.glass;
  const RW = 4.6, RD = 6.6, X0 = -2.8, Z0 = -2.6;
  const rooms = ZONES.map(([id], i) => {
    const cx = X0 + (i % 4) * RW, cz = Z0 + Math.floor(i / 4) * RD;
    const fm = new THREE.MeshStandardMaterial({ color: 0x6a7076, roughness: 0.6, emissive: 0x000000, emissiveIntensity: 0.12 });
    const floor = add(E.mesh(new THREE.BoxGeometry(RW - 0.16, 0.04, RD - 0.16), fm, { cast: false }), cx, 0.03, cz);
    stage.pickable(floor, id);
    /* partitions: solid lower half, glass upper on the aisle side */
    add(E.mesh(new THREE.BoxGeometry(0.1, 1.1, RD), wall), cx - RW / 2, 0.55, cz);
    add(E.mesh(new THREE.BoxGeometry(RW, 1.1, 0.1), wall), cx, 0.55, cz - RD / 2);
    add(E.mesh(new THREE.BoxGeometry(RW, 0.9, 0.04), glass), cx, 1.55, cz - RD / 2);
    /* furniture: desks for offices, benches for assembly */
    const asm = id.startsWith('Z20') && id !== 'Z204';
    for (let j = 0; j < 2; j++) { add(asm ? E2.workbench(M, { w: 2.2, d: 0.8 }) : E2.workbench(M, { w: 1.6, d: 0.7 }), cx, 0, cz - 1.2 + j * 2.2); }
    /* ceiling light panel */
    const lm = new THREE.MeshStandardMaterial({ color: 0xf6f3e8, emissive: 0xfff4d6, emissiveIntensity: 0 });
    const light = add(E.mesh(new THREE.BoxGeometry(1.2, 0.05, 0.6), lm, { cast: false }), cx, 2.9, cz);
    const people = [0, 1, 2].map(j => add(E2.worker(M), cx - 1.2 + j * 1.2, 0, cz + 0.4 + (j % 2) * 0.8, j * 1.7));
    return { id, floor: fm, light: lm, people, cx, cz };
  });
  /* exterior wall line on the open sides */
  add(E.mesh(new THREE.BoxGeometry(RW * 4, 1.1, 0.12), wall), X0 + RW * 1.5, 0.55, Z0 + RD * 1.5);
  add(E.mesh(new THREE.BoxGeometry(0.12, 1.1, RD * 2), wall), X0 + RW * 3.5, 0.55, Z0 + RD / 2);

  const t = {
    ch: tag([-11.6, 3.0, -5.4]), blr: tag([-12, 3.4, 2.6]), ct: tag([-11.8, 4.2, -9]),
    ahu: ahus.map(a => tag([a.position.x, 5.4, -8.8])), bas: tag([-7.5, 2.6, 8.6]),
    pumps: tag([-12, 1.2, -0.6]),
    zones: rooms.map(r => tag([r.cx, 2.2, r.cz]))
  };

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id), on = s.powered;
    /* plant */
    const chOn = on && n('CH1_Tons') > 0;
    ch.userData.setRun(chOn);
    setTag(t.ch, head('Chiller CH-1', String(s.tag('CH1_StateText') || ''), chOn ? 'ok' : '') + row('CHWS / CHWR', `${f(n('CH1_CHWS'), 1)} / ${f(n('CH1_CHWR'), 1)} °F`) + row('Load', `${f(n('CH1_Tons'), 0)} t · ${f(n('CH1_KWPerTon'), 2)} kW/t`));
    const pr = ['CHWP1', 'CWP1', 'HWP1'].map(p => on && b(`${p}_Running`));
    pumps.forEach((p, i) => p.userData.setRun?.(pr[i]));
    pChw.userData.setFlow(pr[0], 0.8); pCw.userData.setFlow(pr[1], 0.8); pHw.userData.setFlow(pr[2], 0.8);
    t.pumps.set(head('Pumps', `${pr.filter(Boolean).length} of 3 run`, pr.some(Boolean) ? 'ok' : '') + row('CHW / HW', `${f(n('CHW_GPM'), 0)} / ${f(n('HW_GPM'), 0)} gpm`));
    const firing = on && b('BLR1_Firing');
    blr.userData.setRun(firing);
    setTag(t.blr, head('Boiler B-1', String(s.tag('BLR1_StateText') || ''), firing ? 'ok' : '') + row('HWS', `${f(n('BLR1_HWS'), 0)} / ${f(n('BLR1_HWSSP'), 0)} °F`) + row('Firing', `${f(n('BLR1_FiringRate'), 0)} %`));
    ct.userData.setFan(on && b('CT1_FanRunning') ? clamp(n('CT1_FanSpeed') / 100) : 0);
    t.ct.set(head('Cooling tower', '', b('CT1_FanRunning') ? 'ok' : '') + row('CWS', `${f(n('CT1_CWS'), 1)} °F`) + row('Fan', `${f(n('CT1_FanSpeed'), 0)} %`));
    /* air handlers */
    ahus.forEach((a, i) => {
      const p = `AHU${i + 1}_`, run = on && b(p + 'FanStatus'), failed = n(p + 'FanState') === 3;
      a.userData.setFan(run ? clamp(n(p + 'FanSpeed') / 100) : 0);
      supply[i].userData.setFlow(run, 0.6 + clamp(n(p + 'FanSpeed') / 100));
      setTag(t.ahu[i], head(`AHU-${i + 1}`, String(s.tag(p + 'ModeText') || ''), failed ? 'err' : run ? 'ok' : '') + row('SAT', `${f(n(p + 'SAT'), 1)} / ${f(n(p + 'SATSPActive'), 0)} °F`) + row('Fan', `${f(n(p + 'FanSpeed'), 0)} % · ${f(n(p + 'SupplyCFM'), 0)} cfm`) + (b(p + 'FilterDirty') ? row('Filter', 'dirty') : ''), failed ? 'err' : b(p + 'FilterDirty') ? 'warn' : '');
    });
    /* zones */
    rooms.forEach((r, i) => {
      const p = `${r.id}_`, temp = n(p + 'Temp'), lo = n(p + 'HeatSP'), hi = n(p + 'CoolSP');
      const c = on ? zoneColor(temp, lo, hi) : 0x6a7076;
      r.floor.color.set(c); r.floor.emissive.set(c);
      const lvl = clamp(n(`LT${r.id.slice(1)}_Level`) / 100);
      r.light.emissiveIntensity = on ? lvl * 2.2 : 0;
      const ppl = Math.round(n(p + 'People'));
      r.people.forEach((w, j) => { w.visible = on && j < Math.min(3, Math.ceil(ppl / 3)); });
      const tone = c === 0xd8463a ? 'err' : c === 0xe0a02a ? 'warn' : c === 0x3fb96a ? 'ok' : c === 0x3a7ad8 ? 'info' : '';
      setTag(t.zones[i], head(ZONES[i][1], `${f(temp, 1)} °F`, tone) + row('Setpoint', `${f(n(p + 'SP'), 1)} °F`) + row('People · CO₂', `${f(ppl, 0)} · ${f(n(p + 'CO2'), 0)} ppm`) + row('Airflow', `${f(n(p + 'CFM'), 0)} cfm`) + (b(p + 'Override') ? row('Override', 'on') : ''), tone === 'err' ? 'err' : '');
    });
    const fire = b('BLD_FireAlarm');
    bas.userData.setScreen(fire ? 0xd83a2a : on ? 0x39d87a : 0x39b8e8);
    meter.userData.setScreen(on ? 0x39d87a : 0x39b8e8);
    setTag(t.bas, head('Building controller', fire ? 'FIRE ALARM' : MODES[n('BLD_Mode')] || '', fire ? 'err' : on ? 'ok' : '') + row('Power', `${f(n('EM_KW'), 0)} kW · peak ${f(n('EM_PeakKW'), 0)}`) + row('Outside', `${f(n('WX_OAT'), 1)} °F · ${f(n('WX_OARH'), 0)} %RH`) + row('People', f(n('BLD_People'), 0)), fire ? 'err' : '');
  }
  const pick = { chiller: 'SP_CHWS', ahu1: 'AHU1_SATSP', ahu2: 'AHU2_SATSP' };
  for (const [id] of ZONES) { pick[id] = `${id}_SP`; }
  return { update, pick };
}
