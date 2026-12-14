/*
 * lines.js: a packaging or assembly line in one call: a conveyor from x0 to x1 at z, guarded machines (or any
 * builder) standing over it, and products riding the belt that get a cap, a label or a case as they pass the
 * stations that add them. Used by every scene with a line (food plant, cheese, packaging, S7, Omron, Logix...).
 *
 *   const line = productLine(k, M, { x0, x1, z, item: 'bottle', stations: [{ x, w, d, h, adds: 'cap' }, ...] });
 *   line.setRun(on, metersPerSecond); line.stations[i] is each machine group.
 */
import * as THREE from 'three';
import * as E from './equipment.js';

const ITEMS = {
  bottle: M => ({ geo: E.bottleGeometry(), mat: M.amberGlass, h: 0.27, gap: 0.44 }),
  jug: M => ({ geo: (() => { const g = E.bottleGeometry(); g.scale(1.9, 1.05, 1.9); return g; })(), mat: new THREE.MeshPhysicalMaterial({ color: 0xf4f4ef, roughness: 0.35, transmission: 0, opacity: 0.95, transparent: true }), h: 0.29, gap: 0.5 }),
  can: M => ({ geo: new THREE.CylinderGeometry(0.035, 0.035, 0.12, 20).translate(0, 0.06, 0), mat: M.alu, h: 0.12, gap: 0.3 }),
  case: M => ({ geo: new THREE.BoxGeometry(0.38, 0.28, 0.3).translate(0, 0.14, 0), mat: M.cardboard, h: 0.28, gap: 0.8 }),
  block: M => ({ geo: new THREE.BoxGeometry(0.3, 0.18, 0.25).translate(0, 0.09, 0), mat: new THREE.MeshStandardMaterial({ color: 0xf0c24a, roughness: 0.55 }), h: 0.18, gap: 0.6 }),
  pack: M => ({ geo: new THREE.BoxGeometry(0.28, 0.08, 0.22).translate(0, 0.04, 0), mat: new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.4 }), h: 0.08, gap: 0.45 })
};

export function productLine(k, M, { x0, x1, z, item = 'bottle', stations = [], y = 0.9 }) {
  const conv = k.add(E.conveyor(M, x0, x1, { y }), 0, 0, z);
  const machines = stations.map(st => {
    const m = st.build ? st.build(M) : E.machine(M, { w: st.w || 1.8, d: st.d || 1.4, h: st.h || 2.0, base: y - 0.05 });
    return k.add(m, st.x, 0, z + (st.dz || 0), st.ry || 0);
  });
  const spec = ITEMS[item](M);
  const capGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.03, 12);
  const labGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.08, 20, 1, true);
  const caps = stations.filter(s => s.adds === 'cap').map(s => s.x);
  const labels = stations.filter(s => s.adds === 'label').map(s => s.x);
  const ends = stations.filter(s => s.consumes).map(s => s.x);
  const endX = ends.length ? Math.min(...ends) : x1 - 0.2;
  const startX = Math.max(x0 + 0.2, ...stations.filter(s => s.starts).map(s => s.x));
  const items = [];
  const n = Math.max(1, Math.floor((endX - startX) / spec.gap));
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group();
    g.add(E.mesh(spec.geo, spec.mat));
    let cap = null, lab = null;
    if (caps.length) { cap = E.mesh(capGeo, M.cap); cap.position.y = spec.h + 0.01; g.add(cap); }
    if (labels.length) { lab = E.mesh(labGeo, M.label, { cast: false }); lab.position.y = spec.h * 0.35; g.add(lab); }
    g.userData = { cap, lab };
    g.position.set(startX + i * spec.gap, conv.userData.y, z);
    k.scene.add(g); items.push(g);
  }
  const span = endX - startX;
  let v = 0;
  k.onFrame(dt => {
    if (!v) { return; }
    for (const it of items) {
      it.position.x += v * dt;
      if (it.position.x > endX) { it.position.x -= span; }
      const x = it.position.x;
      if (it.userData.cap) { it.userData.cap.visible = caps.some(c => x > c); }
      if (it.userData.lab) { it.userData.lab.visible = labels.some(c => x > c); }
    }
  });
  return { conv, stations: machines, items, setRun: (on, speed = 0.5) => { v = on ? Math.max(0.08, speed) : 0; } };
}
