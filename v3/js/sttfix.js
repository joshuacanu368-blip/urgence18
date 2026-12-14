// Amélioration de la reconnaissance vocale (100 % local, sans service payant) :
//  1. le navigateur propose plusieurs transcriptions possibles : on garde celle qui ressemble le plus
//     à une phrase d'opérateur (questions et conseils connus, noms de communes, rues citées par l'appelant) ;
//  2. on corrige les erreurs fréquentes (sigles, communes mal entendues, rues déjà citées dans l'appel).
import { bus, norm } from './util.js';
import { detectIntents } from './dialogue.js';
import { COMMUNES } from './location.js';

// Erreurs classiques de la reconnaissance du navigateur sur le vocabulaire des secours
const FIXES = [
  [/\b(p\.? ?l\.? ?s\.?|pls{2,}|pierre elle est ?s|p elle s)\b/gi, 'PLS'],
  [/\bv ?s ?a ?v\b|\bvisa v\b/gi, 'VSAV'],
  [/\bs ?m ?u ?r\b|\bsmoor\b|\bsmure\b/gi, 'SMUR'],
  [/\bd ?a ?e\b(?= |$)/gi, 'DAE'],
  [/\bdigi ?code\b|\bdigit code\b|\bdisgicode\b/gi, 'digicode'],
  [/\bmassage cardiaque\b|\bmassage car diaque\b/gi, 'massage cardiaque'],
  [/\bcode post(e|é|ale?)\b/gi, 'code postal'],
  [/\bréspire\b/gi, 'respire'],
];

// Termes du contexte de l'appel en cours (rues et lieux dits par l'appelant)
let ctxTerms = [];
bus.on('call:line', ({ call }) => {
  const txt = call.transcript.filter((m) => m.who === 'caller').map((m) => m.text).join(' ');
  const found = txt.match(/\b(rue|avenue|boulevard|chemin|route|impasse|place|allée|quai|cours|mas|lotissement|résidence)\s+(de la |de l'|du |des |de |d')?[A-ZÉÈÀ][\wÀ-ÿ'-]+(\s+[A-ZÉÈÀ][\wÀ-ÿ'-]+){0,3}/g) || [];
  ctxTerms = [...new Set(found)];
});

const VOCAB = new Set(['adresse', 'commune', 'etage', 'digicode', 'interphone', 'respire', 'conscient', 'victime', 'blesse', 'secours', 'route', 'rue',
  'numero', 'telephone', 'calmez', 'restez', 'ligne', 'bougez', 'pompiers', 'police', 'samu', 'arme', 'cache', 'bruit', 'otage', 'saigne', 'massage',
  'feu', 'fumee', 'sortez', 'fermez', 'porte', 'ambulance', 'combien', 'quel', 'quelle', 'age', 'nom', 'ou', 'comment', 'quoi', 'depuis', 'parler']);

function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 9;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// Remplace un groupe de mots proche d'un nom connu (commune, rue citée) par ce nom
function fuzzyNames(text) {
  const names = [...COMMUNES, ...ctxTerms];
  let words = text.split(/\s+/);
  for (const name of names) {
    const nw = name.split(/[\s-]+/).length;
    const target = norm(name).replace(/[^a-z0-9]/g, '');
    if (target.length < 5) continue;
    for (let span = Math.max(1, nw - 1); span <= nw + 1; span++) {
      for (let i = 0; i + span <= words.length; i++) {
        const chunk = norm(words.slice(i, i + span).join('')).replace(/[^a-z0-9]/g, '');
        const raw = words.slice(i, i + span).join(' ').replace(/[.,!?]+$/, '');
        if (!chunk || raw === name || Math.abs(chunk.length - target.length) > 2) continue;
        const tol = target.length >= 10 ? 2 : 1;
        if (chunk[0] === target[0] && lev(chunk, target) <= tol && (chunk !== target || norm(raw) !== norm(name))) {
          const trail = (words[i + span - 1].match(/[.,!?]+$/) || [''])[0];
          words = [...words.slice(0, i), name + trail, ...words.slice(i + span)];
        }
      }
    }
  }
  return words.join(' ');
}

export function correctTranscript(text) {
  let t = String(text || '').trim();
  for (const [re, rep] of FIXES) t = t.replace(re, rep);
  t = fuzzyNames(t);
  return t;
}

// Score d'une transcription : questions / conseils reconnus, vocabulaire du métier, noms connus
function score(text, confidence = 0) {
  const r = detectIntents(text);
  const n = (r.questions?.length || 0) * 3 + (r.advice?.length || 0) * 3 + (r.social?.length || 0);
  const w = norm(text).split(/[^a-z0-9]+/).filter(Boolean);
  const voc = w.filter((x) => VOCAB.has(x)).length;
  const names = [...COMMUNES, ...ctxTerms].filter((x) => norm(text).includes(norm(x))).length * 2;
  return n + voc + names + confidence * 2;
}

// alternatives : [{ transcript, confidence }]
export function bestAlternative(alternatives) {
  const list = alternatives.map((a) => ({ text: correctTranscript(a.transcript), conf: a.confidence || 0 })).filter((a) => a.text);
  if (!list.length) return '';
  list.forEach((a, i) => { a.s = score(a.text, a.conf) - i * 0.5; }); // le navigateur classe déjà : léger bonus au 1er
  list.sort((a, b) => b.s - a.s);
  return list[0].text;
}
