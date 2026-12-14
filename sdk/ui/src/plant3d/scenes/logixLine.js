/*
 * The ControlLogix packaging line (enip-logix) as a 3D floor, bound to the same tags as views/LogixView.jsx: four
 * conveyor sections (CV0..CV3, each with its photo-eye and jam switch) and the machines on them driven by motors
 * M0..M7, the 1756 control cabinet and the line beacon. Each machine lamp follows its motor's run and fault bits;
 * bottles stop on a jam. Tap the line for its speed setpoint.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [30, 16];

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 7));
  add(E.walkway(M, -14.5, 2.0, 14.5, 4.6));
  const Z = -0.6;
  const line = productLine(k, M, {
    x0: -13, x1: 12.6, z: Z, item: 'bottle', stations: [
      { x: -9.6, w: 2.4, d: 2.0, h: 2.3, starts: true }, { x: -5.4, w: 1.6, d: 1.4, adds: 'cap' },
      { x: -1.6, w: 1.8, d: 1.4, adds: 'label' }, { x: 2.0, build: E2.checkweigher },
      { x: 6.0, w: 2.8, d: 2.0, h: 2.3, consumes: true }
    ]
  });
  const machines = line.stations;
  const sections = [-11, -4.5, 1.5, 8.5];
  const eyes = sections.map(x => { const m = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0xffa21a, emissiveIntensity: 0 }); add(E.mesh(new THREE.BoxGeometry(0.08, 0.12, 0.08), m), x, 1.05, Z + 0.35); return m; });
  const lineHit = add(E.mesh(new THREE.BoxGeometry(25.6, 0.3, 0.8), new THREE.MeshBasicMaterial({ visible: false })), -0.2, 0.95, Z);
  stage.pickable(lineHit, 'line');
  const pal = add(E2.palletizer(M), 10.6, 0, Z - 0.2);
  const cab = add(E.cabinet(M, { w: 2.2, h: 2.1, d: 0.6 }), -6, 0, -6.4);
  const beacon = add(E.stackLight(M, { h: 0.6, r: 0.08 }), -5.2, 2.1, -6.4);
  const air = add(E2.compressor(M), 9.6, 0, -6.0);
  add(E2.worker(M), -1.6, 0, 1.6, Math.PI); add(E2.worker(M), 6.2, 0, 1.8, Math.PI);
  const tm = machines.map(m => tag([m.position.x, 2.9, Z])), tl = tag([-6, 3.2, -6.4]);
  let palRun = false;
  k.onFrame((dt, tm2) => { if (palRun) { pal.userData.robot.userData.pose(Math.sin(tm2 * 1.4) * 1.3, -0.35 + Math.sin(tm2 * 2.8) * 0.15, -0.6); } });

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id), on = s.powered;
    const jam = [0, 1, 2, 3].some(i => b(`CV${i}_Jam`));
    const run = on && s.running && b('Line_Running');
    line.setRun(run && !jam, clamp(n('Line_Speed') / 200, 0.1, 1) * 0.5);
    palRun = run;
    eyes.forEach((m, i) => { m.emissiveIntensity = b(`CV${i}_PhotoEye`) ? 2 : 0; m.emissive.set(b(`CV${i}_Jam`) ? 0xff2a1f : 0xffa21a); if (b(`CV${i}_Jam`)) { m.emissiveIntensity = 2; } });
    /* motors to machines: the first five drive the machines on the line */
    machines.forEach((m, i) => {
      const run2 = on && b(`M${i}_Run`), fault = b(`M${i}_Fault`), tn = fault ? 'err' : run2 ? 'ok' : '';
      lamp(m, tn);
      setTag(tm[i], head(String(s.tag(`M${i}_Name`) || `Motor ${i}`), fault ? 'Fault' : run2 ? 'Running' : 'Stopped', tn) + row('Speed', `${f(n(`M${i}_Speed`), 0)} %`) + row('Current', `${f(n(`M${i}_Amps`), 1)} A · ${f(n(`M${i}_Temp`), 0)} °C`), fault ? 'err' : '');
    });
    const faulted = b('Line_Faulted');
    beacon.userData.set(on ? (faulted ? { red: 'blink' } : run ? { green: 'on' } : jam ? { amber: 'on' } : { blue: 'on' }) : {});
    lamp(cab, faulted ? 'err' : on ? 'ok' : '');
    setTag(tl, head('ControlLogix', String(s.tag('Line_StateText') || ''), faulted ? 'err' : run ? 'ok' : jam ? 'warn' : '') + row('Recipe', String(s.tag('Recipe_Name') || '—')) + row('Speed', `${f(n('Line_Speed'), 0)} / ${f(n('Line_SpeedSP'), 0)} bpm`) + row('Good · reject', `${f(n('Line_GoodCount'), 0)} · ${f(n('Line_RejectCount'), 0)}`) + row('OEE', `${f(n('Line_OEE'), 1)} %`), faulted ? 'err' : jam ? 'warn' : '');
  }
  return { update, pick: { line: 'Line_SpeedSP' } };
}
