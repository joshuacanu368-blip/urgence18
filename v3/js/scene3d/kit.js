// Vue 3D d'une intervention : les pièces de la maquette (décors, véhicules, personnages, feu, fumée, eau…).
// Tout est construit en code (formes simples + petites textures dessinées dans un canvas) : rien à télécharger
// à part Three.js (libre, MIT). Pour les téléphones : géométries et matériaux partagés, et les pièces fixes
// d'un engin / d'un arbre / d'un personnage sont fusionnées en un seul maillage (couleurs par sommet).
import * as T from '../vendor/three.module.min.js';
export { T };

const PI = Math.PI, H2 = PI / 2;
const HAS_DOM = typeof document !== 'undefined' && typeof document.createElement === 'function';
const clamp01 = (k) => Math.max(0, Math.min(1, +k || 0));

// ---------- Textures dessinées (canvas, en cache) ----------
const TEX = new Map();
function canvasTex(key, w, h, draw, repeat = false) {
  if (TEX.has(key)) return TEX.get(key);
  let t = null;
  if (HAS_DOM) {
    try {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      if (g) { draw(g, w, h); t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; }
    } catch (e) { t = null; }
  }
  TEX.set(key, t); return t;
}
// Ciel flou pour les reflets (carrosserie, vitres) : dégradé ciel / horizon / sol
function envTex() {
  const t = canvasTex('env', 128, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#6f9fd6'); gr.addColorStop(0.42, '#dfeaf4'); gr.addColorStop(0.5, '#a7aca4'); gr.addColorStop(0.62, '#5d6656'); gr.addColorStop(1, '#2e3328');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  if (t) t.mapping = T.EquirectangularReflectionMapping;
  return t;
}
const txt = (g, s, col, size, x, y, font = 'Arial, Helvetica, sans-serif') => { g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
const TX = {
  shutter: () => canvasTex('shutter', 32, 64, (g, w, h) => { g.fillStyle = '#cfd4da'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = '#8f98a2'; g.fillRect(0, y, w, 1); g.fillStyle = '#eef1f4'; g.fillRect(0, y + 1, w, 1); } }, true),
  batt: (a = '#e6f032', b = '#d0101e') => canvasTex(`batt${a}${b}`, 64, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.fillStyle = b; g.fillRect(32, 0, 32, 32); g.fillRect(0, 32, 32, 32); }, true),
  chev: (a = '#e6f032', b = '#d0101e') => canvasTex(`chev${a}${b}`, 64, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.fillStyle = b; for (let x = -96; x < 96; x += 32) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 80, 0); g.lineTo(x + 64, 0); g.closePath(); g.fill(); } }, true),
  tape: () => canvasTex('tape', 64, 16, (g) => { g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 64, 16); g.fillStyle = '#d8232a'; for (let x = -32; x < 96; x += 32) { g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 16, 16); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.closePath(); g.fill(); } }, true),
  word: (s, col = '#ffffff', size = 70) => canvasTex(`w${s}${col}${size}`, 1024, 128, (g, w, h) => txt(g, s, col, size, w / 2, h / 2 + 3)),
  plate: () => canvasTex('plate', 128, 32, (g) => { g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#1f4fa8'; g.fillRect(0, 0, 14, 32); g.fillRect(114, 0, 14, 32); txt(g, 'AB-123-CD', '#111', 19, 64, 17); }),
  pump: () => canvasTex('pump', 256, 160, (g) => {
    g.fillStyle = '#80868e'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#5d636b'; g.fillRect(8, 8, 240, 60); g.fillRect(8, 78, 240, 74);
    for (let i = 0; i < 4; i++) { g.fillStyle = '#f4f4f4'; g.beginPath(); g.arc(40 + i * 58, 38, 20, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(40 + i * 58, 38); g.lineTo(52 + i * 58, 26); g.stroke(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#2b6cd4' : '#d8232a'; g.fillRect(22 + i * 46, 96, 30, 14); g.fillStyle = '#c9ced4'; g.beginPath(); g.arc(37 + i * 46, 132, 11, 0, 7); g.fill(); }
  }),
  inside: (dark) => canvasTex(`inside${dark ? 1 : 0}`, 128, 128, (g) => {
    g.fillStyle = dark ? '#3a3d42' : '#e6ebef'; g.fillRect(0, 0, 128, 128); g.fillStyle = dark ? '#2a2c30' : '#c3ccd4'; g.fillRect(0, 100, 128, 28);
    g.fillStyle = dark ? '#4a4e55' : '#cfd7de'; for (let i = 0; i < 3; i++) g.fillRect(6, 10 + i * 28, 36, 22); for (let i = 0; i < 3; i++) g.fillRect(86, 10 + i * 28, 36, 22);
    if (!dark) { g.fillStyle = '#ff7a1a'; g.fillRect(44, 74, 40, 22); g.fillStyle = '#8a8f98'; g.fillRect(44, 96, 40, 6); g.fillStyle = '#2b6cd4'; g.fillRect(50, 20, 28, 18); }
    else { g.fillStyle = '#d8232a'; g.fillRect(50, 70, 28, 26); }
  }),
  liv: (k) => canvasTex(`liv${k}`, 1024, 128, (g, w, h) => {
    if (k === 'PS') { g.fillStyle = '#1f3c8a'; g.fillRect(0, 14, w, 86); g.fillStyle = '#d8232a'; g.fillRect(0, 104, w, 14); txt(g, 'POLICE', '#ffffff', 70, w / 2, 59); }
    else if (k === 'GEND') { g.fillStyle = '#f4f4f4'; g.fillRect(0, 6, w, 10); g.fillRect(0, 112, w, 10); txt(g, 'GENDARMERIE', '#ffffff', 64, w / 2 - 40, 64); g.fillStyle = '#1f4fa8'; g.fillRect(w - 90, 40, 24, 48); g.fillStyle = '#ffffff'; g.fillRect(w - 66, 40, 24, 48); g.fillStyle = '#d8232a'; g.fillRect(w - 42, 40, 24, 48); }
    else if (k === 'SMUR') { g.fillStyle = '#1f4fa8'; g.fillRect(0, 4, w, 16); g.fillRect(0, 108, w, 16); g.fillStyle = '#ff6a1f'; g.fillRect(0, 22, w, 84); for (let x = 0; x < w; x += 96) { g.fillStyle = '#ffd21f'; g.fillRect(x, 22, 48, 84); } g.fillStyle = 'rgba(31,79,168,0.92)'; g.fillRect(w / 2 - 250, 26, 500, 76); txt(g, 'SAMU · SMUR', '#ffffff', 60, w / 2, 65); }
    else if (k === 'AMBU') { g.fillStyle = '#2b6cd4'; g.fillRect(0, 16, w, 96); txt(g, 'AMBULANCE', '#ffffff', 68, w / 2 + 50, 66); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(130, 64, 44, 0, 7); g.fill(); g.fillStyle = '#2b6cd4'; for (let i = 0; i < 3; i++) { g.save(); g.translate(130, 64); g.rotate(i * PI / 3); g.fillRect(-8, -36, 16, 72); g.restore(); } }
    else if (k === 'VL') { g.fillStyle = '#f4f4f4'; g.fillRect(0, 22, w, 84); txt(g, 'SAPEURS-POMPIERS', '#c8102e', 58, w / 2, 66); }
  }),
  smoke: () => canvasTex('smoke', 64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
  glow: () => canvasTex('glow', 64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,230,160,1)'); r.addColorStop(0.35, 'rgba(255,120,30,0.7)'); r.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
  flame: () => canvasTex('flame', 64, 128, (g) => {
    const gr = g.createRadialGradient(32, 104, 3, 32, 86, 66);
    gr.addColorStop(0, 'rgba(255,250,215,1)'); gr.addColorStop(0.25, 'rgba(255,205,80,0.95)'); gr.addColorStop(0.55, 'rgba(255,115,20,0.6)'); gr.addColorStop(1, 'rgba(190,40,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(42, 38, 62, 66, 58, 100); g.bezierCurveTo(55, 126, 9, 126, 6, 100); g.bezierCurveTo(2, 66, 22, 38, 32, 2); g.fill();
  }),
};

// ---------- Matériaux et formes de base ----------
const MATS = new Map();
// mat(couleur, options) : matériau réaliste (PBR) partagé. Options Three.js acceptées (emissive, transparent, opacity, side…)
// + env: 1 pour des reflets du ciel (carrosserie, vitres, chrome).
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  let m = MATS.get(k);
  if (!m) {
    const { env, ...rest } = o;
    m = new T.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...rest });
    if (env) { const e = envTex(); if (e) { m.envMap = e; m.envMapIntensity = typeof env === 'number' ? env : 0.8; } }
    MATS.set(k, m);
  }
  return m;
}
const PAINT = { roughness: 0.34, metalness: 0.25, env: 0.9 }, GLASS = { roughness: 0.05, metalness: 0.3, env: 1 }, CHROME = { roughness: 0.2, metalness: 0.85, env: 1 };
const METAL = { roughness: 0.42, metalness: 0.55, env: 0.8 }, RUBBER = { roughness: 0.93 }, PLAST = { roughness: 0.6 }, FABRIC = { roughness: 0.95 };
const LEAF = { roughness: 0.9, flatShading: true }, BARK = { roughness: 0.95, flatShading: true }, SKINM = { roughness: 0.7 };
const LAMP_W = { emissive: '#fff2cf', emissiveIntensity: 0.55, roughness: 0.2 }, LAMP_R = { emissive: '#ff1a1a', emissiveIntensity: 0.4, roughness: 0.3 }, LAMP_O = { emissive: '#ff8a00', emissiveIntensity: 0.3, roughness: 0.3 };
const DGLASS = '#151d27';
const TMATS = new Map();
function tmat(key, tex, o = {}) { const k = key + JSON.stringify(o); if (!TMATS.has(k)) TMATS.set(k, new T.MeshStandardMaterial({ map: tex, roughness: 0.55, ...o })); return TMATS.get(k); }
const ALPHA = { alphaTest: 0.35 };

const GEO = new Map();
const geo = (k, make) => { let g = GEO.get(k); if (!g) { g = make(); GEO.set(k, g); } return g; };
const gBox = (w, h, d) => geo(`b${w},${h},${d}`, () => new T.BoxGeometry(w, h, d));
const gCyl = (rt, rb, h, seg = 10) => geo(`c${rt},${rb},${h},${seg}`, () => new T.CylinderGeometry(rt, rb, h, seg));
const gBall = (r) => geo(`s${r}`, () => new T.SphereGeometry(r, 12, 8));
const gCap = (r, len, seg = 7) => geo(`q${r},${len},${seg}`, () => new T.CapsuleGeometry(r, len, 3, seg));
// Pavé posé sur le sol : (x, y, z) = centre de sa base
export function box(w, h, d, color, x = 0, y = 0, z = 0, o) {
  const m = new T.Mesh(gBox(w, h, d), mat(color, o));
  m.position.set(x, y + h / 2, z); return m;
}
export function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 10, o) {
  const m = new T.Mesh(gCyl(rt, rb, h, seg), mat(color, o));
  m.position.set(x, y + h / 2, z); return m;
}
export function ball(r, color, x = 0, y = 0, z = 0, o) {
  const m = new T.Mesh(gBall(r), mat(color, o));
  m.position.set(x, y, z); return m;
}
export function cone(r, h, color, x = 0, y = 0, z = 0, seg = 8, o) {
  const m = new T.Mesh(geo(`k${r},${h},${seg}`, () => new T.ConeGeometry(r, h, seg)), mat(color, o));
  m.position.set(x, y + h / 2, z); return m;
}
export function plane(w, d, color, x = 0, y = 0.01, z = 0, o) {
  const m = new T.Mesh(geo(`p${w},${d}`, () => new T.PlaneGeometry(w, d)), mat(color, o));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); return m;
}
export function group(...kids) { const g = new T.Group(); for (const k of kids.flat()) if (k) g.add(k); return g; }
export const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (l) => l[Math.floor(Math.random() * l.length)];

// Maillage centré (x, y, z) avec rotation ; c = couleur ou matériau
function M(g, c, o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new T.Mesh(g, c && c.isMaterial ? c : mat(c, o)); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx, ry, rz); return m;
}
const cb = (w, h, d, c, o, x, y, z, rx, ry, rz) => M(gBox(w, h, d), c, o, x, y, z, rx, ry, rz); // pavé centré
const xcyl = (r, w, c, o, x, y, z, seg = 14) => M(gCyl(r, r, w, seg), c, o, x, y, z, 0, 0, H2); // cylindre couché (axe x)
const zcyl = (rt, rb, l, c, o, x, y, z, seg = 10) => M(gCyl(rt, rb, l, seg), c, o, x, y, z, H2); // cylindre couché (axe z)
const _up = new T.Vector3(0, 1, 0), _d = new T.Vector3();
function rod(S, a, b, r, c, o, seg = 6) { // tube droit entre deux points
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _d.length() || 0.001;
  const m = M(gCyl(r, r, +len.toFixed(3), seg), c, o, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(_up, _d.normalize()); S.add(m); return m;
}
// Profil de côté (z horizontal, y vertical) extrudé sur la largeur (axe x), centré, bords arrondis
function prof(key, depth, draw, bev = 0.04) {
  return geo(`x${key}|${depth}|${bev}`, () => {
    const s = new T.Shape(); draw(s);
    const d = Math.max(0.01, depth - 2 * bev);
    const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 10 });
    g.rotateY(-H2); g.translate(d / 2, 0, 0); g.computeVertexNormals(); return g;
  });
}
const lp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// Plaque (vitre inclinée, montant…) entre deux points [z, y] du profil, décalée vers l'extérieur
function slab(S, a, b, width, th, c, o, out = 0.012, x = 0) {
  const dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy) || 0.01, nz = dy / len, ny = -dz / len;
  const m = M(gBox(width, +len.toFixed(3), th), c, o, x, (a[1] + b[1]) / 2 + ny * out, (a[0] + b[0]) / 2 + nz * out, Math.atan2(dz, dy));
  S.add(m); return m;
}
// Décor plat texturé (bande, inscription, volet…)
const gDecal = (w, h, ur = 1, vr = 1) => geo(`d${w},${h},${ur},${vr}`, () => {
  const g = new T.PlaneGeometry(w, h); if (ur !== 1 || vr !== 1) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ur, uv.getY(i) * vr); } return g;
});
function decal(S, tex, key, w, h, x, y, z, ry = 0, ur = 1, vr = 1, o) {
  if (!tex) return null;
  const m = new T.Mesh(gDecal(+w.toFixed(3), +h.toFixed(3), +ur.toFixed(2), +vr.toFixed(2)), tmat(key, tex, o)); m.position.set(x, y, z); m.rotation.y = ry; S.add(m); return m;
}
function sideDecal(S, tex, key, w, h, y, z, hw, ur, vr, o) { for (const sx of [1, -1]) decal(S, tex, key, w, h, sx * (hw + 0.007), y, z, sx * H2, ur, vr, o); }

// ---------- Fusion des pièces fixes (1 maillage par famille de matériau, couleurs par sommet) ----------
const _v = new T.Vector3(), _nm = new T.Matrix3();
const VMATS = new Map();
function vmat(a) {
  const k = `${a.roughness}|${a.metalness}|${a.side}|${a.flatShading ? 1 : 0}|${a.envMap ? a.envMapIntensity : 0}`;
  let m = VMATS.get(k);
  if (!m) { m = new T.MeshStandardMaterial({ vertexColors: true, roughness: a.roughness, metalness: a.metalness, side: a.side, flatShading: a.flatShading }); if (a.envMap) { m.envMap = a.envMap; m.envMapIntensity = a.envMapIntensity; } VMATS.set(k, m); }
  return m;
}
function mergeParts(root) {
  root.updateMatrixWorld(true);
  const B = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const a = o.material, solo = !!(a.map || a.transparent || a.alphaTest > 0 || (a.emissive && a.emissive.getHex() !== 0));
    const m = solo ? a : vmat(a);
    let b = B.get(m); if (!b) B.set(m, b = { m, solo, items: [], n: 0 });
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    b.items.push({ g, w: o.matrixWorld.clone(), c: a.color }); b.n += g.attributes.position.count;
  });
  const out = [];
  for (const b of B.values()) {
    const pos = new Float32Array(b.n * 3), nor = new Float32Array(b.n * 3), ex = new Float32Array(b.n * (b.solo ? 2 : 3));
    let i = 0;
    for (const it of b.items) {
      const P = it.g.attributes.position, N = it.g.attributes.normal, U = it.g.attributes.uv; _nm.getNormalMatrix(it.w);
      for (let j = 0; j < P.count; j++, i++) {
        _v.fromBufferAttribute(P, j).applyMatrix4(it.w); pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z;
        if (N) { _v.fromBufferAttribute(N, j).applyMatrix3(_nm).normalize(); nor[i * 3] = _v.x; nor[i * 3 + 1] = _v.y; nor[i * 3 + 2] = _v.z; }
        if (b.solo) { if (U) { ex[i * 2] = U.getX(j); ex[i * 2 + 1] = U.getY(j); } } else { ex[i * 3] = it.c.r; ex[i * 3 + 1] = it.c.g; ex[i * 3 + 2] = it.c.b; }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute(b.solo ? 'uv' : 'color', new T.BufferAttribute(ex, b.solo ? 2 : 3));
    g.computeBoundingSphere(); out.push({ g, m: b.m });
  }
  return out;
}
const BAKED = new Map();
// baked(clé, construction) : construit une fois, puis renvoie à chaque appel un groupe qui partage les maillages fusionnés
function baked(key, build) {
  let parts = BAKED.get(key); if (!parts) { parts = mergeParts(build()); BAKED.set(key, parts); }
  const g = new T.Group(); for (const p of parts) g.add(new T.Mesh(p.g, p.m)); return g;
}
const grp = () => new T.Group();

// Étiquette (nom d'un engin, « Victime »…) toujours tournée vers la caméra
export function label(text, color = '#ffffff', bg = 'rgba(10,16,30,.82)', scale = 1) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44;
  g.font = `bold ${fs}px system-ui, Arial, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 30; c.width = w; c.height = fs + 22;
  g.font = `bold ${fs}px system-ui, Arial, sans-serif`;
  g.fillStyle = bg; g.beginPath(); g.roundRect?.(0, 0, w, c.height, 16); if (!g.roundRect) g.rect(0, 0, w, c.height); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 15, c.height / 2 + 2);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set((w / c.height) * 0.9 * scale, 0.9 * scale, 1); s.renderOrder = 10;
  return s;
}

// ---------- Couleurs ----------
export const C = {
  herbe: '#6f9a4a', herbe2: '#85ab56', terre: '#8a6a45', sable: '#e2cf98', route: '#44474d', trottoir: '#a9a6a0', ligne: '#f2f2f2',
  mur: '#e9dcc6', mur2: '#d6c2a4', mur3: '#c9cdd3', toit: '#a0522d', toit2: '#5c5f66', vitre: '#9cc7e6', bois: '#8b5a2b', eau: '#3c7fb8',
  rouge: '#c8102e', blanc: '#f4f4f4', noir: '#1b1c1f', gris: '#8a8f98', jaune: '#f2c230', orange: '#ff7a1a', bleu: '#1f4fa8',
  pompier: '#1d2a4a', police: '#1b2340', gend: '#22305a', raid: '#16181b', roche: '#8c8478', neige: '#f0f3f6',
};
const SKIN = ['#f1c9a5', '#e0ac7e', '#c68b59', '#8d5a3b', '#f5d6bd'];
const HAIR = ['#2a1d14', '#4a3121', '#6b4a2b', '#a87a45', '#d9b77a', '#151515'];
const CLOTH = ['#3a6ea5', '#a83c3c', '#4d8a4a', '#d9a13b', '#6b4c9a', '#2f2f2f', '#c2c2c2', '#8a5a3b', '#d46a8a', '#3b8a8a'];
const PANTS = ['#2b3d5c', '#3b3b3b', '#5a4a3a', '#1f2a3a', '#4f5d6e', '#6b6250'];

// ---------- Personnages ----------
// kind : pompier, smur, police, gend, raid, ambu, civil, enfant, age, suspect ; les poses sont animées dans updatePerson()
// Repère : debout sur le sol (y = 0), regarde vers +z, ~1,75 m (enfant ≈ 1,08 m). Le bras « R » est du côté +x.
const OUTFIT = {
  pompier: { top: '#1c2742', legs: '#1c2742', shoe: '#0f0f10', hat: 'f1', boots: 1, bands: ['#d7e02f', '#c9ced6'] },
  smur: { top: '#f1f3f5', legs: '#25324d', shoe: '#1a1a1a', boots: 1, bands: ['#ff6a1a', '#c9ced6'] },
  ambu: { top: '#e9eef4', legs: '#263a5e', shoe: '#1a1a1a', bands: ['#2b6cd4'] },
  police: { top: '#1b2340', legs: '#1b2340', shoe: '#0e0e10', hat: 'cap', boots: 1, belt: '#0c0c0c', patch: 1 },
  gend: { top: '#22305a', legs: '#1c2748', shoe: '#0e0e10', hat: 'kepi', boots: 1, belt: '#0c0c0c', patch: 1 },
  raid: { top: '#16181b', legs: '#16181b', shoe: '#0b0b0b', hat: 'helmet', boots: 1, belt: '#0b0b0b', vest: '#2a2d31', glove: '#0d0d0f', patch: 1 },
  suspect: { top: '#262629', legs: '#1f2a3a', shoe: '#e8e8e8', hat: 'hood' },
};
const ring = (S, r, y, h, c, zs = 0.62) => { const m = M(gCyl(r, r, h, 12), c, FABRIC, 0, y, 0); m.scale.z = zs; S.add(m); };
const chestR = (y) => 0.155 + (0.2 - 0.155) * (y - 0.06) / 0.46;
function segPelvis(legs, F) {
  const S = grp(); const p = M(gCyl(0.165, 0.142, 0.2, 12), legs, FABRIC, 0, -0.06, 0); p.scale.z = 0.68; S.add(p);
  if (F.belt) { ring(S, 0.168, 0.03, 0.05, F.belt, 0.7); S.add(cb(0.05, 0.14, 0.1, '#0d0d0d', PLAST, 0.175, -0.03, -0.02)); }
  return S;
}
function segTorso(kind, top, skin, F) {
  const S = grp();
  const ch = M(gCyl(0.2, 0.155, 0.46, 12), top, FABRIC, 0, 0.29, 0); ch.scale.z = 0.62; S.add(ch);
  for (const sx of [-1, 1]) { const sh = M(gBall(0.072), top, FABRIC, sx * 0.19, 0.475, 0); sh.scale.set(1, 0.85, 0.9); S.add(sh); }
  S.add(M(gCyl(0.047, 0.055, 0.13, 8), skin, SKINM, 0, 0.55, 0));
  const B = F.bands || [];
  if (kind === 'pompier') { ring(S, chestR(0.37) + 0.006, 0.37, 0.05, B[0]); ring(S, chestR(0.33) + 0.006, 0.33, 0.028, B[1]); ring(S, chestR(0.13) + 0.006, 0.13, 0.05, B[0]); ring(S, chestR(0.095) + 0.006, 0.095, 0.028, B[1]); ring(S, 0.075, 0.52, 0.06, top, 1); }
  else if (B.length) { ring(S, chestR(0.36) + 0.006, 0.36, kind === 'smur' ? 0.08 : 0.06, B[0]); if (B[1]) ring(S, chestR(0.31) + 0.006, 0.31, 0.03, B[1]); }
  if (F.vest) { const v = M(gCyl(0.215, 0.18, 0.34, 12), F.vest, FABRIC, 0, 0.34, 0); v.scale.z = 0.7; S.add(v); for (const x of [-0.1, 0, 0.1]) S.add(cb(0.08, 0.1, 0.05, '#1f2226', FABRIC, x, 0.27, 0.14)); }
  if (F.patch) { S.add(cb(0.2, 0.06, 0.01, '#f4f4f4', FABRIC, 0, 0.4, -0.128)); S.add(cb(0.05, 0.09, 0.03, '#111', PLAST, 0.09, 0.41, 0.13)); }
  if (kind === 'suspect') { const h = M(gBall(0.12), top, FABRIC, 0, 0.52, -0.08); h.scale.set(1.1, 0.6, 0.7); S.add(h); S.add(cb(0.2, 0.1, 0.02, '#1c1c1f', FABRIC, 0, 0.16, 0.115)); }
  if (kind === 'smur' || kind === 'ambu') S.add(cb(0.04, 0.07, 0.01, '#2b6cd4', FABRIC, 0.08, 0.43, 0.125));
  return S;
}
const gHair = () => geo('hair', () => new T.SphereGeometry(0.113, 12, 8, 0, PI * 2, 0, PI * 0.5));
const gShell = (r, th) => geo(`sh${r},${th}`, () => new T.SphereGeometry(r, 14, 8, 0, PI * 2, 0, PI * th));
function segHead(kind, skin, hair, style, F) {
  const S = grp();
  const sk = M(gBall(0.105), skin, SKINM, 0, 0.11, 0); sk.scale.set(0.9, 1.08, 1); S.add(sk);
  for (const sx of [-1, 1]) {
    S.add(cb(0.024, 0.013, 0.012, '#1b1b1b', PLAST, sx * 0.035, 0.125, 0.099));
    S.add(cb(0.036, 0.011, 0.012, style === 'bald' ? skin : hair, FABRIC, sx * 0.036, 0.147, 0.097));
    const ear = M(gBall(0.024), skin, SKINM, sx * 0.094, 0.11, 0); ear.scale.set(0.45, 1, 0.8); S.add(ear);
  }
  S.add(cb(0.022, 0.04, 0.032, skin, SKINM, 0, 0.1, 0.105)); S.add(cb(0.042, 0.011, 0.01, '#8a4a3a', SKINM, 0, 0.063, 0.096));
  if (style !== 'bald') { const h = M(gHair(), hair, FABRIC, 0, 0.115, -0.006, -0.3); h.scale.set(0.93, 1.08, 1.02); S.add(h); }
  if (style === 'long') S.add(cb(0.19, 0.22, 0.05, hair, FABRIC, 0, 0.03, -0.075));
  if (style === 'glasses') S.add(cb(0.11, 0.022, 0.01, '#222', PLAST, 0, 0.126, 0.108));
  switch (F.hat) {
    case 'f1': { const h = M(gShell(0.132, 0.58), '#e6e9ee', { roughness: 0.22, metalness: 0.6, env: 1 }, 0, 0.115, -0.01, -0.18); h.scale.set(0.96, 1.05, 1.1); S.add(h); S.add(cb(0.03, 0.03, 0.24, '#e6e9ee', METAL, 0, 0.25, -0.02)); S.add(cb(0.21, 0.06, 0.02, '#a8842a', GLASS, 0, 0.21, 0.125, -0.7)); S.add(cb(0.22, 0.1, 0.02, '#1c2742', FABRIC, 0, 0.045, -0.115)); break; }
    case 'cap': S.add(M(gCyl(0.108, 0.104, 0.07, 14), '#121a33', FABRIC, 0, 0.2, 0)); S.add(M(gCyl(0.125, 0.11, 0.035, 14), '#121a33', FABRIC, 0, 0.25, 0)); S.add(cb(0.15, 0.012, 0.08, '#0a0a0a', PLAST, 0, 0.172, 0.1, 0.15)); S.add(cb(0.03, 0.03, 0.008, '#d9c36a', METAL, 0, 0.22, 0.11)); break;
    case 'kepi': S.add(M(gCyl(0.1, 0.108, 0.1, 14), '#1a2446', FABRIC, 0, 0.215, 0)); S.add(M(gCyl(0.109, 0.109, 0.022, 14), '#c9ced6', METAL, 0, 0.18, 0)); S.add(cb(0.15, 0.012, 0.08, '#0a0a0a', PLAST, 0, 0.168, 0.1, 0.15)); break;
    case 'helmet': { const h = M(gShell(0.13, 0.6), '#121316', PLAST, 0, 0.11, -0.005, -0.1); h.scale.set(1, 1.03, 1.08); S.add(h); S.add(cb(0.19, 0.045, 0.02, '#0a0b0d', GLASS, 0, 0.125, 0.112)); break; }
    case 'hood': { const h = M(gShell(0.124, 0.62), F.hoodCol || '#262629', FABRIC, 0, 0.105, -0.012, -0.35); h.scale.set(1, 1.04, 1.06); S.add(h); break; }
  }
  return S;
}
function segUpperArm(kind, top, F) {
  const S = grp(); S.add(M(gCap(0.05, 0.19), top, FABRIC, 0, -0.145, 0));
  if (kind === 'pompier') { S.add(M(gCyl(0.055, 0.055, 0.035, 10), F.bands[0], FABRIC, 0, -0.2, 0)); S.add(M(gCyl(0.055, 0.055, 0.022, 10), F.bands[1], FABRIC, 0, -0.232, 0)); }
  return S;
}
function segForearm(kind, top, skin, F) {
  const S = grp(); S.add(M(gCap(0.043, 0.18), top, FABRIC, 0, -0.125, 0));
  if (kind === 'pompier') { S.add(M(gCyl(0.047, 0.047, 0.035, 10), F.bands[0], FABRIC, 0, -0.16, 0)); S.add(M(gCyl(0.047, 0.047, 0.02, 10), F.bands[1], FABRIC, 0, -0.19, 0)); }
  const h = M(gBall(0.045), F.glove || skin, SKINM, 0, -0.285, 0.005); h.scale.set(0.62, 1.15, 0.95); S.add(h);
  const th = M(gBall(0.018), F.glove || skin, SKINM, 0, -0.27, 0.035); S.add(th);
  return S;
}
function segThigh(legs) { const S = grp(); S.add(M(gCap(0.07, 0.3), legs, FABRIC, 0, -0.22, 0)); return S; }
function segShin(kind, legs, shoe, F) {
  const S = grp(); S.add(M(gCap(0.056, 0.3), legs, FABRIC, 0, -0.2, 0));
  if (kind === 'pompier') { S.add(M(gCyl(0.06, 0.06, 0.03, 10), F.bands[1], FABRIC, 0, -0.2, 0)); S.add(M(gCyl(0.06, 0.06, 0.035, 10), F.bands[0], FABRIC, 0, -0.24, 0)); }
  if (F.boots) S.add(M(gCyl(0.062, 0.058, 0.16, 10), shoe, PLAST, 0, -0.36, 0.005));
  S.add(cb(0.1, 0.085, 0.25, shoe, PLAST, 0, -0.428, 0.04));
  return S;
}
// Accessoires tenus en main (repère de la main : -y = vers les doigts, +z = devant quand le bras pend)
const PROPS = {
  bag: () => { const S = grp(); S.add(cb(0.24, 0.3, 0.5, '#c8202a', FABRIC, 0, -0.2, 0)); S.add(cb(0.245, 0.035, 0.505, '#c9ced6', FABRIC, 0, -0.13, 0)); S.add(cb(0.25, 0.12, 0.035, '#f4f4f4', FABRIC, 0, -0.24, 0.1)); S.add(cb(0.25, 0.035, 0.12, '#f4f4f4', FABRIC, 0, -0.24, 0.1)); S.add(cb(0.04, 0.07, 0.14, '#1a1a1a', FABRIC, 0, -0.03, 0)); return S; },
  o2: () => { const S = grp(); S.add(cb(0.2, 0.26, 0.46, '#1f5fbf', FABRIC, 0, -0.18, 0)); S.add(cb(0.205, 0.04, 0.465, '#f4f4f4', FABRIC, 0, -0.14, 0)); S.add(M(gCyl(0.045, 0.045, 0.1, 10), '#f4f4f4', PLAST, 0, -0.04, 0.17)); S.add(cb(0.04, 0.07, 0.14, '#1a1a1a', FABRIC, 0, -0.03, 0)); return S; },
  defib: () => { const S = grp(); S.add(cb(0.13, 0.28, 0.34, '#f2c230', PLAST, 0, -0.19, 0)); S.add(cb(0.135, 0.18, 0.24, '#2e9a46', PLAST, 0, -0.2, 0)); S.add(cb(0.14, 0.06, 0.06, '#d8232a', PLAST, 0, -0.2, 0)); S.add(cb(0.04, 0.06, 0.14, '#1a1a1a', PLAST, 0, -0.03, 0)); return S; },
  tablet: () => { const S = grp(); S.add(cb(0.27, 0.19, 0.016, '#1d1f22', PLAST)); S.add(cb(0.23, 0.15, 0.004, '#5b8fd1', { emissive: '#3d6fb0', emissiveIntensity: 0.6, roughness: 0.2 }, 0, 0, 0.009)); return S; },
  radio: () => { const S = grp(); S.add(cb(0.06, 0.16, 0.036, '#151515', PLAST, 0, -0.05, 0)); S.add(M(gCyl(0.006, 0.009, 0.11, 6), '#111', PLAST, 0.015, -0.18, 0)); S.add(M(gCyl(0.01, 0.01, 0.02, 6), '#ff7a1a', PLAST, -0.015, -0.14, 0)); S.add(cb(0.045, 0.05, 0.004, '#2a2a2a', PLAST, 0, -0.08, 0.02)); return S; },
  phone: () => { const S = grp(); S.add(cb(0.07, 0.145, 0.01, '#111214', PLAST, 0, -0.06, 0.02)); return S; },
  nozzle: () => { const S = grp(); S.add(M(gCyl(0.028, 0.034, 0.34, 10), '#c9ced4', METAL, 0, -0.13, 0)); S.add(M(gCyl(0.048, 0.03, 0.09, 10), '#d8232a', PLAST, 0, -0.33, 0)); S.add(cb(0.03, 0.05, 0.11, '#1a1a1a', PLAST, 0, -0.04, -0.05)); S.add(M(gCyl(0.042, 0.042, 0.05, 10), '#b9bec4', METAL, 0, 0.07, 0)); S.add(M(gCyl(0.04, 0.04, 0.4, 8), '#ece6d6', FABRIC, 0, 0.29, 0)); return S; },
};
const HAND_XF = { tablet: [[-0.14, -0.1, 0.03], [-0.5, 0, 0]] };
const GROUND_ROT = { tablet: [-H2, 0, 0], radio: [0, 0, H2], phone: [-H2, 0, 0], nozzle: [H2, 0, 0] };
const WEAPON = {
  couteau: () => { const S = grp(); S.add(cb(0.022, 0.09, 0.03, '#2a2a2a', PLAST, 0, -0.28, 0.03)); S.add(cb(0.01, 0.2, 0.03, '#d7dbe0', CHROME, 0, -0.42, 0.03)); return S; },
  pistolet: () => { const S = grp(); S.add(cb(0.03, 0.2, 0.045, '#151515', METAL, 0, -0.36, 0.02)); S.add(cb(0.028, 0.05, 0.1, '#151515', PLAST, 0, -0.28, -0.03)); return S; },
};
function propObj(name) {
  const o = baked(`prop|${name}`, PROPS[name]); const xf = HAND_XF[name];
  if (xf) { o.position.set(...xf[0]); o.rotation.set(...xf[1]); }
  return o;
}
const AUTO_PROP = { call: 'phone', radio: 'radio', tablet: 'tablet', hose: 'nozzle', bag: 'bag' };
const BAGS = new Set(['bag', 'o2', 'defib']);

export function person(kind = 'civil', o = {}) {
  const child = kind === 'enfant', old = kind === 'age', s = child ? 0.62 : 1;
  const F = OUTFIT[kind] || {};
  const skin = o.skin || pick(SKIN);
  const top = o.top || F.top || (old ? pick(['#7d6b5d', '#5d6b7d', '#8a7a6a', '#6a5a6a']) : pick(CLOTH));
  const legs = o.legs || F.legs || pick(PANTS);
  const shoe = F.shoe || pick(['#2a2a2a', '#e8e8e8', '#5a3a22', '#1a1a1a']);
  const hair = old ? pick(['#d8d8d8', '#bdbdbd', '#e8e8e8']) : pick(HAIR);
  const style = F.hat ? 'short' : old ? (Math.random() < 0.5 ? 'glasses' : 'short') : Math.random() < (child ? 0.3 : 0.35) ? 'long' : Math.random() < 0.12 ? 'bald' : 'short';
  const Fk = kind === 'suspect' ? { ...F, hoodCol: top } : F;
  const g = new T.Group(), body = new T.Group(); body.scale.setScalar(s); g.add(body);
  const hips = new T.Group(); hips.position.y = 0.92; body.add(hips);
  hips.add(baked(`pel|${legs}|${F.belt || ''}`, () => segPelvis(legs, F)));
  const torso = new T.Group(); hips.add(torso); torso.add(baked(`tor|${kind}|${top}|${skin}`, () => segTorso(kind, top, skin, F)));
  const head = new T.Group(); head.position.y = 0.6; torso.add(head);
  head.add(baked(`hd|${kind}|${skin}|${hair}|${style}|${kind === 'suspect' ? top : ''}`, () => segHead(kind, skin, hair, style, Fk)));
  const arm = (sx) => {
    const a = new T.Group(); a.position.set(sx * 0.205, 0.48, 0); torso.add(a);
    a.add(baked(`ua|${kind}|${top}`, () => segUpperArm(kind, top, F)));
    const el = new T.Group(); el.position.y = -0.29; a.add(el); el.add(baked(`fa|${kind}|${top}|${skin}`, () => segForearm(kind, top, skin, F)));
    const hand = new T.Group(); hand.position.set(0, -0.29, 0.01); el.add(hand);
    return [a, el, hand];
  };
  const [armL, elbowL, handL] = arm(-1), [armR, elbowR, handR] = arm(1);
  const leg = (sx) => {
    const l = new T.Group(); l.position.set(sx * 0.095, 0, 0); hips.add(l); l.add(baked(`th|${legs}`, () => segThigh(legs)));
    const kn = new T.Group(); kn.position.y = -0.45; l.add(kn); kn.add(baked(`sn|${kind}|${legs}|${shoe}`, () => segShin(kind, legs, shoe, F)));
    return [l, kn];
  };
  const [legL, kneeL] = leg(-1), [legR, kneeR] = leg(1);
  if (o.arme && WEAPON[o.arme]) handR.add(baked(`arme|${o.arme}`, WEAPON[o.arme]).translateY(0.29));
  let shield = null;
  if (kind === 'raid' && o.bouclier !== false) {
    shield = baked('bouclier', () => { const S = grp(); S.add(cb(0.55, 0.9, 0.04, '#2a2d33', PLAST)); S.add(cb(0.3, 0.08, 0.02, DGLASS, GLASS, 0, 0.3, 0.025)); S.add(cb(0.4, 0.08, 0.01, '#f4f4f4', PLAST, 0, 0.1, 0.025)); return S; });
    torso.add(shield);
  }
  g.userData = { kind, pose: o.pose || 'stand', t: Math.random() * 6, ph: Math.random() * 6.28, old, legL, legR, kneeL, kneeR, armL, armR, elbowL, elbowR, handL, handR, torso, hips, head, body, shield, s, cur: new Float32Array(NJ), autos: {}, autoName: null, autoObj: null, prop: null, propObj: null };
  updatePerson(g, 0);
  return g;
}
// Articulations animées (valeurs cibles, puis lissage pour des transitions douces)
const NJ = 24, TGT = new Float32Array(NJ);
const LLX = 0, LLZ = 1, LRX = 2, LRZ = 3, KL = 4, KR = 5, ALX = 6, ALY = 7, ALZ = 8, ARX = 9, ARY = 10, ARZ = 11, EL = 12, ER = 13, QX = 14, QY = 15, QZ = 16, HX = 17, HY = 18, HZ = 19, PY = 20, PRX = 21, PRZ = 22, PZ = 23;
function armsTablet(P) { P[ALX] = P[ARX] = -0.45; P[EL] = P[ER] = -1.15; P[ALZ] = 0.15; P[ARZ] = -0.15; }
function armRadio(P) { P[ARX] = -0.75; P[ARZ] = -0.12; P[ER] = -2.35; }
function poseTargets(u, P) {
  const t = u.t, old = u.old, pr = u.prop; P.fill(0);
  const br = Math.sin(t * 1.6 + u.ph) * 0.012; // respiration
  P[PY] = 0.92 + br * 0.15; P[ALZ] = -0.07; P[ARZ] = 0.07; P[EL] = P[ER] = -0.14; P[QX] = (old ? 0.16 : 0.02) + br; P[HX] = old ? -0.1 : 0;
  switch (u.pose) {
    case 'walk': case 'run': {
      const run = u.pose === 'run', w = t * (run ? 11 : old ? 6 : 7.6) + u.ph, s = Math.sin(w), c = Math.cos(w), A = run ? 0.85 : old ? 0.32 : 0.52;
      P[LLX] = s * A; P[LRX] = -s * A;
      P[KL] = (run ? 0.3 : 0.08) + Math.max(0, -c) * (run ? 1.4 : 0.8); P[KR] = (run ? 0.3 : 0.08) + Math.max(0, c) * (run ? 1.4 : 0.8);
      P[ALX] = -s * A * (run ? 1.1 : 0.8); P[ARX] = s * A * (run ? 1.1 : 0.8);
      P[EL] = P[ER] = run ? -1.3 : -0.25 - Math.abs(s) * 0.15;
      P[PY] = (run ? 0.89 : 0.9) + Math.abs(c) * (run ? 0.06 : 0.03);
      P[QY] = s * (run ? 0.12 : 0.07); P[HY] = -P[QY] * 0.8; P[QX] += run ? 0.2 : 0.04;
      if (pr && BAGS.has(pr)) { P[ARX] = s * 0.1; P[ARZ] = 0.16; P[ER] = -0.08; P[QZ] = 0.04; }
      else if (pr === 'tablet') { armsTablet(P); P[HX] = 0.3; }
      else if (pr === 'nozzle') { P[ARX] = -0.6; P[ER] = -0.95; P[ALX] = -0.8; P[EL] = -0.7; P[ALZ] = 0.3; }
      else if (pr === 'radio') armRadio(P);
      break;
    }
    case 'kneel': P[LLX] = -1.35; P[KL] = 1.35; P[LRX] = 0.15; P[KR] = 1.42; P[PY] = 0.52; P[QX] = 0.35; P[HX] = 0.35;
      P[ALX] = -0.85 + Math.sin(t * 2) * 0.12; P[EL] = -0.55; P[ARX] = -1.0 + Math.sin(t * 2.6) * 0.18; P[ER] = -0.45; break;
    case 'cpr': { const k = Math.max(0, Math.sin(t * 11)); P[LLX] = P[LRX] = -0.15; P[KL] = P[KR] = 1.72; P[LLZ] = -0.12; P[LRZ] = 0.12; P[PY] = 0.52 + k * 0.015;
      P[QX] = 0.55 + k * 0.12; P[ALX] = P[ARX] = -0.95 - k * 0.1; P[EL] = P[ER] = 0; P[ALZ] = 0.28; P[ARZ] = -0.28; P[HX] = 0.25; break; }
    case 'lie': P[PY] = 0.14; P[PRX] = -H2; P[ALZ] = -0.22; P[ARZ] = 0.22; P[EL] = P[ER] = -0.1; P[QX] = br * 0.5; P[HX] = 0;
      if (u.agite) { P[ARX] = Math.sin(t * 3) * 0.5; P[ALX] = Math.sin(t * 2.3 + 1) * 0.3; P[LLX] = Math.sin(t * 2) * 0.15; P[HY] = Math.sin(t * 1.5) * 0.4; } break;
    case 'sit': P[LLX] = P[LRX] = -1.5; P[KL] = P[KR] = 1.5; P[LLZ] = -0.08; P[LRZ] = 0.08; P[PY] = 0.48; P[ALX] = P[ARX] = -0.55; P[EL] = P[ER] = -0.75; P[QX] = -0.04 + br;
      if (u.agite) { P[ARX] = -0.9 + Math.sin(t * 3) * 0.4; P[HY] = Math.sin(t * 1.2) * 0.3; } break;
    case 'floor': P[LLX] = P[LRX] = -1.5; P[KL] = P[KR] = 0.1; P[LLZ] = -0.1; P[LRZ] = 0.1; P[PY] = 0.13; P[QX] = -0.2 + br; P[ALX] = P[ARX] = 0.45; P[ALZ] = -0.25; P[ARZ] = 0.25; P[EL] = P[ER] = 0; break;
    case 'wave': P[ARZ] = 2.55 + Math.sin(t * 7) * 0.3; P[ER] = -0.35 + Math.sin(t * 7 + 1) * 0.2; P[ARX] = -0.2; P[HX] = -0.08; break;
    case 'call': P[ARX] = -1.1; P[ARZ] = 0.35; P[ER] = -2.6; P[HZ] = -0.12; P[HX] = 0.05; P[ALX] = -0.1; P[QY] = Math.sin(t * 0.7) * 0.1; break; // téléphone à l'oreille
    case 'radio': armRadio(P); P[HX] = 0.12; P[HY] = 0.15; P[ALZ] = -0.1; break; // radio portative à la bouche
    case 'tablet': armsTablet(P); P[HX] = 0.45; P[QX] = 0.05 + br; break; // remplit la fiche sur la tablette
    case 'bag': P[ARZ] = 0.16; P[ARX] = 0.04; P[ER] = -0.05; P[QZ] = 0.04; break; // porte un sac (main R)
    case 'carry2': P[ALX] = P[ARX] = -0.35; P[EL] = P[ER] = -0.9; P[ALZ] = 0.1; P[ARZ] = -0.1; P[QX] = 0.08; break; // porte à deux mains devant (brancard)
    case 'handsup': P[ALZ] = -2.75; P[ARZ] = 2.75; P[EL] = P[ER] = -0.25; P[HX] = -0.05; break;
    case 'menace': P[ARX] = -1.45 + Math.sin(t * 3) * 0.12; P[ER] = -0.05; P[ALX] = -0.35; P[EL] = -0.6; P[LLX] = -0.2; P[LRX] = 0.15; P[KL] = 0.15; P[QY] = -0.15; break;
    case 'hose': P[LLX] = -0.45; P[KL] = 0.55; P[LRX] = 0.35; P[KR] = 0.25; P[PY] = 0.86; P[QX] = 0.15; P[ALX] = -0.9; P[EL] = -0.75; P[ALZ] = 0.35; P[ARX] = -0.6; P[ER] = -0.95; P[ARZ] = -0.1; P[HX] = -0.05; break;
    case 'work': P[QX] = 0.5 + Math.sin(t * 5) * 0.1; P[ALX] = -1.15 + Math.sin(t * 6) * 0.3; P[ARX] = -1.15 - Math.sin(t * 6) * 0.3; P[EL] = P[ER] = -0.55; P[LLX] = -0.25; P[KL] = 0.35; P[LRX] = 0.1; P[KR] = 0.25; P[PY] = 0.88; P[HX] = 0.2; break;
    case 'point': P[ARX] = -1.5; P[ER] = -0.05; P[ARZ] = 0.05; P[HY] = 0.05; break;
    case 'shield': P[ALX] = -0.9; P[EL] = -0.9; P[ALZ] = 0.3; P[ARX] = -1.35; P[ER] = -0.2; P[QX] = 0.22; P[PY] = 0.84; P[LLX] = -0.5; P[KL] = 0.6; P[LRX] = 0.35; P[KR] = 0.3; P[HX] = -0.1; break;
    case 'swim': P[PY] = -0.5 + Math.sin(t * 2) * 0.04; P[ARZ] = 2.2 + Math.sin(t * 4) * 0.6; P[ALZ] = -(2.2 - Math.sin(t * 4) * 0.6); P[EL] = P[ER] = -0.3; P[LLX] = Math.sin(t * 3) * 0.4; P[LRX] = -Math.sin(t * 3) * 0.4; P[KL] = P[KR] = 0.4; break;
    case 'climb': P[ALX] = -2.8 + Math.sin(t * 2) * 0.15; P[ARX] = -2.5 - Math.sin(t * 2) * 0.15; P[EL] = P[ER] = -0.35; P[LLX] = -0.7 - Math.sin(t * 2) * 0.3; P[KL] = 1.1; P[LRX] = -0.1; P[KR] = 0.3; P[QX] = 0.1; break;
    case 'carry': P[ALX] = P[ARX] = -0.6; P[EL] = P[ER] = -0.9; P[ALZ] = 0.12; P[ARZ] = -0.12; break;
    default: // debout : respiration, regard qui balaie
      P[HY] = Math.sin(t * 0.35 + u.ph) * 0.25;
      if (pr && BAGS.has(pr)) { P[ARZ] = 0.16; P[ER] = -0.05; P[QZ] = 0.04; } else if (pr === 'tablet') { armsTablet(P); P[HX] = 0.4; } else if (pr === 'radio') armRadio(P);
  }
}
export function updatePerson(p, dt) {
  const u = p.userData; u.t += dt;
  poseTargets(u, TGT);
  const c = u.cur, k = !u.init || !(dt > 0) ? 1 : 1 - Math.exp(-dt * 11); u.init = true;
  for (let i = 0; i < NJ; i++) c[i] += (TGT[i] - c[i]) * k;
  u.legL.rotation.set(c[LLX], 0, c[LLZ]); u.legR.rotation.set(c[LRX], 0, c[LRZ]); u.kneeL.rotation.x = c[KL]; u.kneeR.rotation.x = c[KR];
  u.armL.rotation.set(c[ALX], c[ALY], c[ALZ]); u.armR.rotation.set(c[ARX], c[ARY], c[ARZ]); u.elbowL.rotation.x = c[EL]; u.elbowR.rotation.x = c[ER];
  u.torso.rotation.set(c[QX], c[QY], c[QZ]); u.head.rotation.set(c[HX], c[HY], c[HZ]);
  u.hips.position.set(0, c[PY], c[PZ]); u.hips.rotation.set(c[PRX], 0, c[PRZ]);
  // accessoire automatique de la pose (téléphone, radio, tablette, lance, sac) s'il n'en tient pas déjà un
  const want = u.prop ? null : AUTO_PROP[u.pose] || null;
  if (want !== u.autoName) {
    if (u.autoObj) u.autoObj.visible = false;
    u.autoName = want; u.autoObj = null;
    if (want) { let a = u.autos[want]; if (!a) { a = u.autos[want] = propObj(want); u.handR.add(a); } a.visible = true; u.autoObj = a; }
  }
  if (u.shield) { if (u.pose === 'shield') { u.shield.position.set(-0.04, 0.22, 0.4); u.shield.rotation.set(0, 0, 0); } else { u.shield.position.set(-0.3, 0.12, 0.02); u.shield.rotation.set(0, H2, 0); } }
}
// holdProp(personne, nom) : met un accessoire dans la main R ('bag', 'o2', 'defib', 'tablet', 'radio', 'nozzle', 'phone' ; 'none' = lâche)
export function holdProp(p, name = 'none') {
  const u = p?.userData; if (!u || !u.handR) return null;
  if (u.propObj) { u.propObj.parent?.remove(u.propObj); u.propObj = null; }
  u.prop = null;
  if (!name || name === 'none' || !PROPS[name]) { updatePerson(p, 0); return null; }
  const o = propObj(name); u.handR.add(o); u.propObj = o; u.prop = name;
  if (u.autoObj) { u.autoObj.visible = false; u.autoObj = null; u.autoName = null; }
  return o;
}
// groundProp(nom) : le même accessoire posé au sol (origine au sol), p. ex. le sac à côté d'une victime
export function groundProp(name = 'bag') {
  const o = new T.Group(); if (!PROPS[name]) return o;
  o.add(baked(`gprop|${name}`, () => {
    const S = grp(), p = PROPS[name](); const r = GROUND_ROT[name]; if (r) p.rotation.set(...r); S.add(p); S.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(p); p.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); return S;
  }));
  return o;
}
// hoseLine(points) : tuyau d'incendie posé au sol qui suit les points [x, y, z] (ou [x, z])
export function hoseLine(points = []) {
  const g = new T.Group(), pts = [];
  for (const p of points || []) {
    const v = p.length === 2 ? new T.Vector3(p[0], 0.045, p[1]) : new T.Vector3(p[0], (p[1] || 0) + 0.045, p[2]);
    if (!pts.length || pts[pts.length - 1].distanceTo(v) > 0.01) pts.push(v);
  }
  if (pts.length < 2) return g;
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal'), len = curve.getLength();
  const tube = new T.Mesh(new T.TubeGeometry(curve, Math.min(400, Math.max(8, Math.ceil(len * 3))), 0.045, 7, false), mat('#ece6d6', { roughness: 0.8 }));
  g.add(tube);
  for (const t of [0, 1]) { const m = M(gCyl(0.058, 0.058, 0.1, 10), '#b9bec4', METAL); m.position.copy(curve.getPointAt(t)); m.quaternion.setFromUnitVectors(_up, curve.getTangentAt(t)); g.add(m); }
  g.userData.curve = curve; g.userData.length = len;
  return g;
}

// ---------- Véhicules : pièces communes ----------
function wheel(S, x, z, r, tw, rim = '#b9bec4', dual = false) {
  const sx = Math.sign(x) || 1;
  S.add(xcyl(r, tw, '#1c1c1e', RUBBER, x, r, z, 20));
  S.add(xcyl(+(r * 0.9).toFixed(3), tw + 0.012, '#2b2b2d', RUBBER, x, r, z, 20)); // flanc
  S.add(xcyl(+(r * 0.6).toFixed(3), 0.03, rim, METAL, x + sx * (tw / 2 - 0.005), r, z, 16)); // jante
  S.add(xcyl(+(r * 0.2).toFixed(3), 0.06, '#80868e', METAL, x + sx * (tw / 2 + 0.01), r, z, 8)); // moyeu
  if (dual) S.add(xcyl(+(r * 0.5).toFixed(3), 0.02, '#2b2b2d', RUBBER, x - sx * 0.02, r, z, 12));
}
function wheels(S, W, zs, r, tw, rim, dualFrom = 99) { zs.forEach((z, i) => { for (const sx of [-1, 1]) wheel(S, sx * (W / 2 - tw / 2 - 0.02), z, r, tw, rim, i >= dualFrom); S.add(cb(W - 0.12, r + 0.1, 2 * r + 0.2, '#0f1011', RUBBER, 0, r + 0.15, z)); }); }
// Bas de caisse avec passages de roues (dans un profil, du z arrière vers l'avant)
function arches(s, y0, zs, r, R) { for (const za of [...zs].sort((a, b) => a - b)) { s.lineTo(za - R, y0); s.absarc(za, r + 0.02, R, PI, 0, true); s.lineTo(za + R, y0); } }
function flasher(g, c, w, h, d, x, y, z) { // gyrophare : son propre matériau pour clignoter
  const m = new T.Mesh(gBox(w, h, d), new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.2, roughness: 0.25, metalness: 0.1 }));
  m.position.set(x, y, z); g.add(m); g.userData.lights.push(m); return m;
}
function barBase(S, y, z, w) { S.add(cb(w, 0.07, 0.32, '#1a1a1c', PLAST, 0, y + 0.035, z)); S.add(cb(0.08, 0.06, 0.2, '#1a1a1c', PLAST, -w / 2 + 0.15, y - 0.01, z)); S.add(cb(0.08, 0.06, 0.2, '#1a1a1c', PLAST, w / 2 - 0.15, y - 0.01, z)); }
function barLights(g, y, z, w, n = 4, cols = ['#2d6bff']) { const lw = (w - 0.08) / n; for (let i = 0; i < n; i++) flasher(g, cols[i % cols.length], +(lw - 0.03).toFixed(3), 0.12, 0.27, -w / 2 + 0.04 + lw * (i + 0.5), y + 0.13, z); }
function mirrors(S, W, y, z, c = '#151515') { for (const sx of [-1, 1]) { S.add(cb(0.3, 0.035, 0.035, '#111', PLAST, sx * (W / 2 + 0.13), y + 0.1, z)); S.add(cb(0.07, 0.34, 0.2, c, PLAST, sx * (W / 2 + 0.3), y, z)); } }
function ladderFlat(S, len, w, x, y, z, c = '#c9ced4') {
  S.add(cb(0.05, 0.08, len, c, METAL, x - w / 2, y, z), cb(0.05, 0.08, len, c, METAL, x + w / 2, y, z));
  for (let k = -len / 2 + 0.15; k < len / 2; k += 0.3) S.add(M(gCyl(0.018, 0.018, w, 5), c, METAL, x, y, z + k, 0, 0, H2));
}
function roofRail(S, W, y, z0, z1) { const zm = (z0 + z1) / 2, l = z1 - z0; for (const sx of [-1, 1]) { S.add(cb(0.04, 0.04, l, '#c9ced4', METAL, sx * (W / 2 - 0.06), y + 0.2, zm)); for (let z = z0; z <= z1 + 0.01; z += l / Math.max(1, Math.round(l / 1.2))) S.add(cb(0.035, 0.2, 0.035, '#c9ced4', METAL, sx * (W / 2 - 0.06), y + 0.1, z)); } }
function frontFace(S, W, z1, o = {}) { // calandre, pare-chocs, phares, plaque
  const gy = o.grilleY || 1.15, gh = o.grilleH || 0.45;
  S.add(cb(W - (o.gw || 0.5), gh, 0.04, '#17181a', PLAST, 0, gy, z1 + 0.012));
  for (let i = 0; i < 3; i++) S.add(cb(W - (o.gw || 0.5) - 0.05, 0.025, 0.02, '#c8ccd0', CHROME, 0, gy - gh / 2 + gh * (i + 1) / 4, z1 + 0.035));
  S.add(cb(W + 0.04, o.bh || 0.3, 0.2, '#2a2b2e', PLAST, 0, o.by || 0.6, z1 + 0.05));
  for (const sx of [-1, 1]) {
    S.add(cb(o.lw || 0.4, o.lh || 0.16, 0.04, '#fffbe8', LAMP_W, sx * (W / 2 - (o.lx || 0.34)), o.ly || 0.92, z1 + 0.02));
    S.add(cb(0.11, 0.09, 0.04, '#ffb040', LAMP_O, sx * (W / 2 - 0.08), o.ly || 0.92, z1 + 0.02));
  }
  const pl = TX.plate(); if (pl) decal(S, pl, 'plate', 0.52, 0.11, 0, o.by || 0.6, z1 + 0.152); else S.add(cb(0.52, 0.11, 0.01, '#f4f4f4', PLAST, 0, o.by || 0.6, z1 + 0.152));
}
function rearFace(S, W, z0, y, o = {}) { // feux, plaque, pare-chocs arrière
  for (const sx of [-1, 1]) { S.add(cb(o.tw || 0.16, o.th || 0.3, 0.04, '#a0000a', LAMP_R, sx * (W / 2 - (o.tx || 0.14)), y, z0 - 0.022)); S.add(cb(o.tw || 0.16, 0.08, 0.04, '#ffb040', LAMP_O, sx * (W / 2 - (o.tx || 0.14)), y + (o.th || 0.3) / 2 + 0.05, z0 - 0.022)); }
  const pl = TX.plate(); if (pl) decal(S, pl, 'plate', 0.52, 0.11, 0, o.py || y - 0.1, z0 - 0.03, PI);
  if (o.bumper !== false) S.add(cb(W - 0.1, 0.14, 0.3, '#2a2b2e', PLAST, 0, o.by || 0.5, z0 - 0.1));
}
// Portes arrière à deux battants (pivots sur les bords) → renvoie openRear(k)
function rearDoors(g, key, W, y0, y1, zBack, col, o = {}) {
  const lw = W / 2 - 0.07, h = y1 - y0, leaves = [];
  for (const sx of [-1, 1]) {
    const piv = new T.Group(); piv.position.set(sx * (W / 2 - 0.07), y0, zBack - 0.026); g.add(piv);
    piv.add(baked(`rd|${key}|${sx}`, () => {
      const S = grp(), c = -sx * lw / 2;
      S.add(cb(lw - 0.012, h, 0.045, col, PAINT, c, h / 2, 0));
      if (o.win !== false) S.add(cb(lw - 0.2, +(h * 0.27).toFixed(3), 0.02, o.glass || DGLASS, GLASS, c, h * 0.78, -0.02));
      if (o.chev) decal(S, TX.chev(), 'chev', lw - 0.06, h * 0.3, c, h * 0.2, -0.024, PI, sx * lw / 0.35, 1);
      if (o.band) decal(S, o.band, o.bandKey, lw - 0.012, 0.18, c, o.bandY - y0, -0.024, PI, lw / 0.36, 1);
      S.add(cb(0.03, 0.2, 0.04, '#222', PLAST, c - sx * (lw / 2 - 0.1), h * 0.5, -0.03));
      return S;
    }));
    leaves.push([piv, sx]);
  }
  return (k) => { k = clamp01(k); for (const [p, sx] of leaves) p.rotation.y = -sx * k * 2.4; };
}
// Porte latérale coulissante côté +x (fourgons) → renvoie openDoor(k)
function slideDoor(g, key, W, y0, y1, zc, len, col, o = {}) {
  const d = new T.Group(); d.position.set(W / 2 + 0.026, y0, zc); d.visible = false; g.add(d);
  d.add(baked(`sd|${key}`, () => { const S = grp(), h = y1 - y0; S.add(cb(0.04, h, len, col, PAINT, 0, h / 2, 0)); if (o.win) S.add(cb(0.02, 0.5, len * 0.6, o.win, GLASS, 0.02, h - 0.55, 0)); S.add(cb(0.03, 0.04, 0.2, '#222', PLAST, 0.03, h * 0.5, len / 2 - 0.2)); return S; }));
  const hole = cb(0.01, y1 - y0 - 0.05, len - 0.05, '#15181c', PLAST, W / 2 + 0.004, (y0 + y1) / 2, zc); hole.visible = false; g.add(hole);
  return (k) => { k = clamp01(k); d.visible = hole.visible = k > 0.002; d.position.z = zc - len * 0.95 * k; d.position.x = W / 2 + 0.026 + 0.07 * Math.min(1, k * 5); };
}
function setUse(g, w, l, h, side, rear) {
  const u = g.userData; u.size = { w, l, h };
  u.rear = rear || new T.Vector3(0, 0, -l / 2 - 0.8); u.side = side;
  if (!u.openRear) u.openRear = () => {}; if (!u.openDoor) u.openDoor = () => {};
}

// ---------- Engins pompiers à cabine avancée (FPT, FPTL, CCF, VSR, EPA) ----------
function fireTruck(g, type, p) {
  const { L, W, Hc, cabL, H, r, axles } = p, col = C.rouge, y0 = p.clear || 0.62, z1 = L / 2, zc = z1 - cabL, zb1 = zc - 0.05, zb0 = -L / 2, R = r + 0.1;
  const zf = axles[0], rear = axles.slice(1).sort((a, b) => a - b), yTopR = H - 0.2, yBotR = 1.4;
  g.add(baked(`ft|${type}`, () => {
    const S = grp();
    // cabine
    S.add(M(prof(`tcab|${type}`, W, (s) => { s.moveTo(zc, y0); arches(s, y0, [zf], r, R); s.lineTo(z1, y0); s.lineTo(z1, 1.5); s.lineTo(z1 - 0.12, Hc - 0.16); s.quadraticCurveTo(z1 - 0.15, Hc, z1 - 0.42, Hc); s.lineTo(zc, Hc); }), col, PAINT));
    const a = [z1, 1.5], b = [z1 - 0.12, Hc - 0.16];
    slab(S, lp(a, b, 0.17), lp(a, b, 0.95), W - 0.26, 0.03, DGLASS, GLASS, 0.016);
    S.add(cb(W - 0.3, 0.035, 0.03, '#111', PLAST, 0, Hc - 0.22, z1 - 0.06));
    const yw0 = 1.68, yw1 = Hc - 0.26;
    S.add(cb(W + 0.014, yw1 - yw0, 0.9, DGLASS, GLASS, 0, (yw0 + yw1) / 2, z1 - 0.72));
    if (cabL > 2.3) S.add(cb(W + 0.014, yw1 - yw0 - 0.05, 0.85, DGLASS, GLASS, 0, (yw0 + yw1) / 2 + 0.02, zc + 0.6));
    for (const zq of cabL > 2.3 ? [z1 - 0.2, z1 - 1.24, zc + 0.1] : [z1 - 0.2, z1 - 1.24]) S.add(cb(W + 0.016, 1.62 - y0 - 0.1, 0.014, '#4e0710', PLAST, 0, (y0 + 0.1 + 1.62) / 2, zq));
    S.add(cb(W + 0.02, 0.03, 0.16, '#222', PLAST, 0, 1.6, z1 - 1.05)); if (cabL > 2.3) S.add(cb(W + 0.02, 0.03, 0.16, '#222', PLAST, 0, 1.6, zc + 0.3));
    S.add(cb(W + 0.06, 0.05, 0.4, '#2a2b2d', METAL, 0, y0 - 0.2, z1 - 0.36)); if (cabL > 2.3) S.add(cb(W + 0.06, 0.05, 0.38, '#2a2b2d', METAL, 0, y0 - 0.2, zc + 0.42));
    frontFace(S, W, z1, { grilleY: 1.15, grilleH: 0.42, by: y0 - 0.02, ly: 0.86 });
    mirrors(S, W, 2.05, z1 - 0.3);
    barBase(S, Hc, z1 - 0.5, W - 0.6);
    sideDecal(S, TX.batt(), 'batt', cabL - 0.12, 0.18, 1.29, zc + cabL / 2, W / 2, (cabL - 0.12) / 0.36, 1);
    sideDecal(S, TX.word('SAPEURS-POMPIERS'), 'wSP', cabL - 0.5, 0.2, 1.52, zc + cabL / 2 + 0.05, W / 2, 1, 1, ALPHA);
    if (p.bull) { for (const sx of [-1, 1]) { rod(S, [sx * (W / 2 - 0.1), 0.45, z1 + 0.25], [sx * (W / 2 - 0.1), 1.2, z1 + 0.22], 0.04, '#2a2b2e', METAL); rod(S, [sx * 0.35, 0.45, z1 + 0.28], [sx * 0.35, 1.0, z1 + 0.26], 0.035, '#2a2b2e', METAL); } rod(S, [-(W / 2 - 0.1), 1.2, z1 + 0.22], [W / 2 - 0.1, 1.2, z1 + 0.22], 0.04, '#2a2b2e', METAL); rod(S, [-(W / 2 - 0.1), 0.8, z1 + 0.27], [W / 2 - 0.1, 0.8, z1 + 0.27], 0.035, '#2a2b2e', METAL); }
    S.add(cb(W - 0.7, 0.32, L - 1.2, '#1d1e20', PLAST, 0, y0 - 0.14, -0.2)); // châssis
    // caisse à volets roulants
    S.add(M(prof(`tbody|${type}`, W, (s) => { s.moveTo(zb0, y0); arches(s, y0, rear, r, R); s.lineTo(zb1, y0); s.lineTo(zb1, H); s.lineTo(zb0, H); }, 0.03), col, PAINT));
    const sh = TX.shutter(), bl = zb1 - zb0 - 0.2, n = Math.max(2, Math.round(bl / 1.3)), cw = bl / n;
    for (let i = 0; i < n; i++) {
      const zm = zb0 + 0.1 + cw * (i + 0.5), hU = H - 0.18 - 1.44;
      if (hU > 0.3) { sideDecal(S, sh, 'shutter', cw - 0.1, hU, 1.44 + hU / 2, zm, W / 2, 1, hU / 0.5); S.add(cb(W + 0.024, 0.035, 0.3, '#2b2b2b', PLAST, 0, 1.5, zm)); }
      if (rear.every((za) => Math.abs(zm - za) > R + cw / 2 + 0.02)) sideDecal(S, sh, 'shutter', cw - 0.1, 0.42, y0 + 0.31, zm, W / 2, 1, 0.84);
    }
    sideDecal(S, TX.batt(), 'batt', zb1 - zb0, 0.18, 1.29, (zb0 + zb1) / 2, W / 2, (zb1 - zb0) / 0.36, 1);
    // arrière : chevrons, feux, marchepied, (volet de la pompe)
    for (const sx of [-1, 1]) decal(S, TX.chev(), 'chev', W / 2 - 0.08, 0.5, sx * (W / 4 - 0.02), y0 + 0.32, zb0 - 0.006, PI, sx * (W / 2 - 0.08) / 0.35, 1);
    rearFace(S, W, zb0, y0 + 0.35, { tw: 0.2, th: 0.28, tx: 0.16, py: y0 + 0.15, by: y0 - 0.1 });
    if (p.rearShutter) {
      const pump = TX.pump(); if (pump) decal(S, pump, 'pump', W - 0.4, yTopR - yBotR, 0, (yTopR + yBotR) / 2, zb0 - 0.005, PI); else S.add(cb(W - 0.4, yTopR - yBotR, 0.01, '#6a6f76', METAL, 0, (yTopR + yBotR) / 2, zb0 - 0.005));
      S.add(cb(W - 0.2, 0.08, 0.07, col, PAINT, 0, yTopR + 0.04, zb0 - 0.035)); for (const sx of [-1, 1]) S.add(cb(0.08, yTopR - yBotR, 0.07, col, PAINT, sx * (W / 2 - 0.14), (yTopR + yBotR) / 2, zb0 - 0.035));
    } else if (type !== 'EPA') decal(S, sh, 'shutter', W - 0.4, yTopR - yBotR, 0, (yTopR + yBotR) / 2, zb0 - 0.006, PI, 1, (yTopR - yBotR) / 0.5);
    // toit
    if (p.roof === 'ladders') { roofRail(S, W, H, zb0 + 0.3, zb1 - 0.2); for (const z of [zb0 + 0.8, (zb0 + zb1) / 2, zb1 - 0.6]) S.add(cb(W - 0.3, 0.05, 0.08, '#b9bec4', METAL, 0, H + 0.03, z)); ladderFlat(S, +(L * 0.6).toFixed(2), 0.46, -0.45, H + 0.1, (zb0 + zb1) / 2 + 0.3); ladderFlat(S, +(L * 0.5).toFixed(2), 0.42, 0.45, H + 0.1, (zb0 + zb1) / 2); S.add(cb(0.5, 0.3, 1.0, '#8a8f98', METAL, 0, H + 0.15, zb0 + 0.9)); }
    if (p.roof === 'ccf') { roofRail(S, W, H, zb0 + 0.2, zb1 - 0.2); S.add(cb(W - 0.5, 0.35, 1.6, '#b3101f', PAINT, 0, H + 0.17, (zb0 + zb1) / 2)); ladderFlat(S, 3.2, 0.42, 0, H + 0.4, (zb0 + zb1) / 2); rod(S, [-(W / 2 - 0.2), Hc + 0.05, z1 - 0.3], [W / 2 - 0.2, Hc + 0.05, z1 - 0.3], 0.03, '#c8102e', PAINT); }
    if (p.roof === 'vsr') { roofRail(S, W, H, zb0 + 0.2, zb1 - 0.2); S.add(M(gCyl(0.06, 0.06, 2.2, 8), '#c9ced4', METAL, 0.5, H + 0.15, (zb0 + zb1) / 2, H2)); S.add(cb(0.5, 0.22, 0.3, '#2a2b2e', PLAST, 0.5, H + 0.2, zb0 + 0.6)); S.add(cb(0.9, 0.35, 1.4, '#8a8f98', METAL, -0.4, H + 0.17, (zb0 + zb1) / 2)); }
    if (type === 'EPA') {
      for (const sx of [-1, 1]) for (const z of [zb0 + 0.5, zb1 - 0.4]) { S.add(cb(0.18, 0.55, 0.3, '#2a2b2e', METAL, sx * (W / 2 - 0.05), y0 + 0.05, z)); S.add(cb(0.32, 0.06, 0.32, '#2a2b2e', METAL, sx * (W / 2 - 0.05), y0 - 0.25, z)); }
      S.add(cb(0.5, 0.25, 0.3, '#2a2b2e', METAL, 0, Hc + 0.12, z1 - 0.9));
      decal(S, TX.batt(), 'batt', W - 0.2, 0.18, 0, 1.29, zb0 - 0.007, PI, (W - 0.2) / 0.36, 1);
    }
    wheels(S, W, [zf, ...rear], r, rear.length > 1 ? 0.36 : 0.42, '#d9dde2', 1);
    return S;
  }));
  barLights(g, Hc, z1 - 0.5, W - 0.6, 4);
  for (const sx of [-1, 1]) { flasher(g, '#2d6bff', 0.16, 0.08, 0.03, sx * 0.55, 1.45, z1 + 0.03); flasher(g, '#2d6bff', 0.16, 0.14, 0.14, sx * (W / 2 - 0.12), H + 0.08, zb0 + 0.12); }
  if (p.rearShutter) {
    const tex = TX.shutter(), hS = yTopR - yBotR, sh = new T.Mesh(gDecal(W - 0.36, +hS.toFixed(3), 1, +(hS / 0.5).toFixed(2)), tex ? tmat('shutter', tex) : mat('#cfd4da', METAL));
    sh.position.set(0, yTopR - hS / 2, zb0 - 0.03); sh.rotation.y = PI; g.add(sh);
    g.userData.openRear = (k) => { const s = Math.max(0.04, 1 - clamp01(k)); sh.scale.y = s; sh.position.y = yTopR - hS * s / 2; };
  }
  setUse(g, W, L, H + 0.3, new T.Vector3(W / 2 + 0.7, 0, cabL > 2.3 ? zc + 0.6 : z1 - 0.9));
}
// Échelle de l'EPA : les plans d'échelle coulissent (sans s'étirer) quand le jeu allonge arm.scale.z
const _mA = new T.Matrix4(), _mB = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _one = new T.Vector3(1, 1, 1), _p = new T.Vector3();
function onArm(m, arm, zOf, level, y0) {
  const fix = () => {
    const s = Math.max(0.05, arm.scale.z);
    _mA.makeScale(1, 1, 1 / s); _e.set(level ? -arm.rotation.x : 0, 0, 0); _q.setFromEuler(_e); _p.set(0, y0, zOf(s));
    _mB.compose(_p, _q, _one); m.matrixWorld.multiplyMatrices(arm.matrixWorld, _mA).multiply(_mB);
  };
  m.frustumCulled = false; m.onBeforeRender = fix;
  m.onBeforeShadow = (r, o, cam, shadowCam) => { fix(); m.modelViewMatrix.multiplyMatrices(shadowCam.matrixWorldInverse, m.matrixWorld); m.normalMatrix.getNormalMatrix(m.modelViewMatrix); };
}
function epaLadder(g, L, H) {
  const turn = new T.Group(); turn.position.set(0, H + 0.12, -L / 2 + 1.7); g.add(turn);
  turn.add(baked('epa-turn', () => {
    const S = grp(); S.add(M(gCyl(0.78, 0.82, 0.2, 20), '#2b2c30', METAL, 0, 0.1, 0)); S.add(cb(1.1, 0.55, 1.2, C.rouge, PAINT, 0, 0.47, -0.1));
    for (const sx of [-1, 1]) S.add(cb(0.12, 0.55, 0.5, '#d9dde2', METAL, sx * 0.42, 0.75, 0.1));
    S.add(cb(0.45, 0.5, 0.3, '#d9dde2', METAL, 0.78, 0.45, -0.55)); S.add(cb(0.3, 0.2, 0.02, DGLASS, GLASS, 0.78, 0.6, -0.39)); return S;
  }));
  const arm = new T.Group(); arm.position.set(0, 0.8, 0); turn.add(arm);
  const ns = 5, Ls = 6.4;
  for (let i = 0; i < ns; i++) {
    const sec = baked(`epa-sec${i}`, () => {
      const S = grp(), w = 0.68 - i * 0.07, rh = 0.16 - i * 0.015;
      for (const sx of [-1, 1]) { S.add(cb(0.06, rh, Ls, '#d9dde2', METAL, sx * w / 2, 0, Ls / 2)); S.add(cb(0.035, 0.035, Ls, '#d9dde2', METAL, sx * w / 2, 0.32, Ls / 2)); for (let z = 0.2; z < Ls; z += 1.05) S.add(cb(0.03, 0.32, 0.03, '#d9dde2', METAL, sx * w / 2, 0.16, z)); }
      for (let z = 0.15; z < Ls; z += 0.3) S.add(M(gCyl(0.018, 0.018, w, 5), '#bfc4ca', METAL, 0, 0, z, 0, 0, H2));
      if (i === 0) S.add(cb(0.2, 0.2, 0.5, C.rouge, PAINT, 0, -0.15, 0.3));
      return S;
    });
    for (const m of sec.children) onArm(m, arm, (s) => i * Math.max(0, 8 * s - Ls) / (ns - 1), false, i * 0.06);
    arm.add(sec);
  }
  const nac = baked('epa-nac', () => {
    const S = grp(); S.add(cb(1.3, 0.08, 0.9, '#2a2b2e', METAL, 0, 0, 0.55));
    for (const [x, z] of [[-0.62, 0.12], [0.62, 0.12], [-0.62, 0.98], [0.62, 0.98]]) S.add(cb(0.05, 1.05, 0.05, '#d9dde2', METAL, x, 0.52, z));
    S.add(cb(1.3, 0.05, 0.05, '#d9dde2', METAL, 0, 1.05, 0.98), cb(1.3, 0.05, 0.05, '#d9dde2', METAL, 0, 1.05, 0.12), cb(0.05, 0.05, 0.9, '#d9dde2', METAL, -0.62, 1.05, 0.55), cb(0.05, 0.05, 0.9, '#d9dde2', METAL, 0.62, 1.05, 0.55));
    S.add(cb(1.3, 0.35, 0.03, C.rouge, PAINT, 0, 0.22, 0.98), cb(0.03, 0.35, 0.9, C.rouge, PAINT, -0.62, 0.22, 0.55), cb(0.03, 0.35, 0.9, C.rouge, PAINT, 0.62, 0.22, 0.55), cb(0.4, 0.4, 0.15, '#d9dde2', METAL, 0.35, 0.75, 0.2));
    return S;
  });
  for (const m of nac.children) onArm(m, arm, (s) => Math.max(Ls, 8 * s) + 0.15, true, -0.55);
  arm.add(nac);
  g.userData.ladder = { turn, arm };
}

// ---------- Fourgons (VTU, VPL, AMBU, PSIG, RAID) et VSAV (cellule) ----------
const VANLIV = { VTU: 'pomp', VPL: 'pomp', default: 'pomp', AMBU: 'AMBU', PSIG: 'GEND' };
function van(g, type, p) {
  const { L, W, H, col } = p, r = 0.37, z1 = L / 2, z0 = -L / 2, zf = z1 - 0.95, zr = z0 + 1.25, R = r + 0.08, y0 = 0.42;
  const zD = z1 - 2.5, lenD = 1.15;
  g.add(baked(`van|${type}`, () => {
    const S = grp();
    S.add(M(prof(`van|${type}`, W, (s) => { s.moveTo(z0 + 0.05, y0); arches(s, y0, [zr, zf], r, R); s.lineTo(z1 - 0.06, y0); s.lineTo(z1, y0 + 0.12); s.lineTo(z1, 0.92); s.quadraticCurveTo(z1, 1.06, z1 - 0.14, 1.1); s.lineTo(z1 - 0.78, 1.24); s.lineTo(z1 - 1.36, H - 0.14); s.quadraticCurveTo(z1 - 1.46, H, z1 - 1.7, H); s.lineTo(z0 + 0.06, H); s.quadraticCurveTo(z0, H, z0, H - 0.06); s.lineTo(z0, y0 + 0.05); }, 0.05), col, PAINT));
    const A = [z1 - 0.78, 1.24], B = [z1 - 1.36, H - 0.14];
    slab(S, lp(A, B, 0.05), lp(A, B, 0.95), W - 0.22, 0.03, DGLASS, GLASS, 0.02);
    S.add(cb(W + 0.012, 0.62, 0.6, DGLASS, GLASS, 0, 1.62, z1 - 1.5));
    if (p.win) S.add(cb(W + 0.012, 0.55, zD - lenD / 2 - zr - 0.75, p.win, GLASS, 0, H - 0.62, (zD - lenD / 2 + zr + 0.55) / 2));
    if (p.win) S.add(cb(0.012, 0.5, lenD * 0.6, p.win, GLASS, -(W / 2 + 0.004), H - 0.6, zD));
    for (const z of [zD - lenD / 2, zD + lenD / 2]) S.add(cb(0.012, H - 0.65, 0.016, '#222', PLAST, W / 2 + 0.004, (H + 0.48) / 2, z));
    S.add(cb(W + 0.014, 0.6, 0.014, '#222', PLAST, 0, 0.85, z1 - 1.82)); S.add(cb(W + 0.02, 0.03, 0.15, '#222', PLAST, 0, 1.2, z1 - 1.65));
    S.add(cb(W - 0.5, 0.26, 0.03, '#141517', PLAST, 0, 0.8, z1 + 0.005)); S.add(cb(W + 0.02, 0.26, 0.16, '#2b2c2f', PLAST, 0, 0.55, z1 + 0.02));
    for (const sx of [-1, 1]) { S.add(cb(0.34, 0.13, 0.08, '#fffbe8', LAMP_W, sx * (W / 2 - 0.27), 1.0, z1 - 0.04, -0.5)); S.add(cb(0.08, 0.08, 0.06, '#ffb040', LAMP_O, sx * (W / 2 - 0.06), 0.95, z1 - 0.03)); }
    const pl = TX.plate(); if (pl) decal(S, pl, 'plate', 0.52, 0.11, 0, 0.55, z1 + 0.102);
    mirrors(S, W, 1.62, z1 - 0.95, '#111');
    barBase(S, H, z1 - 1.95, 1.3);
    rearFace(S, W, z0, 0.95, { tw: 0.08, th: 0.45, tx: 0.045, py: 0.56, by: 0.5 });
    decal(S, TX.inside(type !== 'AMBU'), type !== 'AMBU' ? 'in1' : 'in0', W - 0.2, H - 0.6, 0, (H + 0.5) / 2, z0 - 0.004, PI);
    const lv = VANLIV[type];
    if (lv === 'pomp') { sideDecal(S, TX.batt(), 'batt', L - 0.3, 0.18, 1.12, 0, W / 2, (L - 0.3) / 0.36, 1); sideDecal(S, TX.word('SAPEURS-POMPIERS'), 'wSP', 2.4, 0.3, 1.55, -0.3, W / 2, 1, 1, ALPHA); }
    else if (lv) sideDecal(S, TX.liv(lv), 'liv' + lv, L - 2.3, 0.26, 1.05, (zf + zr) / 2, W / 2, 1, 1, lv === 'GEND' ? ALPHA : {});
    if (type === 'VPL') { // canot pneumatique sur le toit
      for (const sx of [-1, 1]) S.add(M(gCap(0.2, 2.6, 8), '#4a4e55', RUBBER, sx * 0.62, H + 0.32, -0.5, H2));
      S.add(cb(1.2, 0.1, 3.2, '#3a3d42', RUBBER, 0, H + 0.2, -0.5)); S.add(cb(0.2, 0.1, 3.4, '#ff7a1a', RUBBER, 0, H + 0.13, -0.5));
    }
    if (type === 'RAID') S.add(cb(W + 0.012, 0.5, 2.0, '#0c0d0f', GLASS, 0, H - 0.6, -0.6));
    wheels(S, W, [zr, zf], r, 0.25, p.rim || '#aeb3b9');
    return S;
  }));
  if (type === 'RAID') { for (const sx of [-1, 1]) { flasher(g, '#2d6bff', 0.12, 0.06, 0.03, sx * 0.4, 0.8, z1 + 0.025); flasher(g, '#2d6bff', 0.1, 0.08, 0.03, sx * (W / 2 - 0.3), H - 0.3, z0 - 0.06); } }
  else { barLights(g, H, z1 - 1.95, 1.3, 4); for (const sx of [-1, 1]) flasher(g, '#2d6bff', 0.12, 0.06, 0.03, sx * 0.45, 0.82, z1 + 0.03); }
  g.userData.openRear = rearDoors(g, type, W, 0.5, H - 0.08, z0, col, { win: true, glass: p.win || DGLASS, chev: VANLIV[type] === 'pomp' });
  g.userData.openDoor = slideDoor(g, type, W, 0.48, H - 0.2, zD, lenD, col, { win: p.win });
  setUse(g, W, L, H + 0.25, new T.Vector3(W / 2 + 0.7, 0, zD));
}
function vsav(g, type, p) {
  const L = p.L, Wc = 2.05, Wb = 2.3, H = 2.9, Hc = 2.25, col = p.col, r = 0.38, R = r + 0.08, z1 = L / 2, z0 = -L / 2, zB = z1 - 1.75, zf = z1 - 0.95, zr = z0 + 1.35;
  const zD = zB - 0.75, lenD = 1.05;
  g.add(baked(`vsav|${type}`, () => {
    const S = grp();
    S.add(M(prof('vsavcab' + L, Wc, (s) => { s.moveTo(zB - 0.2, 0.42); arches(s, 0.42, [zf], r, R); s.lineTo(z1 - 0.06, 0.42); s.lineTo(z1, 0.54); s.lineTo(z1, 0.92); s.quadraticCurveTo(z1, 1.06, z1 - 0.14, 1.1); s.lineTo(z1 - 0.78, 1.24); s.lineTo(z1 - 1.3, Hc - 0.1); s.quadraticCurveTo(z1 - 1.4, Hc, z1 - 1.6, Hc); s.lineTo(zB - 0.2, Hc); }, 0.05), col, PAINT));
    const A = [z1 - 0.78, 1.24], B = [z1 - 1.3, Hc - 0.1];
    slab(S, lp(A, B, 0.05), lp(A, B, 0.95), Wc - 0.22, 0.03, DGLASS, GLASS, 0.02);
    S.add(cb(Wc + 0.012, 0.6, 0.5, DGLASS, GLASS, 0, 1.63, z1 - 1.46));
    S.add(M(prof('vsavbox' + L, Wb, (s) => { s.moveTo(z0, 0.55); arches(s, 0.55, [zr], r, R); s.lineTo(zB, 0.55); s.lineTo(zB, H - 0.12); s.quadraticCurveTo(zB, H, zB - 0.12, H); s.lineTo(z0, H); }, 0.06), col, PAINT));
    S.add(cb(0.012, 0.45, 0.9, '#c3ccd4', GLASS, -(Wb / 2 + 0.004), 1.95, zD));
    S.add(cb(0.012, 0.45, 0.6, '#c3ccd4', GLASS, Wb / 2 + 0.004, 1.95, zD));
    for (const z of [zD - lenD / 2, zD + lenD / 2]) S.add(cb(0.012, H - 0.8, 0.016, '#4e0710', PLAST, Wb / 2 + 0.004, (H + 0.55) / 2, z));
    S.add(cb(Wb - 0.2, 0.2, 0.8, '#e6e6e6', PLAST, 0, H + 0.1, z0 + 1.3)); // climatisation
    S.add(cb(Wc - 0.5, 0.26, 0.03, '#141517', PLAST, 0, 0.8, z1 + 0.005)); S.add(cb(Wc + 0.02, 0.26, 0.16, '#2b2c2f', PLAST, 0, 0.55, z1 + 0.02));
    for (const sx of [-1, 1]) { S.add(cb(0.34, 0.13, 0.08, '#fffbe8', LAMP_W, sx * (Wc / 2 - 0.27), 1.0, z1 - 0.04, -0.5)); S.add(cb(0.08, 0.08, 0.06, '#ffb040', LAMP_O, sx * (Wc / 2 - 0.06), 0.95, z1 - 0.03)); }
    const pl = TX.plate(); if (pl) decal(S, pl, 'plate', 0.52, 0.11, 0, 0.55, z1 + 0.102);
    mirrors(S, Wc, 1.62, z1 - 0.95, '#111');
    barBase(S, H, zB - 0.35, 1.5);
    rearFace(S, Wb, z0, 1.0, { tw: 0.08, th: 0.45, tx: 0.045, py: 0.6, by: 0.5 });
    decal(S, TX.inside(false), 'in0', Wb - 0.2, H - 0.75, 0, (H + 0.62) / 2, z0 - 0.004, PI);
    sideDecal(S, TX.batt(), 'batt', zB - z0 - 0.1, 0.2, 1.15, (zB + z0) / 2, Wb / 2, (zB - z0 - 0.1) / 0.4, 1);
    sideDecal(S, TX.batt(), 'batt', 1.7, 0.2, 1.15, z1 - 1.0, Wc / 2, 1.7 / 0.4, 1);
    sideDecal(S, TX.word('SAPEURS-POMPIERS'), 'wSP', 2.8, 0.34, 2.45, (zB + z0) / 2, Wb / 2, 1, 1, ALPHA);
    wheels(S, Wc, [zf], r, 0.24, '#aeb3b9'); wheels(S, Wb, [zr], r, 0.3, '#aeb3b9');
    return S;
  }));
  barLights(g, H, zB - 0.35, 1.5, 4);
  for (const sx of [-1, 1]) { flasher(g, '#2d6bff', 0.12, 0.06, 0.03, sx * 0.45, 0.82, z1 + 0.03); flasher(g, '#2d6bff', 0.16, 0.14, 0.14, sx * (Wb / 2 - 0.12), H + 0.08, z0 + 0.12); flasher(g, '#2d6bff', 0.1, 0.16, 0.05, sx * (Wb / 2 - 0.1), H - 0.15, zB + 0.03); }
  g.userData.openRear = rearDoors(g, type, Wb, 0.62, H - 0.1, z0, col, { win: true, chev: true, glass: '#c3ccd4', band: TX.batt(), bandKey: 'batt', bandY: 1.15 });
  g.userData.openDoor = slideDoor(g, type, Wb, 0.6, H - 0.2, zD, lenD, col, { win: '#c3ccd4' });
  setUse(g, Wb, L, H + 0.25, new T.Vector3(Wb / 2 + 0.7, 0, zD));
}

// ---------- Voitures (VL, SMUR, PS, BAC, GEND et voitures civiles) ----------
// Renvoie [caisse, toit + montants, vitres, roues] (l'ordre compte : missions.js masque [1] et [2] quand le toit est découpé)
function carParts(key, color, p) {
  const L = p.L || 4.3, W = p.W || 1.8, suv = !!p.suv, H = p.H || (suv ? 1.66 : 1.46), r = suv ? 0.37 : 0.32, R = r + 0.05, y0 = suv ? 0.34 : 0.28;
  const zf = L / 2 - 0.82, zr = -L / 2 + 0.78, yb = suv ? 1.08 : 0.96, yh = suv ? 1.0 : 0.88;
  const gA = [L / 2 - 1.15, yh - 0.02], gB = [L / 2 - 1.95, H - 0.04], gC = suv ? [-L / 2 + 0.5, H - 0.04] : [-L / 2 + 0.78, H - 0.04], gD = suv ? [-L / 2 + 0.2, yb - 0.02] : [-L / 2 + 0.3, yb - 0.02];
  const body = baked(`car|${key}|${color}|b`, () => {
    const S = grp();
    S.add(M(prof(`carb|${L},${W},${suv}`, W, (s) => {
      s.moveTo(-L / 2 + 0.12, y0); arches(s, y0, [zr, zf], r, R); s.lineTo(L / 2 - 0.12, y0); s.quadraticCurveTo(L / 2, y0, L / 2, y0 + 0.14);
      s.lineTo(L / 2 - 0.02, yh - 0.2); s.quadraticCurveTo(L / 2 - 0.06, yh - 0.08, L / 2 - 0.4, yh - 0.06); s.lineTo(gA[0], yh); s.lineTo(-L / 2 + 0.35, yb);
      s.quadraticCurveTo(-L / 2 + 0.04, yb, -L / 2 + 0.02, yb - 0.18); s.lineTo(-L / 2, y0 + 0.16); s.quadraticCurveTo(-L / 2, y0, -L / 2 + 0.12, y0);
    }, 0.06), color, PAINT));
    S.add(cb(W + 0.012, 0.08, zf - zr - 2 * R - 0.05, '#1a1a1a', PLAST, 0, y0 + 0.05, (zf + zr) / 2));
    for (const z of [gA[0] - 0.02, -0.05, -L / 2 + 1.2]) S.add(cb(W + 0.01, yb - y0 - 0.2, 0.01, '#1a1a1a', PLAST, 0, (y0 + 0.14 + yb) / 2, z));
    for (const z of [0.5, -0.55]) S.add(cb(W + 0.014, 0.025, 0.14, '#222', PLAST, 0, yb - 0.1, z));
    S.add(cb(W - 0.6, 0.15, 0.03, '#111', PLAST, 0, y0 + 0.3, L / 2 - 0.01)); S.add(cb(W - 0.5, 0.1, 0.03, '#0e0e0e', PLAST, 0, y0 + 0.12, L / 2 - 0.005));
    for (const sx of [-1, 1]) {
      S.add(cb(0.36, 0.1, 0.22, '#fffbe8', LAMP_W, sx * (W / 2 - 0.28), yh - 0.16, L / 2 - 0.1, 0.25));
      S.add(cb(0.3, 0.12, 0.16, '#a0000a', LAMP_R, sx * (W / 2 - 0.2), yb - 0.12, -L / 2 + 0.05));
      S.add(cb(0.12, 0.1, 0.16, color, PAINT, sx * (W / 2 + 0.07), yb + 0.06, gA[0] - 0.12));
    }
    const pl = TX.plate(); if (pl) { decal(S, pl, 'plate', 0.5, 0.11, 0, y0 + 0.18, L / 2 + 0.01); decal(S, pl, 'plate', 0.5, 0.11, 0, yb - 0.32, -L / 2 - 0.01, PI); }
    // habitacle : sièges, tableau de bord, volant (visibles par les vitres et quand le toit est découpé)
    for (const z of [0.3, -0.75]) for (const sx of [-1, 1]) { S.add(cb(0.5, 0.12, 0.5, '#2a2c30', FABRIC, sx * 0.38, y0 + 0.32, z)); S.add(cb(0.5, 0.55, 0.12, '#2a2c30', FABRIC, sx * 0.38, y0 + 0.62, z - 0.28, -0.12)); }
    S.add(cb(W - 0.2, 0.16, 0.4, '#1d1e21', PLAST, 0, yh - 0.06, gA[0] - 0.15)); S.add(M(geo('wheelT', () => new T.TorusGeometry(0.17, 0.025, 6, 16)), '#111', PLAST, 0.38, yh + 0.02, gA[0] - 0.42, -0.5));
    if (p.liv) sideDecal(S, p.liv(), 'liv' + p.livKey, L - 2.35, 0.3, (y0 + yb) / 2 + 0.04, (zf + zr) / 2, W / 2, 1, 1, p.livKey === 'GEND' ? ALPHA : {});
    return S;
  });
  const roof = baked(`car|${key}|${color}|r`, () => {
    const S = grp();
    S.add(M(prof(`carr|${L},${W},${suv}`, W - 0.18, (s) => { s.moveTo(gB[0] + 0.05, H - 0.06); s.lineTo(gB[0] - 0.02, H + 0.01); s.lineTo(gC[0] + 0.07, H + 0.01); s.lineTo(gC[0], H - 0.06); }, 0.02), color, PAINT));
    for (const sx of [-1, 1]) {
      const x = sx * ((W - 0.14) / 2 - 0.01);
      slab(S, gA, gB, 0.06, 0.06, color, PAINT, 0.005, x); slab(S, gC, gD, 0.07, 0.07, color, PAINT, 0.005, x);
      S.add(cb(0.06, H - yb - 0.02, 0.09, '#151515', PLAST, x, (yb + H) / 2, -0.05));
    }
    if (p.rack) for (const sx of [-1, 1]) S.add(cb(0.04, 0.04, 1.4, '#222', PLAST, sx * (W / 2 - 0.2), H + 0.05, (gB[0] + gC[0]) / 2));
    return S;
  });
  const glass = baked(`car|${key}|${L}|${suv}|g`, () => { const S = grp(); S.add(M(prof(`carg|${L},${W},${suv}`, W - 0.14, (s) => { s.moveTo(gA[0], gA[1]); s.lineTo(gB[0], gB[1]); s.lineTo(gC[0], gC[1]); s.lineTo(gD[0], gD[1]); }, 0.02), DGLASS, GLASS)); return S; });
  const wh = baked(`car|${suv}|${L}|w`, () => { const S = grp(); wheels(S, W, [zr, zf], r, 0.22, '#c3c7cc'); return S; });
  return { parts: [body, roof, glass, wh], L, W, H, y0, yb, yh, gA, gB, gC };
}
// Porte conducteur (côté +x) qui s'ouvre → openDoor(k)
function carDoor(g, c, color) {
  const { W, H, y0, yb, gA } = c, z1 = gA[0] - 0.02, len = z1 + 0.05;
  const d = new T.Group(); d.position.set(W / 2 - 0.02, 0, z1); d.visible = false; g.add(d);
  d.add(cb(0.045, yb - y0 - 0.14, len, color, PAINT, 0.02, (y0 + 0.1 + yb - 0.04) / 2, -len / 2));
  d.add(cb(0.02, H - yb - 0.1, len - 0.2, DGLASS, GLASS, 0.0, (yb + H - 0.1) / 2, -len / 2 - 0.08));
  const hole = cb(0.01, yb - y0 - 0.2, len - 0.06, '#141518', PLAST, W / 2 + 0.004, (y0 + yb) / 2 + 0.03, z1 - len / 2); hole.visible = false; g.add(hole);
  return (k) => { k = clamp01(k); d.visible = hole.visible = k > 0.002; d.rotation.y = -k * 1.15; };
}
function carVehicle(g, type, color, p, lights) {
  const c = carParts(type, color, p); for (const x of c.parts) g.add(x);
  const zBar = (c.gB[0] + c.gC[0]) / 2;
  if (lights === 'bar') {
    const b = baked(`bar|${c.H}`, () => { const S = grp(); barBase(S, c.H + 0.01, 0, 1.15); return S; }); b.position.z = zBar; g.add(b);
    barLights(g, c.H + 0.01, zBar, 1.15, 4); for (const sx of [-1, 1]) flasher(g, '#2d6bff', 0.12, 0.05, 0.03, sx * 0.32, c.y0 + 0.3, c.L / 2 + 0.02);
  } else if (lights === 'magnet') { flasher(g, '#2d6bff', 0.18, 0.14, 0.18, 0.35, c.H + 0.08, zBar + 0.2); for (const sx of [-1, 1]) flasher(g, '#2d6bff', 0.1, 0.05, 0.03, sx * 0.3, c.y0 + 0.3, c.L / 2 + 0.02); }
  g.userData.openDoor = carDoor(g, c, color);
  if (p.tailgate) { // hayon (SMUR) : pivote en haut de la lunette arrière
    const tg = new T.Group(); tg.position.set(0, c.H - 0.02, c.gC[0] + 0.02); tg.visible = false; g.add(tg);
    tg.add(cb(c.W - 0.2, 0.75, 0.05, color, PAINT, 0, -0.38, -0.2, 0.2));
    g.userData.openRear = (k) => { k = clamp01(k); tg.visible = k > 0.002; tg.rotation.x = k * 1.9; };
  }
  setUse(g, c.W, c.L, c.H + 0.2, new T.Vector3(c.W / 2 + 0.7, 0, 0.3));
  return c;
}

// ---------- Hélicoptère (rouge et jaune, patins, rotor 4 pales) ----------
function helicopter(g) {
  const red = '#d8141e', yel = '#f2c230';
  g.add(baked('heli', () => {
    const S = grp();
    const body = M(gCap(1.0, 2.6, 14), red, PAINT, 0, 1.55, 0.2, H2); body.scale.set(0.85, 1, 0.95); S.add(body);
    const belly = M(gCap(1.0, 2.5, 14), yel, PAINT, 0, 1.2, 0.2, H2); belly.scale.set(0.87, 1, 0.55); S.add(belly);
    const nose = M(gBall(0.85), DGLASS, GLASS, 0, 1.78, 1.55); nose.scale.set(0.96, 0.78, 0.9); S.add(nose);
    S.add(cb(1.72, 0.55, 1.1, DGLASS, GLASS, 0, 1.95, -0.6));
    S.add(cb(1.1, 0.5, 2.3, red, PAINT, 0, 2.6, -0.5)); S.add(M(gCap(0.5, 1.6, 10), red, PAINT, 0, 2.75, -0.55, H2));
    for (const sx of [-1, 1]) S.add(M(gCyl(0.12, 0.14, 0.35, 8), '#2a2a2a', METAL, sx * 0.35, 2.8, -1.7, H2));
    S.add(M(gCyl(0.12, 0.15, 0.45, 10), '#333', METAL, 0, 3.05, 0));
    S.add(M(gCyl(0.2, 0.38, 4.3, 12), red, PAINT, 0, 1.95, -4.15, -H2));
    S.add(cb(0.2, 0.06, 4.0, yel, PAINT, 0, 2.2, -4.0));
    S.add(cb(0.08, 1.3, 0.9, red, PAINT, 0, 2.45, -6.2, -0.35)); S.add(cb(0.085, 0.3, 0.6, yel, PAINT, 0, 3.0, -6.45, -0.35));
    S.add(cb(1.7, 0.06, 0.45, red, PAINT, 0, 1.98, -5.6)); for (const sx of [-1, 1]) S.add(cb(0.06, 0.35, 0.4, yel, PAINT, sx * 0.85, 2.05, -5.6));
    for (const sx of [-1, 1]) {
      rod(S, [sx * 0.95, 0.08, -1.3], [sx * 0.95, 0.08, 2.0], 0.05, '#2a2b2e', METAL); rod(S, [sx * 0.95, 0.08, 2.0], [sx * 0.95, 0.3, 2.35], 0.05, '#2a2b2e', METAL);
      rod(S, [sx * 0.95, 0.08, 1.2], [sx * 0.55, 0.75, 1.1], 0.045, '#2a2b2e', METAL); rod(S, [sx * 0.95, 0.08, -0.7], [sx * 0.55, 0.75, -0.7], 0.045, '#2a2b2e', METAL);
    }
    S.add(cb(1.6, 0.04, 0.03, '#111', PLAST, 0, 1.4, -2.0));
    sideDecal(S, TX.word('SÉCURITÉ CIVILE'), 'wSC', 2.0, 0.25, 1.95, -3.8, 0.34, 1, 1, ALPHA);
    return S;
  }));
  const rotor = new T.Group(); rotor.position.y = 3.3; g.add(rotor);
  rotor.add(baked('heli-rotor', () => { const S = grp(); S.add(M(gCyl(0.28, 0.28, 0.18, 12), '#2a2a2a', METAL)); for (let i = 0; i < 4; i++) { const a = i * H2; S.add(cb(5.2, 0.05, 0.32, '#262626', PLAST, Math.cos(a) * 2.85, -0.02, -Math.sin(a) * 2.85, 0, a, 0)); } return S; }));
  g.userData.rotor = rotor;
  const tail = new T.Group(); tail.position.set(0.15, 2.45, -6.3); g.add(tail);
  tail.add(baked('heli-tail', () => { const S = grp(); S.add(cb(0.04, 1.3, 0.12, '#262626', PLAST), cb(0.04, 0.12, 1.3, '#262626', PLAST), xcyl(0.08, 0.08, '#333', METAL, 0, 0, 0, 8)); return S; }));
  g.userData.tail = tail;
  flasher(g, '#ff2a2a', 0.14, 0.1, 0.14, 0, 2.92, -1.5); flasher(g, '#ffffff', 0.1, 0.08, 0.1, 0, 3.2, -6.55); flasher(g, '#ff2a2a', 0.14, 0.08, 0.14, 0, 0.58, 0.2);
  // porte coulissante côté +x
  const door = new T.Group(); door.position.set(0.84, 1.55, 0.25); g.add(door);
  door.add(baked('heli-door', () => { const S = grp(); S.add(cb(0.06, 1.1, 1.3, red, PAINT)); S.add(cb(0.02, 0.45, 0.9, DGLASS, GLASS, 0.035, 0.22, 0)); S.add(cb(0.03, 0.05, 0.2, '#222', PLAST, 0.045, -0.1, -0.5)); return S; }));
  const hole = cb(0.01, 1.05, 1.25, '#15181c', PLAST, 0.82, 1.55, 0.25); hole.visible = false; g.add(hole);
  g.userData.openDoor = (k) => { k = clamp01(k); hole.visible = k > 0.002; door.position.z = 0.25 - 1.25 * k; door.position.x = 0.84 + 0.1 * Math.min(1, k * 5); };
  g.userData.rotorR = 5.5;
  setUse(g, 2.6, 11, 3.6, new T.Vector3(2.0, 0, 0.25), new T.Vector3(0, 0, -2.8));
}

export const VEH_LEN = { FPT: 8, FPTL: 7, EPA: 9, CCF: 7.5, VSAV: 6, VSR: 6.5, VTU: 5.5, VPL: 6, VL: 4.4, SMUR: 4.6, AMBU: 5.5, PS: 4.4, BAC: 4.4, GEND: 4.4, PSIG: 5.5, RAID: 6, HELI: 11 };
// vehicle3d(type) : engin centré sur l'origine, au sol, avant vers +z, largeur selon x.
// userData : lights (gyrophares), ladder {turn, arm} (EPA), rotor/tail (HELI), size {w,l,h}, rear / side (points au sol),
// openRear(k) et openDoor(k) (k de 0 = fermé à 1 = ouvert ; sans effet si l'engin n'en a pas).
export function vehicle3d(type) {
  const g = new T.Group(); g.userData.lights = [];
  switch (type) {
    case 'FPT': fireTruck(g, type, { L: 8, W: 2.5, Hc: 2.95, cabL: 2.6, H: 3.1, r: 0.5, axles: [8 / 2 - 1.3, -8 / 2 + 2.1], roof: 'ladders', rearShutter: true }); break;
    case 'FPTL': fireTruck(g, type, { L: 7, W: 2.4, Hc: 2.85, cabL: 2.5, H: 2.95, r: 0.47, axles: [7 / 2 - 1.25, -7 / 2 + 1.8], roof: 'ladders', rearShutter: true }); break;
    case 'CCF': fireTruck(g, type, { L: 7.5, W: 2.5, Hc: 3.15, cabL: 2.5, H: 3.25, r: 0.56, clear: 0.8, axles: [7.5 / 2 - 1.35, -7.5 / 2 + 2.0], roof: 'ccf', bull: true }); break;
    case 'VSR': fireTruck(g, type, { L: 6.5, W: 2.4, Hc: 2.75, cabL: 2.2, H: 2.9, r: 0.46, axles: [6.5 / 2 - 1.2, -6.5 / 2 + 1.6], roof: 'vsr', rearShutter: true }); break;
    case 'EPA': fireTruck(g, type, { L: 9, W: 2.5, Hc: 2.75, cabL: 2.2, H: 2.1, r: 0.5, axles: [9 / 2 - 1.3, -9 / 2 + 2.5, -9 / 2 + 1.15] }); epaLadder(g, 9, 2.1); break;
    case 'VSAV': vsav(g, type, { L: 6, col: C.rouge }); break;
    case 'AMBU': van(g, type, { L: 5.5, W: 2.05, H: 2.6, col: '#f4f4f4', win: '#c3ccd4' }); break;
    case 'VTU': van(g, type, { L: 5.5, W: 2.05, H: 2.55, col: C.rouge }); break;
    case 'VPL': van(g, type, { L: 6, W: 2.1, H: 2.6, col: C.rouge, win: DGLASS }); break;
    case 'PSIG': van(g, type, { L: 5.5, W: 2.05, H: 2.55, col: '#1d2f63', win: DGLASS }); break;
    case 'RAID': van(g, type, { L: 6, W: 2.1, H: 2.6, col: '#16181b', win: '#0c0d0f', rim: '#2a2b2e' }); break;
    case 'VL': carVehicle(g, type, C.rouge, { L: 4.4, liv: () => TX.liv('VL'), livKey: 'VL' }, 'bar'); break;
    case 'SMUR': carVehicle(g, type, '#f4f4f4', { L: 4.6, suv: true, liv: () => TX.liv('SMUR'), livKey: 'SMUR', tailgate: true, rack: true }, 'bar'); break;
    case 'PS': carVehicle(g, type, '#f4f4f4', { L: 4.4, liv: () => TX.liv('PS'), livKey: 'PS' }, 'bar'); break;
    case 'BAC': carVehicle(g, type, '#3a3d42', { L: 4.4 }, 'magnet'); break;
    case 'GEND': carVehicle(g, type, '#1d2f63', { L: 4.4, liv: () => TX.liv('GEND'), livKey: 'GEND' }, 'bar'); break;
    case 'HELI': helicopter(g); break;
    default: van(g, 'default', { L: 5.5, W: 2.05, H: 2.55, col: C.rouge });
  }
  g.userData.type = type;
  return g;
}

// ---------- Arbres (variantes fusionnées : 1 maillage par arbre) ----------
function jitter(g, amt, seed) { // déforme les sommets (même position → même décalage) pour un aspect irrégulier
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453, f = 1 + amt * ((h - Math.floor(h)) - 0.5) * 2; p.setXYZ(i, x * f, y * f, z * f); }
  g.computeVertexNormals(); return g;
}
const blob = (S, r, col, x, y, z, sy = 0.85, detail = 1) => { const m = new T.Mesh(jitter(new T.IcosahedronGeometry(1, detail), 0.2, rnd(0, 99)), mat(col, LEAF)); m.scale.set(r, r * sy, r); m.position.set(x, y, z); m.rotation.y = rnd(0, 6); S.add(m); };
const TREES = {
  feuillu: () => {
    const S = grp(), bark = pick(['#5e4229', '#6b4a2b', '#574030']); S.add(M(gCyl(0.028, 0.052, 0.52, 7), bark, BARK, 0, 0.26, 0));
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + rnd(0, 1); rod(S, [0, 0.4, 0], [Math.cos(a) * 0.15, 0.58, Math.sin(a) * 0.15], 0.014, bark, BARK, 5); }
    const greens = pick([['#3a6428', '#4a7b33', '#5d8e3e'], ['#3f6a2c', '#52823a', '#6a9646'], ['#355e2a', '#466f30', '#5a8640']]);
    const n = 7 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), d = rnd(0, 0.17), y = rnd(0.5, 0.82); blob(S, rnd(0.13, 0.21), greens[y < 0.6 ? 0 : y < 0.72 ? 1 : 2], Math.cos(a) * d, y, Math.sin(a) * d); }
    return S;
  },
  pin: () => {
    const S = grp(); S.add(M(gCyl(0.018, 0.04, 0.4, 7), '#5a3e27', BARK, 0, 0.2, 0));
    const cols = pick([['#24462a', '#2d5230', '#35603a'], ['#2a4a2e', '#31573a', '#3b6642']]), n = 5;
    for (let i = 0; i < n; i++) { const r = 0.26 * (1 - i / n * 0.78) * rnd(0.9, 1.1), h = 0.32, c = new T.Mesh(jitter(new T.ConeGeometry(1, 1, 9, 1), 0.12, rnd(0, 99)), mat(cols[i % 3], LEAF)); c.scale.set(r, h, r); c.position.set(rnd(-0.01, 0.01), 0.2 + i * 0.15 + h / 2, rnd(-0.01, 0.01)); c.rotation.y = rnd(0, 6); S.add(c); }
    return S;
  },
  parasol: () => { // pin parasol (Méditerranée)
    const S = grp(); rod(S, [0, 0, 0], [0.04, 0.7, 0.02], 0.03, '#6b4a2b', BARK, 7); rod(S, [0.04, 0.6, 0.02], [0.15, 0.78, 0.05], 0.015, '#6b4a2b', BARK, 5);
    for (let i = 0; i < 6; i++) { const a = rnd(0, 6.28), d = rnd(0, 0.18); blob(S, rnd(0.14, 0.2), pick(['#355e2a', '#2f5526', '#416b30']), 0.06 + Math.cos(a) * d, rnd(0.78, 0.88), Math.sin(a) * d, 0.45); }
    return S;
  },
  bouleau: () => {
    const S = grp(); S.add(M(gCyl(0.02, 0.035, 0.6, 7), '#e8e4dc', BARK, 0, 0.3, 0)); for (const y of [0.12, 0.25, 0.4]) S.add(M(gCyl(0.036, 0.036, 0.012, 7), '#2a2a2a', BARK, 0, y, 0));
    for (let i = 0; i < 7; i++) { const a = rnd(0, 6.28), d = rnd(0, 0.12); blob(S, rnd(0.1, 0.15), pick(['#6a9a44', '#7aa84e', '#5e8e3e']), Math.cos(a) * d, rnd(0.55, 0.9), Math.sin(a) * d, 1.1); }
    return S;
  },
  palmier: () => {
    const S = grp(); let x = 0, y = 0;
    for (let i = 0; i < 6; i++) { const nx = x + 0.012 * i, ny = y + 0.13; rod(S, [x, y, 0], [nx, ny, 0], 0.03 - i * 0.002, i % 2 ? '#8a6a45' : '#7a5a38', BARK, 7); x = nx; y = ny; }
    for (let i = 0; i < 8; i++) { const a = i * PI / 4 + rnd(-0.2, 0.2), f = M(gBox(0.5, 0.012, 0.09), pick(['#3f7a2e', '#4e8a36']), LEAF, x + Math.cos(a) * 0.22, y - 0.06, Math.sin(a) * 0.22); f.rotation.set(0, -a, -0.45); S.add(f); }
    return S;
  },
  buisson: () => { const S = grp(); for (let i = 0; i < 5; i++) blob(S, rnd(0.25, 0.4), pick(['#3f6a2c', '#4f7d3a', '#5a8a3f']), rnd(-0.3, 0.3), rnd(0.2, 0.35), rnd(-0.3, 0.3), 0.8); return S; },
};
TREES.sapin = TREES.pin; TREES.conifere = TREES.pin;
export function tree(h = 5, x = 0, z = 0, kind = 'feuillu') {
  const k = TREES[kind] ? kind : 'feuillu', v = Math.floor(Math.random() * 4);
  const g = baked(`tree|${k}|${v}`, TREES[k]);
  g.scale.set(h * rnd(0.88, 1.12), h, h * rnd(0.88, 1.12));
  return at(g, x, 0, z, rnd(0, 6.28));
}

// ---------- Véhicules et objets du décor ----------
export function civilCar(color = pick(['#c23b3b', '#3b6cc2', '#e0e0e0', '#2f2f2f', '#8a8f98', '#d9b43a', '#3a8a5a']), o = {}) {
  const g = new T.Group(); g.userData.lights = [];
  const c = carParts('civ', color, { L: 4.25 });
  for (const x of c.parts) g.add(x);
  g.userData.openDoor = carDoor(g, c, color);
  setUse(g, c.W, c.L, c.H, new T.Vector3(c.W / 2 + 0.7, 0, 0.3));
  if (o.crash) { // avant enfoncé, capot plié, pare-brise étoilé, pare-chocs arraché
    const b = g.children[0]; b.scale.z = 0.93; b.position.z = -0.12;
    b.add(cb(c.W - 0.2, 0.04, 0.55, color, PAINT, 0, c.yh + 0.08, c.L / 2 - 0.5, -0.45), cb(c.W - 0.25, 0.04, 0.45, color, PAINT, 0.05, c.yh + 0.1, c.L / 2 - 0.9, 0.35));
    b.add(cb(c.W, 0.18, 0.12, '#222', PLAST, 0.25, 0.22, c.L / 2 + 0.1, 0, 0.3, 0.15));
    slab(b, lp(c.gA, c.gB, 0.05), lp(c.gA, c.gB, 0.9), c.W - 0.3, 0.01, '#d5dde3', { transparent: true, opacity: 0.5, roughness: 0.3 }, 0.03);
    g.rotation.z = 0.04;
  }
  if (o.toit) g.rotation.z = Math.PI;
  if (o.cote) { g.rotation.z = Math.PI / 2; g.position.y = 0.9; }
  return g;
}
export function truck(color = '#d9d9d9', o = {}) {
  const cab = o.cab || '#3b6cc2', g = new T.Group();
  g.add(baked(`truck|${color}|${cab}`, () => {
    const S = grp(), W = 2.5, r = 0.5, R = 0.6, z1 = 6.1, zc = 3.9, y0 = 0.62, Hc = 3.2;
    S.add(M(prof('trkcab', W, (s) => { s.moveTo(zc, y0); arches(s, y0, [5.0], r, R); s.lineTo(z1, y0); s.lineTo(z1, 1.5); s.lineTo(z1 - 0.1, Hc - 0.2); s.quadraticCurveTo(z1 - 0.12, Hc, z1 - 0.4, Hc); s.lineTo(zc, Hc); }), cab, PAINT));
    const a = [z1, 1.5], b = [z1 - 0.1, Hc - 0.2]; slab(S, lp(a, b, 0.25), lp(a, b, 0.95), W - 0.25, 0.03, DGLASS, GLASS, 0.016);
    S.add(cb(W + 0.014, 0.75, 0.9, DGLASS, GLASS, 0, 2.25, z1 - 0.7)); S.add(cb(W - 0.2, 0.25, 0.9, cab, PAINT, 0, Hc + 0.12, zc + 0.6));
    frontFace(S, W, z1, { grilleY: 1.2, grilleH: 0.5, by: 0.55, ly: 0.85 }); mirrors(S, W, 2.2, z1 - 0.3);
    S.add(cb(W - 0.6, 0.32, 11.5, '#1d1e20', PLAST, 0, 0.5, -0.2));
    S.add(M(prof('trkbox', 2.6, (s) => { s.moveTo(-6.5, 0.75); arches(s, 0.75, [-3.6, -5.0], r, R); s.lineTo(3.5, 0.75); s.lineTo(3.5, 3.9); s.lineTo(-6.5, 3.9); }, 0.03), color, PAINT));
    S.add(cb(0.02, 3.0, 0.02, '#555', METAL, 0, 2.3, -6.55));
    for (const sx of [-1, 1]) { S.add(cb(0.05, 0.1, 5.8, '#8a8f98', METAL, sx * 1.22, 0.55, -0.6)); S.add(cb(0.05, 0.06, 5.8, '#8a8f98', METAL, sx * 1.22, 0.32, -0.6)); S.add(cb(0.02, 0.5, 0.4, '#111', RUBBER, sx * 1.1, 0.35, -6.0)); }
    S.add(cb(2.4, 0.12, 0.1, '#e6f032', PLAST, 0, 0.7, -6.58)); rearFace(S, 2.6, -6.5, 1.0, { py: 0.75, by: 0.55 });
    wheels(S, 2.5, [5.0, -3.6, -5.0], r, 0.4, '#d9dde2', 1);
    return S;
  }));
  if (o.cote) { g.rotation.z = Math.PI / 2 * 0.98; g.position.y = 1.3; }
  return g;
}
export function bus() {
  const g = new T.Group();
  g.add(baked('bus', () => {
    const S = grp(), W = 2.5, r = 0.5, R = 0.58;
    S.add(M(prof('bus', W, (s) => { s.moveTo(-6, 0.35); arches(s, 0.35, [-3.6, 3.8], r, R); s.lineTo(6, 0.35); s.lineTo(6, 2.7); s.quadraticCurveTo(6, 3.1, 5.6, 3.1); s.lineTo(-5.8, 3.1); s.quadraticCurveTo(-6, 3.1, -6, 2.9); }, 0.08), '#e0e6ee', PAINT));
    S.add(cb(W + 0.014, 0.95, 10.6, DGLASS, GLASS, 0, 2.15, -0.4)); slab(S, [6.0, 0.9], [5.92, 2.75], W - 0.2, 0.03, DGLASS, GLASS, 0.02);
    S.add(cb(W + 0.02, 0.22, 11.9, '#2f7dd1', PAINT, 0, 1.2, 0)); S.add(cb(1.4, 0.2, 0.03, '#ff9a1a', { emissive: '#ff8a00', emissiveIntensity: 0.6 }, 0, 2.9, 6.02));
    for (const z of [4.6, 0.2]) S.add(cb(0.02, 2.2, 1.1, '#1d2633', GLASS, -(W / 2 + 0.01), 1.5, z));
    frontFace(S, W, 6.0, { grilleY: 0.6, grilleH: 0.25, by: 0.42, ly: 0.75, gw: 1.2 }); rearFace(S, W, -6.0, 1.0, { py: 0.7, by: 0.45 }); mirrors(S, W, 2.6, 5.7);
    wheels(S, W, [-3.6, 3.8], r, 0.36, '#c3c7cc');
    return S;
  }));
  return g;
}
export function tractor() {
  const g = new T.Group();
  g.add(baked('tractor', () => {
    const S = grp(), gr = '#2f8a3a';
    S.add(cb(0.9, 0.9, 1.9, gr, PAINT, 0, 1.15, 0.75)); S.add(cb(0.92, 0.35, 0.05, '#1a1a1a', PLAST, 0, 1.1, 1.71)); S.add(cb(1.1, 0.4, 1.6, '#333', METAL, 0, 0.75, 0.4));
    for (const sx of [-1, 1]) S.add(cb(0.2, 0.1, 0.05, '#fffbe8', LAMP_W, sx * 0.3, 1.45, 1.71));
    S.add(cb(1.45, 0.08, 1.45, '#f4f4f4', PAINT, 0, 2.85, -0.6)); S.add(cb(1.35, 1.2, 1.25, DGLASS, { ...GLASS, transparent: true, opacity: 0.55 }, 0, 2.15, -0.6));
    for (const [x, z] of [[-0.66, -1.2], [0.66, -1.2], [-0.66, 0.02], [0.66, 0.02]]) S.add(cb(0.06, 1.3, 0.06, '#1a1a1a', PLAST, x, 2.2, z));
    S.add(cb(1.2, 0.5, 1.3, gr, PAINT, 0, 1.3, -0.6)); S.add(cb(0.5, 0.15, 0.5, '#222', FABRIC, 0, 1.65, -0.8)); rod(S, [0.35, 1.5, 1.2], [0.35, 3.0, 1.2], 0.05, '#222', METAL);
    for (const [x, z, r, w] of [[-0.95, -0.9, 0.85, 0.5], [0.95, -0.9, 0.85, 0.5], [-0.8, 1.15, 0.5, 0.32], [0.8, 1.15, 0.5, 0.32]]) {
      S.add(xcyl(r, w, '#1c1c1e', RUBBER, x, r, z, 20)); S.add(xcyl(+(r * 0.55).toFixed(2), w + 0.02, '#f2c230', METAL, x, r, z, 14));
      for (let i = 0; i < 14; i++) { const a = i * PI / 7; S.add(cb(w + 0.02, 0.07, 0.16, '#151515', RUBBER, x, r + Math.sin(a) * r, z + Math.cos(a) * r, a)); }
      if (r > 0.6) S.add(cb(w + 0.1, 0.05, 1.5, gr, PAINT, x, 2 * r + 0.08, z));
    }
    return S;
  }));
  return g;
}
export function bike(moto = false) {
  const g = new T.Group();
  g.add(baked(`bike${moto ? 1 : 0}`, () => {
    const S = grp(), r = moto ? 0.33 : 0.35, fc = moto ? '#c23b3b' : '#3b6cc2';
    for (const z of [-0.6, 0.6]) { S.add(M(geo(`tyre${r}${moto}`, () => new T.TorusGeometry(r - (moto ? 0.05 : 0.02), moto ? 0.055 : 0.02, 6, 24)), '#151515', RUBBER, 0, 0.35, z, 0, H2)); S.add(xcyl(+(r * (moto ? 0.6 : 0.9)).toFixed(3), 0.012, moto ? '#8a8f96' : '#c9ced4', METAL, 0, 0.35, z, 16)); }
    if (moto) {
      S.add(cb(0.28, 0.32, 0.5, '#2a2b2e', METAL, 0, 0.5, -0.02)); S.add(M(gCap(0.14, 0.3, 8), fc, PAINT, 0, 0.82, 0.12, H2)); S.add(cb(0.26, 0.1, 0.6, '#151515', FABRIC, 0, 0.84, -0.3));
      rod(S, [0, 0.35, 0.6], [0, 1.0, 0.38], 0.03, '#c9ced4', CHROME); rod(S, [-0.35, 1.02, 0.36], [0.35, 1.02, 0.36], 0.018, '#111', PLAST); S.add(cb(0.3, 0.3, 0.2, fc, PAINT, 0, 0.95, 0.45, -0.4));
      S.add(cb(0.14, 0.1, 0.04, '#fffbe8', LAMP_W, 0, 0.9, 0.56)); rod(S, [0.16, 0.35, -0.1], [0.16, 0.5, -0.7], 0.045, '#c9ced4', CHROME);
    } else {
      const P = { rear: [0, 0.35, -0.6], bb: [0, 0.32, -0.05], seat: [0, 0.85, -0.2], head: [0, 0.9, 0.42], front: [0, 0.35, 0.6] };
      rod(S, P.rear, P.bb, 0.016, fc, PAINT); rod(S, P.bb, P.seat, 0.018, fc, PAINT); rod(S, P.seat, P.rear, 0.014, fc, PAINT); rod(S, P.seat, P.head, 0.018, fc, PAINT); rod(S, P.bb, P.head, 0.02, fc, PAINT); rod(S, P.head, P.front, 0.016, '#c9ced4', CHROME);
      rod(S, [-0.25, 1.0, 0.38], [0.25, 1.0, 0.38], 0.014, '#222', PLAST); rod(S, P.head, [0, 1.0, 0.38], 0.016, '#c9ced4', CHROME); S.add(cb(0.12, 0.05, 0.26, '#151515', FABRIC, 0, 0.9, -0.22));
      S.add(cb(0.2, 0.03, 0.08, '#333', PLAST, 0, 0.32, -0.05));
    }
    return S;
  }));
  return g;
}
const ANIMALS = {
  vache: { c: '#f2f2f2', spot: '#2a2a2a', r: 0.36, len: 1.3, leg: 0.72, head: 'cow', horns: '#e8e0cc' },
  taureau: { c: '#1c1a19', r: 0.4, len: 1.3, leg: 0.7, head: 'cow', horns: '#e8e0cc' },
  cheval: { c: '#7a4a26', r: 0.3, len: 1.15, leg: 0.95, head: 'horse', mane: '#2a1c12' },
  sanglier: { c: '#4a3b2e', r: 0.25, len: 0.65, leg: 0.32, head: 'boar' },
  chien: { c: '#a87a4a', r: 0.13, len: 0.42, leg: 0.3, head: 'dog' },
  chat: { c: '#e39b4a', r: 0.08, len: 0.26, leg: 0.16, head: 'cat' },
};
export function animal(kind) {
  if (kind === 'perroquet') return baked('perroquet', () => { const S = grp(); const b = M(gBall(0.1), '#2fbf4a', FABRIC, 0, 0.16, 0); b.scale.set(0.9, 1.3, 1); S.add(b); S.add(M(gBall(0.07), '#e33', FABRIC, 0, 0.3, 0.03)); S.add(M(geo('beak', () => new T.ConeGeometry(0.025, 0.06, 6)), '#f2c230', PLAST, 0, 0.28, 0.1, H2)); S.add(cb(0.06, 0.2, 0.03, '#2f7dd1', FABRIC, 0, 0.05, -0.1, 0.4)); S.add(cb(0.02, 0.06, 0.02, '#555', PLAST, 0.03, 0.03, 0)); return S; });
  const A = ANIMALS[kind] || ANIMALS.chien, k = ANIMALS[kind] ? kind : 'chien';
  return baked(`animal|${k}`, () => {
    const S = grp(), { c, r, len, leg } = A, y = leg + r * 0.85;
    const body = M(gCap(r, len - 2 * r > 0 ? +(len - 2 * r).toFixed(2) : 0.05, 10), c, FABRIC, 0, y, 0, H2); body.scale.set(0.9, 1, 1.05); S.add(body);
    if (A.spot) for (const [x, z] of [[0.3, 0.2], [-0.32, -0.3], [0.28, -0.35]]) { const s = M(gBall(r * 0.5), A.spot, FABRIC, x * r * 2.3, y + 0.05, z * len); s.scale.set(0.35, 0.8, 1); S.add(s); }
    const lr = Math.max(0.025, r * 0.22);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { S.add(M(gCyl(lr, lr * 0.8, leg, 7), c, FABRIC, x * r * 0.55, leg / 2, z * (len / 2 - r * 0.6))); S.add(M(gCyl(lr * 0.9, lr * 0.9, leg * 0.12, 7), '#2a2420', PLAST, x * r * 0.55, leg * 0.06, z * (len / 2 - r * 0.6))); }
    const hz = len / 2 + r * 0.2;
    if (A.head === 'horse') { rod(S, [0, y + r * 0.3, len / 2 - r * 0.3], [0, y + r * 1.8, hz + 0.15], r * 0.55, c, FABRIC, 8); S.add(cb(r * 0.7, r * 0.8, r * 1.9, c, FABRIC, 0, y + r * 1.75, hz + 0.45, 0.6)); S.add(cb(0.05, r * 1.2, r * 1.8, A.mane, FABRIC, 0, y + r * 1.5, hz - 0.05, -0.75)); }
    else if (A.head === 'cow') { const h = M(gBall(r * 0.6), c, FABRIC, 0, y + r * 0.35, hz + r * 0.15); h.scale.set(0.85, 0.95, 1.3); S.add(h); S.add(cb(r * 0.7, r * 0.45, r * 0.4, '#e8b8a8', SKINM, 0, y + r * 0.15, hz + r * 0.8)); rod(S, [-r * 0.75, y + r * 0.9, hz + r * 0.05], [r * 0.75, y + r * 0.9, hz + r * 0.05], 0.03, A.horns, PLAST, 6); S.add(M(gBall(r * 0.35), '#e8a8a8', SKINM, 0, y - r * 0.85, -len * 0.12)); }
    else if (A.head === 'boar') { S.add(M(geo(`snout${r}`, () => new T.ConeGeometry(r * 0.7, r * 1.8, 8)), c, FABRIC, 0, y, hz + r * 0.5, H2)); S.add(cb(r * 0.5, 0.03, 0.03, '#f0ead8', PLAST, 0, y - r * 0.2, hz + r * 0.8)); }
    else { S.add(M(gBall(r * 0.75), c, FABRIC, 0, y + r * 0.9, hz)); S.add(cb(r * 0.5, r * 0.45, r * 0.7, c, FABRIC, 0, y + r * 0.75, hz + r * 0.6)); for (const sx of [-1, 1]) S.add(M(geo(`ear${r}`, () => new T.ConeGeometry(r * 0.25, r * 0.5, 5)), c, FABRIC, sx * r * 0.4, y + r * 1.55, hz - r * 0.05)); S.add(M(gBall(r * 0.12), '#111', PLAST, 0, y + r * 0.85, hz + r * 0.95)); }
    rod(S, [0, y + r * 0.3, -len / 2 + r * 0.3], [0, y + (A.head === 'dog' || A.head === 'cat' ? r * 1.6 : -r * 0.9), -len / 2 - r * 0.5], Math.max(0.015, r * 0.12), A.mane || c, FABRIC, 5);
    return S;
  });
}
export function snake() {
  return baked('snake', () => {
    const S = grp(), pts = []; for (let i = 0; i < 12; i++) pts.push(new T.Vector3(Math.sin(i * 0.9) * 0.15, 0.04, i * 0.08));
    S.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, 0.035, 6, false), mat('#5a6b2a', FABRIC)));
    const h = M(gBall(0.05), '#4a5a22', FABRIC, pts[11].x, 0.045, 0.92); h.scale.set(1, 0.7, 1.4); S.add(h); return S;
  });
}
export function guepes() {
  const g = new T.Group(); g.add(baked('nid', () => { const S = grp(); for (let i = 0; i < 5; i++) { const b = M(gBall(+(0.35 - Math.abs(i - 2) * 0.06).toFixed(2)), i % 2 ? '#b8a27a' : '#a8926a', FABRIC, 0, (i - 2) * 0.13, 0); b.scale.y = 0.55; S.add(b); } S.add(M(gCyl(0.05, 0.05, 0.08, 8), '#2a2010', FABRIC, 0, -0.38, 0)); return S; }));
  g.userData.bees = [];
  for (let i = 0; i < 14; i++) { const b = M(gCap(0.02, 0.03, 5), i % 2 ? '#d9a81a' : '#2a2410', FABRIC, 0, 0, 0, H2); g.add(b); g.userData.bees.push(b); }
  return g;
}
export function fence(len, x, z, ry = 0, col = '#8b5a2b') {
  const g = baked(`fence|${len}|${col}`, () => { const S = grp(); S.add(cb(len, 0.1, 0.05, col, BARK, 0, 0.95, 0), cb(len, 0.1, 0.05, col, BARK, 0, 0.55, 0)); for (let i = 0; i <= len; i += 2) S.add(cb(0.11, 1.15, 0.11, col, BARK, -len / 2 + i, 0.575, 0.02)); return S; });
  return at(g, x, 0, z, ry);
}
export function tape(points) { // rubalise / cordon de sécurité
  const g = new T.Group(), tex = TX.tape();
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i], [x2, z2] = points[(i + 1) % points.length], d = Math.hypot(x2 - x1, z2 - z1);
    const b = tex ? new T.Mesh(gDecal(+d.toFixed(2), 0.07, +(d / 0.5).toFixed(1), 1), tmat('tape', tex, { side: T.DoubleSide })) : box(d, 0.06, 0.02, i % 2 ? '#d8232a' : '#f4f4f4', 0, 0, 0);
    b.position.set(0, 0.95, 0); const s = new T.Group(); s.add(b); s.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); s.rotation.y = -Math.atan2(z2 - z1, x2 - x1); g.add(s);
    g.add(cyl(0.035, 0.04, 1, '#f4f4f4', x1, 0, z1, 6, PLAST), cyl(0.036, 0.036, 0.15, '#d8232a', x1, 0.55, z1, 6, PLAST), cyl(0.15, 0.15, 0.04, '#333', x1, 0, z1, 8, RUBBER));
  }
  return g;
}
export function lamp(x, z) {
  const g = baked('lampadaire', () => { const S = grp(); S.add(M(gCyl(0.06, 0.1, 5.2, 8), '#4a4f55', METAL, 0, 2.6, 0)); rod(S, [0, 5.1, 0], [0, 5.35, -0.4], 0.045, '#4a4f55', METAL); rod(S, [0, 5.35, -0.4], [0, 5.35, -0.9], 0.045, '#4a4f55', METAL); S.add(cb(0.32, 0.1, 0.6, '#3a3f45', METAL, 0, 5.32, -1.05)); S.add(cb(0.26, 0.02, 0.5, '#fff6d8', { emissive: '#ffe9b0', emissiveIntensity: 0.5 }, 0, 5.26, -1.05)); S.add(M(gCyl(0.16, 0.18, 0.3, 8), '#4a4f55', METAL, 0, 0.15, 0)); return S; });
  return at(g, x, 0, z);
}
export function stretcher() {
  return baked('brancard', () => {
    const S = grp(), al = '#c9ced4';
    for (const sx of [-1, 1]) { S.add(zcyl(0.025, 0.025, 2.0, al, METAL, sx * 0.28, 0.76, 0)); for (const z of [-0.8, 0.8]) { rod(S, [sx * 0.25, 0.1, z], [sx * 0.25, 0.75, z * 0.7], 0.02, al, METAL); S.add(xcyl(0.07, 0.04, '#222', RUBBER, sx * 0.25, 0.07, z, 10)); } rod(S, [sx * 0.25, 0.75, -0.56], [sx * 0.25, 0.1, 0.55], 0.018, al, METAL); }
    S.add(cb(0.6, 0.04, 1.95, '#8a8f98', METAL, 0, 0.78, 0)); S.add(cb(0.56, 0.08, 1.85, '#ff7a1a', FABRIC, 0, 0.84, 0.05)); S.add(cb(0.56, 0.1, 0.5, '#ff7a1a', FABRIC, 0, 0.9, -0.75, -0.3));
    for (const z of [-0.3, 0.4]) S.add(cb(0.62, 0.02, 0.06, '#1a1a1a', FABRIC, 0, 0.885, z));
    return S;
  });
}
export function boat() {
  const g = new T.Group();
  g.add(baked('zodiac', () => {
    const S = grp(), tc = '#4a4e55';
    for (const sx of [-1, 1]) { S.add(M(gCap(0.25, 2.8, 10), tc, RUBBER, sx * 0.75, 0.3, -0.5, H2)); S.add(zcyl(0.255, 0.255, 2.4, '#ff7a1a', RUBBER, sx * 0.75, 0.3, -0.6, 10)); }
    S.add(M(geo('bow', () => new T.TorusGeometry(0.75, 0.25, 8, 12, PI)), tc, RUBBER, 0, 0.3, 0.9, H2));
    S.add(cb(1.5, 0.08, 3.6, '#3a3d42', RUBBER, 0, 0.12, -0.2)); S.add(cb(1.3, 0.5, 0.08, '#2a2b2e', PLAST, 0, 0.35, -2.0)); S.add(cb(0.5, 0.3, 0.4, '#d9dde2', PLAST, 0, 0.35, -0.4));
    S.add(cb(0.32, 0.45, 0.42, '#1b1c1f', PLAST, 0, 0.75, -2.25)); S.add(cb(0.12, 0.6, 0.15, '#2a2b2e', METAL, 0, 0.25, -2.3)); S.add(cb(0.33, 0.08, 0.43, '#ff7a1a', PLAST, 0, 0.95, -2.25));
    return S;
  }));
  return g;
}
export function tent(col) {
  const c = col || pick(['#2f7dd1', '#e8a33a', '#3aa05a', '#d8232a']);
  return baked(`tent|${c}`, () => {
    const S = grp(), d = M(geo('dome', () => new T.SphereGeometry(1.25, 9, 5, 0, PI * 2, 0, PI / 2)), c, { roughness: 0.8, flatShading: true }); d.scale.y = 0.9; S.add(d);
    const door = M(geo('tdoor', () => new T.SphereGeometry(1.265, 6, 4, PI / 2 - 0.4, 0.8, PI * 0.22, PI * 0.28)), '#2a2c30', FABRIC); door.scale.y = 0.9; S.add(door);
    S.add(M(gCyl(1.3, 1.3, 0.04, 12), '#3a3d42', FABRIC, 0, 0.02, 0));
    return S;
  });
}
export function parasol(x, z) {
  const c = pick(['#d8232a', '#f4f4f4', '#2f7dd1']);
  const g = baked(`parasol|${c}`, () => { const S = grp(); S.add(M(gCyl(0.03, 0.03, 2.3, 6), '#ddd', METAL, 0, 1.15, 0)); S.add(M(geo('paras', () => new T.ConeGeometry(1.2, 0.45, 10, 1, true)), c, { roughness: 0.8, side: T.DoubleSide, flatShading: true }, 0, 2.15, 0)); S.add(cb(0.8, 0.05, 0.8, '#ddd', PLAST, 0, 0.75, 0)); S.add(M(gCyl(0.03, 0.03, 0.72, 5), '#ccc', METAL, 0, 0.36, 0)); return S; });
  return at(g, x, 0, z);
}

// ---------- Effets : feu, fumée, eau, étincelles ----------
const SPRITE_M = new Map();
function spriteMat(key, make) { let m = SPRITE_M.get(key); if (!m) { m = make(); SPRITE_M.set(key, m); } return m; }
const flameMat = (i) => spriteMat('flame' + i, () => new T.SpriteMaterial({ map: TX.flame(), color: ['#ffffff', '#ffc27a', '#ff8a3a'][i], transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
export function fire(size = 1) {
  const g = new T.Group(); g.userData.flames = [];
  const n = Math.max(4, Math.round(7 * size));
  for (let i = 0; i < n; i++) {
    const core = i < n * 0.35, sp = new T.Sprite(flameMat(core ? 0 : i % 2 ? 1 : 2)), rr = core ? 0.25 : 0.55;
    sp.center.set(0.5, 0.04); sp.position.set(rnd(-rr, rr) * size, 0, rnd(-rr, rr) * size); sp.renderOrder = 2;
    sp.userData = { w: rnd(0.7, 1.1) * size * (core ? 0.7 : 1), h: rnd(1.3, 2.1) * size * (core ? 0.75 : 1), ph: rnd(0, 6.28), f: rnd(7, 12) };
    g.add(sp); g.userData.flames.push(sp);
  }
  const glowM = spriteMat('glowM', () => new T.MeshBasicMaterial({ map: TX.glow(), color: '#ff8a3a', transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  const ember = new T.Mesh(geo('p1,1', () => new T.PlaneGeometry(1, 1)), glowM); ember.rotation.x = -H2; ember.position.y = 0.03; ember.scale.set(2.6 * size, 2.6 * size, 1); g.add(ember); g.userData.ember = ember;
  const light = new T.PointLight('#ff7a1a', 3 * size, 12 * size, 1.5); light.position.y = 1.2 * size; g.add(light); g.userData.light = light;
  g.userData.size = size; g.userData.level = 1; g.userData.t = 0; // level : 1 = feu développé, 0 = éteint
  return g;
}
export function updateFire(f, dt) {
  const u = f.userData, lv = Math.max(0, u.level); u.t = (u.t || 0) + dt; const t = u.t;
  for (const fl of u.flames) {
    const d = fl.userData, k = 0.8 + 0.22 * Math.sin(t * d.f + d.ph) + 0.12 * Math.sin(t * d.f * 2.3 + d.ph * 1.7);
    fl.scale.set(Math.max(0.01, d.w * (0.55 + 0.45 * lv) * (0.9 + 0.1 * Math.sin(t * 5 + d.ph))), Math.max(0.01, d.h * lv * k), 1); fl.visible = lv > 0.02;
  }
  if (u.ember) { u.ember.visible = lv > 0.02; const s = 2.6 * u.size * (0.4 + 0.6 * lv); u.ember.scale.set(s, s, 1); }
  u.light.intensity = lv * 3 * u.size * (0.75 + 0.2 * Math.sin(t * 13) + 0.15 * Math.random());
}
// Fumée : bouffées douces (sprites) qui montent, grossissent, dérivent avec le vent et s'effacent (réutilisées)
export function smoke(rate = 1, color = '#4a4a4a', spread = 1) {
  const g = new T.Group(); g.userData = { parts: [], pool: [], rate, color, spread, acc: 0, on: true };
  return g;
}
export function updateSmoke(s, dt, wind = [0.6, 0]) {
  const u = s.userData;
  if (u.color !== u._cs) { u._cs = u.color; u._c = new T.Color(u.color); }
  if (u.on) {
    u.acc += dt * 6 * u.rate;
    while (u.acc > 1) {
      u.acc--; let p = u.pool.pop();
      if (!p) { p = new T.Sprite(new T.SpriteMaterial({ map: TX.smoke(), transparent: true, depthWrite: false, opacity: 0 })); s.add(p); }
      p.visible = true; p.material.color.copy(u._c); p.material.rotation = rnd(0, 6.28);
      p.position.set(rnd(-0.4, 0.4) * u.spread, 0, rnd(-0.4, 0.4) * u.spread); p.userData.life = 0; p.userData.rs = rnd(-0.4, 0.4); p.userData.k = rnd(0.8, 1.25);
      u.parts.push(p);
    }
  }
  for (let i = u.parts.length - 1; i >= 0; i--) {
    const p = u.parts[i], L = (p.userData.life += dt);
    p.position.y += dt * (1.5 + u.spread * 0.4) * (1 - Math.min(0.5, L * 0.06)); p.position.x += dt * wind[0] * L; p.position.z += dt * wind[1] * L;
    const sc = (0.7 + L * 0.75) * u.spread * p.userData.k; p.scale.set(sc, sc, 1); p.material.rotation += p.userData.rs * dt;
    p.material.opacity = Math.max(0, 0.5 * Math.min(1, L / 0.5) * (1 - L / 6.5));
    if (L > 6.5) { p.visible = false; u.parts.splice(i, 1); u.pool.push(p); }
  }
}
// Jet d'eau d'une lance : gouttes en arc de (from) vers (to), brume à l'impact (gouttes réutilisées)
const dropGeo = new T.SphereGeometry(0.07, 5, 4);
let _dropMat = null; const dropMat = () => (_dropMat ||= new T.MeshStandardMaterial({ color: '#d6ecff', transparent: true, opacity: 0.75, roughness: 0.1, metalness: 0.1 }));
export function jet() { const g = new T.Group(); g.userData = { drops: [], free: [], mist: [], mfree: [], acc: 0, macc: 0, from: new T.Vector3(), to: new T.Vector3(), on: false }; return g; }
export function updateJet(j, dt) {
  const u = j.userData;
  if (u.on) {
    u.acc += dt * 45;
    while (u.acc > 1) { u.acc--; let d = u.free.pop(); if (!d) { d = new T.Mesh(dropGeo, dropMat()); d.userData.j = [0, 0]; j.add(d); } d.visible = true; d.userData.t = rnd(0, 0.05); d.userData.j[0] = rnd(-0.3, 0.3); d.userData.j[1] = rnd(-0.3, 0.3); d.scale.setScalar(rnd(0.6, 1.3)); u.drops.push(d); }
    u.macc += dt * 7;
    while (u.macc > 1) { u.macc--; let m = u.mfree.pop(); if (!m) { m = new T.Sprite(new T.SpriteMaterial({ map: TX.smoke(), color: '#eef6ff', transparent: true, depthWrite: false, opacity: 0 })); j.add(m); } m.visible = true; m.userData.l = 0; m.position.copy(u.to); m.position.x += rnd(-0.5, 0.5); m.position.z += rnd(-0.5, 0.5); u.mist.push(m); }
  }
  const arc = 1.2 + u.from.distanceTo(u.to) * 0.08;
  for (let i = u.drops.length - 1; i >= 0; i--) {
    const d = u.drops[i]; d.userData.t += dt * 1.4; const t = d.userData.t;
    if (t >= 1) { d.visible = false; u.drops.splice(i, 1); u.free.push(d); continue; }
    d.position.lerpVectors(u.from, u.to, t); d.position.y += Math.sin(t * Math.PI) * arc; d.position.x += d.userData.j[0] * t; d.position.z += d.userData.j[1] * t;
  }
  for (let i = u.mist.length - 1; i >= 0; i--) {
    const m = u.mist[i], l = (m.userData.l += dt); m.position.y += dt * 0.6; const s = 0.4 + l * 1.6; m.scale.set(s, s, 1); m.material.opacity = Math.max(0, 0.35 * (1 - l / 0.9));
    if (l > 0.9) { m.visible = false; u.mist.splice(i, 1); u.mfree.push(m); }
  }
}
export function sparks() { const g = new T.Group(); g.userData.parts = []; for (let i = 0; i < 14; i++) { const p = ball(0.03, '#ffe36a', 0, 0, 0, { emissive: '#ffd21f', emissiveIntensity: 1.2 }); p.scale.set(1, 1, 2.2); g.add(p); g.userData.parts.push(p); } return g; }
export function updateSparks(s, dt) { for (const p of s.userData.parts) { if (!p.userData.v || p.position.y < 0) { p.position.set(0, 0.2, 0); p.userData.v = [rnd(-1.5, 1.5), rnd(1, 3), rnd(-1.5, 1.5)]; } p.userData.v[1] -= dt * 9; p.position.x += p.userData.v[0] * dt; p.position.y += p.userData.v[1] * dt; p.position.z += p.userData.v[2] * dt; p.rotation.y = Math.atan2(p.userData.v[0], p.userData.v[2]); } }
