/*
 * The energy sim (modbus-energy) as a 3D electrical room, bound to the same tags as views/EnergyView.jsx, by preset:
 *   switchboard   an LV switchboard lineup (incomer with its air circuit breaker, then one feeder cell per panel
 *                 meter, found from <p>Kw / <p>Pf / <p>Vll) fed by the transformer, with the comms gateway; each
 *                 meter display glows with its live load and the bus duct carries the total
 *   drive         the drive cabinet, the motor turning at DriveSpeed and the fan it drives
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [16, 10];
const CELLS = 7;

function meterList(state) {
  const tags = state?.tags || [];
  const by = new Map(tags.map(t => [t.id, t]));
  const out = [];
  for (const t of tags) {
    const m = /^(.+)Kw$/.exec(t.id);
    if (!m || !by.has(m[1] + 'Pf') || !by.has(m[1] + 'Vll')) { continue; }
    out.push({ p: m[1], unit: t.address?.unit, name: String(by.get(m[1] + 'Name')?.value || m[1]), max: t.range?.max || 0 });
  }
  return { list: out.sort((a, b) => (a.unit ?? 99) - (b.unit ?? 99)), by };
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 5));
  /* ---- switchboard group ---- */
  const sb = new THREE.Group(); add(sb, 0, 0, 0);
  const grey = new THREE.MeshStandardMaterial({ color: 0xc9ccc8, roughness: 0.55, metalness: 0.2 });
  const plinth = E.mesh(new THREE.BoxGeometry(1, 0.1, 1.2), M.black); sb.add(plinth);
  const cells = Array.from({ length: CELLS + 1 }, (_, i) => {
    const w = i === 0 ? 1.2 : 0.95, x = i === 0 ? -5.3 : -5.3 + 0.6 + i * 1.0 - 0.5;
    const g = new THREE.Group();
    g.add(E.at(E.mesh(new THREE.BoxGeometry(w, 2.3, 1.0), grey), 0, 1.25, 0));
    for (let r = 0; r < (i === 0 ? 1 : 2); r++) { g.add(E.at(E.mesh(new THREE.BoxGeometry(w * 0.7, i === 0 ? 0.6 : 0.35, 0.06), M.black), 0, i === 0 ? 1.0 : 0.7 + r * 0.6, 0.52)); }
    const scr = new THREE.MeshStandardMaterial({ color: 0x0a0f12, emissive: 0x39d87a, emissiveIntensity: 0 });
    g.add(E.at(E.mesh(new THREE.PlaneGeometry(0.22, 0.16), scr), 0, 1.95, 0.505));
    g.position.set(x, 0, -3.2); sb.add(g);
    return { g, scr, x };
  });
  const xfmr = new THREE.Group();
  xfmr.add(E.at(E.mesh(new THREE.BoxGeometry(1.8, 2.0, 1.4), new THREE.MeshStandardMaterial({ color: 0x8a9a8a, roughness: 0.6 })), 0, 1.0, 0));
  for (let i = 0; i < 6; i++) { xfmr.add(E.at(E.mesh(new THREE.BoxGeometry(0.06, 1.6, 1.5), M.steelDark), -0.75 + i * 0.3, 1.0, 0)); }
  xfmr.position.set(-8, 0, -3.2); sb.add(xfmr);
  const bus = E.mesh(new THREE.BoxGeometry(2.2, 0.25, 0.4), M.alu); bus.position.set(-6.6, 2.4, -3.2); sb.add(bus);
  const gwc = E2.utilityCabinet(M, { w: 0.6, h: 1.0, d: 0.3, color: 0xd6d8d4 }); gwc.position.set(2.6, 1.0, -4.7); sb.add(gwc);
  /* feeder cables up to the tray */
  sb.add(E.at(E.mesh(new THREE.BoxGeometry(CELLS * 1.0, 0.1, 0.6), M.galv), -1.6, 3.4, -3.2));
  /* ---- drive group ---- */
  const dv = new THREE.Group(); add(dv, 0, 0, 0);
  const dcab = E2.utilityCabinet(M, { w: 1.0, h: 2.1, d: 0.6, color: 0x2a2d31 }); dcab.position.set(-3, 0, -3.4); dv.add(dcab);
  const motor = E.motor(M); motor.scale.setScalar(2.2); motor.position.set(1.4, 0.0, -1); dv.add(motor);
  const fanHouse = E.mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.6, 32), M.galv); fanHouse.rotation.z = Math.PI / 2; fanHouse.position.set(3.6, 1.1, -1); dv.add(fanHouse);
  const blades = new THREE.Group(); for (let i = 0; i < 6; i++) { const bl = E.mesh(new THREE.BoxGeometry(0.04, 0.85, 0.22), M.steelDark); bl.rotation.x = i * Math.PI / 3; bl.position.y = 0; blades.add(bl); }
  blades.position.set(3.95, 1.1, -1); dv.add(blades);
  dv.add(E.at(E.mesh(new THREE.BoxGeometry(5.4, 0.25, 1.6), M.steelDark), 2.4, 0.12, -1));
  const cable = E.mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.4, 8), M.black); cable.rotation.z = Math.PI / 2; cable.position.set(-0.8, 0.1, -2.2); dv.add(cable);
  add(E2.worker(M), 1.0, 0, 2.2, Math.PI);

  const t = { main: tag([-5.3, 3.0, -3.2]), feeders: cells.slice(1).map((c, i) => tag([c.x, i % 2 ? 3.5 : 2.9, -3.2])), gw: tag([2.6, 2.4, -4.7]), drive: tag([-3, 2.8, -3.4]), motor: tag([2.2, 2.6, -1]) };
  let rpm = 0;
  k.onFrame(dt => { blades.rotation.x += dt * rpm / 60 * Math.PI * 2 * 0.2; });

  function update(s, state) {
    const tags = state?.tags || [];
    const drive = tags.some(x => x.id === 'DriveCw') || /acs|fena|drive/i.test(s.device.preset || '');
    sb.visible = !drive; dv.visible = drive;
    t.main.hidden = drive; t.gw.hidden = drive; t.feeders.forEach(x => { x.hidden = true; });
    t.drive.hidden = !drive; t.motor.hidden = !drive;
    if (drive) {
      const n = id => s.num(id), run = s.powered && s.bool('DriveRunning'), fault = n('DriveFault') > 0;
      rpm = run ? n('DriveSpeed') : 0;
      motor.userData.mat?.emissive?.set(run ? 0x061a0c : 0);
      dcab.userData.setScreen(fault ? 0xd83a2a : run ? 0x39d87a : 0x2aa8d8);
      setTag(t.drive, head(String(s.device.identity?.model || 'Drive'), fault ? `Fault ${n('DriveFault')}` : run ? 'Running' : 'Ready', fault ? 'err' : run ? 'ok' : '') + row('Speed', `${f(n('DriveSpeed'), 0)} rpm · ${f(n('DriveFreq'), 1)} Hz`) + row('Current · torque', `${f(n('DriveCurrent'), 1)} A · ${f(n('DriveTorque'), 0)} %`) + row('Power', `${f(n('DrivePower'), 1)} kW`), fault ? 'err' : '');
      t.motor.set(head('Motor and fan', '', run ? 'ok' : '') + row('DC bus', `${f(n('DriveDcV'), 0)} V`) + row('Inverter', `${f(n('DriveInvTemp'), 0)} °C`));
      return;
    }
    rpm = 0;
    const { list, by } = meterList(state);
    const v = (p, key) => +by.get(p + key)?.value || 0;
    const comm = s.powered && s.linkUp !== false;
    cells.forEach((c, i) => {
      const m = list[i]; c.g.visible = i === 0 || !!m;
      if (!m) { c.scr.emissiveIntensity = 0; return; }
      const load = m.max ? clamp(v(m.p, 'Kw') / m.max) : 0.5;
      c.scr.emissive.set(load > 0.9 ? 0xffb020 : 0x39d87a); c.scr.emissiveIntensity = s.powered ? 0.6 + load : 0;
      const tg = i === 0 ? t.main : t.feeders[i - 1];
      tg.hidden = false;
      setTag(tg, head(m.name, i === 0 ? 'Incomer' : '', s.powered ? 'ok' : '') + row('Power', `${f(v(m.p, 'Kw'), 1)} kW · PF ${f(v(m.p, 'Pf'), 2)}`) + row('Voltage', `${f(v(m.p, 'Vll'), 0)} V`) + row('Demand', `${f(v(m.p, 'KwDem'), 1)} / peak ${f(v(m.p, 'KwDemPeak'), 1)} kW`), load > 0.9 ? 'warn' : '');
    });
    const nCells = Math.max(1, list.length), left = -5.9, right = nCells > 1 ? cells[nCells - 1].x + 0.5 : -4.7;
    plinth.scale.x = right - left; plinth.position.set((left + right) / 2, 0.05, -3.2);
    gwc.userData.setScreen(comm ? 0x39d87a : 0xd83a2a);
    t.gw.set(head('Modbus gateway', comm ? 'Online' : 'Offline', comm ? 'ok' : 'err') + row('Meters', String(list.length)));
  }
  return { update, pick: {} };
}
