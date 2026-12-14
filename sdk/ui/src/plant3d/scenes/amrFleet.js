/*
 * The distribution center (mqtt-amr-fleet) as a 3D floor, bound to the same tags as views/AmrFleetView.jsx: the
 * acme-columbus-dc site (120 x 64 m) with dock doors, eight blocks of pallet racking, pack-out, kitting, line-side
 * assembly, parking and the chargers, and every robot at its live X / Y. Robots face the way they last moved,
 * carry a load from PICKING until DROPPING, and their light ring takes the state's color.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, f, row, head } from '../kit.js';

export const SIZE = [124, 68];
const OX = 60, OY = 32;                    /* map origin → scene center */
const sx = X => X - OX, sz = Y => Y - OY;
const STATE_COLOR = { IDLE: 0x8a9096, MOVING: 0x22e060, WAITING: 0xffb020, PICKING: 0x3a8aff, DROPPING: 0x3a8aff, TO_CHARGER: 0x4fd1e8, CHARGING: 0xffd21a, PARKING: 0x8fa7c9, PAUSED: 0xffb020, OBSTACLE: 0xff7a1a, ESTOP: 0xff2a1f, LOST: 0xff4fb0, FAULT: 0xff2a1f };
const ALERT = /ESTOP|LOST|FAULT|OBSTACLE/;
const RACKS = [[14, 12], [34, 12], [54, 12], [74, 12], [14, 37], [34, 37], [54, 37], [74, 37]];
const CHARGERS = [[1, 20], [1, 26], [1, 38], [1, 44]];

function robots(state) {
  const map = new Map();
  for (const t of state?.tags || []) {
    const r = t.address?.robot, fl = t.address?.field;
    if (!r || !fl) { continue; }
    if (!map.has(r)) { map.set(r, { id: r, model: String(t.description || '').split(':')[0] }); }
    map.get(r)[fl] = t.value;
  }
  return [...map.values()].map(r => ({ ...r, kind: /^TUG|tug|VM-T/i.test(`${r.id} ${r.model}`) ? 'tugger' : /^CB|cart|CB-/i.test(`${r.id} ${r.model}`) ? 'cart' : 'pallet' }));
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 12));
  /* painted zones */
  const zone = (x, y, w, h, color) => add(E.mesh(new THREE.BoxGeometry(w, 0.02, h), new THREE.MeshStandardMaterial({ color, roughness: 0.8, transparent: true, opacity: 0.35 }), { cast: false }), sx(x + w / 2), 0.012, sz(y + h / 2));
  zone(12, 0, 34, 6, 0x3a8aff); zone(74, 0, 34, 6, 0x3a8aff); zone(0, 16, 5, 32, 0xffd21a);
  zone(14, 58, 22, 6, 0x22e060); zone(37, 58, 46, 6, 0x8fa7c9); zone(84, 58, 32, 6, 0xe0601a); zone(93, 11, 14, 18, 0x9a6ad8);
  /* travel lanes */
  for (const y of [8, 32, 56]) { add(E.walkway(M, sx(4), sz(y) - 1, sx(118), sz(y) + 1, 0.1, M.yellow)); }
  /* dock doors with staged pallets */
  for (const x of [20, 30, 40, 80, 90, 100]) {
    add(E.mesh(new THREE.BoxGeometry(3.2, 3.4, 0.1), M.steelDark), sx(x), 1.7, -D / 2 + 0.1);
    add(E.mesh(new THREE.BoxGeometry(2.6, 0.06, 2.8), M.yellow), sx(x), 0.04, -D / 2 + 1.6);
    for (const dx of [-0.7, 0.7]) { add(E.palletLoad(M, { layers: 3 }), sx(x) + dx, 0, sz(3.4)); }
  }
  /* racking: three double rows per block, 4 levels */
  for (const [x, y] of RACKS) { for (const dy of [1.2, 7.2, 13.6]) { add(E2.racking(M, { bays: 4, levels: 4, bayW: 3, levelH: 1.7 }), sx(x), 0, sz(y + dy)); } }
  /* chargers on the west wall */
  const chargers = CHARGERS.map(([x, y]) => add(E2.utilityCabinet(M, { w: 0.6, h: 1.4, d: 0.4, color: 0x2a2f36 }), sx(x) - 0.6, 0, sz(y), Math.PI / 2));
  /* pack-out stations and conveyor */
  add(E.conveyor(M, sx(95), sx(106), { y: 0.8 }), 0, 0, sz(20));
  for (const y of [13, 27]) { add(E2.workbench(M, { w: 3, d: 1 }), sx(100), 0, sz(y)); add(E2.worker(M), sx(100), 0, sz(y) + 1.2, Math.PI); }
  /* kitting flow racks and line-side benches */
  for (const x of [17, 23, 29, 34]) { add(E2.racking(M, { bays: 1, levels: 3, bayW: 2.4, depth: 1.0, levelH: 0.7 }), sx(x) - 1.2, 0, sz(62)); }
  for (const x of [88, 96, 104, 112]) { add(E2.workbench(M, { w: 3, d: 1 }), sx(x), 0, sz(62.4)); add(E2.worker(M), sx(x), 0, sz(61), 0); }
  /* fleet manager desk */
  const fm = add(E2.utilityCabinet(M, { w: 1.2, h: 1.8, d: 0.6, color: 0xd6d8d4 }), sx(112), 0, sz(40), -Math.PI / 2);

  const t = { fleet: tag([sx(112), 3.4, sz(40)]), chg: tag([sx(1), 3, sz(32)]) };
  const live = new Map();   /* id -> { obj, tag, x, z, deg, loaded, last } */

  k.onFrame(dt => {
    const e = 1 - Math.exp(-dt * 2.5);
    for (const r of live.values()) {
      const o = r.obj;
      o.position.x += (r.x - o.position.x) * e; o.position.z += (r.z - o.position.z) * e;
      let d = r.yaw - o.rotation.y; d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      o.rotation.y += d * e;
      r.tag.pos.set(o.position.x, 2.4, o.position.z);
    }
  });

  function update(s, state) {
    const fleet = robots(state);
    const seen = new Set();
    for (const r of fleet) {
      seen.add(r.id);
      let m = live.get(r.id);
      const x = sx(Number(r.X) || 0), z = sz(Number(r.Y) || 0);
      if (!m) {
        const obj = add(E2.amr(M, { kind: r.kind, color: r.kind === 'pallet' ? 0x2a2f36 : r.kind === 'cart' ? 0xe8eaec : 0x3a4048 }), x, 0, z);
        obj.scale.setScalar(1.6);
        m = { obj, tag: tag([x, 2.4, z]), x, z, yaw: 0, loaded: false, last: r.State };
        live.set(r.id, m);
      }
      const dx = x - m.x, dz = z - m.z;
      if (Math.hypot(dx, dz) > 0.05) { m.yaw = Math.atan2(-dz, dx); }
      m.x = x; m.z = z;
      if (r.State === 'PICKING') { m.loaded = true; }
      if (m.last === 'DROPPING' && r.State !== 'DROPPING') { m.loaded = false; }
      if (/CHARG|PARK|IDLE/.test(r.State)) { m.loaded = false; }
      m.last = r.State;
      m.obj.visible = true; m.tag.hidden = false;
      m.obj.userData.setStatus(STATE_COLOR[r.State] ?? 0x8a9096);
      m.obj.userData.setLoad(m.loaded);
      const alert = ALERT.test(r.State || ''), low = Number(r.Battery) < 20;
      setTag(m.tag, head(r.id, String(r.State || '').replace('_', ' ').toLowerCase(), alert ? 'err' : r.State === 'MOVING' ? 'ok' : /WAIT|PAUSE/.test(r.State) ? 'warn' : /CHARG/.test(r.State) ? 'info' : '') + row('Battery', `${f(r.Battery, 0)} %${r.Charging ? ' ⚡' : ''}`) + row('Mission', String(r.Mission || '—')) + row('Speed', `${f(r.Speed, 1)} m/s`), alert ? 'err' : low ? 'warn' : '');
    }
    for (const [id, m] of live) { if (!seen.has(id)) { m.obj.visible = false; m.tag.hidden = true; } }
    const kpi = id => s.num(`Fleet_${id}`);
    const chargerFault = s.active.some(a => a.id === 'CHARGER_FAULT');
    chargers.forEach(c => c.userData.setScreen(chargerFault ? 0xd83a2a : 0x39d87a));
    fm.userData.setScreen(s.powered ? 0x39b8e8 : 0);
    setTag(t.fleet, head('Fleet manager', `${fleet.length} robots`, s.powered ? 'ok' : '') + row('Missions / h', f(kpi('missionsPerHour'), 0)) + row('Active · queued', `${f(kpi('activeMissions'), 0)} · ${f(kpi('queueLength'), 0)}`) + row('Utilization', `${f(kpi('utilizationPct'), 0)} %`) + row('On time', `${f(kpi('onTimePct'), 0)} %`));
    setTag(t.chg, head('Chargers', chargerFault ? 'Fault' : `${f(kpi('charging'), 0)} charging`, chargerFault ? 'err' : 'info') + row('Average battery', `${f(kpi('avgBatteryPct'), 0)} %`), chargerFault ? 'err' : '');
  }
  return { update, pick: {} };
}
