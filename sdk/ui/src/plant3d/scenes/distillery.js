/*
 * The bourbon distillery (modbus-distillery) as a 3D plant floor. Same live tags as the 2D drawing
 * (views/DistilleryView.jsx): every level, motor, flow, port glow, tower light and floating readout follows the sim.
 *
 * Layout, meters, x to the right and z toward the viewer:
 *   back row   mill hopper, mash cooker, six fermenters, beer well, copper beer column and condenser
 *   middle     low wines tank, doubler pot still, worm tub, spirit safe, spirit receiver, barrel filling, barrels
 *   front      the bottling line: filler, capper, labeler, case packer, pallet
 *   right      the PLC cabinet with its tower light
 */
import * as E from '../equipment.js';
import { THREE } from '../engine.js';

const LIQ = { mash: 0xd2b27a, beer: 0xc99a4a, wort: 0xb8873e, lowwines: 0xe8d9a8, spirit: 0xf1e9cf, heads: 0xf3c77a, water: 0x6fb4d8, steam: 0xffffff };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
const f = (v, d = 1) => (Number.isFinite(+v) ? (+v).toFixed(d) : '—');
const FV_STATE = ['Empty', 'Filling', 'Pitched', 'Fermenting', 'Complete', 'Dropping', 'CIP'];

export const SIZE = [38, 24];

export function build(stage, M) {
  const { scene } = stage;
  const [W, D] = SIZE;
  const add = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); return o; };
  const ticks = [];
  const tick = o => { if (o.userData.tick) { ticks.push(o.userData.tick); } return o; };

  scene.add(E.building(M, W, D, 8));
  scene.add(E.walkway(M, -18, -9.6, 16.5, -2.2));
  scene.add(E.walkway(M, -18, -0.8, 14.5, 4.6));
  scene.add(E.walkway(M, -17, 6.2, 16.5, 9.8));
  scene.add(E.walkway(M, 15.4, -0.8, 18.6, 4.6, 0.12, M.walkGreen));

  /* ---- back row ---- */
  const mill = add(E.hopper(M, { r: 1.0, h: 1.5, legH: 1.3 }), -16.3, 0, -6.6);
  const millMotor = add(E.motor(M, { len: 0.8, r: 0.24 }), -16.3, 0.45, -5.2);
  const cooker = add(E.vessel(M, { r: 1.7, h: 3.6, liquid: LIQ.mash, jacket: true, agitator: true, legH: 1.0 }), -12.2, 0, -6.4);
  stage.pickable(cooker, 'cooker');

  const fvs = [];
  for (let i = 0; i < 6; i++) {
    const v = add(E.vessel(M, { r: 1.05, h: 4.3, top: 'dish', bottom: 'cone', liquid: LIQ.mash, jacket: true, legH: 0.7 }), -7.6 + i * 2.7, 0, -6.6);
    fvs.push(v);
  }
  const bw = add(E.vessel(M, { r: 1.15, h: 3.4, liquid: LIQ.beer, legH: 0.8 }), 9.6, 0, -6.4);
  const col = add(E.column(M, { r: 0.62, h: 9.2 }), 13.2, 0, -6.2);
  stage.pickable(col, 'column');
  /* condenser: a horizontal shell on a frame above the column */
  const cond = new THREE.Group();
  const shell = E.mesh(new THREE.CylinderGeometry(0.42, 0.42, 2.6, 32), M.steel); shell.rotation.z = Math.PI / 2; cond.add(shell);
  for (const s of [-1, 1]) { const h = E.mesh(new THREE.SphereGeometry(0.42, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.steel); h.rotation.z = -s * Math.PI / 2; cond.add(E.at(h, s * 1.3, 0, 0)); }
  add(cond, 15.6, 8.6, -6.2);
  for (const x of [14.7, 16.5]) { add(E.mesh(new THREE.BoxGeometry(0.12, 8.2, 0.12), M.paintBlue), x, 4.1, -6.2); }
  const feedPump = add(E.pump(M), 11.4, 0, -3.6, Math.PI / 2);

  /* ---- middle ---- */
  const lw = add(E.vessel(M, { r: 1.0, h: 2.6, liquid: LIQ.lowwines, legH: 0.8 }), -15.6, 0, 1.9);
  const pot = add(E.potStill(M, { r: 1.35 }), -11.4, 0, 1.9);
  /* worm tub: an oak vat with water and the copper worm visible at the top */
  const tub = new THREE.Group();
  const vat = E.mesh(new THREE.CylinderGeometry(1.15, 1.2, 2.6, 40, 1, true), M.oak); vat.position.y = 1.3; tub.add(vat);
  for (const y of [0.4, 1.3, 2.2]) { const hp = E.mesh(new THREE.TorusGeometry(1.19, 0.02, 6, 48), M.black); hp.rotation.x = Math.PI / 2; tub.add(E.at(hp, 0, y, 0)); }
  const wat = E.mesh(new THREE.CircleGeometry(1.12, 40), M.water, { cast: false }); wat.rotation.x = -Math.PI / 2; tub.add(E.at(wat, 0, 2.45, 0));
  const worm = E.mesh(new THREE.TorusGeometry(0.7, 0.05, 8, 40), M.copper); worm.rotation.x = Math.PI / 2; tub.add(E.at(worm, 0, 2.52, 0));
  add(tub, -7.4, 0, 1.9);
  /* lyne arm from the pot still to the worm tub */
  const lyne = add(E.pipe(M, [[-11.4, pot.userData.neckTop, 1.9], [-11.4, pot.userData.neckTop + 0.4, 1.9], [-7.4, 3.2, 1.9], [-7.4, 2.6, 1.9]], { r: 0.11, mat: M.copper, flowColor: LIQ.steam }), 0, 0, 0);
  /* spirit safe: brass cabinet with glass sides on a stand */
  const safe = new THREE.Group();
  safe.add(E.at(E.mesh(new THREE.BoxGeometry(1.4, 0.9, 0.8), M.steelDark), 0, 0.45, 0));
  safe.add(E.at(E.mesh(new THREE.BoxGeometry(1.5, 0.06, 0.9), M.brass), 0, 0.93, 0));
  safe.add(E.at(E.mesh(new THREE.BoxGeometry(1.36, 0.7, 0.76), M.glass, { cast: false }), 0, 1.31, 0));
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { safe.add(E.at(E.mesh(new THREE.BoxGeometry(0.06, 0.74, 0.06), M.brass), sx * 0.7, 1.31, sz * 0.4)); } }
  safe.add(E.at(E.mesh(new THREE.BoxGeometry(1.5, 0.08, 0.9), M.brass), 0, 1.7, 0));
  const jarMat = M.liquid(LIQ.spirit);
  const jar = E.mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.45, 20), jarMat); safe.add(E.at(jar, -0.25, 1.2, 0));
  const hydro = E.mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.4, 12), M.label); safe.add(E.at(hydro, -0.25, 1.3, 0));
  add(safe, -3.6, 0, 1.9);
  stage.pickable(safe, 'safe');
  const sr = add(E.vessel(M, { r: 0.85, h: 2.4, liquid: LIQ.spirit, legH: 0.7 }), -0.4, 0, 1.9);
  /* barrel filling: a gantry with a fill head over a barrel on a scale, finished barrels beside it */
  const fill = new THREE.Group();
  for (const sx of [-1, 1]) { fill.add(E.at(E.mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), M.yellow), sx * 0.9, 1.3, -0.5)); }
  fill.add(E.at(E.mesh(new THREE.BoxGeometry(1.9, 0.14, 0.14), M.yellow), 0, 2.6, -0.5));
  fill.add(E.at(E.mesh(new THREE.BoxGeometry(1.4, 0.12, 1.1), M.steelDark), 0, 0.06, 0));
  const fillHead = E.mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.7, 16), M.steel); fill.add(E.at(fillHead, 0, 2.2, 0));
  const bFill = E.barrel(M); fill.add(E.at(bFill, 0, 0.12, 0));
  add(fill, 3.6, 0, 1.6);
  for (let i = 0; i < 6; i++) { add(E.barrel(M), 6.2 + (i % 3) * 0.8, 0, 0.9 + Math.floor(i / 3) * 0.8); }

  /* ---- bottling line ---- */
  const lineZ = 8, x0 = -16, x1 = 12.6;
  const conv = add(E.conveyor(M, x0, x1), 0, 0, lineZ);
  const filler = add(E.machine(M, { w: 2.4, d: 1.6, h: 2.1 }), -11.2, 0, lineZ);
  const carousel = new THREE.Group();
  carousel.add(E.mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 40), M.steel));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; carousel.add(E.at(E.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10), M.steel), Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6)); }
  add(carousel, -11.2, 1.2, lineZ);
  const capper = add(E.machine(M, { w: 1.6, d: 1.3, h: 2.0 }), -6.6, 0, lineZ);
  const turret = new THREE.Group();
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; turret.add(E.at(E.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 10), M.steelDark), Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3)); }
  turret.add(E.mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 32), M.steel));
  add(turret, -6.6, 1.45, lineZ);
  const labeler = add(E.machine(M, { w: 2.0, d: 1.4, h: 1.9 }), -2.2, 0, lineZ);
  const reel = E.mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 32), M.label); add(reel, -2.6, 1.3, lineZ - 0.3);
  const reelHub = E.mesh(new THREE.BoxGeometry(0.5, 0.13, 0.04), M.paintRed); add(reelHub, -2.6, 1.3, lineZ - 0.3);
  const packer = add(E.machine(M, { w: 3.0, d: 2.0, h: 2.3 }), 7.0, 0, lineZ);
  const pallet = add(E.palletLoad(M), 14.4, 0, lineZ);

  /* bottles riding the belt */
  const bGeo = E.bottleGeometry();
  const bottles = [];
  const capGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.03, 12);
  const labGeo = new THREE.CylinderGeometry(0.0395, 0.0395, 0.08, 20, 1, true);
  for (let i = 0; i < 64; i++) {
    const b = new THREE.Group();
    const glass = E.mesh(bGeo, M.amberGlass); b.add(glass);
    const cap = E.mesh(capGeo, M.cap); b.add(E.at(cap, 0, 0.28, 0));
    const lab = E.mesh(labGeo, M.label, { cast: false }); b.add(E.at(lab, 0, 0.08, 0));
    b.userData = { cap, lab };
    b.position.set(x0 + 0.3 + i * 0.44, conv.userData.y, lineZ);
    scene.add(b); bottles.push(b);
  }

  /* ---- the PLC cabinet and the plant tower light ---- */
  const cab = add(E.cabinet(M, { w: 1.6 }), 17.0, 0, 1.6, -Math.PI / 2);
  tick(cab.userData.lamp);
  const tower = add(E.stackLight(M, { h: 0.8, r: 0.1, pole: 3.2 }), 15.4, 0, -1.4);
  tick(tower);
  [filler, capper, labeler, packer].forEach(m => tick(m.userData.lamp));

  /* ---- piping ---- */
  const P = (pts, o) => tick(add(E.pipe(M, pts, o), 0, 0, 0));
  const yRack = 6.6;
  const pMill = P([[-16.3, 1.4, -6.6], [-16.3, 6.0, -6.6], [-12.2, 6.0, -6.6], [-12.2, cooker.userData.top, -6.6]], { r: 0.12, mat: M.galv, flowColor: LIQ.mash });
  const pTransfer = P([[-12.2, 0.6, -4.9], [-12.2, 0.6, -3.6], [-9.2, 0.6, -3.6], [-9.2, yRack, -3.6], [6.8, yRack, -3.6]], { r: 0.1, flowColor: LIQ.mash });
  const pDrops = fvs.map(v => P([[v.position.x, yRack, -3.6], [v.position.x, yRack, -6.6], [v.position.x, v.userData.top, -6.6]], { r: 0.08, flowColor: LIQ.mash }));
  const pToWell = P([[-7.6, 0.25, -5.3], [-7.6, 0.25, -4.4], [9.6, 0.25, -4.4], [9.6, 0.25, -5.2]], { r: 0.09, flowColor: LIQ.beer });
  const pFeed = P([[9.6, 0.6, -5.2], [9.6, 0.6, -3.6], [10.8, 0.6, -3.6]], { r: 0.08, flowColor: LIQ.beer });
  const pFeedUp = P([[11.4, 0.7, -3.0], [11.4, 7.0, -3.0], [13.2, 7.0, -3.0], [13.2, 7.0, -5.5]], { r: 0.08, flowColor: LIQ.beer });
  const pVapor = P([[13.2, col.userData.top, -6.2], [13.2, 8.6, -6.2], [14.3, 8.6, -6.2]], { r: 0.16, mat: M.copper, flowColor: LIQ.steam });
  const pLowWines = P([[16.9, 8.6, -6.2], [17.4, 8.6, -6.2], [17.4, 7.2, -6.2], [17.4, 7.2, -1.6], [-15.6, 7.2, -1.6], [-15.6, lw.userData.top, 1.9]], { r: 0.07, flowColor: LIQ.lowwines });
  const pCharge = P([[-15.6, 0.5, 2.9], [-15.6, 0.5, 3.6], [-11.4, 0.5, 3.6], [-11.4, 0.5, 3.3]], { r: 0.07, flowColor: LIQ.lowwines });
  const pSafe = P([[-7.4, 0.5, 3.1], [-7.4, 0.5, 3.4], [-3.6, 0.5, 3.4], [-3.6, 1.2, 2.3]], { r: 0.06, flowColor: LIQ.spirit });
  const pHearts = P([[-2.9, 1.0, 1.9], [-1.4, 1.0, 1.9]], { r: 0.06, flowColor: LIQ.spirit });
  const pFill = P([[-0.4, 0.4, 3.0], [-0.4, 0.4, 3.5], [2.2, 0.4, 3.5], [2.2, 3.0, 3.5], [3.6, 3.0, 1.6], [3.6, 2.4, 1.6]], { r: 0.06, flowColor: LIQ.spirit });
  lyne.userData.tick && ticks.push(lyne.userData.tick);
  for (const [x, z] of [[-9.2, -3.6], [0, -3.6], [6.8, -3.6], [17.4, -1.6], [6, -1.6], [-6, -1.6]]) { scene.add(E.pipeStand(M, x, z, z === -1.6 ? 7.1 : yRack - 0.1)); }

  /* ---- live tags ---- */
  const T = (pos, cls) => stage.tag(pos, '', cls);
  const tags = {
    mill: T([-16.3, 3.4, -6.6]), cooker: T([-12.2, cooker.userData.top + 1.6, -6.4]),
    fv: fvs.map(v => T([v.position.x, v.userData.top + 0.35, -6.6])),
    bw: T([9.6, bw.userData.top + 0.4, -6.4]), col: T([13.2, col.userData.top + 0.5, -6.2]),
    lw: T([-15.6, lw.userData.top + 0.5, 1.9]), pot: T([-11.4, pot.userData.neckTop + 0.9, 1.9]),
    safe: T([-3.6, 2.1, 1.9]), sr: T([-0.4, sr.userData.top + 0.4, 1.9]), fill: T([3.6, 3.1, 1.6]),
    wh: T([7.0, 1.4, 1.3]), line: T([-11.2, 2.6, lineZ]), cap: T([-6.6, 2.5, lineZ]), lab: T([-2.2, 2.4, lineZ]), pack: T([7.0, 2.8, lineZ]),
    pallet: T([14.4, 1.4, lineZ])
  };
  const row = (k, v) => `<div class="r"><span>${k}</span><b>${v}</b></div>`;
  const head = (t, st, tone = '') => `<div class="h"><i class="d ${tone}"></i>${t}${st ? `<em>${st}</em>` : ''}</div>`;

  /* ---- animation ---- */
  const motion = { belt: 0, carousel: 0, plant: false, bpm: 0, bottleRun: false, agit: false };
  stage.onFrame((dt, t) => {
    for (const k of ticks) { k(dt, t); }
    if (motion.bottleRun) {
      const v = Math.max(0.15, motion.bpm / 120 * 0.9);
      for (const b of bottles) {
        b.position.x += v * dt;
        if (b.position.x > 6.0) { b.position.x -= 6.0 - x0 - 0.3; }
        const x = b.position.x;
        b.userData.cap.visible = x > -6.6; b.userData.lab.visible = x > -2.2;
        b.visible = x < 6.0;
      }
      carousel.rotation.y += dt * v * 2.2; turret.rotation.y -= dt * v * 3; reel.rotation.x += dt * v * 3; reelHub.rotation.x = reel.rotation.x;
    }
    if (motion.agit) { /* nothing visible inside a closed vessel; the motor glows */ }
  });

  /* ---- live update from the sim ---- */
  function update(s, state) {
    const settings = state.settings || {};
    const estop = s.active.some(a => a.id === 'PLANT_ESTOP');
    const run = s.powered && s.running && s.bool('PL_Running') && !estop;
    const has = id => s.active.some(a => a.id === id);

    const millRun = run && s.bool('MILL_Running');
    mill.userData.setLevel(clamp(s.num('MILL_HopperKg') / 20000));
    millMotor.userData.mat.emissive.set(millRun ? 0x061a0c : 0); millMotor.userData.mat.color.set(has('MILL_CHOKE') ? 0xa3221c : 0x1d4f91);
    pMill.userData.setFlow(millRun);
    tags.mill.set(head('Hammer mill', has('MILL_CHOKE') ? 'CHOKE' : millRun ? 'Running' : 'Idle', has('MILL_CHOKE') ? 'err' : millRun ? 'ok' : '') + row('Rate', `${f(s.num('MILL_Rate'), 0)} kg/h`) + row('Hopper', `${f(s.num('MILL_HopperKg') / 1000, 1)} t`));

    const trip = has('COOK_AGITATOR_TRIP');
    cooker.userData.setLevel(clamp(s.num('COOK_Volume') / 45000));
    cooker.userData.setRun(run && s.bool('COOK_AgitatorRun') && !trip); cooker.userData.setAlarm(trip);
    cooker.userData.setJacket(run && s.num('COOK_SteamFlow') > 0);
    tags.cooker.set(head('Mash cooker', trip ? 'AGITATOR TRIP' : s.tag('COOK_StateText'), trip ? 'err' : run && s.bool('COOK_Running') ? 'ok' : '') + row('Mash', `${f(s.num('COOK_MashTemp'), 1)} / ${f(s.num('COOK_TempSP'), 0)} °C`) + row('Volume', `${f(s.num('COOK_Volume') / 1000, 1)} kL`) + row('pH', f(s.num('COOK_pH'), 1)));
    tags.cooker.el.classList.toggle('err', trip);

    const cap = settings.fermenterCapacityL || 60000;
    const transfer = run && s.num('COOK_State') === 8;
    const dest = s.num('COOK_DestFV');
    pTransfer.userData.setFlow(transfer);
    const coolFail = has('FV_COOLING_FAIL');
    fvs.forEach((v, i) => {
      const n = i + 1, st = s.num(`FV${n}_State`), temp = s.num(`FV${n}_Temp`);
      v.userData.setLevel(s.num(`FV${n}_Volume`) / cap);
      v.userData.setLiquid(st <= 2 ? LIQ.mash : st === 3 ? LIQ.wort : LIQ.beer);
      v.userData.setJacket(s.bool(`FV${n}_CoolingOn`) && !coolFail);
      pDrops[i].userData.setFlow(transfer && dest === n);
      const hot = temp > s.num('SP_FVCoolTemp') + 1.5;
      tags.fv[i].set(head(`FV${n}`, String(s.tag(`FV${n}_StateText`) || FV_STATE[st] || ''), st === 3 ? 'ok' : st === 6 ? 'info' : hot ? 'warn' : '') + row('Temp', `${f(temp, 1)} °C`) + row('ABV', `${f(s.num(`FV${n}_ABV`), 1)} %`));
      tags.fv[i].el.classList.toggle('warn', hot);
    });
    pToWell.userData.setFlow(run && [1, 2, 3, 4, 5, 6].some(n => s.num(`FV${n}_State`) === 5));

    const bsRun = run && s.bool('BS_Running');
    const bsTrip = has('BS_FEED_PUMP_TRIP') || s.num('BS_State') === 3;
    const feed = s.num('BS_FeedRate');
    bw.userData.setLevel(clamp(s.num('BW_Level') / 100));
    tags.bw.set(head('Beer well') + row('Volume', `${f(s.num('BW_Volume') / 1000, 1)} kL`) + row('ABV', `${f(s.num('BW_ABV'), 1)} %`));
    feedPump.userData.setRun(bsRun && feed > 0); feedPump.userData.setAlarm(bsTrip);
    pFeed.userData.setFlow(bsRun && feed > 0, feed / 60); pFeedUp.userData.setFlow(bsRun && feed > 0, feed / 60);
    col.userData.setRun(bsRun);
    pVapor.userData.setFlow(bsRun, 2);
    pLowWines.userData.setFlow(bsRun && s.num('BS_LowWinesFlow') > 0);
    tags.col.set(head('Beer still', bsTrip ? 'FEED TRIP' : s.tag('BS_StateText'), bsTrip ? 'err' : bsRun ? 'ok' : '') + row('Top / base', `${f(s.num('BS_TopTemp'), 1)} / ${f(s.num('BS_BaseTemp'), 1)} °C`) + row('Feed', `${f(feed, 0)} L/min`) + row('ΔP', `${f(s.num('BS_ColumnDP'), 1)} kPa`));

    const cut = s.num('DBL_Cut');
    const dblRun = run && cut >= 2 && cut <= 5, onCut = run && cut >= 3 && cut <= 5, hearts = onCut && cut === 4;
    lw.userData.setLevel(clamp(s.num('LW_Volume') / 6000));
    tags.lw.set(head('Low wines') + row('Volume', `${f(s.num('LW_Volume'), 0)} L`) + row('ABV', `${f(s.num('LW_ABV'), 1)} %`));
    pCharge.userData.setFlow(run && cut === 1);
    pot.userData.setRun(dblRun);
    lyne.userData.setFlow(dblRun, 2);
    tags.pot.set(head('Doubler', String(s.tag('DBL_CutText') || ''), hearts ? 'ok' : onCut ? 'warn' : '') + row('Pot', `${f(s.num('DBL_PotTemp'), 1)} °C`) + row('Run', `${s.num('DBL_RunNumber')} · ${f(s.num('DBL_RunMinutes'), 0)} min`));
    pSafe.userData.setFlow(onCut); pSafe.userData.setColor(hearts ? LIQ.spirit : LIQ.heads);
    jarMat.color.set(hearts ? LIQ.spirit : LIQ.heads);
    jar.scale.y = onCut ? 1 : 0.4;
    tags.safe.set(head('Spirit safe', String(s.tag('DBL_CutText') || ''), hearts ? 'ok' : onCut ? 'warn' : '') + row('Proof', `${f(s.num('DBL_SafeProof'), 0)}°`) + row('Flow', `${f(s.num('DBL_SafeFlow'), 1)} L/min`));
    pHearts.userData.setFlow(hearts);
    sr.userData.setLevel(clamp(s.num('SR_Volume') / 2000));
    tags.sr.set(head('Receiver') + row('Volume', `${f(s.num('SR_Volume'), 0)} L`) + row('Proof', `${f(s.num('SR_Proof'), 1)}°`));

    const filling = run && s.bool('FILL_Filling');
    const scaleFault = has('FILL_SCALE_FAULT');
    pFill.userData.setFlow(filling);
    fillHead.position.y = filling ? 1.35 : 2.2;
    tags.fill.set(head('Barrel fill', scaleFault ? 'SCALE FAULT' : s.tag('FILL_StateText'), scaleFault ? 'err' : filling ? 'ok' : '') + row('Fill', `${f(s.num('FILL_FillPct'), 0)} %`) + row('Entry', `${f(s.num('FILL_EntryProof'), 0)}°`));
    tags.wh.set(head('Rickhouse') + row('In bond', `${f(s.num('WH_BarrelsInBond'), 0)} bbl`) + row('Avg age', `${f(s.num('WH_AvgAgeYears'), 1)} y`));

    const bt = s.num('BT_State');
    const lineRun = run && s.bool('BT_Running') && bt === 1;
    const labJam = has('BT_LABELER_JAM'), capFault = has('BT_CAPPER_FAULT');
    motion.bottleRun = lineRun && !labJam && !capFault; motion.bpm = s.num('BT_BPM');
    const lamp = (m, fault, on) => m.userData.lamp.userData.set(fault ? { red: 'blink' } : on ? { green: 'on' } : { amber: 'on' });
    lamp(filler, false, lineRun); lamp(capper, capFault, lineRun); lamp(labeler, labJam, lineRun); lamp(packer, false, lineRun);
    capper.userData.setAlarm(capFault); labeler.userData.setAlarm(labJam);
    tags.line.set(head('Filler', s.tag('BT_StateText'), lineRun ? 'ok' : '') + row('Speed', `${f(s.num('BT_BPM'), 0)} / ${f(s.num('SP_BottlingBPM'), 0)} bpm`) + row('OEE', `${f(s.num('BT_OEE'), 1)} %`));
    tags.cap.set(head('Capper', capFault ? 'FAULT' : '', capFault ? 'err' : lineRun ? 'ok' : ''));
    tags.lab.set(head('Labeler', labJam ? 'JAM' : '', labJam ? 'err' : lineRun ? 'ok' : '') + row('Rejects', s.num('BT_LabelRejects')));
    tags.pack.set(head('Case packer', '', lineRun ? 'ok' : '') + row('Cases', s.num('BT_Cases')) + row('Good', s.num('BT_GoodBottles')));
    tags.pallet.set(head('Pallet', `${s.num('BT_Cases') % 27} / 27`));
    pallet.userData.setLayers(1 + Math.floor((s.num('BT_Cases') % 27) / 9));
    tags.cap.el.classList.toggle('err', capFault); tags.lab.el.classList.toggle('err', labJam);

    tower.userData.set(s.stack); cab.userData.lamp.userData.set(s.stack);
  }

  return { update, pick: { cooker: 'SP_CookGrainKg', column: 'SP_BeerFeedLpm', safe: 'SP_HeartsCutABV' } };
}
