/*
 * The truck-frame e-coat dip line (ecoat-line) as a 3D floor, bound to its OPC UA tags: nine process tanks in a row
 * (alkaline clean, rinses, phosphate, seal, DI rinse, e-coat with its rectifier, two UF rinses), two hoists running
 * on the overhead runway at HOIST<n>_Position (0 = load, 80 = unload) and lifting or lowering their carrier with
 * the motion state, a frame sitting in every occupied tank, and the cure oven (flash, two bake zones, cooler) on
 * the return side with its burners and conveyor.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [50, 30];
const TANKS = [['T1', 'Alkaline clean', 0x9fc3cf], ['T2', 'Rinse 1', 0x8ec9e8], ['T3', 'Phosphate', 0x8aa36f], ['T4', 'Rinse 2', 0x8ec9e8], ['T5', 'Seal', 0xb8c88e], ['T6', 'DI rinse', 0xb4e2f6], ['T7', 'E-coat', 0x2a2d30], ['T8', 'UF rinse 1', 0x6a7a86], ['T9', 'UF rinse 2', 0x7d8d98]];
const OVENS = [['OVEN_FLASH', 'Flash-off'], ['OVEN_BAKE1', 'Bake 1'], ['OVEN_BAKE2', 'Bake 2'], ['OVEN_COOL', 'Cooler']];
const px = p => (p - 40) * 0.52;   /* hoist position (0..80) → scene x */
const TZ = 2, TL = 8;               /* tank row z and length */

/* a truck chassis frame (two C-rails and crossmembers) hung from a carrier bar */
function frame(M, mat) {
  const g = new THREE.Group();
  for (const x of [-0.45, 0.45]) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.08, 0.28, 6.6), mat), x, 0, 0)); }
  for (let z = -3; z <= 3; z += 1.2) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.9, 0.12, 0.1), mat), 0, 0, z)); }
  g.add(E.at(E.mesh(new THREE.BoxGeometry(0.16, 0.16, 7.4), M.steelDark), 0, 1.4, 0));
  for (const z of [-3, 3]) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.04, 1.4, 0.04), M.steelDark), 0, 0.7, z)); }
  return g;
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 11));
  const bare = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.4, metalness: 0.85 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x15171a, roughness: 0.45, metalness: 0.2, clearcoat: 0.4 });

  /* ---- tanks ---- */
  const tanks = TANKS.map(([id, name, color], i) => {
    const x = px(8 + i * 8);
    const g = new THREE.Group();
    const wall = M.steel;
    g.add(E.at(E.mesh(new THREE.BoxGeometry(3.2, 2.2, 0.12), wall), 0, 1.1, -TL / 2));
    g.add(E.at(E.mesh(new THREE.BoxGeometry(3.2, 2.2, 0.12), wall), 0, 1.1, TL / 2));
    for (const dx of [-1.6, 1.6]) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.12, 2.2, TL), wall), dx, 1.1, 0)); }
    const liq = new THREE.MeshPhysicalMaterial({ color, roughness: 0.08, metalness: 0.0, transmission: 0, clearcoat: 1, transparent: true, opacity: id === 'T7' ? 1 : 0.85 });
    const surf = E.mesh(new THREE.BoxGeometry(3.08, 0.04, TL - 0.12), liq, { cast: false }); g.add(E.at(surf, 0, 2.0, 0));
    /* grating walkway on the front */
    g.add(E.at(E.mesh(new THREE.BoxGeometry(3.2, 0.06, 0.9), M.galv), 0, 1.2, TL / 2 + 0.5));
    const parked = frame(M, i < 6 ? bare : black); parked.position.set(0, 0.9, 0); parked.visible = false; g.add(parked);
    add(g, x, 0, TZ);
    return { id, name, x, g, surf, parked };
  });
  /* rectifier and the anolyte / UF skids by the e-coat tank */
  const rect = add(E2.utilityCabinet(M, { w: 1.8, h: 2.1, d: 0.8, color: 0x3a3f45 }), tanks[6].x, 0, TZ + TL / 2 + 2.2, Math.PI);
  const uf = add(E.vessel(M, { r: 0.5, h: 1.6, legH: 0.4, liquid: 0x2a2d30 }), tanks[7].x - 0.6, 0, TZ + TL / 2 + 2.2);
  add(E.pump(M), tanks[0].x, 0, TZ + TL / 2 + 2.0);
  /* load and unload stations */
  const load = add(frame(M, bare), px(0), 1.4, TZ);
  add(E.mesh(new THREE.BoxGeometry(2.2, 0.8, TL), M.steelDark), px(0), 0.4, TZ);
  add(E.mesh(new THREE.BoxGeometry(2.2, 0.8, TL), M.steelDark), px(80), 0.4, TZ);

  /* ---- hoist runway and two hoists ---- */
  for (const z of [TZ - TL / 2 - 0.6, TZ + TL / 2 + 0.6]) {
    add(E.mesh(new THREE.BoxGeometry(px(80) - px(0) + 4, 0.4, 0.3), M.yellow), 0, 6.4, z);
    for (let x = px(0) - 2; x <= px(80) + 2; x += 7) { add(E.mesh(new THREE.BoxGeometry(0.3, 6.4, 0.3), M.yellow), x, 3.2, z); }
  }
  const hoists = [1, 2].map(n => {
    const g = new THREE.Group();
    g.add(E.at(E.mesh(new THREE.BoxGeometry(0.7, 0.6, TL + 1.6), M.paintBlue), 0, 6.9, 0));
    g.add(E.at(E.mesh(new THREE.BoxGeometry(1.0, 0.7, 1.0), M.steelDark), 0, 6.9, -TL / 2 + 0.4));
    const cables = [-3, 3].map(z => E.at(E.mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), M.black), 0, 0, z)); cables.forEach(c => g.add(c));
    const load2 = frame(M, bare); g.add(load2);
    add(g, px(n === 1 ? 0 : 80), 0, TZ);
    return { g, load: load2, cables, y: 5.4, x: px(n === 1 ? 0 : 80) };
  });

  /* ---- cure oven on the return side ---- */
  const OZ = -9;
  const ovens = OVENS.map(([id, name], i) => ({ id, name, obj: add(E2.tunnel(M, { len: 8.5, w: 3.4, h: 3.6, kind: id === 'OVEN_COOL' ? 'booth' : 'oven' }), 15 - i * 9, 0, OZ) }));
  add(E.mesh(new THREE.BoxGeometry(40, 0.14, 0.14), M.steelDark), -2, 3.2, OZ);
  const ovenFrames = [0, 1, 2, 3].map(i => { const fr = frame(M, black); fr.rotation.y = Math.PI / 2; fr.scale.setScalar(0.8); fr.position.set(14 - i * 9, 1.4, OZ); k.scene.add(fr); return fr; });
  const burners = ovens.slice(0, 3).map(o => add(E.mesh(new THREE.BoxGeometry(1.2, 1.4, 1.0), M.galv), o.obj.position.x + 2, 4.3, OZ));
  add(E.mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 16), M.galv), 2, 7.6, OZ);
  add(E2.worker(M), px(0) + 1.8, 0, TZ + TL / 2 + 1.4, Math.PI); add(E2.worker(M), px(80) - 1.8, 0, TZ + TL / 2 + 1.4, Math.PI);

  const t = {
    tanks: tanks.map(tk => tag([tk.x, 2.8, TZ + TL / 2])), hoist: hoists.map(h => tag([h.x, 7.8, TZ])),
    rect: tag([tanks[6].x, 2.8, TZ + TL / 2 + 2.2]), oven: tag([-2, 5.2, OZ]), line: tag([px(0), 3.4, TZ + TL / 2 + 1])
  };
  const target = hoists.map(h => ({ x: h.x, y: 5.4 }));
  k.onFrame(dt => {
    const e = 1 - Math.exp(-dt * 3);
    hoists.forEach((h, i) => {
      h.g.position.x += (target[i].x - h.g.position.x) * e; h.y += (target[i].y - h.y) * e;
      h.load.position.y = h.y; h.cables.forEach(c => { const len = 6.6 - (h.y + 1.4); c.scale.y = Math.max(0.05, len); c.position.y = h.y + 1.4 + len / 2; });
      t.hoist[i].pos.set(h.g.position.x, 7.8, TZ);
    });
  });
  let ovenV = 0;
  k.onFrame(dt => { for (const fr of ovenFrames) { fr.position.x -= dt * ovenV; if (fr.position.x < -19) { fr.position.x += 36; } } });

  function update(s) {
    const n = id => s.num(id), tx = id => s.tag(id), b = id => s.bool(id);
    const on = s.powered && s.running;
    tanks.forEach((tk, i) => {
      const occ = b(`${tk.id}_Occupied`);
      tk.parked.visible = occ;
      tk.surf.position.y = 0.4 + clamp(n(`${tk.id}_Level`) / 100) * 1.7;
      const extra = tk.id === 'T7' ? row('Rectifier', `${f(n('T7_RectifierVoltage'), 0)} V · ${f(n('T7_RectifierCurrent'), 0)} A`) + row('Solids', `${f(n('T7_SolidsPct'), 1)} %`) : tk.id === 'T3' ? row('Free / total acid', `${f(n('T3_FreeAcidPoints'), 1)} / ${f(n('T3_TotalAcidPoints'), 1)}`) : row('Conductivity', `${f(n(`${tk.id}_Conductivity`), 0)} µS`);
      setTag(t.tanks[i], head(`${tk.id} ${tk.name}`, occ ? String(tx(`${tk.id}_CarrierId`) || 'Occupied') : '', occ ? 'ok' : '') + row('Temp · pH', `${f(n(`${tk.id}_Temperature`), 1)} °C · ${f(n(`${tk.id}_pH`), 1)}`) + row('Level', `${f(n(`${tk.id}_Level`), 0)} %`) + extra + (occ ? row('Dwell', `${f(n(`${tk.id}_DwellSeconds`) / 60, 1)} min`) : ''));
    });
    hoists.forEach((h, i) => {
      const p = `HOIST${i + 1}_`, ms = String(tx(p + 'MotionState') || 'Idle'), carrying = !!tx(p + 'CarrierId');
      target[i].x = px(n(p + 'Position'));
      target[i].y = carrying && /lower/i.test(ms) ? 1.6 : carrying && /lift/i.test(ms) ? 3.2 : 4.6;
      h.load.visible = carrying;
      setTag(t.hoist[i], head(`Hoist ${i + 1}`, ms, /idle/i.test(ms) ? '' : 'ok') + row('Carrier', String(tx(p + 'CarrierId') || '—')) + row('Load', `${f(n(p + 'LoadKg'), 0)} kg`) + row('Moves', f(n(p + 'MovesCompleted'), 0)));
    });
    load.visible = n('DIP_CarriersInLine') > 0;
    rect.userData.setScreen(n('T7_RectifierCurrent') > 0 ? 0x39d87a : 0x2aa8d8);
    t.rect.set(head('Rectifier', n('T7_RectifierCurrent') > 0 ? 'Coating' : 'Standby', n('T7_RectifierCurrent') > 0 ? 'ok' : '') + row('Film build', `${f(n('T7_FilmBuild'), 1)} µm`) + row('Anode cell flow', `${f(n('T7_AnodeCellFlowLpm'), 0)} L/min`));
    uf.userData.setLevel?.(0.7);
    ovenV = on ? clamp(n('OVEN_ConveyorSpeed') / 10, 0.05, 0.8) : 0;
    ovens.forEach((o, i) => o.obj.userData.setRun(s.powered && (i === 3 || b(`${o.id}_BurnerOn`) || n(`${o.id}_Temperature`) > 60)));
    burners.forEach((bn, i) => { bn.material = b(`${OVENS[i][0]}_BurnerOn`) ? M.paintRed : M.galv; });
    ovenFrames.forEach((fr, i) => { fr.visible = i < Math.max(0, Math.round(n('OVEN_CarriersInOven'))); });
    t.oven.set(head('Cure oven', String(tx('OVEN_State') || ''), s.powered ? 'ok' : '') + OVENS.map(([id, name]) => row(name, `${f(n(`${id}_Temperature`), 0)} / ${f(n(`${id}_Setpoint`), 0)} °C`)).join('') + row('Conveyor', `${f(n('OVEN_ConveyorSpeed'), 1)} m/min`));
    const lowFilm = b('ScenarioFilmLow');
    setTag(t.line, head('Dip line', String(tx('DIP_State') || ''), lowFilm ? 'warn' : on ? 'ok' : '') + row('Carriers in line', f(n('DIP_CarriersInLine'), 0)) + row('Completed', f(n('DIP_CarriersCompleted'), 0)) + row('Throughput', `${f(n('DIP_ThroughputPerHour'), 1)} /h`), lowFilm ? 'warn' : '');
  }
  return { update, pick: {} };
}
