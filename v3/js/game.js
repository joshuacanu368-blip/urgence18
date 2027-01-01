// Cœur de la simulation : appels, mémoire de chaque appel, événements dynamiques, modes de jeu.
import { bus, pick, chance, randInt, clamp, fill, sim } from './util.js';
import { SCENARIOS, byId } from './data/scenarios.js';
import { makeCaller, randomName } from './data/people.js';
import { currentSeason } from './data/scenarios-extra.js';
import { buildFleet, scenarioPostes, requiredFor, servicesOfKey, SERVICES, VEHICLE_TYPES, posteServices } from './data/stations.js';
import { answer, spontaneous, introLine, gestureProgress, GESTES } from './dialogue.js';
import { rephrase } from './ai.js';
import { COMMUNES, NEIGHBORS, randomAddress } from './location.js';
import { speak, stopSpeaking, voiceState } from './voice.js';
import { audioState, setRing, beep, ringback, phoneSiren, phoneRotor } from './audio.js';
import { decorate } from './emotion.js';
import { neuralReady } from './neural.js';
import { makeBilan } from './bilan.js';
import * as fleet from './fleet.js';

export const G = {
  mode: null, // 'scenario' | 'libre'
  calls: [], activeId: null, stations: [], vehicles: [], radio: [],
  seq: 0, startedAt: 0, nextCallAt: 0, maxConcurrent: 3, paused: false, callsPaused: false, callGap: [70, 150],
  unlockedDifficulty: 1, scenarioId: null, poste: '112',
};

export const activeCall = () => G.calls.find((c) => c.id === G.activeId) || null;
export const callById = (id) => G.calls.find((c) => c.id === id);

export function initWorld() {
  const { stations, vehicles } = buildFleet();
  G.stations = stations; G.vehicles = vehicles;
  bus.emit('fleet:init');
}

// ------------------------------------------------------------------
// Création d'un appel
// ------------------------------------------------------------------
// Appels de tous les services : au 17 on peut aussi recevoir un feu ou un malaise (il faut alors prévenir le bon service),
// comme dans la réalité où les gens n'appellent pas toujours le bon numéro.
// Poids d'une mission : plus fréquente à sa saison, et la nuit pour la garde de nuit
const usesHeli = (s) => !!(s.moyens?.required?.HELI || s.moyens?.optional?.HELI || (s.events || []).some((e) => e.renfort?.HELI));
function weight(s) {
  let w = 1;
  if (s.saisons) w *= s.saisons.includes(currentSeason()) ? 3 : 0.4;
  if (G.night) w *= s.nuit ? 4 : 0.6;
  // l'hélicoptère sort plus souvent : les missions où il sert reviennent plus souvent (si ce poste peut l'engager)
  if (usesHeli(s) && posteServices(G.poste).includes('samu')) w *= 2.5;
  return w;
}
// Appels insolites : rares (5 %), ou garantis (roue / colis du chef). On préfère ceux pas encore trouvés.
function rarePick() {
  const rares = SCENARIOS.filter((s) => s.rare && scenarioPostes(s).includes(G.poste));
  if (!rares.length) return null;
  const unseen = rares.filter((s) => !(G.rareFound || []).includes(s.id));
  return pick(unseen.length ? unseen : rares);
}
function pickTemplate() {
  if (G.forceRare || Math.random() < 0.05) {
    const r = rarePick();
    if (r) { if (G.forceRare) { G.forceRare = false; bus.emit('rare:used'); } return r; }
  }
  const visible = SCENARIOS.filter((s) => !s.hidden && !s.rare && !s.special);
  const forMe = visible.filter((s) => scenarioPostes(s).includes(G.poste));
  const others = visible.filter((s) => !forMe.includes(s));
  const base = G.mixCalls !== false && others.length && Math.random() < 0.35 ? others : forMe;
  const unlocked = base.filter((s) => s.difficulte <= G.unlockedDifficulty);
  return pickFresh(unlocked.length ? unlocked : base, weight);
}
export function pickFresh(pool, wf = () => 1) {
  // Jamais deux fois la même chose d'affilée : ni la même mission, ni le même motif (deux malaises, deux feux de cuisine…).
  // On évite aussi les missions jouées récemment, et on préfère celles qu'on n'a pas vues depuis longtemps.
  const log = recentLog(), last = log.at(-1);
  const ids = log.map((r) => r.id);
  const recentIds = ids.slice(-Math.min(10, Math.floor(pool.length * 0.6)));
  const notLast = (s) => !last || (s.id !== last.id && s.motif !== last.motif);
  let cand = pool.filter((s) => notLast(s) && !recentIds.includes(s.id));
  if (!cand.length) cand = pool.filter(notLast);
  if (!cand.length) cand = pool.filter((s) => s.id !== last?.id);
  if (!cand.length) cand = pool;
  const age = (s) => { const i = ids.lastIndexOf(s.id); return i < 0 ? ids.length + 15 : ids.length - i; };
  const total = cand.reduce((a, s) => a + age(s) * wf(s), 0);
  let r = Math.random() * total;
  for (const s of cand) { r -= age(s) * wf(s); if (r <= 0) return s; }
  return cand.at(-1);
}

// Historique des missions, gardé d'une partie à l'autre (aussi pour ne pas recommencer par la dernière mission jouée)
const RECENT_KEY = 'u3-recent';
function recentLog() { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } }
function rememberMission(tpl, vid) {
  if (tpl.hidden) return;
  const log = recentLog(); log.push({ id: tpl.id, motif: tpl.motif, vid: vid || null, at: Date.now() });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(log.slice(-40))); } catch { /* rien */ }
}
// Variante : même type d'appel, histoire différente ; jamais la même variante que les fois précédentes
function withVariant(base) {
  if (!base.variants?.length) return { tpl: base, vid: null };
  const used = recentLog().filter((r) => r.id === base.id && r.vid).map((r) => r.vid);
  const recent = used.slice(-(base.variants.length - 1));
  let opts = base.variants.filter((v) => !recent.includes(v.vid));
  if (!opts.length) opts = base.variants.filter((v) => v.vid !== used.at(-1));
  const v = pick(opts.length ? opts : base.variants);
  return { tpl: { ...base, ...v, facts: { ...base.facts, ...(v.facts || {}) } }, vid: v.vid };
}

async function chooseLocation(tpl, opts = {}) {
  if (opts.loc) return { ...opts.loc }; // appel en doublon : même endroit que l'affaire principale
  try {
    const commune = opts.commune || tpl.commune;
    if (commune) return await randomAddress({ commune, type: tpl.lieu === 'rue' ? 'street' : 'housenumber' });
    if (tpl.lieu === 'route' || tpl.lieu === 'isole') return await randomAddress({ rural: 1 });
    if (tpl.lieu === 'eau') return await randomAddress(chance(0.6) ? { rural: 1 } : { type: 'street', rural: 0 });
    if (tpl.lieu === 'rue') return await randomAddress({ rural: 0, type: chance(0.6) ? 'housenumber' : 'street' });
    return await randomAddress({ type: 'housenumber', rural: 0 });
  } catch { return null; }
}

function chooseLocMode(tpl, caller, loc) {
  if (tpl.lieu === 'isole') return 'isolated'; // colline, marais, mas perdu : seule la position GPS aide
  if (tpl.lieu === 'route') return chance(0.8) ? 'road' : 'isolated';
  if (tpl.lieu === 'eau') return loc.rural ? (chance(0.5) ? 'isolated' : 'road') : 'partial';
  if (tpl.lieu === 'erp') return 'full';
  if (tpl.lieu === 'rue') return pick(['partial', 'partial', 'unknown', 'full']);
  if (caller.profile === 'confus') return chance(0.6) ? 'wrongcommune' : 'partial';
  if (caller.profile === 'panique' || caller.profile === 'ado') return pick(['partial', 'full', 'partial', 'unknown']);
  const r = Math.random();
  const hard = tpl.difficulte >= 2 ? 0.15 : 0;
  if (r < 0.55 - hard) return 'full';
  if (r < 0.75) return 'partial';
  if (r < 0.88) return 'wrongcommune';
  return 'unknown';
}

const LANDMARKS = ['la pharmacie', 'la boulangerie', 'l\'école', 'un arrêt de bus', 'la poste', 'un rond-point avec une fontaine', 'un grand parking', 'l\'église', 'un bureau de tabac', 'un petit supermarché', 'un garage automobile', 'un terrain de boules'];

function buildDetails(tpl, loc, mode, call) {
  const kind = tpl.lieu === 'logement' ? (loc.numero ? 'logement' : 'maison') : tpl.lieu === 'maison' ? 'maison' : tpl.lieu === 'erp' ? 'erp' : 'exterieur';
  const floor = kind === 'logement' ? randInt(0, 6) : 0;
  const d = {
    kind, floor, floors: Math.max(floor + randInt(0, 3), 2), apt: kind === 'logement' ? `${floor}${randInt(1, 4)}` : '', bat: chance(0.35) ? pick(['A', 'B', 'C']) : '',
    code: `${randInt(1, 9)}${pick(['A', 'B', 'C', ''])}${randInt(10, 99)}`, interphone: call.caller.nom.toUpperCase(),
    gate: kind === 'maison' ? pick([null, 'il est fermé, je vais vous ouvrir', `avec un code : ${randInt(1000, 9999)}`]) : null,
    landmark: pick(LANDMARKS), friend: pick(['une amie', 'un ami', 'ma tante', 'des cousins']),
    provenance: loc.provenance || pick(NEIGHBORS[loc.commune] || COMMUNES), direction: loc.direction || pick(NEIGHBORS[loc.commune] || COMMUNES),
    etab: call.v.etab || null,
  };
  if (d.direction === d.provenance) d.direction = loc.commune;
  return d;
}

export async function newCall(opts = {}) {
  const { tpl, vid } = withVariant(opts.tplId ? byId[opts.tplId] : pickTemplate());
  rememberMission(tpl, vid);
  const caller = makeCaller(pick(tpl.profils));
  const v = { ...(tpl.setup ? tpl.setup() : {}), ...(opts.v || {}) }; // doublon : même situation (commerce, étage, victime…) que l'affaire principale
  if (v.self) { const g = caller.gender; Object.assign(v, { g, il: g === 'f' ? 'elle' : 'il', Il: g === 'f' ? 'Elle' : 'Il', le: g === 'f' ? 'la' : 'le', e: g === 'f' ? 'e' : '' }); }
  v.il ||= 'il'; v.Il ||= 'Il'; v.le ||= 'le'; v.e ??= '';
  v.victimeNom ||= randomName(v.g || 'm');
  v.ce = caller.gender === 'f' ? 'e' : '';
  let loc = await chooseLocation(tpl, opts);
  if (!loc) { bus.emit('notify', { kind: 'err', text: 'Impossible de générer un lieu (répertoire d\'adresses vide ?)' }); return null; }
  G.seq++;
  const call = {
    id: `A${Date.now().toString(36)}${G.seq}`, num: `${new Date().getFullYear()}-${String(4000 + G.seq * 7 + randInt(0, 6)).padStart(6, '0')}`,
    tpl, caller, v, loc, locMode: null, locDetails: null, wrongCommune: null, knownCommunes: COMMUNES,
    status: 'ringing', firstRingAt: Date.now(), ringStart: Date.now(), pickupAt: null, endAt: null, closedAt: null,
    transcript: [], stress: caller.baseStress, flags: {}, advice: new Set(), adviceTimes: {}, revealed: new Set(), asked: {},
    lastVariant: {}, lastAnswer: {}, locStage: {}, turns: 0, speaking: false,
    counters: { reassure: 0, greet: 0, repeats: 0, panicBlocks: 0, misunderstood: 0, silences: 0, missed: 0 },
    events: (tpl.events || []).map((e) => ({ ...e, roll: e.chanceOf == null || Math.random() < e.chanceOf })), activeEvents: [],
    ticket: newTicket(), location: null, engaged: [], engageAt: null, engageLog: [], renforts: [], radioIds: [],
    phase: 'appel', lastOperatorAt: 0, lastCallerAt: 0, mode: G.mode, notes: [],
    poste: G.poste, informed: new Set(), autoEngaged: [], parentId: opts.parentId || null, dupOf: opts.dupOf || null,
  };
  call.hasType = (t) => call.engaged.some((id) => fleet.vehicle(id)?.type === t);
  if (tpl.flagsInit) Object.assign(call.flags, tpl.flagsInit);
  call.locMode = chooseLocMode(tpl, caller, loc);
  if (call.locMode === 'wrongcommune') call.wrongCommune = pick((NEIGHBORS[loc.commune] || COMMUNES).filter((c) => c !== loc.commune).concat(['la commune d\'à côté']).slice(0, 3));
  call.locDetails = buildDetails(tpl, loc, call.locMode, call);
  call.ticket.nom = ''; call.ticket.tel = caller.phone; // numéro présenté par l'opérateur téléphonique (fictif)
  G.calls.push(call);
  updateRing();
  bus.emit('call:new', call);
  bus.emit('notify', { kind: 'call', text: `Appel entrant ${caller.phone}` });
  return call;
}

export function newTicket() {
  return {
    nom: '', tel: '', adresse: '', commune: '', cp: '', gps: '', etage: '', appartement: '', digicode: '', interphone: '', repere: '', acces: '',
    domaine: '', categorie: '', motif: '', victimes: '', gravite: 0, risques: [], vehicules: '', infos: '', shortcuts: [],
    // fiche détaillée (v2.2)
    qualite: '', lien: '', rappel: '', langue: '', lieuType: '', circonstances: '',
    sexe: '', age: '', conscience: '', respiration: '', saignement: '', douleur: '', antecedents: '', danger: '',
  };
}

// ------------------------------------------------------------------
// Téléphonie
// ------------------------------------------------------------------
export function addLine(call, who, text, extra = {}) {
  const m = { who, text, t: Date.now(), ...extra };
  call.transcript.push(m);
  if (who === 'caller') call.lastCallerAt = m.t;
  bus.emit('call:line', { call, m });
  return m;
}

// Sonnerie : normale si personne n'est en ligne, signal d'appel discret si on est déjà au téléphone ;
// « Couper la sonnerie » fait taire les appels qui sonnent déjà (un nouvel appel sonnera de nouveau).
G.ringMuted = new Set();
export function ringState() {
  const ringing = G.calls.filter((c) => c.status === 'ringing');
  const inCall = G.calls.some((c) => c.status === 'active');
  const muted = ringing.length > 0 && ringing.every((c) => G.ringMuted.has(c.id));
  return { ringing, inCall, muted, mode: !ringing.length || muted || G.paused ? null : inCall ? 'waiting' : 'full' };
}
function updateRing() { setRing(ringState().mode); }
export function muteRing() {
  for (const c of G.calls) if (c.status === 'ringing') G.ringMuted.add(c.id);
  updateRing(); bus.emit('ring:update');
}

export function pickup(id) {
  const call = callById(id);
  if (!call || call.status !== 'ringing') return;
  const cur = activeCall();
  if (cur && cur.status === 'active') hold(cur.id, true);
  call.status = 'active';
  call.pickupAt ||= Date.now();
  G.activeId = call.id;
  updateRing();
  beep.pickup();
  addLine(call, 'sys', `Communication établie avec le ${call.caller.phone}.`);
  const greet = { 112: '112, bonjour, quelle est votre urgence ?', 18: 'Sapeurs-pompiers, bonjour.', 17: 'Police secours, bonjour.', 15: 'SAMU, bonjour.' }[call.poste] || 'Sapeurs-pompiers, bonjour.';
  scheduleWave(call); scheduleDoublons(call);
  addLine(call, 'op', greet);
  call.lastOperatorAt = Date.now();
  setTimeout(() => {
    let text = introLine(call);
    if (call.flags.recalled) { text = 'Ça fait longtemps que j\'attends ! ' + text; call.annoyance = 50; }
    callerSays(call, text, { emotion: { annoyed: !!call.flags.recalled } });
  }, 900);
  bus.emit('call:update', call);
}

export function hold(id, auto = false) {
  const call = callById(id);
  if (!call || call.status !== 'active') return;
  call.status = 'hold';
  call.holdAt = Date.now();
  stopSpeaking();
  addLine(call, 'sys', auto ? 'Appel mis en attente (prise d\'un autre appel).' : 'Appel mis en attente.');
  if (G.activeId === id) G.activeId = id; // reste sélectionné pour la fiche
  bus.emit('call:update', call);
}

export function resume(id) {
  const call = callById(id);
  if (!call || call.status !== 'hold') return;
  const cur = activeCall();
  if (cur && cur.id !== id && cur.status === 'active') hold(cur.id, true);
  call.status = 'active';
  G.activeId = id;
  const waited = (Date.now() - call.holdAt) / 1000;
  if (waited > 30) { call.stress = clamp(call.stress + 10, 0, 100); call.annoyance = Math.min(100, (call.annoyance || 0) + 25); }
  addLine(call, 'sys', 'Reprise de la communication.');
  setTimeout(() => callerSays(call, waited > 30 ? pick(['Allô ? Vous êtes là ? J\'ai attendu longtemps !', 'Ah, enfin ! Allô ?']) : 'Oui, allô ?', { emotion: { annoyed: waited > 30 } }), 500);
  bus.emit('call:update', call);
}

export function hangup(id) {
  const call = callById(id);
  if (call?.status === 'calling') { cancelCallBack(id); return; }
  if (!call || !['active', 'hold'].includes(call.status)) return;
  call.status = 'ended';
  call.endAt = Date.now();
  stopSpeaking();
  beep.hangup();
  addLine(call, 'sys', `Fin de communication (durée ${Math.round((call.endAt - call.pickupAt) / 1000)} s).`);
  makeBilan(call); // bilan enregistré automatiquement
  bus.emit('call:update', call);
  if (call.linkedTo) { close(call, 'rattaché'); return; } // appel rattaché : l'affaire principale continue
  maybeFinish(call);
}

// ------------------------------------------------------------------
// Appels en doublon (prise d'otages, feu d'immeuble, accident…) : d'autres personnes appellent pour le même
// événement. On les rattache à l'affaire déjà ouverte : une seule fiche, pas de nouveaux moyens.
// ------------------------------------------------------------------
function scheduleDoublons(call) {
  if (call.dupOf || call.doublonsScheduled || !call.tpl.doublons) return;
  call.doublonsScheduled = true;
  for (const d of call.tpl.doublons) {
    if (Math.random() > (d.chance ?? 1)) continue;
    // ils appellent pendant qu'on est déjà en ligne : plusieurs appels en même temps
    // déjà en ligne avec quelqu'un : c'est un collègue qui décroche (on ne l'entend pas), il nous prévient ensuite
    setTimeout(() => { if (!G.mode || call.closedAt) return; if (G.calls.some((c) => c.status === 'active')) colleagueTakes(call, d.tpl); else newCall({ tplId: d.tpl, loc: call.loc, v: call.v, dupOf: call.id, parentId: call.id }); }, d.after * 1000);
  }
}
const rootOf = (c) => c.dupOf || c.id;
// ------------------------------------------------------------------
// Fiches prises par un collègue : pendant que l'opérateur est en ligne, un autre opérateur décroche
// l'appel en doublon. Il prévient ensuite (notification) avec toutes les infos, et l'opérateur ajoute
// cette fiche à la bonne affaire (bouton « ➕ Ajouter la fiche d'un collègue »).
// ------------------------------------------------------------------
const COLLEGUES = ['Sandrine', 'Karim', 'Julie', 'Thomas', 'Nadia', 'Laurent'];
const FACT_ORDER = ['what', 'victims', 'count', 'suspect', 'weapon', 'hostages', 'demands', 'shots', 'fire', 'smoke', 'floor', 'trapped', 'safe', 'access', 'evolution'];
export const colleagueFiches = () => (G.colleagueFiches ||= []);
export function colleagueTakes(main, tplId) {
  const tpl = byId[tplId]; if (!tpl) return null;
  const caller = makeCaller(pick(tpl.profils || ['homme']));
  const f = tpl.facts || {}, vars = main.v || {};
  const infos = FACT_ORDER.filter((k) => typeof f[k] === 'string').slice(0, 5).map((k) => fill(f[k], vars).replace(/…/g, ','));
  if (!infos.length && tpl.intro?.length) infos.push(fill(pick(tpl.intro), vars).replace(/…/g, ','));
  G.seq++;
  const fiche = {
    id: `F${Date.now().toString(36)}${G.seq}`, num: `${new Date().getFullYear()}-${String(4000 + G.seq * 7 + randInt(0, 6)).padStart(6, '0')}`,
    at: Date.now(), tplId, titre: tpl.titre, motif: tpl.motif || tpl.titre, mainId: rootOf(main), by: pick(COLLEGUES),
    nom: `${caller.prenom} ${caller.nom}`, tel: caller.phone,
    adresse: main.location?.label || main.ticket.adresse || main.loc?.label || '', infos, linkedTo: null, told: false,
  };
  colleagueFiches().push(fiche);
  (main.colleagueOwn ||= []).push(fiche.id);
  // il finit son appel, puis il nous tient au courant
  setTimeout(() => {
    if (!G.mode) return;
    fiche.told = true;
    bus.emit('notify', { kind: 'warn', text: `👥 ${fiche.by} (autre opérateur) : j'ai eu un autre appel pour ${fiche.motif.toLowerCase()}${fiche.adresse ? `, ${fiche.adresse}` : ''}. ${fiche.nom} (${fiche.tel}) : « ${infos.slice(0, 2).join(' ')} » Fiche ${fiche.num.slice(-3)} à ajouter à votre affaire.` });
    bus.emit('colleague:fiche', fiche);
  }, G.colleagueDelayMs ?? randInt(20, 35) * 1000);
  return fiche;
}
export const canAddColleague = (call) => !!call && !call.closedAt && !call.linkedTo && !!call.pickupAt && colleagueFiches().some((x) => x.told && !x.linkedTo);
export function addColleagueFiche(callId, ficheId) {
  const main = callById(callId), fiche = colleagueFiches().find((x) => x.id === ficheId);
  if (!canAddColleague(main) || !fiche || fiche.linkedTo) return false;
  fiche.linkedTo = main.id; fiche.right = fiche.mainId === rootOf(main);
  (main.colleague ||= []).push(fiche);
  main.ticket.infos = `${main.ticket.infos ? main.ticket.infos + '\n' : ''}Autre appelant (pris par ${fiche.by}, fiche ${fiche.num.slice(-3)}) : ${fiche.nom} (${fiche.tel}). ${fiche.infos.join(' ')}`;
  addLine(main, 'sys', `➕ Fiche ${fiche.num.slice(-3)} de ${fiche.by} ajoutée : ${fiche.nom} (${fiche.tel}). ${fiche.infos.join(' ')}`);
  bus.emit('notify', { kind: 'ok', text: `Fiche ${fiche.num.slice(-3)} de ${fiche.by} ajoutée à l'affaire ${main.num}.` });
  bus.emit('call:update', main);
  return true;
}
export const linkTargets = (call) => (call ? G.calls.filter((c) => c.id !== call.id && !c.closedAt && !c.linkedTo && c.pickupAt) : []);
export const canLink = (call) => !!call && !call.closedAt && !call.linkedTo && !!call.pickupAt && !call.engaged.length && linkTargets(call).length > 0;
export function linkCall(id, toId) {
  const call = callById(id), main = callById(toId);
  if (!canLink(call) || !main || !linkTargets(call).includes(main)) return false;
  call.linkedTo = main.id; call.linkedCall = main;
  call.linkRight = !!call.dupOf && call.dupOf === rootOf(main);
  // une seule fiche : ce que l'on note pendant cet appel complète la fiche de l'affaire
  const mine = call.ticket;
  call.ticket = main.ticket;
  if (mine.nom && !main.ticket.infos?.includes(mine.nom)) main.ticket.infos = `${main.ticket.infos ? main.ticket.infos + '\n' : ''}Autre appelant : ${mine.nom} (${call.caller.phone})`;
  (main.linked ||= []).push(call.id);
  addLine(call, 'sys', `🔗 Appel rattaché à l'affaire ${main.num} : vous complétez la même fiche, inutile d'engager d'autres moyens.`);
  addLine(main, 'sys', `🔗 Un autre appel (${call.caller.phone}) a été rattaché à cette affaire.`);
  bus.emit('notify', { kind: 'ok', text: `Appel ${call.num} rattaché à l'affaire ${main.num}.` });
  bus.emit('call:update', call); bus.emit('call:update', main);
  if (['ended', 'missed'].includes(call.status)) close(call, 'rattaché');
  return true;
}
// ------------------------------------------------------------------
// Transférer l'appel (postes 15, 17, 18) : l'appel n'est pas pour nous, on le passe au bon centre
// au lieu de remplir la fiche. Bien noté si c'était le bon centre, pénalisé si l'appel était pour nous.
// ------------------------------------------------------------------
const POSTE_OF = { pompiers: '18', police: '17', samu: '15' };
export const transferTargets = (call) => (call && call.poste && call.poste !== '112' ? ['18', '17', '15'].filter((p) => p !== call.poste) : []);
export const canTransfer = (call) => !!call && !call.closedAt && !call.linkedTo && ['active', 'hold'].includes(call.status) && transferTargets(call).length > 0;
export function transferRight(call, to) { const p = scenarioPostes(call.tpl); return p.includes(to) && !p.includes(call.poste); }
export function transfer(id, to) {
  const call = callById(id);
  if (!canTransfer(call) || !transferTargets(call).includes(to)) return false;
  if (call.status === 'hold') { call.status = 'active'; G.activeId = call.id; }
  const svc = Object.keys(POSTE_OF).find((k) => POSTE_OF[k] === to);
  const who = { 18: 'aux pompiers', 17: 'à la police', 15: 'au SAMU' }[to];
  call.transferred = { to, at: Date.now(), right: transferRight(call, to) };
  call.informed?.add(svc);
  addLine(call, 'sys', `↪ Appel transféré au ${to} (${SERVICES[svc].label}).`);
  callerSays(call, pick([`D'accord, je reste en ligne. Merci.`, `Ah, d'accord… merci, je patiente.`, `OK, je vous remercie.`]));
  call.ficheDone = true;
  bus.emit('notify', { kind: call.transferred.right ? 'ok' : 'warn', text: `Appel ${call.num} transféré ${who} (${to}).` });
  setTimeout(() => { hangup(call.id); close(call, `transféré au ${to}`); }, 1800);
  return true;
}
// « Je vous transfère au 17 », « je vous passe les pompiers »… dit à voix haute ou écrit
const TRANSFER_RE = /\b(transfer\w*|je (vous )?(passe|bascule|mets en relation|met en relation|redirige)|je vous (mets|met) en (relation|contact)|mise en relation)\b/;
function transferAsked(call, text) {
  const t = String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!TRANSFER_RE.test(t)) return null;
  const to = /\b(17|dix[ -]sept|police|gendarm\w*|commissariat)\b/.test(t) ? '17' : /\b(15|quinze|samu|medecin|regulat\w*)\b/.test(t) ? '15' : /\b(18|dix[ -]huit|pompiers?|cta|sapeurs?)\b/.test(t) ? '18' : null;
  return to && transferTargets(call).includes(to) ? to : null;
}

// ------------------------------------------------------------------
// Rappeler le requérant (adresse à vérifier, secours qui ne trouvent pas…).
// L'appel en cours est mis en attente pendant qu'on rappelle l'autre personne.
// ------------------------------------------------------------------
export const canCallBack = (c) => c && !c.closedAt && ['ended', 'missed'].includes(c.status) && c.pickupAt;
export function callBack(id) {
  const call = callById(id);
  if (!canCallBack(call)) return false;
  const cur = G.calls.find((c) => c.status === 'active' && c.id !== id);
  if (cur) hold(cur.id, true);
  call.status = 'calling';
  call.ficheDone = false; // l'affaire revient dans la téléphonie, avec sa fiche
  call.recalls = (call.recalls || 0) + 1;
  G.activeId = call.id;
  addLine(call, 'sys', `📞 Rappel du requérant au ${call.caller.phone}…`);
  ringback(true);
  bus.emit('call:update', call);
  const noAnswer = call.recalls === 1 && chance(0.12); // parfois, il ne répond pas tout de suite
  call.recallTimer = setTimeout(() => {
    if (call.status !== 'calling') return;
    ringback(false);
    if (noAnswer) {
      call.status = 'ended';
      addLine(call, 'sys', 'Pas de réponse : messagerie du requérant. Réessayez dans un instant.');
      bus.emit('notify', { kind: 'warn', text: `${call.caller.phone} ne répond pas. Rappelez-le un peu plus tard.` });
      bus.emit('call:update', call); return;
    }
    call.status = 'active';
    call.recalledAt = Date.now();
    beep.pickup();
    addLine(call, 'sys', 'Le requérant a décroché.');
    const lost = call.flags.wrongPlace && !call.flags.foundPlace;
    const line = lost ? pick(['Allô ? Oui ! Ils sont où les secours ? Je vois personne !', 'Allô ? Personne n\'est arrivé ici, vous les avez envoyés où ?'])
      : call.onSceneAt ? pick(['Allô ? Oui, les secours sont avec nous.', 'Oui allô ? Ils sont là, oui.'])
        : pick(['Allô ? Oui, c\'est moi qui ai appelé.', 'Allô ? Oui ? Ils arrivent ?', 'Oui, allô ? C\'est les secours ?']);
    callerSays(call, line, { emotion: { annoyed: lost } });
    bus.emit('call:update', call);
  }, (noAnswer ? randInt(14, 18) : randInt(4, 9)) * 1000);
  return true;
}
export function cancelCallBack(id) {
  const call = callById(id);
  if (!call || call.status !== 'calling') return;
  clearTimeout(call.recallTimer); ringback(false);
  call.status = 'ended';
  addLine(call, 'sys', 'Rappel annulé.');
  bus.emit('call:update', call);
}

export function select(id) { G.activeId = id; bus.emit('call:select', callById(id)); }

function callerSays(call, raw, { evt = false, emotion = {} } = {}) {
  // émotions : soupirs, inspirations, bégaiements… (le contenu ne change pas)
  const w = call.tpl.whisper;
  const mood = { ...emotion, evt, whisper: typeof w === 'function' ? !!w(call) : !!w };
  const { text, vocal, sounds } = decorate(call, raw, mood);
  addLine(call, 'caller', text, { evt, sounds });
  // durée estimée de la réplique (sert à détecter les interruptions, même si la voix est coupée)
  call.speakUntil = Date.now() + Math.min(14000, text.length * 62 / (call.caller.rate || 1) + sounds.length * 700);
  if (call.status === 'active' && G.activeId === call.id) speak(vocal, call.caller, call.stress, mood);
}
const isSpeaking = (call) => voiceState.ttsEnabled && Date.now() < (call.speakUntil || 0);
bus.on('tts:end', () => { const c = activeCall(); if (c) c.speakUntil = 0; });

// Geste en cours : quelques secondes plus tard, l'appelant dit où il en est (« je masse toujours… je continue ? »)
const quietLine = (call) => call.status === 'active' && G.activeId === call.id && !call.closedAt && Date.now() - (call.lastOperatorAt || 0) > 4000 && !isSpeaking(call);
function scheduleGesture(call, a, n) {
  const wait = (a === 'cpr' ? 22000 : 15000) + randInt(0, 6000);
  setTimeout(() => {
    if (call.closedAt || call.status !== 'active' || call.onSceneAt) return;
    if (!quietLine(call)) { if (n < 6) scheduleGesture(call, a, n); return; } // on attend un moment calme
    const line = gestureProgress(call, a, n);
    if (!line) return;
    callerSays(call, line, { emotion: { stressed: a === 'cpr' } });
    scheduleGesture(call, a, n + 1);
  }, wait);
}
// Il attend toujours qu'on lui explique comment faire
function remindHowto(call, a) {
  if (call.gestures?.[a]?.state !== 'asking' || call.closedAt || call.status !== 'active') return;
  if (!quietLine(call)) { setTimeout(() => remindHowto(call, a), 5000); return; }
  callerSays(call, pick([`Vous pouvez m'expliquer comment faire ? Je sais pas faire…`, `Dites-moi comment je fais, s'il vous plaît !`, `Allô ? Je fais comment, concrètement ?`]), { emotion: { annoyed: true } });
}
// Message de l'opérateur -> réponse de l'appelant
export async function operatorSays(text) {
  const call = activeCall();
  text = String(text || '').trim();
  if (!call || !text) return;
  if (call.status !== 'active') { bus.emit('notify', { kind: 'warn', text: 'Aucune communication en cours sur cet appel.' }); return; }
  call.speaking = isSpeaking(call);
  if (call.speaking) stopSpeaking();
  addLine(call, 'op', text);
  call.lastOperatorAt = Date.now();
  const tr = transferAsked(call, text);
  if (tr) { transfer(call.id, tr); return; }
  const panicBefore = call.counters.panicBlocks || 0;
  const res = answer(call, text);
  // l'appelant panique trop pour répondre : on explique pourquoi (une fois par appel)
  if ((call.counters.panicBlocks || 0) > panicBefore && !call.flags.panicHint) { call.flags.panicHint = true; setTimeout(() => addLine(call, 'sys', '💡 L\'appelant panique trop pour répondre : rassurez-le d\'abord (« Calmez-vous, je suis là, les secours arrivent ») puis reposez votre question.'), 1800); }
  for (const k of res.revealedNow) bus.emit('call:fact', { call, key: k });
  for (const a of res.gestures || []) scheduleGesture(call, a, 0);
  for (const [a, st] of Object.entries(call.gestures || {})) if (st.state === 'asking' && !st.reminder) { st.reminder = true; setTimeout(() => remindHowto(call, a), 20000); }
  bus.emit('call:typing', { call, on: true });
  const started = Date.now();
  let reply = res.text;
  if (!res.repeat) {
    const llm = await rephrase(call, text, res.text);
    if (llm) reply = llm;
  }
  // avec les voix neuronales, le temps de calcul de la voix sert déjà de temps de réaction
  const base = (call.caller.profile === 'agee' ? 1300 : call.stress > 75 ? 500 : 850) * (neuralReady() && voiceState.ttsEnabled ? 0.25 : 1);
  const delay = Math.max(0, base - (Date.now() - started));
  setTimeout(() => {
    bus.emit('call:typing', { call, on: false });
    if (call.status !== 'active') return;
    callerSays(call, reply, { emotion: res.emotion });
    if (call.flags.byeSaid && call.engaged.length) setTimeout(() => call.status === 'active' && hangup(call.id), 2500);
    bus.emit('call:update', call);
  }, delay);
}

// ------------------------------------------------------------------
// Boucle de simulation
// ------------------------------------------------------------------
function tickCall(call, now) {
  if (call.status === 'ringing') {
    const ring = (now - call.ringStart) / 1000;
    if (ring > 75) {
      call.status = 'missed';
      call.counters.missed++;
      addLine(call, 'sys', 'L\'appelant a raccroché avant le décroché.');
      bus.emit('notify', { kind: 'err', text: `Appel perdu : ${call.caller.phone} a raccroché. Il va rappeler.` });
      updateRing(); bus.emit('call:update', call);
      setTimeout(() => {
        if (call.status !== 'missed') return;
        call.status = 'ringing'; call.ringStart = Date.now(); call.flags.recalled = true; call.stress = clamp(call.stress + 20, 0, 100);
        G.ringMuted.delete(call.id); updateRing(); bus.emit('notify', { kind: 'call', text: `${call.caller.phone} rappelle !` }); bus.emit('call:update', call);
      }, 12000);
    }
    return;
  }
  if (call.status !== 'active') return;
  const el = (now - call.pickupAt) / 1000;
  // événements dynamiques pendant l'appel
  for (const ev of call.events) {
    if (ev.fired || !ev.roll || ev.onScene || el < ev.at) continue;
    if (ev.when && !ev.when(call)) { if (el > ev.at + 120) ev.fired = 'skipped'; continue; }
    const anticipated = ev.need?.some((a) => call.advice.has(a));
    ev.fired = true; ev.firedAt = now;
    if (anticipated && !ev.flags) { ev.handled = true; ev.anticipated = true; continue; }
    if (ev.flags) Object.assign(call.flags, ev.flags);
    call.stress = clamp(call.stress + (ev.stress || 0), 0, 100);
    if (anticipated) { ev.handled = true; ev.anticipated = true; }
    call.activeEvents.push(ev);
    beep.alert();
    callerSays(call, spontaneous(call, ev.say), { evt: true });
    bus.emit('notify', { kind: 'warn', text: `Évolution sur l'appel ${call.num}` });
  }
  for (const ev of call.activeEvents) {
    if (!ev.handled && !ev.failed && ev.window && now - ev.firedAt > ev.window * 1000 * (G.patience || 1)) {
      ev.failed = true;
      call.stress = clamp(call.stress + 10, 0, 100);
      callerSays(call, spontaneous(call, pick(['Qu\'est-ce que je dois faire ?! Dites-moi !', 'Allô ? Je fais quoi, là ?'])), { evt: true });
    }
  }
  // silence de l'opérateur
  // l'opérateur qui écrit dans la fiche n'est pas « silencieux » : l'appelant l'entend taper et patiente
  const lastAct = Math.max(call.lastOperatorAt, call.lastCallerAt, call.typingAt || 0);
  if (!isSpeaking(call) && call.turns > 0 && now - lastAct > 22000 * (G.patience || 1)) {
    call.counters.silences++;
    call.stress = clamp(call.stress + 6, 0, 100);
    call.annoyance = Math.min(100, (call.annoyance || 0) + 15);
    callerSays(call, spontaneous(call, pick(['Allô ? Vous êtes toujours là ?', 'Allô ? Allô ?', 'Vous m\'entendez ? Il se passe quoi ?'])), { emotion: { annoyed: call.annoyance > 30 } });
  }
}

// Au téléphone : un appel sonne, est en cours ou en attente
export const phoneBusy = () => G.calls.some((c) => ['ringing', 'active', 'hold', 'calling'].includes(c.status));
const PHONE_BREATH = 8000; // petit répit après avoir raccroché

let lastTick = Date.now();
export function tick() {
  const now = Date.now();
  const dt = now - lastTick; lastTick = now;
  if (G.paused || !G.mode) return;
  for (const c of G.calls) tickCall(c, now);
  updateRing();
  fleet.tick(dt);
  // « pause des appels » : plus aucun nouvel appel, mais les engins, la radio et les interventions continuent
  // Un nouvel appel n'arrive que quand l'opérateur n'est plus au téléphone (ni appel en cours, ni en attente, ni qui sonne),
  // et pas dans les secondes qui suivent la fin du dernier appel.
  const busy = phoneBusy();
  if (G.wasBusy && !busy) G.phoneFreeAt = now; // on vient de raccrocher
  G.wasBusy = busy;
  if (G.mode === 'libre' && !G.callsPaused && now >= G.nextCallAt && !busy && now - (G.phoneFreeAt || 0) >= PHONE_BREATH) {
    newCall();
    G.nextCallAt = now + randInt(G.callGap[0], G.callGap[1]) * 1000;
  }
  bus.emit('tick', now);
}

// ------------------------------------------------------------------
// Localisation et engagement
// ------------------------------------------------------------------
export function confirmLocation(call, r) {
  call.location = { ...r, confirmedAt: Date.now(), beforeEngage: !call.engaged.length };
  Object.assign(call.ticket, { adresse: r.numero ? `${r.numero} ${r.voie}` : (r.voie || r.label), commune: r.commune || '', cp: r.cp || '', gps: `${(+r.lat).toFixed(5)}, ${(+r.lon).toFixed(5)}` });
  addLine(call, 'sys', `Localisation validée : ${r.label}`);
  for (const svc of call.informed) partnerEngage(call, svc); // un service prévenu attendait l'adresse
  bus.emit('call:location', call);
  bus.emit('call:update', call);
}

// Géolocalisation du téléphone de l'appelant (comme la localisation AML des vrais centres :
// le smartphone envoie sa position GPS / Wi-Fi au centre, sinon on n'a que l'antenne relais).
// La position est approximative : un cercle de précision, à confirmer avec l'appelant.
export function locateCaller(call) {
  if (!call || call.geoloc?.pending) return call?.geoloc;
  if (call.geoloc && !call.geoloc.pending) { bus.emit('call:geoloc', call); return call.geoloc; }
  call.geoloc = { pending: true, askedAt: Date.now() };
  addLine(call, 'sys', '📡 Demande de géolocalisation du téléphone envoyée…');
  bus.emit('call:geoloc', call);
  const outside = ['road', 'isolated'].includes(call.locMode) || ['rue', 'route', 'eau', 'isole'].includes(call.tpl.lieu);
  const old = call.caller.profile === 'agee' ? chance(0.4) : chance(0.12); // vieux téléphone : pas de GPS
  let source, acc;
  if (old) { source = 'antenne relais'; acc = randInt(6, 20) * 100; }
  else if (outside) { source = 'GPS'; acc = randInt(5, 30); }
  else if (chance(0.6)) { source = 'Wi-Fi + GPS'; acc = randInt(15, 60); }
  else { source = 'GPS (à l\'intérieur)'; acc = randInt(40, 150); }
  // le point donné tombe quelque part dans le cercle, pas forcément au centre…
  let r = acc * Math.sqrt(Math.random()) * 0.8;
  // … sauf parfois : mauvais point GPS (reflets sur les immeubles, téléphone qui garde une ancienne position).
  // La précision affichée a l'air bonne, mais le point est loin : seul l'appelant peut confirmer l'adresse.
  if (!old && chance(0.25)) { r = randInt(700, 2500); call.geoloc.bad = true; }
  const a = Math.random() * 2 * Math.PI;
  const lat = call.loc.lat + (r * Math.cos(a)) / 111320;
  const lon = call.loc.lon + (r * Math.sin(a)) / (111320 * Math.cos((call.loc.lat * Math.PI) / 180));
  setTimeout(() => {
    call.geoloc = { lat, lon, acc, source, at: Date.now(), bad: !!call.geoloc?.bad };
    addLine(call, 'sys', `📡 Position du téléphone reçue (${source}) : ${lat.toFixed(5)}, ${lon.toFixed(5)} — précision ±${acc >= 1000 ? `${(acc / 1000).toFixed(1)} km` : `${acc} m`}.`);
    call.ticket.infos = (call.ticket.infos ? call.ticket.infos + '\n' : '') + `Géolocalisation du téléphone (${source}) : ±${acc} m`;
    beep.radio?.();
    bus.emit('call:geoloc', call);
    bus.emit('call:update', call);
  }, (old ? randInt(3, 6) : randInt(5, 12)) * 1000);
  return call.geoloc;
}

export function engage(call, ids, opts = {}) {
  if (!call.location) { bus.emit('notify', { kind: 'err', text: 'Validez d\'abord une localisation sur la carte.' }); return false; }
  const ok = fleet.engage(call, ids, opts);
  if (ok.length) {
    call.engageAt ||= Date.now();
    call.phase = 'engagé';
    addLine(call, 'sys', `Engagement : ${ok.join(', ')}`);
    if (!audioState.radioOnPhone) beep.engage();
    for (const r of call.renforts) if (!r.doneAt && r.decision !== 'refuse' && fleet.renfortSatisfied(call, r)) { r.doneAt = Date.now(); r.decision ||= 'accepte'; }
    bus.emit('call:update', call);
  }
  return ok.length > 0;
}

// ------------------------------------------------------------------
// Interservices : prévenir le 17, le 15 ou le 18 quand leurs moyens sont nécessaires
// ------------------------------------------------------------------
export function informService(call, svc) {
  if (!call || call.informed.has(svc)) return;
  call.informed.add(svc);
  const S = SERVICES[svc];
  addLine(call, 'sys', `${S.icon} ${S.label} (${S.num}) informé : fiche transmise.`);
  if (!call.location) fleet.radio(`Centre ${S.num}`, `Bien reçu l'affaire ${call.num}. Nous attendons la localisation pour engager nos moyens.`, call, 'info');
  else partnerEngage(call, svc);
  bus.emit('call:update', call);
}

function partnerEngage(call, svc) {
  if (!call.location) return;
  call.partnerDone ||= {};
  const { outside } = requiredFor(call, call.poste);
  const target = [call.location.lat, call.location.lon];
  const ids = [];
  for (const [k, n] of Object.entries(outside)) {
    if (call.partnerDone[k]) continue;
    const alts = k.split('|').filter((t) => servicesOfKey(t)[0] === svc);
    if (!alts.length) continue;
    call.partnerDone[k] = true;
    for (let i = 0; i < n; i++) {
      const cand = alts.flatMap((t) => fleet.nearestAvailable(t, target)).filter((x) => !ids.includes(x.v.id)).sort((a, b) => a.d - b.d)[0];
      if (cand) ids.push(cand.v.id);
    }
  }
  const S = SERVICES[svc];
  if (!ids.length) { fleet.radio(`Centre ${S.num}`, `Bien reçu l'affaire ${call.num}. Pas d'engagement supplémentaire de notre part pour le moment.`, call, 'info'); return; }
  const ok = fleet.engage(call, ids);
  call.autoEngaged.push(...ok);
  if (call.phase === 'appel') call.phase = 'engagé';
  fleet.radio(`Centre ${S.num}`, `Bien reçu l'affaire ${call.num}. Nous engageons : ${ok.join(', ')}.`, call, 'info');
  bus.emit('call:update', call);
}

// Attaque multi-sites : d'autres appels arrivent depuis des lieux proches
function scheduleWave(call) {
  if (!call.tpl.wave || call.waveScheduled) return;
  call.waveScheduled = true;
  for (const w of call.tpl.wave) {
    // l'appel suivant de la vague attend que l'opérateur ait raccroché
    const ring = () => { if (!G.mode) return; if (phoneBusy() || G.paused) { setTimeout(ring, 3000); return; } newCall({ tplId: w.tpl, commune: call.loc.commune, parentId: call.id }); };
    setTimeout(ring, w.after * 1000);
  }
}

// Les secours arrivent : l'appelant caché le dit (et peut reparler normalement)
// Si on est en ligne avec l'appelant : on entend la sirène (ou l'hélicoptère) au téléphone, puis il prévient.
const onLine = (call) => call.status === 'active' && G.activeId === call.id;
const WHO = { pompiers: 'les pompiers', samu: 'le SAMU', police: 'la police' };
function arrivalNoise(v, near) {
  if (v?.type === 'HELI') return phoneRotor(near > 0.7 ? 5 : 4, near);
  return phoneSiren(near > 0.7 ? 4.5 : 5, near);
}
bus.on('call:onscene', ({ call, v }) => {
  if (!onLine(call)) return;
  const wrong = call.flags.wrongPlace && !call.flags.foundPlace;
  const ms = wrong ? phoneSiren(5, 0.2) : arrivalNoise(v, 1);
  const who = v?.type === 'HELI' ? 'l\'hélicoptère' : WHO[VEHICLE_TYPES[v?.type]?.service] || 'les secours';
  const line = wrong ? pick(['J\'entends une sirène… mais elle s\'éloigne ! Ils sont pas venus ici !', 'Les secours sont où ? J\'entends des sirènes au loin, mais personne ici !'])
    : call.tpl.arrivalSay ? spontaneous(call, call.tpl.arrivalSay)
      : v?.type === 'HELI' ? pick(['L\'hélicoptère est là ! Il se pose à côté !', 'J\'entends l\'hélicoptère, il arrive au-dessus de nous !'])
        : pick([`Ça y est, ${who} sont là ! Ils arrivent !`, `Ils sont là ! Je vois ${who} !`, `Les secours viennent d'arriver, merci ! Je vais leur ouvrir.`]);
  setTimeout(() => { if (onLine(call)) callerSays(call, line, { emotion: { relieved: !wrong, annoyed: wrong } }); }, Math.min(ms, 3500));
});
const remainingM = (v) => (v.route?.total || 0) * Math.max(0, 1 - v.move.elapsed / v.move.simDuration);
// Sirène qui approche : quelques secondes avant l'arrivée, l'appelant l'entend
bus.on('tick', (now) => {
  for (const call of G.calls) {
    if (call.flags.sirenHeard || call.onSceneAt || !onLine(call) || !call.engaged.length) continue;
    // seulement quand l'engin est vraiment tout près sur la carte (et pas juste « dans 14 s » en vitesse rapide)
    const v = call.engaged.map(fleet.vehicle).find((x) => x?.status === 'route' && x.eta && x.move && x.eta - now < 12000 && x.eta - now > 2500
      && remainingM(x) <= (x.type === 'HELI' ? 1500 : 600));
    if (!v) continue;
    call.flags.sirenHeard = true;
    arrivalNoise(v, 0.35);
    setTimeout(() => { if (onLine(call) && !call.onSceneAt) callerSays(call, v.type === 'HELI' ? 'J\'entends un hélicoptère ! C\'est pour nous ?' : pick(['J\'entends des sirènes ! C\'est eux ?', 'Attendez… j\'entends la sirène, ils arrivent je crois !']), { emotion: { relieved: true } }); }, 2500);
  }
});

// Fin d'affaire : communication terminée ET intervention terminée (ou jamais engagée)
export function maybeFinish(call) {
  if (call.closedAt) return;
  const commOver = ['ended'].includes(call.status);
  const interOver = call.phase === 'terminée';
  if (commOver && interOver) close(call);
}

export function close(call, reason = '') {
  if (call.closedAt) return;
  if (call.status === 'calling') { clearTimeout(call.recallTimer); ringback(false); }
  if (['active', 'hold', 'calling'].includes(call.status)) { call.status = 'ended'; call.endAt = Date.now(); }
  if (!call.bilan) makeBilan(call);
  call.closedAt = Date.now();
  call.closeReason = reason;
  bus.emit('call:closed', call);
}

export function startMode(mode, opts = {}) {
  G.mode = mode;
  G.startedAt = Date.now();
  G.scenarioId = opts.tplId || null;
  G.night = !!opts.night; // garde de nuit
  bus.emit('night', G.night);
  if (mode === 'libre') G.nextCallAt = Date.now() + 2500;
  else setTimeout(() => newCall({ tplId: opts.tplId }), 1500);
  bus.emit('mode', mode);
}

export function setSpeed(s) { sim.speed = s; }

// Rythme des appels (réglage) et appel immédiat
export const CALL_PACE = {
  calme: { label: 'Calme (un appel toutes les 2 à 3 min)', gap: [120, 200], max: 2 },
  normal: { label: 'Normal (toutes les 1 à 2 min)', gap: [70, 150], max: 3 },
  soutenu: { label: 'Soutenu (toutes les 30 s à 1 min)', gap: [30, 70], max: 4 },
  nonstop: { label: 'Non-stop (sans attendre)', gap: [10, 30], max: 5 },
};
export function setPace(id) {
  const p = CALL_PACE[id] || CALL_PACE.normal;
  G.callGap = p.gap; G.maxConcurrent = p.max;
  if (G.nextCallAt > Date.now() + p.gap[1] * 1000) G.nextCallAt = Date.now() + p.gap[0] * 1000;
}
export function callNow() {
  if (!G.mode) return false;
  G.callsPaused = false;
  newCall();
  G.nextCallAt = Date.now() + randInt(G.callGap[0], G.callGap[1]) * 1000;
  return true;
}
