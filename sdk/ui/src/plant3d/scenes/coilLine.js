/*
 * The steel service center (coil-line) as a 3D floor: every processing line the plant runs, found from its tags
 * (<unit>_Status_StateName): slitters (SL..), cut-to-length lines (CTL..) and roll formers (RF..). Each line runs
 * left to right on its own bay: coil car and payoff mandrel with the coil shrinking as it unwinds, then
 *   slitter          leveler, slitter head with the knife arbors, scrap winders, loop pit, tension stand, recoiler
 *   cut-to-length    leveler, servo feed, flying shear, stacker with the sheet pile growing
 *   roll former      pre-punch, a row of forming stands, cut-off shear, run-out table, stacker and bundler
 * Coils turn at the line speed, the strip carries a moving sheen, lamps follow the line state.
 */
import * as THREE from 'three';
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head, textTone } from '../kit.js';

export const SIZE = [48, 28];
const SLOTS = [['SL', 2], ['CTL', 2], ['RF', 3]];
const X0 = -22, X1 = 22;

function coilMesh(M, r = 0.9, w = 1.2) {
  const g = new THREE.Group();
  const body = E.mesh(new THREE.CylinderGeometry(r, r, w, 40), M.steel); body.rotation.x = Math.PI / 2; g.add(body);
  const eye = E.mesh(new THREE.CylinderGeometry(0.31, 0.31, w + 0.02, 24), M.black, { cast: false }); eye.rotation.x = Math.PI / 2; g.add(eye);
  const band = E.mesh(new THREE.BoxGeometry(0.06, r * 2 + 0.02, w * 0.2), M.steelDark); g.add(band);
  g.userData.body = body; g.userData.band = band;
  g.userData.setR = rr => { const s = Math.max(0.36, rr) / r; body.scale.set(s, 1, s); band.scale.y = s; };
  return g;
}
function stand(M, w = 1.6, h = 1.6, paint) {
  const g = new THREE.Group(), p = paint || M.paintBlue;
  for (const z of [-w / 2, w / 2]) { g.add(E.at(E.mesh(new THREE.BoxGeometry(0.5, h, 0.25), p), 0, h / 2, z)); }
  g.add(E.at(E.mesh(new THREE.BoxGeometry(0.5, 0.25, w + 0.25), p), 0, h, 0));
  const rolls = [];
  for (const y of [0.85, 1.15]) { const r = E.mesh(new THREE.CylinderGeometry(0.13, 0.13, w - 0.2, 20), M.steel); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); rolls.push(r); }
  g.userData.rolls = rolls;
  return g;
}

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 12));
  /* overhead crane runway */
  for (const z of [-D / 2 + 1, D / 2 - 1]) { add(E.mesh(new THREE.BoxGeometry(W - 2, 0.5, 0.4), M.yellow), 0, 9.5, z); }
  const crane = add(E.mesh(new THREE.BoxGeometry(0.6, 0.6, D - 2), M.yellow), -10, 9.9, 0);
  const bay = new THREE.MeshStandardMaterial({ color: 0x4a5056, roughness: 0.85 });
  const sheen = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.18, metalness: 0.95 });

  const lines = [];
  let zi = 0;
  for (const [type, n] of SLOTS) {
    for (let i = 0; i < n; i++) {
      const z = -14 + zi * 4.6; zi++;
      const g = new THREE.Group(); add(g, 0, 0, z);
      const parts = [];
      const P = o => { g.add(o); parts.push(o); return o; };
      P(E.at(E.mesh(new THREE.BoxGeometry(X1 - X0, 0.04, 3.4), bay, { cast: false }), 0, 0.02, 0));
      for (const zz of [-1.7, 1.7]) { P(E.at(E.mesh(new THREE.BoxGeometry(X1 - X0, 0.045, 0.1), M.yellow, { cast: false }), 0, 0.025, zz)); }
      /* coil storage saddle and payoff */
      const store = P(E.at(coilMesh(M, 0.8, 1.1), X0 + 0.6, 0.85, 0));
      P(E.at(E.mesh(new THREE.BoxGeometry(1.8, 0.4, 1.6), M.steelDark), X0 + 0.6, 0.2, 0));
      const payBase = P(E.at(E.mesh(new THREE.BoxGeometry(1.4, 1.2, 2.0), M.paintBlue), X0 + 3.2, 0.6, -0.9));
      const coil = P(E.at(coilMesh(M, 0.95, 1.3), X0 + 3.2, 1.45, 0.2));
      let x = X0 + 5.6;
      const rolls = [], lampHost = { userData: {} };
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1, 0.012, 1.15), sheen); strip.castShadow = false; strip.receiveShadow = true;
      let stripEnd = X1 - 3;
      if (type === 'SL') {
        const lev = P(E.at(stand(M, 1.6, 1.8), x, 0, 0)); rolls.push(...lev.userData.rolls); x += 2.4;
        const head2 = P(E.at(stand(M, 1.8, 2.0, M.paintGreen), x, 0, 0)); rolls.push(...head2.userData.rolls);
        for (const zz of [-1.6, 1.6]) { const w2 = P(E.at(coilMesh(M, 0.35, 0.2), x + 1.2, 0.6, zz)); }
        x += 2.8;
        P(E.at(E.mesh(new THREE.BoxGeometry(5, 0.1, 2.2), M.steelDark), x + 2.5, -0.02, 0));   /* loop pit edge */
        const loop = P(E.at(E.mesh(new THREE.BoxGeometry(5, 0.02, 1.1), sheen), x + 2.5, 0.0, 0)); x += 5.6;
        const ten = P(E.at(stand(M, 1.6, 1.6), x, 0, 0)); rolls.push(...ten.userData.rolls); x += 2.6;
        const rec = P(E.at(coilMesh(M, 0.6, 1.2), X1 - 2.2, 1.45, 0));
        P(E.at(E.mesh(new THREE.BoxGeometry(1.2, 1.2, 0.6), M.paintBlue), X1 - 2.2, 0.6, -0.9));
        stripEnd = X1 - 2.2;
        lines.push({ type, z, g, parts, coil, store, rolls, rec, loop, strip, items: [] });
      } else if (type === 'CTL') {
        const lev = P(E.at(stand(M, 1.6, 1.8), x, 0, 0)); rolls.push(...lev.userData.rolls); x += 2.2;
        const feed = P(E.at(stand(M, 1.5, 1.4, M.paintGreen), x, 0, 0)); rolls.push(...feed.userData.rolls); x += 2.2;
        const shear = P(E.at(E2.press(M, { w: 2.2, h: 2.8 }), x + 0.6, 0, 0)); x += 2.6;
        stripEnd = x - 2.0;
        P(E.at(E.mesh(new THREE.BoxGeometry(X1 - x - 1, 0.7, 1.6), M.steelDark), (x + X1 - 1) / 2, 0.35, 0));
        const pile = P(E.at(E.mesh(new THREE.BoxGeometry(3, 1, 1.25), sheen), X1 - 3, 0.75, 0));
        const sheets = [0, 1, 2].map(j => P(E.at(E.mesh(new THREE.BoxGeometry(2.4, 0.02, 1.2), sheen), x + j * 3, 0.73, 0)));
        lines.push({ type, z, g, parts, coil, store, rolls, shear, pile, sheets, sx0: x, strip, items: [] });
      } else {
        const punch = P(E.at(E2.press(M, { w: 1.8, h: 2.4 }), x + 0.4, 0, 0)); x += 2.4;
        for (let j = 0; j < 10; j++) { const st = P(E.at(stand(M, 1.4, 1.3, M.paintBlue), x + j * 0.9, 0, 0)); rolls.push(...st.userData.rolls); }
        x += 9.6;
        const shear = P(E.at(E2.press(M, { w: 1.8, h: 2.4 }), x + 0.4, 0, 0)); x += 2.0;
        stripEnd = x - 1.6;
        P(E.at(E.mesh(new THREE.BoxGeometry(X1 - x - 2.2, 0.7, 1.4), M.steelDark), (x + X1 - 2.2) / 2, 0.35, 0));
        const panelMat = new THREE.MeshStandardMaterial({ color: 0x6f8794, roughness: 0.3, metalness: 0.8 });
        const panelGeo = new THREE.BoxGeometry(2.4, 0.05, 1.0);
        const sheets = [0, 1].map(j => P(E.at(E.mesh(panelGeo, panelMat), x + j * 3, 0.73, 0)));
        const bundle = P(E.at(E.mesh(new THREE.BoxGeometry(2.6, 0.5, 1.1), panelMat), X1 - 1.2, 0.35, 0));
        lines.push({ type, z, g, parts, coil, store, rolls, shear, punch, sheets, sx0: x, bundle, panelMat, strip, items: [] });
      }
      const L = lines[lines.length - 1];
      const sx = X0 + 3.2;
      strip.scale.x = stripEnd - sx; strip.position.set((sx + stripEnd) / 2, 1.0, 0); g.add(strip);
      L.lampObj = P(E.at(E.stackLight(M, { h: 0.5, r: 0.07, pole: 2.6 }), X0 + 5, 0, -1.6));
      L.cab = P(E.at(E.cabinet(M, { w: 1.6, h: 2.0 }), X0 + 7.5, 0, -1.8));
      L.tag = tag([-8, 3.4, z]);
      L.v = 0; L.ph = 0;
    }
  }

  k.onFrame((dt, tm) => {
    crane.position.x = -10 + Math.sin(tm * 0.05) * 14;
    for (const L of lines) {
      if (!L.g.visible) { continue; }
      const v = L.v;
      L.coil.userData.body.rotation.y += dt * v * 1.2; L.coil.userData.band.rotation.z -= dt * v * 1.2;
      for (const r of L.rolls) { r.rotation.y += dt * v * 6; }
      L.strip.material.emissive?.setScalar(0);
      if (L.rec) { L.rec.userData.body.rotation.y += dt * v * 1.4; L.rec.userData.band.rotation.z -= dt * v * 1.4; }
      if (L.sheets) {
        for (const s of L.sheets) { if (v) { s.position.x += dt * v * 1.2; if (s.position.x > X1 - 3) { s.position.x = L.sx0; } } }
      }
      if (L.shear) { L.shear.userData.setSpm(v ? 20 + v * 30 : 0); }
      if (L.punch) { L.punch.userData.setSpm(v ? 30 + v * 30 : 0); }
    }
  });

  function update(s, state) {
    const ids = new Set((state?.tags || []).map(t => t.id.split('_')[0]));
    const units = { SL: [], CTL: [], RF: [] };
    for (const u of [...ids].sort()) { const m = u.match(/^(SL|CTL|RF)\d+$/); if (m) { units[m[1]].push(u); } }
    const n = id => s.num(id), tx = id => s.tag(id);
    const idx = { SL: 0, CTL: 0, RF: 0 };
    const shown = lines.filter(L => units[L.type][lines.filter(x => x.type === L.type).indexOf(L)]);
    shown.forEach((L, i) => { const z = (i - (shown.length - 1) / 2) * 5.2; L.g.position.z = z; L.tag.pos.set(-8, 3.4, z); });
    for (const L of lines) {
      const u = units[L.type][idx[L.type]++];
      L.g.visible = !!u; L.tag.hidden = !u;
      if (!u) { continue; }
      const st = String(tx(`${u}_Status_StateName`) || ''), speed = n(`${u}_LineSpeed`);
      const run = s.powered && s.running && /run|produc/i.test(st) && speed > 0.05;
      L.v = run ? clamp(speed / 60, 0.15, 1.5) : 0;
      const tn = /maint|down|fault|break/i.test(st) ? (/maint/i.test(st) ? 'warn' : 'err') : textTone(st);
      L.lampObj.userData.set(s.powered ? { [tn === 'err' ? 'red' : tn === 'warn' ? 'amber' : run ? 'green' : 'blue']: tn === 'err' ? 'blink' : 'on' } : {});
      lamp(L.cab, tn === 'info' ? '' : tn);
      const od = n(`${u}_PAYOFF_CoilOd`), kg = n(`${u}_PAYOFF_RemainingKg`);
      L.coil.visible = kg > 0 || run;
      L.coil.userData.setR(clamp((od || 1500) / 1600, 0.35, 1.0) * 0.95);
      L.strip.visible = kg > 0 || run;
      if (L.rec) { L.rec.userData.setR(clamp(n(`${u}_RECOILER_RecoilOd`) / 1600, 0.36, 1) * 0.9); }
      if (L.pile) { const h = clamp(n(`${u}_STACKER_StackHeight`) / 400, 0.02, 1); L.pile.scale.y = h; L.pile.position.y = 0.7 + h / 2; }
      if (L.sheets) { L.sheets.forEach(sh => { sh.visible = run; }); }
      if (L.bundle) { L.bundle.scale.y = clamp(n(`${u}_Bundle_Pieces`) / 40, 0.05, 1); }
      const kind = { SL: 'Slitter', CTL: 'Cut-to-length', RF: 'Roll former' }[L.type];
      const reason = tx(`${u}_Status_Reason`);
      const extra = L.type === 'SL' ? row('Mults · loop', `${f(n(`${u}_HEAD_Mults`), 0)} · ${f(n(`${u}_LOOP_LoopDepth`), 1)} m`) + row('Gauge', `${f(n(`${u}_GAUGE_Thickness`), 2)} mm`)
        : L.type === 'CTL' ? row('Feed · SPM', `${f(n(`${u}_FEED_FeedLength`), 0)} mm · ${f(n(`${u}_StrokesPerMin`), 0)}`) + row('Stack', `${f(n(`${u}_STACKER_StackCount`), 0)} sheets`)
          : row('Profile', String(tx(`${u}_Roof_ProfileCode`) || '—')) + row('Bundle', `${f(n(`${u}_Bundle_Pieces`), 0)} pcs · #${f(n(`${u}_Bundle_Number`), 0)}`);
      setTag(L.tag, head(`${u} ${kind}`, st + (reason ? ` · ${String(reason).replace(/_/g, ' ').toLowerCase()}` : ''), run ? 'ok' : tn) + row('Speed', `${f(speed, 1)} m/min`) + row('Coil', `${tx(`${u}_Status_UowId`) || '—'} · ${f(kg, 0)} kg left`) + extra + row('Good · scrap', `${f(n(`${u}_Status_GoodCount`), 0)} · ${f(n(`${u}_Status_ScrapCount`), 0)}`), tn === 'err' ? 'err' : tn === 'warn' ? 'warn' : '');
    }
  }
  return { update, pick: {} };
}
