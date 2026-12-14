/*
 * The bottling line (i3x-packaging) as a 3D floor, bound to the same tags as views/I3xView.jsx: preform hopper,
 * rotary filler, capper, fill-height inspector, labeler, case packer and robot palletizer with its stretch wrapper,
 * plus the edge server, the compressed air and the line's andon board. Bottles move at the line rate and stop
 * with the machine that holds them. Tap the filler for its speed setpoint.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [32, 18];
const MACH = [['Filler', ['FILLER_VALVE_FAULT']], ['Capper', ['CAPPER_JAM']], ['Inspector', []], ['Labeler', ['LABEL_SPLICE']], ['CasePacker', []], ['Palletizer', ['PALLETIZER_BLOCKED']]];
const NAMES = { Filler: 'Filler', Capper: 'Capper', Inspector: 'Inspector', Labeler: 'Labeler', CasePacker: 'Case packer', Palletizer: 'Palletizer' };

function machine(s, key, alarmIds) {
  const st = String(s.tag(`${key}State`) || '');
  const speed = Math.max(0, s.num(`${key}Speed`));
  const fault = s.active.some(a => alarmIds.includes(a.id)) || /fault|jam|error|abort/i.test(st);
  const drive = s.tag(`${key}DriveRunning`);
  const running = /run|execute/i.test(st);
  const run = s.powered && s.running && (drive === undefined ? running : !!drive) && speed >= 1;
  const tone = fault ? 'err' : running ? 'ok' : /stop|idle|off|complete/i.test(st) ? '' : 'warn';
  return { st, speed, run, fault, tone };
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 8));
  add(E.walkway(M, -15.5, 1.6, 15.5, 4.6));

  const Z = -0.6;
  const line = productLine(k, M, {
    x0: -13, x1: 9.6, z: Z, item: 'bottle', stations: [
      { x: -10.4, w: 2.6, d: 2.2, h: 2.4, starts: true }, { x: -6.6, w: 1.6, d: 1.4, adds: 'cap' },
      { x: -3.6, build: E2.metalDetector }, { x: -0.4, w: 1.8, d: 1.5, adds: 'label' },
      { x: 4.0, w: 3.0, d: 2.0, h: 2.3, consumes: true }
    ]
  });
  const [filler, capper, insp, labeler, packer] = line.stations;
  stage.pickable(filler, 'filler');
  /* rotary filler carousel visible through the guard */
  const carousel = new THREE.Group();
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const v = E.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), M.steel); v.position.set(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75); carousel.add(v); }
  carousel.add(E.mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 40), M.steel));
  add(carousel, -10.4, 1.6, Z);
  const bowl = add(E.vessel(M, { r: 0.5, h: 0.7, legH: 0, liquid: 0x9ad0f0 }), -10.4, 2.5, Z);
  /* preform hopper and unscrambler before the filler */
  add(E.hopper(M, { r: 0.9, h: 1.3, legH: 1.6 }), -14, 0, Z - 2.4);
  add(E.conveyor(M, -14, -11.8, { y: 1.4, w: 0.3 }), 0, 0, Z - 2.4);
  /* case conveyor to the palletizer */
  const cases = productLine(k, M, { x0: 5.6, x1: 10.8, z: Z, item: 'case', y: 0.7, stations: [] });
  const pal = add(E2.palletizer(M), 12.4, 0, Z - 0.4);
  const load = add(E.palletLoad(M, { layers: 0 }), 12.2, 0, Z + 1.4);
  /* stretch wrapper */
  const wrapRing = new THREE.Group();
  wrapRing.add(E.mesh(new THREE.TorusGeometry(1.2, 0.05, 8, 40).rotateX(Math.PI / 2), M.yellow));
  wrapRing.add(E.at(E.mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.2, transparent: true, opacity: 0.8 })), 1.2, 0, 0));
  add(wrapRing, 12.2, 1.2, Z + 5.2);
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) { add(E.mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), M.yellow), 12.2 + x, 1.3, Z + 5.2 + z); }
  const wrapped = add(E.palletLoad(M, { layers: 5 }), 12.2, 0, Z + 5.2);

  /* ---- support: edge server, air, andon ---- */
  const edge = add(E.cabinet(M, { w: 1.0, h: 2.0 }), -12, 0, -6.6);
  const srv = add(E2.serverRack(M, { h: 1.2 }), -10.2, 0, -6.6, Math.PI / 2);
  const air = add(E2.compressor(M), -5.6, 0, -6.6);
  const rcv = add(E.vessel(M, { r: 0.45, h: 1.7, legH: 0.3, mat: M.paintGreen }), -3.2, 0, -6.6);
  P([[-3.2, 2.4, -6.6], [-3.2, 3.6, -6.6], [-3.2, 3.6, -3.2], [8, 3.6, -3.2]], { r: 0.05, flowColor: 0xdfe8ef });
  const andon = add(E2.andonBoard(M, { w: 3.6, h: 1.1 }), 1.2, 0, -5.6);
  const tower = add(E.stackLight(M, { h: 0.8, r: 0.1, pole: 3.0 }), 7.2, 0, -2.6);
  add(E2.worker(M), -8.6, 0, 1.8, Math.PI); add(E2.worker(M), 2.2, 0, 2.2, Math.PI * 0.8);

  const t = {
    m: [filler, capper, insp, labeler, packer, pal].map((o, i) => tag([o.position.x, i === 5 ? 3.6 : 2.9, Z])),
    line: tag([1.2, 4.9, -5.6]), edge: tag([-11.2, 2.6, -6.6]), air: tag([-4.6, 2.6, -6.6])
  };

  let palRun = false, wrapOn = false, carSpin = 0;
  k.onFrame((dt, tm) => {
    carousel.rotation.y += dt * carSpin;
    if (palRun) { pal.userData.robot.userData.pose(Math.sin(tm * 1.4) * 1.3, -0.35 + Math.sin(tm * 2.8) * 0.15, -0.6); }
    if (wrapOn) { wrapRing.rotation.y += dt * 2.4; wrapRing.position.y = 1.2 + Math.sin(tm * 0.6) * 0.6; }
  });

  function update(s, state) {
    const ms = MACH.map(([key, al]) => machine(s, key, al));
    const objs = [filler, capper, insp, labeler, packer, pal];
    const rate = s.num('LineActualRate');
    const v = clamp(rate / 600, 0.15, 1) * 0.5;
    line.setRun(ms.slice(0, 5).every(m => m.run), v);
    cases.setRun(ms[4].run, 0.25);
    carSpin = ms[0].run ? 0.6 + v * 2 : 0;
    palRun = ms[5].run; wrapOn = ms[5].run;
    load.userData.setLayers?.(Math.round(clamp(s.num('PalletizerLayer'), 0, 6)));
    bowl.userData.setLevel?.(clamp(s.num('FillerBowlLevel') / 100));
    insp.userData.setAlarm(ms[2].fault);
    objs.forEach((o, i) => lamp(o, ms[i].tone));
    const extra = [
      row('Fill', `${f(s.num('FillerFillVolume'), 1)} mL · ${f(s.num('FillerSpeedSP'), 0)} SP`),
      row('Torque', `${f(s.num('CapperTorque'), 2)} N·m`) + (s.bool('CapperChuteLow') ? row('Cap chute', 'low') : ''),
      row('Fill height', `${f(s.num('InspectorFillHeight'), 1)} mm · ${f(s.num('InspectorReject'), 0)} rej`),
      row('Roll', `${f(s.num('LabelerRollRemaining'), 0)} % · glue ${f(s.num('LabelerGlueTemp'), 0)} °C`),
      row('Cases', `${f(s.num('CasePackerCases'), 0)} · ${f(s.num('CasePackerRate'), 1)} /min`),
      row('Layer · pallets', `${f(s.num('PalletizerLayer'), 0)} · ${f(s.num('PalletizerPallets'), 0)}`)
    ];
    MACH.forEach(([key], i) => setTag(t.m[i], head(NAMES[key], ms[i].st, ms[i].tone) + row('Speed', `${f(ms[i].speed, 0)} /min`) + extra[i], ms[i].fault ? 'err' : ms[i].tone === 'warn' ? 'warn' : ''));
    const st = String(s.tag('LineState') || ''), lt = /run|exec/i.test(st) ? 'ok' : /fault|abort/i.test(st) ? 'err' : /held|starv|block|susp/i.test(st) ? 'warn' : '';
    andon.userData.setColor({ ok: 0x22e060, warn: 0xffb020, err: 0xff3020 }[lt] ?? 0x3a8aff);
    tower.userData.set(s.stack);
    setTag(t.line, head('Line', st, lt) + row('SKU · order', `${s.tag('LineSku') || '—'} · ${s.tag('LineOrder') || '—'}`) + row('Rate', `${f(rate, 0)} / ${f(s.num('LinePlannedRate'), 0)} bpm`) + row('OEE', `${f(s.num('LineOee'), 1)} %`) + row('Good / total', `${f(s.num('LineGood'), 0)} / ${f(s.num('LineTotal'), 0)}`), lt === 'err' ? 'err' : '');
    edge.userData.lamp?.userData.set(s.powered ? { green: 'on' } : {});
    srv.userData.setLoad(s.running ? 0.45 : 0.1);
    t.edge.set(head('Edge server', 'i3X API', s.powered ? 'ok' : '') + row('API clients', String((state?.clients || []).length)));
    t.air.set(head('Compressed air', '', s.num('AirPressure') > 5 ? 'ok' : 'warn') + row('Header', `${f(s.num('AirPressure'), 2)} bar`) + row('Flow', `${f(s.num('AirFlow'), 0)} L/min`));
  }
  return { update, pick: { filler: 'FillerSpeedSP' } };
}
