/*
 * engine.js: the 3D plant-floor stage every factory scene runs on (three.js, bundled: no network needed).
 *
 * An isometric orthographic camera you can orbit, pan and zoom (mouse or touch), physically based materials lit by a
 * studio environment for real reflections on stainless, copper and glass, a sun with soft shadows, and an HTML
 * overlay for the live tags that float over each machine. Rendering pauses while the canvas is off screen or the
 * tab is hidden, and the pixel ratio is capped so phones stay smooth.
 *
 *   const stage = createStage(el, { size: [36, 22], onPick: key => … });
 *   stage.scene.add(group); stage.pickable(mesh, 'cooker'); const tag = stage.tag([x, y, z], 'title');
 *   stage.onFrame(dt => …);  stage.dispose();
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export { THREE };

/* the reflection environment: a high-bay hall with rows of strip lights and tall windows, so stainless and copper
   pick up the vertical highlights and dark bands real vessels show (the studio RoomEnvironment adds soft fill) */
function factoryEnvironment() {
  const env = new RoomEnvironment();
  const hall = new THREE.Mesh(new THREE.BoxGeometry(60, 18, 60), new THREE.MeshBasicMaterial({ color: 0x5a5e64, side: THREE.BackSide }));
  env.add(hall);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x3a3d40 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -8.9; env.add(floor);
  const lit = c => new THREE.MeshBasicMaterial({ color: c });
  for (let i = -3; i <= 3; i++) { const strip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 40), lit(0xffffff)); strip.position.set(i * 7, 8.7, 0); env.add(strip); }
  for (const [x, z, ry] of [[-29.8, -10, Math.PI / 2], [-29.8, 10, Math.PI / 2], [10, -29.8, 0], [-12, -29.8, 0], [29.8, 4, -Math.PI / 2]]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(5, 10), lit(0xdfeaff)); win.position.set(x, 1, z); win.rotation.y = ry; env.add(win);
  }
  return env;
}

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createStage(host, { size = [36, 22], onPick, background = 0x0b0b14 } = {}) {
  const [W, D] = size;
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 700 || matchMedia('(pointer: coarse)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  host.appendChild(renderer.domElement);

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  host.appendChild(overlay);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(factoryEnvironment(), 0.03).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.7;

  /* lighting: soft sky fill plus a sun from the front left, casting the shadows */
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a1816, 0.35));
  const sun = new THREE.DirectionalLight(0xfff1df, 2.1);
  sun.position.set(-W * 0.35, 30, W * 0.45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  const sc = sun.shadow.camera; sc.left = -W * 0.75; sc.right = W * 0.75; sc.top = D * 1.1; sc.bottom = -D * 1.1; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  /* isometric camera: orthographic, looking down at about 35 degrees from the front right */
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const target = new THREE.Vector3(0, 2, -1);
  camera.position.set(40, 27, 44).add(target);
  camera.lookAt(target);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.22;
  controls.minZoom = 0.6; controls.maxZoom = 5;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.update();

  /* ambient occlusion (contact shading where parts meet the floor and each other) on desktops; phones render direct */
  let composer = null, ao = null;
  if (!mobile) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    ao = new GTAOPass(scene, camera, 1, 1);
    ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
    ao.blendIntensity = 0.85;
    composer.addPass(ao);
    composer.addPass(new OutputPass());
  }

  let width = 1, height = 1, sized = false;
  const fitSpan = Math.hypot(W, D) * 0.5;
  function resize() {
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    composer?.setSize(width, height);
    const aspect = width / height;
    /* landscape: the whole floor fits; portrait (phones): fit the floor's width, then zoom in on the middle, pan to see the rest */
    const half = aspect > 1.25 ? fitSpan * 0.52 : fitSpan * 0.72 / aspect;
    camera.left = -half * aspect; camera.right = half * aspect; camera.top = half; camera.bottom = -half;
    if (!sized) { camera.zoom = aspect < 0.9 ? 2.1 : 1; sized = true; controls.saveState(); }
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  /* live tags: HTML pinned to 3D points */
  const tags = [];
  function tag(pos, html = '', cls = '') {
    const el = document.createElement('div');
    el.className = 'p3-tag ' + cls;
    el.innerHTML = html;
    overlay.appendChild(el);
    const t = { pos: new THREE.Vector3(...pos), el, set(h) { if (h !== t.html) { t.html = h; el.innerHTML = h; } }, html };
    tags.push(t);
    return t;
  }
  const v = new THREE.Vector3();
  function placeTags() {
    for (const t of tags) {
      v.copy(t.pos).project(camera);
      const x = (v.x * 0.5 + 0.5) * width, y = (-v.y * 0.5 + 0.5) * height;
      const off = t.hidden || v.z > 1 || x < -200 || x > width + 200 || y < -100 || y > height + 100;
      t.el.style.display = off ? 'none' : '';
      t.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  /* picking: tap or click a machine */
  const pickables = [];
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;
  const el = renderer.domElement;
  const onDown = e => { down = [e.clientX, e.clientY]; };
  const onUp = e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; }
    down = null;
    const r = el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, true)[0];
    let o = hit?.object;
    while (o && !o.userData.pick) { o = o.parent; }
    if (o) { onPick?.(o.userData.pick); }
  };
  const onMove = e => {
    if (e.pointerType !== 'mouse' || down) { return; }
    const r = el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    el.style.cursor = ray.intersectObjects(pickables, true).length ? 'pointer' : 'grab';
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointermove', onMove);
  function pickable(obj, key) { obj.userData.pick = key; pickables.push(obj); return obj; }

  /* loop */
  const frames = [];
  const clock = new THREE.Clock();
  let visible = true, raf = 0, alive = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { kick(); } });
  io.observe(host);
  const onVis = () => { if (!document.hidden) { kick(); } };
  document.addEventListener('visibilitychange', onVis);
  function loop() {
    raf = 0;
    if (!alive || !visible || document.hidden) { return; }
    const dt = Math.min(0.1, clock.getDelta());
    for (const f of frames) { f(dt, clock.elapsedTime); }
    controls.update();
    if (composer) { composer.render(); } else { renderer.render(scene, camera); }
    placeTags();
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && alive) { clock.getDelta(); raf = requestAnimationFrame(loop); } }
  kick();

  function resetView() {
    controls.reset();
  }
  controls.saveState();

  function dispose() {
    alive = false;
    cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointermove', onMove);
    controls.dispose();
    scene.traverse(o => {
      o.geometry?.dispose?.();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { for (const k in m) { if (m[k]?.isTexture) { m[k].dispose(); } } m.dispose(); }
    });
    envTex.dispose(); pmrem.dispose(); composer?.dispose?.(); ao?.dispose?.();
    renderer.dispose();
    renderer.forceContextLoss?.();
    host.removeChild(renderer.domElement);
    host.removeChild(overlay);
  }

  return { THREE, scene, camera, renderer, controls, tag, pickable, onFrame: f => frames.push(f), resetView, dispose, mobile };
}
