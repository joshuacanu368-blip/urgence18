// Décors de la vue 3D. Chaque décor renvoie :
//   root  : l'objet 3D ;
//   road  : { z, x0 } la route par laquelle arrivent les engins (le long de l'axe x, depuis x0) ;
//   park  : places de stationnement [x, z, rotation] dans l'ordre de remplissage ;
//   spots : points utiles (victime, porte, intérieur, fenêtre, feu, hélico…) ;
//   inside: { door, enter, y } si les secours doivent entrer dans un bâtiment (porte -> pièce visible).
// Tout est procédural : formes simples + textures dessinées dans des canvas (mises en cache), rien à télécharger.
import { T, box, cyl, ball, cone, plane, group, at, tree, civilCar, fence, rnd, pick, C, tent, parasol, animal, tractor } from './kit.js';

const H = Math.PI / 2;

// ---------- Outils : hasard reproductible, caches ----------
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const srand = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rp = (r, l) => l[Math.floor(r() * l.length)];
const TEX = new Map(), MATS = new Map(), GEOS = new Map();
const cache = (m, k, make) => { let v = m.get(k); if (v === undefined) { v = make(); m.set(k, v); } return v; };
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join(''); };
// texture dessinée une seule fois (canvas)
function ctex(key, w, h, draw, rep = true) {
  return cache(TEX, key, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h, srand(hash(key)));
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  });
}
const tmat = (t, o = {}, Cls = T.MeshLambertMaterial) => cache(MATS, t.uuid + JSON.stringify(o) + Cls.name, () => new Cls({ map: t, ...o }));
const cmat = (color, o = {}) => cache(MATS, 'c' + color + JSON.stringify(o), () => new T.MeshLambertMaterial({ color, ...o }));
function grain(g, w, h, r, n, dark = 0.1, light = 0.08, s = 1.5) { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${light * r()})` : `rgba(0,0,0,${dark * r()})`; g.fillRect(r() * w, r() * h, s * (0.5 + r()), s * (0.5 + r())); } }
function blotch(g, w, h, r, n = 14, a = 0.06) { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a * r()})` : `rgba(60,40,20,${a * r()})`; g.beginPath(); g.ellipse(r() * w, r() * h, w * (0.05 + r() * 0.15), h * (0.03 + r() * 0.1), r() * 3, 0, 6.3); g.fill(); } }
function strokes(g, w, h, r, col, n, len = 4, k = 0.45) { g.lineWidth = 1; for (let i = 0; i < n; i++) { g.strokeStyle = shade(col, (r() - 0.5) * k); const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * len, y - len * (0.4 + r())); g.stroke(); } }

// UV en mètres (projection selon la face) : la texture se répète sans être étirée
function uvm(geo, tile) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) uv.setXY(i, x / tile, -z / tile); else if (ax >= az) uv.setXY(i, z / tile, y / tile); else uv.setXY(i, x / tile, y / tile);
  }
  uv.needsUpdate = true; return geo;
}
function tbox(w, h, d, m, x = 0, y = 0, z = 0, tile = 2) { const o = new T.Mesh(cache(GEOS, `tb${w},${h},${d},${tile}`, () => uvm(new T.BoxGeometry(w, h, d).translate(0, h / 2, 0), tile)), m); o.position.set(x, y, z); return o; }
function tplane(w, d, m, x = 0, y = 0.01, z = 0, tile = 4) { const o = new T.Mesh(cache(GEOS, `tp${w},${d},${tile}`, () => uvm(new T.PlaneGeometry(w, d).rotateX(-H), tile)), m); o.position.set(x, y, z); return o; }
// plan vertical tourné vers +z (bas à y) ; uv = [u0, u1, v0, v1] pour n'utiliser qu'une partie de la texture
function vplane(w, h, m, x = 0, y = 0, z = 0, ry = 0, uv = null) {
  const geo = cache(GEOS, `vp${w},${h},${uv}`, () => { const g = new T.PlaneGeometry(w, h).translate(0, h / 2, 0); if (uv) { const [u0, u1, v0, v1] = uv; g.attributes.uv.array.set([u0, v1, u1, v1, u0, v0, u1, v0]); } return g; });
  const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; return o;
}
// beaucoup d'objets identiques en un seul maillage
const _o = new T.Object3D(), _c = new T.Color();
function inst(geo, m, list) {
  if (!list.length) return null;
  const im = new T.InstancedMesh(geo, m, list.length);
  list.forEach((p, i) => {
    _o.position.set(p.x, p.y || 0, p.z); _o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
    const s = p.s ?? 1; if (Array.isArray(s)) _o.scale.set(s[0], s[1], s[2]); else _o.scale.setScalar(s);
    _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); if (p.c) im.setColorAt(i, _c.set(p.c));
  });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere(); return im;
}
const put = (g, ...l) => { for (const o of l.flat()) if (o) g.add(o); };
function bumpy(geo, seed, amp) {
  const r = srand(seed), p = geo.attributes.position, m = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!m.has(k)) m.set(k, 1 + (r() - 0.5) * 2 * amp); const s = m.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); }
  geo.computeVertexNormals(); return geo;
}
const G = {
  ligne: () => cache(GEOS, 'ligne', () => new T.PlaneGeometry(1, 1).rotateX(-H)),
  disque: () => cache(GEOS, 'disque', () => new T.CircleGeometry(1, 16).rotateX(-H)),
  roche: () => cache(GEOS, 'roche', () => bumpy(new T.DodecahedronGeometry(1, 0), 11, 0.3).translate(0, 0.35, 0)),
  buisson: () => cache(GEOS, 'buisson', () => bumpy(new T.IcosahedronGeometry(1, 1), 7, 0.22).translate(0, 0.75, 0)),
  touffe: () => cache(GEOS, 'touffe', () => new T.ConeGeometry(0.2, 0.5, 5).translate(0, 0.25, 0)),
  roseau: () => cache(GEOS, 'roseau', () => new T.ConeGeometry(0.05, 1.6, 4).translate(0, 0.8, 0)),
  mont: (s) => cache(GEOS, 'mont' + s, () => { const g = bumpy(new T.IcosahedronGeometry(1, 2), s, 0.22); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) * 0.05); g.computeVertexNormals(); return g; }),
  poteau: () => cache(GEOS, 'poteau', () => new T.CylinderGeometry(0.06, 0.07, 0.9, 8).translate(0, 0.45, 0)),
  pieu: () => cache(GEOS, 'pieu', () => new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
  fleur: () => cache(GEOS, 'fleur', () => new T.SphereGeometry(0.07, 5, 4).translate(0, 0.35, 0)),
  tronc: () => cache(GEOS, 'tronc', () => new T.CylinderGeometry(0.12, 0.2, 1, 6).translate(0, 0.5, 0)),
  sapin: () => cache(GEOS, 'sapin', () => new T.ConeGeometry(1, 1, 7).translate(0, 0.5, 0)),
};
const W8 = () => cmat('#ffffff', { flatShading: true });

// ---------- Palette d'une ville du Sud ----------
const MURS = ['#e9d8b8', '#e6c28e', '#ecc9b0', '#f1ebdf', '#dcae7a', '#e8d2a2', '#d9b39c', '#efe0c4', '#e3bc94'];
const VOLETS = ['#7c9f96', '#6d8fb0', '#9ca6c8', '#5f7f58', '#a9533c', '#e6e0cf', '#4d7887', '#b9a27a', '#8aa0a8'];
const STORES = [['#b8342b', '#f4efe6'], ['#2e6e4e', '#f4efe6'], ['#1f4f7a', '#f4efe6'], ['#d9a13b', '#f4efe6'], ['#7b2d45', '#efe3d0'], ['#2f2f2f', '#e9e4d8']];
const ENSEIGNES = ['BOULANGERIE', 'PHARMACIE', 'TABAC - PRESSE', 'CAFÉ DU COMMERCE', 'BOUCHERIE', 'COIFFURE', 'FLEURISTE', 'OPTIQUE', 'PIZZERIA', 'BANQUE', 'IMMOBILIER', 'ÉPICERIE', 'LIBRAIRIE', 'PÂTISSERIE', 'BAR DES SPORTS', 'PRIMEUR', 'CORDONNERIE', 'AUTO-ÉCOLE'];
const ENS_COL = ['#7a2d2d', '#2e5a3e', '#1f3f66', '#5a3b22', '#2f2f2f', '#8a6a2a', '#5b2f5a', '#336a6a'];

// ---------- Textures ----------
const X = {
  enduit: (col) => tmat(ctex('enduit' + col, 128, 128, (g, w, h, r) => { g.fillStyle = col; g.fillRect(0, 0, w, h); blotch(g, w, h, r, 10, 0.07); grain(g, w, h, r, 2200, 0.1, 0.09, 1.5); })),
  bitume: () => tmat(ctex('bitume', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h); grain(g, w, h, r, 9000, 0.3, 0.13, 1.4);
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(20,20,22,${0.05 + r() * 0.07})`; g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 40, 6 + r() * 25, r() * 3, 0, 6.3); g.fill(); }
    g.strokeStyle = 'rgba(25,25,25,0.4)'; g.lineWidth = 1; for (let i = 0; i < 4; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  })),
  dalles: () => tmat(ctex('dalles', 128, 128, (g, w, h, r) => { g.fillStyle = '#8e887c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = shade('#c2bbad', (r() - 0.5) * 0.14); g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); } grain(g, w, h, r, 1500, 0.12, 0.08, 1.2); })),
  pierre: () => tmat(ctex('pierre', 64, 64, (g, w, h, r) => { g.fillStyle = '#d2ccbf'; g.fillRect(0, 0, w, h); grain(g, w, h, r, 900, 0.15, 0.1, 1.5); g.fillStyle = 'rgba(0,0,0,0.2)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 1, h); })),
  beton: () => tmat(ctex('beton', 64, 64, (g, w, h, r) => { g.fillStyle = '#b9b9b4'; g.fillRect(0, 0, w, h); grain(g, w, h, r, 1200, 0.15, 0.1, 1.3); blotch(g, w, h, r, 6, 0.08); })),
  tuiles: () => tmat(ctex('tuiles', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#7e3a22'; g.fillRect(0, 0, w, h); const cw = w / 10, rh = h / 6;
    for (let row = 0; row < 6; row++) for (let c = 0; c < 10; c++) {
      const base = shade(rp(r, ['#b5582f', '#c0673a', '#a9502c', '#c97a4a', '#9c4a2a', '#b86b45', '#a86a4a']), (r() - 0.5) * 0.15), x = c * cw, y = row * rh;
      const gr = g.createLinearGradient(x, 0, x + cw, 0); gr.addColorStop(0, shade(base, -0.35)); gr.addColorStop(0.5, shade(base, 0.12)); gr.addColorStop(1, shade(base, -0.35));
      g.fillStyle = gr; g.fillRect(x + 1, y, cw - 2, rh); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + rh - 3, cw, 3);
      if (r() < 0.12) { g.fillStyle = `rgba(90,100,60,${0.2 + r() * 0.2})`; g.fillRect(x + 2, y + rh * 0.5, cw - 4, rh * 0.4); }
    }
  }), { side: T.DoubleSide }),
  tole: (col) => tmat(ctex('tole' + col, 64, 64, (g, w, h, r) => { for (let x = 0; x < w; x += 8) { g.fillStyle = shade(col, 0.1); g.fillRect(x, 0, 4, h); g.fillStyle = shade(col, -0.15); g.fillRect(x + 4, 0, 4, h); } blotch(g, w, h, r, 8, 0.12); grain(g, w, h, r, 500, 0.15, 0.05); }), { side: T.DoubleSide }),
  roche: (col = '#9a9084') => tmat(ctex('roche' + col, 256, 256, (g, w, h, r) => {
    let y = 0; while (y < h) { const bh = 6 + r() * 26; g.fillStyle = shade(col, (r() - 0.5) * 0.3); g.fillRect(0, y, w, bh); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y + bh - 2, w, 2); y += bh; }
    g.strokeStyle = 'rgba(30,25,20,0.35)'; for (let i = 0; i < 30; i++) { let x = r() * w, yy = r() * h; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, yy); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 10; yy += 6 + r() * 14; g.lineTo(x, yy); } g.stroke(); }
    blotch(g, w, h, r, 20, 0.1); grain(g, w, h, r, 5000, 0.2, 0.12, 1.6);
  })),
  bois: () => tmat(ctex('bois', 128, 128, (g, w, h, r) => { for (let y = 0; y < h; y += 16) { g.fillStyle = shade('#8a6240', (r() - 0.5) * 0.25); g.fillRect(0, y, w, 15); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, y + 15, w, 1); } strokes(g, w, h, r, '#7a5434', 300, 12, 0.3); })),
  paille: () => tmat(ctex('paille', 64, 64, (g, w, h, r) => { g.fillStyle = '#d4b24a'; g.fillRect(0, 0, w, h); strokes(g, w, h, r, '#d4b24a', 700, 6, 0.5); })),
  chaume: () => tmat(ctex('chaume', 64, 64, (g, w, h, r) => { g.fillStyle = '#8f7e5c'; g.fillRect(0, 0, w, h); strokes(g, w, h, r, '#9a8762', 900, 8, 0.5); }), { side: T.DoubleSide }),
  haie: () => tmat(ctex('haie', 128, 128, (g, w, h, r) => { g.fillStyle = '#3f6a32'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { g.fillStyle = shade('#4a7a38', (r() - 0.5) * 0.6); g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 2.5, 0, 6.3); g.fill(); } })),
  pierreSeche: () => tmat(ctex('pseche', 128, 64, (g, w, h, r) => { g.fillStyle = '#5e574c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = shade('#b3a68e', (r() - 0.5) * 0.35); g.beginPath(); g.ellipse(r() * w, r() * h, 5 + r() * 8, 3 + r() * 5, r(), 0, 6.3); g.fill(); } })),
  grille: () => tmat(ctex('grille', 32, 32, (g, w, h) => { g.fillStyle = '#3a3630'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e1c19'; for (let i = 2; i < w; i += 4) g.fillRect(i, 2, 2, h - 4); }, false)),
  rail: () => tmat(ctex('rail', 128, 64, (g, w, h) => { g.fillStyle = '#1e2022'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 4, w, 4); for (let x = 2; x < w; x += 8) g.fillRect(x, 0, 2, h); g.strokeStyle = '#1e2022'; g.lineWidth = 2; for (let x = 12; x < w; x += 32) { g.beginPath(); g.arc(x, h / 2, 6, 0, 6.3); g.stroke(); } }), { alphaTest: 0.5, side: T.DoubleSide }),
  sol: (col, type) => tmat(ctex('sol' + col + type, 256, 256, (g, w, h, r) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h); blotch(g, w, h, r, 16, 0.09);
    if (type === 'sable') { grain(g, w, h, r, 9000, 0.12, 0.14, 1.2); g.strokeStyle = 'rgba(120,100,60,0.12)'; for (let y = 8; y < h; y += 14 + r() * 10) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 3); g.stroke(); } }
    else if (type === 'gravier' || type === 'galets') { const n = type === 'galets' ? 700 : 2600, s = type === 'galets' ? 4 : 1.6; for (let i = 0; i < n; i++) { g.fillStyle = shade(col, (r() - 0.5) * 0.6); g.beginPath(); g.ellipse(r() * w, r() * h, s * (0.6 + r()), s * (0.5 + r() * 0.7), r() * 3, 0, 6.3); g.fill(); } }
    else if (type === 'terre') { for (let i = 0; i < 900; i++) { g.fillStyle = shade(col, (r() - 0.5) * 0.5); g.beginPath(); g.ellipse(r() * w, r() * h, 2 + r() * 4, 1 + r() * 2, r() * 3, 0, 6.3); g.fill(); } }
    else { strokes(g, w, h, r, col, type === 'garrigue' ? 3500 : 6000, 5, type === 'garrigue' ? 0.6 : 0.45); if (type === 'garrigue') for (let i = 0; i < 160; i++) { g.fillStyle = shade('#a49c8c', (r() - 0.5) * 0.4); g.beginPath(); g.ellipse(r() * w, r() * h, 1.5 + r() * 3, 1 + r() * 2, 0, 0, 6.3); g.fill(); } if (type === 'prairie') for (let i = 0; i < 90; i++) { g.fillStyle = rp(r, ['#f4f1e0', '#e8d54a', '#d8412a', '#b7a0d8']); g.fillRect(r() * w, r() * h, 2, 2); } }
  })),
  champ: (kind) => tmat(ctex('champ' + kind, 128, 128, (g, w, h, r) => {
    const P = { ble: ['#d2b75a', '#c4a64a'], lavande: ['#7f7a50', '#8a6bb8'], labour: ['#7a5a3a', '#5e432a'], vert: ['#6b5a3a', '#7fa045'], chaume: ['#cdb57c', '#b89f64'], tournesol: ['#5d6a2a', '#e2b92c'] }[kind] || ['#c9b85a', '#a8b85a'];
    g.fillStyle = P[0]; g.fillRect(0, 0, w, h);
    const n = kind === 'ble' || kind === 'chaume' ? 8 : 4, rw = w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = P[1]; g.fillRect(i * rw + rw * 0.18, 0, rw * (kind === 'labour' ? 0.4 : 0.64), h); }
    if (kind === 'ble' || kind === 'chaume') strokes(g, w, h, r, P[0], 2500, 5, 0.4); else grain(g, w, h, r, 2500, 0.2, 0.12, 1.6);
    if (kind === 'lavande' || kind === 'tournesol') for (let i = 0; i < 700; i++) { const k = Math.floor(r() * n); g.fillStyle = shade(P[1], (r() - 0.5) * 0.4); g.fillRect(k * rw + rw * 0.2 + r() * rw * 0.6, r() * h, 2, 2); }
  })),
};
// eau : rides, un peu transparente et brillante
const eau = (col, op = 0.9) => tmat(ctex('eau' + col, 256, 256, (g, w, h, r) => {
  g.fillStyle = col; g.fillRect(0, 0, w, h); blotch(g, w, h, r, 20, 0.08);
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.2; for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, l = 4 + r() * 12; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke(); }
}), { transparent: true, opacity: op, shininess: 90, specular: '#d8ecff' }, T.MeshPhongMaterial);
// panneau / enseigne avec texte
function plaque(text, bg, fg = '#ffffff', w = 512, h = 128, font = 'bold 64px Arial, sans-serif', border = false) {
  return ctex('pl' + text + bg + fg + w + h + font + border, w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (border) { g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); }
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const L = String(text).split('\n'); L.forEach((l, i) => g.fillText(l, w / 2, (h * (i + 0.5)) / L.length, w - 36));
  }, false);
}
// panneaux de signalisation
function signTex(kind) {
  return ctex('sg' + kind, 128, 128, (g, w) => {
    const c = w / 2;
    if (kind[0] === 'v') { g.fillStyle = '#fff'; g.beginPath(); g.arc(c, c, 61, 0, 6.3); g.fill(); g.strokeStyle = '#d0202a'; g.lineWidth = 14; g.beginPath(); g.arc(c, c, 52, 0, 6.3); g.stroke(); g.fillStyle = '#111'; g.font = 'bold 50px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kind.slice(1), c, c + 3); return; }
    if (kind === 'pieton' || kind === 'P') { g.fillStyle = '#1f5fae'; g.fillRect(6, 6, 116, 116); g.fillStyle = '#fff'; if (kind === 'pieton') { g.beginPath(); g.moveTo(c, 18); g.lineTo(112, 108); g.lineTo(16, 108); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(c, 52, 7, 0, 6.3); g.fill(); g.lineWidth = 6; g.strokeStyle = '#111'; g.beginPath(); g.moveTo(c, 60); g.lineTo(c - 4, 82); g.lineTo(c - 14, 100); g.moveTo(c - 4, 82); g.lineTo(c + 10, 100); g.moveTo(c - 14, 72); g.lineTo(c + 12, 66); g.stroke(); } else { g.font = 'bold 80px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', c, c + 4); } return; }
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(c, 8); g.lineTo(122, 116); g.lineTo(6, 116); g.closePath(); g.fill(); g.strokeStyle = '#d0202a'; g.lineWidth = 12; g.stroke();
    g.strokeStyle = '#111'; g.fillStyle = '#111'; g.lineWidth = 7;
    if (kind === 'virage') { g.beginPath(); g.moveTo(c - 8, 100); g.quadraticCurveTo(c - 8, 60, c + 14, 56); g.stroke(); } else { g.font = 'bold 60px Arial'; g.textAlign = 'center'; g.fillText('!', c, 100); }
  }, false);
}
const signMat = (k) => tmat(signTex(k), { alphaTest: 0.5, side: T.DoubleSide });

// ---------- Façade peinte : enduit, bandeaux, génoise, fenêtres à volets, rez-de-chaussée ----------
// o : { wall, shut, gf: 'shop'|'door'|'win', cols, fr (portes-fenêtres), g0 (fenêtres du rdc), doors, door3d, sign, signCol, gc, doorCol, genoise }
const bays = (w) => { const n = Math.max(1, Math.floor(w / 3)), m = (w - n * 3) / 2; return Array.from({ length: n }, (_, i) => -w / 2 + m + 1.5 + i * 3); };
function facadeTex(w, floors, o) {
  const S = 20, fh = 3, hm = floors * fh;
  return ctex('fac' + w + '|' + floors + '|' + JSON.stringify(o), Math.round(w * S), Math.round(hm * S), (g, cw, ch, r) => {
    const X0 = (m) => (m + w / 2) * S, Y0 = (m) => ch - m * S;
    const rect = (x0, y0, x1, y1, col) => { g.fillStyle = col; g.fillRect(X0(x0), Y0(y1), (x1 - x0) * S, (y1 - y0) * S); };
    const wall = o.wall, light = shade(wall, 0.3), dark = shade(wall, -0.3);
    g.fillStyle = wall; g.fillRect(0, 0, cw, ch); blotch(g, cw, ch, r, 16, 0.07); grain(g, cw, ch, r, (cw * ch) / 22, 0.12, 0.1, 1.4);
    const gr = g.createLinearGradient(0, ch - 1.6 * S, 0, ch); gr.addColorStop(0, 'rgba(60,45,30,0)'); gr.addColorStop(1, 'rgba(60,45,30,0.25)'); g.fillStyle = gr; g.fillRect(0, ch - 1.6 * S, cw, 1.6 * S);
    rect(-w / 2, 0, w / 2, 0.45, dark);
    for (let f = 1; f < floors; f++) { rect(-w / 2, f * fh - 0.1, w / 2, f * fh + 0.1, light); rect(-w / 2, f * fh - 0.14, w / 2, f * fh - 0.1, 'rgba(0,0,0,0.13)'); }
    if (o.genoise !== false) { for (let k = 0; k < 3; k++) { const y = Y0(hm - 0.05 - k * 0.12); g.fillStyle = ['#9d4d2f', '#b4613a', '#a8573a'][k]; for (let x = (k % 2) * 3; x < cw + 6; x += 6) { g.beginPath(); g.arc(x, y, 2.8, 0, Math.PI); g.fill(); } } rect(-w / 2, hm - 0.44, w / 2, hm - 0.4, 'rgba(0,0,0,0.18)'); }
    const slats = (a, b, y0, y1, col) => { rect(a, y0, b, y1, col); g.fillStyle = 'rgba(0,0,0,0.17)'; for (let y = y0 + 0.06; y < y1; y += 0.09) g.fillRect(X0(a), Y0(y), (b - a) * S, 1); rect(a, y0, a + 0.03, y1, 'rgba(0,0,0,0.22)'); };
    const win = (cx, y0, ww, hh, t) => {
      const x0 = cx - ww / 2, x1 = cx + ww / 2, y1 = y0 + hh;
      rect(x0 - 0.13, y0 - 0.06, x1 + 0.13, y1 + 0.14, light);
      const gl = g.createLinearGradient(0, Y0(y1), 0, Y0(y0)); gl.addColorStop(0, '#1b2530'); gl.addColorStop(1, '#41596b'); g.fillStyle = gl; g.fillRect(X0(x0), Y0(y1), ww * S, hh * S);
      if (r() < 0.5) rect(x0, y1 - hh * (0.3 + r() * 0.4), x1, y1, `rgba(235,228,210,${0.3 + r() * 0.3})`);
      g.fillStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(X0(x0), Y0(y0 + hh * 0.35)); g.lineTo(X0(x0 + ww * 0.55), Y0(y1)); g.lineTo(X0(x0 + ww * 0.85), Y0(y1)); g.lineTo(X0(x0), Y0(y0 + hh * 0.8)); g.fill();
      rect(x0, y1 - 0.1, x1, y1, 'rgba(0,0,0,0.3)');
      const fr = '#f0ebe0'; rect(x0, y0, x1, y0 + 0.05, fr); rect(x0, y1 - 0.05, x1, y1, fr); rect(x0, y0, x0 + 0.05, y1, fr); rect(x1 - 0.05, y0, x1, y1, fr); rect(cx - 0.03, y0, cx + 0.03, y1, fr);
      for (const k of [1 / 3, 2 / 3]) rect(x0, y0 + hh * k - 0.02, x1, y0 + hh * k + 0.02, fr);
      if (t.grille) { g.fillStyle = '#26282b'; for (let x = x0 + 0.08; x < x1; x += 0.14) g.fillRect(X0(x), Y0(y1), 1.6, hh * S); }
      if (t.gc) { g.fillStyle = '#1f2123'; g.fillRect(X0(x0 - 0.05), Y0(y0 + 0.95), (ww + 0.1) * S, 2); for (let x = x0; x <= x1; x += 0.1) g.fillRect(X0(x), Y0(y0 + 0.95), 1.2, 0.95 * S); }
      if (t.shut) { const st = r(); if (st < 0.15) { slats(x0, cx, y0, y1, t.shut); slats(cx, x1, y0, y1, t.shut); } else if (st < 0.9) { slats(x0 - 0.13 - ww / 2, x0 - 0.13, y0, y1, t.shut); slats(x1 + 0.13, x1 + 0.13 + ww / 2, y0, y1, t.shut); } }
      rect(x0 - 0.2, y0 - 0.1, x1 + 0.2, y0, shade(wall, 0.42)); rect(x0 - 0.2, y0 - 0.16, x1 + 0.2, y0 - 0.1, 'rgba(0,0,0,0.15)');
      if (t.fleurs && r() < 0.28) for (let i = 0; i < 3; i++) { const px = x0 + 0.15 + (i * (ww - 0.3)) / 2; rect(px - 0.12, y0, px + 0.12, y0 + 0.15, '#b0552f'); g.fillStyle = rp(r, ['#d8232a', '#e85a8a', '#f4f4f4', '#d8232a', '#4f7d3a']); for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(X0(px + (r() - 0.5) * 0.3), Y0(y0 + 0.2 + r() * 0.15), 2, 0, 6.3); g.fill(); } }
    };
    const door = (dx) => {
      rect(dx - 0.8, 0, dx + 0.8, 2.78, light);
      rect(dx - 0.62, 0, dx + 0.62, 2.3, o.doorCol || '#5b3a26'); g.fillStyle = 'rgba(0,0,0,0.22)';
      for (const [a, b] of [[-0.5, -0.08], [0.08, 0.5]]) { g.fillRect(X0(dx + a), Y0(2.1), (b - a) * S, 0.8 * S); g.fillRect(X0(dx + a), Y0(1.1), (b - a) * S, 0.8 * S); }
      g.fillStyle = '#2a3a48'; g.beginPath(); g.arc(X0(dx), Y0(2.32), 0.6 * S, Math.PI, 0); g.fill();
      g.fillStyle = '#c9a64a'; g.fillRect(X0(dx + 0.4), Y0(1.1), 2, 2);
    };
    const cols = o.cols || bays(w);
    for (let f = 1; f < floors; f++) { for (const cx of cols) win(cx, f * fh + 0.75, 1.0, 1.6, { shut: o.shut, gc: o.gc, fleurs: true }); for (const cx of o.fr || []) win(cx, f * fh + 0.08, 1.0, 2.3, { shut: o.shut, gc: true }); }
    if (o.gf === 'shop') {
      const m = 0.45, x0 = -w / 2 + m, x1 = w / 2 - m, dx = o.doors?.[0] ?? 0;
      rect(x0 - 0.06, 0.3, x1 + 0.06, 2.56, '#2a2622');
      const gl = g.createLinearGradient(0, Y0(2.5), 0, Y0(0.36)); gl.addColorStop(0, '#24303a'); gl.addColorStop(1, '#56707f'); g.fillStyle = gl; g.fillRect(X0(x0), Y0(2.5), (x1 - x0) * S, 2.14 * S);
      for (let i = 0; i < (x1 - x0) * 4; i++) { const x = x0 + r() * (x1 - x0), y = 0.4 + r() * 1.2; g.fillStyle = rp(r, ['rgba(216,35,42,.45)', 'rgba(47,125,209,.45)', 'rgba(242,194,48,.45)', 'rgba(240,240,240,.4)', 'rgba(58,160,90,.45)']); g.fillRect(X0(x), Y0(y + 0.3), 0.2 * S, 0.3 * S); }
      g.fillStyle = 'rgba(255,255,255,0.12)'; for (let x = x0; x < x1; x += 2.6) { g.beginPath(); g.moveTo(X0(x), Y0(0.4)); g.lineTo(X0(x + 0.8), Y0(2.5)); g.lineTo(X0(x + 1.3), Y0(2.5)); g.lineTo(X0(x + 0.5), Y0(0.4)); g.fill(); }
      for (let x = x0 + 2.2; x < x1 - 1; x += 2.2) if (Math.abs(x - dx) > 0.8) rect(x - 0.04, 0.36, x + 0.04, 2.5, '#2a2622');
      rect(dx - 0.62, 0.02, dx + 0.62, 2.45, '#2a2622'); rect(dx - 0.52, 0.12, dx + 0.52, 2.35, '#3b5262'); rect(dx + 0.35, 1.0, dx + 0.42, 1.4, '#c0c4c9');
      rect(x0, 2.6, x1, 2.9, o.signCol || '#7a2d2d');
      if (o.sign) { g.fillStyle = '#f7f1e3'; g.font = `bold ${Math.round(0.23 * S)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.sign, X0(0), Y0(2.75), (x1 - x0) * S * 0.9); }
    } else {
      for (const cx of o.g0 || cols) { if ((o.doors || []).some((d) => Math.abs(d - cx) < 1.3)) continue; win(cx, 0.9, 1.0, 1.5, { grille: true, shut: o.shut0 ? o.shut : null }); }
      if (!o.door3d) for (const dx of o.doors || []) door(dx);
    }
    rect(w / 2 - 0.25, 0, w / 2 - 0.17, hm - 0.3, 'rgba(120,120,115,0.9)'); // descente d'eau
  }, false);
}
const facade = (w, floors, o) => tmat(facadeTex(w, floors, o));

// ---------- Toits de tuiles (4 pans, ou 2 pans avec pignons) ----------
function roofGeo(w, d, h, gable = false) {
  return cache(GEOS, `roof${w},${d},${h},${gable}`, () => {
    if (d > w && !gable) return roofGeo(d, w, h, false).clone().rotateY(H);
    const a = w / 2, b = d / 2, rx = gable ? a : Math.max(0, a - b), t = 2, pos = [], uv = [];
    const L = [-rx, h, 0], R = [rx, h, 0], fl = [-a, 0, b], fr = [a, 0, b], bl = [-a, 0, -b], br = [a, 0, -b];
    const tri = (A, B, Cc, alongX) => { for (const p of [A, B, Cc]) { pos.push(...p); uv.push(alongX ? p[2] / t : p[0] / t, alongX ? p[0] / t : p[2] / t + p[1] / t); } };
    tri(fl, fr, R); tri(fl, R, L); tri(br, bl, L); tri(br, L, R); tri(bl, fl, L, true); tri(fr, br, R, true);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
  });
}
function roofMesh(w, d, h, x, y, z, m = X.tuiles(), gable = false) { const o = new T.Mesh(roofGeo(w, d, h, gable), m); o.position.set(x, y, z); return o; }
function chimney(g, x, y, z, hc, wall) { g.add(tbox(0.7, hc, 0.55, X.enduit(shade(wall, -0.06)), x, y, z, 3), box(0.9, 0.1, 0.75, '#8e4a2e', x, y + hc, z), box(0.22, 0.25, 0.22, '#9c5233', x - 0.15, y + hc + 0.1, z)); }

// ---------- Store banne rayé ----------
function store(w, cols, x, y, z, ry = 0) {
  const L = 1.5, a = 0.38, m = tmat(ctex('store' + cols, 64, 32, (g, cw, ch) => { for (let i = 0; i < 8; i++) { g.fillStyle = cols[i % 2]; g.fillRect((i * cw) / 8, 0, cw / 8 + 1, ch); } const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, 'rgba(0,0,0,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0.05)'); g.fillStyle = gr; g.fillRect(0, 0, cw, ch); }), { side: T.DoubleSide });
  const sx = (gg) => { const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * w) / 2); return gg; };
  const top = cache(GEOS, `store${w}`, () => sx(new T.PlaneGeometry(w, L).rotateX(-H).rotateX(a).translate(0, (-L / 2) * Math.sin(a), (L / 2) * Math.cos(a))));
  const val = cache(GEOS, `storev${w}`, () => sx(new T.PlaneGeometry(w, 0.25).translate(0, -L * Math.sin(a) - 0.125, L * Math.cos(a))));
  return at(group(new T.Mesh(top, m), new T.Mesh(val, m)), x, y, z, ry);
}

// ---------- Mobilier urbain ----------
function reverbere(x, z, face = 1) {
  const c = '#2b3330', gl = { emissive: '#ffd58a', emissiveIntensity: 0.5 };
  return at(group(cyl(0.13, 0.17, 0.6, c, 0, 0, 0, 8), cyl(0.06, 0.08, 4.4, c, 0, 0.5, 0, 8), box(0.05, 0.05, 0.95, c, 0, 4.75, 0.45), cyl(0.2, 0.12, 0.42, '#fff4d6', 0, 4.3, 0.9, 6, gl), cone(0.3, 0.3, c, 0, 4.72, 0.9, 6)), x, 0, z, face > 0 ? 0 : Math.PI);
}
function lanterne(x, y, z, ry = 0) { const c = '#22282a'; return at(group(box(0.05, 0.05, 0.5, c, 0, 0, 0.25), cyl(0.15, 0.1, 0.35, '#fff4d6', 0, -0.4, 0.5, 6, { emissive: '#ffd58a', emissiveIntensity: 0.5 }), cone(0.22, 0.2, c, 0, -0.05, 0.5, 6)), x, y, z, ry); }
function banc(x, z, ry = 0, y = 0.15) { const b = '#8a5a35', f = '#2b3330'; return at(group(box(1.8, 0.06, 0.45, b, 0, 0.42, 0), box(1.8, 0.35, 0.05, b, 0, 0.55, -0.22), box(0.08, 0.45, 0.5, f, -0.75, 0, 0), box(0.08, 0.45, 0.5, f, 0.75, 0, 0)), x, y, z, ry); }
function poubelle(x, z, y = 0.15) { return group(cyl(0.28, 0.25, 0.9, '#3c5a3a', x, y, z, 10), cyl(0.3, 0.3, 0.06, '#2b3330', x, y + 0.9, z, 10)); }
function panneau(kind, x, z, ry = 0, y = 0, hp = 2.3) { return at(group(cyl(0.035, 0.035, hp, '#9aa0a6', 0, 0, 0, 6), vplane(0.7, 0.7, signMat(kind), 0, hp - 0.5, 0.045)), x, y, z, ry); }
function potelets(g, pts) { put(g, inst(G.poteau(), cmat('#3a3f3c'), pts.map(([x, z, y]) => ({ x, y: y ?? 0.15, z })))); }

// ---------- Rues : chaussée, marquages, trottoirs ----------
function lignes(g, list) { put(g, inst(G.ligne(), cmat('#f2f2f2'), list.map(([x, z, lx, lz]) => ({ x, y: 0.03, z, s: [lx, 1, lz] })))); }
function roadX(g, z, w = 7, len = 160, o = {}) {
  if (o.color) g.add(tplane(len, w, X.sol(o.color, o.color === '#5a5d62' ? 'gravier' : 'terre'), 0, 0.02, z, 4));
  else g.add(tplane(len, w, X.bitume(), 0, 0.02, z, 8));
  const L = [];
  if (o.lines !== false && !o.color) for (let x = -len / 2; x < len / 2; x += 6) L.push([x, z, 3, 0.15]);
  if (o.rives) for (const s of [-1, 1]) L.push([0, z + s * (w / 2 - 0.35), len, 0.12]);
  lignes(g, L);
  if (o.walk) { trottoir(g, -len / 2, len / 2, z - w / 2 - o.walk, z - w / 2, z - w / 2); trottoir(g, -len / 2, len / 2, z + w / 2, z + w / 2 + o.walk, z + w / 2); }
}
// trottoir pavé de z0 à z1, bordure de pierre côté chaussée (zk)
function trottoir(g, xa, xb, z0, z1, zk) {
  const len = xb - xa, cx = (xa + xb) / 2, wd = z1 - z0, cz = (z0 + z1) / 2;
  g.add(tbox(len, 0.15, wd, X.dalles(), cx, 0, cz, 2));
  if (zk != null) g.add(tbox(len, 0.17, 0.24, X.pierre(), cx, 0, zk + (cz > zk ? 0.12 : -0.12), 2));
}
// trottoir avec places de stationnement (voitures garées hors des voies des secours)
function trottoirP(g, xa, xb, zr, zw, bayList = [], fill = 0.75) {
  const s = Math.sign(zw - zr), bd = 2.1, zb = zr + s * bd, L = [];
  trottoir(g, xa, xb, Math.min(zb, zw), Math.max(zb, zw), null);
  const ends = [xa, ...bayList.flat(), xb];
  for (let i = 0; i < ends.length - 1; i++) {
    const a = ends[i], b = ends[i + 1]; if (b - a < 0.05) continue;
    if (i % 2 === 0) { trottoir(g, a, b, Math.min(zr, zb), Math.max(zr, zb), zr); continue; }
    g.add(tplane(b - a, bd, X.bitume(), (a + b) / 2, 0.021, zr + (s * bd) / 2, 8));
    g.add(tbox(b - a, 0.17, 0.24, X.pierre(), (a + b) / 2, 0, zb - s * 0.12, 2));
    const n = Math.max(1, Math.floor((b - a) / 5.2)), sl = (b - a) / n;
    for (let k = 0; k <= n; k++) L.push([a + k * sl, zr + (s * bd) / 2, 0.12, bd]);
    for (let k = 0; k < n; k++) if (Math.random() < fill) g.add(at(civilCar(), a + (k + 0.5) * sl, 0, zr + (s * bd) / 2 + s * 0.05, pick([H, -H])));
  }
  lignes(g, L);
}
function pitTree(g, x, z, h, y = 0.15) { g.add(tplane(1.3, 1.3, X.grille(), x, y + 0.005, z, 1.3)); const t = tree(h, x, z); t.position.y = y; g.add(t); }
function zebra(g, x, z0, z1) { const L = []; for (let z = z0 + 0.5; z < z1 - 0.3; z += 1) L.push([x, z, 3, 0.5]); lignes(g, L); }

// ---------- Bâtiment de ville : volume enduit + façade peinte + corniche + toit de tuiles + cheminées ----------
// base au sol, façade vers +z (ry = π pour l'autre côté de la rue)
function batiment(w, floors, d, o = {}) {
  const g = new T.Group(), h = floors * 3, wall = o.wall || MURS[0], shut = o.shut || VOLETS[0];
  g.add(tbox(w, h, d, X.enduit(wall), 0, 0, 0, 3));
  g.add(vplane(w, h, facade(w, floors, { wall, shut, gf: o.gf || 'door', sign: o.sign, signCol: o.signCol, doors: o.doors ?? (o.gf === 'shop' ? [0] : [bays(w)[0] + 1.5]), gc: o.gc, doorCol: o.doorCol }), 0, 0, d / 2 + 0.02));
  if (o.sides) { const sm = facade(d, floors, { wall, shut, gf: 'win' }); g.add(vplane(d, h, sm, -w / 2 - 0.02, 0, 0, -H), vplane(d, h, sm, w / 2 + 0.02, 0, 0, H)); }
  g.add(tbox(w + 0.3, 0.22, d + 0.3, X.enduit(shade(wall, 0.12)), 0, h - 0.02, 0, 3));
  const rh = o.rh ?? Math.min(2.4, Math.min(w, d) * 0.24);
  g.add(roofMesh(w + 0.7, d + 0.7, rh, 0, h + 0.2, 0));
  chimney(g, -w * 0.22, h, -d * 0.15, rh + 1, wall); if (w > 12) chimney(g, w * 0.25, h, d * 0.05, rh + 0.8, wall);
  if (o.store) g.add(store(w - 2.5, o.store, 0, 2.58, d / 2 + 0.03));
  return g;
}
const villa = (w, d, o = {}) => batiment(w, o.floors || 1, d, { wall: o.wall || pick(MURS), shut: pick(VOLETS), gf: 'door', sides: true, rh: 2.2, doorCol: pick(['#5b3a26', '#4a5b3a', '#5b6f86', '#7a3b2b']) });

// ---------- Végétation ----------
function cypres(x, z, h = 8) { return group(cyl(0.15, 0.2, 0.8, '#5a4030', x, 0, z, 6), cone(h * 0.1, h, '#2f4a2c', x, 0.4, z, 8)); }
function olivier(x, z, s = 1) { return group(cyl(0.16 * s, 0.26 * s, 1.5 * s, '#6b5a48', x, 0, z, 6), ball(1.1 * s, '#7d8b5a', x, 2.0 * s, z), ball(0.8 * s, '#8a9866', x + 0.7 * s, 1.8 * s, z + 0.3 * s), ball(0.75 * s, '#6f7f50', x - 0.6 * s, 1.9 * s, z - 0.4 * s)); }
function palmier(x, z, h = 7) {
  const g = new T.Group(), lean = rnd(-0.12, 0.12), tr = cyl(0.17, 0.28, h, '#8a7256', 0, 0, 0, 7); tr.rotation.z = lean; g.add(tr);
  const top = new T.Group(); top.position.set(-Math.sin(lean) * h / 2, h / 2 + Math.cos(lean) * h / 2, 0); g.add(top);
  for (let i = 0; i < 8; i++) { const p = new T.Group(); p.rotation.y = (i / 8) * 6.28 + rnd(-0.2, 0.2); const lf = box(0.5, 0.04, 2.8, pick(['#4f7a35', '#5a8a3c', '#476f30']), 0, 0, 1.3); lf.rotation.x = 0.45 + rnd(-0.1, 0.2); p.add(lf); top.add(p); }
  top.add(ball(0.25, '#6b4a2a', 0, -0.15, 0));
  return at(g, x, 0, z);
}
function foretLointaine(g, pts) {
  put(g, inst(G.tronc(), cmat('#5a4030'), pts.map((p) => ({ x: p.x, y: p.y || 0, z: p.z, s: [1, p.h * 0.3, 1] }))));
  put(g, inst(G.sapin(), W8(), pts.map((p) => ({ x: p.x, y: (p.y || 0) + p.h * 0.22, z: p.z, s: [p.h * 0.26, p.h * 0.8, p.h * 0.26], ry: p.h, c: pick(['#2f5b36', '#386b40', '#2a4f30', '#3f6b3a']) }))));
}
function rochers(g, pts) { put(g, inst(G.roche(), W8(), pts.map((p) => ({ ...p, c: p.c || pick(['#8c8478', '#7d766b', '#948c7f', '#a39a8c']) })))); }
function buissons(g, pts, cols = ['#4f7d3a', '#5a8a3f', '#467536', '#6b8a45']) { put(g, inst(G.buisson(), W8(), pts.map((p) => ({ ...p, c: p.c || pick(cols) })))); }
function touffes(g, pts, cols = ['#5f8a3f', '#7a9a4a', '#8fa35a', '#a9a060']) { put(g, inst(G.touffe(), W8(), pts.map((p) => ({ ...p, c: p.c || pick(cols) })))); }
function collines(g, n, rmin, rmax, ok = () => true, cols = ['#6f8a52', '#7d9158', '#8a9a6a', '#6a7f4f']) {
  const L = []; for (let i = 0; i < n * 3 && L.length < n; i++) { const a = rnd(0, 6.28), d = rnd(rmin, rmax), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!ok(x, z)) continue; const r = rnd(25, 50); L.push({ x, z, s: [r, rnd(8, 22), r * rnd(0.6, 1)], ry: rnd(0, 6), c: pick(cols) }); }
  put(g, inst(G.mont(3), W8(), L));
}
// points au hasard dans un rectangle, hors zones interdites
function scatter(n, x0, x1, z0, z1, ok, f) { const L = []; for (let i = 0; i < n * 4 && L.length < n; i++) { const x = rnd(x0, x1), z = rnd(z0, z1); if (ok(x, z)) L.push(f(x, z)); } return L; }

// ---------- Mobilier intérieur (inchangé) ----------
function sofa(x, z, ry = 0, col = '#6b4c9a') { return at(group(box(2, 0.45, 0.9, col, 0, 0, 0), box(2, 0.5, 0.25, col, 0, 0.45, -0.33), box(0.25, 0.3, 0.9, col, -0.9, 0.45, 0), box(0.25, 0.3, 0.9, col, 0.9, 0.45, 0)), x, 0, z, ry); }
function table(x, z, w = 1.4, d = 0.9) { return group(box(w, 0.06, d, C.bois, x, 0.74, z), box(0.08, 0.74, 0.08, C.bois, x - w / 2 + 0.1, 0, z - d / 2 + 0.1), box(0.08, 0.74, 0.08, C.bois, x + w / 2 - 0.1, 0, z + d / 2 - 0.1), box(0.08, 0.74, 0.08, C.bois, x - w / 2 + 0.1, 0, z + d / 2 - 0.1), box(0.08, 0.74, 0.08, C.bois, x + w / 2 - 0.1, 0, z - d / 2 + 0.1)); }
function bed(x, z, ry = 0) { return at(group(box(1.6, 0.5, 2.1, '#f0f0f0', 0, 0, 0), box(1.62, 0.12, 1.4, '#5a7dbf', 0, 0.5, 0.3), box(1.6, 0.9, 0.1, C.bois, 0, 0, -1.05)), x, 0, z, ry); }
function kitchen(x, z, len = 3, ry = 0) { return at(group(box(len, 0.9, 0.65, '#f2f2f2', 0, 0, 0), box(len, 0.05, 0.67, '#3a3d42', 0, 0.9, 0), box(0.7, 0.05, 0.5, '#1b1c1f', len / 2 - 0.6, 0.95, 0), box(len, 0.7, 0.35, '#f2f2f2', 0, 1.7, -0.15)), x, 0, z, ry); }
function shelf(x, z, len = 4, ry = 0) { const g = group(box(len, 1.8, 0.6, '#d9d9d9', 0, 0, 0)); for (let y = 0.35; y < 1.8; y += 0.45) for (let i = -len / 2 + 0.3; i < len / 2; i += 0.45) g.add(box(0.35, 0.3, 0.4, pick(['#d8232a', '#2f7dd1', '#f2c230', '#3aa05a', '#f4f4f4', '#e8a33a']), i, y, 0.05)); return at(g, x, 0, z, ry); }
function room(w, d, y = 0, floorCol = '#c9a27a', wallCol = C.mur, o = {}) {
  const g = new T.Group(); g.position.y = y;
  g.add(box(w, 0.2, d, floorCol, 0, -0.2, 0));
  g.add(box(w, 2.8, 0.2, wallCol, 0, 0, -d / 2), box(0.2, 2.8, d, wallCol, -w / 2, 0, 0), box(0.2, 2.8, d, wallCol, w / 2, 0, 0));
  if (o.front !== false) g.add(box(w, 0.6, 0.2, wallCol, 0, 0, d / 2));
  return g;
}

// ---------- Immeuble au bord d'une rue ----------
// flat : 'etage' (appartement du 1er étage vu en coupe), 'rdc' (rez-de-chaussée), 'hall' (hall + ascenseur), null (façade fermée)
export function immeuble(o = {}) {
  const g = new T.Group(), floors = o.floors || 4, W = 20, D = 10, z0 = -3;
  const cutY = o.flat === 'etage' ? 3 : 0, cut = !!o.flat, Hh = floors * 3, fz = z0 + D / 2;
  const wall = '#e4c590', shut = '#6f8fa6', en = X.enduit(wall);
  if (!cut) g.add(tbox(W, Hh, D, en, 0, 0, z0, 3));
  else { if (cutY > 0) g.add(tbox(W, cutY, D, en, 0, 0, z0, 3)); g.add(tbox(11, Hh - cutY, D, en, 4.5, cutY, z0, 3)); }
  if (cut) {
    const cx = -5.5; // l'appartement ouvert (moitié gauche)
    const r = room(9, D - 0.4, cutY + 0.2, o.floor || '#c9a27a', '#efe6d6'); r.position.set(cx, cutY + 0.2, z0 + 0.2); g.add(r);
    const furn = group(sofa(-8, -5.6), table(-4.5, -3.2), kitchen(-2.8, -6.4, 2.6), box(1, 1.3, 0.4, '#3a3d42', -9.2, 0, -3.5), box(0.15, 2.8, 3.5, '#efe6d6', -1.4, 0, -4.9));
    furn.position.y = cutY + 0.2; g.add(furn);
    const lamp1 = new T.PointLight('#fff1d6', 2.2, 14, 1.2); lamp1.position.set(cx, cutY + 3.5, z0 + 1); g.add(lamp1);
  }
  // façade peinte (une seule texture, découpée autour de l'appartement ouvert), côtés, corniche et toit de tuiles
  const fac = facade(W, floors, { wall, shut, gf: 'win', doors: [3], door3d: true, cols: [-8.5, -5.5, -2.5, 0.5, 3.5], fr: [5.5, 8.5], g0: [-8.5, -5.5, -2.5, 0.5, 6.5, 8.5] });
  const side = facade(D, floors, { wall, shut, gf: 'win', cols: [-2.5, 2.5] });
  if (!cut) g.add(vplane(W, Hh, fac, 0, 0, fz + 0.02), vplane(D, Hh, side, -W / 2 - 0.02, 0, z0, -H));
  else {
    if (cutY > 0) g.add(vplane(W, cutY, fac, 0, 0, fz + 0.02, 0, [0, 1, 0, cutY / Hh]), vplane(D, cutY, side, -W / 2 - 0.02, 0, z0, -H, [0, 1, 0, cutY / Hh]));
    g.add(vplane(11, Hh - cutY, fac, 4.5, cutY, fz + 0.02, 0, [9 / 20, 1, cutY / Hh, 1]));
  }
  g.add(vplane(D, Hh, side, W / 2 + 0.02, 0, z0, H));
  const corn = X.enduit(shade(wall, 0.15));
  if (cut) { g.add(tbox(11.6, 0.3, D + 0.6, corn, 4.5, Hh, z0, 3), roofMesh(11.6, D + 0.6, 2, 4.5, Hh + 0.3, z0)); chimney(g, 7, Hh, z0 - 2, 2.6, wall); }
  else { g.add(tbox(W + 0.6, 0.3, D + 0.6, corn, 0, Hh, z0, 3), roofMesh(W + 0.6, D + 0.6, 2.4, 0, Hh + 0.3, z0)); chimney(g, -4, Hh, z0 - 2, 2.8, wall); chimney(g, 6, Hh, z0 + 1.5, 2.4, wall); }
  g.add(cyl(0.03, 0.03, 2.4, '#8a8f98', 2, Hh + 2, z0 - 1, 5), box(1.2, 0.03, 0.03, '#8a8f98', 2, Hh + 4, z0 - 1)); // antenne
  // porte d'entrée : encadrement de pierre, porte vitrée, imposte, auvent
  g.add(tbox(2.6, 2.6, 0.14, X.pierre(), 3, 0, fz + 0.02, 2));
  g.add(box(2, 2.4, 0.15, '#34443a', 3, 0, fz + 0.05));
  g.add(box(0.7, 1.5, 0.02, '#2a3a48', 2.55, 0.6, fz + 0.14), box(0.7, 1.5, 0.02, '#2a3a48', 3.45, 0.6, fz + 0.14));
  g.add(box(3, 0.1, 1.5, '#aeb6bd', 3, 2.6, fz + 0.75), box(0.3, 0.2, 0.08, '#1f4fa8', 4.5, 2.1, fz + 0.03), box(0.2, 0.3, 0.05, '#c0c4c9', 4.5, 1.3, fz + 0.03));
  // balcons : dalle + garde-corps en fer forgé
  for (let f = 1; f < floors; f++) for (const x of [5.5, 8.5]) {
    g.add(box(2.2, 0.12, 1, '#d9d2c4', x, f * 3, fz + 0.5));
    g.add(vplane(2.2, 0.9, X.rail(), x, f * 3 + 0.12, fz + 1), vplane(1, 0.9, X.rail(), x - 1.1, f * 3 + 0.12, fz + 0.5, H), vplane(1, 0.9, X.rail(), x + 1.1, f * 3 + 0.12, fz + 0.5, H));
    if (f < 3) g.add(box(0.45, 0.3, 0.2, '#b0552f', x - 0.7, f * 3 + 0.12, fz + 0.8), ball(0.25, '#4f7d3a', x - 0.7, f * 3 + 0.6, fz + 0.8));
  }
  // rue : chaussée marquée, trottoirs pavés, passage piéton, places de stationnement en face
  roadX(g, 9.5, 7, 160, { rives: true });
  trottoir(g, -80, 80, 2, 6.5, 6.5);
  trottoirP(g, -80, 80, 13, 17, [[-62, -44], [20, 56]]);
  zebra(g, -34, 6, 13);
  g.add(panneau('pieton', -36.3, 5.6, 0, 0.15), panneau('pieton', -31.7, 16.5, Math.PI, 0.15));
  for (const x of [-52, -30, 22, 44]) g.add(reverbere(x, 4.8, 1));
  for (const x of [-22, 10, 38]) g.add(reverbere(x, 16.4, -1));
  for (const x of [-70, -26, 62, 70]) pitTree(g, x, 16.1, rnd(4.5, 6));
  for (const x of [-70, -60, 58, 68]) pitTree(g, x, 4.2, rnd(4.5, 6));
  g.add(banc(-44, 2.7), poubelle(-41, 2.6), banc(64, 16.5, Math.PI), poubelle(-24, 2.6));
  potelets(g, [...Array(14)].map((_, i) => [-58 + i * 2.5, 6.2]).concat([...Array(12)].map((_, i) => [26 + i * 2.5, 6.2])));
  // immeubles voisins et en face (ceux d'en face se cachent quand la caméra passe derrière)
  const R = srand(hash('immeuble'));
  for (const [x, w, f] of [[-24, 12, 5], [24, 12, 3], [-40, 14, 4], [40, 14, 5], [-56, 16, 3], [56, 16, 4]]) {
    const shop = R() < 0.6; g.add(at(batiment(w, f, 10, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: shop ? 'shop' : 'door', sign: rp(R, ENSEIGNES), signCol: rp(R, ENS_COL), store: shop && R() < 0.7 ? rp(R, STORES) : null, gc: R() < 0.4 }), x, 0, z0));
  }
  const across = new T.Group(); g.add(across); g.userData.occ = [{ o: across, side: 1, at: 14 }];
  for (const [x, w, f] of [[-20, 16, 4], [0, 18, 5], [20, 16, 3], [38, 18, 4], [-60, 16, 4], [57, 16, 3]]) {
    across.add(at(batiment(w, f, 8, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: 'shop', sign: rp(R, ENSEIGNES), signCol: rp(R, ENS_COL), store: R() < 0.6 ? rp(R, STORES) : null }), x, 0, 21, Math.PI));
  }
  // ligne d'immeubles à l'arrière-plan
  for (const [x, w, f] of [[-30, 20, 6], [0, 22, 7], [28, 18, 5]]) g.add(at(batiment(w, f, 12, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: 'door' }), x, 0, -22));
  if (o.hall) { // ascenseur coincé entre deux étages, visible dans la cage
    g.add(box(2.4, floors * 3 - 0.2, 2.4, '#8a8f98', -5, 0, z0 - 2.5));
    g.add(box(2, 2.2, 2, '#c0c4c9', -5, 1.6, z0 - 2.5));
  }
  const inY = cutY + 0.2;
  return {
    root: g, road: { z: 9.5, x0: -80 },
    park: [[-7, 8, H], [5, 8, H], [17, 8, H], [-19, 8, H], [29, 8, H], [-7, 11.3, H], [5, 11.3, H], [17, 11.3, H], [-19, 11.3, H], [29, 11.3, H]],
    spots: { seat: [-8, inY, -5.45], kitchen: [-2.8, inY, -5.6], table: [-4.5, inY, -2.4], door: [3, 0, z0 + D / 2 + 1], victim: [-5.5, inY, z0 + 1.5], room: [-5.5, inY, z0 + 0.6], win: [-5.5, (o.fireFloor || 2) * 3 + 1.5, z0 + D / 2], front: [-5.5, 0, z0 + D / 2 + 3], street: [0, 0, 4.5], cordon: [[-16, 4], [16, 4], [16, 14.5], [-16, 14.5]] },
    inside: cut ? { door: [3, 0, z0 + D / 2 + 0.6], enter: [-1.5, inY, z0 + 3.2], y: inY } : null,
    focus: cut ? [-5, cutY + 1.2, -2] : [0, 3, 2], cam: cut ? [2, cutY + 12, 11] : [14, 12, 24],
  };
}

// ---------- Maison avec jardin ----------
// cut : maison vue en coupe (sans toit, mur de devant bas) ; garage, piscine, chantier, toit abîmé
export function maison(o = {}) {
  const g = new T.Group(), W = 11, D = 8, z0 = -3, cut = o.cut !== false, fz = z0 + D / 2;
  const wall = '#ecd9b6', shut = '#7c9f96', en = X.enduit(wall);
  g.add(tplane(70, 34, X.sol('#86ab57', 'herbe'), 0, 0.015, -4, 4));
  if (cut) {
    const r = room(W, D, 0.2, o.floor || '#c9a27a', C.mur); r.position.set(0, 0.2, z0); g.add(r);
    const l = new T.PointLight('#fff1d6', 1.6, 16, 1.2); l.position.set(0, 3, z0); g.add(l);
    g.add(box(0.15, 2.8, D / 2, '#efe6d6', 1.2, 0.2, z0 - D / 4)); // cloison
    g.add(sofa(-3, z0 - 2.6), table(-2.8, z0 + 0.6), kitchen(3.6, z0 - 3.5, 3), bed(3.6, z0 + 0.4, 0), table(3.8, z0 - 1.4, 1, 0.7));
    g.add(box(1, 1.4, 0.4, '#3a3d42', -5, 0.2, z0 - 3.5)); // meuble tv
    g.add(tplane(W, 2.4, X.dalles(), 0, 0.02, fz + 1.2, 2)); // terrasse dallée devant
  } else {
    g.add(tbox(W, 3, D, en, 0, 0, z0, 3));
    g.add(vplane(W, 3, facade(W, 1, { wall, shut, gf: 'win', shut0: true, doors: [-2], door3d: true, g0: [-4.2, 0.9, 3.7] }), 0, 0, fz + 0.02));
    const sm = facade(D, 1, { wall, shut, gf: 'win', shut0: true, g0: [-1.8, 1.8] });
    g.add(vplane(D, 3, sm, -W / 2 - 0.02, 0, z0, -H), vplane(D, 3, sm, W / 2 + 0.02, 0, z0, H), vplane(W, 3, facade(W, 1, { wall, shut, gf: 'win', shut0: true, g0: [-3, 0, 3] }), 0, 0, z0 - D / 2 - 0.02, Math.PI));
    g.add(tbox(1.6, 2.5, 0.12, X.pierre(), -2, 0, fz + 0.02, 2), box(1.2, 2.2, 0.1, '#5a3b22', -2, 0, fz + 0.06), tbox(1.8, 0.15, 0.7, X.pierre(), -2, 0, fz + 0.35, 2)); // porte + seuil
    const roof = roofMesh(W + 1.2, D + 1.2, 2.6, 0, 3, z0); g.add(roof); g.userData.roof = roof;
    g.add(tbox(0.8, 1.6, 0.8, en, 3, 4, z0 - 1, 3), box(1, 0.1, 1, '#8e4a2e', 3, 5.6, z0 - 1)); // cheminée
    if (o.toitAbime) { roof.rotation.z = 0.08; for (let i = 0; i < 8; i++) g.add(at(box(0.8, 0.05, 0.5, '#b5582f', 0, 0, 0), rnd(-8, 8), 0.05, rnd(2, 8), rnd(0, 3))); }
  }
  if (o.garage) {
    g.add(tbox(5, 2.8, 6, X.enduit(shade(wall, -0.05)), 9, 0, z0 + 1, 3), roofMesh(5.6, 6.6, 1, 9, 2.8, z0 + 1));
    const gd = tmat(ctex('portegarage', 64, 64, (c, w, h) => { c.fillStyle = '#d4d7da'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 8; y < h; y += 8) c.fillRect(0, y, w, 2); }, false));
    g.add(vplane(3.5, 2.2, gd, 9, 0, z0 + 4.03));
  }
  if (o.piscine) {
    g.add(tbox(8, 0.2, 4, X.pierre(), -14, 0, z0 - 1, 2), plane(7.2, 3.2, '#3fb4e0', -14, 0.22, z0 - 1, { transparent: true, opacity: 0.85 }));
    g.add(box(0.05, 1, 0.05, '#d9dde2', -11, 0.2, z0 + 0.6), box(0.05, 1, 0.05, '#d9dde2', -11.5, 0.2, z0 + 0.6));
    for (const x of [-16.5, -13]) g.add(box(0.7, 0.35, 1.9, '#f4f4f4', x, 0, z0 - 4.6), box(0.7, 0.5, 0.1, '#f4f4f4', x, 0.3, z0 - 5.5));
  }
  if (o.chantier) { for (let x = -5; x <= 5; x += 2.5) g.add(box(0.1, 6, 0.1, '#c0c4c9', x, 0, z0 + D / 2 + 1)); g.add(box(11, 0.1, 1, C.bois, 0, 3, z0 + D / 2 + 1), box(11, 0.06, 0.06, '#c0c4c9', 0, 1.5, z0 + D / 2 + 1.45), box(11, 0.06, 0.06, '#c0c4c9', 0, 4.5, z0 + D / 2 + 1.45)); }
  // clôture : muret enduit + grille en fer forgé, portail ouvert sur l'allée
  for (const [a, b] of [[-15, -3.6], [-0.4, 15]]) { const len = b - a, cx = (a + b) / 2; g.add(tbox(len, 0.7, 0.25, en, cx, 0, 7.5, 3), tbox(len, 0.06, 0.32, X.pierre(), cx, 0.7, 7.5, 2), vplane(len, 0.6, X.rail(), cx, 0.76, 7.5, 0, [0, len / 2.2, 0, 1])); }
  for (const x of [-3.8, -0.2]) g.add(tbox(0.45, 1.4, 0.45, en, x, 0, 7.5, 3), box(0.55, 0.08, 0.55, '#b5582f', x, 1.4, 7.5));
  const gate = new T.Group(); gate.position.set(-3.5, 0, 7.5); gate.rotation.y = 1.2; gate.add(vplane(1.5, 1.1, X.rail(), 0.75, 0.1, 0)); g.add(gate);
  g.add(box(0.35, 0.3, 0.2, '#e8d9a8', -0.2, 1.0, 7.8)); // boîte aux lettres
  g.add(tplane(3, 10, X.sol('#b8b0a0', 'gravier'), -2, 0.025, 3, 3));
  g.add(tbox(1, 1.6, 22.5, X.haie(), -21, 0, -3.75, 2), tbox(1, 1.6, 22.5, X.haie(), 21, 0, -3.75, 2));
  for (const [x, z] of [[-17, 3], [-16, -8], [13, -8], [15, 3], [-9, -10]]) g.add(tree(rnd(4, 6), x, z));
  for (const [x, z] of [[-19.5, 5], [19.5, 5], [-19.5, -12], [19.5, -12]]) g.add(cypres(x, z, rnd(7, 9)));
  g.add(olivier(8, -12, 1));
  g.add(table(17, -2.5, 1.2, 0.8), parasol(17, -2.5));
  buissons(g, [...Array(14)].map((_, i) => ({ x: i < 7 ? -14 + i * 1.4 : 1.5 + (i - 7) * 1.8, z: 6.7, s: [0.45, 0.4, 0.45], c: pick(['#8a6bb8', '#4f7d3a', '#5a8a3f', '#9a7bc8']) })));
  // rue
  roadX(g, 12, 7, 160, { lines: true, rives: true }); trottoir(g, -80, 80, 7.5, 9.5, 9.5);
  trottoir(g, -80, 80, 15.5, 17.6, 15.5);
  for (const x of [-24, 22]) g.add(reverbere(x, 8.1, 1));
  g.add(panneau('v30', -40, 8.6, H, 0.15));
  for (const [x, z] of [[-30, -4], [30, -4]]) g.add(at(villa(10, 8), x, 0, z));
  for (const [x, z] of [[-52, -6], [52, -5]]) g.add(at(villa(9, 7), x, 0, z));
  // maisons d'en face (cachées quand la caméra est de ce côté)
  const across = new T.Group(); g.add(across); g.userData.occ = [{ o: across, side: 1, at: 19 }];
  for (const x of [-10, 14, 38, -56]) { across.add(at(villa(10, 8), x, 0, 27, Math.PI), tbox(14, 1.4, 0.8, X.haie(), x, 0, 18.6, 2)); across.add(at(civilCar(), x + 4.5, 0, 21.5, 0)); }
  return {
    root: g, road: { z: 12, x0: -80 },
    park: [[-3, 10.6, H], [9, 10.6, H], [21, 10.6, H], [-15, 10.6, H], [-27, 10.6, H], [-3, 13.6, H], [9, 13.6, H], [21, 13.6, H], [-15, 13.6, H], [33, 13.6, H]],
    spots: { seat: [-3, 0.2, z0 - 2.45], kitchen: [3.6, 0.2, z0 - 2.6], table: [-2.8, 0.2, z0 + 1.4], bed: [3.6, 0.72, z0 + 0.6], door: [-2, 0, z0 + D / 2 + 1], victim: [-1.5, 0.2, z0 + 1.2], room: [-1, 0.2, z0], win: [0, 1.5, z0 + D / 2], front: [-2, 0, 4], garden: [-10, 0, 3], garage: [9, 0, z0 + 4.5], roof: [2, 5, z0], piscine: [-14, 0, z0 - 1], street: [-2, 0, 8.5], cordon: [[-12, 8], [8, 8], [8, 15.5], [-12, 15.5]] },
    inside: cut ? { door: [-2, 0, z0 + D / 2 + 0.6], enter: [-2, 0.2, z0 + D / 2 - 0.8], y: 0.2 } : null,
    focus: cut ? [0, 1, z0] : [0, 2.5, z0], cam: [12, 13, 22],
  };
}

// ---------- Rue commerçante en ville ----------
export function rue(o = {}) {
  const g = new T.Group();
  roadX(g, 0, 7, 160, { rives: true });
  trottoir(g, -80, 80, 3.5, 7.5, 3.5);
  // côté sud : places de stationnement entre les arbres (hors zone d'action)
  trottoirP(g, -80, 80, -3.5, -7.5, [[-57, -42.7], [-41.3, -27], [23, 37.3], [38.7, 53]]);
  for (const x of [-42, 38]) g.add(tbox(1.4, 0.15, 2.1, X.dalles(), x, 0, -4.55, 2));
  zebra(g, -18, -3.5, 3.5); g.add(panneau('pieton', -20.6, 4.0, 0, 0.15), panneau('pieton', -15.4, -6.9, Math.PI, 0.15));
  g.userData.occ = [];
  const R = srand(hash('rue'));
  for (const side of [-1, 1]) {
    const row = new T.Group(); g.add(row); g.userData.occ.push({ o: row, side, at: 9 });
    for (let x = -56; x <= 56; x += 14) {
      if (side === 1 && (x === -42 || x === -28)) continue; // petite place (l'hélico peut s'y poser)
      const f = 3 + Math.floor(R() * 3), z = side * 12;
      row.add(at(batiment(13.6, f, 9, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: 'shop', sign: rp(R, ENSEIGNES), signCol: rp(R, ENS_COL), gc: R() < 0.4, store: R() < 0.65 ? rp(R, STORES) : null }), x, 0, z, side > 0 ? Math.PI : 0));
    }
    if (side === -1) { for (const x of [-34, -18, -2, 14, 30, 46]) row.add(lanterne(x + 3, 4.3, -7.5, 0)); row.add(box(0.12, 0.9, 0.9, '#2e9d4a', -5.5, 3.3, -6.9, { emissive: '#2e9d4a', emissiveIntensity: 0.6 })); }
    else { // placette : dallage, platanes, bancs, fontaine, chapelle au fond
      row.add(tplane(28, 12, X.dalles(), -35, 0.03, 13.5, 2));
      for (const [x, z] of [[-46, 9.5], [-24, 9.5], [-46, 18], [-24, 18]]) { const t = tree(8, x, z); row.add(t); row.add(banc(x + 1.5, z, Math.PI, 0)); }
      row.add(cyl(1.2, 1.3, 0.6, '#cfc7b6', -46, 0, 14, 12), cyl(0.15, 0.2, 1.6, '#cfc7b6', -46, 0.6, 14, 8), cyl(0.5, 0.3, 0.2, '#cfc7b6', -46, 2.2, 14, 10), plane(2.2, 2.2, '#5a9fc0', -46, 0.58, 14, { transparent: true, opacity: 0.8 }));
      const ch = batiment(12, 3, 10, { wall: '#efe3cc', shut: '#8a7a6a', gf: 'door', doors: [0], rh: 3 }); row.add(at(ch, -35, 0, 25, Math.PI));
      row.add(tbox(2.6, 6, 2.6, X.enduit('#efe3cc'), -31, 9, 21.5, 3), roofMesh(3.2, 3.2, 1.8, -31, 15, 21.5));
    }
  }
  for (let x = -50; x <= 50; x += 16) pitTree(g, x + 8, -5.5, 4);
  for (const x of [-58, -40, -24, 24, 40, 58]) g.add(reverbere(x, 3.9, -1));
  potelets(g, [...Array(15)].map((_, i) => [-60 + i * 2.4, 3.75]).concat([...Array(15)].map((_, i) => [26 + i * 2.4, 3.75])));
  g.add(poubelle(28, 7.1), poubelle(-60, 7.1), poubelle(-22, -7.0), poubelle(18, -7.0), banc(34, 7.0, Math.PI), banc(-24, -7.0, 0));
  for (const [i, c] of ['#3a7a3a', '#d9b43a', '#2f6db0'].entries()) g.add(box(1.3, 1.7, 1.3, c, 60 + i * 1.5, 0.15, 6.3));
  if (o.terrasse) for (let i = 0; i < 4; i++) { const x = -6 + i * 3; g.add(table(x, 6, 0.8, 0.8), parasol(x, 6)); for (const dx of [-0.7, 0.7]) g.add(box(0.42, 0.45, 0.42, '#7a5a3a', x + dx, 0.15, 6), box(0.42, 0.45, 0.05, '#7a5a3a', x + dx * 1.3, 0.6, 6)); }
  if (o.abribus) { g.add(box(4, 0.1, 1.6, '#c0c4c9', 10, 2.5, 5.5), box(4, 2.4, 0.05, '#9cc7e6', 10, 0, 6.3, { transparent: true, opacity: 0.5 }), box(3, 0.45, 0.4, '#555', 10, 0, 6)); g.add(box(0.08, 2.5, 0.08, '#8a8f98', 8.05, 0, 6.3), box(0.08, 2.5, 0.08, '#8a8f98', 11.95, 0, 6.3), box(0.05, 2, 1.2, '#9cc7e6', 11.97, 0.3, 5.7, { transparent: true, opacity: 0.45 }), vplane(1, 0.4, tmat(plaque('BUS', '#1f5fae')), 10, 2.6, 4.71)); }
  if (o.foule) for (let i = 0; i < (o.foule || 0); i++) g.add(at(new T.Group(), 0, 0, 0)); // foule ajoutée par la mission
  return {
    root: g, road: { z: -1.75, x0: -80 },
    park: [[-5, -1.75, H], [7, -1.75, H], [19, -1.75, H], [-17, -1.75, H], [31, -1.75, H], [-5, 1.75, H], [7, 1.75, H], [19, 1.75, H], [-17, 1.75, H], [-29, 1.75, H]],
    spots: { victim: [2, 0.15, 5], door: [-14, 0.15, 7.2], front: [2, 0.15, 5.5], street: [0, 0, 0], shop: [0, 0, 8], cordon: [[-10, -3.5], [12, -3.5], [12, 7.5], [-10, 7.5]] },
    focus: [2, 1, 3], cam: [14, 12, 20],
  };
}

// l'objet cacherait-il l'action à la caméra ? (pour ne pas planter d'arbre dans le champ de vision)
function hidesCam(F, Cm, x, z, h, r = 4) {
  const dx = Cm[0] - F[0], dz = Cm[2] - F[2], L2 = dx * dx + dz * dz, t = ((x - F[0]) * dx + (z - F[2]) * dz) / L2;
  if (t < -0.05 || t > 1.05) return false;
  return Math.hypot(x - (F[0] + t * dx), z - (F[2] + t * dz)) < r && h > F[1] + t * (Cm[1] - F[1]) - 2;
}

// ---------- Route de campagne ----------
export function route(o = {}) {
  const g = new T.Group(), F = [2, 1, 2], Cm = [16, 11, 20];
  g.add(tplane(160, 60, X.sol('#719a4b', 'herbe'), 0, 0.012, -34, 4), tplane(160, 60, X.sol('#86a957', 'prairie'), 0, 0.012, 34, 4));
  roadX(g, 0, 7, 160, { lines: true, rives: true });
  g.add(tplane(160, 1, X.sol('#9c8f6a', 'gravier'), 0, 0.018, -4, 3), tplane(160, 1, X.sol('#9c8f6a', 'gravier'), 0, 0.018, 4, 3));
  // platanes alignés le long de la route (nord)
  for (let x = -70; x < 70; x += 9) { if (Math.abs(x) > 8) g.add(tree(rnd(6, 8), x + rnd(-1, 1), -8 - rnd(0, 2))); }
  // vignes, mas et cyprès derrière les platanes
  const vig = []; for (let z = -16; z > -38; z -= 2.2) for (let x = -64; x < 30; x += 1.3) vig.push({ x: x + rnd(-0.15, 0.15), z, s: [0.5, rnd(0.45, 0.6), 0.42], c: pick(['#5a7d34', '#6b8a3a', '#4f7030']) });
  buissons(g, vig); g.add(tplane(94, 24, X.champ('labour'), -17, 0.014, -27, 4));
  g.add(at(villa(12, 8, { floors: 2, wall: '#e6cf9c' }), 52, 0, -32)); for (let i = 0; i < 4; i++) g.add(cypres(43 + i * 3.5, -24, rnd(7, 9)));
  for (let i = 0; i < 8; i++) g.add(olivier(38 + (i % 4) * 6, -44 - Math.floor(i / 4) * 6, rnd(0.8, 1.1)));
  // sud
  for (let x = -70; x < 70; x += 14) { const z = 14 + rnd(0, 10), h = rnd(4, 6); if (o.champ && x > -52 && x < 12) continue; if (Math.hypot(x + 42, z - 12.25) < 9 || hidesCam(F, Cm, x, z, h)) continue; g.add(tree(h, x, z, pick(['feuillu', 'pin']))); }
  // balises de bord de route, panneaux, borne
  const bal = []; for (const x of [-75, -50, -25, 25, 50, 75]) for (const z of [-4.4, 4.4]) bal.push({ x, z, s: [0.12, 1.0, 0.12] });
  put(g, inst(G.pieu(), cmat('#f4f4f4'), bal), inst(G.pieu(), cmat('#1b1c1f'), bal.map((b) => ({ ...b, y: 0.7, s: [0.13, 0.15, 0.13] }))));
  g.add(panneau('v80', 30, -4.9, -H), panneau('virage', -34, 4.9, H), group(box(0.45, 0.7, 0.2, '#f4f4f4', 40, 0, 4.6), box(0.46, 0.2, 0.21, '#f2c230', 40, 0.7, 4.6)));
  g.add(at(group(cyl(0.04, 0.04, 2.2, '#9aa0a6', -0.9, 0, 0, 6), cyl(0.04, 0.04, 2.2, '#9aa0a6', 0.9, 0, 0, 6), vplane(2.4, 0.6, tmat(plaque('Saint-Martin  4', '#f4f4f4', '#111', 512, 128, 'bold 60px Arial', true)), 0, 1.5, 0.05)), -62, 0, -4.9, -H));
  // murets de pierres sèches (hors zone d'action et de l'hélico)
  for (const [a, b] of [[-80, -54], [24, 80]]) g.add(tbox(b - a, 0.8, 0.6, X.pierreSeche(), (a + b) / 2, 0, 9.8, 2));
  touffes(g, scatter(160, -78, 78, 4.8, 40, (x, z) => !(x > -26 && x < 18 && z < 13) && Math.hypot(x + 42, z - 12.25) > 8 && !(o.champ && x > -50 && x < 10 && z > 10), (x, z) => ({ x, z, s: rnd(0.8, 1.6) })));
  if (o.arbre !== false) g.add(tree(7, 5, 6.5)); // l'arbre du bord de route
  if (o.champ) g.add(tplane(60, 30, X.champ('ble'), -20, 0.02, 25, 4));
  collines(g, 14, 110, 170);
  return {
    root: g, road: { z: -1.75, x0: -80 },
    park: [[-12, -1.75, H], [-24, -1.75, H], [16, 1.75, -H], [-36, -1.75, H], [28, 1.75, -H], [-12, 1.75, H], [-24, 1.75, H], [40, 1.75, -H], [-48, -1.75, H], [52, 1.75, -H]],
    spots: { victim: [3, 0, 3.8], crash: [4, 0, 4.6], street: [0, 0, 0], tree: [5, 0, 6.5], cordon: [[-40, -4], [40, -4], [40, 4.6], [-40, 4.6]] },
    focus: [2, 1, 2], cam: [16, 11, 20],
  };
}

// ---------- Voie rapide / autoroute ----------
export function autoroute(o = {}) {
  const g = new T.Group(), F = [2, 1, 5], Cm = [18, 13, 24];
  g.add(tplane(200, 80, X.sol('#6f9a4a', 'herbe'), 0, 0.012, 0, 4));
  g.add(tplane(200, 8, X.bitume(), 0, 0.02, -5, 8), tplane(200, 8, X.bitume(), 0, 0.02, 5, 8));
  const L = []; for (let x = -100; x < 100; x += 12) L.push([x, -5, 3, 0.15], [x, 5, 3, 0.15]);
  for (const z of [-8.6, -1.4, 1.4, 8.6]) L.push([0, z, 200, 0.2]);
  lignes(g, L);
  // séparateur central en béton (GBA) et glissières de sécurité
  g.add(tbox(200, 0.3, 0.6, X.beton(), 0, 0, 0, 2), tbox(200, 0.5, 0.24, X.beton(), 0, 0.3, 0, 2));
  const posts = []; for (const z of [-9.3, 9.3]) { g.add(box(200, 0.32, 0.08, '#b5bac0', 0, 0.42, z)); for (let x = -98; x < 100; x += 4) posts.push({ x, z: z + Math.sign(z) * 0.1, s: [0.1, 0.72, 0.12] }); }
  put(g, inst(G.pieu(), cmat('#9aa0a6'), posts));
  // talus boisé au nord
  const slope = new T.Mesh(cache(GEOS, 'talus', () => uvm(new T.PlaneGeometry(200, 14.6).rotateX(-H), 4)), X.sol('#6a9145', 'herbe')); slope.rotation.x = Math.atan2(4, 14); slope.position.set(0, 2, -19); g.add(slope);
  g.add(tplane(200, 20, X.sol('#6a9145', 'herbe'), 0, 4, -36, 4));
  const hy = (z) => Math.max(0, Math.min(4, ((-z - 12) * 4) / 14));
  for (let x = -90; x < 90; x += 12) { const z = -14 - rnd(0, 6), t = tree(rnd(5, 7), x, z, 'pin'); t.position.y = hy(z) - 0.1; g.add(t); const x2 = x + 6, z2 = 14 + rnd(0, 6), h2 = rnd(5, 7); if (Math.hypot(x2 + 44, z2 - 21.2) > 9 && !hidesCam(F, Cm, x2, z2, h2)) g.add(tree(h2, x2, z2)); }
  foretLointaine(g, scatter(90, -100, 100, -44, -28, () => true, (x, z) => ({ x, z, y: 4, h: rnd(6, 10) })));
  g.add(tplane(200, 14, X.champ('ble'), 0, 0.014, 33, 4));
  // portique de signalisation, borne d'appel d'urgence, panneau d'aire
  g.add(tbox(0.5, 7.2, 0.5, X.beton(), 62, 0, -11, 2), tbox(0.5, 7.2, 0.5, X.beton(), 62, 0, 11, 2), box(0.6, 0.8, 22.6, '#8a8f98', 62, 6.6, 0));
  g.add(vplane(6, 2.2, tmat(plaque('A7  MARSEILLE\nSortie 27  Salon', '#1f4fa8', '#fff', 512, 192, 'bold 56px Arial', true)), 61.6, 4.3, 5, -H), vplane(6, 2.2, tmat(plaque('A7  LYON\nAvignon  48', '#1f4fa8', '#fff', 512, 192, 'bold 56px Arial', true)), 62.4, 4.3, -5, H));
  g.add(box(0.4, 1.2, 0.3, '#e8772e', -30, 0, 10.5), box(0.45, 0.1, 0.35, '#c85a1a', -30, 1.2, 10.5), panneau('danger', -70, 10.6, -H));
  touffes(g, scatter(120, -95, 95, 10, 38, (x, z) => Math.hypot(x + 44, z - 21.2) > 8 && !(x > -8 && x < 24 && z < 16), (x, z) => ({ x, z, s: rnd(0.8, 1.5) })));
  collines(g, 12, 110, 170);
  return {
    root: g, road: { z: 7, x0: -90 },
    park: [[-14, 7.2, H], [-26, 7.2, H], [-38, 7.2, H], [-50, 7.2, H], [-14, 3.2, H], [-26, 3.2, H], [-38, 3.2, H], [-62, 7.2, H], [-50, 3.2, H], [-74, 7.2, H]],
    spots: { victim: [2, 0, 6], crash: [4, 0, 5], street: [0, 0, 5], cordon: [[-10, 1.2], [20, 1.2], [20, 9], [-10, 9]] },
    focus: [2, 1, 5], cam: [18, 13, 24],
  };
}

// ---------- Commerce / lieu public vu en coupe ----------
// kind : magasin, supermarche, bijouterie, bar, salle (spectacle), hall
export function commerce(o = {}) {
  const g = new T.Group(), kind = o.kind || 'magasin';
  const big = kind === 'supermarche' || kind === 'salle', W = big ? 24 : 14, D = big ? 16 : 10, z0 = big ? -6 : -3, fz = z0 + D / 2;
  const r = room(W, D, 0.2, kind === 'salle' ? '#3a2d2d' : '#d8d8d8', kind === 'salle' ? '#4a3a3a' : '#efe9df', { front: false }); r.position.set(0, 0.2, z0); g.add(r);
  const l = new T.PointLight('#fff6e6', 2, W * 1.4, 1.2); l.position.set(0, 3, z0); g.add(l);
  g.add(box(W, 0.6, 0.2, '#3a3d42', 0, 0.2, fz)); // bas de vitrine
  const ens = o.enseigne || '#c8102e';
  g.add(box(W, 0.8, 0.5, ens, 0, 3.2, fz)); // enseigne
  const txt = { magasin: 'PRÊT-À-PORTER', supermarche: 'SUPERMARCHÉ', bijouterie: 'BIJOUTERIE', bar: 'CAFÉ DES AMIS', salle: 'SALLE DES FÊTES', hall: 'GALERIE MARCHANDE' }[kind] || 'MAGASIN';
  g.add(vplane(W * 0.8, 0.7, tmat(plaque(txt, ens, '#ffffff', 1024, 96, 'bold 64px Arial, sans-serif')), 0, 3.25, fz + 0.26));
  for (const x of [-W / 2, W / 2]) g.add(tbox(0.45, 3.2, 0.6, X.enduit('#e6dccb'), x, 0, fz, 3));
  if (kind === 'bar' || kind === 'magasin') g.add(store(W - 2, kind === 'bar' ? STORES[4] : STORES[2], 0, 3.15, fz + 0.3));
  if (kind === 'supermarche') { for (let x = -9; x <= 9; x += 4.5) g.add(shelf(x, z0 - 1, 7, H)); g.add(box(1.4, 1, 3, '#555', 8, 0.2, z0 + 5)); }
  else if (kind === 'bijouterie') { for (let x = -4; x <= 4; x += 4) g.add(box(2.6, 1, 0.8, '#f2f2f2', x, 0.2, z0), box(2.5, 0.3, 0.75, '#9cc7e6', x, 1.2, z0, { transparent: true, opacity: 0.6 })); }
  else if (kind === 'bar') { g.add(box(6, 1.1, 0.8, C.bois, -2, 0.2, z0 - 2.5)); for (let i = 0; i < 3; i++) g.add(table(2 + i * 1.5, z0 + 1.5, 0.8, 0.8)); }
  else if (kind === 'salle') { g.add(box(W - 4, 1.2, 4, '#1b1c1f', 0, 0.2, z0 - D / 2 + 2.2)); for (const x of [-6, 6]) g.add(box(1, 3, 1, '#222', x, 1.4, z0 - D / 2 + 1)); }
  else { g.add(shelf(-4, z0 - 3.6, 5), shelf(3, z0 - 3.6, 5), box(2.4, 1, 0.8, C.bois, 4, 0.2, z0 + 1.5)); }
  const rz = z0 + D / 2 + 10;
  roadX(g, rz, 7, 160, { rives: true }); trottoir(g, -80, 80, fz, fz + 6.5, fz + 6.5);
  const R = srand(hash('commerce' + big));
  for (const x of [-(W / 2 + 7), W / 2 + 7]) g.add(at(batiment(12, 3, 10, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: 'shop', sign: rp(R, ENSEIGNES), signCol: rp(R, ENS_COL), store: rp(R, STORES) }), x, 0, z0));
  for (const x of [-30, 30]) g.add(reverbere(x, fz + 6, 1));
  for (const s of [-1, 1]) { g.add(banc(s * (W / 2 + 10), fz + 1.2), poubelle(s * (W / 2 + 12.5), fz + 1.2)); pitTree(g, s * (W / 2 + 17), fz + 5.2, rnd(4.5, 5.5)); }
  // en face : trottoir avec places, immeubles (cachés quand la caméra passe de ce côté)
  trottoirP(g, -80, 80, rz + 3.5, rz + 7.5, [[20, 50]]);
  const across = new T.Group(); g.add(across); g.userData.occ = [{ o: across, side: 1, at: rz + 5 }];
  for (const [x, w, f] of [[-58, 16, 4], [-17, 14, 3], [0, 18, 4], [18, 16, 3], [36, 18, 4], [56, 18, 3]]) across.add(at(batiment(w, f, 10, { wall: rp(R, MURS), shut: rp(R, VOLETS), gf: 'shop', sign: rp(R, ENSEIGNES), signCol: rp(R, ENS_COL), store: R() < 0.6 ? rp(R, STORES) : null }), x, 0, rz + 12.5, Math.PI));
  g.add(tplane(18, 10, X.dalles(), -37, 0.03, rz + 12.5, 2));
  return {
    root: g, road: { z: rz, x0: -80 },
    park: [[-7, rz - 1.6, H], [5, rz - 1.6, H], [17, rz - 1.6, H], [-19, rz - 1.6, H], [29, rz - 1.6, H], [-7, rz + 1.8, H], [5, rz + 1.8, H], [17, rz + 1.8, H], [-19, rz + 1.8, H], [29, rz + 1.8, H]],
    spots: { door: [0, 0.15, z0 + D / 2 + 1.5], victim: [0, 0.2, z0 + 0.5], room: [0, 0.2, z0], front: [0, 0.15, z0 + D / 2 + 3], street: [0, 0, rz], cordon: [[-W / 2 - 4, z0 + D / 2 + 1], [W / 2 + 4, z0 + D / 2 + 1], [W / 2 + 4, rz + 4], [-W / 2 - 4, rz + 4]] },
    inside: { door: [0, 0.15, z0 + D / 2 + 0.8], enter: [0, 0.2, z0 + D / 2 - 1], y: 0.2 },
    focus: [0, 1.2, z0 + 1], cam: [big ? 18 : 12, big ? 16 : 11, big ? 28 : 22],
  };
}

// ---------- Milieu naturel ----------
// foret, montagne, falaise, plage, riviere, lac, champ, ferme, camping, taureaux
export function nature(o = {}) {
  const g = new T.Group(), k = o.kind || 'foret';
  const ground = { plage: C.sable, montagne: '#8a9a6a', falaise: '#8a9a6a', champ: '#b9b05a', ferme: C.herbe, taureaux: '#a9a26a', camping: '#7a9a55' }[k] || C.herbe;
  const solT = k === 'plage' ? 'sable' : k === 'montagne' || k === 'falaise' ? 'garrigue' : k === 'champ' || k === 'taureaux' ? 'prairie' : 'herbe';
  g.add(tplane(200, 200, X.sol(ground, solT), 0, 0.01, 0, 5));
  // chemin / petite route en bordure par où arrivent les engins
  const rz = k === 'plage' ? 26 : 32;
  roadX(g, rz, 6, 200, { lines: false, color: k === 'ferme' || k === 'champ' ? '#8a7a5a' : '#5a5d62' });
  const spots = { victim: [0, 0, 0], street: [0, 0, rz], heli: [-14, 0, 12], trail: [[-4, rz - 3], [-6, 18], [-2, 8], [0, 2]] };
  if (k === 'falaise') { spots.victim = [0, 0, -2.5]; spots.wall = [0, 0, -3.6]; }
  if (k === 'plage') { spots.victim = [2, 0, -22]; spots.shore = [2, 0, -9]; spots.water = true; spots.heli = [-14, 0, 10]; }
  if (k === 'riviere' || k === 'lac') { spots.victim = [0, 0, -12]; spots.shore = [0, 0, 1]; spots.water = true; }
  const F = [0, 1, spots.victim[2] + 2], Cm = [16, 14, spots.victim[2] + 24];
  // zones à laisser libres : victime, hélico, rive, sentier, route
  const pts = [...spots.trail, [spots.victim[0], spots.victim[2]]];
  const keep = [[spots.victim[0], spots.victim[2], 6], [spots.heli[0], spots.heli[2], 9], [0, 0, 5]].concat(spots.shore ? [[spots.shore[0], spots.shore[2], 5]] : []);
  const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };
  const free = (x, z, r = 0) => { if (Math.abs(z - rz) < 5 + r) return false; for (const [px, pz, pr] of keep) if (Math.hypot(x - px, z - pz) < pr + r) return false; for (let i = 0; i < pts.length - 1; i++) if (segD(x, z, pts[i], pts[i + 1]) < 3 + r) return false; return true; };
  const wet = (x, z) => (spots.water && k !== 'plage' && z < 0 && z > -28) || (k === 'plage' && z < -9);
  const ok = (x, z, r = 0) => free(x, z, r) && !wet(x, z);
  // sentier le long du parcours des secours
  if (k !== 'plage') { const sm = X.sol(k === 'montagne' || k === 'falaise' ? '#a89878' : '#9c8a64', 'terre'); for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); const p = tplane(Math.round(L + 1), 1.8, sm, (ax + bx) / 2, 0.022 + i * 0.001, (az + bz) / 2, 3); p.rotation.order = 'YXZ'; p.rotation.y = -Math.atan2(bz - az, bx - ax); g.add(p); } }
  // variété du sol : taches, touffes, fleurs
  put(g, inst(G.disque(), cmat('#ffffff'), scatter(60, -95, 95, -95, 95, (x, z) => !wet(x, z), (x, z) => ({ x, y: 0.013, z, s: [rnd(2, 7), 1, rnd(2, 6)], ry: rnd(0, 3), c: shade(ground, rnd(-0.15, 0.12)) }))));
  if (k !== 'plage') touffes(g, scatter(260, -90, 90, -80, 60, ok, (x, z) => ({ x, z, s: rnd(0.7, 1.6), ry: rnd(0, 3) })), k === 'montagne' || k === 'falaise' || k === 'taureaux' ? ['#8f9a5a', '#a9a060', '#7f8a4a', '#b3a870'] : undefined);
  if (k === 'champ' || k === 'taureaux' || k === 'ferme' || k === 'foret') put(g, inst(G.fleur(), cmat('#ffffff'), scatter(120, -60, 60, -50, 25, ok, (x, z) => ({ x, z, c: pick(['#d8232a', '#f4f1e0', '#e8d54a', '#b7a0d8']) }))));
  if (k === 'foret' || k === 'camping' || k === 'chasse') {
    let n = 0; for (let i = 0; i < 500 && n < 100; i++) { const a = rnd(0, 6.28), d = rnd(9, 72), x = Math.cos(a) * d, z = Math.sin(a) * d, h = rnd(5, 10); if (!ok(x, z, 1) || hidesCam(F, Cm, x, z, h)) continue; g.add(tree(h, x, z, pick(['pin', 'pin', 'feuillu']))); n++; }
    foretLointaine(g, scatter(150, -100, 100, -100, 100, (x, z) => Math.hypot(x, z) > 74 && Math.abs(z - rz) > 6, (x, z) => ({ x, z, h: rnd(7, 12) })));
    buissons(g, scatter(70, -60, 60, -60, 28, (x, z) => ok(x, z, 1), (x, z) => ({ x, z, s: [rnd(0.6, 1.3), rnd(0.5, 0.9), rnd(0.6, 1.3)], ry: rnd(0, 3) })), ['#3f6a32', '#4f7d3a', '#5d7a3a', '#6b7f45']);
    rochers(g, scatter(15, -50, 50, -50, 25, (x, z) => ok(x, z, 1), (x, z) => ({ x, z, s: [rnd(0.4, 1.2), rnd(0.3, 0.8), rnd(0.4, 1.1)], ry: rnd(0, 3) })));
    for (let i = 0; i < 5; i++) { const x = rnd(-40, 40), z = rnd(-40, 20); if (!ok(x, z, 2)) continue; const lg = cyl(0.25, 0.3, rnd(3, 5), '#6b4a2b', x, 0, z, 7); lg.rotation.set(H, 0, rnd(0, 3)); lg.position.y = 0.28; g.add(lg); }
    if (k === 'camping') {
      const T2 = []; for (let i = 0; i < 60 && T2.length < 10; i++) { const x = rnd(-20, 20), z = rnd(-20, -4); if (T2.some(([a, b]) => Math.hypot(a - x, b - z) < 3.5) || Math.hypot(x, z) < 3) continue; T2.push([x, z]); g.add(at(tent(), x, 0, z, rnd(0, 3))); }
      for (const [x, z] of [[-28, -8], [28, -12], [32, -4]]) g.add(at(group(box(2.2, 2.1, 5, '#f2f0ea', 0, 0.4, 0), box(2.22, 0.5, 4.6, '#6d8fb0', 0, 1.5, 0), cyl(0.35, 0.35, 0.25, '#151515', 1.15, 0.35, 0, 10)), x, 0, z, rnd(-0.3, 0.3)));
      g.add(at(batiment(10, 1, 5, { wall: '#ece4d2', shut: '#4d7887', gf: 'door', doors: [-2, 2] }), 30, 0, -30));
      for (const [x, z] of [[-12, -1], [12, -2]]) g.add(table(x, z, 1.8, 0.8), box(1.8, 0.45, 0.3, C.bois, x, 0, z - 0.7), box(1.8, 0.45, 0.3, C.bois, x, 0, z + 0.7));
      g.add(at(group(cyl(0.06, 0.06, 2.6, '#6b4a2b', -1.3, 0, 0, 6), cyl(0.06, 0.06, 2.6, '#6b4a2b', 1.3, 0, 0, 6), vplane(3, 0.8, tmat(plaque('CAMPING LES PINS', '#2e5a3e', '#fff')), 0, 1.7, 0.08)), 12, 0, rz - 5));
    }
    if (k === 'chasse') g.add(at(group(box(0.15, 4, 0.15, '#6b4a2b', -0.8, 0, -0.8), box(0.15, 4, 0.15, '#6b4a2b', 0.8, 0, -0.8), box(0.15, 4, 0.15, '#6b4a2b', -0.8, 0, 0.8), box(0.15, 4, 0.15, '#6b4a2b', 0.8, 0, 0.8), box(2, 1.2, 2, '#7a5a3a', 0, 4, 0), box(2.3, 0.1, 2.3, '#4a3a2a', 0, 5.2, 0)), 22, 0, -14));
    if (k === 'foret') g.add(panneau('danger', -1.2, rz - 5, 0));
  }
  if (k === 'montagne' || k === 'falaise') {
    put(g, inst(G.mont(5), W8(), [...Array(18)].map(() => { const h = rnd(18, 45), r = rnd(14, 26); return { x: rnd(-80, 80), z: rnd(-90, -25), s: [r, h, r * rnd(0.7, 1)], ry: rnd(0, 6), c: pick(['#8c8478', '#7d766b', '#948c7f']), h }; }).map((m) => { if (m.h > 30) (g.userData.neige ||= []).push({ x: m.x, y: m.h * 0.7, z: m.z, s: [m.s[0] * 0.32, m.h * 0.36, m.s[2] * 0.32], ry: m.ry, c: C.neige }); return m; })));
    put(g, inst(G.mont(5), W8(), g.userData.neige || [])); delete g.userData.neige;
    rochers(g, scatter(30, -30, 30, -20, 20, (x, z) => ok(x, z, 1.5) && !(k === 'falaise' && z < -3), (x, z) => ({ x, z, s: [rnd(0.6, 2), rnd(0.4, 1.4), rnd(0.6, 2)], ry: rnd(0, 3) })));
    buissons(g, scatter(50, -50, 50, -25, 25, (x, z) => ok(x, z, 1) && !(k === 'falaise' && z < -3), (x, z) => ({ x, z, s: [rnd(0.5, 1), rnd(0.4, 0.7), rnd(0.5, 1)] })), ['#6b7a45', '#7d8a50', '#5a6a3a', '#8a8a5a']);
    for (let i = 0; i < 25; i++) { const x = rnd(-50, 50), z = rnd(-20, 20), h = rnd(4, 7); if (Math.hypot(x + 14, z - 12) > 8 && Math.hypot(x, z) > 5 && ok(x, z) && !hidesCam(F, Cm, x, z, h) && !(k === 'falaise' && z < -2)) g.add(tree(h, x, z, 'pin')); }
    foretLointaine(g, scatter(60, -90, 90, -40, -24, () => true, (x, z) => ({ x, z, h: rnd(6, 9) })));
    if (k === 'falaise') {
      g.add(tbox(40, 22, 8, X.roche('#9a9084'), 0, 0, -8, 6), tbox(40.4, 0.4, 8.4, X.sol('#7a8a55', 'garrigue'), 0, 22, -8, 5));
      put(g, inst(G.roche(), W8(), [...Array(30)].map(() => { let x = rnd(-19, 19); if (Math.abs(x) < 3.5) x += Math.sign(x || 1) * 4; return { x, y: rnd(0, 18), z: -4.15, s: [rnd(1, 2.5), rnd(1.5, 4), 0.45], ry: 0, c: pick(['#8a8074', '#9a9084', '#a39a8c']) }; })));
      put(g, inst(G.mont(8), W8(), [{ x: -26, z: -9, s: [9, 24, 7], c: '#948c7f' }, { x: 26, z: -9, s: [9, 22, 7], ry: 2, c: '#8c8478' }]));
      for (let i = 0; i < 6; i++) { const t = tree(rnd(4, 6), rnd(-17, 17), rnd(-11, -6), 'pin'); t.position.y = 22.4; g.add(t); }
      buissons(g, [...Array(16)].map(() => ({ x: rnd(-19, 19), y: 22.4, z: rnd(-11.5, -4.8), s: [rnd(0.5, 1), rnd(0.4, 0.7), rnd(0.5, 1)] })), ['#6b7a45', '#7d8a50', '#5a6a3a']);
    }
  }
  if (k === 'plage') {
    const mer = tmat(ctex('mer', 256, 512, (c, w, h, r) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1d4f7a'); gr.addColorStop(0.75, '#2f7fa8'); gr.addColorStop(1, '#5fc1c8'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,0.14)'; for (let i = 0; i < 300; i++) { const x = r() * w, y = r() * h, l = 3 + r() * 10; c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y); c.stroke(); } }, false), { transparent: true, opacity: 0.92, shininess: 90, specular: '#d8ecff' }, T.MeshPhongMaterial);
    g.add(new T.Mesh(cache(GEOS, 'merg', () => new T.PlaneGeometry(200, 120).rotateX(-H)), mer)); g.children.at(-1).position.set(0, 0.03, -70);
    g.add(tplane(200, 3, X.sol('#c9b27e', 'sable'), 0, 0.012, -8.5, 4), plane(200, 0.7, '#ffffff', 0, 0.036, -10.2, { transparent: true, opacity: 0.55 }));
    const P = []; for (let i = 0; i < 80 && P.length < 8; i++) { const x = rnd(-40, 40), z = rnd(0, 16); if (!free(x, z, 1.5) || P.some(([a, b]) => Math.hypot(a - x, b - z) < 4)) continue; P.push([x, z]); g.add(parasol(x, z), plane(0.9, 1.8, pick(['#d8232a', '#2f7dd1', '#f2c230', '#3aa05a', '#e85a8a']), x + 0.9, 0.02, z + 0.3)); }
    // poste de secours sur pilotis
    for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) g.add(cyl(0.07, 0.07, 1.4, '#d9d2c4', 14 + dx, 0, 6 + dz, 6));
    g.add(box(2.4, 0.15, 2.4, '#c8b89a', 14, 1.4, 6), box(2, 1.5, 2, '#f2f2f2', 14, 1.55, 6), box(1.4, 0.6, 0.05, '#263445', 14, 2.1, 7.01), box(2.4, 0.2, 2.4, '#d8232a', 14, 3.05, 6), cyl(0.1, 0.1, 5, '#ddd', 16, 0, 6, 6), vplane(0.8, 0.5, cmat('#3aa05a', { side: T.DoubleSide }), 16.45, 4.3, 6));
    for (let i = 0; i < 5; i++) g.add(box(0.8, 0.05, 0.25, '#c8b89a', 14, 0.28 * i, 7.5 + i * 0.25));
    // promenade : dallage, muret, palmiers, caillebotis vers la plage
    g.add(tplane(200, 3, X.dalles(), 0, 0.02, rz - 4.5, 2));
    for (const [a, b] of [[-100, -9], [-1, 100]]) g.add(tbox(b - a, 0.5, 0.35, X.enduit('#efe3cc'), (a + b) / 2, 0, rz - 6, 3));
    for (let x = -60; x <= 60; x += 12) if (Math.abs(x + 5) > 6) g.add(palmier(x, rz - 4.5, rnd(6, 8)));
    g.add(tplane(1.6, 9, X.bois(), -5, 0.025, rz - 10.5, 2));
    g.add(box(4, 2.5, 3, '#a87a4a', 34, 0, 14), cone(3.4, 1.4, '#c8a86a', 34, 2.5, 14, 4));
    rochers(g, scatter(24, -90, 90, -30, 8, (x, z) => Math.abs(x) > 55, (x, z) => ({ x, z, s: [rnd(1.5, 4), rnd(1, 3), rnd(1.5, 3.5)], ry: rnd(0, 3) })));
    put(g, inst(G.disque(), cmat('#f2c230'), [...Array(13)].map((_, i) => ({ x: -30 + i * 5, y: 0.08, z: -40, s: 0.3 }))));
    for (const [x, z] of [[-40, -80], [25, -95], [60, -70]]) g.add(group(box(1.4, 0.6, 4.5, '#f4f4f4', x, 0, z), cyl(0.06, 0.06, 6, '#ddd', x, 0.6, z, 6), box(0.05, 4.5, 2.2, '#f8f6f0', x, 1.2, z - 1.2)));
    touffes(g, scatter(60, -90, 90, 14, 20, (x, z) => free(x, z), (x, z) => ({ x, z, s: rnd(0.8, 1.4) })), ['#a9a060', '#8f9a5a', '#c0b070']);
  }
  if (k === 'riviere' || k === 'lac') {
    g.add(tplane(200, 26, eau(k === 'lac' ? '#3a7aa8' : '#3f7f96'), 0, 0.05, -14, 10));
    g.add(tplane(200, 2, X.sol('#8a7a5a', 'galets'), 0, 0.04, -0.5, 3), tplane(200, 4, X.sol('#a8987a', 'galets'), 0, 0.04, -28, 3));
    put(g, inst(G.roseau(), W8(), scatter(160, -95, 95, -3, -1.2, (x) => Math.abs(x) > 12, (x, z) => ({ x, z, s: [1, rnd(0.6, 1.2), 1], rz: rnd(-0.15, 0.15), c: pick(['#6b8a3a', '#8a9a4a', '#a89a5a']) })).concat(scatter(120, -95, 95, -27, -25.5, () => true, (x, z) => ({ x, z, s: [1, rnd(0.6, 1.2), 1], c: pick(['#6b8a3a', '#8a9a4a']) })))));
    rochers(g, scatter(20, -90, 90, -2, 3, (x) => Math.abs(x) > 10, (x, z) => ({ x, z, s: [rnd(0.4, 1.1), rnd(0.3, 0.7), rnd(0.4, 1)], ry: rnd(0, 3) })));
    for (let x = -80; x < 80; x += 10) { const x1 = x + rnd(-3, 3), z1 = rnd(4, 16), h = rnd(5, 8); if (free(x1, z1, 1) && !hidesCam(F, Cm, x1, z1, h)) g.add(tree(h, x1, z1, 'feuillu')); g.add(tree(rnd(5, 8), x, -32 - rnd(0, 8))); }
    foretLointaine(g, scatter(80, -100, 100, -70, -42, () => true, (x, z) => ({ x, z, h: rnd(7, 11) })));
    if (k === 'riviere') { const pi = X.pierre(); g.add(tbox(6, 0.5, 30, pi, 30, 1.6, -14, 2), tbox(0.3, 0.7, 30, pi, 27.15, 2.1, -14, 2), tbox(0.3, 0.7, 30, pi, 32.85, 2.1, -14, 2), tbox(0.5, 1.6, 1, pi, 30, 0, -3, 2), tbox(0.5, 1.6, 1, pi, 30, 0, -25, 2), tbox(1.2, 1.6, 1.6, pi, 30, 0, -10, 2), tbox(1.2, 1.6, 1.6, pi, 30, 0, -18, 2)); }
    else {
      g.add(tbox(2, 0.15, 10, X.bois(), -30, 0.3, -5, 2)); put(g, inst(G.pieu(), cmat('#5a4030'), [...Array(10)].map((_, i) => ({ x: -30 + (i % 2 ? 0.9 : -0.9), y: -0.6, z: -1 - Math.floor(i / 2) * 2.2, s: [0.15, 1.05, 0.15] }))));
      g.add(box(1.2, 0.4, 3, '#e8e2d0', -27.8, 0.05, -8));
      put(g, inst(G.mont(9), W8(), [...Array(8)].map(() => { const r = rnd(20, 35); return { x: rnd(-90, 90), z: rnd(-95, -65), s: [r, rnd(15, 35), r], ry: rnd(0, 6), c: pick(['#7d8a6a', '#8c8478', '#6f7f5a']) }; })));
      g.add(table(16, 8, 1.8, 0.8), box(1.8, 0.45, 0.3, C.bois, 16, 0, 7.3), box(1.8, 0.45, 0.3, C.bois, 16, 0, 8.7));
    }
  }
  if (k === 'champ' || k === 'ferme' || k === 'taureaux') {
    const crops = ['lavande', 'ble', 'labour', 'vert', 'chaume', 'tournesol'];
    for (let x = -60, i = 0; x < 60; x += 20, i++) g.add(tplane(18, 40, X.champ(crops[i % crops.length]), x, 0.015, -20, 4));
    buissons(g, (() => { const L = []; for (let x = -68.4; x < -51.6; x += 1.3) for (let z = -39; z < -1; z += 0.9) L.push({ x: x + rnd(-0.1, 0.1), z, s: [0.42, rnd(0.4, 0.5), 0.42], c: pick(['#8a6bb8', '#7d5fae', '#9a7bc8']) }); return L; })());
    if (k !== 'champ') {
      g.add(tbox(14, 6, 9, X.tole('#a0522d'), 16, 0, -6, 2), roofMesh(14.8, 9.8, 2.6, 16, 6, -6, X.tole('#6a6e74'), true));
      g.add(vplane(6, 4.5, tmat(ctex('hangar', 64, 64, (c, w, h, r) => { c.fillStyle = '#231c14'; c.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { c.fillStyle = '#b8963a'; c.fillRect(r() * w, h * 0.55 + r() * h * 0.4, 14, 8); } }, false)), 16, 0, -1.48));
      g.add(tbox(8, 3, 6, X.enduit('#e9d8b8'), -16, 0, -8, 3), vplane(8, 3, facade(8, 1, { wall: '#e9d8b8', shut: '#7c9f96', gf: 'door', doors: [-1.5], g0: [-3, 1.5] }), -16, 0, -4.98), roofMesh(8.8, 6.8, 2.2, -16, 3, -8));
      g.add(tree(9, -24, -2));
      const bm = X.paille(), bg2 = cache(GEOS, 'balle', () => new T.CylinderGeometry(0.8, 0.8, 1.2, 14));
      for (let i = 0; i < 6; i++) { const b = new T.Mesh(bg2, bm); b.rotation.z = H; b.position.set(rnd(0, 10), 0.8, rnd(6, 14)); g.add(b); }
      g.add(tplane(34, 20, X.sol('#9a8a6a', 'gravier'), 14, 0.014, 6, 3), tplane(4, 16, X.sol('#9a8a6a', 'gravier'), 14, 0.016, 24, 3));
      g.add(at(tractor(), 28, 0, 6, 0.4), cyl(2, 2, 9, '#c9ccd0', 28, 0, -14, 14), cone(2.1, 1.5, '#a9acb0', 28, 9, -14, 14));
      if (k === 'ferme') { g.add(fence(16, -40, 2), fence(16, -40, 14), fence(12, -48, 8, H), fence(12, -32, 8, H)); for (let i = 0; i < 3; i++) g.add(at(animal('vache'), rnd(-46, -34), 0, rnd(4, 12), rnd(0, 6))); }
    } else { const bm = X.paille(), bg2 = cache(GEOS, 'balle', () => new T.CylinderGeometry(0.8, 0.8, 1.2, 14)); for (let i = 0; i < 6; i++) { const b = new T.Mesh(bg2, bm); b.rotation.z = H; b.position.set(rnd(12, 28), 0.8, rnd(-34, -8)); g.add(b); } }
    if (k === 'taureaux') {
      g.add(fence(40, 0, -14), fence(40, 0, 14), fence(28, -20, 0, H), fence(28, 20, 0, H)); for (let i = 0; i < 6; i++) g.add(at(animal('taureau'), rnd(-15, 15), 0, rnd(-10, -3), rnd(0, 6)));
      g.add(tbox(4, 2.4, 6, X.enduit('#f4f1ea'), -32, 0, -6, 3), roofMesh(4.8, 6.8, 2.4, -32, 2.4, -6, X.chaume(), true));
      for (let i = 0; i < 2; i++) g.add(at(animal('cheval'), -28 + i * 3, 0, 6 + i, rnd(0, 6)));
      g.add(new T.Mesh(G.disque(), eau('#5a8aa0', 0.85))); g.children.at(-1).position.set(40, 0.03, -28); g.children.at(-1).scale.set(9, 1, 5);
      put(g, inst(G.roseau(), W8(), [...Array(60)].map(() => { const a = rnd(0, 6.28); return { x: 40 + Math.cos(a) * rnd(8.5, 10), z: -28 + Math.sin(a) * rnd(4.5, 5.5), s: [1, rnd(0.6, 1.1), 1], c: pick(['#8a9a4a', '#a89a5a']) }; })));
      for (let i = 0; i < 5; i++) { const x = 36 + rnd(-4, 6), z = -28 + rnd(-2, 2); g.add(group(cyl(0.015, 0.015, 0.9, '#e88a9a', x, 0, z, 4), ball(0.22, '#f3a6b5', x, 1.0, z), cyl(0.03, 0.03, 0.55, '#f3a6b5', x, 1.05, z + 0.15, 4), ball(0.07, '#f3a6b5', x, 1.6, z + 0.18))); }
    }
    for (let x = -60; x < 60; x += 15) { const z = 20 + rnd(0, 4), h = rnd(5, 7); if (free(x, z) || Math.abs(z - rz) >= 5) { if (Math.hypot(x + 14, z - 12) > 8 && !hidesCam(F, Cm, x, z, h)) g.add(tree(h, x, z)); } }
    for (let i = 0; i < 4; i++) g.add(cypres(-40 + i * 3, 18, rnd(7, 9)));
  }
  collines(g, 14, 115, 170, (x, z) => k !== 'plage' || z > 40);
  return {
    root: g, road: { z: rz, x0: -95 },
    park: [[-4, rz, H], [8, rz, H], [-16, rz, H], [20, rz, H], [-28, rz, H], [32, rz, H], [-40, rz, H], [44, rz, H], [-52, rz, H], [56, rz, H]],
    spots, far: true,
    focus: [0, 1, spots.victim[2] + 2], cam: [16, 14, spots.victim[2] + 24],
  };
}

export const DECORS = { immeuble, maison, rue, route, autoroute, commerce, nature };
