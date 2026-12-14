/*
 * The CNC machine (mtconnect-cnc) as a 3D cell, bound to the same MTConnect data items as views/CncView.jsx: the
 * machining center (or a lathe for lathe presets) with the table and head following the live axis positions and
 * the spindle at its speed, the chip conveyor, tool cabinet, the blanks cart and the operator. Tag names differ per
 * preset, so each value is found by pattern. Tap the machine for its feed override.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, f, row, head, textTone } from '../kit.js';

export const SIZE = [13, 9];

function pick(tags, res, writable = false) {
  for (const re of res) { const t = tags.find(x => re.test(x.id) && (!writable || x.writable)); if (t) { return t; } }
  return null;
}
function cncTags(state) {
  const t = state?.tags || [];
  const v = x => x?.value;
  const axis = a => {
    const arr = pick(t, [/^xyzact$/i]);
    if (arr && Array.isArray(arr.value)) { return +arr.value['XYZ'.indexOf(a)] || 0; }
    return +v(pick(t, [new RegExp(`^(DMG)?${a}act$`, 'i'), new RegExp(`^${a}pos`, 'i')])) || 0;
  };
  const travels = String(v(pick(t, [/^travels$/i])) || '');
  const trav = a => +(travels.match(new RegExp(`${a}\\s+(\\d+)`)) || [])[1] || ({ X: 600, Y: 400, Z: 500 })[a];
  return {
    feedOvr: pick(t, [/^fdovrd$/i, /^Fovr$/i, /feed.*overr/i], true),
    x: axis('X'), y: axis('Y'), z: axis('Z'), trav,
    sspeed: +v(pick(t, [/^sspeed$/i, /^S1speed$/i, /C\d*speed$/i])) || 0,
    feed: +v(pick(t, [/^mfdrate$/i, /path_feedrate/i])) || 0,
    program: v(pick(t, [/^ncprog$/i, /^program$/i, /^DMGprogram1$/i])) || '—',
    exec: v(pick(t, [/^execution$/i, /^DMGexecution1$/i, /^rstat$/i])) || '',
    parts: v(pick(t, [/^m30c1$/i, /^part_count$/i, /part_count1$/i])),
    tool: v(pick(t, [/^toolid$/i, /^toolidlathe$/i, /^tool_id$/i, /toolnumber1$/i]))
  };
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  add(E.walkway(M, -6, 1.6, 6, 4.2));
  const vmc = add(E2.vmc(M), -0.6, 0, -1.4);
  const lathe = add(E2.vmc(M, { lathe: true }), -0.6, 0, -1.4); lathe.visible = false;
  stage.pickable(vmc, 'cnc'); stage.pickable(lathe, 'cnc');
  /* chip conveyor and bin */
  add(E.mesh(new THREE.BoxGeometry(0.5, 0.5, 2.2), M.steelDark), 1.1, 0.25, -1.4);
  add(E.mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8), M.paintBlue), 1.8, 0.35, -0.2);
  /* coolant tank, tool cabinet, blanks cart, workbench */
  add(E.mesh(new THREE.BoxGeometry(1.2, 0.6, 0.6), M.steelDark), -2.6, 0.3, -2.4);
  add(E.cabinet(M, { w: 1.0, h: 1.8, d: 0.6 }), -4.6, 0, -3.4);
  const cart = add(E2.workbench(M, { w: 1.2, d: 0.7 }), -3.6, 0, 0.6);
  for (let i = 0; i < 6; i++) { add(E.mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), M.alu), -3.95 + (i % 3) * 0.32, 0.99, 0.45 + Math.floor(i / 3) * 0.3); }
  add(E2.workbench(M, { w: 1.8, d: 0.8 }), 3.8, 0, -3.4);
  const op = add(E2.worker(M), 1.0, 0, 0.6, Math.PI * 1.1);
  const tg = tag([-0.6, 3.4, -1.4]);
  let lastLathe = null;
  const pickMap = {};

  function update(s, state) {
    const c = cncTags(state);
    const id = s.device.identity || {};
    const isLathe = /lathe/i.test(`${id.machineType || ''} ${id.model || ''} ${s.device.preset || ''}`) || /^X Z$/.test(String(s.tag('active_axes') || ''));
    if (isLathe !== lastLathe) { vmc.visible = !isLathe; lathe.visible = isLathe; lastLathe = isLathe; }
    const m = isLathe ? lathe : vmc;
    const active = /active|run|start/i.test(String(c.exec)) && s.powered && s.running;
    const n = (v, a) => (v / Math.max(1, c.trav(a)));
    m.userData.setAxes(n(c.x, 'X') * 1.2 - (isLathe ? 0 : 0.6), n(c.y, 'Y') * 0.6 - 0.3, -n(c.z, 'Z') * 0.5 + 0.2);
    m.userData.setSpindle(active ? c.sspeed : 0);
    const alarm = s.active.length > 0, tn = alarm ? 'err' : active ? 'ok' : textTone(c.exec);
    m.userData.setScreen(alarm ? 0xd83a2a : active ? 0x39d87a : 0x2aa8d8);
    lamp(m, tn === 'info' ? '' : tn);
    if (c.feedOvr) { pickMap.cnc = c.feedOvr.id; }
    setTag(tg, head(s.device.name || 'CNC', String(c.exec || s.state || ''), tn) + row('Program', String(c.program)) + row('Spindle', `${f(c.sspeed, 0)} rpm`) + row('Feed', `${f(c.feed, 0)} mm/min · ${c.feedOvr ? f(c.feedOvr.value, 0) : '—'} %`) + row('Tool · parts', `T${c.tool ?? '—'} · ${c.parts ?? '—'}`), alarm ? 'err' : '');
  }
  return { update, pick: pickMap };
}
