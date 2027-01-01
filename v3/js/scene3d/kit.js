// Vue 3D d'une intervention : les pièces de la maquette (décors, véhicules, personnages, feu, fumée, eau…).
// Tout est dessiné avec des formes simples (style maquette) : rien à télécharger à part Three.js (libre, MIT).
import * as T from '../vendor/three.module.min.js';
export { T };

// ---------- Matériaux et formes de base ----------
const MATS = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!MATS.has(k)) MATS.set(k, new T.MeshLambertMaterial({ color, ...o }));
  return MATS.get(k);
}
const GEO = new Map();
const geo = (k, make) => { if (!GEO.has(k)) GEO.set(k, make()); return GEO.get(k); };
// Pavé posé sur le sol : (x, y, z) = centre de sa base
export function box(w, h, d, color, x = 0, y = 0, z = 0, o) {
  const m = new T.Mesh(geo(`b${w},${h},${d}`, () => new T.BoxGeometry(w, h, d)), mat(color, o));
  m.position.set(x, y + h / 2, z); return m;
}
export function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 10, o) {
  const m = new T.Mesh(geo(`c${rt},${rb},${h},${seg}`, () => new T.CylinderGeometry(rt, rb, h, seg)), mat(color, o));
  m.position.set(x, y + h / 2, z); return m;
}
export function ball(r, color, x = 0, y = 0, z = 0, o) {
  const m = new T.Mesh(geo(`s${r}`, () => new T.SphereGeometry(r, 12, 8)), mat(color, o));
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
const CLOTH = ['#3a6ea5', '#a83c3c', '#4d8a4a', '#d9a13b', '#6b4c9a', '#2f2f2f', '#c2c2c2', '#8a5a3b', '#d46a8a', '#3b8a8a'];

// ---------- Personnages ----------
// kind : pompier, smur, police, gend, raid, ambu, civil, enfant, age, suspect ; les poses sont animées dans updatePerson()
export function person(kind = 'civil', o = {}) {
  const small = kind === 'enfant', s = small ? 0.62 : 1;
  const skin = o.skin || pick(SKIN);
  const top = o.top || { pompier: C.pompier, smur: '#f4f4f4', police: C.police, gend: C.gend, raid: C.raid, ambu: '#e9edf2', suspect: '#262629', age: pick(['#7d6b5d', '#5d6b7d', '#8a7a6a']) }[kind] || pick(CLOTH);
  const legs = o.legs || { pompier: C.pompier, smur: C.pompier, police: C.police, gend: C.gend, raid: C.raid, ambu: '#2b3d5c', suspect: '#1f2a3a' }[kind] || pick(['#2b3d5c', '#3b3b3b', '#5a4a3a', '#1f2a3a']);
  const g = new T.Group();
  const hips = new T.Group(); hips.position.y = 0.9 * s; g.add(hips);
  const legL = group(box(0.16 * s, 0.88 * s, 0.18 * s, legs, 0, -0.88 * s, 0)), legR = group(box(0.16 * s, 0.88 * s, 0.18 * s, legs, 0, -0.88 * s, 0));
  legL.position.x = -0.1 * s; legR.position.x = 0.1 * s; hips.add(legL, legR);
  const torso = new T.Group(); hips.add(torso);
  torso.add(box(0.44 * s, 0.62 * s, 0.24 * s, top, 0, 0, 0));
  if (kind === 'pompier') { torso.add(box(0.45 * s, 0.06, 0.25 * s, C.jaune, 0, 0.18 * s, 0), box(0.45 * s, 0.06, 0.25 * s, '#d9dde2', 0, 0.3 * s, 0)); }
  if (kind === 'smur') torso.add(box(0.45, 0.1, 0.25, '#ff5a1f', 0, 0.36, 0));
  if (kind === 'ambu') torso.add(box(0.45, 0.08, 0.25, '#2b6cd4', 0, 0.3, 0));
  if (kind === 'police' || kind === 'gend') torso.add(box(0.3, 0.08, 0.02, '#ffffff', 0, 0.42, -0.13));
  const head = ball(0.14 * s, skin, 0, 0.8 * s, 0); torso.add(head);
  const hat = kind === 'pompier' ? ball(0.165, '#cfd5dc', 0, 0.86, 0) : kind === 'raid' ? ball(0.165, '#111214', 0, 0.86, 0)
    : kind === 'police' || kind === 'gend' ? cyl(0.15, 0.15, 0.09, '#0f1530', 0, 0.88, 0) : kind === 'age' ? ball(0.142, '#d8d8d8', 0, 0.84, 0.01) : null;
  if (hat) { hat.scale.y = kind === 'pompier' || kind === 'raid' ? 0.8 : 1; torso.add(hat); }
  const armL = group(box(0.12 * s, 0.6 * s, 0.14 * s, top, 0, -0.6 * s, 0)), armR = group(box(0.12 * s, 0.6 * s, 0.14 * s, top, 0, -0.6 * s, 0));
  armL.position.set(-0.29 * s, 0.6 * s, 0); armR.position.set(0.29 * s, 0.6 * s, 0); torso.add(armL, armR);
  if (o.arme === 'couteau') armR.add(box(0.03, 0.26, 0.05, '#d7dbe0', 0, -0.82, 0.02));
  if (o.arme === 'pistolet') armR.add(box(0.06, 0.12, 0.22, '#111', 0, -0.66, 0.1));
  if (kind === 'raid' && o.bouclier !== false) { const b = box(0.55, 0.9, 0.05, '#2a2d33', 0, -0.35, 0.22); b.add(box(0.3, 0.08, 0.01, '#f4f4f4', 0, 0.55, 0.03)); armL.add(b); }
  g.userData = { kind, pose: o.pose || 'stand', t: Math.random() * 6, legL, legR, armL, armR, torso, hips, s };
  updatePerson(g, 0);
  return g;
}
export function updatePerson(p, dt) {
  const u = p.userData; u.t += dt;
  const { legL, legR, armL, armR, torso, hips, s } = u, t = u.t;
  legL.rotation.set(0, 0, 0); legR.rotation.set(0, 0, 0); armL.rotation.set(0, 0, 0); armR.rotation.set(0, 0, 0); torso.rotation.set(0, 0, 0);
  hips.position.y = 0.9 * s; hips.rotation.set(0, 0, 0); torso.position.set(0, 0, 0);
  switch (u.pose) {
    case 'walk': { const a = Math.sin(t * 8) * 0.6; legL.rotation.x = a; legR.rotation.x = -a; armL.rotation.x = -a * 0.7; armR.rotation.x = a * 0.7; hips.position.y = 0.9 * s + Math.abs(Math.sin(t * 8)) * 0.04; break; }
    case 'run': { const a = Math.sin(t * 12) * 0.9; legL.rotation.x = a; legR.rotation.x = -a; armL.rotation.x = -a; armR.rotation.x = a; break; }
    case 'kneel': legL.rotation.x = -1.45; legR.rotation.x = 0.2; hips.position.y = 0.5 * s; torso.rotation.x = 0.35; armL.rotation.x = -0.9 + Math.sin(t * 2) * 0.15; armR.rotation.x = -1 + Math.sin(t * 2.6) * 0.2; break;
    case 'cpr': legL.rotation.x = -1.5; legR.rotation.x = -1.5; hips.position.y = 0.42 * s; torso.rotation.x = 0.55 + Math.max(0, Math.sin(t * 11)) * 0.18; armL.rotation.x = armR.rotation.x = -1.1; break;
    case 'lie': hips.position.y = 0.16; hips.rotation.x = -Math.PI / 2; armL.rotation.z = 0.3; armR.rotation.z = -0.3; if (u.agite) { armR.rotation.x = Math.sin(t * 3) * 0.4; } break;
    case 'sit': legL.rotation.x = legR.rotation.x = -1.5; hips.position.y = 0.48 * s; armL.rotation.x = armR.rotation.x = -0.4; break;
    case 'floor': legL.rotation.x = legR.rotation.x = -1.5; hips.position.y = 0.16 * s; torso.rotation.x = -0.15; armL.rotation.z = 0.5; armR.rotation.z = -0.5; break;
    case 'wave': armR.rotation.z = -2.6 + Math.sin(t * 7) * 0.35; armL.rotation.z = 0.1; break;
    case 'call': armR.rotation.x = -2.5; armR.rotation.z = -0.5; break; // téléphone à l'oreille
    case 'handsup': armL.rotation.z = 2.8; armR.rotation.z = -2.8; break;
    case 'menace': armR.rotation.x = -1.4 + Math.sin(t * 3) * 0.15; break;
    case 'hose': armL.rotation.x = armR.rotation.x = -1.3; armL.rotation.z = -0.25; armR.rotation.z = 0.25; hips.position.y = 0.82 * s; legL.rotation.x = -0.4; legR.rotation.x = 0.3; break;
    case 'work': torso.rotation.x = 0.5 + Math.sin(t * 5) * 0.1; armL.rotation.x = armR.rotation.x = -1.2 + Math.sin(t * 6) * 0.3; break;
    case 'point': armR.rotation.x = -1.5; break;
    case 'shield': armL.rotation.x = -1.35; armR.rotation.x = -1.2; torso.rotation.x = 0.25; hips.position.y = 0.82 * s; legL.rotation.x = -0.5; legR.rotation.x = 0.4; break;
    case 'swim': hips.position.y = -0.55; armR.rotation.z = -2.5 + Math.sin(t * 4) * 0.6; armL.rotation.z = 2.5 - Math.sin(t * 4) * 0.6; break;
    case 'climb': armL.rotation.x = -2.8; armR.rotation.x = -2.5 + Math.sin(t * 2) * 0.2; legL.rotation.x = -0.6; break;
    case 'carry': armL.rotation.x = armR.rotation.x = -0.6; break;
    default: armL.rotation.z = 0.05; armR.rotation.z = -0.05; hips.position.y = 0.9 * s + Math.sin(t * 1.5) * 0.005;
  }
}

// ---------- Véhicules des secours ----------
function wheels(g, len, wid, r = 0.42, n = 2) {
  for (let i = 0; i < n; i++) for (const sx of [-1, 1]) {
    const w = cyl(r, r, 0.3, '#151515', 0, 0, 0, 12); w.rotation.z = Math.PI / 2;
    w.position.set((sx * wid) / 2, r, n === 2 ? (i ? -len * 0.32 : len * 0.32) : -len / 2 + 0.8 + (i * (len - 1.6)) / (n - 1)); g.add(w);
  }
}
function lightbar(g, y, z, colors = ['#2d6bff', '#2d6bff'], w = 1.2) {
  const L = colors.map((c, i) => { const m = box(w / 2 - 0.05, 0.16, 0.25, c, (i ? 1 : -1) * (w / 4), y, z, { emissive: c, emissiveIntensity: 0.2 }); g.add(m); return m; });
  g.userData.lights = (g.userData.lights || []).concat(L);
}
function glass(g, w, h, d, x, y, z) { g.add(box(w, h, d, '#263445', x, y, z)); }
// Fourgon : cabine + caisse ; v = couleurs
function van(len, wid, hgt, body, o = {}) {
  const g = new T.Group();
  g.add(box(wid, hgt - 0.5, len - 1.6, body, 0, 0.5, -0.8)); // caisse
  g.add(box(wid, hgt - 0.9, 1.6, o.cab || body, 0, 0.5, len / 2 - 0.8)); // cabine
  glass(g, wid - 0.1, 0.55, 0.06, 0, hgt - 1.2, len / 2 + 0.01);
  if (o.band) g.add(box(wid + 0.02, 0.2, len - 0.2, o.band, 0, 1.15, -0.05));
  if (o.band2) g.add(box(wid + 0.02, 0.12, len - 0.2, o.band2, 0, 1.45, -0.05));
  wheels(g, len, wid, 0.42, o.axles || 2);
  lightbar(g, hgt - 0.4, len / 2 - 0.8, o.lights);
  return g;
}
function car(color, o = {}) {
  const g = new T.Group();
  g.add(box(1.8, 0.7, 4.2, color, 0, 0.35, 0));
  g.add(box(1.6, 0.6, 2.2, o.roof || color, 0, 1.05, -0.2));
  glass(g, 1.62, 0.42, 1.9, 0, 1.12, -0.2);
  if (o.band) g.add(box(1.82, 0.16, 4.1, o.band, 0, 0.7, 0));
  if (o.band2) g.add(box(1.82, 0.08, 4.1, o.band2, 0, 0.58, 0));
  wheels(g, 4.2, 1.8, 0.36);
  if (o.lights !== false) lightbar(g, 1.65, -0.3, o.lights || undefined, 1);
  return g;
}
function helicopter(color = '#e8262e', o = {}) {
  const g = new T.Group();
  const body = ball(1.3, color, 0, 1.6, 0); body.scale.set(1, 0.95, 1.7); g.add(body);
  g.add(box(0.5, 0.5, 4.2, color, 0, 1.55, -3.2));
  g.add(box(0.1, 1.2, 0.8, color, 0, 1.7, -5.2));
  const w = ball(1.0, '#1c2a3a', 0, 1.75, 1.05); w.scale.set(0.95, 0.75, 0.8); g.add(w);
  g.add(box(0.1, 0.1, 3, '#222', -0.8, 0.15, 0), box(0.1, 0.1, 3, '#222', 0.8, 0.15, 0));
  g.add(box(0.1, 0.5, 0.1, '#222', -0.8, 0.15, 0.8), box(0.1, 0.5, 0.1, '#222', 0.8, 0.15, 0.8), box(0.1, 0.5, 0.1, '#222', -0.8, 0.15, -0.8), box(0.1, 0.5, 0.1, '#222', 0.8, 0.15, -0.8));
  if (o.band) g.add(box(2.62, 0.3, 1.6, o.band, 0, 1.5, 0.2));
  const rotor = new T.Group(); rotor.position.y = 3.05; rotor.add(box(9, 0.06, 0.35, '#2a2a2a'), box(0.35, 0.06, 9, '#2a2a2a'), cyl(0.2, 0.2, 0.3, '#333', 0, -0.3, 0));
  g.add(rotor); g.userData.rotor = rotor;
  const tail = new T.Group(); tail.position.set(0.15, 2, -5.3); tail.add(box(0.04, 1.6, 0.2, '#2a2a2a', 0, -0.8, 0)); g.add(tail); g.userData.tail = tail;
  return g;
}
export const VEH_LEN = { FPT: 8, FPTL: 7, EPA: 9, CCF: 7.5, VSAV: 6, VSR: 6.5, VTU: 5.5, VPL: 6, VL: 4.4, SMUR: 4.6, AMBU: 5.5, PS: 4.4, BAC: 4.4, GEND: 4.4, PSIG: 5.5, RAID: 6, HELI: 11 };
export function vehicle3d(type) {
  let g;
  switch (type) {
    case 'FPT': case 'FPTL': g = van(VEH_LEN[type], 2.5, 3.1, C.rouge, { band: '#f2f2f2', axles: 2 }); g.add(box(0.7, 0.12, 5, '#c0c4c9', 0.5, 3.1, -1.2)); break;
    case 'EPA': {
      g = van(9, 2.5, 3, C.rouge, { band: '#f2f2f2', axles: 3 });
      const turn = new T.Group(); turn.position.set(0, 3, -2.6); g.add(turn);
      const arm = new T.Group(); turn.add(arm); arm.add(box(0.7, 0.35, 8, '#d9dde2', 0, 0, 3.6)); arm.add(box(0.9, 0.5, 0.9, C.rouge, 0, -0.1, 7.6));
      g.userData.ladder = { turn, arm }; break;
    }
    case 'CCF': g = van(7.5, 2.5, 3.3, C.rouge, { band: '#f2f2f2' }); g.add(cyl(0.9, 0.9, 3.5, '#b3101f', 0, 3.2, -1.2, 12)).rotation; g.children.at(-1).rotation.x = Math.PI / 2; g.children.at(-1).position.y = 3.2; break;
    case 'VSAV': g = van(6, 2.2, 2.8, C.rouge, { band: '#f2f2f2', band2: C.jaune }); break;
    case 'VSR': g = van(6.5, 2.3, 2.8, C.rouge, { band: '#f2f2f2' }); g.add(box(1.5, 0.2, 2, '#c0c4c9', 0, 2.8, -1.5)); break;
    case 'VTU': g = van(5.5, 2.1, 2.6, C.rouge, { band: '#f2f2f2' }); break;
    case 'VPL': g = van(6, 2.2, 2.7, C.rouge, { band: '#f2f2f2' }); g.add(box(1.6, 0.5, 3, '#2d2d33', 0, 2.7, -1.2)); break;
    case 'VL': g = car(C.rouge, { band: '#f2f2f2' }); break;
    case 'SMUR': g = car('#f4f4f4', { band: '#ff5a1f', band2: '#1f4fa8' }); break;
    case 'AMBU': g = van(5.5, 2.1, 2.6, '#f4f4f4', { band: '#2b6cd4', cab: '#f4f4f4' }); break;
    case 'PS': g = car('#f4f4f4', { band: '#1f3c8a', band2: '#d8232a', lights: ['#2d6bff', '#2d6bff'] }); break;
    case 'BAC': g = car('#3a3d42', { lights: ['#2d6bff', '#3a3d42'] }); break;
    case 'GEND': g = car('#1d2f63', { band: '#f4f4f4', band2: '#d8232a' }); break;
    case 'PSIG': g = van(5.5, 2.1, 2.6, '#1d2f63', { band: '#f4f4f4' }); break;
    case 'RAID': g = van(6, 2.2, 2.7, '#16181b', { lights: ['#2d6bff', '#2d6bff'] }); break;
    case 'HELI': g = helicopter('#e8262e', { band: '#f4f4f4' }); break;
    default: g = van(5.5, 2.1, 2.6, C.rouge, { band: '#f2f2f2' });
  }
  g.userData.type = type;
  return g;
}

// ---------- Objets du décor ----------
export function tree(h = 5, x = 0, z = 0, kind = 'feuillu') {
  const g = new T.Group();
  g.add(cyl(0.18, 0.25, h * 0.45, '#6b4a2b', 0, 0, 0, 6));
  if (kind === 'pin') { g.add(cone(h * 0.28, h * 0.5, '#2f5b36', 0, h * 0.35, 0, 7), cone(h * 0.22, h * 0.4, '#386b40', 0, h * 0.6, 0, 7)); }
  else { const b = ball(h * 0.3, pick(['#4f7d3a', '#5a8a3f', '#467536']), 0, h * 0.62, 0); b.scale.y = 0.9; g.add(b); }
  return at(g, x, 0, z);
}
export function civilCar(color = pick(['#c23b3b', '#3b6cc2', '#e0e0e0', '#2f2f2f', '#8a8f98', '#d9b43a', '#3a8a5a']), o = {}) {
  const g = car(color, { lights: false });
  if (o.crash) { g.children[0].scale.z = 0.82; g.children[0].position.z = -0.35; g.rotation.z = 0.04; }
  if (o.toit) g.rotation.z = Math.PI;
  if (o.cote) { g.rotation.z = Math.PI / 2; g.position.y = 0.9; }
  return g;
}
export function truck(color = '#d9d9d9', o = {}) {
  const g = new T.Group();
  g.add(box(2.5, 2.6, 2.2, o.cab || '#3b6cc2', 0, 0.6, 5)); glass(g, 2.3, 0.8, 0.06, 0, 1.9, 6.11);
  g.add(box(2.6, 3.2, 10, color, 0, 0.7, -1.5));
  wheels(g, 12, 2.5, 0.5, 3);
  if (o.cote) { g.rotation.z = Math.PI / 2 * 0.98; g.position.y = 1.3; }
  return g;
}
export function bus() {
  const g = new T.Group(); g.add(box(2.5, 2.7, 12, '#e0e6ee', 0, 0.4, 0)); g.add(box(2.52, 0.9, 11.6, '#263445', 0, 1.6, 0)); g.add(box(2.52, 0.2, 12, '#2f7dd1', 0, 0.9, 0)); wheels(g, 12, 2.5, 0.5); return g;
}
export function tractor() {
  const g = new T.Group(); g.add(box(1.6, 1.2, 3, '#2f8a3a', 0, 0.7, 0)); g.add(box(1.5, 1.4, 1.4, '#2f8a3a', 0, 1.9, -0.6)); glass(g, 1.52, 1, 1.2, 0, 2.05, -0.6);
  for (const [x, z, r] of [[-1, -0.9, 0.85], [1, -0.9, 0.85], [-0.95, 1.1, 0.5], [0.95, 1.1, 0.5]]) { const w = cyl(r, r, 0.45, '#151515', x, r, z, 12); w.rotation.z = Math.PI / 2; w.position.y = r; g.add(w); }
  return g;
}
export function bike(moto = false) {
  const g = new T.Group(); for (const z of [-0.6, 0.6]) { const w = cyl(moto ? 0.33 : 0.35, moto ? 0.33 : 0.35, moto ? 0.16 : 0.05, '#151515', 0, 0, z, 14); w.rotation.z = Math.PI / 2; w.position.y = 0.35; g.add(w); }
  g.add(box(0.1, 0.1, 1.2, moto ? '#c23b3b' : '#3b6cc2', 0, 0.7, 0)); if (moto) g.add(box(0.3, 0.35, 0.8, '#c23b3b', 0, 0.6, 0));
  return g;
}
export function animal(kind) {
  const g = new T.Group();
  const spec = { vache: ['#f2f2f2', 1.4, 2.2, 1.3, '#2a2a2a'], taureau: ['#1c1a19', 1.3, 2.2, 1.3], cheval: ['#7a4a26', 1.3, 2.1, 1.5], sanglier: ['#4a3b2e', 0.7, 1.3, 0.6], chien: ['#a87a4a', 0.45, 0.8, 0.45], chat: ['#e39b4a', 0.28, 0.5, 0.25], perroquet: ['#2fbf4a', 0.2, 0.3, 0.1] }[kind] || ['#a87a4a', 0.45, 0.8, 0.45];
  const [col, h, len, leg, spot] = spec;
  g.add(box(h * 0.7, h * 0.6, len, col, 0, leg, 0));
  g.add(box(h * 0.45, h * 0.45, h * 0.5, col, 0, leg + h * 0.35, len / 2 + h * 0.15));
  if (spot) g.add(box(h * 0.72, h * 0.3, len * 0.4, spot, 0, leg + 0.15, -0.2));
  if (kind === 'taureau' || kind === 'vache') g.add(box(0.9, 0.08, 0.08, '#e8e0cc', 0, leg + h * 0.8, len / 2 + 0.3));
  if (kind === 'perroquet') { g.children.length = 0; g.add(ball(0.13, '#2fbf4a', 0, 0.13, 0), ball(0.08, '#e33', 0, 0.28, 0.05), box(0.05, 0.25, 0.08, '#2f7dd1', 0, 0, -0.15)); return g; }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(h * 0.15, leg, h * 0.15, col, (x * h * 0.22), 0, (z * len * 0.38)));
  return g;
}
export function snake() { const g = new T.Group(); for (let i = 0; i < 9; i++) g.add(ball(0.06, '#5a6b2a', Math.sin(i * 0.9) * 0.15, 0.06, i * 0.1)); return g; }
export function guepes() { const g = new T.Group(); const n = ball(0.35, '#b8a27a'); n.scale.y = 1.3; g.add(n); g.userData.bees = []; for (let i = 0; i < 14; i++) { const b = ball(0.05, '#2a2410'); g.add(b); g.userData.bees.push(b); } return g; }
export function fence(len, x, z, ry = 0, col = '#8b5a2b') { const g = new T.Group(); g.add(box(len, 0.08, 0.08, col, 0, 0.9, 0), box(len, 0.08, 0.08, col, 0, 0.5, 0)); for (let i = 0; i <= len; i += 2) g.add(box(0.12, 1.1, 0.12, col, -len / 2 + i, 0, 0)); return at(g, x, 0, z, ry); }
export function tape(points) { // rubalise / cordon de sécurité
  const g = new T.Group();
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i], [x2, z2] = points[(i + 1) % points.length], d = Math.hypot(x2 - x1, z2 - z1);
    const b = box(d, 0.06, 0.02, i % 2 ? '#d8232a' : '#f4f4f4', 0, 0.95, 0); const s = new T.Group(); s.add(b); s.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); s.rotation.y = -Math.atan2(z2 - z1, x2 - x1); g.add(s);
    g.add(cyl(0.05, 0.05, 1, '#f4f4f4', x1, 0, z1, 6));
  }
  return g;
}
export function lamp(x, z) { return group(cyl(0.07, 0.09, 5, '#4a4f55', x, 0, z, 6), box(0.5, 0.15, 0.3, '#4a4f55', x, 5, z)); }
export function stretcher() { return group(box(0.6, 0.12, 2, '#d9dde2', 0, 0.75, 0), box(0.58, 0.1, 1.9, '#ff7a1a', 0, 0.87, 0), box(0.05, 0.75, 0.05, '#8a8f98', -0.25, 0, -0.8), box(0.05, 0.75, 0.05, '#8a8f98', 0.25, 0, 0.8), box(0.05, 0.75, 0.05, '#8a8f98', 0.25, 0, -0.8), box(0.05, 0.75, 0.05, '#8a8f98', -0.25, 0, 0.8)); }
export function boat() { const g = new T.Group(); const h = box(2, 0.6, 4.4, '#2d2d33', 0, 0, 0); g.add(h, box(1.6, 0.25, 0.6, '#ff7a1a', 0, 0.6, -1.8), box(0.3, 0.5, 0.4, '#1b1c1f', 0, 0.4, -2.2)); return g; }
export function tent(col) { const g = new T.Group(); const c = cone(1.3, 1.5, col || pick(['#2f7dd1', '#e8a33a', '#3aa05a', '#d8232a']), 0, 0, 0, 4); c.rotation.y = Math.PI / 4; g.add(c); return g; }
export function parasol(x, z) { const g = group(cyl(0.04, 0.04, 2.2, '#ddd', 0, 0, 0, 6), cone(1.2, 0.5, pick(['#d8232a', '#f4f4f4', '#2f7dd1']), 0, 2, 0, 8)); g.add(box(0.8, 0.05, 0.8, '#ddd', 0, 0.75, 0)); return at(g, x, 0, z); }

// ---------- Effets : feu, fumée, eau, étincelles ----------
export function fire(size = 1) {
  const g = new T.Group(); g.userData.flames = [];
  const n = Math.max(3, Math.round(5 * size));
  for (let i = 0; i < n; i++) {
    const f = cone(rnd(0.25, 0.45) * size, rnd(0.9, 1.6) * size, pick(['#ff5a0a', '#ff8c1a', '#ffb52e']), rnd(-0.5, 0.5) * size, 0, rnd(-0.5, 0.5) * size, 6, { emissive: '#ff5a0a', emissiveIntensity: 0.9, transparent: true, opacity: 0.9 });
    g.add(f); g.userData.flames.push(f); f.userData.base = f.scale.y;
  }
  const light = new T.PointLight('#ff7a1a', 3 * size, 12 * size, 1.5); light.position.y = 1.2 * size; g.add(light); g.userData.light = light;
  g.userData.size = size; g.userData.level = 1; // 1 = feu développé, 0 = éteint
  return g;
}
export function updateFire(f, dt) {
  const u = f.userData, lv = Math.max(0, u.level);
  for (const fl of u.flames) { const k = lv * (0.75 + Math.random() * 0.5); fl.scale.set(Math.max(0.01, lv), Math.max(0.01, k), Math.max(0.01, lv)); fl.visible = lv > 0.02; }
  u.light.intensity = lv * 3 * u.size * (0.7 + Math.random() * 0.6);
}
// Fumée : petites boules qui montent, grossissent et s'effacent
export function smoke(rate = 1, color = '#4a4a4a', spread = 1) {
  const g = new T.Group(); g.userData = { parts: [], rate, color, spread, acc: 0, on: true };
  return g;
}
const smokeGeo = new T.SphereGeometry(1, 8, 6);
export function updateSmoke(s, dt, wind = [0.6, 0]) {
  const u = s.userData;
  if (u.on) { u.acc += dt * 6 * u.rate; while (u.acc > 1) { u.acc--; const m = new T.Mesh(smokeGeo, new T.MeshLambertMaterial({ color: u.color, transparent: true, opacity: 0.55, depthWrite: false })); m.position.set(rnd(-0.4, 0.4) * u.spread, 0, rnd(-0.4, 0.4) * u.spread); m.scale.setScalar(0.4 * u.spread); m.userData.life = 0; s.add(m); u.parts.push(m); } }
  for (let i = u.parts.length - 1; i >= 0; i--) {
    const p = u.parts[i]; p.userData.life += dt;
    p.position.y += dt * (1.6 + u.spread * 0.4); p.position.x += dt * wind[0] * p.userData.life; p.position.z += dt * wind[1] * p.userData.life;
    p.scale.setScalar((0.4 + p.userData.life * 0.5) * u.spread); p.material.opacity = Math.max(0, 0.55 - p.userData.life * 0.09);
    if (p.userData.life > 6) { s.remove(p); p.material.dispose(); u.parts.splice(i, 1); }
  }
}
// Jet d'eau d'une lance : de (a) vers (b)
const dropGeo = new T.SphereGeometry(0.09, 5, 4), dropMat = new T.MeshLambertMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.8 });
export function jet() { const g = new T.Group(); g.userData = { drops: [], acc: 0, from: new T.Vector3(), to: new T.Vector3(), on: false }; return g; }
export function updateJet(j, dt) {
  const u = j.userData;
  if (u.on) { u.acc += dt * 40; while (u.acc > 1) { u.acc--; const d = new T.Mesh(dropGeo, dropMat); d.userData.t = 0; d.userData.j = [rnd(-0.3, 0.3), rnd(-0.3, 0.3)]; j.add(d); u.drops.push(d); } }
  for (let i = u.drops.length - 1; i >= 0; i--) {
    const d = u.drops[i]; d.userData.t += dt * 1.4; const t = d.userData.t;
    if (t >= 1) { j.remove(d); u.drops.splice(i, 1); continue; }
    d.position.lerpVectors(u.from, u.to, t); d.position.y += Math.sin(t * Math.PI) * (1.2 + u.from.distanceTo(u.to) * 0.08); d.position.x += d.userData.j[0] * t; d.position.z += d.userData.j[1] * t;
  }
}
export function sparks() { const g = new T.Group(); g.userData.parts = []; for (let i = 0; i < 12; i++) { const p = ball(0.04, '#ffe36a', 0, 0, 0, { emissive: '#ffd21f', emissiveIntensity: 1 }); g.add(p); g.userData.parts.push(p); } return g; }
export function updateSparks(s, dt) { for (const p of s.userData.parts) { if (!p.userData.v || p.position.y < 0) { p.position.set(0, 0.2, 0); p.userData.v = [rnd(-1.5, 1.5), rnd(1, 3), rnd(-1.5, 1.5)]; } p.userData.v[1] -= dt * 9; p.position.x += p.userData.v[0] * dt; p.position.y += p.userData.v[1] * dt; p.position.z += p.userData.v[2] * dt; } }
