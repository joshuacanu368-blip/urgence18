// Gestion des moyens : cycle de vie des véhicules, déplacements réels sur la carte, messages radio.
import { bus, haversine, fill, sim, pick, fmtDist, api } from './util.js';
import { VEHICLE_TYPES, HOSPITALS, STATUS, baseType, requiredFor, coverage, needLabel } from './data/stations.js';
import { G, addLine, maybeFinish } from './game.js';
import { beep } from './audio.js';

export const vehicle = (id) => G.vehicles.find((v) => v.id === id);
export const station = (id) => G.stations.find((s) => s.id === id);

// Durée simulée (s) -> durée réelle (ms)
const realMs = (simSec) => (simSec * 1000) / sim.speed;

function setStatus(v, status, note = '') {
  v.status = status;
  v.history.push({ t: Date.now(), status, note });
  const st = station(v.station);
  if (st) {
    const vs = st.vehicleIds.map(vehicle);
    st.activite = vs.filter((x) => !['dispo', 'indispo'].includes(x.status)).length;
    const dispo = vs.filter((x) => x.status === 'dispo').length;
    st.statut = dispo === 0 ? 'Saturé' : st.activite >= Math.ceil(vs.length / 2) ? 'Activité soutenue' : 'Opérationnel';
  }
  bus.emit('vehicle:update', v);
}

export function radio(from, text, call, kind = 'info') {
  const msg = { id: `R${G.radio.length + 1}`, t: Date.now(), from, text, callId: call?.id || null, callNum: call?.num || '', kind, ack: false };
  G.radio.push(msg);
  if (call) { call.radioIds.push(msg.id); }
  beep.radio();
  bus.emit('radio', msg);
  return msg;
}

export function ackRadio(id) {
  const m = G.radio.find((x) => x.id === id);
  if (m && !m.ack) {
    m.ack = true; m.ackAt = Date.now();
    const c = G.calls.find((x) => x.id === m.callId);
    if (c) c.radioAcked = (c.radioAcked || 0) + 1;
    bus.emit('radio:ack', m);
  }
}

// --------- Itinéraires ---------
async function getRoute(from, to) {
  try {
    const r = await api(`/api/route?from=${from[0]},${from[1]}&to=${to[0]},${to[1]}`);
    if (r.route && r.route.coords?.length > 1) return r.route;
  } catch {}
  const d = haversine(from, to) * 1.3;
  return { distance: d, duration: d / (60 / 3.6), coords: [from, to], source: 'estimation' };
}

function prepareRoute(route) {
  const cum = [0];
  for (let i = 1; i < route.coords.length; i++) cum.push(cum[i - 1] + haversine(route.coords[i - 1], route.coords[i]));
  return { ...route, cum, total: cum[cum.length - 1] || 1 };
}

function posAlong(route, frac) {
  const target = route.total * Math.min(1, Math.max(0, frac));
  let i = 1;
  while (i < route.cum.length && route.cum[i] < target) i++;
  if (i >= route.coords.length) return route.coords[route.coords.length - 1];
  const a = route.coords[i - 1], b = route.coords[i];
  const seg = route.cum[i] - route.cum[i - 1] || 1;
  const f = (target - route.cum[i - 1]) / seg;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

async function drive(v, to, { urgent = true, onArrive }) {
  const vt = VEHICLE_TYPES[v.type] || {};
  if (vt.air) { // hélicoptère : ligne droite
    const d = haversine(v.pos, to);
    const r = prepareRoute({ distance: d, duration: 90 + d / (vt.kmh / 3.6), coords: [v.pos, to], source: 'vol' });
    v.route = r; v.dest = to;
    v.move = { start: Date.now(), elapsed: 0, simDuration: r.duration, onArrive };
    v.eta = Date.now() + realMs(r.duration);
    bus.emit('vehicle:route', v);
    return;
  }
  const r = prepareRoute(await getRoute(v.pos, to));
  const factor = (urgent ? 0.8 : 1.05) / (vt.speed || 1);
  v.route = r;
  v.dest = to;
  v.move = { start: Date.now(), elapsed: 0, simDuration: Math.max(40, r.duration * factor), onArrive };
  v.eta = Date.now() + realMs(v.move.simDuration);
  bus.emit('vehicle:route', v);
}

// --------- Engagement ---------
export function nearestAvailable(type, point) {
  return G.vehicles.filter((v) => (v.type === type || baseType(v.type) === type) && ['dispo', 'selection'].includes(v.status))
    .map((v) => ({ v, d: haversine(v.pos, point) })).sort((a, b) => a.d - b.d);
}

export function engage(call, ids) {
  const target = [call.location.lat, call.location.lon];
  const done = [];
  for (const id of ids) {
    const v = vehicle(id);
    if (!v || !['dispo', 'selection'].includes(v.status)) continue;
    // mémorise si un véhicule du même type était plus proche (pour l'évaluation)
    const near = nearestAvailable(baseType(v.type), target);
    const myD = haversine(v.pos, target);
    call.engageLog.push({ id, type: v.type, t: Date.now(), dist: myD, bestDist: near[0]?.d ?? myD });
    v.callId = call.id;
    call.engaged.push(id);
    setStatus(v, 'attente', `Alerté pour ${call.num}`);
    const st = station(v.station);
    st?.history.push({ t: Date.now(), text: `${v.id} engagé sur ${call.num}` });
    const prepSim = v.type === 'SMUR' ? 60 : 45 + Math.random() * 45;
    v.timer = { at: Date.now() + realMs(prepSim), fn: () => depart(v, call) };
    done.push(id);
  }
  bus.emit('fleet:update');
  return done;
}

function depart(v, call) {
  setStatus(v, 'route', 'Départ');
  const st = station(v.station);
  const target = [call.location.lat, call.location.lon];
  radio(v.id, `${v.id}, parti de ${st?.nom.replace(' (fictif)', '') || 'la base'}, en route vers ${call.location.commune || 'l\'intervention'}.`, call, 'depart');
  drive(v, target, { urgent: true, onArrive: () => arrive(v, call) });
}

function arrive(v, call) {
  setStatus(v, 'lieux', 'Arrivée sur les lieux');
  const distErr = haversine(v.pos, [call.loc.lat, call.loc.lon]);
  radio(v.id, `${v.id}, arrivé sur les lieux.`, call, 'arrivee');
  if (!call.onSceneAt) {
    call.onSceneAt = Date.now();
    call.phase = 'sur les lieux';
    bus.emit('call:onscene', { call, v });
    // Mauvaise localisation : l'équipage ne trouve pas
    if (distErr > 400) {
      call.flags.wrongPlace = true;
      v.timer = { at: Date.now() + realMs(40), fn: () => radio(v.id, `Rien constaté à l'adresse indiquée (écart d'environ ${fmtDist(distErr)}). Nous recherchons… merci de recontacter le requérant.`, call, 'alerte') };
      // l'équipage finit par trouver (repositionnement automatique vers le vrai lieu)
      setTimeout(() => {
        drive(v, [call.loc.lat, call.loc.lon], { urgent: true, onArrive: () => { radio(v.id, `${v.id}, lieu réel trouvé, nous sommes sur place.`, call, 'arrivee'); startScene(v, call); } });
        setStatus(v, 'route', 'Recherche du lieu');
      }, realMs(90));
      return;
    }
    startScene(v, call);
  } else {
    if (call.sceneEndAt && Date.now() > call.sceneEndAt) { goHome(v, call, 'Moyen non nécessaire, retour.'); return; }
    v.timer = { at: Date.now() + realMs(30), fn: () => setStatus(v, 'intervention') };
  }
}

function startScene(v, call) {
  const tpl = call.tpl;
  call.sceneEndAt = Date.now() + realMs(tpl.duree || 1200);
  v.timer = { at: Date.now() + realMs(30), fn: () => { setStatus(v, 'intervention'); radio(v.id, 'Début de reconnaissance.', call, 'reco'); } };
  // Bilan
  call.sceneTimers = [
    { at: Date.now() + realMs(150), fn: () => bilan(v, call) },
    ...(tpl.events || []).filter((e) => e.onScene).map((e) => ({ at: Date.now() + realMs(150 + (e.delay || 30) * 2), fn: () => sceneEvent(e, v, call) })),
    { at: call.sceneEndAt, fn: () => endScene(call) },
  ];
}

// Moyens manquants (seulement ceux que ce poste peut engager : le reste relève d'un autre service à informer)
export function missingMeans(call) {
  const { need } = requiredFor(call, G.poste);
  return coverage(need, call.engaged.map((id) => vehicle(id)?.type).filter(Boolean)).missing;
}
const fmtNeed = (types) => Object.entries(types).map(([t, n]) => `${n} ${needLabel(t)}`).join(', ');

function requestRenfort(call, from, types, text, reason = 'evolution') {
  if (!Object.keys(types).length) return;
  const r = { at: Date.now(), types, from, doneAt: null, reason };
  call.renforts.push(r);
  radio(from, text, call, 'renfort');
  bus.emit('notify', { kind: 'warn', text: `Demande de renfort sur ${call.num} : ${fmtNeed(types)}` });
  if (renfortSatisfied(call, r)) r.doneAt = Date.now();
}

export function renfortSatisfied(call, r) {
  const after = call.engageLog.filter((e) => e.t >= r.at).map((e) => e.type);
  if (!Object.keys(coverage(r.types, after).missing).length) return true;
  // ou bien le total engagé couvre besoin initial + renfort
  const { need } = requiredFor(call, G.poste);
  const sum = { ...need };
  for (const [k, n] of Object.entries(r.types)) sum[k] = (sum[k] || 0) + n;
  return !Object.keys(coverage(sum, call.engageLog.map((e) => e.type)).missing).length;
}

function bilan(v, call) {
  const tpl = call.tpl;
  let txt = typeof tpl.bilan === 'function' ? tpl.bilan(call) : tpl.bilan;
  txt = fill(txt || 'Situation sous contrôle.', call.v);
  const chef = call.engaged.map(vehicle).find((x) => x.type === 'VL' && x.status !== 'route') || v;
  radio(chef.id, `Bilan : ${txt}`, call, 'bilan');
  call.bilanText = txt;
  const miss = missingMeans(call);
  if (Object.keys(miss).length) {
    requestRenfort(call, chef.id, miss, `Demandons en renfort : ${fmtNeed(miss)}.`, 'manque');
  } else if (tpl.renfortSurPlace) {
    requestRenfort(call, chef.id, tpl.renfortSurPlace, `Demandons en renfort : ${fmtNeed(tpl.renfortSurPlace)}.`);
  }
}

function sceneEvent(e, v, call) {
  if (e.when && !e.when(call)) return;
  // renfort d'un service que ce poste n'engage pas : l'autre service s'en charge
  const types = Object.fromEntries(Object.entries(e.renfort || {}).filter(([k]) => Object.keys(requiredFor({ tpl: { moyens: { required: { [k]: 1 } } } }, G.poste).need).length));
  if (!Object.keys(types).length) { radio(v.id, e.radio, call, 'info'); return; }
  requestRenfort(call, v.id, types, e.radio);
}

function endScene(call) {
  const on = call.engaged.map(vehicle).filter((x) => x.callId === call.id && ['lieux', 'intervention'].includes(x.status));
  radio(on[0]?.id || 'CTA', 'Fin d\'intervention sur les lieux.', call, 'fin');
  call.phase = 'terminée';
  call.sceneDoneAt = Date.now();
  let transported = false;
  for (const v of call.engaged.map(vehicle)) {
    if (v.callId !== call.id) continue;
    if (['lieux', 'intervention'].includes(v.status)) {
      if (call.tpl.transport && !transported && ['VSAV', 'AMBU', 'HELI'].includes(v.type)) {
        transported = true;
        const h = HOSPITALS.map((x) => ({ x, d: haversine(v.pos, [x.lat, x.lon]) })).sort((a, b) => a.d - b.d)[0].x;
        setStatus(v, 'transport', `Transport vers ${h.nom}`);
        radio(v.id, `${v.id}, transport d'une victime vers ${h.nom.replace(' (fictif)', '')}.`, call, 'transport');
        drive(v, [h.lat, h.lon], { urgent: false, onArrive: () => {
          setStatus(v, 'hopital', 'Arrivé à l\'hôpital');
          radio(v.id, `${v.id}, arrivé à l'hôpital, victime confiée au service des urgences.`, call, 'hopital');
          v.timer = { at: Date.now() + realMs(600), fn: () => goHome(v, call, 'Quitte l\'hôpital, retour au centre.') };
        } });
      } else goHome(v, call, 'Retour au centre.');
    } else if (['attente', 'route'].includes(v.status)) {
      goHome(v, call, 'Annulé, retour au centre.');
    }
  }
  maybeFinish(call);
  bus.emit('call:update', call);
}

function goHome(v, call, msg) {
  const st = station(v.station);
  setStatus(v, 'retour', msg);
  radio(v.id, `${v.id}, ${msg.charAt(0).toLowerCase() + msg.slice(1)}`, call, 'retour');
  drive(v, [st.lat, st.lon], { urgent: false, onArrive: () => {
    setStatus(v, 'dispo', 'Disponible au centre');
    radio(v.id, `${v.id}, de retour au centre, disponible.`, call, 'dispo');
    v.callId = null; v.route = null; v.dest = null; v.eta = null;
    bus.emit('vehicle:route', v);
  } });
}

// --------- Boucle ---------
export function tick(dt) {
  const now = Date.now();
  for (const v of G.vehicles) {
    if (v.timer && now >= v.timer.at) { const fn = v.timer.fn; v.timer = null; fn(); }
    if (v.move) {
      v.move.elapsed += (dt * sim.speed) / 1000; // secondes simulées
      const frac = v.move.elapsed / v.move.simDuration;
      v.pos = posAlong(v.route, frac);
      v.eta = now + realMs(Math.max(0, v.move.simDuration - v.move.elapsed));
      if (frac >= 1) { const cb = v.move.onArrive; v.move = null; v.pos = v.route.coords[v.route.coords.length - 1]; cb && cb(); }
      bus.emit('vehicle:move', v);
    }
  }
  for (const c of G.calls) {
    if (!c.sceneTimers) continue;
    for (const t of c.sceneTimers) if (!t.done && now >= t.at) { t.done = true; t.fn(); }
  }
}

export function cancelVehicle(id) {
  const v = vehicle(id);
  if (!v || !v.callId) return;
  const call = G.calls.find((c) => c.id === v.callId);
  if (['attente', 'route'].includes(v.status)) { v.timer = null; v.move = null; goHome(v, call, 'Engagement annulé, retour.'); }
}

export const statusLabel = (s) => STATUS[s]?.label || s;
