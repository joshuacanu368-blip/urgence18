// Compréhension de la radio : ce que veut l'opérateur (question, ordre, information) et ce que l'équipe répond.
// 1. on corrige les sigles mal entendus par le micro ; 2. on enlève l'appel (« VSAV 1 de CTA ») ;
// 3. sujets connus (position, bilan, délai, feu, victimes, renfort…) avec la VRAIE situation du jeu ;
// 4. sinon l'équipe répète l'ordre ou l'information reçue (« Reçu, on va fermer la route ») au lieu d'un simple « bien reçu ».
import { G, engage, confirmLocation } from './game.js';
import { extractAddress, searchAddress, randomAddress } from './location.js';
import { bus, norm, pick, haversine, fmtDist } from './util.js';
import * as fleet from './fleet.js';
import { channelOfVehicle } from './channels.js';
import { VEHICLE_TYPES, HOSPITALS, STATUS, serviceOf, posteServices } from './data/stations.js';

const has = (t, re) => re.test(t);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const callOf = (v) => (v.callId ? G.calls.find((c) => c.id === v.callId) : null);
export const pendingFor = (v) => { const c = callOf(v); const r = c && c.renforts.find((x) => !x.decision); return r ? { c, r } : null; };
export const base = (v) => G.stations.find((s) => s.id === v.station);

// ---------- Sigles mal entendus ----------
const FIXES = [
  [/(^|[\s,])(?:v[ée]?[\s.-]?[èe]?s{1,2}e?[\s.-]?a[\s.-]?v[ée]?|vsab|v[ée]ssa ?v[ée]?|v[ée]sav)(?=[\s,.!?]|$)/gi, '$1VSAV'],
  [/(^|[\s,])(?:[èe]?f+e?[\s.-]?p[ée]?[\s.-]?t[ée]?|effet p[ée]t[ée]|fbt)(?=[\s,.!?]|$)/gi, '$1FPT'],
  [/(^|[\s,])(?:v[ée]?[\s.-]?[èe]?s{1,2}e?[\s.-]?[èe]?r{1,2}e?)(?=[\s,.!?]|$)/gi, '$1VSR'],
  [/(^|[\s,])(?:c[ée]?[\s.-]c[ée]?[\s.-]?[èe]?f+e?|cc f)(?=[\s,.!?]|$)/gi, '$1CCF'],
  [/(^|[\s,])(?:e[\s.-]p[ée]?[\s.-]?a|ep a)(?=[\s,.!?]|$)/gi, '$1EPA'],
  [/(^|[\s,])(?:s'?mur|smure|smurf)(?=[\s,.!?]|$)/gi, '$1SMUR'],
  [/(^|[\s,])(?:c[ée]?[\s.-]t[ée]?[\s.-]?a|ct a|c[ée]t[ée]a)(?=[\s,.!?]|$)/gi, '$1CTA'],
];
export const fixRadio = (s) => FIXES.reduce((t, [re, to]) => t.replace(re, to), String(s || '')).replace(/\s+/g, ' ').trim();

// ---------- Engins cités ----------
export const NUM = { un: 1, une: 1, premier: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
export const ALIAS = [[/\bhelico(ptere)?\b|\bhelismur\b/, 'HELI'], [/\bpatrouille\b|\bpolice secours\b/, 'PS'], [/\bgendarme(s|rie)?\b/, 'GEND'], [/\bfourgon\b/, 'FPT'], [/\b(grande )?echelle\b/, 'EPA'], [/\bambulance\b/, 'VSAV'], [/\bchef de groupe\b/, 'VL']];
const NOM = { HELI: 'l\'hélicoptère', EPA: 'l\'échelle', SMUR: 'le SMUR', PS: 'la patrouille', GEND: 'les gendarmes', AMBU: 'l\'ambulance', BAC: 'la BAC', VL: 'le chef de groupe' };
const nomType = (k) => NOM[k] || `le ${k}`;
function mentioned(t) {
  for (const type of Object.keys(VEHICLE_TYPES)) {
    const m = t.match(new RegExp(`\\b(?:(\\d|${Object.keys(NUM).join('|')}) )?${type.toLowerCase()}\\b`));
    if (m) return { type, n: Math.min(3, +(NUM[m[1]] || m[1] || 1)) };
  }
  for (const [re, type] of ALIAS) if (re.test(t)) return { type, n: 1 };
  if (/\bsamu\b|\bmedecin\b/.test(t)) return { type: 'SMUR', n: 1 };
  if (/\bpolice\b/.test(t)) return { type: 'PS', n: 1 };
  return null;
}

// ---------- Où en est l'équipe ? ----------
const minutesTo = (at) => { const s = Math.max(0, (at - Date.now()) / 1000); return s < 50 ? 'moins d\'une minute' : `environ ${Math.round(s / 60) || 1} minute${s >= 90 ? 's' : ''}`; };
const onScene = (v) => ['lieux', 'intervention'].includes(v.status);
const going = (v) => ['attente', 'route'].includes(v.status);
export function where(v) {
  const c = callOf(v), lieu = c?.location?.commune || v.free?.commune || 'l\'intervention';
  switch (v.status) {
    case 'attente': return 'encore au centre, on s\'équipe, départ imminent.';
    case 'route': return `en route vers ${lieu}${v.dest ? `, encore ${fmtDist(haversine(v.pos, v.dest))} à faire` : ''}.`;
    case 'lieux': case 'intervention': return `sur les lieux${c?.location?.voie ? `, ${c.location.voie}` : ''}${c?.location?.commune ? ` à ${c.location.commune}` : v.free ? `, ${v.free.label || v.free.commune}` : ''}.`;
    case 'transport': return 'en transport vers l\'hôpital.';
    case 'hopital': return 'à l\'hôpital, on confie la victime au service des urgences.';
    case 'retour': return 'sur la route du retour.';
    default: return `au centre${base(v)?.commune ? `, à ${base(v).commune}` : ''}, disponible.`;
  }
}
const motifOf = (c) => c?.ticket?.motif || c?.tpl?.motif || 'intervention';
const sceneDone = (c) => (c?.onSceneAt && c.sceneEndAt ? (Date.now() - c.onSceneAt) / Math.max(1, c.sceneEndAt - c.onSceneAt) : 0);
const notThere = (v) => (going(v) ? `On n'est pas encore sur place : ${where(v)}` : `On n'est pas en intervention : nous sommes ${where(v)}`);
function bilanOf(v, c) {
  if (c?.bilanText && !going(v)) return `Bilan : ${c.bilanText}`;
  return onScene(v) ? 'Reconnaissance en cours, on vous passe le bilan dès que possible.' : `Pas encore de bilan : nous sommes ${where(v)}`;
}

// ---------- Question précise sur la victime : on répond juste à ce qui est demandé ----------
// On cherche dans le bilan de l'équipe le morceau qui répond (âge, conscience, douleur…) ; sinon une réponse nette.
const TOPICS = [
  { q: /\b(age|quel age|ans)\b/, c: /\d+ ans|enfant|bebe|nourrisson|agee|adolescent|jeune|parturiente/, no: (c) => (c.v?.age ? `La victime a ${c.v.age} ans.` : 'Adulte, on n\'a pas encore son âge exact.') },
  { q: /\bhomme ou (une )?femme\b|\bsexe\b|\bun homme\b|\bune femme\b/, c: /\b(homme|femme|enfant|fille|garcon|parturiente|mere|bebe)\b/, no: () => 'On vous précise ça avec le bilan complet.' },
  { q: /\bconscien\w*|\breveill\w*|\brepond\w*\b|\bparle\b/, c: /conscien|reveil|pls|coma|confus/, no: () => 'Oui, la victime est consciente et nous parle.' },
  { q: /\brespir\w*|\bsouffl\w*/, c: /respir|ventil|acr|arret|asthme|rcp|detresse/, no: () => 'Oui, la victime respire normalement.' },
  { q: /\b(incarcer\w*|coince\w*|bloque\w*|desincarc\w*)\b/, c: /incarc|desincar|coince/, no: () => 'Négatif, personne n\'est incarcéré.' },
  { q: /\b(bless\w*|fracture\w*|saign\w*|plaie\w*|hemorrag\w*|casse\w*)\b/, c: /bless|fractur|saign|plaie|hemorr|trauma|brul|fracas/, no: () => 'Pas de blessure visible pour l\'instant.' },
  { q: /\b(mal|douleur\w*|souffre\w*|plaint)\b/, c: /douleur|mal |fractur|plaie|trauma|brul|crise|colique/, no: () => 'Pas de douleur particulière signalée.' },
  { q: /\b(tension|constantes|saturation|pouls|glycemie|temperature|frequence)\b/, c: /tension|satur|pouls|glyc|\d+\/\d+|temperat|hypo|hyper|fievre/, no: () => 'Constantes en cours, rien d\'alarmant pour l\'instant. On vous les passe avec le bilan.' },
  { q: /\b(antecedent\w*|traitement\w*|medicament\w*|malade)\b/, c: /anticoag|traitement|anteced|diabet|sous \w+|epilep|cardiaque/, no: () => 'Pas d\'antécédent connu pour l\'instant, on se renseigne auprès de l\'entourage.' },
  { q: /\b(ecg|electro\w*|medecin|medicalis\w*|smur|samu)\b/, c: /ecg|smur|medic|samu|avis/, no: () => 'Pas de médecin sur place pour l\'instant. On vous dit si on en a besoin.' },
  { q: /\b(famille|proches?|entourage|temoins?|parents?)\b/, c: /proche|famille|accompagn|entourage|parent|temoin|mere/, no: () => 'Pas de famille sur place, seulement la victime.' },
  { q: /\bcombien de (victimes|blesses|personnes|morts|impliques)\b|\bnombre de (victimes|blesses)\b|\bd'autres victimes\b|\bautres? blesses?\b/, c: /\d+ victime|victime\(s\)|victimes|aucune autre|seul|une victime|\d+ blesse/, no: (c) => { const n = c.v?.victimes ?? c.v?.nb; return n ? `${n} victime${n > 1 ? 's' : ''}.` : 'Une seule victime.'; } },
  { q: /\b(transport\w*|evacu\w*|hopital|urgences|maternite)\b/, c: /transport|evacu|hopital|maternite|laisse sur place/, no: null },
  { q: /\b(feu|flammes?|fumee|eteint|propag\w*)\b/, c: /feu|flamm|fumee|etein|propag|foyer|deblai/, no: null },
];
function detail(t, c) {
  if (!c?.bilanText) return '';
  const parts = c.bilanText.split(/(?<=[.;,])\s+/).map((s) => s.replace(/[.;,]+$/, '').trim()).filter(Boolean);
  const got = [];
  for (const tp of TOPICS) {
    if (!tp.q.test(t)) continue;
    const hit = parts.filter((p) => tp.c.test(norm(p)));
    if (hit.length) { for (const h of hit) if (!got.includes(h)) got.push(h); }
    else if (tp.no) { if (c.flags?.arret && /conscien|respir/.test(tp.q.source)) got.push('Négatif, la victime est en arrêt cardiaque, massage en cours'); else got.push(tp.no(c).replace(/\.$/, '')); }
    if (got.length >= 2) break;
  }
  return got.length ? `${got.map(cap).join('. ')}.` : '';
}

// ---------- Question, ordre ou information ? ----------
const QUESTION = /^vous (avez|voyez|savez|connaissez|entendez|pensez)\b|^(est ce|qui|que|quoi|quel(le)?s?|comment|pourquoi|combien|avez|etes|y a t il|ca )\b|\b(est ce qu\w*|qu'est ce|c'est quoi|combien|comment|pourquoi|quel(le)?s?|quand est ce|a quelle heure|d'ou|ou (etes|es|en|est|sont|vous|se))\b|\bou (vous )?etes\b|\b(avez|etes|voyez|recevez|entendez|savez|pensez|allez|venez|arrivez|rentrez|partez|aurez|serez|restez) vous\b|\b(a|est|va|reste|sont|ont|respire|parle|arrive|saigne) (t )?(il|elle|ils|elles|on)\b|\bquand$|\bou$|\bou non$/;
const isQuestion = (raw, t) => (/\?/.test(raw) || has(t, QUESTION)) && !/^(quand|des que|si) vous\b/.test(t);

const INF = { faites: 'faire', dites: 'dire', allez: 'aller', venez: 'venir', revenez: 'revenir', prevenez: 'prévenir', tenez: 'tenir', maintenez: 'maintenir', prenez: 'prendre', reprenez: 'reprendre', mettez: 'mettre', transmettez: 'transmettre', attendez: 'attendre', descendez: 'descendre', rendez: 'rendre', repondez: 'répondre', sortez: 'sortir', partez: 'partir', repartez: 'repartir', ouvrez: 'ouvrir', couvrez: 'couvrir', suivez: 'suivre', eteignez: 'éteindre', rejoignez: 'rejoindre', conduisez: 'conduire', reduisez: 'réduire', soyez: 'être', ayez: 'avoir', voyez: 'voir', courez: 'courir', servez: 'servir', defendez: 'défendre', etendez: 'étendre', entendez: 'entendre', interrompez: 'interrompre', battez: 'battre', recevez: 'recevoir', envoyez: 'envoyer', evacuez: 'évacuer', dormez: 'dormir', buvez: 'boire', ecrivez: 'écrire', lisez: 'lire', connaissez: 'connaître' };
const NOTVERB = /^(pouvez|devez|voulez|savez|pourriez|avez|assez|chez|nez|rez|vous|etes|toutes|dites donc)$/;
function toInf(w) {
  const n = norm(w);
  if (NOTVERB.test(n)) return null;
  if (INF[n]) return INF[n];
  if (/issez$/.test(n) && !/^(laissez|baissez|poussez|repassez|passez|cassez|ramassez|glissez|dressez|adressez|hissez|vissez|tissez)$/.test(n)) return w.toLowerCase().replace(/issez$/, 'ir');
  if (/ez$/.test(n) && n.length > 4) return w.toLowerCase().replace(/ez$/, 'er');
  return null;
}
const OWN = { vous: 'nous', votre: 'notre', vos: 'nos', moi: 'vous', me: 'vous', mon: 'votre', ma: 'votre', mes: 'vos' };
const swap = (s) => s.replace(/(^|[\s'])(vous|votre|vos|moi|me|mon|ma|mes)(?=[\s,.!]|$)/gi, (m, a, w) => a + OWN[w.toLowerCase()]);
const VOWEL = /^[aeiouyhéèêàâîô]/i;
const elide = (p, inf) => (VOWEL.test(inf) && /^(le|la|me|se)$/.test(p) ? `${p[0]}'${inf}` : `${p} ${inf}`);
// « Fermez la route et prenez votre temps » -> « fermer la route et prendre notre temps » ; null si ce n'est pas un ordre
export function orderToInf(raw) {
  let s = String(raw).replace(/[.!?]+\s*$/, '').replace(/,?\s*(s'il (vous|te) pla[iî]t|merci|termin[ée])\s*$/i, '').trim();
  s = s.replace(/^((alors|bon|donc|et|ok|oui|ensuite|maintenant|puis|d'accord|allô|bonjour|non|attention|stop|vite)\b[\s,:]*)+/i, '');
  const tail = (r) => swap(r).replace(/(^|\s)(et|puis|ensuite|,)\s+(?:(?:vous|puis|ensuite)\s+)?([\wéèêàâîôûç]+ez|faites|dites)\b(?:[\s-](vous|moi)\b)?/gi, (m, a, l, w) => { const i = toInf(w); return i ? `${a}${l} ${i}` : m; }).trim();
  let m = s.match(/^(?:surtout[\s,]+)?(?:ne\s+|n')(?:(vous|le|la|les|y)\s+)?([\wéèêàâîôûç]+)\s+(pas|plus|rien|jamais|surtout pas)\b\s*(.*)$/i);
  if (m) { const i = toInf(m[2]); if (i) return { neg: true, text: `ne ${m[3]} ${m[1] ? elide(OWN[m[1]] || m[1], i) : i} ${tail(m[4])}`.trim() }; }
  m = s.match(/^([\wéèêàâîôûç]+)(?:[\s-](vous|moi|nous)|-(le|la|les|lui|leur|y|en))?(?:-(moi|nous|lui|leur|y|en))?(?=[\s,]|$)\s*(.*)$/i);
  if (m) {
    const i = toInf(m[1]);
    if (i) { const p = m[2] ? (m[2].toLowerCase() === 'nous' ? 'vous' : OWN[m[2].toLowerCase()]) : m[3]?.toLowerCase(); return { text: `${p ? elide(p === 'nous' ? 'se' : p, i) : i} ${tail(m[5])}`.trim() }; }
  }
  m = s.match(/^(?:est-ce que\s+)?(?:vous (?:pouvez|devez|pourriez|allez)|pouvez[- ]vous|pourriez[- ]vous|il (?:faut|faudrait|va falloir)|faut|faudrait|merci de|merci d'|veuillez|essayez de|essayez d'|je vous demande de|je vous demande d')\s*(?:absolument |vite |aussi |bien |juste )?((?:(?:me|m'|nous|vous|le|la|les|l'|y|lui|leur)\s*)?[\wéèêàâîôûç]+(?:er|ir|re|oir))\b\s*(.*)$/i);
  if (m) return { text: `${swap(m[1])} ${tail(m[2])}`.trim() };
  return null;
}
const quote = (raw) => { const s = raw.replace(/[.!?\s]+$/, '').replace(/^[\s,.:;-]+/, ''); return s.length > 110 ? `${s.slice(0, s.lastIndexOf(' ', 110))}…` : s; };

// Enlève l'appel du début : « VSAV 1 de CTA, bonjour, … » (end = fin de l'appel dans le texte normalisé)
export function stripCall(raw, end = 0) {
  let s = raw;
  if (end) { const rest = norm(raw).length - end, w = raw.split(' '); let k = 0; while (k < w.length && norm(w.slice(k).join(' ')).length > rest) k++; s = w.slice(k).join(' '); }
  const ville = G.stations.map((x) => x.commune).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pre = new RegExp(`^[\\s,.:;-]*(?:(?:(?:de|du|d'|pour|par|ici|l'|le|la|au|à|c'est)\\s*)*(?:CTA|CODIS|centre(?: 112| 18| 17| 15)?|central|112|18|17|15${ville ? `|${ville}` : ''})(?=[\\s,.:;!?]|$)|(?:allô|bonjour|bonsoir|à tous|à toutes les équipes|à tout le monde)(?=[\\s,.:;!?]+\\S))[\\s,.:;-]*`, 'i');
  for (let i = 0; i < 4; i++) { const n = s.replace(pre, ''); if (n === s || !n.trim()) break; s = n; }
  return s.replace(/^[\s,.:;-]+/, '').trim() || raw;
}

// Intervention pour laquelle on fait partir une équipe disponible : celle affichée, sinon la dernière localisée
export const openCall = () => { const ok = (c) => c && !c.closedAt && c.phase !== 'terminée'; const a = G.calls.find((c) => c.id === G.activeId); return ok(a) ? a : [...G.calls].reverse().find((c) => ok(c) && c.location) || [...G.calls].reverse().find(ok) || null; };

// ---------- Départ demandé à la voix : l'équipe part tout de suite ----------
export const GO = /\b(partez|decalez|foncez|decollez|demarrez|intervenez|engagez vous|allez y|en route)\b|^(depart|go|direction)\b|\b(pouvez|pourriez|faut|devez|allez)( vous)? (y aller|partir|decaler|demarrer|intervenir)\b|\b(je|on) vous (engage|envoie|declenche)\b|\bvous (partez|etes engages?|decalez)\b|^(rendez vous|allez) (tout de suite |vite |directement )?(a|au|aux|sur|chez|dans|rue|avenue|route|place|chemin)\b/;
const GO_PRE = /\b(depart|engage\w*|partir|partez|envoie\w*|envoy\w*|declenche\w*)\b/; // « Départ VSAV 1… », « j'engage le FPT 1 »
const waiting = new Map(); // appel sans adresse -> équipes prêtes, qui partent dès que l'adresse est validée
bus.on('call:location', (c) => { const ids = waiting.get(c.id); if (!ids) return; waiting.delete(c.id); engage(c, [...ids], { now: true }); });
const tidy = (r, q) => ({ ...r, label: r.label || q });
function dispatch(v, raw) {
  const o = openCall(), ex = extractAddress([raw]);
  const m = raw.match(/\b(?:allez|rendez[- ]vous|direction)\s+(?:tout de suite\s+|vite\s+|directement\s+)?(?:(?:à|a|au|aux|sur|chez|vers)\s+)?(?:la |le |l'|les )?(.{3,60})/i), lieu = m && norm(m[1]);
  // « allez à la gare » alors qu'une autre intervention est ouverte : on va bien à la gare
  const ailleurs = lieu && !/^(y|lieux?|place|intervention|adresse|victime|feu|appel|voir|aider)\b/.test(lieu) && (!o?.location || ![o.location.commune, o.location.voie].some((x) => x && (lieu.includes(norm(x)) || norm(x).includes(lieu))));
  const pour = o ? motifOf(o).toLowerCase() : '';
  if (o?.location && !ailleurs) {
    if (!engage(o, [v.id], { now: true })) return 'On ne peut pas partir pour le moment.';
    return `Reçu, on part tout de suite pour ${pour}${o.location.commune ? `, à ${o.location.commune}` : ''}.`;
  }
  if (o && !ailleurs) { // appel pas encore localisé : adresse dite à la radio, ou notée dans la fiche
    const heard = ex.voie ? ex : extractAddress((o.transcript || []).filter((m) => m.who === 'caller').map((m) => m.text));
    const query = ex.voie ? ex.query : o.ticket?.adresse ? [o.ticket.adresse, o.ticket.cp, o.ticket.commune].filter(Boolean).join(' ') : heard.voie && heard.commune ? heard.query : '';
    waiting.set(o.id, (waiting.get(o.id) || new Set()).add(v.id));
    if (!query) return `Reçu, on est dans le véhicule, moteur tournant. Donnez-nous l'adresse et on part.`;
    searchAddress(query).then((r) => { const a = r.results?.[0]; if (!a) throw 0; if (!o.location) confirmLocation(o, tidy(a, query)); })
      .catch(() => fleet.radio(v.id, `On ne trouve pas l'adresse « ${query} ». Validez-la sur la carte et on part.`, o, 'recu', { direct: true }));
    return `Reçu, on part tout de suite : ${query}.`;
  }
  const said = ex.voie || ex.commune ? ex.query : ailleurs ? `${m[1].replace(/[.!?,].*$/, '')}, ${base(v)?.commune || ''}` : '';
  const find = said ? searchAddress(said).then((r) => r.results?.[0]) : randomAddress(base(v)?.commune ? { commune: base(v).commune } : {});
  find.then((a) => { if (!a) throw 0; setTimeout(() => fleet.sendTo(v, tidy(a, said)), 1600); }) // juste après sa réponse
    .catch(() => { const s = base(v); if (s) fleet.sendTo(v, { lat: s.lat + 0.012, lon: s.lon + 0.012, commune: s.commune, label: s.commune }); });
  return said ? `Reçu, on part tout de suite : ${said}.` : 'Reçu, on part en patrouille dans le secteur. Donnez-nous une adresse si besoin.';
}

// ---------- Réponse de l'équipe ----------
// opts.all : message à tous (l'équipe répond, mais personne ne part ou ne fait demi-tour)
export function answer(v, text, { end = 0, all = false } = {}) {
  if (!end) { const m = norm(fixRadio(text)).match(new RegExp(`^${v.type.toLowerCase()}( \\d+)?\\b`)); if (m) end = m[0].length; }
  const raw = stripCall(fixRadio(text), end), t = norm(raw), c = callOf(v), pend = !all && pendingFor(v);
  const q = isQuestion(raw, t), ord = orderToInf(raw), neg = has(t, /\b(ne|n'\w+|pas|plus)\b/), scene = onScene(v);
  const pre = end ? norm(text).slice(0, end) : '', act = !q || /^(pouvez|pourriez) vous\b/.test(t); // « pouvez-vous partir ? » est un ordre
  const ask = q || has(t, /^(?!faites (tres |bien )?attention)(donnez|dites|passez|faites|precisez|confirmez|communiquez|transmettez|rappelez|indiquez)( moi| nous)?\b/);

  // Demande de renfort en attente : accordée ou refusée à la voix
  if (pend && !q && has(t, /\b(refus\w*|negatif|pas de renfort|impossible|pas possible|non)\b/)) { fleet.answerRenfort(pend.c, pend.r.id, false); return 'Reçu, on continue avec nos moyens.'; }
  if (pend && !q && !neg && has(t, /\b(accord\w*|affirmatif|oui|d'accord|c'est bon|envoie\w*|envoy\w*|engage\w*|renfort \w*( \w+)?(part|route|arrive)\w*)\b/)) { const s = fleet.answerRenfort(pend.c, pend.r.id, true); return s?.length ? 'Bien reçu pour le renfort, merci.' : 'Reçu. On fait au mieux en attendant.'; }

  if (has(t, /^(vous pouvez |pouvez vous |merci de )?repet(e|er|ez)\b|pas (bien )?compris|pas (bien )?entendu|dernier message\b/)) { const m = [...G.radio].reverse().find((x) => x.from === v.id && !x.chat); return m ? `Je répète. ${m.text.replace(/^Je répète\. /, '')}` : 'Rien à répéter, tout va bien ici.'; }
  if (has(t, /\bsilence radio\b/)) return 'Reçu, silence radio.';
  if (has(t, /\b(essai|m'entend\w*|m'avez|cinq sur cinq|5 sur 5|recois|(me|vous) recev\w*|recevez (vous|moi))\b/)) return pick(['Je vous reçois cinq sur cinq.', 'Fort et clair, cinq sur cinq.', 'Reçu cinq sur cinq, et vous ?']);

  // Ordres qui agissent vraiment dans le jeu
  if (act && has(t, /\bdemi tour\b|\bannul\w*|\bplus besoin de vous\b|\b(rentrez|rentrer|revenez|retournez|retour) ?(au|a la|a|chez)? ?(centre|caserne|base|maison|vous)?\b|\bpouvez disposer\b/) && !neg | has(t, /\bplus besoin de vous\b/)) {
    if (all) return 'Reçu, on rentre dès qu\'on est libérés.';
    if (going(v) || (scene && v.free)) { fleet.cancelVehicle(v.id); return 'Reçu, engagement annulé, on fait demi-tour.'; }
    if (scene) return 'On est déjà engagés sur place, on ne peut pas partir maintenant. On rentre dès que c\'est terminé.';
    if (v.status === 'dispo') return 'On est déjà au centre, disponibles.';
    return `Reçu, on rentre au plus vite. Nous sommes ${where(v)}`;
  }
  const ment = mentioned(t);
  if (!q && !neg && ment && !has(pre, GO_PRE) && has(t, /\b(je|j'|on|nous)\s?(vous |t')?(envoie|envoies|envoyons|engage|engageons|fais partir|mets|declenche|rajoute|ajoute)\b/)) {
    const n = nomType(ment.type);
    if (!posteServices(G.poste).includes(serviceOf(ment.type))) return `Reçu pour ${n}. Il faut prévenir leur centre pour les faire partir.`;
    if (!c?.location || all || v.status === 'retour') return `Reçu pour ${n}, mais nous n'avons pas d'intervention en cours.`;
    const pool = fleet.nearestAvailable(ment.type, [c.location.lat, c.location.lon]).filter((x) => x.v.id !== v.id).slice(0, ment.n);
    if (!pool.length) return `Reçu, mais ${n} n'est pas disponible dans le secteur. On fait sans.`;
    engage(c, pool.map((x) => x.v.id), { now: true });
    return `Reçu, ${pool.map((x) => x.v.id).join(' et ')} en renfort. On vous dira quand on les a en visuel.`;
  }
  if (neg && !q && has(t, /\b(partez|bougez|decalez) (pas|plus)\b/)) return 'Reçu, on ne bouge pas.';
  if (act && !neg && (has(t, GO) || has(pre, GO_PRE))) {
    if (all) return 'Reçu, on se tient prêts à partir.';
    if (v.status === 'retour') fleet.freeUp(v);
    if (['dispo', 'selection'].includes(v.status)) return dispatch(v, raw);
    if (v.status === 'attente') { fleet.departNow(v); return 'Reçu, on part à l\'instant.'; }
    if (v.status === 'route') return `On est déjà partis : ${where(v)}`;
    return scene ? `On est déjà ${where(v)}` : `Impossible tout de suite, nous sommes ${where(v)}`;
  }
  // « Le SMUR arrive dans cinq minutes », ou « il arrive quand, le SMUR ? »
  if (ment && ment.type !== v.type && has(t, /\b(arriv\w*|en route|parti\w*|decoll\w*|sera la|rejoin\w*|quand|ou (est|en)|sur place|sur les lieux|avec vous|(est|sont) la)\b/)) {
    const o = c && c.engaged.map(fleet.vehicle).find((x) => x?.type === ment.type && x.id !== v.id);
    if (q) return !o ? `${cap(nomType(ment.type))} n'est pas engagé avec nous, à notre connaissance.` : onScene(o) ? `${cap(nomType(ment.type))} est avec nous, sur les lieux.` : o.eta && o.status === 'route' ? `${cap(nomType(ment.type))} n'est pas encore là. Arrivée prévue dans ${minutesTo(o.eta)}.` : `On n'a pas encore ${nomType(ment.type)} en visuel.`;
    if (!ord) return `Reçu, on attend ${nomType(ment.type)}${scene ? ' sur place' : ''}.`;
  }

  // Questions sur la situation
  if (c?.flags.wrongPlace && !c.flags.foundPlace && (ask || has(t, /\b(position|bilan|situation|statut|adresse)\b/))) return 'On ne trouve personne à cette adresse. Il nous faut l\'adresse exacte.';
  if (has(t, /\bposition\b(?! (laterale|d'attente|assise|allongee))|\bou (etes|es|est ce que vous|vous)\b|\bvous etes ou\b|\bt'es ou\b/) && (ask || !ord)) return `Nous sommes ${where(v)}`;
  if (ask && has(t, /\b(kilometres?|bornes|distance|loin)\b/)) return v.status === 'route' && v.dest ? `Encore ${fmtDist(haversine(v.pos, v.dest))} à faire.` : `Nous sommes ${where(v)}`;
  if (ask && scene && has(t, /\b(fini|finir|termine\w*|en avez (vous )?pour|encore (pour )?longtemps|combien de temps|duree|liberes?|partez|repartez|quittez)\b/)) return c?.sceneEndAt ? `On en a encore pour ${minutesTo(c.sceneEndAt)}.` : 'On vient d\'arriver, on ne sait pas encore.';
  if ((q && has(t, /\bcombien de temps\b|\barriv\w*|\bquand\b|\bminutes?\b|\bheure\b/)) || (ask && has(t, /\bdelai|\bheure d'arrivee\b/))) return v.status === 'route' && v.eta ? `Arrivée dans ${minutesTo(v.eta)}.` : cap(where(v));
  if (ask && has(t, /\b(feu|incendie|flammes?|fumee|foyer|propagation|brule)\b/)) {
    if (!scene) return notThere(v);
    if (c?.tpl?.domaine !== 'Incendie' && !/feu|incendie/i.test(motifOf(c))) return `Pas de feu ici, nous sommes là pour ${motifOf(c).toLowerCase()}.`;
    const d = sceneDone(c); return d < 0.35 ? 'Négatif, le feu est encore actif. Lances en action.' : d < 0.75 ? 'Feu circonscrit, il ne se propage plus. On continue l\'extinction.' : 'Feu éteint. Déblai et surveillance en cours.';
  }
  // question précise sur la victime : la réponse à la question, pas tout le bilan
  if (q && scene && !has(t, /\bbilan\b|\bsituation\b|\ba bord\b|\bequipage\b|\bvous etes combien\b/)) { const d = detail(t, c); if (d) return d; }
  if (ask && has(t, /\b(conscient\w*|inconscient\w*|respir\w*|pouls|coeur|arret cardiaque|parle)\b/)) {
    if (!scene) return notThere(v);
    if (c?.flags.arret) return 'Négatif, la victime est en arrêt cardiaque. Massage et défibrillateur en cours.';
    return c?.bilanText ? bilanOf(v, c) : 'On est en train de l\'examiner, on vous le confirme dans un instant.';
  }
  if (has(t, /\bbilan\b|\bsituation\b|\bcompte rendu\b|\bca donne quoi\b|\bqu'est ce que vous voyez\b|\bvous voyez quoi\b|\b(que|ce qui|qu'est ce qui) se passe\b|\bou en etes\b/) && (ask || !ord)) return bilanOf(v, c);
  if (ask && has(t, /\b(victimes?|bless\w*|morts?|decede\w*|personnes?|gens|monde)\b/) && !has(t, /\ba bord\b|\bequipage\b|\bvous etes\b|\betes vous\b/)) return bilanOf(v, c);
  if (ask && has(t, /\bhopital\b|\bou (vous )?transport\w*|\burgences\b/)) {
    const h = HOSPITALS.length && HOSPITALS.map((x) => ({ x, d: haversine(v.pos, [x.lat, x.lon]) })).sort((a, b) => a.d - b.d)[0].x.nom.replace(' (fictif)', '');
    return ['transport', 'hopital'].includes(v.status) ? `Nous sommes ${where(v)}` : h ? `L'hôpital le plus proche est ${h}.` : 'On vous confirme la destination dès que possible.';
  }
  if (ask && has(t, /\b(motif|intervention|mission|affaire|pourquoi vous|vous faites quoi|qu'est ce que vous faites|que faites vous)\b/)) return c && v.status !== 'retour' ? `On est engagés pour ${motifOf(c).toLowerCase()} : ${where(v)}` : `Aucune intervention en cours : nous sommes ${where(v)}`;
  if (ask && has(t, /\b(qui|quels? (moyens|engins|vehicules)|combien d'engins)\b.*\b(place|lieux|avec vous|engages?|moyens|engins)\b/)) { const l = c ? c.engaged.map(fleet.vehicle).filter((x) => x?.callId === c.id) : []; return l.length ? `Engagés avec nous : ${l.map((x) => `${x.id} ${(STATUS[x.status]?.label || '').toLowerCase()}`).join(', ')}.` : 'Personne d\'autre avec nous.'; }
  if (ask && has(t, /\brenfort\b|\bbesoin\b|\bmanque\b/)) { const miss = c ? Object.entries(fleet.missingMeans(c)) : []; return miss.length && c.onSceneAt ? `Oui, il nous faudrait ${miss.map(([k, n]) => `${n} ${k.replace('|', ' ou ')}`).join(', ')}.` : 'Négatif, pas besoin de renfort pour l\'instant.'; }
  if (ask && has(t, /\b(vous etes|etes vous|equipage|a bord|equipe|hommes)\b/) && has(t, /\bcombien|\bqui\b|\bequipage\b/)) return `Nous sommes ${v.crew.length} à bord : ${v.crew.join(', ')}.`;
  if (has(t, /\bstatut\b|\bdisponibles?\b|\bdispo\b|\ba l'ecoute\b/) && (ask || !ord)) return v.status === 'dispo' ? 'Disponible au centre, à l\'écoute.' : `Pas disponible : nous sommes ${where(v)}`;
  if (has(t, /\b(quel|sur quel|quelle) (canal|frequence)\b/)) return `Nous sommes sur le canal ${channelOfVehicle(v)}.`;
  if (ask && has(t, /\b(route|circulation|bouchons?|trafic)\b/)) return v.status === 'route' ? 'Ça roule, on passe avec les avertisseurs.' : 'Rien à signaler sur la route de notre côté.';
  if (ask && has(t, /\b(meteo|temps qu'il fait|quel temps|pleut|pluie|neige|vent|chaud|froid)\b/)) return pick(['Temps correct ici, bonne visibilité.', 'Un peu de vent, mais ça ne nous gêne pas.']);
  if (ask && has(t, /\bheure\b/)) return `Il est ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' heures ')}.`;
  if (ask && has(t, /\b(danger|securite|risque|arme|dangereux)\b/)) return scene ? 'La zone est sécurisée, on reste vigilants.' : notThere(v);

  // Relations humaines
  if (has(t, /\b(depechez|accelerez|plus vite|vite|urgent|grouillez)\b/)) return going(v) ? `On fait au plus vite : ${where(v)}` : scene ? 'On fait au plus vite, CTA.' : 'Reçu, on est prêts à partir dès l\'alerte.';
  if (has(t, /^(soyez|restez|faites) (tres |bien )?(prudents?|attention|vigilants?)\b|^doucement\b|^prudence\b|^(bon )?courage\b/)) return pick(['Reçu, on fait attention, merci.', 'Merci CTA, on reste prudents.']);
  if (has(t, /\bbravo|\bbon(ne)? (travail|boulot)|\bbeau travail|\bbien joue|\bfelicitation/)) return pick(['Merci, ça fait plaisir. On transmet à l\'équipage.', 'Merci CTA, beau travail d\'équipe.']);
  if (has(t, /\b(manger|repas|cafe|pizza|faim|gouter|dejeuner|diner)\b/)) return q || !ord ? pick(['On a bien mérité une pause ! On mange dès qu\'on est tranquilles.', 'Gardez-nous une part, on arrive dès que possible.']) : `Avec plaisir, on va ${ord.text}.`;
  if (has(t, /\b(fatigue\w*|creve\w*|dormi\w*)\b/)) return 'Ça va, l\'équipe tient le coup. Merci de demander.';
  if (has(t, /\b(ca va|comment allez|tout va bien|la forme|quoi de neuf|vous allez bien)\b/)) return q || /\b(vous|equipe)\b/.test(t) ? (scene ? 'L\'équipe va bien, on travaille.' : pick(['Tout va bien ici, et de votre côté ?', 'La forme. On attend le café.', 'Ça va, garde calme pour l\'instant.'])) : 'Parfait, bonne garde alors.';
  if (has(t, /^(bonjour|bonsoir|salut|coucou|bonne garde|allo)\b/) && t.split(' ').length <= 5) return pick(['Bonjour CTA, à l\'écoute.', 'Bonjour, bonne garde à vous.', 'Salut CTA, on vous écoute.']);
  if (has(t, /\bbonne nuit|\bau revoir|\ba plus tard|\ba tout a l'heure|\bbonne soiree|\bbonne journee/)) return 'À bientôt CTA, on reste à l\'écoute.';
  if (has(t, /\b(blague|rigolo|drole)\b/)) return 'Pourquoi les pompiers ont des bretelles rouges ? Pour tenir leur pantalon ! Terminé.';
  if (/^merci( (beaucoup|bien|a vous|cta|les gars|a tous))*$/.test(t)) return pick(['À votre service.', 'De rien, terminé.']);
  if (/^(ok |oui |c'est )?(bien )?(recu|entendu|compris|note|merci|termine|ok|parfait|d'accord|tres bien|super)( (merci|termine|cta|bien recu|bien|beaucoup|a vous))*$/.test(t)) return pick(['OK, bien reçu.', 'Bien reçu, terminé.', 'Reçu CTA, terminé.']); // simple accusé de réception
  // « Reçu pour la fin d'intervention », « bien reçu votre message », « ok c'est noté pour le bilan »… : l'équipe accuse réception, sans rien inventer
  if (!q && !ord && /^(ok |oui |alors |bon )?(c'est )?(bien )?(recu|entendu|compris|note|bien note|parfait|d'accord|tres bien|ca marche|roger|pris en compte)\b/.test(t)) return pick(['OK, bien reçu.', 'Bien reçu, terminé.', 'Reçu CTA, terminé.']);
  if (/^(oui|affirmatif|exact|c'est ca|non|negatif)( merci)?$/.test(t)) return /^(non|negatif)/.test(t) ? 'Négatif, bien compris.' : 'Affirmatif, bien compris.';
  if (has(t, /^merci\b(?! de| d')/)) return pick(['À votre service.', 'De rien, terminé.']);

  // Ordre quelconque : l'équipe le répète avec ses mots
  if (ord) {
    if (ord.neg) return `Reçu, on va ${ord.text}.`.replace('on va ne', 'consigne de ne');
    const later = going(v) ? ' dès notre arrivée' : '';
    return pick([`Reçu, on va ${ord.text}${later}.`, `Bien compris : ${ord.text}. On s'en occupe${later}.`, `Reçu : ${ord.text}. C'est pour nous${later}.`]);
  }
  if (/^(quand|des que|si) vous\b/.test(t)) return `Consigne reçue : « ${quote(raw)} ». On fera comme ça.`;
  if (q) return scene ? pick(['Négatif, on n\'a pas cette information pour l\'instant. On vérifie et on vous rappelle.', 'On ne sait pas encore, on regarde et on vous rappelle tout de suite.']) : notThere(v);
  // Trop court ou pas clair : on fait préciser au lieu de dire oui à tout
  if (t.split(' ').length < 3) return t ? `J'ai entendu « ${quote(raw)} ». Vous pouvez préciser ?` : 'Message haché, répétez s\'il vous plaît.';
  // information donnée par le CTA : on accuse réception honnêtement, sans prétendre faire quelque chose
  return pick([`Bien reçu, c'est noté : ${quote(raw)}.`, `Reçu : ${quote(raw)}. C'est noté.`, `OK, bien reçu : ${quote(raw)}.`]);
}
