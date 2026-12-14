/*
 * The MQTT factory (mqtt-factory) as a 3D floor, bound to the same device metrics as views/MqttFactoryView.jsx.
 * Devices are found from the tags' address.device / address.metric and fill fixed places on the floor:
 *   injection molding machines (up to 4)   clamp strokes at the live cycle time, barrel bands glow with zone 1
 *   assembly cells (up to 3)               belt, nutrunner robot and parts at CurMachSpeed; tap for MachSpeed
 *   AGVs (up to 4)                         driven at Position X / Y / Theta on the lane at the front
 *   compressor and energy meter            tap the compressor for its pressure setpoint
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head, textTone } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [40, 28];

function devices(state) {
  const map = new Map();
  for (const t of state?.tags || []) {
    const d = t.address?.device, m = t.address?.metric;
    if (!d || !m) { continue; }
    if (!map.has(d)) { map.set(d, {}); }
    map.get(d)[m] = t;
  }
  const kind = m => m['MachineStatus/Running'] ? 'imm' : m['Screw/Torque'] || m.MachSpeed ? 'asm' : m['Position/X'] ? 'agv'
    : m.DischargePressure ? 'cmp' : m['Voltage/L1N'] || m['Power/ActiveTotal'] ? 'em' : 'other';
  const out = { imm: [], asm: [], agv: [], cmp: [], em: [], other: [] };
  for (const [id, m] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) { out[kind(m)].push({ id, m }); }
  return out;
}
const val = (d, metric) => d?.m[metric]?.value;
const num = (d, metric) => { const v = val(d, metric); return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : Number(v) || 0; };
const bool = (d, metric) => { const v = val(d, metric); return v === true || v === 1 || v === 'true'; };

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 8));
  add(E.walkway(M, -19, -1.6, 19, 1.2)); add(E.walkway(M, -19, 6.4, 19, 12.8, 0.12, M.yellow));

  /* ---- molding hall ---- */
  const imms = [0, 1, 2, 3].map(i => {
    const x = -13 + (i % 2) * 10, z = -10.4 + Math.floor(i / 2) * 5.6;
    const m = add(E2.moldingMachine(M), x, 0, z);
    const dryer = add(E.hopper(M, { r: 0.35, h: 0.9, legH: 0.05 }), x + 1.6, 2.6, z);
    const bin = add(E.mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), M.paintBlue), x - 1.7, 0.35, z + 1.4);
    return { m, x, z, parts: [dryer, bin] };
  });
  /* chiller and material conveying pipe over the molding hall */
  P([[-19, 4.6, -12], [6, 4.6, -12]], { r: 0.06 });
  imms.forEach(o => P([[o.x + 1.6, 4.6, -12], [o.x + 1.6, 4.6, o.z], [o.x + 1.6, 3.1, o.z]], { r: 0.04 }));

  /* ---- assembly cells ---- */
  const cells = [0, 1, 2].map(i => {
    const z = -10 + i * 3.4;
    const line = productLine(k, M, { x0: 9.2, x1: 18.6, z, item: 'case', stations: [{ x: 11.6, w: 1.6, d: 1.4, h: 2.0 }, { x: 16.2, w: 1.6, d: 1.4, h: 2.0 }] });
    const robot = add(E2.robotArm(M, { scale: 0.7 }), 13.9, 0.9, z - 0.8, Math.PI / 2);
    add(E.mesh(new THREE.BoxGeometry(1.2, 0.9, 0.8), M.steelDark), 13.9, 0.45, z - 0.8);
    const vis = new THREE.MeshStandardMaterial({ color: 0x0a2a14, emissive: 0x22e060, emissiveIntensity: 0 });
    add(E.mesh(new THREE.BoxGeometry(0.25, 0.12, 0.25), vis), 15.2, 1.9, z);
    add(E.mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), M.alu), 15.2, 1.4, z - 0.35);
    line.stations.forEach(s => stage.pickable(s, `asm${i}`));
    return { line, robot, vis, z, ph: i };
  });

  /* ---- utilities ---- */
  const cmp = add(E2.compressor(M), 5.2, 0, 3.8, Math.PI);
  const rcv = add(E.vessel(M, { r: 0.45, h: 1.8, legH: 0.3 }), 7.2, 0, 3.6);
  stage.pickable(cmp, 'cmp');
  const em = add(E2.utilityCabinet(M, { w: 1.6, h: 2.1, d: 0.5, color: 0xd6d8d4 }), -2.6, 0, 3.8, Math.PI);
  const gw = add(E.cabinet(M), -6.2, 0, 3.8, Math.PI);
  P([[6.6, 0.4, 3.8], [6.6, 3.6, 3.8], [6.6, 3.6, -1.8], [17, 3.6, -1.8]], { r: 0.05, flowColor: 0xdfe8ef });

  /* ---- AGV lane at the front ---- */
  const dock = add(E.mesh(new THREE.BoxGeometry(0.5, 1.2, 1.4), M.steelDark), -18.6, 0.6, 9.6);
  const agvs = [0, 1, 2, 3].map(i => add(E2.amr(M, { kind: i % 2 ? 'cart' : 'tugger', color: 0x2a2f36 }), -14 + i * 6, 0, 9));
  add(E2.racking(M, { bays: 3, levels: 3 }), -14.6, 0, 3.4);

  const t = {
    imm: imms.map(o => tag([o.x, 3.2, o.z])), asm: cells.map(c => tag([18.6, 2.6, c.z])),
    cmp: tag([6.2, 2.8, 3.8]), em: tag([-2.6, 2.6, 3.8]), agv: agvs.map(a => tag([0, 1.6, 0])), gw: tag([-6.2, 2.6, 3.8])
  };
  /* AGV tags ride their vehicle */
  k.onFrame(() => { agvs.forEach((a, i) => t.agv[i].pos?.set?.(a.position.x, 1.6, a.position.z)); });

  const pick = {};
  const target = agvs.map(a => ({ x: a.position.x, z: a.position.z, th: 0 }));
  k.onFrame((dt, time) => {
    agvs.forEach((a, i) => { const g = target[i]; const e = 1 - Math.exp(-dt * 3); a.position.x += (g.x - a.position.x) * e; a.position.z += (g.z - a.position.z) * e; a.rotation.y += (g.th - a.rotation.y) * e; });
    cells.forEach(c => { if (c.run) { c.robot.userData.pose(Math.sin(time * 2.4 + c.ph) * 0.6, -0.4 + Math.sin(time * 4.8 + c.ph) * 0.15, 1.0); } });
  });

  function update(s, state) {
    const dv = devices(state), live = s.powered && s.running;
    imms.forEach((o, i) => {
      const d = dv.imm[i];
      o.m.visible = !!d; o.parts.forEach(p => { p.visible = !!d; }); t.imm[i].hidden = !(d);
      if (!d) { return; }
      const run = live && bool(d, 'MachineStatus/Running'), alarm = bool(d, 'MachineStatus/Alarm');
      const ct = Math.max(4, num(d, 'Cycle/CycleTime') || 30), zt = num(d, 'InjectionUnit_1/TemperatureZone_1/Actual');
      o.m.userData.setCycle(ct, run); o.m.userData.setHeat(clamp((zt - 60) / 220));
      o.m.userData.setScreen(alarm ? 0xd83a2a : run ? 0x39d87a : 0x39b8e8);
      lamp(o.m, alarm ? 'err' : run ? 'ok' : '');
      setTag(t.imm[i], head(d.id, alarm ? 'Alarm' : run ? 'Running' : String(val(d, 'MachineStatus/MachineMode') ?? 'Stopped'), alarm ? 'err' : run ? 'ok' : '') + row('Cycle', `${f(ct, 1)} s`) + row('Barrel zone 1', `${f(zt, 0)} °C`) + row('Shots', String(val(d, 'Machine/MachineCycleCounter') ?? '—')), alarm ? 'err' : '');
    });
    cells.forEach((c, i) => {
      const d = dv.asm[i];
      c.line.conv.visible = !!d; c.line.stations.forEach(x => { x.visible = !!d; }); c.line.items.forEach(x => { x.visible = !!d; }); c.robot.visible = !!d;
      t.asm[i].hidden = !(d);
      if (!d) { delete pick[`asm${i}`]; return; }
      const run = live && bool(d, 'Running'), st = String(val(d, 'State') ?? ''), blocked = bool(d, 'Blocked');
      c.run = run; c.line.setRun(run && !blocked, clamp(num(d, 'CurMachSpeed') / 120, 0.1, 1) * 0.6);
      c.vis.emissive.set(bool(d, 'Vision/Pass') ? 0x22e060 : 0xff3020); c.vis.emissiveIntensity = run ? 1.4 : 0;
      const tn = blocked ? 'warn' : textTone(st);
      c.line.stations.forEach(x => lamp(x, tn === 'info' ? '' : tn));
      if (d.m.MachSpeed) { pick[`asm${i}`] = d.m.MachSpeed.id; }
      setTag(t.asm[i], head(d.id, blocked ? 'Blocked' : st || (run ? 'Running' : 'Stopped'), tn) + row('Speed', `${f(num(d, 'CurMachSpeed'), 0)} / ${f(num(d, 'MachSpeed'), 0)} /min`) + row('OK · NG', `${val(d, 'ProdProcessedCount') ?? '—'} · ${val(d, 'ProdDefectiveCount') ?? '—'}`) + row('Torque', `${f(num(d, 'Screw/Torque'), 2)} N·m`), tn === 'err' ? 'err' : tn === 'warn' ? 'warn' : '');
    });
    /* AGVs: lane X 0..60 m → scene x, Y → z */
    const ag = dv.agv;
    const pts = ag.map(a => [num(a, 'Position/X'), num(a, 'Position/Y')]);
    const maxX = Math.max(60, ...pts.map(p => p[0] + 2)), minY = Math.min(-2, ...pts.map(p => p[1] - 2)), maxY = Math.max(12, ...pts.map(p => p[1] + 2));
    agvs.forEach((a, i) => {
      const d = ag[i]; a.visible = !!d; t.agv[i].hidden = !(d);
      if (!d) { return; }
      target[i].x = -18 + (pts[i][0] / maxX) * 34; target[i].z = 7.2 + ((maxY - pts[i][1]) / (maxY - minY)) * 5.2; target[i].th = num(d, 'Position/Theta');
      const err = num(d, 'Error/Code'), paused = bool(d, 'Paused'), charging = bool(d, 'Battery/Charging'), driving = live && bool(d, 'Driving');
      a.userData.setStatus(err ? 0xff3020 : paused ? 0xffb020 : charging ? 0x3a8aff : driving ? 0x22e060 : 0x8a9096);
      a.userData.setLoad(bool(d, 'Loaded'));
      t.agv[i].pos?.set?.(a.position.x, 1.6, a.position.z);
      setTag(t.agv[i], head(d.id, err ? `Error ${err}` : paused ? 'Paused' : charging ? 'Charging' : driving ? 'Driving' : 'Stopped', err ? 'err' : paused ? 'warn' : driving ? 'ok' : 'info') + row('Battery', `${f(num(d, 'Battery/Charge'), 0)} %`) + row('Order', String(val(d, 'OrderId') || '—')), err ? 'err' : '');
    });
    const c = dv.cmp[0];
    if (c) {
      const run = live && bool(c, 'Running'), p = num(c, 'DischargePressure');
      pick.cmp = c.m.Setpoint?.id;
      setTag(t.cmp, head(c.id, run ? (bool(c, 'Loaded') ? 'Loaded' : 'Unloaded') : 'Stopped', run ? 'ok' : '') + row('Pressure', `${f(p, 2)} / ${f(num(c, 'Setpoint'), 2)} bar`) + row('Power', `${f(num(c, 'Power'), 1)} kW`));
    }
    t.cmp.hidden = !(c);
    const m = dv.em[0];
    em.userData.setScreen(live ? 0x39d87a : 0x39b8e8);
    if (m) { t.em.set(head(m.id, 'Energy meter', 'ok') + row('Power', `${f(num(m, 'Power/ActiveTotal'), 1)} kW`) + row('PF', f(num(m, 'PowerFactor/Total'), 2))); }
    t.em.hidden = !(m);
    const pubs = (state?.clients || []).length;
    t.gw.set(head('Edge gateway', `${pubs} session${pubs === 1 ? '' : 's'}`, pubs ? 'ok' : ''));
    lamp(gw, pubs ? 'ok' : '');
  }
  return { update, pick };
}
