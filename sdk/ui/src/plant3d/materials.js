/*
 * materials.js: physically based materials for the plant floor, with textures painted at runtime on canvases
 * (brushed grain, epoxy floor, oak staves, corrugated cladding), so nothing is downloaded.
 */
import * as THREE from 'three';

function canvasTex(w, h, paint, { repeat = [1, 1], color = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (color) { t.colorSpace = THREE.SRGBColorSpace; }
  return t;
}

const rnd = (seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; })(42);

/* fine vertical streaks: the roughness map that makes stainless read as brushed */
function brushed(repeat) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      const x = rnd() * w, l = 20 + rnd() * 120, a = 0.05 + rnd() * 0.12;
      g.strokeStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      g.lineWidth = 0.6 + rnd();
      g.beginPath(); g.moveTo(x, rnd() * h); g.lineTo(x + (rnd() - 0.5) * 2, rnd() * h + l); g.stroke();
    }
  }, { repeat, color: false });
}

export function makeMaterials() {
  const rough = brushed([3, 1]);
  const M = {};
  M.steel = new THREE.MeshPhysicalMaterial({ color: 0xdfe3e7, metalness: 1, roughness: 0.2, roughnessMap: rough, envMapIntensity: 1.35, clearcoat: 0.2, clearcoatRoughness: 0.3 });
  M.steelDark = new THREE.MeshStandardMaterial({ color: 0x8f969c, metalness: 0.9, roughness: 0.45 });
  M.galv = new THREE.MeshStandardMaterial({ color: 0xa9b0b6, metalness: 0.85, roughness: 0.55 });
  M.copper = new THREE.MeshPhysicalMaterial({ color: 0xd0855a, metalness: 1, roughness: 0.26, clearcoat: 0.35, clearcoatRoughness: 0.25 });
  M.brass = new THREE.MeshPhysicalMaterial({ color: 0xd9b45e, metalness: 1, roughness: 0.3, clearcoat: 0.2 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.28, envMapIntensity: 1.6, clearcoat: 1, depthWrite: false });
  M.guard = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  M.paintBlue = new THREE.MeshPhysicalMaterial({ color: 0x1d4f91, metalness: 0.25, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  M.paintGreen = new THREE.MeshPhysicalMaterial({ color: 0x2f6b4f, metalness: 0.25, roughness: 0.45, clearcoat: 0.4 });
  M.paintRed = new THREE.MeshPhysicalMaterial({ color: 0xa3221c, metalness: 0.25, roughness: 0.42, clearcoat: 0.5 });
  M.yellow = new THREE.MeshPhysicalMaterial({ color: 0xf2b705, metalness: 0.2, roughness: 0.45, clearcoat: 0.4 });
  M.cabinet = new THREE.MeshStandardMaterial({ color: 0xd6d6d0, metalness: 0.15, roughness: 0.55 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x1d1f22, metalness: 0, roughness: 0.85 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.3, roughness: 0.5 });
  M.alu = new THREE.MeshStandardMaterial({ color: 0xc6cbd0, metalness: 0.9, roughness: 0.38 });
  M.cardboard = new THREE.MeshStandardMaterial({ color: 0xb98b55, metalness: 0, roughness: 0.9 });
  M.pallet = new THREE.MeshStandardMaterial({ color: 0x9c7a4f, metalness: 0, roughness: 0.85 });
  M.amberGlass = new THREE.MeshPhysicalMaterial({ color: 0xa8540f, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.88, clearcoat: 1, envMapIntensity: 1.4 });
  M.label = new THREE.MeshStandardMaterial({ color: 0xf1e9cf, roughness: 0.7 });
  M.cap = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.35, metalness: 0.4 });
  M.water = new THREE.MeshPhysicalMaterial({ color: 0x3c7f9e, metalness: 0, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.85, clearcoat: 1 });

  M.oak = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#8a5a32'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) { g.fillStyle = `hsl(${24 + rnd() * 8}, ${45 + rnd() * 15}%, ${30 + rnd() * 14}%)`; g.fillRect(i * w / 12, 0, w / 12 - 1.5, h); }
      for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(40,20,5,${0.05 + rnd() * 0.12})`; g.beginPath(); const x = rnd() * w; g.moveTo(x, 0); g.bezierCurveTo(x + 4, h / 3, x - 4, h / 1.5, x + rnd() * 3, h); g.stroke(); }
    }, { repeat: [2, 1] }),
    roughness: 0.75, metalness: 0
  });

  M.floor = new THREE.MeshStandardMaterial({
    map: canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#5b6266'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.035})`; const r = 1 + rnd() * 3; g.fillRect(rnd() * w, rnd() * h, r, r); }
      for (let i = 0; i < 18; i++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 70; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(40,40,40,0.09)'); gr.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      g.strokeStyle = 'rgba(30,30,30,0.35)'; g.lineWidth = 2;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); }
    }, { repeat: [3, 2] }),
    roughness: 0.42, metalness: 0.05
  });

  M.wall = new THREE.MeshStandardMaterial({
    map: canvasTex(256, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w / 8, 0);
      gr.addColorStop(0, '#8d949a'); gr.addColorStop(0.5, '#b4babf'); gr.addColorStop(1, '#8d949a');
      g.fillStyle = gr; for (let i = 0; i < 8; i++) { g.save(); g.translate(i * w / 8, 0); g.fillRect(0, 0, w / 8, h); g.restore(); }
    }, { repeat: [14, 1] }),
    roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide
  });
  M.wallBase = new THREE.MeshStandardMaterial({ color: 0x9a9c9a, roughness: 0.9 });
  M.walkway = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.6 });
  M.walkGreen = new THREE.MeshStandardMaterial({ color: 0x3f8a5a, roughness: 0.6 });

  M.flow = color => {
    const t = canvasTex(32, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) { const gr = g.createLinearGradient(0, i * 32, 0, i * 32 + 16); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, i * 32, w, 16); }
    }, { color: false });
    return new THREE.MeshBasicMaterial({ color, alphaMap: t, transparent: true, opacity: 0.4, depthWrite: false });
  };
  M.lamp = (color, on) => new THREE.MeshStandardMaterial({ color: on ? color : 0x222222, emissive: color, emissiveIntensity: on ? 2.2 : 0, roughness: 0.3, transparent: true, opacity: 0.92 });
  M.liquid = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.92 });
  return M;
}
