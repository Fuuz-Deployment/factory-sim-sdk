/*
 * The robot cell (modbus-fanuc-robot) as a 3D cell, bound to the same tags as views/RobotView.jsx: a six-axis robot
 * on its riser whose joints follow Pos_J1..J3, an infeed conveyor and fixture table, the safety fence with its light
 * curtain, the controller cabinet and the tower light. Tap the robot for the general override.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [13, 10];
const D2R = Math.PI / 180;

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  add(E.walkway(M, -6, 2.6, 6, 4.6));
  add(E.mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), M.steelDark), 0, 0.25, -1.2);
  const robot = add(E2.robotArm(M, { scale: 1.4 }), 0, 0.5, -1.2);
  stage.pickable(robot, 'robot');
  const table = add(E.mesh(new THREE.BoxGeometry(1.4, 0.85, 1.0), M.steelDark), 2.2, 0.42, -1.2);
  add(E.mesh(new THREE.BoxGeometry(0.6, 0.2, 0.4), M.alu), 2.2, 0.95, -1.2);
  const line = productLine(k, M, { x0: -4.6, x1: -1.4, z: -1.2, item: 'block', y: 0.85, stations: [] });
  /* fence: posts and mesh panels on three sides, light curtain on the front opening */
  const fence = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6, metalness: 0.3 });
  const meshM = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8, transparent: true, opacity: 0.35 });
  const panel = (x, z, len, rotY) => { const g = new THREE.Group(); g.add(E.mesh(new THREE.BoxGeometry(len, 2.0, 0.03), meshM, { cast: false })); g.add(E.at(E.mesh(new THREE.BoxGeometry(len, 0.06, 0.06), fence), 0, 1.0, 0)); g.add(E.at(E.mesh(new THREE.BoxGeometry(len, 0.06, 0.06), fence), 0, -1.0, 0)); add(g, x, 1.1, z, rotY); };
  panel(0, -4.0, 7.2, 0); panel(-3.6, -1.4, 5.2, Math.PI / 2); panel(3.6, -1.4, 5.2, Math.PI / 2);
  for (const [x, z] of [[-3.6, -4], [3.6, -4], [-3.6, 1.2], [3.6, 1.2], [-1.0, 1.2], [1.0, 1.2]]) { add(E.mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), fence), x, 1.1, z); }
  panel(-2.3, 1.2, 2.6, 0); panel(2.3, 1.2, 2.6, 0);
  const curtain = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.0 });
  add(E.mesh(new THREE.BoxGeometry(2.0, 1.8, 0.01), curtain, { cast: false }), 0, 1.0, 1.2);
  const cab = add(E.cabinet(M, { w: 0.9, h: 1.6, d: 0.6 }), 4.8, 0, -2.4, -Math.PI / 2);
  const tower = add(E.stackLight(M, { h: 0.6, r: 0.08, pole: 2.2 }), 3.6, 0, 1.2);
  add(E2.worker(M), 1.8, 0, 2.2, Math.PI);
  const tg = tag([0, 3.6, -1.2]), tc = tag([4.8, 2.4, -2.4]);
  const target = [0, 0, 0];
  k.onFrame(dt => {
    const e = 1 - Math.exp(-dt * 4);
    robot.userData.cur = robot.userData.cur || [0, 0, 0];
    const c = robot.userData.cur; for (let i = 0; i < 3; i++) { c[i] += (target[i] - c[i]) * e; }
    robot.userData.pose(c[0], c[1], c[2]);
  });

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id);
    const j = [1, 2, 3].map(i => n('Pos_J' + i) * D2R);
    target[0] = j[0]; target[1] = -j[1]; target[2] = j[2] + j[1];
    const status = ['Aborted', 'Paused', 'Running'][n('Prg_Status')] || String(s.state);
    const faulted = b('UO_FAULT') || /fault/i.test(s.state), run = s.powered && s.running && n('Prg_Status') === 2;
    const tn = faulted ? 'err' : run ? 'ok' : n('Prg_Status') === 1 ? 'warn' : '';
    line.setRun(run, 0.25);
    tower.userData.set(s.stack);
    lamp(cab, tn);
    curtain.opacity = faulted ? 0.18 : run ? 0.06 : 0;
    curtain.color.set(faulted ? 0xff3020 : 0x30ff60);
    setTag(tg, head(s.device.name || 'Robot', status, tn) + row('Program', `${s.tag('Prg_Name') || '—'} · line ${f(n('Prg_Line'), 0)}`) + row('Override', `${f(n('Override'), 0)} %`) + row('J1 · J2 · J3', `${f(n('Pos_J1'), 0)}° · ${f(n('Pos_J2'), 0)}° · ${f(n('Pos_J3'), 0)}°`), faulted ? 'err' : '');
    setTag(tc, head('Controller', b('UO_BUSY') ? 'Busy' : 'Ready', faulted ? 'err' : 'ok') + row('Alarm', String(s.tag('Alm_Active') || 'none')) + row('Teach pendant', b('UO_TPENBL') ? 'enabled' : 'off'), faulted ? 'err' : '');
  }
  return { update, pick: { robot: 'Override' } };
}
