// Vue 3D d'une intervention (chargée seulement quand on clique sur « 🎥 Voir en 3D »).
// La scène suit le jeu : la situation sur place, puis chaque engin engagé arrive quand il arrive dans le jeu,
// son équipage fait son travail (soins, lances, échelle, désincarcération, police, RAID…), puis repart.
import { T, person, updatePerson, vehicle3d, label, fire, updateFire, smoke, updateSmoke, jet, updateJet, sparks, updateSparks, stretcher, box, plane, cyl, at, rnd, tape, boat } from './kit.js';
import { DECORS } from './decors.js';
import { recipeFor } from './missions.js';

const ON = ['lieux', 'intervention'];
const CREW = { VSAV: 3, FPT: 4, FPTL: 4, EPA: 2, VSR: 3, CCF: 4, VL: 1, VTU: 2, VPL: 3, SMUR: 3, AMBU: 2, HELI: 3, PS: 2, BAC: 3, GEND: 2, PSIG: 3, RAID: 6 };
const KIND = { SMUR: 'smur', AMBU: 'ambu', HELI: 'smur', PS: 'police', BAC: 'police', GEND: 'gend', PSIG: 'gend', RAID: 'raid' };
const ROLE = { VSAV: 'soin', SMUR: 'soin', AMBU: 'soin', HELI: 'soin', FPT: 'feu', FPTL: 'feu', CCF: 'feu', EPA: 'echelle', VSR: 'desincar', VTU: 'travail', VPL: 'bateau', VL: 'chef', PS: 'police', BAC: 'police', GEND: 'police', PSIG: 'police', RAID: 'raid' };
const v3 = (a) => new T.Vector3(a[0], a[1] ?? 0, a[2] ?? 0);

// ---------------------------------------------------------------------
// Acteurs : personnes qui se déplacent (chemin de points, disparitions dans un bâtiment…)
// ---------------------------------------------------------------------
class Actor {
  constructor(ctx, kind, pos, o = {}) {
    this.obj = person(kind, o); this.obj.position.copy(v3(pos)); ctx.root.add(this.obj);
    this.path = []; this.speed = o.speed || 1.7; this.final = o.pose || 'stand'; this.face = null; this.wait = 0;
    this.obj.userData.pose = this.final; this.ctx = ctx;
  }
  go(points, pose = 'stand', face = null, speed) {
    this.path = points.map((p) => (Array.isArray(p) ? v3(p) : p)); this.final = pose; this.face = face ? v3(face) : null; if (speed) this.speed = speed;
  }
  get moving() { return this.path.length > 0; }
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
        if (dist <= step) { o.position.x = p.x; o.position.z = p.z; this.path.shift(); }
        else { d.multiplyScalar(step / dist); o.position.add(d); o.rotation.y = Math.atan2(d.x, d.z); }
        u.pose = this.speed > 2.4 ? 'run' : 'walk';
      }
      if (!this.path.length) { u.pose = this.final; if (this.face) o.rotation.y = Math.atan2(this.face.x - o.position.x, this.face.z - o.position.z); }
    }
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
  scene.fog = new T.Fog(scene.background, R.fog ? 20 : 60, R.fog ? 70 : 190);
  scene.add(new T.HemisphereLight(night ? '#4a5a80' : '#ffffff', night ? '#101418' : '#6a7a5a', night ? 0.95 : 1.1));
  const sun = new T.DirectionalLight(night ? '#9fb2e0' : '#fff3dd', night ? 0.6 : 1.5); sun.position.set(30, 50, 25); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 150 }); scene.add(sun);
  scene.add(plane(420, 420, R.ground || '#6f9a4a', 0, -0.01, 0));
  const root = new T.Group(); scene.add(root);
  const decor = DECORS[R.d](R.o || {}); root.add(decor.root);
  const ctx = {
    call, R, scene, root, decor, spots: decor.spots, night, actors: [], victims: [], witnesses: [], suspects: [], hostages: [], fires: [], smokes: [], fx: [], labels: [],
    veh: {}, t: 0, fireLevel: R.fire ? (R.fire.level ?? 1) : 0, water: 0, stretchers: [],
    spot(s) { if (Array.isArray(s)) return s; const p = decor.spots[s]; return Array.isArray(p) ? p : [0, 0, 0]; },
    add(o) { root.add(o); return o; },
    label(obj, text, col, h = 2.4, scale = 0.8) { const l = label(text, col, undefined, scale); l.position.set(0, h, 0); obj.add(l); ctx.labels.push(l); return l; },
  };
  // victimes, témoins, individus, otages
  for (const d of R.v || []) {
    const a = new Actor(ctx, d.k || 'civil', ctx.spot(d.at || 'victim'), { pose: d.pose || 'lie', top: d.top });
    a.obj.rotation.y = d.ry ?? 0; a.obj.userData.agite = d.agite; a.def = d; a.home = ctx.spot(d.at || 'victim');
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
  // ombres
  root.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = o.geometry.type !== 'PlaneGeometry'; o.receiveShadow = true; } });
  return ctx;
}

// ---------------------------------------------------------------------
// Les engins : arrivée, équipage, départ
// ---------------------------------------------------------------------
function parkSpot(ctx, type) {
  if (type === 'HELI') return ctx.spots.heli ? [...ctx.spots.heli] : [ctx.decor.park[0][0] - 30, 0, ctx.decor.park[0][1] + 14];
  const used = new Set(Object.values(ctx.veh).map((x) => x.slot));
  let i = ctx.decor.park.findIndex((p, k) => !used.has(k)); if (i < 0) i = Object.keys(ctx.veh).length;
  return i;
}
function spawnVehicle(ctx, v) {
  const obj = vehicle3d(v.type); obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  const rec = { id: v.id, type: v.type, obj, state: 'arriving', crew: [], since: null, t: 0 };
  ctx.label(obj, v.id, '#ffffff', v.type === 'HELI' ? 4.6 : 4.2, 0.75);
  if (v.type === 'HELI') {
    const p = parkSpot(ctx, 'HELI'); rec.park = p; rec.from = [p[0] - 40, 40, p[2] + 30]; obj.position.set(...rec.from);
  } else {
    const slot = parkSpot(ctx, v.type); rec.slot = slot;
    const pk = ctx.decor.park[slot] || [ctx.decor.park[0][0] - 10 * slot, ctx.decor.park[0][1], Math.PI / 2];
    rec.park = [pk[0], 0, pk[1]]; rec.ry = pk[2];
    const dir = Math.sin(pk[2]) >= 0 ? 1 : -1;
    rec.from = [pk[0] - dir * 70, 0, pk[1]]; obj.position.set(...rec.from); obj.rotation.y = pk[2];
  }
  ctx.add(obj); ctx.veh[v.id] = rec;
  return rec;
}
function leaveVehicle(ctx, rec, status) {
  if (rec.state === 'leaving') return;
  rec.state = 'leaving'; rec.t = 0;
  for (const a of rec.crew) a.remove(); ctx.actors = ctx.actors.filter((a) => !rec.crew.includes(a)); rec.crew = [];
  // transport : la victime (sur le brancard) part avec lui
  if (status === 'transport' && rec.carry) { rec.carry.obj.visible = false; rec.carry.gone = true; if (rec.carry.stretcher) rec.carry.stretcher.visible = false; }
  if (rec.hose) for (const j of rec.hose) j.userData.on = false;
}

// Équipage : chacun sait quoi faire selon son engin et la mission
function crewJobs(ctx, rec) {
  const R = ctx.R, type = rec.type, role = R.roles?.[type] || ROLE[type] || 'chef';
  const n = CREW[type] || 2, kind = KIND[type] || 'pompier';
  const base = rec.obj.position, side = [base.x + Math.cos(rec.obj.rotation.y) * 1.8, 0, base.z - Math.sin(rec.obj.rotation.y) * 1.8];
  const inside = ctx.decor.inside, far = ctx.decor.far && ctx.spots.trail && type !== 'HELI';
  const route = (target, tIn) => {
    const pts = [];
    if (far) pts.push(...ctx.spots.trail.map(([x, z]) => [x + rnd(-0.6, 0.6), 0, z]));
    if (tIn && inside) pts.push(inside.door, { hide: 1.4 }, { tp: inside.enter });
    pts.push(target); return pts;
  };
  const vict = ctx.victims.filter((a) => !a.gone);
  const main = vict[0], target = R.target ? ctx.spot(R.target) : main ? [main.obj.position.x, main.obj.position.y, main.obj.position.z] : ctx.spot('front');
  const tIn = R.inside ?? !!(main && inside && main.obj.position.y > 0.1 && !main.def?.out);
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const a = new Actor(ctx, kind, side, { pose: 'stand' }); a.obj.visible = false; a.wait = 0.4 + i * 0.5; ctx.actors.push(a); rec.crew.push(a);
    let job = null;
    if (role === 'soin' && main && main.obj.userData.pose === 'swim' && ctx.spots.shore) job = () => a.go(route(ring(ctx.spot('shore'), i, n, 1.6), false), i ? 'stand' : 'point', target, 1.8);
    else if (role === 'soin' && main) job = () => { const c = [main.obj.position.x, main.obj.position.y, main.obj.position.z]; a.go(route(ring(c, i + (rec.off || 0), n + 1, 1.05), tIn), main.def?.pose === 'cpr' || R.cpr ? (i === 0 ? 'cpr' : 'kneel') : ['sit', 'stand', 'wave', 'call'].includes(main.obj.userData.pose) ? (i ? 'stand' : 'kneel') : 'kneel', c, far ? 3 : 1.8); };
    else if (role === 'feu' && ctx.fires.length) {
      const f = ctx.fires[i % ctx.fires.length].position, hoseN = Math.min(2, n - 1);
      if (i < hoseN) job = () => {
        const fp = R.hoseFrom ? ctx.spot(R.hoseFrom) : null;
        const d = fp ? v3(fp) : new T.Vector3(f.x + (i ? 2.5 : -2.5), 0, Math.max(f.z + 6, (ctx.spots.front?.[2] ?? f.z + 6)));
        const hy = fp?.[1] || 0;
        a.go(route([d.x, hy, d.z], !!R.hoseIn), 'hose', [f.x, f.y, f.z], 2.2);
        const j = jet(); ctx.add(j); j.userData.from.set(d.x, hy + 1.3, d.z); j.userData.to.set(f.x, f.y + 0.6, f.z); (rec.hose ||= []).push(j); a.jet = j;
      };
      else job = () => a.go([[side[0] + rnd(-2, 2), 0, side[2] + (i - 2) * 1.2]], i === n - 1 ? 'point' : 'stand', target);
    } else if ((role === 'feu' || role === 'travail' || role === 'desincar') && (R.work || main || ctx.spots.work)) {
      const w = R.work ? ctx.spot(R.work) : target;
      job = () => a.go(route(ring(w, i, n, R.workR || 1.6, -1.4, 1.4), tIn && !R.work), R.workPose || (role === 'desincar' || role === 'travail' ? 'work' : 'kneel'), w, far ? 3 : 1.8);
      if (role === 'desincar' && i === 0 && ctx.crashCar) { const s = sparks(); s.position.copy(ctx.crashCar.position).add(new T.Vector3(0.9, 0.8, 0)); s.visible = false; ctx.add(s); ctx.fx.push({ o: s, up: updateSparks, when: () => rec.since != null && ctx.t - rec.since > 8 && rec.state === 'parked' }); }
    } else if (role === 'bateau' && ctx.spots.water && main) {
      job = () => { if (i === 0) a.go(route(ctx.spot('shore'), false), 'point', target, 2.6); else a.go(route([target[0] + (i - 1.5) * 1.4, 0, target[2] + 1.2], false), 'swim', null, 2.2); };
    } else if (role === 'police' && ctx.suspects.length && !R.raid) {
      const s = ctx.suspects[i % ctx.suspects.length];
      job = () => { const p = s.obj.position; a.go(route(ring([p.x, p.y, p.z], i, n, 2.2), R.sIn), i ? 'point' : 'menace', [p.x, p.y, p.z], 2.6); };
    } else if (role === 'raid') {
      const door = ctx.spots.front || target;
      job = () => a.go(route([door[0] - 2.5 + i * 1, 0, door[2] + 0.8 + (i % 2) * 0.8], false), 'shield', ctx.spots.door || target, 2.4);
    } else if (role === 'police') {
      const spotC = ctx.spots.cordon, c = spotC ? spotC[(i + (rec.off || 0)) % spotC.length] : null;
      job = () => { if (main && i === 0 && !R.cordonOnly) a.go(route(ring(target, 3, 4, 2), tIn), 'stand', target); else if (c) a.go([[c[0], 0, c[1]]], 'point', [0, 0, 0]); else a.go([[side[0] + 2, 0, side[2] + i]], 'stand', target); };
    } else if (role === 'echelle') {
      job = () => a.go([[side[0] + i * 1.4, 0, side[2]]], i ? 'point' : 'stand', ctx.spot(R.ladderTo || 'win'));
    } else {
      job = () => a.go(route(ring(target, 0, 1, 3.5), false), 'point', target);
    }
    jobs.push(job);
  }
  rec.jobs = jobs;
}

// ---------------------------------------------------------------------
// Mise à jour : suit l'état du jeu (appelé ~2 fois par seconde) et anime (à chaque image)
// ---------------------------------------------------------------------
export function syncScene(ctx, call, vehicle) {
  ctx.call = call;
  const engaged = (call?.engaged || []).map(vehicle).filter(Boolean);
  for (const v of engaged) {
    const here = v.callId === call.id && ON.includes(v.status);
    let rec = ctx.veh[v.id];
    if (here && (!rec || rec.state === 'gone')) { if (rec) delete ctx.veh[v.id]; rec = spawnVehicle(ctx, v); }
    if (rec && !here && rec.state !== 'leaving' && rec.state !== 'gone' && rec.state !== 'arriving') leaveVehicle(ctx, rec, v.status);
    if (rec && rec.state === 'arriving' && !here && (rec.t > 0.5)) leaveVehicle(ctx, rec, v.status);
    if (rec) rec.status = v.status;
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
    if (rec.state === 'arriving') {
      const dur = rec.type === 'HELI' ? 6 : 4.5, k = Math.min(1, rec.t / dur), e = 1 - (1 - k) ** 3;
      o.position.lerpVectors(v3(rec.from), v3(rec.park), e);
      if (rec.type === 'HELI') o.rotation.y = -0.6 * (1 - e);
      if (k >= 1) { rec.state = 'parked'; rec.since = ctx.t; crewJobs(ctx, rec); rec.jobs.forEach((j) => j()); if (ctx.R.cordon && !ctx.cordonUp && /PS|BAC|GEND|PSIG|RAID/.test(rec.type) && ctx.spots.cordon) { ctx.cordonUp = true; ctx.add(tape(ctx.spots.cordon)); } }
    } else if (rec.state === 'leaving') {
      if (rec.type === 'HELI') { o.position.y += dt * 4; o.position.x += dt * 6; }
      else { const d = Math.sin(o.rotation.y) >= 0 ? 1 : -1; o.position.x += d * dt * Math.min(14, 2 + rec.t * 5); }
      if (rec.t > 9) { ctx.root.remove(o); rec.state = 'gone'; }
    }
    if (o.userData.rotor) { o.userData.rotor.rotation.y += dt * (rec.state === 'parked' && rec.t > 40 ? 3 : 22); o.userData.tail.rotation.x += dt * 30; }
    // gyrophares
    if (o.userData.lights) o.userData.lights.forEach((m, i) => { m.material.emissiveIntensity = (Math.floor(ctx.t * 4 + i) % 2) ? 1.4 : 0.05; });
    // échelle : se déploie vers la fenêtre
    if (o.userData.ladder && rec.state === 'parked') {
      const L = o.userData.ladder, tg = v3(ctx.spot(R.ladderTo || 'win')), base = new T.Vector3(); L.turn.getWorldPosition(base);
      const d = tg.clone().sub(base), yaw = Math.atan2(d.x, d.z) - o.rotation.y, el = Math.atan2(d.y, Math.hypot(d.x, d.z));
      const k = Math.min(1, Math.max(0, (ctx.t - rec.since - 3) / 8));
      L.turn.rotation.y = yaw * k; L.arm.rotation.x = -el * k; L.arm.scale.z = 1 + (Math.max(0.2, d.length() / 8) - 1) * k;
    }
    // brancard : après quelques instants de soins, la victime est installée dessus
    if (rec.state === 'parked' && ['VSAV', 'AMBU'].includes(rec.type) && !rec.carry && ctx.t - rec.since > (R.stretcherAfter || 28)) {
      const vic = ctx.victims.find((a) => !a.gone && !a.onStretcher && !a.def?.stay && (!ctx.spots.water || a.rescued || a.obj.userData.pose !== 'swim'));
      if (vic) {
        const p = vic.obj.position, s = stretcher(); s.position.set(p.x + 0.9, p.y, p.z); s.rotation.y = 0; ctx.add(s);
        vic.obj.position.set(p.x + 0.9, p.y + 0.78, p.z + 0.9); vic.obj.rotation.y = 0; vic.obj.userData.pose = 'lie'; vic.final = 'lie'; vic.onStretcher = true; vic.stretcher = s; rec.carry = vic;
      }
    }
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
  if (anyOn && !ctx.witnessMoved) { ctx.witnessMoved = true; for (const w of ctx.witnesses) { if (w.def.stay) continue; const p = w.obj.position; w.go([[p.x + (w.def.away?.[0] ?? 2), p.y, p.z + (w.def.away?.[1] ?? 2)]], w.def.after || 'stand', ctx.victims[0]?.obj.position ? [ctx.victims[0].obj.position.x, 0, ctx.victims[0].obj.position.z] : null, 1.4); } }
  // victime : se calme une fois prise en charge ; dans l'eau, ramenée au bord par les plongeurs
  for (const vic of ctx.victims) {
    if (vic.def.after && anyOn && !vic.calmed && ctx.t > (vic.def.afterT || 0)) { vic.calmed = true; vic.final = vic.def.after; if (!vic.moving) vic.obj.userData.pose = vic.def.after; }
    if (ctx.spots.water && vic.obj.userData.pose === 'swim' && !vic.rescued) {
      const boat = Object.values(ctx.veh).find((r) => r.type === 'VPL' && r.state === 'parked' && ctx.t - r.since > 20) || (R.rescueBy && Object.values(ctx.veh).find((r) => R.rescueBy.includes(r.type) && r.state === 'parked' && ctx.t - r.since > 25));
      if (boat) { vic.rescued = true; const sh = ctx.spot('shore'); vic.go([[sh[0] + 0.5, 0, sh[2] + 0.8]], 'lie', null, 1.2); }
    }
    if (vic.gone) vic.obj.visible = false;
  }
  // individus : mains en l'air quand la police arrive, puis emmenés
  const pol = Object.values(ctx.veh).filter((r) => /PS|BAC|GEND|PSIG/.test(r.type) && r.state === 'parked');
  const raid = Object.values(ctx.veh).find((r) => r.type === 'RAID' && r.state === 'parked');
  const needRaid = !!R.raid;
  for (const s of ctx.suspects) {
    const since = pol.length ? ctx.t - Math.min(...pol.map((r) => r.since)) : -1, rs = raid ? ctx.t - raid.since : -1;
    const caught = needRaid ? rs > (R.raidAfter || 45) || (ctx.done && (pol.length || raid)) : since > 10 || (ctx.done && pol.length);
    if (caught && !s.caught) { s.caught = true; s.final = 'handsup'; s.obj.userData.pose = 'handsup'; s.caughtAt = ctx.t; }
    if (s.caught && !s.led && ctx.t - s.caughtAt > 8) { s.led = true; const car = (pol[0] || raid)?.obj.position; if (car) s.go([...(R.sIn && ctx.decor.inside ? [ctx.decor.inside.enter, { hide: 1 }, { tp: ctx.decor.inside.door }] : []), [car.x, 0, car.z + 1.6]], 'stand', null, 1.4); }
    if (s.led && !s.moving && !s.hidden) { s.hidden = true; s.obj.visible = false; }
  }
  // otages : libérés quand l'individu est maîtrisé
  if (ctx.suspects.length && ctx.suspects.every((s) => s.caught) && !ctx.freed) {
    ctx.freed = true; const out = ctx.spot('front');
    ctx.hostages.forEach((h, i) => { h.wait = 1 + i * 0.8; h.go([...(ctx.decor.inside && h.obj.position.y > 0.1 ? [ctx.decor.inside.door] : []), [out[0] - 4 + i * 1.2, 0, out[2] + 1.5]], 'sit', null, 1.6); });
  }
  for (const a of ctx.actors) a.update(dt);
  R.step?.(ctx, dt);
}

// ---------------------------------------------------------------------
// Fenêtre : rendu, caméra qui tourne autour, panneau d'état
// ---------------------------------------------------------------------
export function open3d({ getCall, vehicle, STATUS = {}, fmt = (s) => `${Math.round(s)} s` }) {
  const call0 = getCall(); if (!call0) return;
  const hour = new Date().getHours(), night = call0.tpl?.nuit === true || hour >= 21 || hour < 6;
  const wrap = document.createElement('div'); wrap.className = 'v3d';
  wrap.innerHTML = `<div class="v3d-top"><div><b class="v3d-title"></b><small class="v3d-addr"></small></div><div class="v3d-btns"><button class="btn sm" data-a="cam" title="Revenir à la vue de départ">🎯 Recentrer</button><button class="btn sm" data-a="lbl" title="Afficher ou cacher les noms">🏷 Noms</button><button class="btn sm" data-a="spin" title="La caméra tourne toute seule autour de la scène">🔄 Tourner</button><button class="btn sm danger" data-a="close" title="Fermer la vue 3D">✕ Fermer</button></div></div><div class="v3d-phase"></div><div class="v3d-list"></div><div class="v3d-help">Glissez pour tourner · molette ou deux doigts pour zoomer · clic droit ou Maj pour déplacer</div>`;
  document.body.append(wrap);
  const renderer = new T.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace; wrap.prepend(renderer.domElement);
  const ctx = buildScene(call0, night);
  const cam = new T.PerspectiveCamera(50, 1, 0.1, 600);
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
  let labels = true, alive = true;
  wrap.querySelector('.v3d-btns').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'close') close();
    if (a === 'cam') { setHome(); }
    if (a === 'lbl') { labels = !labels; }
    if (a === 'spin') { orb.spin = !orb.spin; }
  });
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const resize = () => { const w = wrap.clientWidth, h = wrap.clientHeight; renderer.setSize(w, h); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(wrap); resize(); setHome();
  // panneau d'état
  const $t = wrap.querySelector('.v3d-title'), $a = wrap.querySelector('.v3d-addr'), $p = wrap.querySelector('.v3d-phase'), $l = wrap.querySelector('.v3d-list');
  let syncT = 0;
  const sync = () => {
    const c = getCall(); if (!c) { $p.textContent = 'Intervention terminée.'; ctx.done = true; return; }
    const eng = syncScene(ctx, c, vehicle);
    $t.textContent = `${c.num?.slice(-3) || ''} · ${c.ticket?.motif || c.tpl?.titre || 'Intervention'}`;
    $a.textContent = c.location?.label || c.ticket?.adresse || '';
    const on = eng.filter((v) => v.callId === c.id && ON.includes(v.status)), road = eng.filter((v) => v.callId === c.id && ['attente', 'route'].includes(v.status));
    $p.textContent = ctx.done ? '✔ Intervention terminée : les secours ont fini leur travail.'
      : on.length ? `🚨 Secours sur place (${on.length} engin${on.length > 1 ? 's' : ''})${road.length ? ` · ${road.length} autre${road.length > 1 ? 's' : ''} en route` : ''}. ${ctx.R.txt?.on || ''}`
        : road.length ? `🚒 Secours en route. En attendant, voici la situation sur place. ${ctx.R.txt?.wait || ''}` : `Aucun engin sur place pour l'instant : voici la situation. ${ctx.R.txt?.wait || ''}`;
    $l.innerHTML = '';
    for (const v of eng) { const s = STATUS[v.status] || {}; const row = document.createElement('span'); row.className = 'vchip'; row.style.background = s.color || '#555'; row.title = s.label || v.status; row.textContent = `${v.id} · ${s.label || v.status}${v.status === 'route' && v.eta ? ` ${fmt((v.eta - Date.now()) / 1000)}` : ''}`; $l.append(row); }
  };
  sync();
  let last = performance.now();
  const loop = (now) => {
    if (!alive) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    syncT += dt; if (syncT > 0.5) { syncT = 0; sync(); }
    orb.idle += dt; if (orb.spin || orb.idle > 25) { orb.th += dt * 0.07; }
    stepScene(ctx, dt);
    for (const l of ctx.labels) l.visible = labels && (l.parent?.visible !== false);
    place();
    for (const oc of ctx.decor.root.userData.occ || []) oc.o.visible = oc.side > 0 ? cam.position.z < oc.at : cam.position.z > -oc.at;
    renderer.render(ctx.scene, cam);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  function close() {
    alive = false; ro.disconnect(); document.removeEventListener('keydown', onKey);
    ctx.scene.traverse((o) => { if (o.material?.map) o.material.map.dispose(); });
    renderer.dispose(); renderer.forceContextLoss?.(); wrap.remove();
  }
  return { close, ctx };
}
