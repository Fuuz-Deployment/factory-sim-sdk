/*
 * equipment.js: procedural plant equipment for the 3D floor, built to real proportions (meters):
 * process vessels with dished heads, legs, nozzles and a level sight tube; copper columns and pot stills; pipes with
 * elbows and a moving flow; pumps with motor, coupling guard and volute; conveyors with moving product; guarded
 * machines; oak barrels; control cabinets; tower lights; the building shell.
 *
 * Every builder returns a THREE.Group. Parts that change with the live state are exposed on group.userData
 * (setLevel, setRun, setAlarm, ...), so a scene only calls those from its update().
 */
import * as THREE from 'three';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const mesh = (geo, mat, { cast = true, receive = true } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; return m; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

/* ---------- building ---------- */
export function building(M, W, D, H = 7) {
  const g = new THREE.Group();
  const floor = mesh(new THREE.PlaneGeometry(W, D), M.floor, { cast: false });
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);
  /* back and left walls, seen from inside; a concrete kerb along their foot */
  const back = mesh(new THREE.PlaneGeometry(W, H), M.wall, { cast: false });
  g.add(at(back, 0, H / 2, -D / 2));
  const left = mesh(new THREE.PlaneGeometry(D, H), M.wall, { cast: false });
  left.rotation.y = Math.PI / 2;
  g.add(at(left, -W / 2, H / 2, 0));
  g.add(at(mesh(new THREE.BoxGeometry(W, 0.5, 0.25), M.wallBase), 0, 0.25, -D / 2 + 0.125));
  g.add(at(mesh(new THREE.BoxGeometry(0.25, 0.5, D), M.wallBase), -W / 2 + 0.125, 0.25, 0));
  /* steel columns along the walls */
  for (let x = -W / 2 + 6; x < W / 2; x += 8) { g.add(at(mesh(new THREE.BoxGeometry(0.35, H, 0.35), M.paintBlue), x, H / 2, -D / 2 + 0.25)); }
  for (let z = -D / 2 + 6; z < D / 2; z += 8) { g.add(at(mesh(new THREE.BoxGeometry(0.35, H, 0.35), M.paintBlue), -W / 2 + 0.25, H / 2, z)); }
  return g;
}

/* painted floor marking: a rectangle outline of width w */
export function walkway(M, x0, z0, x1, z1, w = 0.12, mat = M.walkway) {
  const g = new THREE.Group();
  const seg = (cx, cz, sx, sz) => { const m = mesh(new THREE.BoxGeometry(sx, 0.005, sz), mat, { cast: false }); g.add(at(m, cx, 0.003, cz)); };
  seg((x0 + x1) / 2, z0, x1 - x0, w); seg((x0 + x1) / 2, z1, x1 - x0, w);
  seg(x0, (z0 + z1) / 2, w, z1 - z0); seg(x1, (z0 + z1) / 2, w, z1 - z0);
  return g;
}

/* ---------- vessels ---------- */
function vesselProfile(r, h, top, bottom) {
  const pts = [];
  const hd = r * 0.32;
  if (bottom === 'cone') { pts.push(V(0.06, -r * 0.7)); }
  else { for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push(V(Math.max(0.02, r * Math.sin(a)), -hd * Math.cos(a))); } }
  pts.push(V(r, 0), V(r, h));
  if (top === 'dish') { for (let i = 1; i <= 10; i++) { const a = Math.PI / 2 - (i / 10) * Math.PI / 2; pts.push(V(Math.max(0.02, r * Math.sin(a)), h + hd * Math.cos(a))); } }
  else if (top === 'cone') { pts.push(V(0.2, h + r * 0.5)); }
  else { pts.push(V(r - 0.02, h), V(r - 0.04, h - 0.05)); }
  return pts;
}

/*
 * A process vessel: shell (lathe), weld seams, legs or skirt, top manway and nozzles, and a sight tube on the
 * front whose liquid follows setLevel(0..1). opts: { r, h, top: 'dish'|'cone'|'open', bottom: 'dish'|'cone',
 * legH, mat, liquid, jacket, agitator }
 */
export function vessel(M, { r = 1, h = 3, top = 'dish', bottom = 'dish', legH = 0.9, mat = M.steel, liquid = 0xc99a4a, jacket = false, agitator = false, insulated = false } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const shell = mesh(new THREE.LatheGeometry(vesselProfile(r, h, top, bottom), 64), mat);
  body.add(shell);
  /* circumferential weld seams */
  const seamMat = M.steelDark;
  for (let y = 0.02; y <= h; y += Math.max(0.9, h / 3)) { body.add(at(mesh(new THREE.TorusGeometry(r + 0.004, 0.012, 6, 64), seamMat, { cast: false }), 0, y, 0)).children.at(-1).rotation.x = Math.PI / 2; }
  if (insulated) { for (let y = h * 0.15; y < h; y += h * 0.22) { const b = mesh(new THREE.TorusGeometry(r + 0.03, 0.025, 6, 64), M.galv, { cast: false }); b.rotation.x = Math.PI / 2; body.add(at(b, 0, y, 0)); } }
  if (jacket) {
    const jm = M.steel.clone(); jm.color.set(0x8f969c); jm.roughness = 0.35;
    const j = mesh(new THREE.CylinderGeometry(r + 0.05, r + 0.05, h * 0.55, 64, 1, true), jm);
    body.add(at(j, 0, h * 0.35, 0));
    g.userData.jacket = jm;
  }
  /* liquid surface for an open top */
  if (top === 'open') {
    const lm = M.liquid(liquid);
    const surf = mesh(new THREE.CircleGeometry(r - 0.05, 48), lm, { cast: false });
    surf.rotation.x = -Math.PI / 2;
    body.add(surf);
    g.userData.surface = surf; g.userData.surfaceMat = lm;
  } else {
    /* manway and nozzles on the head */
    const yTop = h + (top === 'dish' ? r * 0.32 : r * 0.5);
    body.add(at(mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.18, 32), mat), r * 0.35, h + r * 0.22, 0));
    body.add(at(mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.05, 32), M.steelDark), r * 0.35, h + r * 0.32, 0));
    body.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 16), mat), -r * 0.4, h + r * 0.25, r * 0.2));
    body.add(at(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16), M.steelDark), -r * 0.4, h + r * 0.42, r * 0.2));
    if (agitator) {
      const drive = new THREE.Group();
      drive.add(at(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 24), M.steelDark), 0, 0.12, 0));
      const motor = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.6, 32), M.paintBlue.clone());
      drive.add(at(motor, 0, 0.55, 0));
      for (let i = 0; i < 16; i++) { const f = mesh(new THREE.BoxGeometry(0.02, 0.5, 0.05), motor.material); const a = i / 16 * Math.PI * 2; f.position.set(Math.cos(a) * 0.27, 0.55, Math.sin(a) * 0.27); f.rotation.y = -a; drive.add(f); }
      drive.add(at(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 24), M.black), 0, 0.9, 0));
      body.add(at(drive, 0, yTop - 0.02, 0));
      g.userData.motorMat = motor.material;
    }
  }
  /* legs with base plates (or a skirt for short vessels) */
  const legs = new THREE.Group();
  const lowest = bottom === 'cone' ? r * 0.7 : r * 0.32;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, lx = Math.cos(a) * r * 0.82, lz = Math.sin(a) * r * 0.82;
    legs.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.06, legH + lowest * 0.6, 12), mat), lx, (legH + lowest * 0.6) / 2, lz));
    legs.add(at(mesh(new THREE.BoxGeometry(0.22, 0.02, 0.22), M.steelDark), lx, 0.01, lz));
  }
  g.add(legs);
  body.position.y = legH + lowest;
  g.add(body);
  /* sight tube on the front quarter, facing the camera */
  const a = Math.PI / 4, tx = Math.cos(a) * (r + 0.09), tz = Math.sin(a) * (r + 0.09);
  const th = h * 0.86, ty = body.position.y + h * 0.07;
  const tube = mesh(new THREE.CylinderGeometry(0.035, 0.035, th, 12), M.glass, { cast: false });
  g.add(at(tube, tx, ty + th / 2, tz));
  const lq = mesh(new THREE.CylinderGeometry(0.026, 0.026, 1, 10), M.liquid(liquid), { cast: false });
  lq.geometry.translate(0, 0.5, 0);
  g.add(at(lq, tx, ty, tz));
  for (const yy of [ty - 0.04, ty + th + 0.04]) { g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12), M.steelDark), tx, yy, tz)); }
  const level = { v: 0 };
  g.userData.setLevel = v => {
    v = Math.max(0, Math.min(1, v || 0)); level.v = v;
    lq.scale.y = Math.max(0.001, th * v); lq.visible = v > 0.005;
    if (g.userData.surface) { g.userData.surface.position.y = Math.max(0.03, h * v); g.userData.surface.visible = v > 0.01; }
  };
  g.userData.setLiquid = c => { lq.material.color.set(c); g.userData.surfaceMat?.color.set(c); };
  g.userData.setRun = on => { if (g.userData.motorMat) { g.userData.motorMat.emissive.set(on ? 0x0a2a10 : 0x000000); } };
  g.userData.setAlarm = on => { if (g.userData.motorMat) { g.userData.motorMat.color.set(on ? 0xa3221c : 0x1d4f91); } };
  g.userData.setJacket = on => { g.userData.jacket?.color.set(on ? 0xb4c6d4 : 0x8f969c); };
  g.userData.top = body.position.y + h + (top === 'dish' ? r * 0.32 : 0);
  g.userData.setLevel(0.5);
  return g;
}

/* a copper column with flanged sections and brass-ringed sight ports */
export function column(M, { r = 0.6, h = 9 } = {}) {
  const g = new THREE.Group();
  const base = 0.6;
  g.add(at(mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.15, base, 48), M.steelDark), 0, base / 2, 0));
  const shell = mesh(new THREE.LatheGeometry(vesselProfile(r, h, 'dish', 'dish'), 64), M.copper);
  g.add(at(shell, 0, base + r * 0.32, 0));
  const ports = [];
  for (let y = 1.1; y < h; y += 1.25) {
    const f = mesh(new THREE.TorusGeometry(r + 0.03, 0.035, 8, 64), M.copper); f.rotation.x = Math.PI / 2;
    g.add(at(f, 0, base + r * 0.32 + y, 0));
    const pa = Math.PI / 4, px = Math.cos(pa) * (r + 0.01), pz = Math.sin(pa) * (r + 0.01);
    const ring = mesh(new THREE.TorusGeometry(0.13, 0.03, 10, 24), M.brass);
    ring.position.set(px, base + r * 0.32 + y + 0.6, pz); ring.lookAt(px * 3, ring.position.y, pz * 3);
    const glow = new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xffb060, emissiveIntensity: 0, roughness: 0.2 });
    const disc = mesh(new THREE.CircleGeometry(0.12, 24), glow, { cast: false });
    disc.position.copy(ring.position); disc.lookAt(px * 3, ring.position.y, pz * 3);
    g.add(ring, disc); ports.push(glow);
  }
  g.userData.top = base + r * 0.32 + h + r * 0.32;
  g.userData.setRun = on => ports.forEach((p, i) => { p.emissiveIntensity = on ? 0.9 + (i % 2) * 0.3 : 0; });
  return g;
}

/* a copper pot still (doubler): onion pot, neck, lyne arm start */
export function potStill(M, { r = 1.3 } = {}) {
  const g = new THREE.Group();
  const pts = [V(0.02, 0), V(r * 0.7, 0.02), V(r * 0.98, r * 0.4), V(r, r * 0.8), V(r * 0.9, r * 1.25), V(r * 0.6, r * 1.55), V(r * 0.28, r * 1.75), V(r * 0.24, r * 2.4), V(r * 0.2, r * 2.6), V(0.02, r * 2.62)];
  const pot = mesh(new THREE.LatheGeometry(pts, 64), M.copper);
  g.add(at(pot, 0, 0.7, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.9, 0.7, 48), M.black), 0, 0.35, 0));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(at(mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), M.brass), Math.cos(a) * r * 0.99, 0.7 + r * 0.8, Math.sin(a) * r * 0.99)); }
  /* sight glass on the pot */
  const sg = mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 24), M.brass);
  const sa = Math.PI / 4; sg.position.set(Math.cos(sa) * r * 0.97, 0.7 + r * 0.55, Math.sin(sa) * r * 0.97); sg.lookAt(sg.position.x * 3, sg.position.y, sg.position.z * 3);
  const glow = new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.2 });
  const disc = mesh(new THREE.CircleGeometry(0.15, 24), glow, { cast: false });
  disc.position.copy(sg.position); disc.lookAt(sg.position.x * 3, sg.position.y, sg.position.z * 3);
  g.add(sg, disc);
  g.userData.neckTop = 0.7 + r * 2.6;
  g.userData.setRun = on => { glow.emissiveIntensity = on ? 1.1 : 0; };
  return g;
}

/* ---------- piping ---------- */
/* pipe(points [[x,y,z],...], { r, mat, flowColor }): straight runs with elbows; userData.setFlow(on, speed) */
export function pipe(M, points, { r = 0.07, mat = M.steel, flowColor = 0xe8d9a8 } = {}) {
  const g = new THREE.Group();
  const flowMat = M.flow(flowColor);
  flowMat.alphaMap.repeat.set(1, 1);
  const pts = points.map(p => new THREE.Vector3(...p));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
    if (len < 1e-3) { continue; }
    const dir = b.clone().sub(a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
    const tube = mesh(new THREE.CylinderGeometry(r, r, len, 20, 1, true), mat);
    tube.position.copy(a).add(b).multiplyScalar(0.5); tube.quaternion.copy(q);
    g.add(tube);
    const fg = new THREE.CylinderGeometry(r * 1.06, r * 1.06, len, 12, 1, true);
    const uv = fg.attributes.uv; for (let k = 0; k < uv.count; k++) { uv.setY(k, uv.getY(k) * len * 1.2); }
    const flow = mesh(fg, flowMat, { cast: false, receive: false });
    flow.position.copy(tube.position); flow.quaternion.copy(q);
    g.add(flow);
    /* flanges every few meters */
    for (let d = 2.5; d < len - 0.3; d += 3) { const fl = mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, 0.04, 20), M.steelDark); fl.position.copy(a).addScaledVector(dir, d); fl.quaternion.copy(q); g.add(fl); }
  }
  for (let i = 1; i < pts.length - 1; i++) { g.add(at(mesh(new THREE.SphereGeometry(r * 1.05, 16, 12), mat), pts[i].x, pts[i].y, pts[i].z)); }
  const state = { on: false, speed: 1 };
  flowMat.visible = false;
  g.userData.setFlow = (on, speed = 1) => { state.on = !!on; state.speed = speed; flowMat.visible = !!on; };
  g.userData.setColor = c => flowMat.color.set(c);
  g.userData.tick = dt => { if (state.on) { flowMat.alphaMap.offset.y -= dt * 1.4 * state.speed; } };
  return g;
}

/* pipe support: a steel T stand under an overhead run */
export function pipeStand(M, x, z, y) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.BoxGeometry(0.15, y, 0.15), M.paintBlue), x, y / 2, z));
  g.add(at(mesh(new THREE.BoxGeometry(0.15, 0.12, 1.2), M.paintBlue), x, y + 0.06, z));
  return g;
}

/* ---------- rotating equipment ---------- */
/* motor: a finned TEFC motor along +x, fan cover, terminal box */
export function motor(M, { len = 0.7, r = 0.22, paint } = {}) {
  const g = new THREE.Group();
  const mat = (paint || M.paintBlue).clone();
  const body = mesh(new THREE.CylinderGeometry(r, r, len, 32), mat);
  body.rotation.z = Math.PI / 2; g.add(body);
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; const f = mesh(new THREE.BoxGeometry(len * 0.92, 0.025, 0.05), mat); f.position.set(0, Math.cos(a) * (r + 0.02), Math.sin(a) * (r + 0.02)); f.rotation.x = a; g.add(f); }
  const fan = mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.16, 32), M.black); fan.rotation.z = Math.PI / 2; g.add(at(fan, -len / 2 - 0.08, 0, 0));
  g.add(at(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.18), mat), 0, r + 0.08, 0));
  g.add(at(mesh(new THREE.BoxGeometry(len * 0.8, 0.06, r * 2.2), M.black), 0, -r - 0.03, 0));
  g.userData.mat = mat;
  return g;
}

/* centrifugal pump set on a baseplate: motor, yellow coupling guard, volute and nozzles */
export function pump(M) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.BoxGeometry(1.5, 0.12, 0.55), M.steelDark), 0, 0.06, 0));
  const mo = motor(M, { len: 0.6, r: 0.18 });
  g.add(at(mo, -0.38, 0.34, 0));
  g.add(at(mesh(new THREE.BoxGeometry(0.28, 0.24, 0.3), M.yellow), 0.08, 0.3, 0));
  const volute = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 32), M.steel); volute.rotation.z = Math.PI / 2;
  g.add(at(volute, 0.45, 0.36, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 16), M.steel), 0.45, 0.68, 0));
  const inlet = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.25, 16), M.steel); inlet.rotation.z = Math.PI / 2; g.add(at(inlet, 0.66, 0.36, 0));
  g.userData.setRun = on => mo.userData.mat.emissive.set(on ? 0x061a0c : 0);
  g.userData.setAlarm = on => mo.userData.mat.color.set(on ? 0xa3221c : 0x1d4f91);
  return g;
}

/* ---------- material handling ---------- */
/* a belt conveyor along +x from x0 to x1 at height y; userData.speed is meters per second of the belt */
export function conveyor(M, x0, x1, { y = 0.9, w = 0.45 } = {}) {
  const g = new THREE.Group();
  const L = x1 - x0, cx = (x0 + x1) / 2;
  g.add(at(mesh(new THREE.BoxGeometry(L, 0.04, w), M.rubber), cx, y, 0));
  for (const s of [-1, 1]) {
    g.add(at(mesh(new THREE.BoxGeometry(L, 0.14, 0.05), M.alu), cx, y - 0.05, s * (w / 2 + 0.03)));
    g.add(at(mesh(new THREE.BoxGeometry(L, 0.03, 0.02), M.steelDark), cx, y + 0.12, s * (w / 2 - 0.02)));
  }
  for (let x = x0 + 0.4; x < x1; x += 2.2) { for (const s of [-1, 1]) { g.add(at(mesh(new THREE.BoxGeometry(0.06, y - 0.1, 0.06), M.alu), x, (y - 0.1) / 2, s * (w / 2 + 0.03))); g.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), M.black), x, 0.015, s * (w / 2 + 0.03))); } }
  for (const x of [x0, x1]) { const rl = mesh(new THREE.CylinderGeometry(0.06, 0.06, w, 16), M.steel); rl.rotation.x = Math.PI / 2; g.add(at(rl, x, y - 0.02, 0)); }
  g.userData.y = y + 0.02;
  return g;
}

/* a bottle (lathe), with cap and label groups the scene shows when the bottle passes those stations */
export function bottleGeometry() {
  const pts = [V(0.001, 0), V(0.035, 0), V(0.038, 0.01), V(0.038, 0.16), V(0.032, 0.19), V(0.014, 0.22), V(0.013, 0.27), V(0.001, 0.27)];
  return new THREE.LatheGeometry(pts, 20);
}

/* a guarded machine on the line: steel base, polycarbonate guard in a yellow frame, HMI on an arm, beacon */
export function machine(M, { w = 2, d = 1.4, h = 1.9, base = 0.85, name } = {}) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.BoxGeometry(w, base, d), M.steel), 0, base / 2, 0));
  g.add(at(mesh(new THREE.BoxGeometry(w * 0.98, 0.03, d * 0.98), M.steelDark), 0, base + 0.015, 0));
  const gh = h - base;
  g.add(at(mesh(new THREE.BoxGeometry(w, gh, d), M.guard, { cast: false, receive: false }), 0, base + gh / 2, 0));
  const edge = (sx, sy, sz, x, y, z) => g.add(at(mesh(new THREE.BoxGeometry(sx, sy, sz), M.yellow), x, y, z));
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { edge(0.05, gh, 0.05, sx * w / 2, base + gh / 2, sz * d / 2); } }
  for (const sz of [-1, 1]) { edge(w, 0.05, 0.05, 0, h, sz * d / 2); }
  for (const sx of [-1, 1]) { edge(0.05, 0.05, d, sx * w / 2, h, 0); }
  /* HMI on a swing arm at the front corner */
  const hmi = new THREE.Group();
  hmi.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 10), M.alu), 0, 0.3, 0));
  hmi.add(at(mesh(new THREE.BoxGeometry(0.36, 0.26, 0.05), M.black), 0, 0.68, 0.03));
  const scr = new THREE.MeshStandardMaterial({ color: 0x0b2a3a, emissive: 0x2aa8d8, emissiveIntensity: 0.6 });
  hmi.add(at(mesh(new THREE.PlaneGeometry(0.3, 0.2), scr, { cast: false }), 0, 0.68, 0.056));
  g.add(at(hmi, w / 2 - 0.15, base, d / 2 + 0.08));
  const lamp = stackLight(M, { h: 0.35, r: 0.05 });
  g.add(at(lamp, -w / 2 + 0.1, h + 0.02, -d / 2 + 0.1));
  g.userData.lamp = lamp;
  g.userData.screen = scr;
  g.userData.setAlarm = on => { scr.emissive.set(on ? 0xd83a2a : 0x2aa8d8); };
  return g;
}

/* a tower light: segments red, amber, green, blue (top to bottom); userData.set({ red, amber, green, blue }) */
export function stackLight(M, { h = 0.6, r = 0.07, pole = 0 } = {}) {
  const g = new THREE.Group();
  if (pole) { g.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, pole, 10), M.alu), 0, pole / 2, 0)); }
  const cols = { blue: 0x2f7dff, green: 0x22e060, amber: 0xffa21a, red: 0xff2a1f };
  const seg = h / 4, mats = {};
  ['blue', 'green', 'amber', 'red'].forEach((c, i) => {
    const m = M.lamp(cols[c], false); mats[c] = m;
    g.add(at(mesh(new THREE.CylinderGeometry(r, r, seg * 0.94, 20), m, { cast: false }), 0, pole + seg * (i + 0.5), 0));
  });
  g.add(at(mesh(new THREE.CylinderGeometry(r * 0.9, r * 1.05, 0.04, 20), M.black), 0, pole + h + 0.02, 0));
  let st = {};
  g.userData.set = s => { st = s || {}; };
  g.userData.tick = (dt, t) => {
    for (const [c, m] of Object.entries(mats)) {
      const mode = st[c] || 'off';
      const on = mode === 'on' || (mode === 'blink' && Math.floor(t * 2) % 2 === 0);
      m.emissiveIntensity = on ? 2.4 : 0; m.color.set(on ? cols[c] : 0x2a2a2a);
    }
  };
  return g;
}

/* an oak barrel standing on end, with steel hoops */
export function barrel(M) {
  const g = new THREE.Group();
  const r = 0.33, h = 0.88;
  const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(V(r * (0.86 + 0.14 * Math.sin(Math.PI * t)), t * h)); }
  g.add(mesh(new THREE.LatheGeometry(pts, 32), M.oak));
  for (const t of [0.08, 0.28, 0.72, 0.92]) { const hr = r * (0.86 + 0.14 * Math.sin(Math.PI * t)) + 0.006; const hp = mesh(new THREE.TorusGeometry(hr, 0.012, 6, 40), M.black); hp.rotation.x = Math.PI / 2; g.add(at(hp, 0, t * h, 0)); }
  const lid = mesh(new THREE.CircleGeometry(r * 0.86, 32), M.oak); lid.rotation.x = -Math.PI / 2; g.add(at(lid, 0, h, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), M.black), 0.1, h + 0.005, 0.05));
  return g;
}

/* a pallet with stacked cases */
export function palletLoad(M, { layers = 3 } = {}) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.BoxGeometry(1.2, 0.14, 1.0), M.pallet), 0, 0.07, 0));
  const cases = new THREE.Group();
  for (let l = 0; l < layers; l++) { for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { cases.add(at(mesh(new THREE.BoxGeometry(0.38, 0.3, 0.31), M.cardboard), -0.4 + i * 0.4, 0.3 + l * 0.31, -0.33 + j * 0.33)); } } }
  g.add(cases);
  g.userData.setLayers = n => cases.children.forEach((c, i) => { c.visible = Math.floor(i / 9) < n; });
  return g;
}

/* a floor-standing control cabinet (RAL 7035) with a door HMI and a tower light on top */
export function cabinet(M, { w = 1.2, h = 2.0, d = 0.5 } = {}) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.BoxGeometry(w, 0.1, d), M.black), 0, 0.05, 0));
  g.add(at(mesh(new THREE.BoxGeometry(w, h, d), M.cabinet), 0, 0.1 + h / 2, 0));
  g.add(at(mesh(new THREE.BoxGeometry(0.004, h * 0.96, 0.004), M.steelDark), 0, 0.1 + h / 2, d / 2 + 0.002));
  for (const s of [-1, 1]) { g.add(at(mesh(new THREE.BoxGeometry(0.03, 0.18, 0.03), M.black), s * 0.06, 0.1 + h * 0.5, d / 2 + 0.02)); }
  const scr = new THREE.MeshStandardMaterial({ color: 0x0b2a3a, emissive: 0x39b8e8, emissiveIntensity: 0.7 });
  g.add(at(mesh(new THREE.BoxGeometry(0.42, 0.3, 0.03), M.black), -w / 4, 0.1 + h * 0.7, d / 2 + 0.015));
  g.add(at(mesh(new THREE.PlaneGeometry(0.36, 0.24), scr, { cast: false }), -w / 4, 0.1 + h * 0.7, d / 2 + 0.032));
  /* a mushroom E-stop on the door */
  g.add(at(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.03), M.yellow), w / 4, 0.1 + h * 0.7, d / 2 + 0.015));
  const es = mesh(new THREE.SphereGeometry(0.045, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.paintRed); es.rotation.x = Math.PI / 2; g.add(at(es, w / 4, 0.1 + h * 0.7, d / 2 + 0.03));
  const lamp = stackLight(M, { h: 0.4, r: 0.06 });
  g.add(at(lamp, w / 2 - 0.12, 0.1 + h, 0));
  g.userData.lamp = lamp;
  return g;
}

/* a hopper on legs (inverted cone) */
export function hopper(M, { r = 1.1, h = 1.6, legH = 1.4 } = {}) {
  const g = new THREE.Group();
  const pts = [V(0.18, 0), V(r, h * 0.7), V(r, h), V(r - 0.02, h)];
  g.add(at(mesh(new THREE.LatheGeometry(pts, 4, Math.PI / 4), M.galv), 0, legH, 0));
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; g.add(at(mesh(new THREE.BoxGeometry(0.1, legH + h * 0.7, 0.1), M.paintBlue), Math.cos(a) * r * 0.7, (legH + h * 0.7) / 2, Math.sin(a) * r * 0.7)); }
  const grain = mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.05, 4, 1, false, Math.PI / 4), new THREE.MeshStandardMaterial({ color: 0xd9bb72, roughness: 0.95 }), { cast: false });
  g.add(grain);
  g.userData.setLevel = v => { v = Math.max(0, Math.min(1, v || 0)); grain.visible = v > 0.02; grain.position.y = legH + h * (0.3 + 0.68 * v); grain.scale.setScalar(0.45 + 0.55 * Math.min(1, v * 1.4 + 0.3)); };
  return g;
}

export { mesh, at };
