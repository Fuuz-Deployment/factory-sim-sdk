/*
 * The AI pod (ai-datacenter) as a 3D floor, bound to the same tags as views/DataCenterView.jsx: a raised-floor hall
 * with the pod row (CDU-A, four liquid-cooled racks, CDU-B) under the busway and coolant manifolds, hot-aisle
 * containment, CRAH units, UPS lineups and the dry-cooler plant.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [24, 16];
const RACKS = ['R01', 'R02', 'R03', 'R04'];
const COLD = 0x3a8aff, HOT = 0xff5a3a;

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 6));
  /* raised floor tiles with perforated ones in the cold aisle */
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xb9bec3, roughness: 0.5, metalness: 0.3 });
  const perf = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.6, metalness: 0.4 });
  for (let x = -9.4; x <= 4.4; x += 1.2) { for (let z = -4.6; z <= 4.4; z += 1.2) { const cold = z > 0.5 && z < 2.6; k.scene.add(E.at(E.mesh(new THREE.BoxGeometry(1.18, 0.05, 1.18), cold ? perf : tileMat, { cast: false }), x, 0.025, z)); } }

  const cduA = add(E2.utilityCabinet(M, { w: 1.2, h: 2.2, d: 1.2 }), -6.6, 0, -0.4);
  const racks = RACKS.map((r, i) => { const g = E2.serverRack(M, { h: 2.3, liquid: true }); g.scale.set(1.5, 1, 1); return add(g, -4.6 + i * 1.6, 0, -0.4); });
  const cduB = add(E2.utilityCabinet(M, { w: 1.2, h: 2.2, d: 1.2 }), 2.6, 0, -0.4);
  /* hot-aisle containment behind the row */
  add(E.mesh(new THREE.BoxGeometry(10.8, 2.6, 0.04), M.guard), -2, 1.3, -1.8);
  add(E.mesh(new THREE.BoxGeometry(10.8, 0.04, 1.4), M.guard), -2, 2.62, -1.1);
  /* busway and manifolds overhead */
  for (const z of [-0.1, -0.7]) { add(E.mesh(new THREE.BoxGeometry(11, 0.18, 0.2), z < -0.4 ? M.paintRed : M.galv), -2, 3.2, z); }
  const sup = P([[-6.6, 2.2, 0.2], [-6.6, 3.6, 0.2], [2.6, 3.6, 0.2], [2.6, 2.2, 0.2]], { r: 0.08, mat: new THREE.MeshStandardMaterial({ color: COLD, roughness: 0.4 }), flowColor: 0xd8ecff });
  const ret = P([[-6.6, 2.2, -1.0], [-6.6, 3.9, -1.0], [2.6, 3.9, -1.0], [2.6, 2.2, -1.0]], { r: 0.08, mat: new THREE.MeshStandardMaterial({ color: HOT, roughness: 0.4 }), flowColor: 0xd8ecff });
  const drops = racks.map(r => P([[r.position.x, 3.6, 0.2], [r.position.x, 3.6, -0.9], [r.position.x, 2.3, -0.9]], { r: 0.035, mat: new THREE.MeshStandardMaterial({ color: COLD, roughness: 0.4 }), flowColor: 0xd8ecff }));

  const crah = [1, 2].map(n => add(E2.utilityCabinet(M, { w: 2.2, h: 2.1, d: 0.9 }), -10.6, 0, -3.5 + (n - 1) * 5.5, Math.PI / 2));
  const ups = ['A', 'B'].map((u, i) => add(E2.utilityCabinet(M, { w: 2.6, h: 2.0, d: 0.9, color: 0x2a2d31 }), 5.6 + i * 3.0, 0, -6.6));
  const epms = add(E2.utilityCabinet(M, { w: 0.9, h: 2.0, d: 0.4, color: 0xd6d6d0 }), 6.2, 0, 5.2, -Math.PI / 2);
  const dry = [0, 1].map(i => add(E2.coolingTower(M), 9.6, 0, -1.8 + i * 3.2));
  const pPlant = P([[3.2, 0.4, -0.4], [8.3, 0.4, -0.4], [8.3, 0.4, 1.4]], { r: 0.1, flowColor: 0xd8ecff });
  add(E2.worker(M), -1.6, 0, 2.2, Math.PI);

  const t = {
    cduA: tag([-6.6, 2.7, -0.4]), cduB: tag([2.6, 2.7, -0.4]), rack: racks.map((r, i) => tag([r.position.x, i % 2 ? 3.4 : 2.7, 0.2])),
    crah: crah.map(c => tag([c.position.x, 2.6, c.position.z])), ups: ups.map(u => tag([u.position.x, 2.5, -6.6])),
    epms: tag([6.2, 2.5, 5.2]), plant: tag([9.6, 3.4, -0.2])
  };

  function update(s) {
    const v = id => s.num(id), on = s.powered;
    const cdu = (u, tg, obj) => {
      const flow = v(`${u}_Flow`), leak = v(`${u}_Leak`) > 0;
      obj.userData.setScreen(leak ? 0xd83a2a : flow > 0 ? 0x39d87a : 0x39b8e8);
      setTag(tg, head(u.replace('CDU', 'CDU-'), leak ? 'LEAK' : flow > 0 ? 'Pumping' : 'Off', leak ? 'err' : flow > 0 ? 'ok' : '') + row('Supply / return', `${f(v(`${u}_SupplyTemp`), 1)} / ${f(v(`${u}_ReturnTemp`), 1)} °C`) + row('Flow', `${f(flow, 0)} L/min`), leak ? 'err' : '');
      return flow > 0;
    };
    const pumping = cdu('CDUA', t.cduA, cduA) | cdu('CDUB', t.cduB, cduB);
    sup.userData.setFlow(on && pumping); ret.userData.setFlow(on && pumping);
    racks.forEach((r, i) => {
      const id = RACKS[i], util = v(`${id}_GpuUtil`), hotG = v(`${id}_GpuTempMax`), thr = v(`${id}_GpusThrottling`), leak = v(`${id}_Leak`) > 0;
      r.userData.setLoad(clamp(util / 100)); r.userData.setAlarm(leak || thr > 0);
      drops[i].userData.setFlow(on && v(`${id}_LiquidFlow`) > 0);
      const tone = leak ? 'err' : thr > 0 ? 'warn' : util > 5 ? 'ok' : '';
      setTag(t.rack[i], head(id, leak ? 'LEAK' : thr > 0 ? `${thr} throttling` : `${f(util, 0)} % util`, tone) + row('Power', `${f(v(`${id}_Kw`), 0)} kW`) + row('Hottest GPU', `${f(hotG, 0)} °C`) + row('Liquid', `${f(v(`${id}_LiquidFlow`), 0)} L/min`), tone === 'ok' ? '' : tone);
    });
    crah.forEach((c, i) => { const u = `CRAH${i + 1}`; c.userData.setScreen(v(`${u}_FanSpeed`) > 0 ? 0x39d87a : 0x39b8e8); t.crah[i].set(head(`CRAH-${i + 1}`, '', v(`${u}_FanSpeed`) > 0 ? 'ok' : '') + row('Fan', `${f(v(`${u}_FanSpeed`), 0)} %`) + row('Supply air', `${f(v(`${u}_SupplyAir`), 1)} °C`)); });
    ups.forEach((o, i) => { const u = `UPS${'AB'[i]}`; t.ups[i].set(head(`UPS-${'AB'[i]}`, '', 'ok') + row('Load', `${f(v(`${u}_LoadPct`), 0)} %`) + row('Battery', `${f(v(`${u}_BatterySoc`), 0)} %`)); });
    t.epms.set(head('EPMS', '', 'ok') + row('PUE', f(v('SITE_PUE'), 2)) + row('GPUs', `${f(v('SITE_GpusAllocated'), 0)} / ${f(v('SITE_GpusTotal'), 0)}`) + row('Jobs', `${f(v('SITE_JobsRunning'), 0)} running`));
    dry.forEach(d => d.userData.setFan(on ? clamp(v('PLANT_DryCoolerFan') / 100) : 0));
    pPlant.userData.setFlow(on && pumping);
    t.plant.set(head('Dry coolers', '', on ? 'ok' : '') + row('FWS supply / return', `${f(v('PLANT_FwsSupplyTemp'), 1)} / ${f(v('PLANT_FwsReturnTemp'), 1)} °C`) + row('Outdoor', `${f(v('PLANT_OutdoorTemp'), 1)} °C`));
  }
  return { update, pick: {} };
}
