// Décors de la vue 3D. Chaque décor renvoie :
//   root  : l'objet 3D ;
//   road  : { z, x0 } la route par laquelle arrivent les engins (le long de l'axe x, depuis x0) ;
//   park  : places de stationnement [x, z, rotation] dans l'ordre de remplissage ;
//   spots : points utiles (victime, porte, intérieur, fenêtre, feu, hélico…) ;
//   inside: { door, enter, y } si les secours doivent entrer dans un bâtiment (porte -> pièce visible).
import { T, box, cyl, ball, cone, plane, group, at, tree, civilCar, lamp, fence, rnd, pick, C, stretcher, tent, parasol, animal, bus, truck, tractor } from './kit.js';

const H = Math.PI / 2;
const roadX = (g, z, w = 7, len = 160, o = {}) => {
  g.add(plane(len, w, o.color || C.route, 0, 0.02, z));
  if (o.lines !== false) for (let x = -len / 2; x < len / 2; x += 6) g.add(plane(3, 0.18, C.ligne, x, 0.03, z));
  if (o.walk) { g.add(box(len, 0.15, o.walk, C.trottoir, 0, 0, z - w / 2 - o.walk / 2), box(len, 0.15, o.walk, C.trottoir, 0, 0, z + w / 2 + o.walk / 2)); }
};
const windows = (g, w, floors, z, x0 = 0, fh = 3, skip = () => false, col = '#263445') => {
  for (let f = 0; f < floors; f++) for (let x = -w / 2 + 1.5; x < w / 2 - 0.5; x += 3) if (!skip(f, x + x0)) g.add(box(1.4, 1.5, 0.1, col, x0 + x, f * fh + 0.9, z));
};
function sofa(x, z, ry = 0, col = '#6b4c9a') { return at(group(box(2, 0.45, 0.9, col, 0, 0, 0), box(2, 0.5, 0.25, col, 0, 0.45, -0.33), box(0.25, 0.3, 0.9, col, -0.9, 0.45, 0), box(0.25, 0.3, 0.9, col, 0.9, 0.45, 0)), x, 0, z, ry); }
function table(x, z, w = 1.4, d = 0.9) { return group(box(w, 0.06, d, C.bois, x, 0.74, z), box(0.08, 0.74, 0.08, C.bois, x - w / 2 + 0.1, 0, z - d / 2 + 0.1), box(0.08, 0.74, 0.08, C.bois, x + w / 2 - 0.1, 0, z + d / 2 - 0.1), box(0.08, 0.74, 0.08, C.bois, x - w / 2 + 0.1, 0, z + d / 2 - 0.1), box(0.08, 0.74, 0.08, C.bois, x + w / 2 - 0.1, 0, z - d / 2 + 0.1)); }
function bed(x, z, ry = 0) { return at(group(box(1.6, 0.5, 2.1, '#f0f0f0', 0, 0, 0), box(1.62, 0.12, 1.4, '#5a7dbf', 0, 0.5, 0.3), box(1.6, 0.9, 0.1, C.bois, 0, 0, -1.05)), x, 0, z, ry); }
function kitchen(x, z, len = 3, ry = 0) { return at(group(box(len, 0.9, 0.65, '#f2f2f2', 0, 0, 0), box(len, 0.05, 0.67, '#3a3d42', 0, 0.9, 0), box(0.7, 0.05, 0.5, '#1b1c1f', len / 2 - 0.6, 0.95, 0), box(len, 0.7, 0.35, '#f2f2f2', 0, 1.7, -0.15)), x, 0, z, ry); }
function shelf(x, z, len = 4, ry = 0) { const g = group(box(len, 1.8, 0.6, '#d9d9d9', 0, 0, 0)); for (let y = 0.35; y < 1.8; y += 0.45) for (let i = -len / 2 + 0.3; i < len / 2; i += 0.45) g.add(box(0.35, 0.3, 0.4, pick(['#d8232a', '#2f7dd1', '#f2c230', '#3aa05a', '#f4f4f4', '#e8a33a']), i, y, 0.05)); return at(g, x, 0, z, ry); }
// Pièce vue en coupe : sol, murs du fond et de côté, mur de devant bas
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
  const cutY = o.flat === 'etage' ? 3 : 0, cut = !!o.flat;
  // volume de l'immeuble, avec un trou à l'avant pour l'appartement vu en coupe
  if (!cut) g.add(box(W, floors * 3, D, C.mur2, 0, 0, z0));
  else {
    // l'immeuble avec une ouverture : l'appartement de gauche (à l'étage choisi) est vu en coupe
    if (cutY > 0) g.add(box(W, cutY, D, C.mur2, 0, 0, z0));
    g.add(box(11, floors * 3 - cutY, D, C.mur2, 4.5, cutY, z0)); // au-dessus de l'appartement ouvert : rien (vue d'en haut)
  }
  if (cut) {
    const cx = -5.5; // l'appartement ouvert (moitié gauche)
    const r = room(9, D - 0.4, cutY + 0.2, o.floor || '#c9a27a', '#efe6d6'); r.position.set(cx, cutY + 0.2, z0 + 0.2); g.add(r);
    const furn = group(sofa(-8, -5.6), table(-4.5, -3.2), kitchen(-2.8, -6.4, 2.6), box(1, 1.3, 0.4, '#3a3d42', -9.2, 0, -3.5), box(0.15, 2.8, 3.5, '#efe6d6', -1.4, 0, -4.9));
    furn.position.y = cutY + 0.2; g.add(furn);
    const lamp1 = new T.PointLight('#fff1d6', 2.2, 14, 1.2); lamp1.position.set(cx, cutY + 3.5, z0 + 1); g.add(lamp1); // plafonnier : l'intérieur est bien éclairé
  }
  if (cut) g.add(box(11.6, 0.4, D + 0.6, C.toit2, 4.5, floors * 3, z0)); else g.add(box(W + 0.6, 0.4, D + 0.6, C.toit2, 0, floors * 3, z0));
  windows(g, W, floors, z0 + D / 2 + 0.03, 0, 3, (f, x) => (cut && f >= cutY / 3 && x < -0.8) || (f === 0 && Math.abs(x - 3) < 1.6));
  g.add(box(2, 2.4, 0.15, '#5a3b22', 3, 0, z0 + D / 2 + 0.05)); // porte d'entrée
  g.add(box(3, 0.1, 1.5, C.gris, 3, 2.6, z0 + D / 2 + 0.75)); // auvent
  // balcons
  for (let f = 1; f < floors; f++) for (const x of [5.5, 8.5]) g.add(box(2.2, 0.12, 1, C.mur3, x, f * 3, z0 + D / 2 + 0.5), box(2.2, 0.8, 0.06, C.mur3, x, f * 3, z0 + D / 2 + 1));
  // rue
  roadX(g, 9.5, 7, 160, { walk: 0 }); g.add(box(160, 0.15, 4.5, C.trottoir, 0, 0, z0 + D / 2 + 2.25));
  g.add(box(160, 0.15, 4, C.trottoir, 0, 0, 15));
  for (const x of [-30, -12, 16, 32]) g.add(lamp(x, 3.5));
  for (const x of [-26, 24, 40]) g.add(at(civilCar(), x, 0, 12.2, H));
  // immeubles voisins et de l'autre côté
  for (const [x, w, f, c] of [[-24, 12, 5, C.mur], [24, 12, 3, C.mur3], [-40, 14, 4, C.mur3], [40, 14, 5, C.mur2]]) { g.add(box(w, f * 3, 10, c, x, 0, z0)); windows(g, w, f, z0 + 5.03, x); }
  const across = new T.Group(); g.add(across); g.userData.occ = [{ o: across, side: 1, at: 14 }];
  for (const [x, w, f, c] of [[-20, 16, 4, C.mur3], [0, 18, 5, C.mur], [20, 16, 3, C.mur2]]) { across.add(box(w, f * 3, 8, c, x, 0, 21)); }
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
  const g = new T.Group(), W = 11, D = 8, z0 = -3, cut = o.cut !== false;
  g.add(plane(70, 34, C.herbe2, 0, 0.015, -4));
  if (cut) {
    const r = room(W, D, 0.2, o.floor || '#c9a27a', C.mur); r.position.set(0, 0.2, z0); g.add(r);
    const l = new T.PointLight('#fff1d6', 1.6, 16, 1.2); l.position.set(0, 3, z0); g.add(l);
    g.add(box(0.15, 2.8, D / 2, '#efe6d6', 1.2, 0.2, z0 - D / 4)); // cloison
    g.add(sofa(-3, z0 - 2.6), table(-2.8, z0 + 0.6), kitchen(3.6, z0 - 3.5, 3), bed(3.6, z0 + 0.4, 0), table(3.8, z0 - 1.4, 1, 0.7));
    g.add(box(1, 1.4, 0.4, '#3a3d42', -5, 0.2, z0 - 3.5)); // meuble tv
  } else {
    g.add(box(W, 3, D, C.mur, 0, 0, z0));
    g.add(box(1.2, 2.2, 0.1, '#5a3b22', -2, 0, z0 + D / 2 + 0.02)); windows(g, W, 1, z0 + D / 2 + 0.03, 0.6, 3, (f, x) => Math.abs(x + 2) < 1);
    const roof = cone(W * 0.78, 3, o.toit || C.toit, 0, 3, z0, 4); roof.rotation.y = Math.PI / 4; roof.scale.z = D / W; g.add(roof); g.userData.roof = roof;
    g.add(box(0.8, 1.6, 0.8, '#8a5a4a', 3, 4, z0 - 1)); // cheminée
    if (o.toitAbime) { roof.rotation.z = 0.08; for (let i = 0; i < 8; i++) g.add(at(box(0.8, 0.05, 0.5, C.toit, 0, 0, 0), rnd(-8, 8), 0.05, rnd(2, 8), rnd(0, 3))); }
  }
  if (o.garage) { g.add(box(5, 2.8, 6, C.mur2, 9, 0, z0 + 1)); g.add(box(3.5, 2.2, 0.1, '#c0c4c9', 9, 0, z0 + 4.02)); }
  if (o.piscine) { g.add(box(8, 0.2, 4, '#e9e9e9', -14, 0, z0 - 1), plane(7.2, 3.2, '#3fb4e0', -14, 0.22, z0 - 1, { transparent: true, opacity: 0.85 })); }
  if (o.chantier) { for (let x = -5; x <= 5; x += 2.5) g.add(box(0.1, 6, 0.1, '#c0c4c9', x, 0, z0 + D / 2 + 1)); g.add(box(11, 0.1, 1, C.bois, 0, 3, z0 + D / 2 + 1)); }
  // jardin, haie, allée, route
  g.add(fence(30, 0, 7.5, 0, '#e2e2e2'));
  g.add(plane(3, 10, '#b8b0a0', -2, 0.025, 3));
  for (const [x, z] of [[-12, 2], [-16, -8], [13, -8], [15, 3], [-9, -10]]) g.add(tree(rnd(4, 6), x, z));
  roadX(g, 12, 7, 160, { lines: true }); g.add(box(160, 0.15, 2, C.trottoir, 0, 0, 7.7 + 0.8));
  for (const [x, z] of [[-30, -4], [30, -4]]) { g.add(box(10, 3, 8, pick([C.mur, C.mur3]), x, 0, z)); const r = cone(8, 2.6, C.toit, x, 3, z, 4); r.rotation.y = Math.PI / 4; g.add(r); }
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
  roadX(g, 0, 7, 160, { walk: 4 });
  const sh = ['#c23b3b', '#2f7dd1', '#3aa05a', '#e8a33a', '#6b4c9a'];
  g.userData.occ = [];
  for (const side of [-1, 1]) { const row = new T.Group(); g.add(row); g.userData.occ.push({ o: row, side, at: 9 }); for (let x = -56; x <= 56; x += 14) {
    const f = 3 + Math.floor(Math.random() * 3), z = side * 12;
    row.add(box(13.6, f * 3, 9, pick([C.mur, C.mur2, C.mur3]), x, 0, z));
    row.add(box(12, 2.6, 0.1, '#263445', x, 0.2, z - side * 4.52)); row.add(box(13, 0.6, 0.8, pick(sh), x, 2.9, z - side * 4.9));
    windows(row, 13.6, f, z - side * 4.53, x, 3, (fl) => fl === 0);
  } }
  for (let x = -50; x <= 50; x += 16) { g.add(lamp(x, 5.2)); g.add(tree(4, x + 8, -5.5)); }
  for (const x of [-36, -20, 26, 42]) g.add(at(civilCar(), x, 0, -2.2, H));
  if (o.terrasse) for (let i = 0; i < 4; i++) { g.add(table(-6 + i * 3, 6, 0.8, 0.8), parasol(-6 + i * 3, 6)); }
  if (o.abribus) { g.add(box(4, 0.1, 1.6, '#c0c4c9', 10, 2.5, 5.5), box(4, 2.4, 0.05, '#9cc7e6', 10, 0, 6.3, { transparent: true, opacity: 0.5 }), box(3, 0.45, 0.4, '#555', 10, 0, 6)); }
  if (o.foule) for (let i = 0; i < (o.foule || 0); i++) g.add(at(new T.Group(), 0, 0, 0)); // foule ajoutée par la mission
  return {
    root: g, road: { z: -1.75, x0: -80 },
    park: [[-5, -1.75, H], [7, -1.75, H], [19, -1.75, H], [-17, -1.75, H], [31, -1.75, H], [-5, 1.75, H], [7, 1.75, H], [19, 1.75, H], [-17, 1.75, H], [-29, 1.75, H]],
    spots: { victim: [2, 0.15, 5], door: [-14, 0.15, 7.2], front: [2, 0.15, 5.5], street: [0, 0, 0], shop: [0, 0, 8], cordon: [[-10, -3.5], [12, -3.5], [12, 7.5], [-10, 7.5]] },
    focus: [2, 1, 3], cam: [14, 12, 20],
  };
}

// ---------- Route de campagne ----------
export function route(o = {}) {
  const g = new T.Group();
  g.add(plane(160, 60, C.herbe, 0, 0.012, -34), plane(160, 60, C.herbe2, 0, 0.012, 34));
  roadX(g, 0, 7, 160, { lines: true });
  g.add(plane(160, 1, '#9c8f6a', 0, 0.018, -4), plane(160, 1, '#9c8f6a', 0, 0.018, 4));
  for (let x = -70; x < 70; x += 9) { if (Math.abs(x) > 8) g.add(tree(rnd(5, 7), x + rnd(-2, 2), -8 - rnd(0, 4))); }
  for (let x = -70; x < 70; x += 14) g.add(tree(rnd(4, 6), x, 14 + rnd(0, 10), pick(['feuillu', 'pin'])));
  for (let x = -60; x < 60; x += 4) g.add(box(0.1, 0.7, 0.1, '#f4f4f4', x, 0, 4.3));
  if (o.arbre !== false) g.add(tree(7, 5, 6.5)); // l'arbre du bord de route
  if (o.champ) g.add(plane(60, 30, '#d8c36a', -20, 0.02, 25));
  return {
    root: g, road: { z: -1.75, x0: -80 },
    park: [[-12, -1.75, H], [-24, -1.75, H], [16, 1.75, -H], [-36, -1.75, H], [28, 1.75, -H], [-12, 1.75, H], [-24, 1.75, H], [40, 1.75, -H], [-48, -1.75, H], [52, 1.75, -H]],
    spots: { victim: [3, 0, 3.8], crash: [4, 0, 4.6], street: [0, 0, 0], tree: [5, 0, 6.5], cordon: [[-40, -4], [40, -4], [40, 4.6], [-40, 4.6]] },
    focus: [2, 1, 2], cam: [16, 11, 20],
  };
}

// ---------- Voie rapide / autoroute ----------
export function autoroute(o = {}) {
  const g = new T.Group();
  g.add(plane(200, 80, C.herbe, 0, 0.012, 0));
  g.add(plane(200, 8, C.route, 0, 0.02, -5), plane(200, 8, C.route, 0, 0.02, 5));
  for (let x = -100; x < 100; x += 6) { g.add(plane(3, 0.18, C.ligne, x, 0.03, -5), plane(3, 0.18, C.ligne, x, 0.03, 5)); }
  g.add(box(200, 0.8, 0.4, '#b0b4b8', 0, 0, 0));
  for (const z of [-9.3, 9.3]) g.add(box(200, 0.6, 0.15, '#b0b4b8', 0, 0.2, z));
  for (let x = -90; x < 90; x += 12) { g.add(tree(rnd(5, 7), x, -14 - rnd(0, 6), 'pin'), tree(rnd(5, 7), x + 6, 14 + rnd(0, 6))); }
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
  const big = kind === 'supermarche' || kind === 'salle', W = big ? 24 : 14, D = big ? 16 : 10, z0 = big ? -6 : -3;
  const r = room(W, D, 0.2, kind === 'salle' ? '#3a2d2d' : '#d8d8d8', kind === 'salle' ? '#4a3a3a' : '#efe9df', { front: false }); r.position.set(0, 0.2, z0); g.add(r);
  const l = new T.PointLight('#fff6e6', 2, W * 1.4, 1.2); l.position.set(0, 3, z0); g.add(l);
  g.add(box(W, 0.6, 0.2, '#3a3d42', 0, 0.2, z0 + D / 2)); // bas de vitrine
  g.add(box(W, 0.8, 0.5, o.enseigne || '#c8102e', 0, 3.2, z0 + D / 2)); // enseigne
  if (kind === 'supermarche') { for (let x = -9; x <= 9; x += 4.5) g.add(shelf(x, z0 - 1, 7, H)); g.add(box(1.4, 1, 3, '#555', 8, 0.2, z0 + 5)); }
  else if (kind === 'bijouterie') { for (let x = -4; x <= 4; x += 4) g.add(box(2.6, 1, 0.8, '#f2f2f2', x, 0.2, z0), box(2.5, 0.3, 0.75, '#9cc7e6', x, 1.2, z0, { transparent: true, opacity: 0.6 })); }
  else if (kind === 'bar') { g.add(box(6, 1.1, 0.8, C.bois, -2, 0.2, z0 - 2.5)); for (let i = 0; i < 3; i++) g.add(table(2 + i * 1.5, z0 + 1.5, 0.8, 0.8)); }
  else if (kind === 'salle') { g.add(box(W - 4, 1.2, 4, '#1b1c1f', 0, 0.2, z0 - D / 2 + 2.2)); for (const x of [-6, 6]) g.add(box(1, 3, 1, '#222', x, 1.4, z0 - D / 2 + 1)); }
  else { g.add(shelf(-4, z0 - 3.6, 5), shelf(3, z0 - 3.6, 5), box(2.4, 1, 0.8, C.bois, 4, 0.2, z0 + 1.5)); }
  roadX(g, z0 + D / 2 + 10, 7, 160, { walk: 0 }); g.add(box(160, 0.15, 6.5, C.trottoir, 0, 0, z0 + D / 2 + 3.25));
  for (const x of [-(W / 2 + 7), W / 2 + 7]) { g.add(box(12, 9, 10, pick([C.mur, C.mur3]), x, 0, z0)); windows(g, 12, 3, z0 + 5.03, x); }
  for (const x of [-30, 30]) g.add(lamp(x, z0 + D / 2 + 6));
  const rz = z0 + D / 2 + 10;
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
  g.add(plane(200, 200, ground, 0, 0.01, 0));
  // chemin / petite route en bordure par où arrivent les engins
  const rz = k === 'plage' ? 26 : 32;
  roadX(g, rz, 6, 200, { lines: false, color: k === 'ferme' || k === 'champ' ? '#8a7a5a' : '#5a5d62' });
  const spots = { victim: [0, 0, 0], street: [0, 0, rz], heli: [-14, 0, 12], trail: [[-4, rz - 3], [-6, 18], [-2, 8], [0, 2]] };
  if (k === 'foret' || k === 'camping' || k === 'chasse') {
    for (let i = 0; i < 90; i++) { const a = rnd(0, 6.28), d = rnd(9, 70); const x = Math.cos(a) * d, z = Math.sin(a) * d; if (z > rz - 6 && z < rz + 6) continue; if (Math.hypot(x + 14, z - 12) < 8) continue; g.add(tree(rnd(5, 10), x, z, pick(['pin', 'pin', 'feuillu']))); }
    g.add(plane(2, 30, '#9c8a64', -4, 0.02, 16));
    if (k === 'camping') for (let i = 0; i < 10; i++) g.add(at(tent(), rnd(-20, 20), 0, rnd(-20, -4), rnd(0, 3)));
  }
  if (k === 'montagne' || k === 'falaise') {
    for (let i = 0; i < 18; i++) { const x = rnd(-80, 80), z = rnd(-90, -25), h = rnd(18, 45); g.add(cone(rnd(14, 26), h, pick(['#8c8478', '#7d766b', '#948c7f']), x, 0, z, 6)); if (h > 30) g.add(cone(rnd(5, 8), h * 0.3, C.neige, x, h * 0.72, z, 6)); }
    for (let i = 0; i < 30; i++) g.add(at(box(rnd(0.6, 2), rnd(0.4, 1.4), rnd(0.6, 2), C.roche), rnd(-30, 30), 0, rnd(-20, 20), rnd(0, 3)));
    for (let i = 0; i < 25; i++) { const x = rnd(-50, 50), z = rnd(-20, 20); if (Math.hypot(x + 14, z - 12) > 8 && Math.hypot(x, z) > 5) g.add(tree(rnd(4, 7), x, z, 'pin')); }
    g.add(plane(1.6, 40, '#a89878', -3, 0.02, 14));
    if (k === 'falaise') { g.add(box(40, 22, 8, '#9a9084', 0, 0, -8)); for (let i = 0; i < 10; i++) g.add(at(box(rnd(2, 5), rnd(3, 8), 2, '#8a8074'), rnd(-18, 18), rnd(0, 14), -3.8, rnd(-0.3, 0.3))); spots.victim = [0, 0, -2.5]; spots.wall = [0, 0, -3.6]; }
  }
  if (k === 'plage') {
    g.add(plane(200, 120, C.eau, 0, 0.03, -70, { transparent: true, opacity: 0.92 }));
    for (let i = 0; i < 8; i++) { g.add(parasol(rnd(-40, 40), rnd(0, 16))); }
    g.add(box(2, 2.2, 2, '#f2f2f2', 14, 0, 6), box(2.4, 0.2, 2.4, '#d8232a', 14, 2.2, 6), cyl(0.1, 0.1, 5, '#ddd', 16, 0, 6, 6)); // poste de secours
    spots.victim = [2, 0, -22]; spots.shore = [2, 0, -9]; spots.water = true; spots.heli = [-14, 0, 10];
  }
  if (k === 'riviere' || k === 'lac') {
    g.add(plane(200, 26, C.eau, 0, 0.05, -14, { transparent: true, opacity: 0.92 }));
    g.add(plane(200, 2, '#8a7a5a', 0, 0.04, -0.5));
    for (let x = -80; x < 80; x += 10) { g.add(tree(rnd(5, 8), x + rnd(-3, 3), rnd(4, 16), 'feuillu'), tree(rnd(5, 8), x, -32 - rnd(0, 8))); }
    if (k === 'riviere') { g.add(box(6, 0.5, 30, '#9a9084', 30, 1.6, -14), box(0.5, 1.6, 1, '#9a9084', 30, 0, -3), box(0.5, 1.6, 1, '#9a9084', 30, 0, -25)); }
    spots.victim = [0, 0, -12]; spots.shore = [0, 0, 1]; spots.water = true;
  }
  if (k === 'champ' || k === 'ferme' || k === 'taureaux') {
    for (let x = -60; x < 60; x += 20) g.add(plane(18, 40, pick(['#c9b85a', '#a8b85a', '#8a9a4a', '#d8c36a']), x, 0.015, -20));
    if (k !== 'champ') {
      g.add(box(14, 6, 9, '#a0522d', 16, 0, -6)); const r = cone(10.5, 3.5, '#5c5f66', 16, 6, -6, 4); r.rotation.y = Math.PI / 4; r.scale.z = 0.65; g.add(r);
      g.add(box(8, 3, 6, C.mur, -16, 0, -8)); const r2 = cone(6, 2.4, C.toit, -16, 3, -8, 4); r2.rotation.y = Math.PI / 4; g.add(r2);
      for (let i = 0; i < 6; i++) { const b = cyl(0.8, 0.8, 1.2, '#d9b84a', rnd(0, 10), 0, rnd(6, 14), 12); b.rotation.z = H; b.position.y = 0.8; g.add(b); }
    }
    if (k === 'taureaux') { g.add(fence(40, 0, -14), fence(40, 0, 14), fence(28, -20, 0, H), fence(28, 20, 0, H)); for (let i = 0; i < 6; i++) g.add(at(animal('taureau'), rnd(-15, 15), 0, rnd(-10, -3), rnd(0, 6))); }
    for (let x = -60; x < 60; x += 15) g.add(tree(rnd(5, 7), x, 20 + rnd(0, 4)));
  }
  return {
    root: g, road: { z: rz, x0: -95 },
    park: [[-4, rz, H], [8, rz, H], [-16, rz, H], [20, rz, H], [-28, rz, H], [32, rz, H], [-40, rz, H], [44, rz, H], [-52, rz, H], [56, rz, H]],
    spots, far: true,
    focus: [0, 1, spots.victim[2] + 2], cam: [16, 14, spots.victim[2] + 24],
  };
}

export const DECORS = { immeuble, maison, rue, route, autoroute, commerce, nature };
