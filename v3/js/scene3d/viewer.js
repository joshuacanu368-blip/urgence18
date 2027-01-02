// Vue 3D d'une intervention (chargée seulement quand on clique sur « 🎥 Voir en 3D »).
// La scène suit le jeu EN TEMPS RÉEL : à l'ouverture, on rejoue en accéléré ce qui s'est déjà passé
// (un hélico arrivé il y a 2 min est déjà posé, ses équipiers déjà auprès de la victime) ; ensuite chaque
// engin arrive au moment où il arrive dans le jeu. Les engins roulent sur une voie libre (ils ne se traversent
// pas), les personnes s'évitent et contournent les véhicules. Chaque équipier a son rôle : le chef passe les
// messages radio un peu à l'écart, un autre remplit la fiche sur la tablette, d'autres vont chercher le sac
// à l'arrière du VSAV ou sortent de l'hélicoptère avec le matériel, déroulent les tuyaux, etc.
import * as K from './kit.js';
import { DECORS } from './decors.js';
import { recipeFor } from './missions.js';
import { dressSky, makePost } from './fx.js';

const { T, person, updatePerson, vehicle3d, label, fire, updateFire, smoke, updateSmoke, jet, updateJet, sparks, updateSparks, stretcher, plane, at, rnd, tape, boat } = K;
const ON = ['lieux', 'intervention'];
const CREW = { VSAV: 3, FPT: 4, FPTL: 4, EPA: 2, VSR: 3, CCF: 4, VL: 1, VTU: 2, VPL: 3, SMUR: 3, AMBU: 2, HELI: 3, PS: 2, BAC: 3, GEND: 2, PSIG: 3, RAID: 6 };
const KIND = { SMUR: 'smur', AMBU: 'ambu', HELI: 'smur', PS: 'police', BAC: 'police', GEND: 'gend', PSIG: 'gend', RAID: 'raid' };
const ROLE = { VSAV: 'soin', SMUR: 'soin', AMBU: 'soin', HELI: 'soin', FPT: 'feu', FPTL: 'feu', CCF: 'feu', EPA: 'echelle', VSR: 'desincar', VTU: 'travail', VPL: 'bateau', VL: 'chef', PS: 'police', BAC: 'police', GEND: 'police', PSIG: 'police', RAID: 'raid' };
const v3 = (a) => new T.Vector3(a[0], a[1] ?? 0, a[2] ?? 0);
const arr = (p) => [p.x, p.y, p.z];
const hold = (a, name) => K.holdProp?.(a.obj, name);
const sizeOf = (rec) => rec.obj.userData.size || { w: rec.type === 'HELI' ? 3 : 2.5, l: K.VEH_LEN?.[rec.type] || 5, h: 3 };

// ---------------------------------------------------------------------
// Acteurs : personnes qui se déplacent, avec une suite d'actions (aller, attendre, prendre un sac…)
// ---------------------------------------------------------------------
class Actor {
  constructor(ctx, kind, pos, o = {}) {
    this.obj = person(kind, o); this.obj.position.copy(v3(pos)); ctx.root.add(this.obj);
    this.path = []; this.speed = o.speed || 1.6; this.final = o.pose || 'stand'; this.face = null; this.wait = 0; this.hold = 0; this.q = [];
    this.obj.userData.pose = this.final; this.ctx = ctx; this.solid = true;
  }
  go(points, pose = 'stand', face = null, speed) {
    this.best = null; this.stuck = 0;
    this.path = points.map((p) => (Array.isArray(p) ? v3(p) : p)); this.final = pose; this.face = face ? (Array.isArray(face) ? v3(face) : face.clone()) : null; if (speed) this.speed = speed;
  }
  // suite d'actions : { go, pose, face, speed } | { wait, pose, face } | { prop } | { fn }
  seq(steps, front = false) { if (front) this.q.unshift(...steps); else this.q.push(...steps); return this; }
  get busy() { return this.path.length > 0 || this.hold > 0 || this.q.length > 0 || this.wait > 0; }
  get moving() { return this.path.length > 0; }
  next() {
    while (this.q.length) {
      const s = this.q.shift();
      if (s.prop !== undefined) hold(this, s.prop);
      if (s.fn) s.fn(this);
      if (s.go) { this.go(typeof s.go === 'function' ? s.go(this) : s.go, s.pose || 'stand', typeof s.face === 'function' ? s.face(this) : s.face, s.speed); return; }
      if (s.wait != null) {
        this.hold = s.wait; if (s.pose) { this.final = s.pose; this.obj.userData.pose = s.pose; }
        const f = typeof s.face === 'function' ? s.face(this) : s.face; if (f) this.lookAt(Array.isArray(f) ? v3(f) : f);
        return;
      }
    }
  }
  lookAt(p) { const o = this.obj.position; if (Math.hypot(p.x - o.x, p.z - o.z) > 0.05) this.obj.rotation.y = Math.atan2(p.x - o.x, p.z - o.z); }
  update(dt) {
    const o = this.obj, u = o.userData;
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) o.visible = true; }
    else if (this.path.length) {
      const p = this.path[0];
      if (p.hide != null) { o.visible = false; this.wait = p.hide; this.path.shift(); }
      else if (p.tp) { o.position.copy(v3(p.tp)); this.path.shift(); }
      else {
        const d = p.clone().sub(o.position); d.y = 0; const dist = d.length(), step = this.speed * dt;
        o.position.y += ((p.y ?? o.position.y) - o.position.y) * Math.min(1, dt * 4);
        // bloqué (place prise par un autre, carrosserie) : après 2 s sans avancer, il s'arrête au plus près
        if (dist < (this.best ?? 1e9) - 0.05) { this.best = dist; this.stuck = 0; } else this.stuck = (this.stuck || 0) + dt;
        if (dist <= Math.max(step, 0.05) || this.stuck > 2) { if (this.stuck <= 2) { o.position.x = p.x; o.position.z = p.z; } this.path.shift(); this.best = null; this.stuck = 0; }
        else {
          d.multiplyScalar(step / dist); o.position.add(d);
          // tourne progressivement dans le sens de la marche
          const want = Math.atan2(d.x, d.z); let da = want - o.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); o.rotation.y += da * Math.min(1, dt * 10);
        }
        u.pose = this.carrying ? 'carry2' : this.speed > 2.4 ? 'run' : 'walk';
      }
      if (!this.path.length) { u.pose = this.final; if (this.face) this.lookAt(this.face); }
    } else if (this.hold > 0) { this.hold -= dt; }
    else if (this.q.length) this.next();
    updatePerson(o, dt);
  }
  remove() { this.ctx.root.remove(this.obj); }
}

// Points en arc devant une cible (du côté de la caméra), pour placer une équipe autour d'une victime
function ring(c, i, n, r = 1.1, a0 = -1.2, a1 = 1.2) { const a = n <= 1 ? 0 : a0 + ((a1 - a0) * i) / (n - 1); return [c[0] + Math.sin(a) * r, c[1] ?? 0, c[2] + Math.cos(a) * r]; }

// ---------------------------------------------------------------------
// Construction de la scène
// ---------------------------------------------------------------------
export function buildScene(call, night = false) {
  const R = recipeFor(call.tpl, call.v || {});
  const scene = new T.Scene();
  scene.background = new T.Color(night ? '#1a2740' : R.fog ? '#c9cdd2' : '#a9cde8');
  scene.fog = new T.Fog(scene.background, R.fog ? 20 : 70, R.fog ? 70 : 220);
  scene.add(new T.HemisphereLight(night ? '#4a5a80' : '#eaf4ff', night ? '#101418' : '#5a6a4a', night ? 0.95 : 0.9));
  const sun = new T.DirectionalLight(night ? '#9fb2e0' : '#fff1d8', night ? 0.6 : 1.9); sun.position.set(30, 50, 25); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 160 }); scene.add(sun);
  scene.add(plane(460, 460, R.ground || '#6f9a4a', 0, -0.01, 0));
  const root = new T.Group(); scene.add(root);
  const decor = DECORS[R.d](R.o || {}); root.add(decor.root);
  const ctx = {
    call, R, scene, root, decor, spots: decor.spots, night, actors: [], victims: [], witnesses: [], suspects: [], hostages: [], fires: [], smokes: [], fx: [], labels: [],
    veh: {}, t: 0, fireLevel: R.fire ? (R.fire.level ?? 1) : 0, water: 0, stretchers: [], props: [],
    spot(s) { if (Array.isArray(s)) return s; const p = decor.spots[s]; return Array.isArray(p) ? p : [0, 0, 0]; },
    add(o) { root.add(o); return o; },
    label(obj, text, col, h = 2.4, scale = 0.8) { const l = label(text, col, undefined, scale); l.position.set(0, h, 0); obj.add(l); ctx.labels.push(l); return l; },
  };
  // victimes, témoins, individus, otages
  for (const d of R.v || []) {
    const a = new Actor(ctx, d.k || 'civil', ctx.spot(d.at || 'victim'), { pose: d.pose || 'lie', top: d.top });
    a.obj.rotation.y = d.ry ?? 0; a.obj.userData.agite = d.agite; a.def = d; a.home = ctx.spot(d.at || 'victim'); a.victim = true;
    ctx.victims.push(a); ctx.actors.push(a); if (d.lbl !== false) ctx.label(a.obj, d.lbl || 'Victime', '#ffd0d0', 2.1);
    if (d.sang) ctx.add(at(plane(1.4, 1, '#7a0b12'), a.home[0] + 0.3, (a.home[1] || 0) + 0.03, a.home[2] + 0.2));
  }
  const witness = (d) => { const a = new Actor(ctx, d.k || 'civil', d.at ? ctx.spot(d.at) : [0, 0, 0], { pose: d.pose || 'call', top: d.top }); a.obj.rotation.y = d.ry ?? 0; a.def = d; ctx.witnesses.push(a); ctx.actors.push(a); if (d.lbl) ctx.label(a.obj, d.lbl, '#ffffff', 2.1, 0.6); };
  (R.w || []).forEach(witness);
  for (const d of R.s || []) { const a = new Actor(ctx, 'suspect', ctx.spot(d.at), { pose: d.pose || 'menace', arme: d.arme }); a.obj.rotation.y = d.ry ?? 0; a.def = d; a.home = ctx.spot(d.at); ctx.suspects.push(a); ctx.actors.push(a); ctx.label(a.obj, d.lbl || 'Individu', '#ffe0a0', 2.1, 0.7); }
  for (const d of R.h || []) { const a = new Actor(ctx, d.k || 'civil', ctx.spot(d.at), { pose: d.pose || 'floor' }); a.obj.rotation.y = d.ry ?? 0; a.def = d; ctx.hostages.push(a); ctx.actors.push(a); }
  // feu et fumée
  for (const f of R.fires || (R.fire ? [R.fire] : [])) {
    const p = ctx.spot(f.at); const fi = fire(f.size || 1); fi.position.set(p[0], p[1] || 0, p[2]); ctx.add(fi); ctx.fires.push(fi);
    if (f.smoke !== false) { const s = smoke(f.smokeRate || 1, f.smokeColor || '#3a3a3a', f.size || 1); s.position.set(p[0], (p[1] || 0) + (f.size || 1) * 1.2, p[2]); ctx.add(s); ctx.smokes.push(s); }
    if (f.lbl !== false) ctx.label(fi, f.lbl || 'Feu', '#ffd9a0', (f.size || 1) * 2.4 + 0.6, 0.7);
  }
  for (const s0 of R.smoke || []) { const p = ctx.spot(s0.at); const s = smoke(s0.rate || 1, s0.color || '#6a6a6a', s0.size || 1); s.position.set(p[0], p[1] || 0, p[2]); ctx.add(s); ctx.smokes.push(s); s.userData.fixed = true; }
  const nW = (R.w || []).length;
  R.props?.(ctx);
  (R.w || []).slice(nW).forEach(witness); // témoins ajoutés par la mise en scène (foule, public évacué…)
  // personnes déjà placées les unes sur les autres au départ : on les écarte un peu
  separate(ctx, 1, true);
  root.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = o.geometry.type !== 'PlaneGeometry'; o.receiveShadow = true; } });
  return ctx;
}

// ---------------------------------------------------------------------
// Les engins : une voie libre pour arriver et repartir (pas de véhicule traversé)
// ---------------------------------------------------------------------
function others(ctx, rec) { return Object.values(ctx.veh).filter((r) => r !== rec && r.state !== 'gone' && r.state !== 'queued' && r.type !== 'HELI'); }
// la portion de voie (z, de x0 à x1) est-elle libre ? (les engins en train d'arriver comptent aussi pour leur place finale)
function laneFree(ctx, rec, z, x0, x1) {
  const a = Math.min(x0, x1), b = Math.max(x0, x1), half = sizeOf(rec).w / 2;
  for (const r of others(ctx, rec)) {
    const pts = [r.obj.position]; if (r.park && r.state === 'arriving') pts.push(v3(r.park));
    const L = sizeOf(r).l / 2 + 1.2, W = sizeOf(r).w / 2;
    for (const p of pts) if (Math.abs(p.z - z) < half + W + 0.4 && p.x > a - L && p.x < b + L) return false;
  }
  return true;
}
// chemin d'arrivée vers la place (px, pz) : on essaie la file de la place, puis les autres voies, par la gauche ou la droite
function planArrival(ctx, rec, px, pz) {
  const rz = ctx.decor.road?.z ?? pz, rows = [...new Set([pz, rz, ...ctx.decor.park.map((p) => p[1])])];
  rows.sort((a, b) => Math.abs(a - pz) - Math.abs(b - pz));
  const FAR = 85;
  for (const dir of [1, -1]) if (laneFree(ctx, rec, pz, px - dir * FAR, px)) return { pts: [[px - dir * FAR, 0, pz], [px - dir * 20, 0, pz], [px, 0, pz]], dir };
  for (const lane of rows) {
    if (lane === pz) continue;
    for (const dir of [1, -1]) {
      const turn = px - dir * 9;
      if (laneFree(ctx, rec, lane, px - dir * FAR, turn) && laneFree(ctx, rec, (lane + pz) / 2, turn, px)) return { pts: [[px - dir * FAR, 0, lane], [turn - dir * 4, 0, lane], [turn + dir * 2, 0, (lane * 2 + pz) / 3], [px - dir * 2.5, 0, pz], [px, 0, pz]], dir };
    }
  }
  return null;
}
function planLeave(ctx, rec) {
  const p = rec.obj.position, rz = ctx.decor.road?.z ?? p.z, rows = [...new Set([p.z, rz, ...ctx.decor.park.map((q) => q[1])])];
  const fwd = Math.sin(rec.obj.rotation.y) >= 0 ? 1 : -1;
  for (const dir of [fwd, -fwd]) if (dir === fwd && laneFree(ctx, rec, p.z, p.x + dir * 0.5, p.x + dir * 85)) return [[p.x, 0, p.z], [p.x + dir * 85, 0, p.z]];
  rows.sort((a, b) => Math.abs(a - p.z) - Math.abs(b - p.z));
  for (const lane of rows) { if (lane === p.z) continue; if (laneFree(ctx, rec, lane, p.x + fwd * 6, p.x + fwd * 85)) return [[p.x, 0, p.z], [p.x + fwd * 2.5, 0, p.z], [p.x + fwd * 7, 0, (lane * 2 + p.z) / 3], [p.x + fwd * 11, 0, lane], [p.x + fwd * 85, 0, lane]]; }
  return [[p.x, 0, p.z], [p.x + fwd * 85, 0, p.z]];
}
function curveOf(pts) { const c = new T.CatmullRomCurve3(pts.map(v3), false, 'centripetal'); c.len = c.getLength(); return c; }

function parkSlot(ctx, rec) {
  const used = new Set(Object.values(ctx.veh).filter((r) => r !== rec && r.state !== 'gone' && r.slot != null).map((r) => r.slot));
  let i = ctx.decor.park.findIndex((p, k) => !used.has(k)); if (i < 0) i = ctx.decor.park.length + Object.keys(ctx.veh).length;
  return i;
}
function spawnVehicle(ctx, v) {
  const obj = vehicle3d(v.type); obj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const rec = { id: v.id, type: v.type, obj, state: 'queued', crew: [], since: null, t: 0, status: v.status };
  ctx.label(obj, v.id, '#ffffff', v.type === 'HELI' ? 4.6 : 4.2, 0.75);
  ctx.veh[v.id] = rec; obj.visible = false; ctx.add(obj);
  tryStart(ctx, rec);
  return rec;
}
// départ de l'arrivée dès qu'une voie est libre (sinon l'engin attend son tour, hors de la vue)
function tryStart(ctx, rec) {
  const o = rec.obj;
  if (rec.type === 'HELI') {
    const p = ctx.spots.heli ? [...ctx.spots.heli] : [ctx.decor.park[0][0] - 30, 0, ctx.decor.park[0][1] + 14];
    rec.park = p; rec.curve = curveOf([[p[0] - 60, 45, p[2] + 40], [p[0] - 18, 16, p[2] + 10], [p[0], 9, p[2]], [p[0], 0, p[2]]]);
    rec.dur = 13; rec.state = 'arriving'; rec.t = 0; o.visible = true; o.position.copy(rec.curve.getPointAt(0));
    return;
  }
  const slot = parkSlot(ctx, rec); rec.slot = slot;
  const pk = ctx.decor.park[slot] || [ctx.decor.park[0][0] - 12 * (slot - ctx.decor.park.length + 1), ctx.decor.park[0][1], Math.PI / 2];
  const plan = planArrival(ctx, rec, pk[0], pk[1]);
  if (!plan) { rec.state = 'queued'; return; }
  rec.park = [pk[0], 0, pk[1]]; rec.curve = curveOf(plan.pts); rec.dur = Math.max(5, rec.curve.len / 11 + 2.2);
  rec.state = 'arriving'; rec.t = 0; o.visible = true; o.position.copy(rec.curve.getPointAt(0)); o.rotation.y = plan.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
}
function leaveVehicle(ctx, rec, status) {
  if (rec.state === 'leaving' || rec.state === 'gone') return;
  if (rec.state === 'queued') { ctx.root.remove(rec.obj); rec.state = 'gone'; return; }
  rec.state = 'leaving'; rec.t = 0;
  for (const a of rec.crew) a.remove(); ctx.actors = ctx.actors.filter((a) => !rec.crew.includes(a)); rec.crew = [];
  // transport : la victime (sur le brancard) part avec lui
  if (status === 'transport' && rec.carry) { rec.carry.obj.visible = false; rec.carry.gone = true; if (rec.carry.stretcher) rec.carry.stretcher.visible = false; }
  for (const j of rec.hose || []) j.userData.on = false;
  for (const h of rec.hoseLines || []) ctx.root.remove(h);
  rec.obj.userData.openRear?.(0); rec.obj.userData.openDoor?.(0);
  if (rec.type === 'HELI') { const p = rec.obj.position; rec.curve = curveOf([arr(p), [p.x, 8, p.z], [p.x + 25, 20, p.z - 10], [p.x + 70, 45, p.z - 40]]); rec.dur = 11; }
  else { rec.curve = curveOf(planLeave(ctx, rec)); rec.dur = Math.max(5, rec.curve.len / 11 + 2); }
}

// ---------------------------------------------------------------------
// Équipages : chacun son rôle (radio, tablette, sac, brancard, lances…)
// ---------------------------------------------------------------------
const world = (rec, key, fb) => { rec.obj.updateMatrixWorld(true); const l = rec.obj.userData[key]?.clone?.() || fb.clone(); return rec.obj.localToWorld(l); };
const rearOf = (rec) => world(rec, 'rear', new T.Vector3(0, 0, -sizeOf(rec).l / 2 - 0.9));
const sideOf = (rec) => world(rec, 'side', new T.Vector3(sizeOf(rec).w / 2 + 0.8, 0, sizeOf(rec).l * 0.2));

function crewJobs(ctx, rec) {
  const R = ctx.R, type = rec.type, role = R.roles?.[type] || ROLE[type] || 'chef';
  const n = CREW[type] || 2, kind = KIND[type] || 'pompier';
  const inside = ctx.decor.inside, far = ctx.decor.far && ctx.spots.trail && type !== 'HELI';
  const side = sideOf(rec), rear = rearOf(rec), out = [side.x, 0, side.z];
  // chemin entre l'engin et une cible (sentier dans la nature, porte du bâtiment pour entrer dans le logement)
  const route = (target, tIn) => {
    const pts = [];
    if (far) pts.push(...ctx.spots.trail.map(([x, z]) => [x + rnd(-0.6, 0.6), 0, z]));
    if (tIn && inside) pts.push(inside.door, { hide: 1.4 }, { tp: inside.enter });
    pts.push(target); return pts;
  };
  const back = (a, target) => { // du logement (ou du bout du sentier) jusqu'à l'engin
    const pts = [];
    if (inside && a.obj.position.y > 0.1) pts.push(inside.enter, { hide: 1.2 }, { tp: inside.door });
    if (far) pts.push(...[...ctx.spots.trail].reverse().map(([x, z]) => [x, 0, z]));
    pts.push(target); return pts;
  };
  const vict = ctx.victims.filter((a) => !a.gone);
  const main = vict[0], target = R.target ? ctx.spot(R.target) : main ? arr(main.obj.position) : ctx.spot('front');
  const tIn = R.inside ?? !!(main && inside && main.obj.position.y > 0.1 && !main.def?.out);
  const pace = far ? 2.6 : 1.7;
  const drop = (a, name) => ({ fn: () => { hold(a, 'none'); const g = K.groundProp?.(name); if (g) { const p = a.obj.position; g.position.set(p.x + rnd(-0.3, 0.3), p.y, p.z + rnd(-0.3, 0.3)); g.rotation.y = rnd(0, 6); ctx.add(g); ctx.props.push(g); (rec.drops ||= []).push(g); } } });
  const openRear = { fn: () => { rec.rearOpenAt = ctx.t; } };
  const vpos = () => (main ? arr(main.obj.position) : target);
  const kneelPose = () => (main?.def?.pose === 'cpr' || R.cpr ? 'cpr' : ['sit', 'stand', 'wave', 'call'].includes(main?.obj.userData.pose) ? 'stand' : 'kneel');
  rec.radioMan = null;
  for (let i = 0; i < n; i++) {
    const a = new Actor(ctx, kind, out, { pose: 'stand' }); a.obj.visible = false; a.wait = (type === 'HELI' ? 4 : 0.6) + i * 0.7; ctx.actors.push(a); rec.crew.push(a); a.rec = rec; a.i = i;
    const s = [];
    if (role === 'soin' && main && main.obj.userData.pose === 'swim' && ctx.spots.shore) {
      s.push({ go: route(ring(ctx.spot('shore'), i, n, 1.6), false), pose: i ? 'stand' : 'point', face: target, speed: 1.8 });
      if (i === 0) rec.radioMan = a;
    } else if (role === 'soin' && main) {
      const at = ring(vpos(), i + (rec.off || 0), n + 1, 1.05);
      const kit = [type === 'HELI' || type === 'SMUR' ? 'bag' : null, 'bag', R.cpr || main.def?.pose === 'cpr' ? 'defib' : 'o2'][i] || (i === 0 ? null : 'bag');
      if (type === 'HELI' || i > 0 || type === 'SMUR') {
        // va chercher le matériel (arrière de l'engin / porte de l'hélico), puis rejoint la victime
        if (type !== 'HELI') s.push({ go: [[rear.x + (i - 1) * 0.6, 0, rear.z]], face: arr(rec.obj.position) }, openRear, { wait: 1.6, pose: 'work' });
        if (kit) s.push({ prop: kit });
        s.push({ go: route(at, tIn), pose: 'walk', speed: pace });
        if (kit) s.push(drop(a, kit));
        s.push({ wait: 0, pose: i === 0 ? kneelPose() : kneelPose() === 'cpr' ? 'kneel' : kneelPose(), face: () => vpos() });
      } else {
        s.push({ go: route(at, tIn), pose: kneelPose(), face: () => vpos(), speed: pace });
      }
      if (i === 0) rec.radioMan = a;
      if (i === n - 1 && n > 1) rec.tabletMan = a;
    } else if (role === 'feu' && ctx.fires.length) {
      const f = ctx.fires[i % ctx.fires.length].position, hoseN = Math.min(2, n - 2);
      if (i === 0) { // chef d'agrès : regarde, commande, passe les messages radio à l'écart
        const look = [f.x + 5, 0, Math.max(f.z + 9, (ctx.spots.front?.[2] ?? f.z + 9) + 2)];
        s.push({ go: route(look, false), pose: 'point', face: [f.x, f.y, f.z], speed: 1.6 }, { wait: 4, pose: 'radio', prop: 'radio' });
        rec.radioMan = a;
      } else if (i <= hoseN) {
        const fp = R.hoseFrom ? ctx.spot(R.hoseFrom) : null;
        const d = fp ? v3(fp) : new T.Vector3(f.x + (i === 1 ? -2.5 : 2.5), 0, Math.max(f.z + 6, (ctx.spots.front?.[2] ?? f.z + 6)));
        const hy = fp?.[1] || 0;
        s.push({ go: [[rear.x + (i === 1 ? -0.5 : 0.5), 0, rear.z]], face: arr(rec.obj.position) }, openRear, { wait: 2, pose: 'work' }, { prop: 'nozzle' });
        s.push({ go: route([d.x, hy, d.z], !!R.hoseIn), pose: 'hose', face: [f.x, f.y, f.z], speed: 2 });
        s.push({ fn: () => {
          // le tuyau est déroulé de l'engin jusqu'à la lance
          if (K.hoseLine && !R.hoseIn && hy < 0.5) { const mid = [(rear.x + d.x) / 2 + rnd(-1, 1), 0.03, (rear.z + d.z) / 2 + rnd(-1, 1)]; const h = K.hoseLine([[rear.x, 0.03, rear.z], mid, [d.x, 0.03, d.z]]); ctx.add(h); (rec.hoseLines ||= []).push(h); }
          const j = jet(); ctx.add(j); j.userData.from.set(d.x, hy + 1.3, d.z); j.userData.to.set(f.x, f.y + 0.6, f.z); (rec.hose ||= []).push(j); a.jet = j;
        } });
      } else { // conducteur : à la pompe, sur le côté de l'engin
        s.push({ go: [[side.x, 0, side.z]], pose: 'work', face: arr(rec.obj.position) });
        rec.tabletMan = a;
      }
    } else if ((role === 'feu' || role === 'travail' || role === 'desincar') && (R.work || main || ctx.spots.work)) {
      const w = R.work ? ctx.spot(R.work) : target;
      if (i === 0 && n > 2) { s.push({ go: route(ring(w, 0, 1, 4), false), pose: 'point', face: w, speed: 1.6 }); rec.radioMan = a; }
      else {
        const tool = role === 'desincar' ? 'none' : null;
        s.push({ go: [[rear.x, 0, rear.z]], face: arr(rec.obj.position) }, openRear, { wait: 1.8, pose: 'work' });
        if (tool) s.push({ prop: tool });
        s.push({ go: route(ring(w, i, n, R.workR || 1.6, -1.4, 1.4), tIn && !R.work), pose: R.workPose || (role === 'desincar' || role === 'travail' ? 'work' : 'kneel'), face: w, speed: far ? 3 : 1.8 });
      }
      if (role === 'desincar' && i === 1 && ctx.crashCar) { const sp = sparks(); sp.position.copy(ctx.crashCar.position).add(new T.Vector3(0.9, 0.8, 0)); sp.visible = false; ctx.add(sp); ctx.fx.push({ o: sp, up: updateSparks, when: () => rec.since != null && ctx.t - rec.since > 12 && rec.state === 'parked' }); }
      if (!rec.radioMan && i === 0) rec.radioMan = a;
    } else if (role === 'bateau' && ctx.spots.water && main) {
      if (i === 0) { s.push({ go: route(ctx.spot('shore'), false), pose: 'point', face: target, speed: 2.6 }); rec.radioMan = a; }
      else s.push({ go: route([target[0] + (i - 1.5) * 1.4, 0, target[2] + 1.2], false), pose: 'swim', speed: 2.2 });
    } else if (role === 'police' && ctx.suspects.length && !R.raid) {
      const sp = ctx.suspects[i % ctx.suspects.length];
      s.push({ go: () => { const p = sp.obj.position; return route(ring(arr(p), i, n, 2.2), R.sIn); }, pose: i ? 'point' : 'menace', face: () => arr(sp.obj.position), speed: 2.6 });
      if (i === n - 1) rec.radioMan = a;
    } else if (role === 'raid') {
      const door = ctx.spots.front || target;
      s.push({ go: route([door[0] - 2.5 + i * 1, 0, door[2] + 0.8 + (i % 2) * 0.8], false), pose: 'shield', face: ctx.spots.door || target, speed: 2.4 });
    } else if (role === 'police') {
      const spotC = ctx.spots.cordon, c = spotC ? spotC[(i + (rec.off || 0)) % spotC.length] : null;
      if (main && i === 0 && !R.cordonOnly) s.push({ go: route(ring(target, 3, 4, 2.2), tIn), pose: 'stand', face: target });
      else if (c) s.push({ go: [[c[0], 0, c[1]]], pose: 'point', face: [0, 0, 0] });
      else s.push({ go: [[side.x + 2, 0, side.z + i]], pose: 'stand', face: target });
      if (i === n - 1) rec.radioMan = a;
    } else if (role === 'echelle') {
      s.push({ go: [[side.x + i * 1.4, 0, side.z]], pose: i ? 'point' : 'work', face: ctx.spot(R.ladderTo || 'win') });
      if (i === 1) rec.radioMan = a;
    } else { // chef de groupe : regarde l'ensemble, remplit la fiche sur sa tablette, passe les messages
      s.push({ go: route(ring(target, 0, 1, 5), false), pose: 'tablet', face: target, speed: 1.6 }, { prop: 'tablet' });
      rec.radioMan = a; rec.tabletMan = a;
    }
    a.seq(s);
  }
  if (!rec.radioMan) rec.radioMan = rec.crew[0];
}

// Un équipier passe un message radio : il s'écarte de quelques pas, parle, puis revient à sa place
function radioCall(ctx, rec, secs = 8) {
  const a = rec.radioMan; if (!a || !a.obj.visible || a.busy || a.inRadio) return false;
  const p = a.obj.position.clone(), pose = a.final, face = a.obj.rotation.y;
  const car = rec.obj.position, d = new T.Vector3(car.x - p.x, 0, car.z - p.z); const L = d.length() || 1; d.multiplyScalar(Math.min(3.5, L * 0.5) / L);
  const away = p.clone().add(d); if (Math.abs(p.y) > 0.1) away.copy(p).add(new T.Vector3(1.6, 0, 1.2)); // dans le logement : juste à côté
  a.inRadio = true;
  a.seq([{ prop: 'radio' }, { go: [away], pose: 'radio', speed: 1.3 }, { wait: secs, pose: 'radio' }, { go: [p], pose, speed: 1.3 }, { fn: () => { a.obj.rotation.y = face; a.inRadio = false; hold(a, a.final === 'tablet' ? 'tablet' : 'none'); } }]);
  return true;
}
// Un équipier remplit la fiche sur la tablette, un peu en retrait, puis reprend son travail
function tabletNote(ctx, rec, secs = 18) {
  const a = rec.tabletMan; if (!a || !a.obj.visible || a.busy || a.inRadio) return false;
  const p = a.obj.position.clone(), pose = a.final, face = a.obj.rotation.y;
  const spot = p.clone().add(new T.Vector3(rnd(-1.2, 1.2), 0, 1.4));
  a.seq([{ prop: 'tablet' }, { go: [spot], pose: 'tablet', speed: 1.2 }, { wait: secs, pose: 'tablet', face: () => (ctx.victims[0] ? ctx.victims[0].obj.position : rec.obj.position) }, { go: [p], pose, speed: 1.2 }, { fn: () => { a.obj.rotation.y = face; hold(a, pose === 'tablet' ? 'tablet' : 'none'); } }]);
  return true;
}

// Brancard : deux équipiers vont le chercher à l'arrière, l'amènent, installent la victime, puis le ramènent
function stretcherRun(ctx, rec) {
  const vic = ctx.victims.find((a) => !a.gone && !a.onStretcher && !a.def?.stay && (!ctx.spots.water || a.rescued || a.obj.userData.pose !== 'swim'));
  if (!vic) return false;
  const [a, b] = rec.crew.filter((x) => x !== rec.radioMan).slice(-2).concat(rec.crew).filter((x, i, l) => l.indexOf(x) === i);
  if (!a || a.busy || (b && b.busy)) return false;
  const rear = rearOf(rec), inside = ctx.decor.inside, inRoom = inside && vic.obj.position.y > 0.1;
  const vp = vic.obj.position.clone(), next = new T.Vector3(vp.x + 0.9, vp.y, vp.z);
  const s = stretcher(); s.visible = false; ctx.add(s); ctx.stretchers.push(s);
  rec.st = { s, a, b, vic, phase: 'fetch' };
  const routeIn = (dst) => (inRoom ? [inside.door, { hide: 1.2 }, { tp: inside.enter }, dst] : [dst]);
  const routeOut = (dst) => (inRoom ? [inside.enter, { hide: 1.2 }, { tp: inside.door }, dst] : [dst]);
  const out1 = (x) => (inRoom || Math.abs(x.obj.position.y) > 0.1 ? routeOut([rear.x, 0, rear.z]) : [[rear.x, 0, rear.z]]);
  a.seq([{ prop: 'none' }, { go: () => out1(a), speed: 1.7 }, { fn: () => { rec.rearOpenAt = ctx.t; s.visible = true; s.position.copy(rear); a.carrying = true; rec.st.phase = 'bring'; } }, { wait: 1.5, pose: 'carry2' },
    { go: routeIn([next.x, next.y, next.z + 1.4]), pose: 'kneel', speed: 1.3 },
    { fn: () => { a.carrying = false; rec.st.phase = 'load'; s.position.set(next.x, next.y, next.z); s.visible = true; vic.obj.position.set(next.x, next.y + 0.78, next.z); vic.obj.rotation.y = 0; vic.obj.userData.pose = 'lie'; vic.final = 'lie'; vic.onStretcher = true; vic.stretcher = s; rec.carry = vic; } },
    { wait: 10, pose: 'kneel', face: () => vic.obj.position }]);
  if (b && b !== a) b.seq([{ prop: 'none' }, { go: () => out1(b), speed: 1.7 }, { wait: 1.5, pose: 'carry2' }, { fn: () => { b.carrying = true; } }, { go: routeIn([next.x, next.y, next.z - 1.4]), pose: 'kneel', speed: 1.3 }, { fn: () => { b.carrying = false; } }, { wait: 10, pose: 'kneel', face: () => vic.obj.position }]);
  return true;
}

// ---------------------------------------------------------------------
// Les personnes ne se rentrent pas dedans et contournent les véhicules
// ---------------------------------------------------------------------
function separate(ctx, dt, all = false) {
  const act = ctx.actors.filter((a) => a.obj.visible && a.solid && !a.onStretcher && !(a.obj.userData.pose === 'lie' && a.victim));
  const k = Math.min(1, dt * 6);
  for (let i = 0; i < act.length; i++) {
    const A = act[i].obj.position;
    for (let j = i + 1; j < act.length; j++) {
      const B = act[j].obj.position; if (Math.abs(A.y - B.y) > 0.8) continue;
      const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), min = 0.62;
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : Math.cos(i + j), nz = d > 1e-4 ? dz / d : Math.sin(i + j), push = (min - d) * (all ? 0.5 : 0.5 * k);
      // celui qui est installé (à genoux, massage…) bouge moins que celui qui passe
      const fa = act[i].moving || all ? 1 : 0.3, fb = act[j].moving || all ? 1 : 0.3, s = fa + fb;
      A.x -= nx * push * (fa / s) * 2; A.z -= nz * push * (fa / s) * 2; B.x += nx * push * (fb / s) * 2; B.z += nz * push * (fb / s) * 2;
    }
  }
  // véhicules : on sort la personne de l'emprise de l'engin (elle glisse le long de la carrosserie)
  const vs = Object.values(ctx.veh).filter((r) => r.state !== 'gone' && r.state !== 'queued' && r.obj.visible && (r.type !== 'HELI' || r.state === 'parked'));
  for (const a of act) {
    const P = a.obj.position; if (P.y > 0.5) continue;
    for (const r of vs) {
      const o = r.obj.position, ry = r.obj.rotation.y, c = Math.cos(ry), sn = Math.sin(ry), sz = sizeOf(r);
      const lx = (P.x - o.x) * c - (P.z - o.z) * sn, lz = (P.x - o.x) * sn + (P.z - o.z) * c; // repère de l'engin
      const hw = sz.w / 2 + 0.3, hl = sz.l / 2 + 0.3;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) continue;
      let nx = lx, nz = lz;
      if (hw - Math.abs(lx) < hl - Math.abs(lz)) nx = Math.sign(lx || 1) * hw; else nz = Math.sign(lz || 1) * hl;
      P.x = o.x + nx * c + nz * sn; P.z = o.z - nx * sn + nz * c;
    }
  }
}

// ---------------------------------------------------------------------
// Mise à jour : suit l'état du jeu (appelé ~2 fois par seconde) et anime (à chaque image)
// ---------------------------------------------------------------------
// heure d'arrivée sur les lieux d'un engin (dernier « Arrivée sur les lieux » après le dernier départ)
function arrivedAt(v) {
  const h = v.history || []; let t = null;
  for (const e of h) { if (e.status === 'route' || e.status === 'attente') t = null; else if (ON.includes(e.status) && t == null) t = e.t; }
  return t ?? Date.now();
}
export function syncScene(ctx, call, vehicle, radioLog) {
  ctx.call = call;
  const engaged = (call?.engaged || []).map(vehicle).filter(Boolean);
  for (const v of engaged) {
    const here = v.callId === call.id && ON.includes(v.status);
    let rec = ctx.veh[v.id];
    if (here && (!rec || rec.state === 'gone')) { if (rec) delete ctx.veh[v.id]; rec = spawnVehicle(ctx, v); }
    if (rec && !here && rec.state !== 'leaving' && rec.state !== 'gone') leaveVehicle(ctx, rec, v.status);
    if (rec) rec.status = v.status;
  }
  // messages radio de l'engin (bilan, demande de renfort…) : son chef d'agrès s'écarte avec la radio
  if (radioLog && !ctx.catching) {
    for (const m of radioLog()) {
      if (m.t <= (ctx.radioSeen || 0)) continue;
      const rec = ctx.veh[m.from]; if (rec?.state === 'parked') rec.radioWant = Math.max(rec.radioWant || 0, 6 + Math.min(8, String(m.text || '').length / 18));
    }
    ctx.radioSeen = Date.now();
  }
  ctx.done = !!(call?.closedAt || call?.phase === 'terminée');
  return engaged;
}

export function stepScene(ctx, dt) {
  ctx.t += dt;
  const R = ctx.R, anyOn = Object.values(ctx.veh).some((r) => r.state === 'parked');
  // engins
  for (const rec of Object.values(ctx.veh)) {
    rec.t += dt; const o = rec.obj;
    if (rec.state === 'queued') { rec.retry = (rec.retry || 0) + dt; if (rec.retry > 1) { rec.retry = 0; tryStart(ctx, rec); } continue; }
    if (rec.state === 'arriving' || rec.state === 'leaving') {
      const k = Math.min(1, rec.t / rec.dur), e = rec.state === 'arriving' ? 1 - (1 - k) ** 2.2 : k ** 1.8, c = rec.curve;
      const p = c.getPointAt(Math.min(0.9999, e)), tg = c.getTangentAt(Math.min(0.999, Math.max(0.001, e)));
      o.position.copy(p);
      if (rec.type === 'HELI') { if (Math.hypot(tg.x, tg.z) > 0.25) o.rotation.y += (Math.atan2(tg.x, tg.z) - o.rotation.y) * Math.min(1, dt * 2); o.rotation.z = rec.state === 'arriving' ? -0.05 * (1 - k) : 0.08 * k; }
      else if (Math.hypot(tg.x, tg.z) > 0.01) { const want = Math.atan2(tg.x, tg.z); let da = want - o.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); o.rotation.y += da * Math.min(1, dt * 8); }
      if (rec.state === 'arriving' && k >= 1) {
        o.position.copy(v3(rec.park)); o.rotation.z = 0;
        rec.state = 'parked'; rec.since = ctx.t; crewJobs(ctx, rec);
        if (rec.type === 'HELI') rec.doorAt = ctx.t + 2;
        if (ctx.R.cordon && !ctx.cordonUp && /PS|BAC|GEND|PSIG|RAID/.test(rec.type) && ctx.spots.cordon) { ctx.cordonUp = true; ctx.add(tape(ctx.spots.cordon)); }
      }
      if (rec.state === 'leaving' && k >= 1) { ctx.root.remove(o); rec.state = 'gone'; for (const g of rec.drops || []) ctx.root.remove(g); }
    }
    if (o.userData.rotor) { const slow = rec.state === 'parked' && ctx.t - rec.since > 25; o.userData.rotor.rotation.y += dt * (slow ? 4 : 24); o.userData.tail.rotation.x += dt * (slow ? 6 : 32); }
    // portes : arrière ouverte quand on y prend du matériel, porte de l'hélico ouverte une fois posé
    if (o.userData.openRear) { const open = rec.state === 'parked' && rec.rearOpenAt != null && ctx.t - rec.rearOpenAt < 25; rec.rearK = Math.max(0, Math.min(1, (rec.rearK || 0) + (open ? dt : -dt) * 1.2)); o.userData.openRear(rec.rearK); }
    if (o.userData.openDoor && rec.type === 'HELI') { const open = rec.state === 'parked' && ctx.t > (rec.doorAt || 1e9); rec.doorK = Math.max(0, Math.min(1, (rec.doorK || 0) + (open ? dt : -dt) * 0.8)); o.userData.openDoor(rec.doorK); }
    // gyrophares
    if (o.userData.lights) o.userData.lights.forEach((m, i) => { m.material.emissiveIntensity = (Math.floor(ctx.t * 4 + i) % 2) ? 1.6 : 0.05; });
    if (rec.state !== 'parked') continue;
    // échelle : se déploie vers la fenêtre
    if (o.userData.ladder) {
      const L = o.userData.ladder, tg = v3(ctx.spot(R.ladderTo || 'win')), base = new T.Vector3(); L.turn.getWorldPosition(base);
      const d = tg.clone().sub(base), yaw = Math.atan2(d.x, d.z) - o.rotation.y, el = Math.atan2(d.y, Math.hypot(d.x, d.z));
      const k = Math.min(1, Math.max(0, (ctx.t - rec.since - 6) / 10));
      L.turn.rotation.y = Math.atan2(Math.sin(yaw), Math.cos(yaw)) * k; L.arm.rotation.x = -el * k; L.arm.scale.z = 1 + (Math.max(0.2, d.length() / 8) - 1) * k;
    }
    // messages radio et fiche sur la tablette, comme en vrai
    const since = ctx.t - rec.since;
    if (rec.radioWant && radioCall(ctx, rec, rec.radioWant)) rec.radioWant = 0;
    if (!rec.firstRadio && since > 22) rec.firstRadio = radioCall(ctx, rec, 7);
    if (!rec.firstTablet && since > 30) rec.firstTablet = tabletNote(ctx, rec, 16);
    if (rec.firstTablet && since - (rec.lastTablet || 30) > 70) { if (tabletNote(ctx, rec, 14)) rec.lastTablet = since; }
    // brancard : après les premiers soins, on va le chercher à l'arrière
    if (['VSAV', 'AMBU'].includes(rec.type) && !rec.st && since > (R.stretcherAfter || 28) + 8) stretcherRun(ctx, rec);
    if (rec.st && rec.st.phase === 'bring') { const { s, a, b } = rec.st; const p = a.obj.position, q = (b && b !== a ? b : a).obj.position; s.position.set((p.x + q.x) / 2, Math.min(p.y, q.y), (p.z + q.z) / 2); s.rotation.y = Math.atan2(p.x - q.x, p.z - q.z) || s.rotation.y; s.visible = a.obj.visible; }
  }
  // bateau des plongeurs : part du bord vers la victime, puis revient
  const vpl = Object.values(ctx.veh).find((r) => r.type === 'VPL' && r.state === 'parked');
  if (vpl && ctx.spots.water && ctx.spots.shore) {
    const sh = ctx.spot('shore');
    if (!ctx.boat) { ctx.boat = boat(); ctx.boat.position.set(sh[0] + 3, 0.12, sh[2] - 1.5); ctx.add(ctx.boat); }
    const vic = ctx.victims[0], back = !vic || vic.rescued;
    const tg = back ? new T.Vector3(sh[0] + 3, 0.12, sh[2] - 1.5) : new T.Vector3(vic.obj.position.x + 2, 0.12, vic.obj.position.z + 1);
    const d = tg.clone().sub(ctx.boat.position); d.y = 0;
    if (d.length() > 0.3) { ctx.boat.position.addScaledVector(d.normalize(), Math.min(d.length(), dt * 4)); ctx.boat.rotation.y = Math.atan2(d.x, d.z); }
    ctx.boat.position.y = 0.12 + Math.sin(ctx.t * 2) * 0.05;
  }
  // feu : baisse quand les lances sont en action, s'éteint à la fin
  const hosing = Object.values(ctx.veh).some((r) => r.state === 'parked' && r.crew.some((a) => a.jet && !a.moving && a.obj.visible));
  for (const rec of Object.values(ctx.veh)) for (const a of rec.crew) if (a.jet) a.jet.userData.on = !a.moving && a.obj.visible && ctx.fireLevel > 0.02 && rec.state === 'parked';
  if (hosing) ctx.fireLevel = Math.max(ctx.done ? 0 : 0.12, ctx.fireLevel - dt / (R.fire?.duree || R.fires?.[0]?.duree || 70));
  if (ctx.done) ctx.fireLevel = Math.max(0, ctx.fireLevel - dt / 6);
  for (const f of ctx.fires) { f.userData.level = ctx.fireLevel; updateFire(f, dt); }
  for (const s of ctx.smokes) {
    if (!s.userData.fixed) { s.userData.on = ctx.fireLevel > 0.03 || (hosing && ctx.t % 1 < 0.5); s.userData.rate = 0.3 + ctx.fireLevel; s.userData.color = hosing && ctx.fireLevel < 0.5 ? '#d9d9d9' : '#3a3a3a'; }
    else s.userData.on = !ctx.done;
    updateSmoke(s, dt);
  }
  for (const r of Object.values(ctx.veh)) for (const j of r.hose || []) updateJet(j, dt);
  for (const f of ctx.fx) { const on = f.when(); f.o.visible = on; if (on) f.up(f.o, dt); }
  // témoins : ils s'écartent quand les secours arrivent
  if (anyOn && !ctx.witnessMoved) { ctx.witnessMoved = true; for (const w of ctx.witnesses) { if (w.def.stay) continue; const p = w.obj.position; w.go([[p.x + (w.def.away?.[0] ?? 2.5), p.y, p.z + (w.def.away?.[1] ?? 2.5)]], w.def.after || 'stand', ctx.victims[0]?.obj.position ? [ctx.victims[0].obj.position.x, 0, ctx.victims[0].obj.position.z] : null, 1.3); } }
  // victime : se calme une fois prise en charge ; dans l'eau, ramenée au bord par les plongeurs
  for (const vic of ctx.victims) {
    if (vic.def.after && anyOn && !vic.calmed && ctx.t > (vic.def.afterT || 0)) { vic.calmed = true; vic.final = vic.def.after; if (!vic.moving) vic.obj.userData.pose = vic.def.after; }
    if (ctx.spots.water && vic.obj.userData.pose === 'swim' && !vic.rescued) {
      const boatR = Object.values(ctx.veh).find((r) => r.type === 'VPL' && r.state === 'parked' && ctx.t - r.since > 20) || (R.rescueBy && Object.values(ctx.veh).find((r) => R.rescueBy.includes(r.type) && r.state === 'parked' && ctx.t - r.since > 25));
      if (boatR) { vic.rescued = true; const sh = ctx.spot('shore'); vic.go([[sh[0] + 0.5, 0, sh[2] + 0.8]], 'lie', null, 1.2); }
    }
    if (vic.gone) vic.obj.visible = false;
  }
  // individus : mains en l'air quand la police arrive, puis emmenés
  const pol = Object.values(ctx.veh).filter((r) => /PS|BAC|GEND|PSIG/.test(r.type) && r.state === 'parked');
  const raid = Object.values(ctx.veh).find((r) => r.type === 'RAID' && r.state === 'parked');
  const needRaid = !!R.raid;
  for (const s of ctx.suspects) {
    const since = pol.length ? ctx.t - Math.min(...pol.map((r) => r.since)) : -1, rs = raid ? ctx.t - raid.since : -1;
    const caught = needRaid ? rs > (R.raidAfter || 45) || (ctx.done && (pol.length || raid)) : since > 12 || (ctx.done && pol.length);
    if (caught && !s.caught) { s.caught = true; s.final = 'handsup'; s.obj.userData.pose = 'handsup'; s.caughtAt = ctx.t; }
    if (s.caught && !s.led && ctx.t - s.caughtAt > 8) { s.led = true; const car = (pol[0] || raid)?.obj; if (car) { const sd = sideOf(pol[0] || raid); s.go([...(R.sIn && ctx.decor.inside ? [ctx.decor.inside.enter, { hide: 1 }, { tp: ctx.decor.inside.door }] : []), [sd.x, 0, sd.z]], 'stand', null, 1.3); } }
    if (s.led && !s.moving && !s.hidden) { s.hidden = true; s.obj.visible = false; }
  }
  // otages : libérés quand l'individu est maîtrisé
  if (ctx.suspects.length && ctx.suspects.every((s) => s.caught) && !ctx.freed) {
    ctx.freed = true; const out = ctx.spot('front');
    ctx.hostages.forEach((h, i) => { h.wait = 1 + i * 0.8; h.go([...(ctx.decor.inside && h.obj.position.y > 0.1 ? [ctx.decor.inside.door] : []), [out[0] - 4 + i * 1.2, 0, out[2] + 1.5]], 'sit', null, 1.5); });
  }
  for (const a of ctx.actors) a.update(dt);
  separate(ctx, dt);
  R.step?.(ctx, dt);
}

// À l'ouverture : on rejoue en accéléré ce qui s'est déjà passé sur place (au plus 4 minutes)
function catchUp(ctx, call, vehicle) {
  const now = Date.now();
  const here = (call.engaged || []).map(vehicle).filter((v) => v && v.callId === call.id && ON.includes(v.status)).map((v) => ({ v, age: Math.max(0, (now - arrivedAt(v)) / 1000) }));
  if (!here.length) return;
  const T0 = Math.min(240, Math.max(...here.map((x) => x.age)));
  const todo = here.map((x) => ({ v: x.v, at: T0 - Math.min(x.age, T0) })).sort((a, b) => a.at - b.at);
  ctx.catching = true;
  const step = 0.2;
  for (let tau = 0; tau < T0 || todo.length; tau += step) {
    while (todo.length && todo[0].at <= tau) { const { v } = todo.shift(); if (!ctx.veh[v.id]) spawnVehicle(ctx, v); }
    if (tau >= T0 + 30) break;
    stepScene(ctx, step);
  }
  ctx.catching = false;
  for (const r of Object.values(ctx.veh)) if (r.state === 'parked') { r.firstRadio ||= ctx.t - r.since > 22; }
}

// ---------------------------------------------------------------------
// Fenêtre : rendu, caméra qui tourne autour, panneau d'état
// ---------------------------------------------------------------------
export function open3d({ getCall, vehicle, STATUS = {}, fmt = (s) => `${Math.round(s)} s`, radioLog = null }) {
  const call0 = getCall(); if (!call0) return;
  const hour = new Date().getHours(), night = call0.tpl?.nuit === true || hour >= 21 || hour < 6;
  const wrap = document.createElement('div'); wrap.className = 'v3d';
  wrap.innerHTML = `<div class="v3d-top"><div><b class="v3d-title"></b><small class="v3d-addr"></small></div><div class="v3d-btns"><button class="btn sm" data-a="cam" title="Revenir à la vue de départ">🎯 Recentrer</button><button class="btn sm" data-a="lbl" title="Afficher ou cacher les noms">🏷 Noms</button><button class="btn sm" data-a="spin" title="La caméra tourne toute seule autour de la scène">🔄 Tourner</button><button class="btn sm danger" data-a="close" title="Fermer la vue 3D">✕ Fermer</button></div></div><div class="v3d-phase"></div><div class="v3d-list"></div><div class="v3d-help">Glissez pour tourner · molette ou deux doigts pour zoomer · clic droit ou Maj pour déplacer</div>`;
  document.body.append(wrap);
  const phone = window.matchMedia('(max-width: 900px)').matches;
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  // qualité : elle baisse toute seule si l'appareil a du mal (finesse de l'image, puis halo, puis ombres)
  const Q = { pr: Math.min(phone ? 1.5 : 2, devicePixelRatio || 1), ema: 1 / 60, t: 0, lvl: 0 };
  renderer.setPixelRatio(Q.pr); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.1 : 1.05; wrap.prepend(renderer.domElement);
  const ctx = buildScene(call0, night);
  ctx.radioSeen = Date.now();
  const sky = dressSky(renderer, ctx.scene, { night, fog: !!ctx.R.fog });
  let post = null; try { post = makePost(renderer, { night }); } catch { post = null; }
  const sun = ctx.scene.children.find((o) => o.isDirectionalLight);
  catchUp(ctx, call0, vehicle);
  const cam = new T.PerspectiveCamera(50, 1, 0.1, 700);
  const home = { target: v3(ctx.decor.focus || [0, 1, 0]), pos: v3(ctx.decor.cam || [16, 12, 22]) };
  const orb = { target: home.target.clone(), r: 0, th: 0, ph: 0, spin: true, idle: 0 };
  const setHome = () => { orb.target.copy(home.target); const d = home.pos.clone().sub(home.target); orb.r = d.length() * (cam.aspect < 1 ? Math.min(1.9, 1.15 / cam.aspect) : 1); orb.th = Math.atan2(d.x, d.z); orb.ph = Math.acos(d.y / orb.r); };
  const place = () => { orb.ph = Math.max(0.15, Math.min(1.45, orb.ph)); orb.r = Math.max(4, Math.min(140, orb.r)); cam.position.set(orb.target.x + orb.r * Math.sin(orb.ph) * Math.sin(orb.th), orb.target.y + orb.r * Math.cos(orb.ph), orb.target.z + orb.r * Math.sin(orb.ph) * Math.cos(orb.th)); cam.lookAt(orb.target); };
  // souris / doigts
  const el = renderer.domElement, pts = new Map(); let lastPinch = 0;
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }); orb.spin = false; orb.idle = 0; });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (lastPinch) orb.r *= lastPinch / d; lastPinch = d; }
    else if (p.pan) { const k = orb.r * 0.0016, f = new T.Vector3(Math.sin(orb.th), 0, Math.cos(orb.th)), r = new T.Vector3(f.z, 0, -f.x); orb.target.addScaledVector(r, -dx * k).addScaledVector(f, -dy * k); }
    else { orb.th -= dx * 0.006; orb.ph -= dy * 0.005; }
    orb.idle = 0;
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) lastPinch = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); orb.r *= e.deltaY > 0 ? 1.1 : 0.9; orb.idle = 0; }, { passive: false });
  let labels = true, alive = true, doneAt = 0;
  wrap.querySelector('.v3d-btns').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'close') close();
    if (a === 'cam') { setHome(); }
    if (a === 'lbl') { labels = !labels; }
    if (a === 'spin') { orb.spin = !orb.spin; }
  });
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const resize = () => { const w = wrap.clientWidth, h = wrap.clientHeight; renderer.setSize(w, h); post?.setSize(w, h, renderer.getPixelRatio()); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(wrap); resize(); setHome();
  // ombres plus nettes : le soleil vise le lieu de l'intervention
  if (sun) { sun.target.position.copy(home.target); sun.position.copy(home.target).add(new T.Vector3(30, 50, 25)); ctx.scene.add(sun.target); Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42 }); sun.shadow.camera.updateProjectionMatrix(); }
  // panneau d'état
  const $t = wrap.querySelector('.v3d-title'), $a = wrap.querySelector('.v3d-addr'), $p = wrap.querySelector('.v3d-phase'), $l = wrap.querySelector('.v3d-list');
  let syncT = 0;
  const sync = () => {
    const c = getCall(); if (!c) { close(); return; }
    const eng = syncScene(ctx, c, vehicle, radioLog);
    $t.textContent = `${c.num?.slice(-3) || ''} · ${c.ticket?.motif || c.tpl?.titre || 'Intervention'}`;
    $a.textContent = c.location?.label || c.ticket?.adresse || '';
    const on = eng.filter((v) => v.callId === c.id && ON.includes(v.status)), road = eng.filter((v) => v.callId === c.id && ['attente', 'route'].includes(v.status));
    if (ctx.done && !doneAt) doneAt = performance.now();
    $p.textContent = ctx.done ? '✔ Intervention terminée : les secours repartent, la vue 3D va se fermer.'
      : on.length ? `🚨 Secours sur place (${on.length} engin${on.length > 1 ? 's' : ''})${road.length ? ` · ${road.length} autre${road.length > 1 ? 's' : ''} en route` : ''}. ${ctx.R.txt?.on || ''}`
        : road.length ? `🚒 Secours en route. En attendant, voici la situation sur place. ${ctx.R.txt?.wait || ''}` : `Aucun engin sur place pour l'instant : voici la situation. ${ctx.R.txt?.wait || ''}`;
    $l.innerHTML = '';
    for (const v of eng) { const s = STATUS[v.status] || {}; const row = document.createElement('span'); row.className = 'vchip'; row.style.background = s.color || '#555'; row.title = s.label || v.status; row.textContent = `${v.id} · ${s.label || v.status}${v.status === 'route' && v.eta ? ` ${fmt((v.eta - Date.now()) / 1000)}` : ''}`; $l.append(row); }
    if (doneAt && performance.now() - doneAt > 15000) close(); // intervention finie : plus rien à voir
  };
  sync();
  let last = performance.now();
  const loop = (now) => {
    if (!alive) return;
    const raw = (now - last) / 1000, dt = Math.min(0.1, raw); last = now;
    if (raw > 0 && raw < 0.5) { Q.ema += (raw - Q.ema) * 0.05; Q.t += raw; }
    if (Q.t > 2.5 && Q.ema > 1 / 38 && Q.lvl < 5) { // l'appareil peine : on allège d'un cran
      Q.t = 0; Q.lvl++;
      if (Q.lvl === 1 || Q.lvl === 2) { Q.pr = Math.max(0.75, Q.pr * 0.75); renderer.setPixelRatio(Q.pr); resize(); }
      else if (Q.lvl === 3 && post) post.bloom = false;
      else if (Q.lvl === 4 && sun) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      else if (Q.lvl === 5) { post = null; Q.pr = Math.max(0.6, Q.pr * 0.8); renderer.setPixelRatio(Q.pr); resize(); }
    } else if (Q.t > 2.5) Q.t = 0;
    syncT += dt; if (syncT > 0.5) { syncT = 0; sync(); if (!alive) return; }
    orb.idle += dt; if (orb.spin || orb.idle > 25) { orb.th += dt * 0.07; }
    stepScene(ctx, dt);
    for (const l of ctx.labels) l.visible = labels && (l.parent?.visible !== false);
    place();
    for (const oc of ctx.decor.root.userData.occ || []) oc.o.visible = oc.side > 0 ? cam.position.z < oc.at : cam.position.z > -oc.at;
    sky.follow(cam);
    if (post) post.render(ctx.scene, cam); else { renderer.setRenderTarget(null); renderer.render(ctx.scene, cam); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  function close() {
    if (!alive) return;
    alive = false; ro.disconnect(); document.removeEventListener('keydown', onKey);
    ctx.scene.traverse((o) => { if (o.material?.map) o.material.map.dispose(); });
    sky.dispose(); post?.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); wrap.remove();
  }
  return { close, ctx, quality: Q };
}
