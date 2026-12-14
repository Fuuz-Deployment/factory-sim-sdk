/*
 * The aerostructures plant (opcua-aerospace) as a 3D floor, bound to the same tags as views/AerospaceView.jsx:
 *   cleanroom    AFP gantry (LAY1) laying a wing skin and the laser-projected hand layup table (LAY2)
 *   cure         two autoclaves; the sight glass glows with the air temperature
 *   machining    two 5-axis trim / drill routers (tap for feed override)
 *   quality      ultrasonic NDT squirter (UT1) and the bridge CMM (CMM1)
 *   assembly     two wing-panel jigs with fitters
 *   utilities    nitrogen tank, air, chilled water and the OPC UA server
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [42, 28];
const NAME = ['Stopped', 'Idle', 'Running', 'Blocked', 'Held', 'Down'];
const TONE = ['', 'info', 'ok', 'warn', 'warn', 'err'];
const AC_PHASES = ['Idle', 'Load', 'Leak', 'Rebag', 'Press', 'Ramp1', 'Hold', 'Ramp2', 'Dwell', 'Cool', 'Vent', 'Unload'];

function wingSkin(len = 5, w = 1.8) {
  const s = new THREE.Shape(); s.moveTo(-len / 2, -w / 2); s.lineTo(len / 2, -w / 2 + 0.5); s.lineTo(len / 2, w / 2 - 0.2); s.lineTo(-len / 2, w / 2); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.38, metalness: 0.25 }));
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 10));
  add(E.walkway(M, -20.5, -0.8, 20.5, 1.6));

  /* ---- cleanroom ---- */
  const crFloor = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.35, metalness: 0.05 });
  add(E.mesh(new THREE.BoxGeometry(17, 0.04, 10), crFloor, { cast: false }), -11.5, 0.02, -7.6);
  add(E.mesh(new THREE.BoxGeometry(17, 3.2, 0.05), M.glass), -11.5, 1.6, -2.6);
  add(E.mesh(new THREE.BoxGeometry(0.05, 3.2, 10), M.glass), -3, 1.6, -7.6);
  for (const x of [-20, -15, -10, -5]) { add(E.mesh(new THREE.BoxGeometry(0.08, 3.2, 0.08), M.alu), x, 1.6, -2.6); }
  const afp = add(E2.gantry(M, { len: 9, w: 3.6, h: 3.4, paint: new THREE.MeshStandardMaterial({ color: 0xe8eaec, roughness: 0.4 }) }), -15, 0, -8.6);
  const afpSkin = add(wingSkin(5, 1.8), -15, 0.87, -8.6);
  const afpLamp = add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 3.6 }), -19.8, 0, -10.6);
  const table = add(E.mesh(new THREE.BoxGeometry(4.4, 0.9, 2.2), M.steelDark), -7.2, 0.45, -8.4);
  const laySkin = add(wingSkin(3.6, 1.5), -7.2, 0.92, -8.4);
  const laser = new THREE.MeshBasicMaterial({ color: 0x40ff70, transparent: true, opacity: 0.0 });
  const beam = add(E.mesh(new THREE.ConeGeometry(1.4, 2.6, 4, 1, true), laser, { cast: false }), -7.2, 2.25, -8.4);
  add(E.mesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), M.cabinet), -7.2, 3.6, -8.4);
  add(E2.worker(M), -7.2, 0, -6.8, Math.PI); add(E2.worker(M), -8.6, 0, -6.9, Math.PI * 0.9);

  /* ---- autoclaves ---- */
  const acs = [1, 2].map(n => add(E2.autoclave(M, { r: n === 1 ? 1.8 : 1.4, len: n === 1 ? 8 : 6 }), 6 + (n - 1) * 0.6, 0, -10.6 + (n - 1) * 5.0));
  const acCart = add(E.mesh(new THREE.BoxGeometry(2.4, 0.6, 1.6), M.galv), 12.8, 0.3, -10.6);
  const n2 = add(E.vessel(M, { r: 0.9, h: 5, legH: 0.5, mat: M.galv, insulated: true }), 17.6, 0, -11.2);
  P([[16.7, 1.4, -11.2], [10.6, 1.4, -11.2], [10.6, 2.3, -10.6]], { r: 0.06, flowColor: 0xdfe8ef });
  const air = add(E2.compressor(M), 17.4, 0, -6.6, -Math.PI / 2);
  const chw = add(E2.chiller(M), 17.0, 0, -2.6, -Math.PI / 2);

  /* ---- machining ---- */
  const cncs = [1, 2].map(n => { const g = add(E2.gantry(M, { len: 6, w: 3.0, h: 3.0, paint: M.paintBlue }), -14.6 + (n - 1) * 8, 0, 5.6); stage.pickable(g, `cnc${n}`); add(wingSkin(3.2, 1.2), -14.6 + (n - 1) * 8, 0.87, 5.6); return g; });
  const cncLamp = cncs.map(g => add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 3.2 }), g.position.x - 3.4, 0, 4.0));
  /* dust extraction */
  add(E.vessel(M, { r: 0.6, h: 2.2, legH: 1.2, mat: M.galv, bottom: 'cone' }), -19, 0, 9.4);

  /* ---- quality ---- */
  const ut = add(E2.gantry(M, { len: 5, w: 2.6, h: 2.8, paint: M.paintGreen }), 1.4, 0, 5.6);
  add(E.mesh(new THREE.BoxGeometry(3.6, 0.1, 1.6), M.water ?? M.glass), 1.4, 0.88, 5.6);
  const utLamp = add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 3.0 }), -1.4, 0, 4.2);
  const cmm = add(E2.gantry(M, { len: 4.2, w: 2.6, h: 2.6, paint: new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.5 }), head: 'cmm' }), 8.6, 0, 5.6);
  const cmmLamp = add(E.stackLight(M, { h: 0.5, r: 0.07, pole: 2.8 }), 6.2, 0, 4.2);

  /* ---- assembly jigs ---- */
  const jigs = [1, 2].map(n => {
    const x = -12 + (n - 1) * 8, z = 11.2, g = new THREE.Group();
    for (const dx of [-2.4, 2.4]) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.3, 3, 0.3), M.yellow), dx, 1.5, 0)); }
    g.add(E.at(E.mesh(new THREE.BoxGeometry(5.1, 0.3, 0.3), M.yellow), 0, 3.1, 0));
    g.add(E.at(E.mesh(new THREE.BoxGeometry(5.1, 0.3, 0.6), M.yellow), 0, 0.15, 0));
    const skin = wingSkin(4.4, 2.4); skin.material = new THREE.MeshStandardMaterial({ color: 0xb9c3a2, roughness: 0.45, metalness: 0.5 }); skin.rotation.x = Math.PI / 2; g.add(E.at(skin, 0, 1.6, 0.05));
    add(g, x, 0, z); add(E2.worker(M), x - 1, 0, z + 1.2, Math.PI); add(E2.worker(M), x + 1.4, 0, z + 1.3, Math.PI * 1.1);
    return g;
  });
  const srv = add(E2.serverRack(M, { h: 2.1 }), 17.6, 0, 6.6, -Math.PI / 2);
  const board = add(E2.andonBoard(M, { w: 3.2, h: 1.1 }), 12.6, 0, 11.8);

  const t = {
    lay1: tag([-15, 4.8, -8.6]), lay2: tag([-7.2, 4.1, -8.4]),
    ac: acs.map(a => tag([a.position.x, 4.4, a.position.z])),
    cnc: cncs.map(g => tag([g.position.x, 4.2, 5.6])), ut: tag([1.4, 4.0, 5.6]), cmm: tag([8.6, 3.8, 5.6]),
    jig: jigs.map(g => tag([g.position.x, 4.0, 11.2])), util: tag([17.6, 5.8, -11.2]), trace: tag([12.6, 5.2, 11.8]), cr: tag([-11.5, 4.0, -3])
  };

  let sweep = { lay1: 0, cnc: [0, 0], ut: 0, cmm: 0 };
  k.onFrame((dt, tm) => {
    if (sweep.lay1) { afp.userData.setPos(0.5 + 0.45 * Math.sin(tm * 0.35), Math.sin(tm * 1.7) * 0.7); }
    sweep.cnc.forEach((on, i) => { if (on) { cncs[i].userData.setPos(0.5 + 0.4 * Math.sin(tm * 0.8 + i), Math.sin(tm * 1.9 + i) * 0.6); } });
    if (sweep.ut) { ut.userData.setPos(0.5 + 0.45 * Math.sin(tm * 0.5), Math.sin(tm * 3.2) * 0.8); }
    if (sweep.cmm) { cmm.userData.setPos(0.5 + 0.4 * Math.sin(tm * 0.6), Math.cos(tm * 0.9) * 0.6); }
  });

  function update(s) {
    const n = id => s.num(id), tx = id => s.tag(id), on = s.powered && s.running;
    const st = p => { const c = n(p + 'State'); return { c, tone: TONE[c] ?? '', name: tx(p + 'StateText') || NAME[c] || '' }; };
    /* layup */
    const l1 = st('LAY1_'), l2 = st('LAY2_');
    sweep.lay1 = on && l1.c === 2; afpLamp.userData.set(s.powered ? { [l1.tone === 'err' ? 'red' : l1.tone === 'warn' ? 'amber' : l1.tone === 'ok' ? 'green' : 'blue']: 'on' } : {});
    afpSkin.scale.set(1, 0.5 + clamp(n('LAY1_PlyCount') / Math.max(1, n('LAY1_PlyTotal'))) * 3, 1);
    setTag(t.lay1, head('AFP cell', tx('LAY1_PhaseText') || l1.name, l1.tone) + row('Plies', `${f(n('LAY1_PlyCount'), 0)} / ${f(n('LAY1_PlyTotal'), 0)}`) + row('Rate', `${f(n('LAY1_LayupRate'), 1)} kg/h · ${f(n('LAY1_TowsActive'), 0)} tows`) + row('Head', `${f(n('LAY1_HeadTemp'), 0)} °C`), l1.tone === 'err' ? 'err' : '');
    laser.opacity = on && l2.c === 2 ? 0.12 : 0;
    laySkin.scale.set(1, 0.5 + clamp(n('LAY2_PlyCount') / Math.max(1, n('LAY2_PlyTotal'))) * 3, 1);
    setTag(t.lay2, head('Hand layup', tx('LAY2_PhaseText') || l2.name, l2.tone) + row('Plies', `${f(n('LAY2_PlyCount'), 0)} / ${f(n('LAY2_PlyTotal'), 0)}`) + row('Debulk', `${f(n('LAY2_DebulkVacuum'), 0)} mbar`), l2.tone === 'err' ? 'err' : '');
    t.cr.set(head('Cleanroom', `ISO 8`, n('CR_DiffPressure') > 0 ? 'ok' : 'warn') + row('Temp · RH', `${f(n('CR_Temp'), 1)} °C · ${f(n('CR_RH'), 0)} %`) + row('Particles ≥0.5 µm', f(n('CR_Particles05'), 0)) + row('Prepreg out-time', `${f(n('PREPREG_OutTimeH'), 0)} / ${f(n('PREPREG_OutLifeLimitH'), 0)} h`));
    /* autoclaves */
    acs.forEach((a, i) => {
      const p = `AC${i + 1}_`, x = st(p), dev = n(p + 'CureDeviation') > 0;
      a.userData.setHeat(on ? clamp((n(p + 'AirTemp') - 30) / 160) : 0);
      setTag(t.ac[i], head(`Autoclave ${i + 1}`, AC_PHASES[n(p + 'Phase')] || x.name, dev ? 'warn' : x.tone) + row('Air', `${f(n(p + 'AirTemp'), 0)} / ${f(n(p + 'AirTempSP'), 0)} °C`) + row('Pressure', `${f(n(p + 'Pressure'), 1)} / ${f(n(p + 'PressureSP'), 1)} bar`) + row('Load', String(tx(p + 'LoadId') || '—')) + (dev ? row('Deviation', String(tx(p + 'DeviationText') || 'yes')) : ''), dev ? 'warn' : x.tone === 'err' ? 'err' : '');
    });
    t.util.set(head('Utilities', '', 'ok') + row('N₂ tank', `${f(n('UTIL_N2TankLevel'), 0)} % · ${f(n('UTIL_N2SupplyPressure'), 1)} bar`) + row('Air header', `${f(n('UTIL_AirHeaderPressure'), 1)} bar`) + row('Chilled water', `${f(n('UTIL_ChilledWaterTemp'), 1)} °C`));
    chw.userData.setRun(s.powered);
    /* routers */
    cncs.forEach((g, i) => {
      const p = `CNC${i + 1}_`, x = st(p);
      sweep.cnc[i] = on && x.c === 2;
      cncLamp[i].userData.set(s.powered ? { [x.tone === 'err' ? 'red' : x.tone === 'warn' ? 'amber' : x.tone === 'ok' ? 'green' : 'blue']: 'on' } : {});
      setTag(t.cnc[i], head(`Router ${i + 1}`, tx(p + 'ProgramStateText') || x.name, x.tone) + row('Program', String(tx(p + 'ActiveProgram') || '—')) + row('Spindle', `${f(n(p + 'SpindleSpeed'), 0)} rpm · ${f(n(p + 'SpindleLoad'), 0)} %`) + row('Feed', `${f(n(p + 'FeedOverride'), 0)} %`) + row('Holes', `${f(n(p + 'HolesDrilled'), 0)} / ${f(n(p + 'HolesTotal'), 0)}`), x.tone === 'err' ? 'err' : '');
    });
    /* NDT and CMM */
    const u = st('UT1_'), c = st('CMM1_');
    sweep.ut = on && u.c === 2; sweep.cmm = on && c.c === 2;
    utLamp.userData.set(s.powered ? { [u.tone === 'err' ? 'red' : u.tone === 'ok' ? 'green' : u.tone === 'warn' ? 'amber' : 'blue']: 'on' } : {});
    cmmLamp.userData.set(s.powered ? { [c.tone === 'err' ? 'red' : c.tone === 'ok' ? 'green' : c.tone === 'warn' ? 'amber' : 'blue']: 'on' } : {});
    setTag(t.ut, head('UT squirter', tx('UT1_PhaseText') || u.name, u.tone) + row('Scan', `${f(n('UT1_ScanProgress'), 0)} %`) + row('Indications', f(n('UT1_Indications'), 0)) + row('Last result', String(tx('UT1_ResultText') || '—')), u.tone === 'err' ? 'err' : '');
    setTag(t.cmm, head('CMM', tx('CMM1_PhaseText') || c.name, c.tone) + row('Features', `${f(n('CMM1_FeaturesMeasured'), 0)} / ${f(n('CMM1_FeaturesTotal'), 0)}`) + row('KC Cpk', f(n('CMM1_KCCpk'), 2)) + row('Out of tolerance', f(n('CMM1_OOTCount'), 0)), c.tone === 'err' ? 'err' : '');
    /* jigs */
    jigs.forEach((g, i) => { const p = `JIG${i + 1}_`, x = st(p); setTag(t.jig[i], head(`Jig ${i + 1}`, tx(p + 'JigStatusText') || x.name, x.tone) + row('Fasteners', `${f(n(p + 'FastenersInstalled'), 0)} / ${f(n(p + 'FastenersTotal'), 0)}`) + row('Last torque', `${f(n(p + 'LastTorque'), 1)} N·m`), x.tone === 'err' ? 'err' : ''); });
    /* traceability */
    const hold = n('TRACE_MRBHold') > 0;
    board.userData.setColor(hold ? 0xffb020 : n('SITE_ActiveAlarmCount') > 0 ? 0xff3020 : 0x22e060);
    setTag(t.trace, head('Work order', String(tx('TRACE_WorkOrder') || '—'), hold ? 'warn' : 'ok') + row('Part', `${tx('TRACE_PartNumber') || '—'}`) + row('WIP · shipped', `${f(n('TRACE_WIPCount'), 0)} · ${f(n('TRACE_ShippedCount'), 0)}`) + row('FPY · open NCRs', `${f(n('TRACE_FPY'), 1)} % · ${f(n('TRACE_NCROpen'), 0)}`), hold ? 'warn' : '');
    srv.userData.setLoad(s.powered ? 0.4 : 0); srv.userData.setAlarm(false);
  }
  return { update, pick: { cnc1: 'CNC1_FeedOverride', cnc2: 'CNC2_FeedOverride' } };
}
