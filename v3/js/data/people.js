// Profils d'appelants, identités fictives et styles de parole
import { pick, randInt, chance } from '../util.js';

export const PROFILES = {
  homme: { label: 'Homme adulte', stress: 45, gender: 'm', age: [28, 60], rate: 1.05, pitch: 0.9 },
  femme: { label: 'Femme adulte', stress: 45, gender: 'f', age: [25, 60], rate: 1.05, pitch: 1.1 },
  agee: { label: 'Personne âgée', stress: 35, gender: null, age: [74, 91], rate: 0.82, pitch: 0.95, hearing: 0.22 },
  ado: { label: 'Adolescent', stress: 55, gender: null, age: [14, 17], rate: 1.15, pitch: 1.2 },
  panique: { label: 'Témoin paniqué', stress: 88, gender: null, age: [20, 55], rate: 1.25, pitch: 1.15 },
  calme: { label: 'Personne calme', stress: 15, gender: null, age: [30, 65], rate: 0.98, pitch: 1.0 },
  confus: { label: 'Personne confuse', stress: 50, gender: null, age: [40, 85], rate: 0.9, pitch: 1.0, confused: 0.35 },
};

const PRENOMS = {
  m: { jeune: ['Lucas', 'Enzo', 'Hugo', 'Nathan', 'Théo', 'Mathis', 'Yanis', 'Noah'], adulte: ['Julien', 'Sébastien', 'Karim', 'Nicolas', 'Laurent', 'Mehdi', 'Olivier', 'David', 'Stéphane', 'Thomas'], age: ['Marcel', 'Henri', 'René', 'Gérard', 'Jean', 'André', 'Roger', 'Lucien'] },
  f: { jeune: ['Léa', 'Chloé', 'Inès', 'Manon', 'Camille', 'Jade', 'Lina', 'Zoé'], adulte: ['Sandrine', 'Nadia', 'Céline', 'Aurélie', 'Sophie', 'Fatima', 'Isabelle', 'Émilie', 'Julie', 'Laetitia'], age: ['Marcelle', 'Yvette', 'Josette', 'Paulette', 'Odette', 'Simone', 'Germaine', 'Colette'] },
};
const NOMS = ['Bonnet', 'Reynaud', 'Esposito', 'Benali', 'Guérin', 'Ferrand', 'Roche', 'Aubert', 'Bertrand', 'Pellegrin', 'Maurin', 'Sanchez',
  'Chauvet', 'Delorme', 'Ricard', 'Leblanc', 'Martinez', 'Fournier', 'Amrani', 'Castel', 'Gautier', 'Ollivier', 'Peyre', 'Rouvier'];

// Numéros de la tranche réservée à la fiction par l'ARCEP (06 39 98 xx xx)
export const fakePhone = () => `06 39 98 ${String(randInt(0, 99)).padStart(2, '0')} ${String(randInt(0, 99)).padStart(2, '0')}`;

export function makeCaller(profileId) {
  const p = PROFILES[profileId] || PROFILES.homme;
  const gender = p.gender || (chance(0.5) ? 'm' : 'f');
  const age = randInt(p.age[0], p.age[1]);
  const group = age < 20 ? 'jeune' : age > 70 ? 'age' : 'adulte';
  return {
    profile: profileId, profileLabel: p.label, gender, age,
    prenom: pick(PRENOMS[gender][group]), nom: pick(NOMS), phone: fakePhone(),
    // chaque appelant a son propre timbre et son propre débit
    rate: +(p.rate + (Math.random() - 0.5) * 0.16).toFixed(2), pitch: +(p.pitch + (gender === 'm' ? -0.05 : 0.03) + (Math.random() - 0.5) * 0.3).toFixed(2), baseStress: p.stress,
  };
}

export const randomName = (gender) => `${pick(PRENOMS[gender || 'm'].adulte)} ${pick(NOMS)}`;

// Applique la "personnalité" au texte (ajouts naturels selon profil et stress)
// "Bah Il y a" -> "Bah il y a" : minuscule après une interjection ajoutée
const joinLower = (prefix, s) => {
  if (!prefix) return s;
  const continues = /[a-zà-ÿ,]\s$/i.test(prefix); // "Bah ", "Alors, " : la phrase continue
  // seulement les mots courants (« Il », « Le »…) : un prénom garde sa majuscule (« Alors, Sophie Roche »)
  return prefix + (continues && /^(Il|Elle|Ils|Elles|Je|J'|On|Le|La|Les|L'|C'|Ça|Ce|Oui|Non|Au|Aux|Un|Une|Mon|Ma|Mes|Son|Sa|Ses|Nous|Vous|Juste|Pas|Dans|De|Des|Du|D'|En|Y|Tout|Là|Ici|Alors|Mais|Et|Je|Si)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
};

export function stylize(text, caller, stress, { annoyed = false } = {}) {
  let t = text;
  const pre = (p) => { t = joinLower(p, t); };
  const prof = caller.profile;
  if (annoyed) return t.replace(/\s+/g, ' ').trim(); // agacé : il va droit au but (le soupir est ajouté à la voix)
  if (stress > 75) {
    if (chance(0.45)) pre(pick(['Vite ! ', 'Mon Dieu ! ', 'Dépêchez-vous ! ', 'S\'il vous plaît ! ', 'Oh là là ! ']));
    if (chance(0.3)) t += pick([' Venez vite !', ' Faites vite, je vous en supplie !', ' Je sais pas quoi faire !']);
  } else if (stress > 50 && chance(0.25)) {
    pre(pick(['Attendez, ', 'Oui, oui, ']));
  }
  if (prof === 'ado' && chance(0.35)) { pre(pick(['Genre, ', 'En fait, ', 'Bah ', ''])); t = t.replace(/\.$/, pick(['.', ', j\'vous jure.', ', c\'est chaud.'])); }
  if (prof === 'agee' && chance(0.25)) pre(pick(['Ah, mon pauvre monsieur, ', 'Écoutez, ', 'Oh, vous savez, ']));
  if (prof === 'confus' && chance(0.35)) pre(pick(['Euh… attendez… ', 'Je… je ne sais plus… si… ', 'Pardon, je m\'embrouille… ']));
  // calme : il répond directement, sans « Bien sûr. » devant une réponse qui n'en demande pas
  return t.replace(/\s+/g, ' ').trim();
}
