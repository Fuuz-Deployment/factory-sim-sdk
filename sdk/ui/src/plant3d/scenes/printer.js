/*
 * The ZPL label printer (zpl-printer) as a 3D cell: a shipping station where the printer sits on its stand by the
 * carton conveyor, bound to the same tags as views/PrinterView.jsx. A label feeds out of the slot on every new
 * label, the cartons move while it prints, and the printer's lamp shows paused, paper / ribbon out, head open or
 * offline.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [14, 10];

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  add(E.walkway(M, -6.5, 1.8, 6.5, 4.0));
  const line = productLine(k, M, { x0: -6, x1: 6, z: -1.2, item: 'case', y: 0.8, stations: [] });
  /* printer on its stand */
  add(E2.workbench(M, { w: 1.2, d: 0.7 }), 0, 0, 0.2);
  const pr = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.5, metalness: 0.3 });
  pr.add(E.at(E.mesh(new THREE.BoxGeometry(0.5, 0.36, 0.42), body), 0, 0.18, 0));
  pr.add(E.at(E.mesh(new THREE.BoxGeometry(0.02, 0.24, 0.3), M.glass), 0.26, 0.2, -0.02));
  const roll = E.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 20), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 })); roll.rotation.x = Math.PI / 2; roll.position.set(0.12, 0.22, -0.05); pr.add(roll);
  const scr = new THREE.MeshStandardMaterial({ color: 0x0a0f12, emissive: 0x39b8e8, emissiveIntensity: 1 });
  pr.add(E.at(E.mesh(new THREE.PlaneGeometry(0.12, 0.05), scr), -0.12, 0.26, 0.211));
  const led = new THREE.MeshStandardMaterial({ color: 0x0a1a10, emissive: 0x22e060, emissiveIntensity: 1.5 });
  pr.add(E.at(E.mesh(new THREE.SphereGeometry(0.015, 8, 6), led), 0.02, 0.26, 0.212));
  const label = E.mesh(new THREE.BoxGeometry(0.1, 0.004, 0.15), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), { cast: false });
  label.position.set(-0.26, 0.08, 0); pr.add(label);
  pr.scale.setScalar(2.2);
  add(pr, 0, 0.95, 0.2, Math.PI / 2);
  const pc = add(E2.workbench(M, { w: 1.4, d: 0.7 }), -2.6, 0, 1.0);
  add(E2.worker(M), -0.6, 0, 1.2, Math.PI * 0.8);
  const tg = tag([0, 2.4, 0.2]);
  let lastId = null, out = 0;
  k.onFrame(dt => { out = Math.max(0, out - dt * 0.6); label.scale.x = 1 + (1 - out) * 1.6; label.position.x = -0.26 - (1 - out) * 0.08; label.visible = out > 0.02 || lastId !== null; });

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id);
    const id = n('LastLabelId');
    if (lastId !== null && id !== lastId) { out = 1; }
    lastId = id;
    const err = b('PaperOut') || b('RibbonOut') || b('HeadOpen'), paused = b('Paused'), off = b('Offline') || !s.powered;
    led.emissive.set(err ? 0xff2a1f : paused ? 0xffb020 : 0x22e060); led.emissiveIntensity = off ? 0 : 1.5;
    scr.emissiveIntensity = s.powered ? 1 : 0;
    line.setRun(s.powered && s.running && !err && !paused && n('QueueLength') > 0, 0.3);
    const st = err ? (b('PaperOut') ? 'Paper out' : b('RibbonOut') ? 'Ribbon out' : 'Head open') : off ? 'Offline' : paused ? 'Paused' : String(s.tag('Status') || 'Ready');
    setTag(tg, head('Label printer', st, err ? 'err' : paused || off ? 'warn' : 'ok') + row('Labels · formats', `${f(n('LabelsPrinted'), 0)} · ${f(n('FormatsPrinted'), 0)}`) + row('Queue', f(n('QueueLength'), 0)) + row('Last from', String(s.tag('LastClient') || '—')), err ? 'err' : paused ? 'warn' : '');
  }
  return { update, pick: {} };
}
