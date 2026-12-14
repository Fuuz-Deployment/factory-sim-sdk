/*
 * The S7 filling line (s7-siemens) as a 3D floor, bound to the same tags as views/S7View.jsx: jacketed mix tank
 * with agitator (Motor 1), product pump (Motor 4), infeed conveyor (2), rotary filler (3), capper (5), labeller (6),
 * checkweigher, outfeed conveyor (7) and case packer (8), the PLC cabinet and the line beacon. Each machine's
 * lamp follows its motor's run and fault bits. Tap the tank, filler or line for their setpoints.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [28, 16];
const MOTORS = { 1: 'Agitator', 2: 'Infeed conveyor', 3: 'Filler', 4: 'Product pump', 5: 'Capper', 6: 'Labeller', 7: 'Outfeed conveyor', 8: 'Case packer' };
const JAR = 0xe9d8a6;

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 7));
  add(E.walkway(M, -13.5, 1.8, 13.5, 4.4));

  const tank = add(E.vessel(M, { r: 1.1, h: 2.4, legH: 0.9, liquid: JAR, agitator: true, jacket: true }), -10.6, 0, -3.4);
  stage.pickable(tank, 'tank');
  const pump = add(E.pump(M), -8.2, 0, -1.6);
  const pTank = P([[-10.6, 0.5, -2.3], [-10.6, 0.3, -1.6], [-8.8, 0.3, -1.6]], { r: 0.06, flowColor: JAR });
  const pFill = P([[-7.6, 0.3, -1.6], [-6.2, 0.3, -1.6], [-6.2, 3.0, -1.6], [-4.8, 3.0, -0.4], [-4.8, 2.5, -0.4]], { r: 0.05, flowColor: JAR });

  const Z = -0.4;
  const line = productLine(k, M, {
    x0: -8.2, x1: 9.4, z: Z, item: 'bottle', stations: [
      { x: -4.8, w: 2.4, d: 2.0, h: 2.3, starts: true }, { x: -1.2, w: 1.6, d: 1.4, adds: 'cap' },
      { x: 1.8, w: 1.8, d: 1.4, adds: 'label' }, { x: 4.6, build: E2.checkweigher },
      { x: 8.0, w: 2.8, d: 2.0, h: 2.3, consumes: true }
    ]
  });
  const [filler, capper, labeller, cw, packer] = line.stations;
  stage.pickable(filler, 'filler');
  const carousel = new THREE.Group();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const v = E.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 8), M.steel); v.position.set(Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65); carousel.add(v); }
  carousel.add(E.mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 40), M.steel));
  add(carousel, -4.8, 1.55, Z);
  const cases = productLine(k, M, { x0: 9.6, x1: 12.6, z: Z, item: 'case', y: 0.6, stations: [] });
  add(E.palletLoad(M, { layers: 3 }), 12.4, 0, Z + 2.6);

  /* control cabinet with the PLC rack, beacon on top */
  const cab = add(E.cabinet(M, { w: 1.8, h: 2.1, d: 0.6 }), -1.2, 0, -6.6);
  const beacon = add(E.stackLight(M, { h: 0.6, r: 0.08 }), -0.6, 2.1, -6.6);
  const hmiPanel = add(E2.utilityCabinet(M, { w: 0.7, h: 1.6, d: 0.3, color: 0x3a3f45 }), 2.4, 0, -6.6);
  add(E.mesh(new THREE.BoxGeometry(0.12, 0.12, 6), M.galv), -1.2, 3.0, -3.6);
  const air = add(E2.compressor(M), 9.4, 0, -6.2);
  add(E2.worker(M), 1.8, 0, 1.6, Math.PI); add(E2.worker(M), -9.2, 0, -0.6, Math.PI * 0.7);

  const t = {
    tank: tag([-10.6, 4.3, -3.4]), pump: tag([-8.6, 1.1, -0.9]), filler: tag([-4.8, 3.0, Z]), capper: tag([-1.2, 2.6, Z]),
    labeller: tag([1.8, 2.6, Z]), cw: tag([4.6, 2.0, Z]), packer: tag([8.0, 3.0, Z]), plc: tag([-1.2, 3.2, -6.6]), air: tag([9.4, 2.4, -6.2])
  };

  let spin = 0;
  k.onFrame(dt => { carousel.rotation.y += dt * spin; });

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id), on = s.powered;
    const mot = i => ({ run: on && b(`M${i}_Run`), fault: b(`M${i}_Fault`), speed: n(`M${i}_Speed`) });
    const m = [null, 1, 2, 3, 4, 5, 6, 7, 8].map(i => i && mot(i));
    const mt = x => (x.fault ? 'err' : x.run ? 'ok' : '');
    const speed = n('Speed');
    line.setRun(m[2].run && !b('Blocked'), clamp(speed / 120, 0.1, 1) * 0.5);
    cases.setRun(m[8].run, 0.25);
    spin = m[3].run ? 1 + clamp(speed / 120) * 2 : 0;
    tank.userData.setLevel(clamp(n('TankLevel') / 100)); tank.userData.setRun?.(m[1].run); tank.userData.setJacket?.(n('TankTemp') < n('TempSetpoint') - 1);
    pump.userData.setRun(m[4].run); pump.userData.setAlarm?.(m[4].fault);
    pTank.userData.setFlow(m[4].run); pFill.userData.setFlow(m[4].run);
    [[filler, 3], [capper, 5], [labeller, 6], [packer, 8]].forEach(([o, i]) => lamp(o, mt(m[i])));
    cw.userData.setBinFull(n('RejectCount') > 0 && b('Faulted'));
    const mrow = i => row(MOTORS[i], `${f(m[i].speed, 0)} % · ${f(n(`M${i}_Current`), 1)} A`);
    setTag(t.tank, head('Mix tank', `${f(n('TankLevel'), 0)} %`, mt(m[1])) + row('Temperature', `${f(n('TankTemp'), 1)} / ${f(n('TempSetpoint'), 1)} °C`) + mrow(1), m[1].fault ? 'err' : '');
    setTag(t.pump, head('Product pump', '', mt(m[4])) + row('Flow', `${f(n('Flow'), 1)} L/min`) + row('Pressure', `${f(n('Pressure'), 2)} bar`), m[4].fault ? 'err' : '');
    setTag(t.filler, head('Filler', m[3].fault ? 'Fault' : m[3].run ? 'Running' : 'Stopped', mt(m[3])) + row('Fill', `${f(n('FillTarget'), 0)} ± ${f(n('FillTolerance'), 1)} g`) + row('Speed', `${f(speed, 0)} / ${f(n('SpeedSP'), 0)} ppm`), m[3].fault ? 'err' : '');
    setTag(t.capper, head('Capper', '', mt(m[5])) + mrow(5), m[5].fault ? 'err' : '');
    setTag(t.labeller, head('Labeller', '', mt(m[6])) + mrow(6), m[6].fault ? 'err' : '');
    setTag(t.cw, head('Checkweigher', '', on ? 'ok' : '') + row('Good · reject', `${f(n('GoodCount'), 0)} · ${f(n('RejectCount'), 0)}`));
    setTag(t.packer, head('Case packer', '', mt(m[8])) + mrow(8), m[8].fault ? 'err' : '');
    const faulted = b('Faulted');
    beacon.userData.set(on ? { red: b('BeaconRed') ? 'blink' : undefined, amber: b('BeaconAmber') ? 'on' : undefined, green: b('BeaconGreen') ? 'on' : undefined } : {});
    lamp(cab, faulted ? 'err' : b('Running') ? 'ok' : '');
    hmiPanel.userData.setScreen(on ? 0x39b8e8 : 0x000000);
    setTag(t.plc, head(String(s.tag('LineName') || 'PLC'), faulted ? 'Faulted' : b('Running') ? 'Run' : b('Starved') ? 'Starved' : 'Stop', faulted ? 'err' : b('Running') ? 'ok' : b('Starved') ? 'warn' : '') + row('Recipe', `${s.tag('RecipeName') || '—'} · batch ${s.tag('BatchId') || '—'}`) + row('OEE', `${f(n('OEE'), 1)} %`) + row('Mode', b('AutoMode') ? 'Auto' : 'Manual') + row('Scan', `${f(n('ScanTime'), 1)} ms`), faulted ? 'err' : '');
    t.air.set(head('Air', b('LowAirSwitch') ? 'Low' : '', b('LowAirSwitch') ? 'warn' : 'ok') + row('Pressure', `${f(n('AirPressure'), 2)} bar`));
  }
  return { update, pick: { tank: 'TempSetpoint', filler: 'FillTarget' } };
}
