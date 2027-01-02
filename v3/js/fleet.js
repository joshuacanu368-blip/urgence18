// Gestion des moyens : cycle de vie des véhicules, déplacements réels sur la carte, messages radio.
import { bus, haversine, fill, sim, pick, fmtDist, api } from './util.js';
import { VEHICLE_TYPES, HOSPITALS, STATUS, baseType, requiredFor, coverage, needLabel, serviceOf, posteServices } from './data/stations.js';
import { G, addLine, maybeFinish } from './game.js';
import { beep, audioState } from './audio.js';
import { channelOfMessage } from './channels.js';

export const vehicle = (id) => G.vehicles.find((v) => v.id === id);
export const station = (id) => G.stations.find((s) => s.id === id);

// Durée simulée (s) -> durée réelle (ms)
const realMs = (simSec) => (simSec * 1000) / sim.speed;
// Trajets : jusqu'à 4 minutes, vitesse normale ; au-delà, plus c'est loin, plus l'engin va vite
// (une heure de route devient environ 8 minutes) ; et jamais plus de 3 minutes d'attente réelle.
export function travelTime(sec) {
  const t = sec <= 240 ? sec : 240 + (sec - 240) * Math.max(0.12, 0.45 - (sec - 240) / 6000);
  return Math.min(t, 600, 180 * sim.speed);
}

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

// 'tactique' : les messages des équipes sur le canal d'intervention (voir tactical.js), juste notés et entendus
const QUIET = new Set(['fin', 'retour', 'dispo', 'recu', 'causerie', 'tactique']);
export function radio(from, text, call, kind = 'info', extra = {}) {
  // les alertes de caserne et les réponses du centre ne sont pas des messages à acquitter ;
  // les fins et les retours non plus : ils sont seulement notés à la radio, sans signal
  // (on ne signale que les départs ; le reste s'entend si la voix radio est activée)
  const info = ['alerte', 'cta', ...QUIET].includes(kind);
  const msg = { id: `R${G.radio.length + 1}`, t: Date.now(), from, text, callId: call?.id || null, callNum: call?.num || '', kind, ack: info, quiet: QUIET.has(kind), ...extra };
  msg.ch ||= channelOfMessage(from, call); // canal radio (voir channels.js)
  G.radio.push(msg);
  if (call && !info) { call.radioIds.push(msg.id); }
  if (!['alerte', ...QUIET].includes(kind) && !msg.mine && !audioState.radioOnPhone) beep.radio(); // téléphone connecté : c'est lui qui sonne
  bus.emit('radio', msg);
  return msg;
}

// --------- Alerte en caserne : « Départ VSAV 1, départ FPT 2… » ---------
const de = (commune) => (/^[AEIOUÉÈYH]/i.test(commune) ? `d'${commune}` : `de ${commune}`);
export function stationLabel(st) {
  if (!st) return 'Centre';
  if ((st.service || 'pompiers') === 'pompiers') return `Centre de secours ${de(st.commune)}`;
  return st.nom.replace(/ \(fictif\)/, '');
}
// abréviations des noms de voies, lues en entier par le haut-parleur de la caserne
const ABBR = { Gde: 'Grande', Gd: 'Grand', Av: 'Avenue', Bd: 'Boulevard', Ch: 'Chemin', Rte: 'Route', Pl: 'Place', Imp: 'Impasse', All: 'Allée', St: 'Saint', Ste: 'Sainte', Pt: 'Petit', Pte: 'Petite', Fbg: 'Faubourg', Lot: 'Lotissement', Res: 'Résidence', Qu: 'Quai' };
const expandStreet = (s) => String(s).replace(/\b([A-Z][a-z]{1,3})\.?(?=\s)/g, (m, w) => ABBR[w] || m);
const unitName = (id) => id.split(' ').slice(0, 2).join(' '); // « VSAV 1 ARL » -> « VSAV 1 »
const ORDER = ['FPT', 'FPTL', 'EPA', 'CCF', 'VSR', 'VSAV', 'VL', 'VTU', 'SMUR'];
const typeRank = (t) => { const i = ORDER.indexOf(t); return i < 0 ? 99 : i; };
function stationAlert(call, ids, renfort = false) {
  const byStation = {};
  for (const id of ids) { const v = vehicle(id); if (v) (byStation[v.station] ||= []).push(v); }
  const motif = call.ticket.motif || call.tpl.motif || 'intervention';
  const lieu = call.location ? `${call.location.numero ? `${call.location.numero} ` : ''}${call.location.voie || call.location.label || ''}${call.location.commune ? `, ${call.location.commune}` : ''}` : '';
  for (const [sid, vs] of Object.entries(byStation)) {
    const st = station(sid);
    // les engins d'incendie d'abord, puis le secours à personne, puis le reste : « Départ FPT 1, départ VSAV 1 »
    vs.sort((a, b) => typeRank(a.type) - typeRank(b.type) || a.id.localeCompare(b.id));
    const departs = vs.map((v) => `départ ${unitName(v.id)}`).join(', ');
    const Departs = departs.charAt(0).toUpperCase() + departs.slice(1);
    const text = `${renfort ? 'Renfort — ' : ''}${Departs}. ${motif}${lieu ? ` — ${lieu}` : ''}.`;
    // haut-parleur de la caserne (pas la radio) : les départs, le motif et la commune, puis on répète les départs
    const commune = call.location?.commune || '';
    const speech = `${Departs}. ${renfort ? 'En renfort. ' : ''}${motif}${commune ? `, ${commune}` : ''}. Je répète : ${departs}.`;
    bus.emit('caserne', { t: Date.now(), station: sid, stationName: stationLabel(st), units: vs.map((v) => unitName(v.id)), motif, lieu: expandStreet(lieu), renfort, callId: call.id, callNum: call.num, text, speech });
    st?.history.push({ t: Date.now(), text: `🔔 ${text}` });
  }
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
  try { // service d'itinéraires trop lent : on part quand même, avec une estimation
    const r = await Promise.race([api(`/api/route?from=${from[0]},${from[1]}&to=${to[0]},${to[1]}`), new Promise((ok) => setTimeout(() => ok({}), 4000))]);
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
    const r = prepareRoute({ distance: d, duration: travelTime(90 + d / (vt.kmh / 3.6)), coords: [v.pos, to], source: 'vol' });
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
  v.move = { start: Date.now(), elapsed: 0, simDuration: Math.max(40, travelTime(r.duration * factor)), onArrive };
  v.eta = Date.now() + realMs(v.move.simDuration);
  bus.emit('vehicle:route', v);
}

// --------- Engagement ---------
export function nearestAvailable(type, point) {
  return G.vehicles.filter((v) => (v.type === type || baseType(v.type) === type) && ['dispo', 'selection'].includes(v.status))
    .map((v) => ({ v, d: haversine(v.pos, point) })).sort((a, b) => a.d - b.d);
}

export function engage(call, ids, opts = {}) {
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
    const prepSim = call.express ? 5 : v.type === 'SMUR' ? 60 : 45 + Math.random() * 45; // « renfort express » : départ immédiat
    v.timer = { at: Date.now() + (opts.now ? 1500 : Math.min(10000, realMs(prepSim))), fn: () => depart(v, call) };
    done.push(id);
  }
  if (done.length) stationAlert(call, done, opts.renfort);
  // un engagement manuel peut répondre à une demande de renfort en attente
  for (const r of call.renforts) if (!r.decision && renfortSatisfied(call, r)) { r.decision = 'accepte'; r.doneAt = Date.now(); bus.emit('renfort:update', call); }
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
  // Mauvaise localisation (adresse fausse, mauvais point GPS…) : l'équipage ne trouve personne.
  // Il attend que l'opérateur rappelle le requérant et valide la bonne adresse ; sinon il finit par chercher seul (long).
  if (distErr > 400 && !call.flags.foundPlace) {
    const first = !call.flags.wrongPlace;
    call.flags.wrongPlace = true;
    call.lostUnits = [...new Set([...(call.lostUnits || []), v.id])];
    if (!call.onSceneAt) { call.onSceneAt = Date.now(); call.phase = 'lieu introuvable'; bus.emit('call:onscene', { call, v }); }
    if (first) {
      v.timer = { at: Date.now() + realMs(35), fn: () => {
        radio(v.id, `Rien constaté à l'adresse indiquée, personne sur place. Merci de recontacter le requérant pour avoir l'adresse exacte.`, call, 'info', { recall: true });
        bus.emit('notify', { kind: 'warn', text: `Affaire ${call.num} : les secours ne trouvent pas le lieu. Rappelez le requérant (${call.caller.phone}) et validez la bonne adresse.` });
      } };
      call.selfFindTimer = setTimeout(() => findRealPlace(call, 'self'), realMs(420));
    }
    return;
  }
  if (!call.onSceneAt || call.flags.wrongPlace && !call.flags.sceneStarted) {
    call.onSceneAt ||= Date.now();
    call.phase = 'sur les lieux';
    if (!call.flags.wrongPlace) bus.emit('call:onscene', { call, v });
    else if (call.flags.foundPlace) bus.emit('call:onscene', { call, v });
    call.flags.sceneStarted = true;
    startScene(v, call);
  } else {
    if (call.sceneEndAt && Date.now() > call.sceneEndAt) { goHome(v, call, 'Moyen non nécessaire, retour.'); return; }
    v.timer = { at: Date.now() + realMs(30), fn: () => setStatus(v, 'intervention') };
  }
}

// Bonne adresse retrouvée : soit l'opérateur a validé une nouvelle localisation, soit l'équipage a cherché seul.
function findRealPlace(call, how) {
  if (!call.flags.wrongPlace || call.flags.foundPlace || call.closedAt) return;
  const to = how === 'self' ? [call.loc.lat, call.loc.lon] : [call.location.lat, call.location.lon];
  if (how !== 'self' && haversine(to, [call.loc.lat, call.loc.lon]) > 400) {
    radio(call.lostUnits?.[0] || `Centre ${G.poste}`, 'Nouvelle adresse reçue… toujours personne à cet endroit. Vérifiez encore avec le requérant.', call, 'info', { recall: true });
    return;
  }
  call.flags.foundPlace = true;
  clearTimeout(call.selfFindTimer);
  call.phase = 'engagé';
  for (const id of call.engaged) {
    const v = vehicle(id);
    if (!v || !['lieux', 'route', 'intervention'].includes(v.status) || v.callId !== call.id) continue;
    setStatus(v, 'route', how === 'self' ? 'Recherche du lieu' : 'Nouvelle adresse');
    v.timer = null;
    drive(v, to, { urgent: true, onArrive: () => arrive(v, call) });
  }
  radio(call.lostUnits?.[0] || `Centre ${G.poste}`, how === 'self' ? 'Après recherches, lieu réel localisé, nous nous y rendons.' : 'Bien reçu la nouvelle adresse, nous faisons route.', call, 'info');
}
bus.on('call:location', (call) => { if (call.flags.wrongPlace && !call.flags.foundPlace) findRealPlace(call, 'operator'); });

// Victime grave loin de l'hôpital (route de campagne, lieu isolé, eau) : l'équipe demande souvent l'hélicoptère du SMUR
function autoHeli(call) {
  const tpl = call.tpl;
  const already = (tpl.events || []).some((e) => e.renfort?.HELI) || tpl.moyens?.required?.HELI;
  const medical = ['Secours à personne', 'Aide médicale urgente'].includes(tpl.domaine);
  if (already || !medical || (tpl.gravite || 0) < 4 || !['route', 'isole', 'eau'].includes(tpl.lieu) || Math.random() > 0.6) return [];
  return [{ id: 'heli-auto', onScene: true, delay: 30, when: (c) => !c.hasType('HELI'), renfort: { HELI: 1 },
    radio: pick(['Victime grave, hôpital éloigné : demandons l\'hélicoptère du SMUR pour l\'évacuation.', 'Bilan préoccupant, demandons l\'Hélismur, une zone de poser est possible dans le champ à côté.']) }];
}

function startScene(v, call) {
  const tpl = call.tpl;
  call.sceneEndAt = Date.now() + realMs(tpl.duree || 1200);
  v.timer = { at: Date.now() + realMs(30), fn: () => { setStatus(v, 'intervention'); radio(v.id, 'Début de reconnaissance.', call, 'reco'); } };
  // Bilan
  call.sceneTimers = [
    { at: Date.now() + realMs(150), fn: () => bilan(v, call) },
    ...[...(tpl.events || []), ...autoHeli(call)].filter((e) => e.onScene).map((e) => ({ at: Date.now() + realMs(150 + (e.delay || 30) * 2), fn: () => sceneEvent(e, v, call) })),
    { at: call.sceneEndAt, fn: () => endScene(call) },
  ];
  bus.emit('scene:start', { call, v }); // messages tactiques sur le canal d'intervention (tactical.js)
}

// Moyens manquants (seulement ceux que ce poste peut engager : le reste relève d'un autre service à informer)
export function missingMeans(call) {
  const { need } = requiredFor(call, G.poste);
  return coverage(need, call.engaged.map((id) => vehicle(id)?.type).filter(Boolean)).missing;
}
const fmtNeed = (types) => Object.entries(types).map(([t, n]) => `${n} ${needLabel(t)}`).join(', ');

function requestRenfort(call, from, types, text, reason = 'evolution', justified = true, extra = {}) {
  if (!Object.keys(types).length) return null;
  const r = { id: `RF${Date.now().toString(36)}${call.renforts.length}`, at: Date.now(), types, from, doneAt: null, reason, justified, decision: null, text };
  call.renforts.push(r);
  radio(from, text, call, 'renfort', { renfortId: r.id, ...extra });
  bus.emit('notify', { kind: 'warn', text: `${extra.panic ? '🚨 Bouton d\'alerte' : 'Demande de renfort'} sur ${call.num} : ${fmtNeed(types)} — à accorder ou refuser` });
  bus.emit('renfort:update', call);
  return r;
}
// Bouton d'alerte d'une équipe (tactical.js) : vraie demande de renfort, à accorder ou refuser.
// Seulement avec des moyens que ce poste engage et qui sont disponibles ; sinon, simple message (un autre service s'en charge).
export function urgentRenfort(call, from, types, text) {
  const target = call.location ? [call.location.lat, call.location.lon] : [call.loc.lat, call.loc.lon];
  const mine = Object.fromEntries(Object.entries(types).filter(([k]) => Object.keys(requiredFor({ tpl: { moyens: { required: { [k]: 1 } } } }, G.poste).need).length
    && k.split('|').some((t) => nearestAvailable(t, target).length)));
  if (!Object.keys(mine).length) { radio(from, text, call, 'info', { panic: true }); return null; }
  return requestRenfort(call, from, mine, text, 'alerte', true, { panic: true });
}

// L'opérateur accorde ou refuse une demande de renfort.
// Accorder : les engins disponibles les plus proches partent (alerte en caserne comprise).
export function answerRenfort(call, rid, accept) {
  const r = call.renforts.find((x) => x.id === rid);
  if (!r || r.decision) return null;
  r.decision = accept ? 'accepte' : 'refuse';
  r.decidedAt = Date.now();
  if (!accept) {
    r.refusedAt = Date.now();
    radio(`Centre ${G.poste}`, `${r.from}, demande de renfort refusée : poursuivez avec les moyens sur place.`, call, 'cta');
    bus.emit('renfort:update', call);
    return [];
  }
  const target = call.location ? [call.location.lat, call.location.lon] : [call.loc.lat, call.loc.lon];
  const ids = [], manque = [];
  for (const [k, n] of Object.entries(r.types)) {
    const pool = k.split('|').flatMap((t) => nearestAvailable(t, target)).filter((x) => !ids.includes(x.v.id)).sort((a, b) => a.d - b.d);
    for (let i = 0; i < n; i++) { if (pool[i]) ids.push(pool[i].v.id); else manque.push(needLabel(k)); }
  }
  const sent = ids.length ? engage(call, ids, { renfort: true }) : [];
  radio(`Centre ${G.poste}`, `${r.from}, renfort accordé${sent.length ? ` : ${sent.join(', ')} engagé${sent.length > 1 ? 's' : ''}` : ''}.${manque.length ? ` Aucun ${manque.join(', ')} disponible pour le moment.` : ''}`, call, 'cta');
  if (sent.length || renfortSatisfied(call, r)) r.doneAt = Date.now();
  bus.emit('renfort:update', call);
  return sent;
}

// Demandes non justifiées : à refuser (l'équipe sur place a déjà dit que tout était maîtrisé)
const SUPERFLU = [
  { type: 'FPT', text: 'Situation maîtrisée, plus aucun risque. Demandons tout de même un FPT supplémentaire pour nous aider à ranger le matériel.' },
  { type: 'VSAV', text: 'Victime prise en charge, aucune autre victime. Demandons quand même un deuxième VSAV, au cas où.' },
  { type: 'EPA', text: 'Feu éteint, rien à signaler en hauteur. Demandons une échelle pour vérifier la gouttière, ce n\'est pas urgent.' },
  { type: 'PS', text: 'Individu maîtrisé et calme, situation stable. Demandons une deuxième patrouille pour nous aider à rédiger la procédure.' },
  { type: 'BAC', text: 'Tout est calme, auteur interpellé. Demandons quand même une BAC pour faire une ronde de confort.' },
];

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
  } else if (Math.random() < 0.3) {
    // de temps en temps, une demande inutile : à l'opérateur de la refuser
    const engagedSvc = new Set(call.engaged.map((id) => serviceOf(vehicle(id)?.type)));
    const opts = SUPERFLU.filter((s) => engagedSvc.has(serviceOf(s.type)) && posteServices(G.poste).includes(serviceOf(s.type)) && nearestAvailable(s.type, [call.loc.lat, call.loc.lon]).length);
    const s = opts[Math.floor(Math.random() * opts.length)];
    if (s) setTimeout(() => requestRenfort(call, chef.id, { [s.type]: 1 }, s.text, 'superflu', false), realMs(60));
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
    v.callId = null; v.free = null; v.route = null; v.dest = null; v.eta = null;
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

// Équipe alertée qui s'équipe encore : elle part à l'instant
export function departNow(v) { if (v.status === 'attente' && v.timer) v.timer.at = Date.now(); }
// Équipe sur la route du retour : de nouveau disponible, pour repartir de là où elle est
export function freeUp(v) { if (v.status !== 'retour') return; v.move = null; v.timer = null; v.callId = null; v.free = null; v.route = null; v.dest = null; v.eta = null; setStatus(v, 'dispo', 'Disponible en route'); bus.emit('vehicle:route', v); }
// Départ demandé à la radio sans intervention ouverte : l'équipe va voir à l'endroit indiqué, puis rentre
export function sendTo(v, place) {
  if (!['dispo', 'selection'].includes(v.status)) return false;
  v.free = place; setStatus(v, 'route', 'Départ demandé à la radio');
  radio(v.id, `${v.id}, parti vers ${place.label || place.commune}.`, null, 'depart');
  drive(v, [place.lat, place.lon], { urgent: true, onArrive: () => {
    setStatus(v, 'lieux', 'Arrivée sur les lieux');
    radio(v.id, `${v.id}, arrivé sur les lieux, on fait le tour.`, null, 'arrivee');
    v.timer = { at: Date.now() + realMs(240), fn: () => goHome(v, null, 'Rien à signaler, retour au centre.') };
  } });
  bus.emit('fleet:update');
  return true;
}

export function cancelVehicle(id) {
  const v = vehicle(id);
  if (v?.free) { v.timer = null; v.move = null; goHome(v, null, 'Retour au centre.'); return; }
  if (!v || !v.callId) return;
  const call = G.calls.find((c) => c.id === v.callId);
  if (['attente', 'route'].includes(v.status)) { v.timer = null; v.move = null; goHome(v, call, 'Engagement annulé, retour.'); }
}

export const statusLabel = (s) => STATUS[s]?.label || s;

// --------- Transmission de la fiche aux engins en route (complément d'information) ---------
const ENROUTE = ['attente', 'route', 'lieux', 'intervention'];
export const unitsToInform = (call) => call.engaged.map(vehicle).filter((v) => v && ENROUTE.includes(v.status) && v.callId === call.id);
export function ficheSummary(call) {
  const t = call.ticket, out = [];
  const add = (label, v) => { if (v && String(v).trim()) out.push(`${label} : ${String(v).trim()}`); };
  add('Motif', t.motif); add('Adresse', t.adresse || call.location?.label);
  add('Étage', t.etage); add('Appartement', t.appartement); add('Digicode', t.digicode); add('Interphone', t.interphone); add('Repère', t.repere); add('Accès', t.acces);
  add('Circonstances', t.circonstances);
  add('Victimes', t.victimes); add('Âge', t.age); add('Sexe', t.sexe); add('Conscience', t.conscience); add('Respiration', t.respiration); add('Saignement', t.saignement);
  add('Plaintes', t.douleur); add('Antécédents', t.antecedents); add('Traitements', t.traitements); add('Gestes en cours', t.gestes);
  add('Danger', t.danger); add('Personnes menacées', t.menaces); add('Propagation', t.propagation); add('Gaz / électricité', t.energies); add('Véhicules impliqués', t.vehicules);
  add('Faits', t.faitsEtat); add('Auteurs', t.auteurs); add('Signalement', t.auteurDesc); add('Arme', t.arme); add('Fuite', [t.fuiteMoyen, t.fuite].filter(Boolean).join(', ')); add('Véhicule auteur', t.vehAuteur);
  add('Requérant en sécurité', t.securite); add('Otages', t.otages);
  add('Risques', (t.risques || []).join(', ')); add('Infos', t.infos);
  add('Requérant', [t.nom, call.caller?.phone].filter(Boolean).join(', '));
  return out;
}
export function transmitFiche(call) {
  const units = unitsToInform(call);
  if (!units.length) return { units: [], lines: [] };
  const lines = ficheSummary(call);
  const again = !!call.ficheSent;
  radio(`Centre ${G.poste}`, `${units.map((v) => v.id).join(', ')} : ${again ? 'mise à jour de la fiche' : 'complément d\'information'}. ${lines.join(' · ')}`, call, 'cta', { fiche: lines });
  call.ficheSent = { at: Date.now(), units: units.map((v) => v.id), n: (call.ficheSent?.n || 0) + 1 };
  units.forEach((v, i) => setTimeout(() => radio(v.id, `${v.id}, bien reçu ${again ? 'la mise à jour' : 'le complément d\'information'}.`, call, 'recu'), 2500 + i * 1800));
  bus.emit('call:update', call);
  return { units, lines };
}