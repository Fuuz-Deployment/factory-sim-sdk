/*
 * The tightening station (openprotocol-torque) as a 3D cell, bound to the same tags as views/TorqueView.jsx: a car
 * on its skillet at the wheel-mounting station, the nutrunner hanging from its balancer at the hub (it spins on each
 * rundown and its ring flashes OK green or NOK red), and the tightening controller. Tap the nutrunner for the torque
 * target, the controller for the batch size.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, f, row, head } from '../kit.js';

export const SIZE = [16, 11];

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  add(E.walkway(M, -6, 1.8, 6, 4.0));
  add(E.mesh(new THREE.BoxGeometry(12, 0.15, 2.6), M.steelDark), 0, 0.075, -1.6);
  const car = E2.carBody(M, { color: 0x1f4f8f }); E2.wheelSet(M, car); add(car, -0.8, 0.15, -1.6);
  /* balancer rail and the nutrunner at the front-left hub */
  add(E.mesh(new THREE.BoxGeometry(0.12, 3.2, 0.12), M.yellow), 1.6, 1.6, 0.6);
  add(E.mesh(new THREE.BoxGeometry(0.12, 0.12, 1.6), M.yellow), 1.6, 3.2, -0.2);
  const tool = new THREE.Group();
  tool.add(E.mesh(new THREE.BoxGeometry(0.12, 0.12, 0.42), new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5 })));
  tool.add(E.at(E.mesh(new THREE.BoxGeometry(0.09, 0.22, 0.09), M.rubber), 0, -0.15, 0.1));
  const socket = E.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), M.steel); socket.rotation.x = Math.PI / 2; socket.position.z = -0.27; tool.add(socket);
  const ringM = new THREE.MeshStandardMaterial({ color: 0x0a1a10, emissive: 0x22e060, emissiveIntensity: 0 });
  const ring = E.mesh(new THREE.TorusGeometry(0.07, 0.015, 8, 24), ringM); ring.position.z = 0.21; tool.add(ring);
  add(tool, 0.65, 0.5, -0.6);
  const cable = add(E.mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.7, 6), M.black), 0.65, 1.85, -0.6);
  stage.pickable(tool, 'tool');
  const ctrl = add(E2.utilityCabinet(M, { w: 0.8, h: 1.7, d: 0.4, color: 0x30353b }), 3.6, 0, 0.8, -Math.PI / 2);
  stage.pickable(ctrl, 'ctrl');
  const tower = add(E.stackLight(M, { h: 0.6, r: 0.08, pole: 2.4 }), 4.4, 0, -0.2);
  add(E2.workbench(M, { w: 1.6, d: 0.6 }), -3.8, 0, 0.9);
  add(E2.worker(M), 1.5, 0, 0.4, Math.PI * 1.3);
  const tg = tag([0.65, 2.0, -0.6]), tc = tag([3.6, 2.4, 0.8]);
  let lastId = null, flash = 0, spin = 0, ok = true;
  k.onFrame(dt => {
    if (spin > 0) { spin -= dt; socket.rotation.y += dt * 30; }
    flash = Math.max(0, flash - dt);
    ringM.emissive.set(ok ? 0x22e060 : 0xff3020); ringM.emissiveIntensity = flash > 0 ? 2.2 : 0.25;
  });

  function update(s) {
    const n = id => s.num(id);
    const id = n('TighteningId');
    ok = !/nok|not ok|fail/i.test(String(s.tag('TighteningStatus') || ''));
    if (lastId !== null && id !== lastId) { spin = 1.0; flash = 2.0; }
    lastId = id;
    const enabled = s.bool('ToolEnabled'), fault = /fault/i.test(s.state);
    tower.userData.set(s.stack);
    ctrl.userData.setScreen(fault ? 0xd83a2a : enabled ? 0x39d87a : 0x2aa8d8);
    const tn = fault ? 'err' : ok ? 'ok' : 'warn';
    setTag(tg, head('Nutrunner', String(s.tag('TighteningStatus') || (enabled ? 'Ready' : 'Disabled')), tn) + row('Torque', `${f(n('LastTorque'), 1)} N·m (${f(n('TorqueMin'), 0)}–${f(n('TorqueMax'), 0)})`) + row('Angle', `${f(n('LastAngle'), 0)}° (${f(n('AngleMin'), 0)}–${f(n('AngleMax'), 0)})`), !ok ? 'warn' : '');
    setTag(tc, head('Controller', `Pset ${f(n('Pset'), 0)} · job ${f(n('JobId'), 0)}`, fault ? 'err' : enabled ? 'ok' : '') + row('Batch', `${f(n('BatchCounter'), 0)} / ${f(n('BatchSize'), 0)} · ${s.tag('BatchStatus') || ''}`) + row('OK · NOK', `${f(n('OkCount'), 0)} · ${f(n('NokCount'), 0)}`) + row('VIN', String(s.tag('VIN') || '—')), fault ? 'err' : '');
  }
  return { update, pick: { tool: 'TorqueTarget', ctrl: 'BatchSize' } };
}
