// Parler à la radio : comprend ce que dit l'opérateur sur un canal, fait répondre les équipes, et anime le canal
// commun (les équipes discutent entre elles). Règles simples, tout se passe dans l'appareil.
import { G } from './game.js';
import { bus, norm, pick, rand, haversine } from './util.js';
import * as fleet from './fleet.js';
import { members, channelOfVehicle, callOnChannel } from './channels.js';
import { VEHICLE_TYPES, serviceOf } from './data/stations.js';
import { answer, fixRadio, callOf, pendingFor, base, openCall, GO, ALIAS, NUM } from './radiobrain.js';
export { answer };

const ACTIVE = ['route', 'lieux', 'intervention', 'transport', 'hopital', 'attente', 'retour'];
const lastOn = {}; // canal -> { id, at } : dernière équipe entendue

// Équipe appelée au début du message : « VSAV 1 de CTA… », « F P T deux », « la patrouille… »
export function addressee(text, ch) {
  const t = norm(text).slice(0, 48);
  let best = null;
  const add = (type, i, num, end) => { if (/\b(attend\w*|sans|avant|apres)\b/.test(t.slice(0, i)) || (i && /^ (arrive\w*|est|sera|va|doit|vient)\b/.test(t.slice(end)))) return; // on parle de l'engin, pas à l'engin
    if (/\b(envoie|envoies|envoyons|engage|demande|besoin|arrive|avec|un|une|des|deux)\b/.test(t.slice(0, i)) && !(num && !/\b(vous|besoin|demande)\b/.test(t.slice(0, i)))) return; if (i <= 24 && (!best || i < best.i || (i === best.i && type.length > best.type.length))) best = { type, i, num, end }; };
  for (const type of Object.keys(VEHICLE_TYPES)) {
    const m = t.match(new RegExp(`\\b${type.toLowerCase().split('').join(' ?')} ?(\\d{1,2}|${Object.keys(NUM).join('|')})?\\b`));
    if (m) add(type, m.index, m[1] ? +(NUM[m[1]] || m[1]) : 0, m.index + m[0].trimEnd().length);
  }
  for (const [re, type] of ALIAS) { const m = t.match(re); if (m) { const n = t.slice(m.index + m[0].length).match(/^ (\d{1,2}|un|deux|trois|quatre|cinq)\b/); add(type, m.index, n ? +(NUM[n[1]] || n[1]) : 0, m.index + m[0].length + (n ? n[0].length : 0)); } }
  for (const [re, type] of [[/^(le )?(samu|medecin)\b/, 'SMUR'], [/^(la )?police\b/, 'PS'], [/^(les )?pompiers\b/, 'FPT']]) { const m = t.match(re); if (m && !best) add(type, m.index, 0, m[0].length); }
  if (!best) return { called: false, unit: null, end: 0 };
  let pool = G.vehicles.filter((v) => v.type === best.type && v.status !== 'indispo' && (!best.num || +v.id.split(' ')[1] === best.num));
  const ville = (v) => norm(G.stations.find((s) => s.id === v.station)?.commune || '');
  const named = pool.filter((v) => ville(v) && t.includes(ville(v)));
  if (named.length) pool = named;
  const score = (v) => (lastOn[ch]?.id === v.id ? 8 : 0) + (ch > 1 && channelOfVehicle(v) === ch ? 4 : 0) + (v.callId ? 3 : 0) + (ACTIVE.includes(v.status) ? 2 : 0);
  // « VSAV 1, partez » : celle déjà alertée pour cette intervention, sinon la plus proche des équipes libres
  const full = norm(text), go = (GO.test(full) || GO.test(full.slice(best.end).trim())), at = go && openCall()?.location;
  const mine = openCall()?.id;
  const free = (v) => (go && mine && v.callId === mine && v.status !== 'retour' ? 90 : go && v.status === 'dispo' ? 50 - (at ? haversine(v.pos, [at.lat, at.lon]) / 10000 : 0) : 0);
  pool.sort((a, b) => score(b) + free(b) - score(a) - free(a));
  return { called: true, unit: pool[0] || null, end: best.end };
}

const has = (t, re) => re.test(t);
let silentUntil = 0, chatStop = 0, quietChat = 0;
// L'opérateur parle sur un canal (depuis l'ordinateur ou le téléphone)
export function operatorRadio(text, ch = 1, { src = 'pc' } = {}) {
  text = fixRadio(text).slice(0, 300).trim();
  if (!text) return null;
  ch = Math.max(1, Math.min(8, Math.round(+ch) || 1));
  const t = norm(text);
  const { called, unit, end } = addressee(text, ch);
  // « FPT 1 et VSAV 1, … » : les deux équipes répondent
  const et = unit && t.slice(end).match(/^ et (?=\S)/), second = et ? addressee(t.slice(end + et[0].length), ch) : null;
  const both = second?.unit && second.unit.id !== unit.id && !/^ et (dites|faites|allez)/.test(t.slice(end));
  const all = !called && has(t, /\b(a tous|a toutes|tout le monde|toutes les (unites|equipes|patrouilles)|tous les (engins|vehicules)|appel general|qui est (a l'ecoute|la|sur))\b/);
  const msg = fleet.radio(`Centre ${G.poste}`, text, callOnChannel(ch), 'cta', { ch, mine: true, src });
  if (has(t, /\bsilence radio\b/)) silentUntil = Date.now() + 180000;
  const here = members(ch);
  let units = [];
  chatStop++; quietChat = Date.now() + 25000; // les bavardages s'arrêtent quand l'opérateur parle
  if (unit) units = both ? [unit, second.unit] : [unit];
  else if (called) { say(null, 'Aucune réponse : cette équipe n\'est pas joignable.', ch, 1500); return msg; }
  else if (all) { const act = here.filter((v) => ACTIVE.includes(v.status)); units = [...act.slice(0, 2), ...here.filter((v) => !act.includes(v)).sort(() => Math.random() - 0.5)].slice(0, 3); }
  else {
    const wait = here.find((v) => pendingFor(v)), last = lastOn[ch] && Date.now() - lastOn[ch].at < 180000 && here.find((v) => v.id === lastOn[ch].id);
    const u = wait || last || (ch === 1 ? pick(here.filter((v) => ACTIVE.includes(v.status))) || pick(here) : here[0]);
    if (u) units = [u];
  }
  if (!units.length) { say(null, 'Aucune réponse : personne sur ce canal.', ch, 1500); return msg; }
  units.forEach((v, i) => {
    for (const m of G.radio) if (!m.ack && m.from === v.id && m.kind !== 'renfort') fleet.ackRadio(m.id);
    const pendMsg = G.radio.find((m) => !m.ack && m.from === v.id && m.kind === 'renfort');
    const presence = all && has(t, /\b(a l'ecoute|qui est|recevez|essai|present\w*|repondez)\b/);
    const rep = presence ? (i ? pick(['À l\'écoute également.', 'Présent aussi.', 'Présent, on vous reçoit.']) : pick(['À l\'écoute, cinq sur cinq.', 'Présent, on vous écoute.']))
      : all && i ? pick(['Reçu également.', 'Pareil pour nous, bien compris.', 'Message reçu ici aussi.'])
        : answer(v, text, { end: both ? end + et[0].length + second.end : end, all: !!all });
    if (pendMsg && !pendingFor(v)) fleet.ackRadio(pendMsg.id);
    if (rep) say(v, rep, ch, 900 + i * 2600 + Math.random() * 500);
  });
  return msg;
}
function say(v, text, ch, delay) {
  setTimeout(() => fleet.radio(v ? v.id : 'Réseau', text, v ? callOf(v) : null, 'recu', { ch, direct: true, mute: !v }), delay);
}
bus.on('radio', (m) => { if (G.vehicles.some((v) => v.id === m.from)) { lastOn[m.ch] = { id: m.from, at: m.t }; lastOn[1] = { id: m.from, at: m.t }; } });

// Bouton d'urgence orange de la radio
export function operatorSOS(ch, src) {
  silentUntil = Date.now() + 120000;
  fleet.radio(`Centre ${G.poste}`, 'APPEL D\'URGENCE : silence radio sur tous les canaux !', null, 'cta', { ch: 1, mine: true, sos: true, src });
  bus.emit('notify', { kind: 'warn', text: 'Bouton d\'urgence activé sur la radio.' });
  members(1).filter((v) => ACTIVE.includes(v.status)).concat(members(2)).slice(0, 2).forEach((v, i) => say(v, i ? 'Silence radio reçu, on se tient prêts.' : 'Reçu, on libère le canal. On vous écoute, transmettez.', 1, 1300 + i * 3000));
}

// ---------- Les équipes discutent entre elles sur le canal commun ----------
const nom = (v) => v.id.split(' ').slice(0, 2).join(' ');
const ville = (v) => base(v)?.commune || 'chez vous';
const TALKS = [
  (a, b) => [[a, `${nom(b)} de ${nom(a)}, essai radio, vous me recevez ?`], [b, 'Cinq sur cinq. Et moi ?'], [a, 'Cinq sur cinq aussi, merci, terminé.']],
  (a, b) => [[a, `${nom(b)}, vous avez du monde sur la route du côté de ${ville(b)} ?`], [b, 'Affirmatif, ça bouchonne un peu. Prenez plutôt par l\'extérieur.'], [a, 'Reçu, merci pour l\'info.']],
  (a, b) => [[a, 'À tous, attention, chaussée glissante dans le secteur.'], [b, 'Bien reçu, on lève le pied.']],
  (a, b) => [[a, `${nom(b)}, vous pouvez nous dépanner d'une bouteille d'oxygène au retour ?`], [b, `Pas de souci, passez au centre, à ${ville(b)}.`], [a, 'Merci, on vous doit un café.']],
  (a, b) => [[a, 'Vérification du matériel terminée, tout est complet à bord.'], [b, 'Pareil ici, véhicule prêt.']],
  (a, b) => [[a, `${nom(b)}, la relève est arrivée chez vous ?`], [b, 'Affirmatif, ils font l\'inventaire.'], [a, 'Bonne fin de garde alors.']],
  (a, b) => [[a, 'On part faire le plein, on reste joignables sur ce canal.'], [b, 'Reçu.']],
  (a, b) => [[a, `${nom(b)}, la manœuvre de ce soir est maintenue ?`], [b, 'Oui, dix-neuf heures, sauf départ.'], [a, 'Parfait, on y sera.']],
  (a, b) => [[a, 'Info pour tous : travaux sur la route principale, une seule voie ouverte.'], [b, 'Merci, c\'est noté sur la carte.']],
  (a, b) => [[a, `${nom(b)}, beau travail sur la dernière intervention.`], [b, 'Merci, travail d\'équipe.']],
  (a, b) => [[a, 'Quelqu\'un a vu notre deuxième lampe torche ?'], [b, `Elle est chez nous, à ${ville(b)}. On vous la garde.`], [a, 'Ah, merci !']],
  (a, b) => [[a, 'Garde calme pour l\'instant.'], [b, 'Ne dites pas ça, ça porte malheur !']],
  (a, b) => [[a, `${nom(b)}, vous êtes combien de garde aujourd'hui ?`], [b, `${b.crew.length} à bord, tout le monde est là.`], [a, 'Reçu.']],
  (a, b) => [[a, 'On a un petit souci de gyrophare, on le règle avant de repartir.'], [b, 'Reçu. On couvre votre secteur en attendant.'], [a, 'Merci les collègues.']],
];
export const chatter = { enabled: true, next: 0, last: -1 };
export function runChatter() {
  let i; do { i = Math.floor(Math.random() * TALKS.length); } while (i === chatter.last); chatter.last = i;
  const pool = members(1).filter((v) => ['dispo', 'retour', 'hopital'].includes(v.status) && serviceOf(v.type) !== 'samu');
  let a = null, b = null;
  for (let k = 0; k < 20 && !b; k++) { a = pick(pool); b = pick(pool.filter((v) => v.station !== a?.station && nom(v) !== nom(a))); }
  if (!a || !b) return false;
  let at = 0; const my = chatStop;
  for (const [v, text] of TALKS[i](a, b)) { setTimeout(() => { if (Date.now() > silentUntil && !G.paused && my === chatStop) fleet.radio(v.id, text, null, 'causerie', { ch: 1, chat: true }); }, at); at += 3200 + text.length * 45; }
  return true;
}
export function chatterTick(now = Date.now()) {
  if (!chatter.enabled || !G.mode || G.paused || now < silentUntil || now < quietChat) { chatter.next = Math.max(chatter.next, now + 15000); return; }
  if (!chatter.next) chatter.next = now + rand(20000, 40000);
  if (now < chatter.next) return;
  if (G.radio.length && now - G.radio[G.radio.length - 1].t < 8000) { chatter.next = now + 5000; return; } // jamais par-dessus un vrai message
  chatter.next = now + rand(45000, 95000);
  runChatter();
}
