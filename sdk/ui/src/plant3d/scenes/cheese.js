/*
 * The cheese plant (enip-cheese) as a 3D floor, bound to the same tags as views/CheeseView.jsx.
 *   back     two tanker bays, four raw-milk silos, the HTST, the whey silo
 *   middle   six enclosed double-O cheese vats with their agitators
 *   front    cheddaring belt and block former, mozzarella stretcher and brine, the packaging line, ripening rooms
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head, textTone } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [40, 26];
const MILK = 0xfdfbf4, WHEY = 0xd9e6a8;

/* an enclosed double-O vat: two joined horizontal shells along x, agitator drives on top */
function vat(M) {
  const g = new THREE.Group();
  const shells = [];
  for (const z of [-0.55, 0.55]) { const c = E.mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.4, 40), M.steel); c.rotation.z = Math.PI / 2; shells.push(c); g.add(E.at(c, 0, 1.55, z)); for (const s of [-1, 1]) { const cap = E.mesh(new THREE.CircleGeometry(0.75, 40), M.steel); cap.rotation.y = s * Math.PI / 2; g.add(E.at(cap, s * 1.7, 1.55, z)); } }
  for (const x of [-1.4, 1.4]) { for (const z of [-0.8, 0.8]) { g.add(E.at(E.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 10), M.steel), x, 0.4, z)); } }
  const drives = [];
  for (const z of [-0.55, 0.55]) { const m = E.motor(M, { len: 0.5, r: 0.16 }); m.rotation.z = Math.PI / 2; g.add(E.at(m, 0.9, 2.55, z)); drives.push(m.userData.mat); }
  g.add(E.at(E.mesh(new THREE.BoxGeometry(3.2, 0.06, 0.5), M.steelDark), 0, 2.32, 0));
  g.userData.setRun = on => drives.forEach(d => d.emissive.set(on ? 0x061a0c : 0));
  g.userData.setHeld = on => drives.forEach(d => d.color.set(on ? 0xc98a10 : 0x1d4f91));
  return g;
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 9));
  add(E.walkway(M, -19, -12, 16, -6.6)); add(E.walkway(M, -19, -4.4, 12.6, 1.4)); add(E.walkway(M, -19, 3.4, 16, 9.8));

  const bays = [1, 2].map(n => add(E2.tanker(M), -14, 0, -10.4 + (n - 1) * 3.0));
  const silos = [1, 2, 3, 4].map(n => add(E.vessel(M, { r: 1.2, h: 6.4, liquid: MILK, agitator: true, legH: 0.9, insulated: true }), -4.4 + (n - 1) * 2.9, 0, -9.4));
  const htst = add(E2.plateHX(M), 8.6, 0, -8.4);
  const whey = add(E.vessel(M, { r: 1.3, h: 5.2, liquid: WHEY, legH: 0.9 }), 13.6, 0, -9.4);
  const pRcv = P([[-8.4, 0.5, -9.6], [-6.6, 0.5, -9.6], [-6.6, 8.0, -9.6], [4.3, 8.0, -9.6]], { r: 0.07, flowColor: MILK });
  const pHtst = P([[4.3, 0.5, -7.6], [7.4, 0.5, -7.6], [7.4, 1.0, -8.0]], { r: 0.07, flowColor: MILK });
  const pHeader = P([[9.8, 1.2, -8.0], [11, 1.2, -8.0], [11, 4.2, -4.6], [-15, 4.2, -4.6]], { r: 0.07, flowColor: MILK });
  const pWhey = P([[-15, 0.3, 1.0], [12, 0.3, 1.0], [12, 0.3, -7.6], [13.6, 0.4, -8.2]], { r: 0.06, flowColor: WHEY });
  for (const x of [-12, -4, 4, 11]) { add(E.pipeStand(M, x, -4.6, 4.1)); }

  const vats = Array.from({ length: 6 }, (_, i) => add(vat(M), -14.6 + i * 4.2, 0, -1.6));
  const vatDrops = vats.map(v => P([[v.position.x, 4.2, -4.6], [v.position.x, 4.2, -2.2], [v.position.x, 2.4, -2.2]], { r: 0.05, flowColor: MILK }));

  /* cheddaring: tower and belt with curd blocks, then the block former */
  const ched = productLine(k, M, { x0: -18.4, x1: -7.6, z: 5.0, item: 'block', stations: [{ x: -16.6, w: 1.6, d: 1.6, h: 3.6, starts: true }, { x: -9.4, w: 1.8, d: 1.5, h: 2.4, consumes: true }] });
  /* mozzarella stretcher and brine */
  const mozz = add(E.machine(M, { w: 2.6, d: 1.6, h: 2.2 }), -4.6, 0, 5.0);
  const brine = new THREE.Group();
  brine.add(E.at(E.mesh(new THREE.BoxGeometry(4.2, 1.0, 2.0), M.steel), 0, 0.5, 0));
  const brineW = E.mesh(new THREE.PlaneGeometry(4.0, 1.8), M.water, { cast: false }); brineW.rotation.x = -Math.PI / 2; brine.add(E.at(brineW, 0, 0.95, 0));
  const loaves = new THREE.Group(); for (let i = 0; i < 18; i++) { loaves.add(E.at(E.mesh(new THREE.BoxGeometry(0.35, 0.1, 0.18), new THREE.MeshStandardMaterial({ color: 0xf6f0de, roughness: 0.5 })), -1.7 + (i % 9) * 0.42, 0.98, -0.4 + Math.floor(i / 9) * 0.8)); }
  brine.add(loaves);
  add(brine, -0.2, 0, 5.0);
  const pack = productLine(k, M, { x0: 3.0, x1: 13.0, z: 8.4, item: 'pack', stations: [{ x: 4.6, w: 2.2, d: 1.6, h: 2.1, starts: true }, { x: 8.2, build: E2.checkweigher }, { x: 11.4, build: E2.metalDetector }] });
  const rooms = [1, 2, 3].map(n => add(E2.coldRoom(M, { w: 3.6, d: 4.0, h: 3.0 }), 15.2, 0, -3.6 + (n - 1) * 4.2, -Math.PI / 2));
  const tower = add(E.stackLight(M, { h: 0.8, r: 0.1, pole: 3.2 }), 13.6, 0, 1.8);

  const t = {
    bay: bays.map(b => tag([b.position.x + 1, 4.0, b.position.z])), silo: silos.map(v => tag([v.position.x, v.userData.top + 1.6, -9.4])),
    htst: tag([8.6, 2.6, -8.4]), whey: tag([13.6, whey.userData.top + 0.4, -9.4]),
    vat: vats.map(v => tag([v.position.x, 3.2, -1.6])),
    ched: tag([-16.6, 4.4, 5.0]), former: tag([-9.4, 3.0, 5.0]), mozz: tag([-4.6, 2.9, 5.0]), brine: tag([-0.2, 1.6, 5.0]),
    pack: tag([4.6, 2.8, 8.4]), room: rooms.map(r => tag([15.2, 3.6, r.position.z]))
  };

  function update(s) {
    const on = s.powered;
    let receiving = false;
    bays.forEach((b, i) => {
      const n = i + 1, flow = s.num(`Bay${n}_Flow`); if (on && flow > 0) { receiving = true; }
      const tone = s.num(`Bay${n}_Antibiotic`) > 0 ? 'err' : textTone(s.tag(`Bay${n}_StateText`));
      setTag(t.bay[i], head(`Bay ${n} ${s.tag(`Bay${n}_TankerID`) || ''}`, s.tag(`Bay${n}_StateText`) || '', tone) + row('Flow', `${f(flow, 0)} L/min`) + row('Milk', `${f(s.num(`Bay${n}_MilkTemp`), 1)} °C`), tone === 'err' ? 'err' : '');
    });
    pRcv.userData.setFlow(receiving);
    silos.forEach((v, i) => {
      const n = i + 1;
      v.userData.setLevel(clamp(s.num(`Silo${n}_Level`) / 100)); v.userData.setRun(on && s.bool(`Silo${n}_Agitator`));
      t.silo[i].set(head(`Silo ${n}`, '', on ? 'ok' : '') + row('Level', `${f(s.num(`Silo${n}_Level`), 0)} %`) + row('Temp', `${f(s.num(`Silo${n}_Temp`), 1)} °C`));
    });
    const flow = on && s.num('HTST_Flow') > 0, fwd = s.bool('HTST_FDVForward');
    pHtst.userData.setFlow(flow); pHeader.userData.setFlow(flow && fwd);
    const dest = s.num('HTST_DestVat');
    vatDrops.forEach((p, i) => p.userData.setFlow(flow && fwd && dest === i + 1));
    setTag(t.htst, head('HTST', s.tag('HTST_StateText') || '', flow && !fwd ? 'warn' : flow ? 'ok' : '') + row('Hold', `${f(s.num('HTST_HoldTemp'), 2)} / ${f(s.num('HTST_HoldTempSP'), 1)} °C`) + row('Flow', `${f(s.num('HTST_Flow'), 0)} L/h`) + row('Dest', `Vat ${dest || '—'}`), flow && !fwd ? 'warn' : '');
    whey.userData.setLevel(clamp(s.num('Plant_WheyTankLevel') / 100));
    t.whey.set(head('Whey silo') + row('Level', `${f(s.num('Plant_WheyTankLevel'), 0)} %`));
    let draining = false;
    vats.forEach((v, i) => {
      const n = i + 1, phase = String(s.tag(`Vat${n}_PhaseText`) || ''), held = s.bool(`Vat${n}_Held`), rpm = s.num(`Vat${n}_RPM`);
      if (/drain/i.test(phase)) { draining = true; }
      v.userData.setRun(on && rpm > 0); v.userData.setHeld(held);
      const tone = held ? 'warn' : textTone(phase) || (rpm > 0 ? 'ok' : '');
      setTag(t.vat[i], head(`Vat ${n}`, held ? 'HELD' : phase, tone) + row('Agitator', `${f(rpm, 0)} rpm`), held ? 'warn' : '');
    });
    pWhey.userData.setFlow(on && draining);
    const chedRun = on && s.num('Ched_MillRate') > 0;
    ched.setRun(chedRun, 0.3);
    t.ched.set(head('Cheddaring', s.tag('Ched_StateText') || '', chedRun ? 'ok' : '') + row('Curd on belt', `${f(s.num('Ched_CurdOnBelt'), 0)} kg`) + row('Mill pH', f(s.num('Ched_MillpH'), 2)));
    t.former.set(head('Block former', '', chedRun ? 'ok' : '') + row('Blocks', s.num('Ched_BlocksFormed')) + row('Vacuum', f(s.num('Ched_TowerVacuum'), 0)));
    lamp(ched.stations[0], chedRun ? 'ok' : 'info'); lamp(ched.stations[1], chedRun ? 'ok' : 'info');
    const mozzRun = on && s.num('Mozz_LoafRate') > 0;
    lamp(mozz, mozzRun ? 'ok' : 'info');
    t.mozz.set(head('Mozzarella', s.tag('Mozz_StateText') || '', mozzRun ? 'ok' : '') + row('Loaves', `${f(s.num('Mozz_LoafRate'), 0)} /min`) + row('Water', `${f(s.num('Mozz_WaterTemp'), 0)} °C`));
    loaves.children.forEach((c, i) => { c.visible = i < Math.min(18, s.num('Brine_LoavesInBrine') / 10); });
    t.brine.set(head('Brine', s.bool('Brine_ChillerOn') ? 'Chilling' : '', 'ok') + row('Salt', `${f(s.num('Brine_SaltPct'), 1)} / ${f(s.num('Brine_SaltSP'), 1)} %`) + row('Temp', `${f(s.num('Brine_Temp'), 1)} °C`));
    const pkgRun = on && s.num('Pkg_Rate') > 0, pkgTone = textTone(s.tag('Pkg_StateText')) || (pkgRun ? 'ok' : '');
    pack.setRun(pkgRun, Math.max(0.2, s.num('Pkg_Rate') / 120));
    pack.stations.forEach(m => lamp(m, pkgTone === 'err' ? 'err' : pkgRun ? 'ok' : 'info'));
    setTag(t.pack, head('Packaging', s.tag('Pkg_StateText') || '', pkgTone) + row('Rate', `${f(s.num('Pkg_Rate'), 0)} /min`) + row('OEE', `${f(s.num('Pkg_OEE'), 1)} %`) + row('Good', s.num('Pkg_GoodCount')), pkgTone === 'err' ? 'err' : '');
    rooms.forEach((r, i) => { const n = i + 1; t.room[i].set(head(`Ripening ${n}`, s.bool(`Room${n}_RefrigOn`) ? 'Cooling' : '', 'ok') + row('Temp', `${f(s.num(`Room${n}_Temp`), 1)} °C`)); });
    tower.userData.set(s.stack);
  }
  return { update, pick: {} };
}
