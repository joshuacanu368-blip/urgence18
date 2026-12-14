// Progression : expérience, niveaux, grades, succès, défis, statistiques, sauvegarde SQLite (via le serveur local).
import { api, bus } from './util.js';
import { schedulePush, push, cloudLinked } from './cloud.js';

export const GRADES = [
  { xp: 0, nom: 'Opérateur stagiaire', unlock: 1 },
  { xp: 300, nom: 'Opérateur', unlock: 2 },
  { xp: 900, nom: 'Opérateur qualifié', unlock: 3 },
  { xp: 2000, nom: 'Opérateur confirmé', unlock: 3 },
  { xp: 3500, nom: 'Chef de salle adjoint', unlock: 3 },
  { xp: 5500, nom: 'Chef de salle', unlock: 3 },
  { xp: 8000, nom: 'Officier CTA-CODIS', unlock: 3 },
];

export const ACHIEVEMENTS = [
  { id: 'first', nom: 'Premier appel', desc: 'Terminer une première intervention.', test: (m, p) => p.stats.missions >= 1 },
  { id: 'ten', nom: 'Habitué du pupitre', desc: 'Terminer 10 interventions.', test: (m, p) => p.stats.missions >= 10 },
  { id: 'perfect', nom: 'Sans faute', desc: 'Obtenir 20/20.', test: (m) => m.note >= 20 },
  { id: 'great', nom: 'Excellent régulateur', desc: 'Obtenir au moins 17/20.', test: (m) => m.note >= 17 },
  { id: 'fast', nom: 'Réflexe éclair', desc: 'Décrocher en moins de 5 secondes.', test: (m) => m.waitPickup <= 5 },
  { id: 'engage60', nom: 'Départ immédiat', desc: 'Engager les secours moins de 60 s après le décroché.', test: (m) => m.engageDelay != null && m.engageDelay <= 60 },
  { id: 'gps', nom: 'Œil de lynx', desc: 'Localiser à moins de 30 m une victime sur une route ou en zone isolée.', test: (m) => ['road', 'isolated'].includes(m.locMode) && m.locError != null && m.locError <= 30 },
  { id: 'cpr', nom: 'Chaîne de survie', desc: 'Guider un massage cardiaque par téléphone.', test: (m) => m.cpr },
  { id: 'fire15', nom: 'Soldat du feu', desc: 'Obtenir au moins 15/20 sur un incendie.', test: (m) => m.domaine === 'Incendie' && m.note >= 15 },
  { id: 'hard', nom: 'Situation complexe', desc: 'Réussir (≥ 14/20) un scénario de difficulté 3.', test: (m) => m.difficulte >= 3 && m.note >= 14 },
  { id: 'multi', nom: 'Chef d\'orchestre', desc: 'Gérer 3 appels simultanés en mode libre.', test: (m) => m.maxSimultaneous >= 3 },
  { id: 'all-domains', nom: 'Polyvalent', desc: 'Réussir (≥ 12) une intervention dans chaque domaine.', test: (m, p) => ['Incendie', 'Secours à personne', 'Opérations diverses'].every((d) => p.stats.domainsOk?.[d]) },
];

// Défis du jour : 3 défis choisis selon la date
const CHALLENGES = [
  { id: 'c-loc', nom: 'Localisation au mètre', desc: 'Valider une localisation à moins de 60 m.', test: (m) => m.locError != null && m.locError <= 60 },
  { id: 'c-14', nom: 'Régularité', desc: 'Obtenir au moins 14/20.', test: (m) => m.note >= 14 },
  { id: 'c-sap', nom: 'Secouriste', desc: 'Obtenir au moins 15/20 en secours à personne.', test: (m) => m.domaine === 'Secours à personne' && m.note >= 15 },
  { id: 'c-od', nom: 'Couteau suisse', desc: 'Obtenir au moins 15/20 en opérations diverses.', test: (m) => m.domaine === 'Opérations diverses' && m.note >= 15 },
  { id: 'c-fire', nom: 'Feu maîtrisé', desc: 'Obtenir au moins 14/20 sur un incendie.', test: (m) => m.domaine === 'Incendie' && m.note >= 14 },
  { id: 'c-90', nom: 'Chrono', desc: 'Engager en moins de 90 secondes.', test: (m) => m.engageDelay != null && m.engageDelay <= 90 },
  { id: 'c-noerr', nom: 'Zéro erreur', desc: 'Terminer une intervention sans aucune erreur relevée.', test: (m) => m.errors.length === 0 },
];
export function todaysChallenges() {
  const d = new Date(); const seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  const out = []; let i = seed;
  while (out.length < 3) { const c = CHALLENGES[i % CHALLENGES.length]; if (!out.includes(c)) out.push(c); i = i * 7 + 3; }
  return out;
}

export let profile = null;
// chaque compte opérateur a sa propre progression (clé par compte)
let owner = null;
const PKEY = () => (owner ? `u18-profile:${owner.id}` : 'u18-profile');
const MKEY = () => (owner ? `u18-missions:${owner.id}` : 'u18-missions');

function blank(name = 'Opérateur') {
  return {
    name, xp: 0, createdAt: Date.now(), achievements: {}, challengesDone: {},
    stats: { missions: 0, sumNote: 0, best: 0, byDomain: {}, domainsOk: {}, timePlayed: 0, perfectLoc: 0 },
    settings: { speed: 6, tts: true, ai: true, volume: 0.5 },
  };
}

export async function loadProfile(acc = null) {
  owner = acc;
  if (acc) profile = JSON.parse(localStorage.getItem(PKEY()) || 'null') || blank(acc.name);
  else {
    try { const r = await api('/api/profile'); profile = r.profile || blank(); }
    catch { profile = JSON.parse(localStorage.getItem('u18-profile') || 'null') || blank(); }
  }
  if (acc) profile.name = acc.name;
  profile.stats ||= blank().stats; profile.settings ||= blank().settings; profile.challengesDone ||= {};
  rank();
  return profile;
}

export async function saveProfile() {
  profile.updatedAt = Date.now();
  localStorage.setItem(PKEY(), JSON.stringify(profile));
  if (owner) schedulePush(owner); // copie dans le cloud (si activé)
  if (!owner) try { await api('/api/profile', { body: profile }); } catch {}
}

// Grade : depuis la v2.9, on monte en passant un examen (Récompenses → Examen de grade).
// Les anciens profils gardent le grade qu'ils avaient gagné avec l'XP.
export function rank() {
  if (profile.rank == null) profile.rank = GRADES.reduce((r, g, i) => (profile.xp >= g.xp ? i : r), 0);
  return profile.rank;
}
export const grade = () => GRADES[rank()];
export const nextGrade = () => GRADES[rank() + 1] || null;
export const level = (xp = profile.xp) => Math.floor(xp / 150) + 1;

// Enregistre une mission évaluée et retourne les nouveautés (succès, défis, grade)
export async function recordMission(m) {
  const news = { achievements: [], challenges: [], gradeUp: null, xp: m.xp };
  const s = profile.stats;
  s.missions++; s.sumNote += m.note; s.best = Math.max(s.best, m.note);
  s.byDomain[m.domaine] = s.byDomain[m.domaine] || { n: 0, sum: 0 };
  s.byDomain[m.domaine].n++; s.byDomain[m.domaine].sum += m.note;
  if (m.note >= 12) s.domainsOk[m.domaine] = true;
  if (m.locError != null && m.locError <= 60) s.perfectLoc++;
  profile.xp += m.xp;
  for (const a of ACHIEVEMENTS) if (!profile.achievements[a.id] && a.test(m, profile)) { profile.achievements[a.id] = Date.now(); news.achievements.push(a); profile.xp += 50; news.xp += 50; }
  const day = new Date().toISOString().slice(0, 10);
  for (const c of todaysChallenges()) {
    const key = `${day}:${c.id}`;
    if (!profile.challengesDone[key] && c.test(m)) { profile.challengesDone[key] = Date.now(); news.challenges.push(c); profile.xp += 100; news.xp += 100; }
  }
  await saveProfile();
  try { if (owner) throw 0; await api('/api/missions', { body: m }); } catch {
    const arr = JSON.parse(localStorage.getItem(MKEY()) || '[]'); arr.unshift({ ...m, date: new Date().toISOString() }); localStorage.setItem(MKEY(), JSON.stringify(arr.slice(0, 200)));
  }
  bus.emit('profile', profile);
  return news;
}

export async function listMissions() {
  try { if (owner) throw 0; return (await api('/api/missions?limit=200')).missions; } catch { return JSON.parse(localStorage.getItem(MKEY()) || '[]'); }
}

export async function resetProgress() {
  try { await api('/api/reset', { body: {} }); } catch {}
  localStorage.removeItem(MKEY());
  profile = blank(profile?.name); await saveProfile(); bus.emit('profile', profile);
  if (owner && cloudLinked(owner)) push(owner, { replace: true });
}

// Un autre appareil avait joué : on recharge la progression fusionnée
bus.on('cloud:pulled', async (acc) => { if (owner && acc.id === owner.id) { await loadProfile(owner); bus.emit('profile', profile); } });
