/*
 * equipment2.js: more plant equipment for the 3D floors, in the same style and units (meters) as equipment.js:
 * process (plate heat exchanger, separator, homogenizer, tanker, boiler, compressor, cold room),
 * packaging (checkweigher, metal detector, palletizer), discrete manufacturing (6-axis robot, press, car body,
 * paint booth, oven tunnel, CNC machining center, lathe, autoclave, gantry, CMM, injection molder, AMR, pallet
 * racking), IT and building (server rack, CDU, AHU, chiller, cooling tower) and people-scale details (andon board,
 * workbench). Live parts are exposed on userData like equipment.js.
 */
import * as THREE from 'three';
import { mesh, at, motor, stackLight, machine } from './equipment.js';

const box = (M, w, h, d, mat) => mesh(new THREE.BoxGeometry(w, h, d), mat);
const cyl = (r, h, mat, seg = 32, r2 = r) => mesh(new THREE.CylinderGeometry(r, r2, h, seg), mat);
const screenMat = c => new THREE.MeshStandardMaterial({ color: 0x0b1a24, emissive: c, emissiveIntensity: 0.7, roughness: 0.3 });

/* ---------- process ---------- */
export function plateHX(M, { plates = 28 } = {}) {
  const g = new THREE.Group();
  g.add(at(box(M, 0.16, 1.5, 0.9, M.paintBlue), -0.9, 0.85, 0));
  g.add(at(box(M, 0.16, 1.5, 0.9, M.paintBlue), 0.9, 0.85, 0));
  for (const y of [1.55, 0.2]) { const bar = cyl(0.05, 1.9, M.steel, 12); bar.rotation.z = Math.PI / 2; g.add(at(bar, 0, y, 0)); }
  for (let i = 0; i < plates; i++) { g.add(at(box(M, 0.028, 1.2, 0.72, i % 2 ? M.steel : M.steelDark), -0.75 + i * (1.5 / plates), 0.85, 0)); }
  for (const z of [-0.32, 0.32]) { for (const y of [0.4, 1.3]) { const n = cyl(0.07, 0.3, M.steel, 16); n.rotation.z = Math.PI / 2; g.add(at(n, -1.1, y, z)); } }
  for (const x of [-0.85, 0.85]) { for (const z of [-0.4, 0.4]) { g.add(at(box(M, 0.08, 0.1, 0.08, M.steelDark), x, 0.05, z)); } }
  return g;
}

export function separator(M) {
  const g = new THREE.Group();
  g.add(at(box(M, 1.6, 0.5, 1.2, M.paintGreen), 0, 0.25, 0));
  const bowl = mesh(new THREE.LatheGeometry([new THREE.Vector2(0.2, 0), new THREE.Vector2(0.55, 0.2), new THREE.Vector2(0.6, 0.6), new THREE.Vector2(0.4, 0.95), new THREE.Vector2(0.15, 1.05), new THREE.Vector2(0.02, 1.06)], 48), M.steel);
  g.add(at(bowl, 0, 0.5, 0));
  g.add(at(cyl(0.06, 0.5, M.steel, 16), 0, 1.75, 0));
  const mo = motor(M, { len: 0.7, r: 0.22 }); g.add(at(mo, 0.2, 0.25, 0.75));
  g.userData.bowl = bowl; g.userData.mat = mo.userData.mat;
  let rpm = 0; g.userData.setRun = (on, r = 1) => { rpm = on ? r : 0; mo.userData.mat.emissive.set(on ? 0x061a0c : 0); };
  g.userData.tick = dt => { bowl.rotation.y += dt * rpm * 12; };
  return g;
}

export function homogenizer(M) {
  const g = new THREE.Group();
  g.add(at(box(M, 2.2, 1.0, 1.1, M.steel), 0, 0.6, 0));
  g.add(at(box(M, 2.3, 0.1, 1.2, M.steelDark), 0, 0.05, 0));
  g.add(at(box(M, 0.7, 0.5, 0.9, M.steel), -0.9, 1.35, 0));
  for (let i = 0; i < 3; i++) { g.add(at(cyl(0.08, 0.5, M.steelDark, 16), -1.1 + i * 0.2, 1.85, 0)); }
  for (let i = 0; i < 2; i++) { const gauge = cyl(0.09, 0.04, M.black, 24); gauge.rotation.x = Math.PI / 2; g.add(at(gauge, 0.2 + i * 0.3, 1.25, 0.56)); g.add(at(mesh(new THREE.CircleGeometry(0.075, 24), M.label), 0.2 + i * 0.3, 1.25, 0.585)); }
  const mo = motor(M, { len: 0.9, r: 0.3 }); g.add(at(mo, 0.7, 1.4, 0));
  g.userData.setRun = on => mo.userData.mat.emissive.set(on ? 0x061a0c : 0);
  return g;
}

/* a milk tanker: cab and a polished stainless barrel trailer, along +x */
export function tanker(M) {
  const g = new THREE.Group();
  const cab = new THREE.Group();
  cab.add(at(box(M, 1.9, 1.6, 2.3, M.paintRed), 0, 1.6, 0));
  cab.add(at(box(M, 0.05, 0.7, 2.0, M.glass), 0.96, 2.0, 0));
  cab.add(at(box(M, 2.0, 0.5, 2.3, M.black), 0, 0.75, 0));
  g.add(at(cab, 6.2, 0, 0));
  const barrel = cyl(1.05, 8.8, M.steel, 48); barrel.rotation.z = Math.PI / 2; barrel.scale.set(1, 1, 0.85);
  g.add(at(barrel, 0.6, 2.0, 0));
  for (const s of [-1, 1]) { const cap = mesh(new THREE.SphereGeometry(1.05, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.steel); cap.scale.set(1, 0.3, 0.85); cap.rotation.z = -s * Math.PI / 2; g.add(at(cap, 0.6 + s * 4.4, 2.0, 0)); }
  g.add(at(box(M, 9, 0.2, 1.8, M.black), 0.8, 0.95, 0));
  for (const x of [-3, -1.8, 5.6, 7.0]) { for (const z of [-0.95, 0.95]) { const w = cyl(0.5, 0.35, M.rubber, 24); w.rotation.x = Math.PI / 2; g.add(at(w, x, 0.5, z)); } }
  for (let i = 0; i < 3; i++) { g.add(at(cyl(0.25, 0.12, M.steelDark, 24), -2 + i * 2.6, 3.0, 0)); }
  return g;
}

/* a horizontal fire-tube boiler with burner and stack */
export function boiler(M) {
  const g = new THREE.Group();
  const shell = cyl(1.0, 4.2, M.paintRed, 40); shell.rotation.z = Math.PI / 2; g.add(at(shell, 0, 1.4, 0));
  for (const x of [-1.6, 1.6]) { g.add(at(box(M, 0.3, 0.5, 1.4, M.steelDark), x, 0.25, 0)); }
  const burner = new THREE.Group(); burner.add(at(box(M, 0.9, 1.0, 0.9, M.steelDark), 0, 0, 0));
  const flame = new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff7a1a, emissiveIntensity: 0 });
  const port = mesh(new THREE.CircleGeometry(0.12, 20), flame); port.position.set(0, 0.1, 0.46); burner.add(port);
  g.add(at(burner, 2.55, 1.4, 0));
  g.add(at(cyl(0.3, 4.5, M.steelDark, 24), -1.6, 4.0, 0));
  g.userData.setRun = on => { flame.emissiveIntensity = on ? 2.4 : 0; };
  return g;
}

/* an air or refrigeration compressor package */
export function compressor(M, { paint } = {}) {
  const g = new THREE.Group();
  g.add(at(box(M, 2.2, 1.6, 1.2, paint || M.paintBlue), 0, 0.9, 0));
  g.add(at(box(M, 2.3, 0.1, 1.3, M.black), 0, 0.05, 0));
  for (let i = 0; i < 8; i++) { g.add(at(box(M, 0.02, 0.9, 0.9, M.black), -0.85 + i * 0.12, 1.05, 0.61)); }
  const scr = screenMat(0x39b8e8); g.add(at(mesh(new THREE.PlaneGeometry(0.3, 0.2), scr), 0.65, 1.3, 0.605));
  const lamp = stackLight(M, { h: 0.3, r: 0.05 }); g.add(at(lamp, 0.95, 1.7, -0.4)); g.userData.lamp = lamp;
  return g;
}

/* an insulated cold room with a roll-up door; userData.setDoor(open) */
export function coldRoom(M, { w = 6, d = 4, h = 3.2 } = {}) {
  const g = new THREE.Group();
  const panel = new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.5, metalness: 0.1 });
  g.add(at(box(M, w, h, 0.12, panel), 0, h / 2, -d / 2));
  g.add(at(box(M, 0.12, h, d, panel), -w / 2, h / 2, 0));
  g.add(at(box(M, 0.12, h, d, panel), w / 2, h / 2, 0));
  g.add(at(box(M, w, 0.12, d, panel), 0, h, 0));
  g.add(at(box(M, (w - 2.4) / 2, h, 0.12, panel), -w / 2 + (w - 2.4) / 4, h / 2, d / 2));
  g.add(at(box(M, (w - 2.4) / 2, h, 0.12, panel), w / 2 - (w - 2.4) / 4, h / 2, d / 2));
  const door = box(M, 2.4, h, 0.06, M.yellow); g.add(at(door, 0, h / 2, d / 2));
  const unit = box(M, 1.6, 0.5, 0.6, M.galv); g.add(at(unit, 0, h + 0.3, 0));
  g.userData.setDoor = open => { door.scale.y = open ? 0.15 : 1; door.position.y = open ? h * 0.92 : h / 2; };
  return g;
}

/* ---------- packaging ---------- */
export function checkweigher(M) {
  const g = machine(M, { w: 1.4, d: 0.9, h: 1.3, base: 0.85 });
  const rej = box(M, 0.5, 0.5, 0.5, M.paintBlue); g.add(at(rej, 0, 0.25, -0.75));
  g.userData.setBinFull = on => rej.material = on ? M.paintRed : M.paintBlue;
  return g;
}
export function metalDetector(M) {
  const g = new THREE.Group();
  const arch = new THREE.Group();
  arch.add(at(box(M, 0.5, 0.18, 1.0, M.steel), 0, 0.45, 0));
  arch.add(at(box(M, 0.5, 0.18, 1.0, M.steel), 0, -0.05, 0));
  for (const z of [-0.45, 0.45]) { arch.add(at(box(M, 0.5, 0.6, 0.12, M.steel), 0, 0.2, z)); }
  g.add(at(arch, 0, 1.0, 0));
  const scr = screenMat(0x39d87a); g.add(at(mesh(new THREE.PlaneGeometry(0.3, 0.18), scr), 0, 1.45, 0.51));
  g.userData.setAlarm = on => scr.emissive.set(on ? 0xd83a2a : 0x39d87a);
  return g;
}

/* a robotic palletizer cell: fence, robot and the pallet it builds */
export function palletizer(M) {
  const g = new THREE.Group();
  const fence = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6, wireframe: false, transparent: true, opacity: 0.55 });
  for (const [x, z, w, d] of [[0, -1.6, 3.6, 0.04], [-1.8, 0, 0.04, 3.2], [1.8, 0, 0.04, 3.2]]) { g.add(at(box(M, w, 1.8, d, fence), x, 0.9, z)); }
  const r = robotArm(M, { scale: 0.85, paint: M.yellow });
  g.add(at(r, -0.6, 0, -0.4)); g.userData.robot = r;
  return g;
}

/* ---------- discrete manufacturing ---------- */
/* a 6-axis industrial robot; userData.pose([j1..j6] radians) or animate(t, speed) */
export function robotArm(M, { scale = 1, paint } = {}) {
  const g = new THREE.Group();
  const p = paint || M.yellow;
  g.add(cyl(0.35, 0.25, M.black, 32, 0.4));
  const j1 = new THREE.Group(); j1.position.y = 0.25; g.add(j1);
  j1.add(at(cyl(0.3, 0.45, p, 32), 0, 0.22, 0));
  const j2 = new THREE.Group(); j2.position.set(0.1, 0.5, 0); j1.add(j2);
  const shoulder = cyl(0.2, 0.42, p, 24); shoulder.rotation.x = Math.PI / 2; j2.add(shoulder);
  j2.add(at(box(M, 0.22, 1.1, 0.24, p), 0, 0.55, 0));
  const j3 = new THREE.Group(); j3.position.y = 1.1; j2.add(j3);
  const elbow = cyl(0.16, 0.36, p, 24); elbow.rotation.x = Math.PI / 2; j3.add(elbow);
  j3.add(at(box(M, 0.9, 0.17, 0.18, p), 0.45, 0, 0));
  const j4 = new THREE.Group(); j4.position.x = 0.9; j3.add(j4);
  j4.add(at(cyl(0.09, 0.18, M.black, 16), 0, 0, 0).rotateZ(Math.PI / 2));
  const tool = new THREE.Group(); tool.position.x = 0.12; j4.add(tool);
  tool.add(at(box(M, 0.12, 0.22, 0.22, M.steelDark), 0.06, 0, 0));
  g.userData.tool = tool;
  g.scale.setScalar(scale);
  g.userData.pose = (a = 0, b = 0, c = 0) => { j1.rotation.y = a; j2.rotation.z = b; j3.rotation.z = c; };
  g.userData.pose(0, -0.3, -0.5);
  return g;
}

/* a straight-side mechanical press: crown, uprights, slide that strokes, bolster */
export function press(M, { w = 3.2, h = 5.2 } = {}) {
  const g = new THREE.Group();
  const paint = M.paintBlue;
  g.add(at(box(M, w, 0.9, 2.2, paint), 0, 0.45, 0));
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) { g.add(at(box(M, 0.6, h - 1.4, 1.8, paint), x, 0.9 + (h - 1.4) / 2, 0)); }
  g.add(at(box(M, w + 0.2, 1.2, 2.4, paint), 0, h - 0.1, 0));
  g.add(at(box(M, w - 1.4, 0.25, 1.6, M.steelDark), 0, 1.0, 0));
  const slide = box(M, w - 1.3, 0.7, 1.5, M.steelDark); g.add(at(slide, 0, 3.0, 0));
  const fly = cyl(0.6, 0.3, M.black, 32); fly.rotation.x = Math.PI / 2; g.add(at(fly, w / 2 - 0.2, h + 0.3, 0.9));
  const lamp = stackLight(M, { h: 0.4, r: 0.06 }); g.add(at(lamp, -w / 2, h + 0.5, 1.0)); g.userData.lamp = lamp;
  let spm = 0, ph = 0;
  g.userData.setSpm = v => { spm = v || 0; };
  g.userData.tick = dt => { ph += dt * spm / 60 * Math.PI * 2; slide.position.y = 2.2 + 0.8 * (0.5 + 0.5 * Math.cos(ph)); fly.rotation.z = -ph; };
  return g;
}

/* a car body in white (or painted): a simple sedan from an extruded side profile, along +x */
export function carBody(M, { color = 0xdfe3e6 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(-2.3, 0.25); s.lineTo(2.3, 0.25); s.lineTo(2.35, 0.75); s.lineTo(1.4, 0.95); s.lineTo(0.7, 1.45); s.lineTo(-1.0, 1.45); s.lineTo(-1.8, 1.0); s.lineTo(-2.35, 0.9); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 });
  geo.translate(0, 0, -0.85);
  const mat = new THREE.MeshPhysicalMaterial({ color, metalness: 0.5, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
  const g = new THREE.Group();
  g.add(mesh(geo, mat));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1a2430, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
  const ws = new THREE.Shape(); ws.moveTo(1.3, 0.97); ws.lineTo(0.68, 1.4); ws.lineTo(-0.95, 1.4); ws.lineTo(-1.7, 1.0); ws.closePath();
  const wg = new THREE.ExtrudeGeometry(ws, { depth: 1.76, bevelEnabled: false }); wg.translate(0, 0.02, -0.88);
  g.add(mesh(wg, glass));
  g.userData.mat = mat; g.userData.glass = glass;
  g.userData.setColor = c => mat.color.set(c);
  return g;
}
export function wheelSet(M, g) {
  for (const x of [-1.45, 1.45]) { for (const z of [-0.8, 0.8]) { const w = cyl(0.34, 0.22, M.rubber, 24); w.rotation.x = Math.PI / 2; g.add(at(w, x, 0.32, z)); } }
  return g;
}

/* an enclosed paint booth or oven tunnel along +x with a window strip; userData.setRun */
export function tunnel(M, { len = 8, w = 3.2, h = 3.2, kind = 'booth' } = {}) {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: kind === 'oven' ? 0x9aa1a7 : 0xe6e9ec, roughness: 0.5, metalness: 0.2 });
  g.add(at(box(M, len, h, 0.1, wall), 0, h / 2, -w / 2));
  g.add(at(box(M, len, 0.1, w, wall), 0, h, 0));
  g.add(at(box(M, len, h * 0.35, 0.1, wall), 0, h * 0.825, w / 2));
  g.add(at(box(M, len, h * 0.3, 0.1, wall), 0, h * 0.15, w / 2));
  const glow = new THREE.MeshStandardMaterial({ color: 0x223040, emissive: kind === 'oven' ? 0xff6a1a : 0xdfefff, emissiveIntensity: 0, transparent: true, opacity: 0.35, depthWrite: false });
  g.add(at(box(M, len, h * 0.35, 0.04, glow), 0, h * 0.475, w / 2));
  for (let x = -len / 2 + 1; x < len / 2; x += 2) { g.add(at(box(M, 0.6, 0.5, 0.6, M.galv), x, h + 0.3, 0)); }
  g.userData.setRun = on => { glow.emissiveIntensity = on ? (kind === 'oven' ? 0.9 : 0.5) : 0; };
  return g;
}

/* a vertical machining center: enclosure with a sliding door window, spindle head and table that move */
export function vmc(M, { lathe = false } = {}) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.45, metalness: 0.25 });
  const W = 2.8, D = 2.2, H = 2.6;
  g.add(at(box(M, W, 0.4, D, M.black), 0, 0.2, 0));
  g.add(at(box(M, W, H - 0.4, 0.08, skin), 0, 0.4 + (H - 0.4) / 2, -D / 2));
  for (const x of [-W / 2, W / 2]) { g.add(at(box(M, 0.08, H - 0.4, D, skin), x, 0.4 + (H - 0.4) / 2, 0)); }
  g.add(at(box(M, W, 0.3, D, skin), 0, H - 0.15, 0));
  g.add(at(box(M, W, 0.7, 0.08, skin), 0, 0.75, D / 2));
  g.add(at(box(M, W * 0.92, 1.3, 0.04, M.glass), 0, 1.75, D / 2));
  g.add(at(box(M, 0.12, 1.3, 0.1, M.paintBlue), 0, 1.75, D / 2 + 0.05));
  const table = box(M, 1.4, 0.18, 0.7, M.steelDark); g.add(at(table, 0, 1.2, 0));
  const part = box(M, 0.5, 0.25, 0.35, M.alu); table.add(at(part, 0, 0.2, 0));
  const head = new THREE.Group();
  head.add(at(box(M, 0.45, 0.9, 0.5, M.paintBlue), 0, 0.45, 0));
  const spindle = cyl(0.08, 0.35, M.steel, 20); head.add(at(spindle, 0, -0.15, 0));
  const toolM = cyl(0.025, 0.18, M.steelDark, 12); head.add(at(toolM, 0, -0.42, 0));
  g.add(at(head, 0, 1.6, 0));
  if (lathe) { head.rotation.z = Math.PI / 2; }
  /* pendant on an arm at the right front */
  const pend = new THREE.Group();
  pend.add(at(box(M, 0.5, 0.75, 0.1, skin), 0, 0, 0));
  const scr = screenMat(0x2aa8d8); pend.add(at(mesh(new THREE.PlaneGeometry(0.4, 0.28), scr), 0, 0.15, 0.051));
  pend.add(at(cyl(0.04, 0.03, M.paintRed, 16).rotateX(Math.PI / 2), 0.16, -0.25, 0.06));
  g.add(at(pend, W / 2 + 0.35, 1.6, D / 2 - 0.2));
  const lamp = stackLight(M, { h: 0.4, r: 0.06 }); g.add(at(lamp, W / 2 - 0.2, H, -D / 2 + 0.2)); g.userData.lamp = lamp;
  let rpm = 0;
  g.userData.setAxes = (x = 0, y = 0, z = 0) => { table.position.x = Math.max(-0.6, Math.min(0.6, x)); table.position.z = Math.max(-0.3, Math.min(0.3, y)); head.position.y = 1.6 + Math.max(-0.15, Math.min(0.4, z)); };
  g.userData.setSpindle = r => { rpm = r || 0; };
  g.userData.setScreen = c => scr.emissive.set(c);
  g.userData.tick = dt => { spindle.rotation.y += dt * rpm / 60 * Math.PI * 2 * 0.05; toolM.rotation.y = spindle.rotation.y; };
  return g;
}

/* an autoclave: a horizontal pressure vessel with a hinged door ring */
export function autoclave(M, { r = 1.4, len = 6 } = {}) {
  const g = new THREE.Group();
  const shell = cyl(r, len, M.steel, 48); shell.rotation.z = Math.PI / 2; g.add(at(shell, 0, r + 0.5, 0));
  const back = mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.steel); back.scale.y = 0.35; back.rotation.z = Math.PI / 2; g.add(at(back, -len / 2, r + 0.5, 0));
  const door = cyl(r * 1.08, 0.3, M.steelDark, 48); door.rotation.z = Math.PI / 2; g.add(at(door, len / 2 + 0.15, r + 0.5, 0));
  const ring = mesh(new THREE.TorusGeometry(r * 1.1, 0.1, 10, 48), M.steelDark); ring.rotation.y = Math.PI / 2; g.add(at(ring, len / 2, r + 0.5, 0));
  for (let i = 0; i < 4; i++) { g.add(at(box(M, 0.4, r + 0.5, 0.3, M.paintBlue), -len / 2 + 0.8 + i * (len - 1.6) / 3, (r + 0.5) / 2, 0)); }
  for (let i = 0; i < 6; i++) { const b = mesh(new THREE.TorusGeometry(r + 0.02, 0.03, 6, 48), M.steelDark); b.rotation.y = Math.PI / 2; g.add(at(b, -len / 2 + 0.5 + i * (len - 1) / 5, r + 0.5, 0)); }
  const heat = new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a10, emissiveIntensity: 0 });
  const win = mesh(new THREE.CircleGeometry(0.18, 20), heat); win.rotation.y = Math.PI / 2; g.add(at(win, len / 2 + 0.31, r + 0.5, 0));
  g.userData.setHeat = v => { heat.emissiveIntensity = Math.max(0, Math.min(1, v || 0)) * 2; };
  return g;
}

/* a gantry over a bed (AFP / router / CMM style); userData.setPos(0..1) moves the bridge */
export function gantry(M, { len = 8, w = 3.4, h = 3.2, paint, head = 'afp' } = {}) {
  const g = new THREE.Group();
  const pm = paint || M.paintBlue;
  for (const z of [-w / 2, w / 2]) { g.add(at(box(M, len, 0.5, 0.4, M.steelDark), 0, 0.25, z)); g.add(at(box(M, len, 0.08, 0.2, M.steel), 0, h, z)); for (let x = -len / 2; x <= len / 2; x += len / 2) { g.add(at(box(M, 0.3, h, 0.3, pm), x, h / 2, z)); } }
  const bed = box(M, len - 1.2, 0.8, w - 0.8, M.steelDark); g.add(at(bed, 0, 0.4, 0));
  const tool = box(M, len * 0.55, 0.06, w * 0.6, head === 'cmm' ? M.galv : new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.6 }));
  g.add(at(tool, 0, 0.83, 0));
  const bridge = new THREE.Group();
  bridge.add(at(box(M, 0.5, 0.5, w + 0.3, pm), 0, h + 0.25, 0));
  const carr = box(M, 0.6, 1.4, 0.6, head === 'cmm' ? M.cabinet : M.steel); bridge.add(at(carr, 0, h - 0.5, 0));
  bridge.add(at(cyl(0.08, 0.5, M.steelDark, 12), 0, h - 1.4, 0));
  g.add(bridge);
  let pos = 0, target = 0, z = 0;
  g.userData.setPos = (p, pz = 0) => { target = Math.max(0, Math.min(1, p || 0)); z = Math.max(-1, Math.min(1, pz || 0)); };
  g.userData.tick = dt => { pos += (target - pos) * Math.min(1, dt * 2); bridge.position.x = (pos - 0.5) * (len - 1.5); carr.position.z = z * (w / 2 - 0.5); };
  g.userData.setRun = () => {};
  return g;
}

/* an injection molding machine: base, clamp unit (platen moves), barrel with heater bands, hopper */
export function moldingMachine(M) {
  const g = new THREE.Group();
  const skin = M.paintGreen;
  g.add(at(box(M, 6, 1.1, 1.4, skin), 0, 0.55, 0));
  g.add(at(box(M, 2.2, 1.4, 1.5, M.guard), -1.7, 1.8, 0));
  for (const z of [-0.45, 0.45]) { for (const y of [1.4, 2.3]) { const bar = cyl(0.06, 2.4, M.steel, 12); bar.rotation.z = Math.PI / 2; g.add(at(bar, -1.7, y, z)); } }
  g.add(at(box(M, 0.3, 1.4, 1.3, M.steelDark), -2.8, 1.85, 0));
  g.add(at(box(M, 0.3, 1.4, 1.3, M.steelDark), -0.6, 1.85, 0));
  const platen = box(M, 0.3, 1.2, 1.2, M.steel); g.add(at(platen, -1.5, 1.85, 0));
  const barrel = cyl(0.14, 2.6, M.steel, 20); barrel.rotation.z = Math.PI / 2; g.add(at(barrel, 0.9, 1.85, 0));
  const bands = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, emissive: 0xff4a10, emissiveIntensity: 0, metalness: 0.6, roughness: 0.4 });
  for (let i = 0; i < 5; i++) { const b = cyl(0.17, 0.25, bands, 20); b.rotation.z = Math.PI / 2; g.add(at(b, 0.1 + i * 0.4, 1.85, 0)); }
  g.add(at(cyl(0.35, 0.6, M.steel, 24, 0.12), 1.6, 2.4, 0));
  g.add(at(box(M, 0.9, 1.2, 1.2, skin), 2.5, 1.7, 0));
  const scr = screenMat(0x39b8e8); g.add(at(mesh(new THREE.PlaneGeometry(0.4, 0.3), scr), 0.2, 1.4, 0.71));
  const lamp = stackLight(M, { h: 0.4, r: 0.06 }); g.add(at(lamp, 2.8, 2.3, -0.4)); g.userData.lamp = lamp;
  let cyc = 0, ph = 0;
  g.userData.setCycle = (seconds, on) => { cyc = on && seconds > 0 ? 1 / seconds : 0; };
  g.userData.setHeat = v => { bands.emissiveIntensity = Math.max(0, Math.min(1, v)) * 1.2; };
  g.userData.setScreen = c => scr.emissive.set(c);
  g.userData.tick = dt => { ph = (ph + dt * cyc) % 1; const open = ph < 0.25 ? ph / 0.25 : ph < 0.75 ? 1 - Math.min(1, (ph - 0.25) / 0.1) : 0; platen.position.x = -0.9 - 0.9 * Math.max(0, open); };
  return g;
}

/* an autonomous mobile robot; kind: 'pallet' | 'cart' | 'tugger' */
export function amr(M, { kind = 'cart', color = 0x2a2f36 } = {}) {
  const g = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0.3, clearcoat: 0.6 });
  const L = kind === 'pallet' ? 1.6 : kind === 'tugger' ? 1.4 : 1.0, W = kind === 'pallet' ? 0.9 : 0.7;
  g.add(at(box(M, L, 0.3, W, body), 0, 0.2, 0));
  if (kind === 'pallet') { for (const z of [-0.25, 0.25]) { g.add(at(box(M, 1.2, 0.08, 0.18, M.steelDark), 0.9, 0.08, z)); } g.add(at(box(M, 0.3, 1.2, W, body), -0.65, 0.8, 0)); }
  if (kind === 'tugger') { for (let i = 1; i <= 2; i++) { g.add(at(box(M, 1.2, 0.6, 0.7, M.galv), -i * 1.5, 0.5, 0)); } }
  const ring = new THREE.MeshStandardMaterial({ color: 0x113322, emissive: 0x22e060, emissiveIntensity: 1.5 });
  g.add(at(box(M, L + 0.02, 0.04, W + 0.02, ring), 0, 0.33, 0));
  g.add(at(cyl(0.06, 0.08, M.black, 16), L / 2 - 0.12, 0.4, 0));
  const load = box(M, 1.0, 0.8, 0.8, M.cardboard); g.add(at(load, kind === 'pallet' ? 0.8 : 0, kind === 'pallet' ? 0.55 : 0.75, 0)); load.visible = false;
  g.userData.setStatus = c => { ring.emissive.set(c); };
  g.userData.setLoad = on => { load.visible = !!on; };
  return g;
}

/* selective pallet racking: bays x levels, with random pallet loads */
export function racking(M, { bays = 4, levels = 3, bayW = 2.7, depth = 1.1, levelH = 1.6 } = {}) {
  const g = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: 0xe0601a, roughness: 0.5, metalness: 0.3 });
  const blue = M.paintBlue;
  for (let b = 0; b <= bays; b++) { for (const z of [-depth / 2, depth / 2]) { g.add(at(box(M, 0.08, levels * levelH + 0.3, 0.08, blue), b * bayW, (levels * levelH + 0.3) / 2, z)); } }
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let l = 0; l < levels; l++) {
    for (const z of [-depth / 2, depth / 2]) { g.add(at(box(M, bays * bayW, 0.12, 0.06, orange), bays * bayW / 2, l * levelH + 0.15, z)); }
    for (let b = 0; b < bays; b++) { for (let k = 0; k < 2; k++) { if (rnd() > 0.25) { const p = new THREE.Group(); p.add(at(box(M, 1.0, 0.12, 1.0, M.pallet), 0, 0.06, 0)); p.add(at(box(M, 0.95, 0.5 + rnd() * 0.6, 0.95, rnd() > 0.5 ? M.cardboard : M.guard), 0, 0.5, 0)); g.add(at(p, b * bayW + 0.7 + k * 1.3, l * levelH + 0.21, 0)); } } }
  }
  return g;
}

/* ---------- IT and building ---------- */
/* a server or AI rack with door LEDs; userData.setLoad(0..1), setAlarm */
export function serverRack(M, { h = 2.2, liquid = false } = {}) {
  const g = new THREE.Group();
  g.add(at(box(M, 0.6, h, 1.2, M.black), 0, h / 2, 0));
  const leds = new THREE.MeshStandardMaterial({ color: 0x0a2a14, emissive: 0x22e060, emissiveIntensity: 1 });
  const hot = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x2a8aff, emissiveIntensity: 0.4 });
  for (let i = 0; i < 18; i++) { g.add(at(box(M, 0.56, 0.085, 0.01, i % 6 === 5 ? M.steelDark : M.alu), 0, 0.25 + i * 0.1, 0.605)); g.add(at(box(M, 0.03, 0.02, 0.01, leds), -0.22, 0.25 + i * 0.1, 0.612)); g.add(at(box(M, 0.2, 0.03, 0.01, hot), 0.1, 0.25 + i * 0.1, 0.612)); }
  if (liquid) { for (const x of [-0.25, 0.25]) { g.add(at(cyl(0.03, h - 0.2, new THREE.MeshStandardMaterial({ color: x < 0 ? 0x2a6aff : 0xff4a2a, roughness: 0.4 }), 12), x, h / 2, -0.58)); } }
  g.userData.setLoad = v => { hot.emissive.setHSL(0.6 - 0.6 * Math.max(0, Math.min(1, v)), 1, 0.5); hot.emissiveIntensity = 0.4 + 1.2 * v; };
  g.userData.setAlarm = on => { leds.emissive.set(on ? 0xff2a1f : 0x22e060); };
  return g;
}

/* a cooling distribution unit / CRAH / UPS style cabinet with a screen */
export function utilityCabinet(M, { w = 1.2, h = 2.1, d = 1.0, color = 0xe6e8ea, screen = true } = {}) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2 });
  g.add(at(box(M, w, h, d, skin), 0, h / 2, 0));
  for (let i = 0; i < 5; i++) { g.add(at(box(M, w * 0.8, 0.02, 0.01, M.black), 0, 0.3 + i * 0.08, d / 2 + 0.006)); }
  const scr = screenMat(0x39b8e8);
  if (screen) { g.add(at(mesh(new THREE.PlaneGeometry(0.34, 0.24), scr), 0, h * 0.72, d / 2 + 0.006)); }
  g.userData.setScreen = c => scr.emissive.set(c);
  return g;
}

/* a rooftop air handling unit with fan sections; userData.setFan(0..1) */
export function ahu(M, { len = 6 } = {}) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc9ced2, roughness: 0.45, metalness: 0.45 });
  g.add(at(box(M, len, 1.8, 1.8, skin), 0, 1.1, 0));
  g.add(at(box(M, len + 0.2, 0.2, 2.0, M.steelDark), 0, 0.1, 0));
  for (let i = 1; i < 4; i++) { g.add(at(box(M, 0.03, 1.8, 0.01, M.steelDark), -len / 2 + i * len / 4, 1.1, 0.906)); }
  const fan = new THREE.Group();
  for (let i = 0; i < 5; i++) { const b = box(M, 0.08, 0.02, 0.6, M.steelDark); b.rotation.y = i * Math.PI * 2 / 5; fan.add(at(b, Math.cos(i) * 0, 0, 0)); }
  g.add(at(fan, len / 2 - 0.8, 2.02, 0));
  g.add(at(mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 32), M.steelDark).rotateX(Math.PI / 2), len / 2 - 0.8, 2.02, 0));
  let sp = 0; g.userData.setFan = v => { sp = v || 0; };
  g.userData.tick = dt => { fan.rotation.y += dt * sp * 14; };
  return g;
}

/* a cooling tower (box with fan stack) */
export function coolingTower(M) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x7f9aa8, roughness: 0.6, metalness: 0.3 });
  g.add(at(box(M, 2.6, 2.6, 2.6, skin), 0, 1.3, 0));
  for (let i = 0; i < 10; i++) { g.add(at(box(M, 2.62, 0.06, 0.02, M.steelDark), 0, 0.3 + i * 0.22, 1.31)); }
  g.add(at(cyl(1.0, 0.7, skin, 32), 0, 2.95, 0));
  const fan = new THREE.Group(); for (let i = 0; i < 6; i++) { const b = box(M, 0.14, 0.02, 0.9, M.black); b.rotation.y = i * Math.PI / 3; fan.add(b); }
  g.add(at(fan, 0, 3.25, 0));
  let sp = 0; g.userData.setFan = v => { sp = v || 0; };
  g.userData.tick = dt => { fan.rotation.y += dt * sp * 10; };
  return g;
}

/* a water-cooled chiller: two shells and a compressor */
export function chiller(M) {
  const g = new THREE.Group();
  for (const z of [-0.5, 0.5]) { const s = cyl(0.45, 3.4, M.paintBlue, 32); s.rotation.z = Math.PI / 2; g.add(at(s, 0, 0.6 + (z > 0 ? 0 : 0.9), z * 0.6)); }
  g.add(at(box(M, 1.2, 0.9, 0.9, M.steelDark), 0.3, 1.9, 0));
  const scr = screenMat(0x39b8e8); g.add(at(box(M, 0.5, 0.6, 0.2, M.cabinet), 1.4, 1.1, 0.8)); g.add(at(mesh(new THREE.PlaneGeometry(0.3, 0.2), scr), 1.4, 1.2, 0.905));
  g.userData.setRun = on => scr.emissive.set(on ? 0x39d87a : 0x39b8e8);
  return g;
}

/* ---------- people-scale ---------- */
/* an andon board on a pole: a glowing panel whose color follows the area state */
export function andonBoard(M, { w = 3, h = 1 } = {}) {
  const g = new THREE.Group();
  g.add(at(cyl(0.06, 3, M.alu, 12), 0, 1.5, 0));
  g.add(at(box(M, w + 0.1, h + 0.1, 0.12, M.black), 0, 3.3, 0));
  const face = new THREE.MeshStandardMaterial({ color: 0x0b1a24, emissive: 0x22e060, emissiveIntensity: 0.5 });
  g.add(at(mesh(new THREE.PlaneGeometry(w, h), face), 0, 3.3, 0.065));
  g.userData.setColor = c => face.emissive.set(c);
  return g;
}

export function workbench(M, { w = 2, d = 0.8 } = {}) {
  const g = new THREE.Group();
  g.add(at(box(M, w, 0.05, d, M.pallet), 0, 0.9, 0));
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) { for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) { g.add(at(box(M, 0.05, 0.9, 0.05, M.alu), x, 0.45, z)); } }
  g.add(at(box(M, w, 1.0, 0.04, M.galv), 0, 1.4, -d / 2));
  return g;
}

/* a simple worker figure for scale (hard hat, hi-vis) */
export function worker(M) {
  const g = new THREE.Group();
  const vis = new THREE.MeshStandardMaterial({ color: 0xc6e81a, roughness: 0.6 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x223044, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc89a7a, roughness: 0.7 });
  for (const z of [-0.1, 0.1]) { g.add(at(cyl(0.08, 0.85, pants, 10), 0, 0.43, z)); }
  g.add(at(cyl(0.2, 0.65, vis, 14, 0.17), 0, 1.18, 0));
  g.add(at(mesh(new THREE.SphereGeometry(0.12, 14, 10), skin), 0, 1.65, 0));
  g.add(at(mesh(new THREE.SphereGeometry(0.135, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.yellow), 0, 1.69, 0));
  return g;
}
