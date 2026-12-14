/*
 * The Omron flow-wrapper cell (omron-nx) as a 3D cell, bound to the same tags as views/OmronView.jsx: the film reel
 * (its diameter follows FW_RollDiameter), the infeed chain with products, the forming box and the rotary sealing
 * jaws (glowing with the heater output), the outfeed and the checkweigher with its reject bin, the controller
 * cabinet and the tower light. Tap the wrapper for the pack rate, the jaws for the jaw temperature.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [18, 11];

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  add(E.walkway(M, -8.5, 2.2, 8.5, 4.6));
  const Z = -0.6;
  const line = productLine(k, M, { x0: -7.6, x1: 6.8, z: Z, item: 'pack', stations: [{ x: -1.0, w: 2.6, d: 1.6, h: 2.0, starts: false }, { x: 3.4, build: E2.checkweigher }] });
  const [wrapper, cw] = line.stations;
  stage.pickable(wrapper, 'wrapper');
  /* film reel on its spindle behind the wrapper */
  const reel = new THREE.Group();
  const film = E.mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 40), new THREE.MeshPhysicalMaterial({ color: 0xd9e6ee, roughness: 0.15, metalness: 0.3, clearcoat: 1 })); film.rotation.x = Math.PI / 2; reel.add(film);
  const core = E.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.56, 16), M.cardboard); core.rotation.x = Math.PI / 2; reel.add(core);
  add(reel, -1.2, 2.5, Z - 0.9);
  /* rotary jaws */
  const jawHeat = new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.8, roughness: 0.3, emissive: 0xff4a10, emissiveIntensity: 0 });
  const jaws = [1.05, 0.75].map(y => { const j = E.mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), jawHeat); const g = new THREE.Group(); g.add(j); j.position.y = 0.12; add(g, 0.2, y + 0.3, Z); return g; });
  stage.pickable(jaws[0], 'jaws'); stage.pickable(jaws[1], 'jaws');
  const rej = add(E.mesh(new THREE.BoxGeometry(0.6, 0.5, 0.5), M.paintRed), 3.4, 0.25, Z + 1.0);
  const cab = add(E.cabinet(M, { w: 1.2, h: 2.0 }), -5.6, 0, -3.6);
  const tower = add(E.stackLight(M, { h: 0.6, r: 0.08, pole: 2.4 }), 0.8, 0, Z - 1.2);
  add(E2.worker(M), -3.0, 0, 1.2, Math.PI);
  const tw = tag([-1.0, 3.2, Z]), tc = tag([3.4, 2.2, Z]), tk = tag([-5.6, 2.6, -3.6]);
  let rate = 0;
  k.onFrame(dt => { jaws[0].rotation.z += dt * rate; jaws[1].rotation.z -= dt * rate; reel.rotation.z -= dt * rate * 0.4; });

  function update(s) {
    const n = id => s.num(id), b = id => s.bool(id);
    const run = s.powered && s.running && b('Sts_Running'), fault = b('Sts_Faulted');
    rate = run ? clamp(n('FW_PackRate') / 60, 0.5, 4) * 2 : 0;
    line.setRun(run && !b('Sts_Blocked') && !b('Sts_Starved'), clamp(n('FW_PackRate') / 120, 0.1, 1) * 0.5);
    const d = clamp(n('FW_RollDiameter') / 400, 0.2, 1.2); film.scale.set(d, 1, d);
    jawHeat.emissiveIntensity = clamp((n('FW_JawTempTop') - 60) / 160) * 1.4;
    const tn = fault ? 'err' : b('Sts_Blocked') || b('Sts_Starved') || b('Sts_FilmLow') ? 'warn' : run ? 'ok' : '';
    lamp(wrapper, tn); tower.userData.set(s.stack); lamp(cab, fault ? 'err' : s.powered ? 'ok' : '');
    rej.material = n('CW_RejectOver') + n('CW_RejectUnder') > 0 && b('Cfg_RejectEnable') ? M.paintRed : M.paintBlue;
    setTag(tw, head('Flow wrapper', fault ? String(s.tag('FW_AlarmText') || 'Fault') : b('Sts_Splice') ? 'Splice' : b('Sts_FilmLow') ? 'Film low' : run ? 'Running' : 'Stopped', tn) + row('Rate', `${f(n('FW_PackRate'), 0)} / ${f(n('SP_PackRate'), 0)} ppm`) + row('Jaws', `${f(n('FW_JawTempTop'), 0)} / ${f(n('SP_JawTemp'), 0)} °C`) + row('Film roll', `${f(n('FW_RollDiameter'), 0)} mm`) + row('Product', `${s.tag('FW_ProductName') || '—'} · ${s.tag('FW_BatchNo') || ''}`), fault ? 'err' : tn === 'warn' ? 'warn' : '');
    setTag(tc, head('Checkweigher', `${f(n('CW_LastWeight'), 1)} g`, 'ok') + row('Window', `${f(n('CW_LowLimit'), 1)}–${f(n('CW_HighLimit'), 1)} g`) + row('Over · under', `${f(n('CW_RejectOver'), 0)} · ${f(n('CW_RejectUnder'), 0)}`));
    setTag(tk, head('NX controller', s.powered ? 'Run' : 'Off', s.powered ? 'ok' : '') + row('OEE', `${f(n('FW_OEE'), 1)} %`) + row('Good / total', `${f(n('FW_GoodCount'), 0)} / ${f(n('FW_TotalCount'), 0)}`));
  }
  return { update, pick: { wrapper: 'SP_PackRate', jaws: 'SP_JawTemp' } };
}
