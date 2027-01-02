// Évaluation sur 20 : 10 critères notés sur 2 points, avec explications.
import { haversine, fmtDist, clamp } from './util.js';
import { FACT_LABELS, ADVICE_LABELS } from './dialogue.js';
import { SERVICES, requiredFor, coverage, needLabel, servicesOfKey, scenarioPostes } from './data/stations.js';
import { vehicle } from './fleet.js';
import { norm } from './util.js';

const r1 = (x) => Math.round(x * 10) / 10;

// Appel transféré à un autre centre (postes 15, 17, 18) : noté sur le bon choix du centre et la rapidité
const CENTRE = { 18: 'pompiers (18)', 17: 'police / gendarmerie (17)', 15: 'SAMU (15)' };
function transferResult(call, { crit, add, errors, forgotten, good, wait }) {
  const tpl = call.tpl, { to, right, at } = call.transferred;
  const postes = scenarioPostes(tpl), mine = postes.includes(call.poste);
  const should = postes.filter((p) => p !== '112' && p !== call.poste);
  const secs = call.pickupAt ? Math.max(0, (at - call.pickupAt) / 1000) : 0;
  add('qualif', 'Appel hors de votre domaine reconnu', right ? 2 : mine ? 0 : 1.2, mine ? 'Cet appel relevait de votre centre' : 'Appel hors de votre domaine');
  add('transfert', 'Transfert au bon centre', right ? 2 : 0, `Transféré aux ${CENTRE[to]}`);
  add('rapid', 'Rapidité du transfert', right ? (secs <= 45 ? 2 : secs <= 90 ? 1.6 : secs <= 150 ? 1.2 : 0.8) : 0, `${Math.round(secs)} s après le décroché`);
  let s5 = 2 - Math.min(0.6, call.counters.repeats * 0.15) - Math.min(0.6, call.counters.silences * 0.2);
  if (!call.counters.greet) s5 -= 0.3;
  add('comm', 'Communication', s5, `${call.counters.repeats} répétition(s), ${call.counters.silences} silence(s)`);
  const rest = [['loc', 'Localisation'], ['moyens', 'Choix des moyens'], ['engage', 'Engagement'], ['suivi', 'Suivi'], ['proc', 'Procédure de transfert']];
  for (const [id, label] of rest) add(id, label, right ? 2 : mine ? 0 : 1, right ? 'Pris en charge par le centre compétent' : mine ? 'Appel non traité par votre centre' : 'Appel envoyé au mauvais centre');
  if (right) good.push(`Bon réflexe : appel hors de votre domaine transféré aux ${CENTRE[to]}${secs <= 45 ? ' rapidement' : ''}.`);
  else if (mine) errors.push(`Cet appel relevait de votre centre (${CENTRE[call.poste] || call.poste}) : il fallait le traiter vous-même au lieu de le transférer.`);
  else errors.push(`Mauvais centre : il fallait transférer aux ${should.map((p) => CENTRE[p]).join(' ou aux ')}.`);
  if (secs > 150 && right) errors.push(`Transfert tardif (${Math.round(secs)} s) : dès que l'appel n'est pas pour vous, transférez-le.`);
  const note = r1(crit.reduce((a, c) => a + c.score, 0));
  const duration = call.pickupAt ? ((call.endAt || Date.now()) - call.pickupAt) / 1000 : 0;
  return {
    note, crit, errors, forgotten: [...new Set(forgotten)], good: [...new Set(good)], xp: Math.round(note * 10 * (1 + 0.25 * (tpl.difficulte - 1)) * 0.6),
    duration, total: (call.closedAt - call.firstRingAt) / 1000, engaged: [...call.engaged], bilan: call.bilanText || '', titre: tpl.titre, scenario: tpl.id, difficulte: tpl.difficulte,
    domaine: 'Appel transféré', domaineReel: tpl.domaine, adresse: call.loc.label, locMode: call.locMode, profil: call.caller.profileLabel, // (pas de succès « incendie » pour un appel transféré)
    eventsFired: 0, cpr: false, waitPickup: wait, engageDelay: null, locError: null, transferred: to, transferRight: right,
  };
}

// Appel rattaché à une affaire déjà ouverte (plusieurs appels pour le même événement)
function linkedResult(call, { crit, add, errors, forgotten, good, wait }) {
  const tpl = call.tpl, right = !!call.linkRight, main = call.linkedCall;
  const keys = tpl.key || [];
  const got = keys.filter((k) => call.revealed.has(k) || (k === 'where' && (call.location || main?.location)));
  for (const k of keys.filter((x) => !got.includes(x))) forgotten.push(FACT_LABELS[k] || k);
  add('lien', 'Rattaché à la bonne affaire', right ? 2 : 0, right ? `Même événement que l'affaire ${main?.num || ''}` : 'Appel sans rapport avec cette affaire');
  add('interro', 'Informations recueillies', keys.length ? (2 * got.length) / keys.length : 2, `${got.length}/${keys.length} informations obtenues`);
  let s5 = 1.4 - Math.min(0.6, call.counters.repeats * 0.15) - Math.min(0.6, call.counters.silences * 0.2);
  if (call.counters.reassure) s5 += 0.3;
  if (call.advice.has('help_coming')) s5 += 0.3; else forgotten.push('Annoncer à l\'appelant que les secours sont déjà en route');
  add('comm', 'Communication', s5, `${call.counters.reassure} réassurance(s), ${call.counters.repeats} répétition(s)`);
  const exp = tpl.advice?.expected || [], given = exp.filter((a) => call.advice.has(a));
  for (const a of exp) if (!call.advice.has(a)) forgotten.push(`Conseil : ${ADVICE_LABELS[a]}`);
  add('proc', 'Conseils à l\'appelant', exp.length ? (2 * given.length) / exp.length : 2, `${given.length}/${exp.length} conseils attendus donnés`);
  for (const [id, label] of [['loc', 'Localisation'], ['moyens', 'Pas de moyens en double'], ['engage', 'Engagement'], ['suivi', 'Suivi'], ['events', 'Fiche commune']]) add(id, label, right ? 2 : 0, right ? 'Déjà pris en charge par l\'affaire principale' : 'Il fallait ouvrir une nouvelle affaire');
  if (right) good.push(`Bon réflexe : appel rattaché à l'affaire ${main?.num || ''} (même événement), une seule fiche et pas de moyens en double.`);
  else errors.push(`Cet appel ne concernait pas l'affaire ${main?.num || ''} : il fallait ouvrir une nouvelle affaire et engager des moyens.`);
  const note = r1(crit.reduce((a, c) => a + c.score, 0));
  return {
    note, crit, errors, forgotten: [...new Set(forgotten)], good: [...new Set(good)], xp: Math.round(note * 10 * (1 + 0.25 * (tpl.difficulte - 1)) * 0.6),
    duration: call.pickupAt ? ((call.endAt || Date.now()) - call.pickupAt) / 1000 : 0, total: (call.closedAt - call.firstRingAt) / 1000, engaged: [], bilan: call.bilanText || '',
    titre: tpl.titre, scenario: tpl.id, difficulte: tpl.difficulte, domaine: 'Appel rattaché', domaineReel: tpl.domaine, adresse: call.loc.label, locMode: call.locMode,
    profil: call.caller.profileLabel, eventsFired: 0, cpr: false, waitPickup: wait, engageDelay: null, locError: null, linked: main?.num || null, reduced: true,
  };
}
export function evaluate(call) {
  const tpl = call.tpl;
  const crit = [];
  const errors = [], forgotten = [], good = [];
  const add = (id, label, score, detail) => crit.push({ id, label, score: r1(clamp(score, 0, 2)), max: 2, detail });

  // 1. Décroché
  const wait = call.pickupAt ? (call.pickupAt - call.firstRingAt) / 1000 : Infinity;
  let s1 = wait <= 8 ? 2 : wait <= 15 ? 1.6 : wait <= 25 ? 1.2 : wait <= 45 ? 0.8 : wait < Infinity ? 0.4 : 0;
  if (call.counters.missed) { s1 -= 0.4; errors.push('Un appel a été perdu avant le décroché.'); }
  if (wait <= 8) good.push(`Décroché rapide (${Math.round(wait)} s).`);
  add('decroche', 'Rapidité de décroché', s1, wait < Infinity ? `${Math.round(wait)} s d'attente` : 'Appel non décroché');
  if (call.transferred) return transferResult(call, { crit, add, errors, forgotten, good, wait });
  if (call.linkedTo) return linkedResult(call, { crit, add, errors, forgotten, good, wait });

  // 2. Interrogatoire
  const keys = tpl.key || [];
  const obtained = keys.filter((k) => call.revealed.has(k) || (k === 'where' && call.location));
  const missing = keys.filter((k) => !obtained.includes(k));
  for (const k of missing) forgotten.push(FACT_LABELS[k] || k);
  add('interro', 'Qualité de l\'interrogatoire', keys.length ? (2 * obtained.length) / keys.length : 2, `${obtained.length}/${keys.length} informations essentielles obtenues`);

  // 3. Localisation
  let s3 = 0, d3 = 'Aucune localisation validée';
  if (call.location) {
    const d = haversine([call.location.lat, call.location.lon], [call.loc.lat, call.loc.lon]);
    s3 = d <= 60 ? 2 : d <= 250 ? 1.6 : d <= 800 ? 1.1 : d <= 3000 ? 0.6 : 0.2;
    d3 = `Écart de ${fmtDist(d)} avec le lieu réel`;
    if (d <= 60) good.push('Localisation précise.');
    if (call.bilan?.sentTo?.length) good.push('Bilan de l\'appel transmis.');
    if (call.geoloc?.at && ['road', 'isolated', 'unknown'].includes(call.locMode)) good.push('Bon réflexe : géolocalisation du téléphone pour un appelant qui ne connaissait pas l\'adresse.');
    if (d > 800) errors.push(`Localisation erronée : écart de ${fmtDist(d)} (lieu réel : ${call.loc.label}).`);
    if (call.locDetails.kind === 'logement' && !call.ticket.etage) { s3 -= 0.3; forgotten.push('Étage / appartement non renseigné dans la fiche'); }
    if (call.locMode === 'wrongcommune' && !call.flags.communeCorrected && norm(call.location.commune) !== norm(call.loc.commune)) errors.push('L\'appelant s\'était trompé de commune : il fallait vérifier (code postal, relecture).');
  } else errors.push('Aucune adresse n\'a été validée sur la carte.');
  add('loc', 'Précision de la localisation', s3, d3);

  // 4. Qualification
  const t = call.ticket;
  let s4 = 0;
  for (const [dom, cat, mot] of tpl.accept || [[tpl.domaine, tpl.categorie, tpl.motif]]) {
    let s = 0;
    if (t.domaine === dom) { s = 0.6; if (t.categorie === cat) { s = 1.2; if (t.motif === mot) s = 2; } }
    s4 = Math.max(s4, s);
  }
  if (s4 === 2) good.push('Qualification exacte.');
  else errors.push(`Qualification attendue : ${tpl.domaine} › ${tpl.categorie} › ${tpl.motif}${t.motif ? ` (saisie : ${t.domaine} › ${t.categorie} › ${t.motif})` : ' (non saisie)'}.`);
  add('qualif', 'Pertinence de la qualification', s4, t.motif ? `${t.domaine} › ${t.categorie} › ${t.motif}` : 'Fiche non qualifiée');

  // 5. Communication
  let s5 = 1.2;
  const panicked = call.caller.baseStress > 70 || call.activeEvents.length > 0;
  if (call.counters.reassure > 0) { s5 += 0.4; good.push('Appelant rassuré.'); } else if (panicked) { s5 -= 0.3; errors.push('Appelant stressé jamais rassuré.'); }
  if (call.advice.has('help_coming')) s5 += 0.4; else forgotten.push('Annoncer à l\'appelant que les secours sont en route');
  s5 -= Math.min(0.6, call.counters.repeats * 0.15);
  s5 -= Math.min(0.4, call.counters.misunderstood * 0.08);
  s5 -= Math.min(0.6, call.counters.silences * 0.2);
  if (call.counters.repeats >= 2) errors.push(`Questions répétées (${call.counters.repeats} fois).`);
  if (call.counters.silences) errors.push(`Silences prolongés pendant l'appel (${call.counters.silences}).`);
  add('comm', 'Communication', s5, `${call.counters.reassure} réassurance(s), ${call.counters.repeats} répétition(s), ${call.counters.silences} silence(s)`);

  // 6. Choix des moyens
  const poste = call.poste || '112';
  const { need, outside } = requiredFor(call, poste);
  const opt = tpl.moyens?.optional || {};
  const mine = call.engaged.filter((id) => !call.autoEngaged?.includes(id));
  const cov = coverage(need, mine.map((id) => vehicle(id)?.type).filter(Boolean));
  const reqTotal = cov.total || 1;
  const covered = cov.total ? cov.covered : 1;
  let s6 = (2 * covered) / reqTotal;
  for (const [ty, n] of Object.entries(cov.missing)) errors.push(`Moyen manquant : ${n} ${needLabel(ty)}.`);
  // services partenaires à prévenir (ex. : au 18, prévenir le 17 pour une agression)
  const outKeys = Object.keys(outside);
  const notInformed = outKeys.filter((k) => !servicesOfKey(k).some((s) => call.informed?.has(s)));
  for (const s of new Set(notInformed.map((k) => servicesOfKey(k)[0]))) { s6 -= 0.4; errors.push(`Il fallait informer le ${SERVICES[s].num} (${SERVICES[s].label}) : ses moyens étaient nécessaires.`); }
  if (outKeys.length && !notInformed.length) good.push(`Service(s) partenaire(s) informé(s) : ${[...call.informed].map((s) => SERVICES[s].num).join(', ')}.`);
  // les renforts justifiés accordés (évolution, bouton d'alerte d'une équipe) ne comptent pas comme du surdimensionnement
  const renfortsOk = call.renforts.filter((r) => r.justified !== false && r.decision === 'accepte').reduce((a, r) => a + Object.values(r.types).reduce((x, y) => x + y, 0), 0);
  const allowed = reqTotal + Object.values(opt).reduce((a, b) => a + b, 0) + 1 + renfortsOk;
  if (mine.length > allowed) { s6 -= 0.5; errors.push(`Moyens surdimensionnés (${mine.length} engagés).`); }
  if (call.renforts.some((r) => r.reason === 'manque')) { s6 -= 0.6; errors.push('Moyens initiaux insuffisants : le chef d\'agrès a dû demander un renfort.'); }
  const far = call.engageLog.filter((e) => e.dist > e.bestDist * 1.6 + 1500);
  if (far.length) { s6 -= Math.min(0.6, far.length * 0.2); errors.push(`${far.length} moyen(s) engagé(s) alors qu'un véhicule du même type était plus proche.`); }
  if (covered === reqTotal && !far.length && mine.length <= allowed && !call.renforts.some((r) => r.reason === 'manque')) good.push('Moyens adaptés et les plus proches.');
  // appel en doublon d'une affaire déjà ouverte, traité comme une nouvelle affaire
  if (call.dupOf) { s6 -= call.engaged.length ? 1.2 : 0.6; errors.push(`Cet appel concernait la même affaire qu'un appel précédent : il fallait le rattacher (bouton « 🔗 Rattacher »)${call.engaged.length ? ' au lieu d\'engager de nouveaux moyens' : ''}.`); }
  const cOk = (call.colleague || []).filter((x) => x.right), cBad = (call.colleague || []).filter((x) => !x.right);
  const cMiss = (call.colleagueOwn || []).length - cOk.length;
  if (cOk.length) good.push(`Fiche${cOk.length > 1 ? 's' : ''} du collègue ajoutée${cOk.length > 1 ? 's' : ''} à l'affaire : toutes les infos sont réunies.`);
  if (cMiss > 0) { s6 -= 0.4; errors.push('Un collègue avait pris un autre appel pour cette affaire : il fallait ajouter sa fiche (bouton « ➕ Fiche d\'un collègue »).'); }
  if (cBad.length) { s6 -= 0.5; errors.push(`Fiche de collègue ajoutée à la mauvaise affaire (${cBad.map((x) => x.motif).join(', ')}).`); }
  add('moyens', 'Choix des moyens', s6, `Engagés : ${call.engaged.join(', ') || 'aucun'}`);

  // 7. Rapidité d'engagement
  const te = call.engageAt && call.pickupAt ? (call.engageAt - call.pickupAt) / 1000 : null;
  const s7 = te == null ? 0 : te <= 60 ? 2 : te <= 100 ? 1.6 : te <= 150 ? 1.2 : te <= 240 ? 0.8 : 0.4;
  if (te != null && te <= 90) good.push(`Engagement rapide (${Math.round(te)} s après le décroché).`);
  if (te == null) errors.push('Aucun moyen engagé.');
  add('engage', 'Rapidité d\'engagement', s7, te == null ? 'Pas d\'engagement' : `${Math.round(te)} s après le décroché`);

  // 8. Suivi de l'intervention
  const myRadio = call.radioIds.length;
  const acked = (call.radioAcked || 0);
  let s8 = myRadio ? Math.min(1, acked / Math.max(1, Math.min(myRadio, 4))) : 0.6;
  if (call.renforts.length) {
    const what = (r) => Object.entries(r.types).map(([a, b]) => `${b} ${a}`).join(', ');
    let okR = 0;
    for (const r of call.renforts) {
      if (r.justified === false) {
        // demande inutile : la bonne décision est de la refuser
        if (r.decision === 'refuse') { okR += 1; good.push(`Demande de renfort inutile refusée à juste titre (${what(r)}).`); }
        else if (r.decision === 'accepte') errors.push(`Renfort inutile accordé (${what(r)}) : la situation était maîtrisée, ces moyens ont été immobilisés pour rien.`);
        else { okR += 0.4; forgotten.push(`Demande de renfort laissée sans réponse (${what(r)})`); }
      } else if (r.decision === 'refuse') errors.push(`Renfort nécessaire refusé (${what(r)}) : l'équipe sur place en avait besoin.`);
      else if (r.doneAt && r.doneAt - r.at < 120000) okR += 1;
      else if (r.doneAt) okR += 0.5;
      else errors.push(`Demande de renfort non honorée (${what(r)}).`);
    }
    s8 += okR / call.renforts.length;
  } else s8 += t.victimes !== '' ? 1 : 0.6;
  if (t.victimes === '') forgotten.push('Nombre de victimes non renseigné');
  add('suivi', 'Suivi de l\'intervention', s8, `${acked} message(s) radio acquitté(s), ${call.renforts.length} demande(s) de renfort`);

  // 9. Gestion des événements
  const evs = call.events.filter((e) => e.fired === true && !e.onScene);
  let s9 = 2, d9 = 'Aucun événement particulier';
  if (evs.length) {
    const ok = evs.filter((e) => e.handled).length;
    s9 = (2 * ok) / evs.length;
    d9 = `${ok}/${evs.length} évolution(s) correctement gérée(s)`;
    for (const e of evs) {
      if (e.anticipated) good.push('Évolution anticipée par un bon conseil.');
      else if (e.handled) good.push(`Réaction adaptée à l'évolution (${(e.need || []).map((a) => ADVICE_LABELS[a]).join(' / ')}).`);
      else errors.push(`Évolution non gérée : il fallait conseiller « ${(e.need || []).map((a) => ADVICE_LABELS[a]).join(' » ou « ')} ».`);
    }
  }
  add('events', 'Gestion des événements', s9, d9);

  // 10. Respect des procédures
  const exp = tpl.advice?.expected || [];
  const given = exp.filter((a) => call.advice.has(a));
  for (const a of exp) if (!call.advice.has(a)) forgotten.push(`Conseil : ${ADVICE_LABELS[a]}`);
  for (const a of tpl.advice?.good || []) if (call.advice.has(a)) good.push(`Conseil donné : ${ADVICE_LABELS[a]}.`);
  let s10 = exp.length ? (1.2 * given.length) / exp.length : 1.2;
  // gestes : l'appelant demandait comment faire
  for (const [a, st] of Object.entries(call.gestures || {})) if (st.state === 'asking') { s10 -= 0.3; errors.push(`L'appelant ne savait pas faire « ${ADVICE_LABELS[a]} » : il fallait lui expliquer le geste pas à pas.`); }
  if (call.counters.guided) good.push(`Geste expliqué pas à pas à l'appelant, qui a pu le faire (${call.counters.guided}).`);
  if (call.location?.beforeEngage) s10 += 0.2;
  if (call.flags.addressConfirmed) { s10 += 0.2; good.push('Adresse relue et confirmée avec l\'appelant.'); } else forgotten.push('Relire l\'adresse à l\'appelant pour confirmation');
  if (call.revealed.has('callback') || call.ticket.tel) s10 += 0.2;
  if (call.ticket.gravite > 0) s10 += 0.2; else forgotten.push('Gravité non évaluée dans la fiche');
  // fiche détaillée : rappel de ce qui a été appris mais pas noté (sans retrait de points)
  const T = call.ticket;
  if (call.ficheSent) good.push('Fiche transmise aux engins en route : ils savent ce qui les attend.');
  else if (call.engaged.length) forgotten.push('Fiche non transmise aux engins en route (bouton « Transmettre la fiche aux engins »)');
  if (call.revealed.has('conscious') && !T.conscience) forgotten.push('Fiche : état de conscience appris mais non noté');
  if (call.revealed.has('breathing') && !T.respiration) forgotten.push('Fiche : respiration apprise mais non notée');
  if (call.revealed.has('age') && !T.age) forgotten.push('Fiche : âge de la victime appris mais non noté');
  if (T.conscience && T.respiration && T.qualite) good.push('Fiche détaillée bien renseignée (requérant et victime).');
  add('proc', 'Respect des procédures', s10, `${given.length}/${exp.length} conseils attendus donnés`);

  const note = r1(crit.reduce((a, c) => a + c.score, 0));
  const duration = call.pickupAt ? ((call.endAt || Date.now()) - call.pickupAt) / 1000 : 0;
  const total = (call.closedAt - call.firstRingAt) / 1000;
  const xp = Math.round(note * 10 * (1 + 0.25 * (tpl.difficulte - 1)));
  return {
    note, crit, errors, forgotten: [...new Set(forgotten)], good: [...new Set(good)], xp,
    duration, total, engaged: [...call.engaged], bilan: call.bilanText || '', titre: tpl.titre, scenario: tpl.id, difficulte: tpl.difficulte,
    domaine: tpl.domaine, adresse: call.loc.label, locMode: call.locMode, profil: call.caller.profileLabel,
    eventsFired: evs.length, cpr: call.flags.cprStarted || false, waitPickup: wait, engageDelay: te,
    locError: call.location ? haversine([call.location.lat, call.location.lon], [call.loc.lat, call.loc.lon]) : null,
  };
}
