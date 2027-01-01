// Émotions de l'appelant : ajoute à une réplique les marques d'une vraie personne au téléphone.
// Renvoie { text, vocal } :
//  - text  : ce qui s'affiche dans la conversation (avec bégaiements éventuels) ;
//  - vocal : la même chose avec des bruits à jouer : [soupir] [inspire] [souffle] [respire] [sanglot] [tss] [toux].
// Le contenu (informations données) ne change jamais : seule la façon de le dire change.
import { pick, chance } from './util.js';

const sentences = (t) => t.match(/[^.!?…]+[.!?…]*\s*/g) || [t];

// « Il ne respire plus » -> « Il… il ne respire plus » (sous le coup de l'émotion)
function stutter(s) {
  const m = s.match(/^(\s*)([A-Za-zÀ-ÿ']{1,6})(\s)/);
  if (!m || /^(euh|oui|non|ah|oh)$/i.test(m[2])) return s;
  return `${m[1]}${m[2]}… ${m[2].toLowerCase()}${m[3]}${s.slice(m[0].length)}`;
}

export function decorate(call, text, mood = {}) {
  const prof = call.caller.profile;
  const s = call.stress;
  const fem = call.caller.gender === 'f';
  // on parle normalement : bégaiements, soupirs et inspirations seulement pour les personnes qui ont du mal à parler
  if (prof !== 'confus') { const t = sentences(text).map((x) => x.trim()).filter(Boolean).join(' ').replace(/(^|[\s«])([A-Za-zÀ-ÿ']{1,8})…\s+\2(?=[\s,.!?])/gi, '$1$2').replace(/\b(euh|heu)…?,?\s+/gi, '').replace(/(^|[.!?]\s+)([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()); return { text: t, vocal: t, sounds: mood.whisper ? ['[chuchote]'] : [] }; }
  let parts = sentences(text).map((x) => x.trim()).filter(Boolean);
  const pre = [];   // sons avant de parler
  let mid = null;   // son glissé entre deux phrases
  let lead = '';    // petit mot d'humeur affiché et dit

  if (mood.whisper) {
    // caché, il chuchote : pas de soupir ni de sanglot audibles, phrases hachées par la peur
    if (s > 60 && chance(0.35)) parts[0] = stutter(parts[0]);
    return { text: parts.join(' '), vocal: parts.join(' '), sounds: ['[chuchote]'] };
  }
  if (mood.annoyed) {
    const a = call.annoyance || 0;
    if (chance(a > 55 ? 0.9 : 0.6)) pre.push(chance(0.8) ? '[soupir]' : '[tss]');
    if (a > 55 && chance(0.45) && !/^(je vous l'ai|mais|encore|bon)/i.test(parts[0] || '')) lead = pick(['Pfff… ', 'Bon… ', 'Oh là là… ', 'Mais enfin… ', 'Écoutez… ']);
  } else if (mood.relieved) {
    if (chance(0.65)) pre.push('[souffle]');
    if (chance(0.3)) lead = pick(['Ah… ', 'Ouf… ', 'Bon… ']);
  } else if (s > 78) {
    if (chance(0.6)) pre.push('[inspire]');
    if (parts.length > 1 && chance(0.4)) mid = chance(0.7) ? '[respire]' : '[inspire]';
    if ((fem || prof === 'ado' || prof === 'panique') && s > 85 && chance(0.28)) mid = '[sanglot]';
    if (chance(0.35)) parts[0] = stutter(parts[0]);
  } else if (s > 55) {
    if (chance(0.3)) pre.push('[inspire]');
    if (chance(0.15)) parts[0] = stutter(parts[0]);
  } else if (s < 30 && chance(0.08)) {
    pre.push('[souffle]'); // personne calme qui prend son temps
  }
  if (prof === 'agee' && chance(0.12)) pre.unshift('[toux]');
  if (mood.evt && s > 60 && !pre.length) pre.push('[inspire]');

  if (lead && parts[0]) parts[0] = lead + parts[0].charAt(0).toLowerCase() + parts[0].slice(1);
  const shown = parts.join(' ');
  let vocalParts = [...parts];
  if (mid && parts.length > 1) { const i = 1 + Math.floor(Math.random() * (parts.length - 1)); vocalParts.splice(i, 0, mid); }
  return { text: shown, vocal: [...pre, ...vocalParts].join(' '), sounds: [...pre, ...(mid && parts.length > 1 ? [mid] : [])] };
}

// Libellés affichés dans la conversation pour les bruits
export const SOUND_LABELS = { soupir: 'soupire', inspire: 'inspire brusquement', souffle: 'souffle', respire: 'respire fort', sanglot: 'sanglote', tss: 'claque la langue', toux: 'tousse', chuchote: 'chuchote' };
