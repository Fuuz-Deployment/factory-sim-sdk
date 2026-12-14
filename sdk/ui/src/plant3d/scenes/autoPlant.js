/*
 * The vehicle plant (mqtt-auto-plant) as a 3D floor, bound to the same tags as views/AutoPlantView.jsx, in process
 * order from the back of the hall to the front:
 *   press shop   two tandem press lines (slides stroke at the live SPM, die cart out while a die change runs)
 *   body shop    underbody, framing and respot cells: four welding robots per cell around a body in white
 *   paint shop   pretreatment and e-coat, the e-coat oven, base and clear coat booths, the topcoat oven; bodies
 *                ride through and take the live base coat color
 *   assembly     the GA line: painted cars on skillets at the line speed, operators, andon board
 *   end of line  wheel alignment, rolls, brake and water test booths
 * Tap a press line to change its speed override, a body cell for its weld current, the GA line for its takt.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head } from '../kit.js';

export const SIZE = [58, 36];
const STATE = ['Idle', 'Running', 'Starved', 'Blocked', 'Fault', 'Andon stop', 'Changeover', 'Break'];
const tone = c => (c === 1 ? 'ok' : c === 2 || c === 3 ? 'warn' : c === 4 || c === 5 ? 'err' : c === 6 ? 'info' : '');
const LAMP = { ok: 0x22e060, warn: 0xffb020, err: 0xff3020, info: 0x3a8aff, '': 0x6d747b };
const PAINT = { white: 0xeef1f3, silver: 0xb9c0c7, grey: 0x7d858d, gray: 0x7d858d, black: 0x1f2226, red: 0xb3211c, blue: 0x1f4f8f, ocean: 0x1f5f9a, green: 0x2f6b45, yellow: 0xe2b623, orange: 0xd0661e, bronze: 0x8a6233, brown: 0x5e4330, beige: 0xcfc2a4, gold: 0xb8953c, titanium: 0x8e9094, graphite: 0x4a4e53, midnight: 0x1c2740, pearl: 0xf2efe6, ruby: 0x8f1726 };
const paintHex = name => { const n = String(name || '').toLowerCase(); for (const [k, v] of Object.entries(PAINT)) { if (n.includes(k)) { return v; } } return null; };
const BIW = 0xa9b0b6, ECOAT = 0x4d5359;
const MIX = [0xeef1f3, 0x1f2226, 0xb3211c, 0x1f4f8f, 0x8e9094, 0xb9c0c7, 0x1c2740];

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 10));
  add(E.walkway(M, -28, -6.2, 28, -4.4)); add(E.walkway(M, -28, 4.2, 28, 5.6)); add(E.walkway(M, 14.5, -4.4, 16.2, 4.2));

  /* ---- press shop: two tandem lines ---- */
  const lines = ['PL1', 'PL2'].map((p, li) => {
    const z = -15 + li * 5.2;
    const presses = [0, 1, 2, 3].map(i => { const big = i === 0; const pr = add(E2.press(M, { w: big ? 3.6 : 3.0, h: big ? 5.8 : 5.0 }), -25 + i * 4.4, 0, z); return pr; });
    presses.forEach(pr => stage.pickable(pr, p));
    /* blank stack and finished-panel racks */
    add(E.mesh(new THREE.BoxGeometry(1.6, 0.6, 1.4), M.galv), -28.0, 0.3, z);
    const racks = [0, 1].map(j => add(E.palletLoad(M, { layers: 2 }), -9.8 + j * 1.6, 0, z));
    const die = add(E.mesh(new THREE.BoxGeometry(2.4, 0.7, 1.6), M.yellow), -23.6, 0.35, z + 2.4);
    return { p, presses, die, z, racks };
  });

  /* ---- body shop: three robot cells ---- */
  const cells = ['BIW_UB', 'BIW_FR', 'BIW_RS'].map((c, i) => {
    const cx = -3 + i * 7.6, cz = -12;
    add(E.mesh(new THREE.BoxGeometry(6.4, 0.08, 5.6), M.walkGreen ?? M.walkway, { cast: false }), cx, 0.04, cz);
    /* light-curtain fence posts */
    for (const [x, z] of [[-3.1, -2.7], [3.1, -2.7], [-3.1, 2.7], [3.1, 2.7]]) { add(E.mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), M.yellow), cx + x, 1.1, cz + z); }
    add(E.mesh(new THREE.BoxGeometry(6.2, 1.8, 0.03), M.guard), cx, 1.2, cz - 2.7);
    const body = add(E2.carBody(M, { color: BIW }), cx, 0.7, cz);
    add(E.mesh(new THREE.BoxGeometry(4.2, 0.6, 1.2), M.steelDark), cx, 0.3, cz);
    const robots = [[-1.8, -1.9, 0.7], [1.8, -1.9, 2.4], [-1.8, 1.9, -0.7], [1.8, 1.9, -2.4]].map(([x, z, ry]) => add(E2.robotArm(M, { scale: 1.05 }), cx + x, 0, cz + z, ry));
    const spark = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0 });
    const sparks = robots.map(r => { const s = E.mesh(new THREE.SphereGeometry(0.09, 10, 8), spark, { cast: false }); r.userData.tool.add(s); s.position.x = 0.2; return s; });
    stage.pickable(body, c);
    return { c, cx, cz, body, robots, spark, sparks, ph: i * 1.3 };
  });
  /* body store / transfer to paint */
  add(E.conveyor(M, 18.4, 25, { y: 0.7 }), 0, 0, -12);

  /* ---- paint shop ---- */
  const PZ = 0;
  const booths = [
    ['PT', 'Pretreatment', -21.5, 6, 'booth'], ['ED', 'E-coat', -14.5, 6, 'booth'], ['ED_OVEN', 'E-coat oven', -6, 9, 'oven'],
    ['BOOTH_BC', 'Base coat', 3.5, 8, 'booth'], ['BOOTH_CC', 'Clear coat', 11.5, 6, 'booth'], ['TC_OVEN', 'Topcoat oven', 21, 9, 'oven']
  ].map(([p, name, x, len, kind]) => ({ p, name, x, len, obj: add(E2.tunnel(M, { len, w: 3.4, h: 3.4, kind }), x, 0, PZ) }));
  /* dip tanks in the pretreatment and e-coat booths */
  for (const b of booths.slice(0, 2)) { add(E.mesh(new THREE.BoxGeometry(b.len - 1, 0.8, 2.6), new THREE.MeshStandardMaterial({ color: b.p === 'ED' ? 0x46505a : 0x7ea6b8, roughness: 0.2, metalness: 0.3 })), b.x, 0.4, PZ); }
  /* spray robots in the color booths */
  const sprayers = [];
  for (const b of booths.filter(x => x.p.startsWith('BOOTH'))) { for (const dz of [-1.3, 1.3]) { sprayers.push(add(E2.robotArm(M, { scale: 0.8, paint: new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.4 }) }), b.x, 0, PZ + dz, dz < 0 ? -Math.PI / 2 : Math.PI / 2)); } }
  /* overhead conveyor and the bodies riding it */
  const rail = add(E.mesh(new THREE.BoxGeometry(53, 0.14, 0.14), M.steelDark), -0.5, 3.0, PZ);
  const pBodies = []; const P0 = -26.5, P1 = 26;
  for (let x = P0; x < P1; x += 3.4) {
    const b = E2.carBody(M, { color: ECOAT }); b.scale.setScalar(0.72); b.position.set(x, 0.95, PZ); k.scene.add(b); pBodies.push(b);
  }

  /* ---- general assembly ---- */
  const GZ = 9;
  add(E.mesh(new THREE.BoxGeometry(46, 0.2, 2.8), M.steelDark), -4, 0.1, GZ);
  const gaCars = []; const G0 = -26.5, G1 = 18.5;
  for (let x = G0, i = 0; x < G1; x += 5.6, i++) {
    const car = E2.carBody(M, { color: MIX[i % MIX.length] }); E2.wheelSet(M, car); car.position.set(x, 0.25, GZ); k.scene.add(car);
    const skillet = E.mesh(new THREE.BoxGeometry(5, 0.08, 2.4), M.galv); skillet.position.y = -0.04; car.add(skillet);
    gaCars.push(car);
  }
  const ops = [];
  for (let x = -24; x < 16; x += 5.2) { ops.push(add(E2.worker(M), x + 1.2, 0, GZ + 2.1, Math.PI)); add(E2.workbench(M, { w: 1.6, d: 0.6 }), x + 2.6, 0, GZ + 2.6); }
  const andon = add(E2.andonBoard(M, { w: 4.2, h: 1.2 }), -4, 1.2, GZ + 4.4);
  const gaPick = add(E.mesh(new THREE.BoxGeometry(46, 0.25, 3), new THREE.MeshBasicMaterial({ visible: false })), -4, 0.12, GZ);
  stage.pickable(gaPick, 'GA');

  /* ---- end of line ---- */
  const eol = [['EOL_ALIGN', 'Alignment'], ['EOL_ROLL', 'Rolls'], ['EOL_BRAKE', 'Brake'], ['EOL_WATER', 'Water test']].map(([p, name], i) => {
    const x = 21.6 + (i % 2) * 5, z = 9 + Math.floor(i / 2) * 5.4;
    const obj = add(E2.tunnel(M, { len: 4.6, w: 3.2, h: 3.0, kind: 'booth' }), x, 0, z - 1.2);
    const car = add(wheeled(M, MIX[(i * 2 + 1) % MIX.length]), x, 0.05, z - 1.2);
    return { p, name, obj, car, x, z };
  });

  const t = {
    press: lines.map(l => tag([-18, 6.6, l.z])),
    cells: cells.map(c => tag([c.cx, 3.2, c.cz])),
    paint: tag([-6, 4.8, PZ]), bc: tag([3.5, 4.6, PZ]), ovens: tag([21, 4.4, PZ]),
    ga: tag([-4, 5.6, GZ + 4.4]), eol: tag([24, 4.2, 10])
  };

  let pv = 0, gv = 0, bc = ECOAT, weld = [0, 0, 0], sprayOn = false;
  k.onFrame((dt, time) => {
    for (const b of pBodies) {
      b.position.x += pv * dt; if (b.position.x > P1) { b.position.x -= P1 - P0; }
      b.userData.setColor(b.position.x > 3.5 ? bc : b.position.x > -18 ? ECOAT : BIW);
    }
    for (const c of gaCars) { c.position.x += gv * dt; if (c.position.x > G1) { c.position.x -= Math.ceil((G1 - G0) / 5.6) * 5.6; } }
    cells.forEach((c, i) => {
      const a = weld[i] ? time * 1.6 + c.ph : 0;
      c.robots.forEach((r, j) => r.userData.pose(Math.sin(a + j) * 0.35, -0.5 + Math.sin(a * 1.3 + j) * 0.2, 0.9 + Math.cos(a + j) * 0.25));
      c.spark.opacity = weld[i] ? (Math.sin(time * 40 + i) > 0.2 ? 1 : 0.2) : 0;
    });
    sprayers.forEach((r, j) => r.userData.pose(sprayOn ? Math.sin(time * 2 + j) * 0.4 : 0, -0.6, 1.1 + (sprayOn ? Math.sin(time * 3 + j) * 0.3 : 0)));
  });

  function update(s, state) {
    const n = id => s.num(id), tx = id => s.tag(id);
    const has = id => (state?.tags || []).some(x => x.id === id);
    const live = s.powered && s.running;
    /* presses */
    lines.forEach((l, i) => {
      const code = n(`${l.p}_State`), spm = n(`${l.p}_SPM`), run = live && code === 1 && spm > 0, dc = !!tx(`${l.p}_DieChange_Active`);
      const tn = tone(code);
      l.presses.forEach(pr => { pr.userData.setSpm(run ? spm : 0); lamp(pr, tn); });
      l.die.position.z = l.z + (dc ? 2.4 : 1.4); l.die.visible = dc;
      setTag(t.press[i], head(`Press line ${i + 1}`, tx(`${l.p}_StateText`) || STATE[code] || '', tn) + row('Speed', `${f(spm, 1)} SPM · ${f(n(`${l.p}_SpeedOverride`), 0)} %`) + row('Tonnage', `${f(n(`${l.p}_TonnagePct`), 0)} %`) + row('Die', `${tx(`${l.p}_Die_Id`) || '—'} ${tx(`${l.p}_Die_Part`) || ''}`), tn === 'err' ? 'err' : tn === 'warn' ? 'warn' : '');
      t.press[i].hidden = !(has(`${l.p}_State`));
    });
    /* body cells */
    cells.forEach((c, i) => {
      const code = n(`${c.c}_State`), tn = tone(code);
      weld[i] = live && code === 1 ? 1 : 0;
      setTag(t.cells[i], head(['Underbody', 'Framing', 'Respot'][i], tx(`${c.c}_StateText`) || STATE[code] || '', tn) + row('Weld current', `${f(n(`${c.c}_WeldCurrent`), 1)} / ${f(n(`${c.c}_WeldCurrentSetpoint`), 1)} kA`) + row('Body', String(tx(`${c.c}_BodyId`) || '—')) + (tx(`${c.c}_Fault_Text`) ? row('Fault', String(tx(`${c.c}_Fault_Text`))) : ''), tn === 'err' ? 'err' : tn === 'warn' ? 'warn' : '');
    });
    /* paint */
    const pc = n('PAINT_LINE_State'), prun = live && pc === 1;
    pv = prun ? 0.5 : 0; sprayOn = prun;
    bc = paintHex(tx('BOOTH_BC_Color')) ?? 0xb9c0c7;
    booths.forEach(b => b.obj.userData.setRun(live));
    setTag(t.paint, head('Paint shop', STATE[pc] || '', tone(pc)) + row('Bodies on line', String(tx('PAINT_LINE_BodiesOnLine') ?? '—')) + row('E-coat bath', `${f(n('ED_BathTemp'), 1)} °C · ${f(n('ED_Voltage'), 0)} V`) + row('First time through', `${f(n('PAINT_LINE_FTT'), 1)} %`));
    t.bc.set(head('Base coat', String(tx('BOOTH_BC_Color') || ''), prun ? 'ok' : '') + row('Booth', `${f(n('BOOTH_BC_Temperature'), 1)} °C · ${f(n('BOOTH_BC_Humidity'), 0)} %RH`));
    t.ovens.set(head('Topcoat oven', '', prun ? 'ok' : '') + row('Temperature', `${f(n('TC_OVEN_Temperature'), 0)} °C`) + row('Bodies in oven', String(tx('TC_OVEN_BodiesInOven') ?? '—')));
    /* assembly */
    const gc = n('GA_LINE_State'), gt = tone(gc), stop = !!tx('ANDON_LineStop');
    gv = live && gc === 1 && !stop ? clamp(n('GA_LINE_LineSpeed') / 60, 0.05, 1) * 0.8 + 0.05 : 0;
    andon.userData.setColor(stop ? LAMP.err : LAMP[gt]);
    setTag(t.ga, head('General assembly', stop ? `Andon · station ${tx('ANDON_Latest_Station') || ''}` : STATE[gc] || '', stop ? 'err' : gt) + row('JPH · takt', `${f(n('GA_LINE_JPH'), 1)} · ${f(n('GA_LINE_TaktTime'), 0)} s`) + row('Shift', `${tx('SHIFT_Actual') ?? '—'} / ${tx('SHIFT_PlanToDate') ?? '—'} plan`) + row('Plant OEE', `${f(n('OEE_Plant_OEE'), 1)} %`), stop ? 'err' : '');
    /* end of line */
    eol.forEach(e => e.obj.userData.setRun(live));
    t.eol.set(head('End of line', `FTT ${f(n('EOL_FTT'), 1)} %`, live ? 'ok' : '') + eol.map(e => row(e.name, String(tx(`${e.p}_Result`) || '—'))).join('') + row('Shipped', String(tx('EOL_Shipped') ?? '—')));
  }
  return { update, pick: { PL1: 'PL1_SpeedOverride', PL2: 'PL2_SpeedOverride', BIW_UB: 'BIW_UB_WeldCurrentSetpoint', BIW_FR: 'BIW_FR_WeldCurrentSetpoint', BIW_RS: 'BIW_RS_WeldCurrentSetpoint', GA: 'GA_LINE_TaktTime' } };
}

function wheeled(M, color) { const c = E2.carBody(M, { color }); E2.wheelSet(M, c); return c; }
