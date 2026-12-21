// Parler à la radio : comprend ce que dit l'opérateur sur un canal, fait répondre les équipes, et anime le canal
// commun (les équipes discutent entre elles). Règles simples, tout se passe dans l'appareil.
import { G } from './game.js';
import { bus, norm, pick, rand, haversine, fmtDist, fill } from './util.js';
import * as fleet from './fleet.js';
import { members, channelOfVehicle, callOnChannel } from './channels.js';
import { VEHICLE_TYPES, serviceOf } from './data/stations.js';

const NUM = { un: 1, une: 1, premier: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
const ALIAS = [[/\bhelico(ptere)?\b|\bhelismur\b/, 'HELI'], [/\bpatrouille\b|\bpolice secours\b/, 'PS'], [/\bgendarme(s|rie)?\b/, 'GEND'], [/\bfourgon\b/, 'FPT'], [/\b(grande )?echelle\b/, 'EPA'], [/\bambulance\b/, 'VSAV'], [/\bchef de groupe\b/, 'VL']];
const ACTIVE = ['route', 'lieux', 'intervention', 'transport', 'hopital', 'attente', 'retour'];
const lastOn = {}; // canal -> { id, at } : dernière équipe entendue

// Équipe appelée au début du message : « VSAV 1 de CTA… », « F P T deux », « la patrouille… »
export function addressee(text, ch) {
  const t = norm(text).slice(0, 48);
  let best = null;
  const add = (type, i, num) => { if (/\b(envoie|envoies|envoyons|engage|demande|besoin|arrive|avec|un|une|des|deux)\b/.test(t.slice(0, i))) return; if (i <= 24 && (!best || i < best.i || (i === best.i && type.length > best.type.length))) best = { type, i, num }; };
  for (const type of Object.keys(VEHICLE_TYPES)) {
    const m = t.match(new RegExp(`\\b${type.toLowerCase().split('').join(' ?')} ?(\\d{1,2}|${Object.keys(NUM).join('|')})?\\b`));
    if (m) add(type, m.index, m[1] ? +(NUM[m[1]] || m[1]) : 0);
  }
  for (const [re, type] of ALIAS) { const m = t.match(re); if (m) { const n = t.slice(m.index + m[0].length).match(/^ (\d{1,2}|un|deux|trois|quatre|cinq)\b/); add(type, m.index, n ? +(NUM[n[1]] || n[1]) : 0); } }
  if (!best) return { called: false, unit: null };
  let pool = G.vehicles.filter((v) => v.type === best.type && v.status !== 'indispo' && (!best.num || +v.id.split(' ')[1] === best.num));
  const ville = (v) => norm(G.stations.find((s) => s.id === v.station)?.commune || '');
  const named = pool.filter((v) => ville(v) && t.includes(ville(v)));
  if (named.length) pool = named;
  const score = (v) => (lastOn[ch]?.id === v.id ? 8 : 0) + (ch > 1 && channelOfVehicle(v) === ch ? 4 : 0) + (v.callId ? 3 : 0) + (ACTIVE.includes(v.status) ? 2 : 0);
  pool.sort((a, b) => score(b) - score(a));
  return { called: true, unit: pool[0] || null };
}

const callOf = (v) => (v.callId ? G.calls.find((c) => c.id === v.callId) : null);
const pendingFor = (v) => { const c = callOf(v); const r = c && c.renforts.find((x) => !x.decision); return r ? { c, r } : null; };
const minutes = (v) => { const s = Math.max(0, (v.eta - Date.now()) / 1000); return s < 50 ? 'moins d\'une minute' : `environ ${Math.round(s / 60) || 1} minute${s >= 90 ? 's' : ''}`; };
const base = (v) => G.stations.find((s) => s.id === v.station);
function where(v) {
  const c = callOf(v), lieu = c?.location?.commune || 'l\'intervention';
  switch (v.status) {
    case 'attente': return 'encore au centre, on s\'équipe, départ imminent.';
    case 'route': return `en route vers ${lieu}${v.dest ? `, encore ${fmtDist(haversine(v.pos, v.dest))} à faire` : ''}.`;
    case 'lieux': case 'intervention': return `sur les lieux${c?.location?.voie ? `, ${c.location.voie}` : ''}${c?.location?.commune ? ` à ${c.location.commune}` : ''}.`;
    case 'transport': return 'en transport vers l\'hôpital.';
    case 'hopital': return 'à l\'hôpital, on confie la victime au service des urgences.';
    case 'retour': return 'sur la route du retour.';
    default: return `au centre${base(v)?.commune ? `, à ${base(v).commune}` : ''}, disponible.`;
  }
}

// Intentions (dans l'ordre : la première qui correspond gagne)
const has = (t, re) => re.test(t);
export function answer(v, text) {
  const t = norm(text), c = callOf(v), pend = pendingFor(v);
  if (pend && has(t, /\b(refus\w*|negatif|pas de renfort|impossible|pas possible|non)\b/)) { fleet.answerRenfort(pend.c, pend.r.id, false); return 'Reçu, on continue avec nos moyens.'; }
  if (pend && has(t, /\b(accord\w*|affirmatif|oui|d'accord|c'est bon|envoie\w*|envoy\w*|engage\w*|renfort \w*(part|route|arrive)\w*)\b/)) { const s = fleet.answerRenfort(pend.c, pend.r.id, true); return s?.length ? 'Bien reçu pour le renfort, merci.' : 'Reçu. On fait au mieux en attendant.'; }
  if (has(t, /\brepet\w*|pas compris|pas entendu|dernier message\b/)) { const m = [...G.radio].reverse().find((x) => x.from === v.id && !x.direct && !x.chat); return m ? `Je répète. ${m.text}` : 'Rien à répéter, tout va bien ici.'; }
  if (has(t, /\bdemi tour\b|\bannul\w*|\bplus besoin de vous\b/)) {
    if (['attente', 'route'].includes(v.status)) { fleet.cancelVehicle(v.id); return 'Reçu, engagement annulé, on fait demi-tour.'; }
    return v.callId ? 'On est déjà engagés sur place, on ne peut pas faire demi-tour.' : 'On n\'est engagés nulle part, on reste au centre.';
  }
  if (c?.flags.wrongPlace && !c.flags.foundPlace && has(t, /\b(ou|position|bilan|situation|statut|adresse)\b/)) return 'On ne trouve personne à cette adresse. Il nous faut l\'adresse exacte.';
  if (has(t, /\bcombien de temps|\bdelai|\barriv\w*|\bquand\b|\bminutes?\b/)) return v.status === 'route' && v.eta ? `Arrivée dans ${minutes(v)}.` : `${where(v).charAt(0).toUpperCase()}${where(v).slice(1)}`;
  if (has(t, /\bposition\b|\bou (etes|es|en|vous|tu|est)\b|\bvous etes ou\b|\bt'es ou\b/)) return `Nous sommes ${where(v)}`;
  if (has(t, /\bbilan\b|\bvictimes?\b|\bsituation\b|\bque se passe\b|\bca donne quoi\b|\bqu'est ce que vous voyez\b/)) {
    if (c?.bilanText) return `Bilan : ${c.bilanText}`;
    return ['lieux', 'intervention'].includes(v.status) ? 'Reconnaissance en cours, on vous passe le bilan dès que possible.' : `Pas encore de bilan : nous sommes ${where(v)}`;
  }
  if (has(t, /\brenfort\b|\bbesoin\b|\bmanque\b/)) { const miss = c ? Object.entries(fleet.missingMeans(c)) : []; return miss.length && c.onSceneAt ? `Oui, il nous faudrait ${miss.map(([k, n]) => `${n} ${k.replace('|', ' ou ')}`).join(', ')}.` : 'Négatif, pas besoin de renfort pour l\'instant.'; }
  if (has(t, /\bessai\b|\brecevez\b|\brecois\b|\bm'entend\w*|\bcinq sur cinq|\b5 sur 5/)) return pick(['Je vous reçois cinq sur cinq.', 'Fort et clair, cinq sur cinq.', 'Reçu cinq sur cinq, et vous ?']);
  if (has(t, /\bstatut\b|\bdisponible|\bdispo\b|\ba l'ecoute\b/)) return v.status === 'dispo' ? 'Disponible au centre, à l\'écoute.' : `Pas disponible : nous sommes ${where(v)}`;
  if (has(t, /\bcombien (vous etes|etes vous|d'hommes|de personnes)|\bequipage\b|\bqui est (avec|a bord)/)) return `Nous sommes ${v.crew.length} à bord : ${v.crew.join(', ')}.`;
  if (has(t, /\bprudent|\battention\b|\bdoucement\b/)) return 'Reçu, on fait attention, merci.';
  if (has(t, /\bbravo|\bbon travail|\bbien joue|\bfelicitation/)) return pick(['Merci, ça fait plaisir. On transmet à l\'équipage.', 'Merci CTA, beau travail d\'équipe.']);
  if (has(t, /\bca va\b|\bcomment allez|\bla forme\b|\bquoi de neuf/)) return pick(['Tout va bien ici, et de votre côté ?', 'La forme. On attend le café.', 'Ça va, garde calme pour l\'instant.']);
  if (has(t, /\bbonjour|\bbonsoir|\bsalut|\bbonne garde/)) return pick(['Bonjour CTA, à l\'écoute.', 'Bonjour, bonne garde à vous.', 'Salut CTA, on vous écoute.']);
  if (has(t, /\bbonne nuit|\bau revoir|\ba plus tard|\ba tout a l'heure/)) return 'À bientôt CTA, on reste à l\'écoute.';
  if (/^(ok |oui |c'est )?(bien )?(recu|entendu|compris|note|merci|termine|ok|parfait)( (merci|termine|cta|bien recu))*$/.test(t.replace(/^.*?\b(?=bien recu|recu\b)/, ''))) return ''; // simple accusé de réception
  if (has(t, /\bmerci\b/)) return pick(['À votre service.', 'De rien, terminé.']);
  if (/\?/.test(text) || has(t, /^(est ce|qui|que|quoi|quel|comment|pourquoi|combien)\b/)) return pick(['Négatif, rien de particulier à signaler. On vous tient au courant.', 'On vérifie et on vous rappelle.', 'Je n\'ai pas l\'information, je vous recontacte.']);
  return pick(['Bien reçu.', 'Reçu, c\'est noté.', 'Bien reçu, terminé.', 'Reçu CTA.']);
}

let silentUntil = 0;
// L'opérateur parle sur un canal (depuis l'ordinateur ou le téléphone)
export function operatorRadio(text, ch = 1, { src = 'pc' } = {}) {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!text) return null;
  ch = Math.max(1, Math.min(8, Math.round(+ch) || 1));
  const t = norm(text);
  const { called, unit } = addressee(text, ch);
  const all = !called && has(t, /\b(a tous|a toutes|tout le monde|toutes les (unites|equipes)|appel general|qui est (a l'ecoute|la|sur))\b/);
  const msg = fleet.radio(`Centre ${G.poste}`, text, callOnChannel(ch), 'cta', { ch, mine: true, src });
  if (has(t, /\bsilence radio\b/)) silentUntil = Date.now() + 180000;
  const here = members(ch);
  let units = [];
  if (unit) units = [unit];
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
    const rep = all ? (i ? pick(['À l\'écoute également.', 'Présent, bien reçu.', 'Reçu aussi.']) : pick(['Bien reçu, à l\'écoute.', 'Présent, on vous écoute.'])) : answer(v, text);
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
  let at = 0;
  for (const [v, text] of TALKS[i](a, b)) { setTimeout(() => { if (Date.now() > silentUntil && !G.paused) fleet.radio(v.id, text, null, 'causerie', { ch: 1, chat: true }); }, at); at += 3200 + text.length * 45; }
  return true;
}
export function chatterTick(now = Date.now()) {
  if (!chatter.enabled || !G.mode || G.paused || now < silentUntil) { chatter.next = Math.max(chatter.next, now + 15000); return; }
  if (!chatter.next) chatter.next = now + rand(20000, 40000);
  if (now < chatter.next) return;
  if (G.radio.length && now - G.radio[G.radio.length - 1].t < 8000) { chatter.next = now + 5000; return; } // jamais par-dessus un vrai message
  chatter.next = now + rand(45000, 95000);
  runChatter();
}
