// Récompenses (v2.9) : roue de la garde, colis du chef, série « flamme », examens de grade, diplômes,
// médailles, carnet des appels insolites et rapport du mois. Tout est gardé dans le profil
// (donc synchronisé en ligne avec le compte).
import { el, toast, pick, chance, randInt, bus } from './util.js';
import * as P from './progress.js';
import { G } from './game.js';
import { SCENARIOS, byId } from './data/scenarios.js';
import { SEASONS, currentSeason } from './data/scenarios-extra.js';
import { QUESTIONS } from './data/exams.js';
import { FACT_LABELS } from './dialogue.js';
import { account } from './auth.js';
import * as CAL from './calendar.js';

let ui = { showModal() {}, hideModal() {} };
export const setUI = (x) => { ui = x; };
const day = (d = new Date()) => d.toLocaleDateString('sv-SE'); // AAAA-MM-JJ, heure locale
function weekKey(d = new Date()) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return day(x); }
const save = () => { P.saveProfile(); syncGame(); bus.emit('rewards'); };
export const RARES = () => SCENARIOS.filter((s) => s.rare);
export const SPECIALS = () => SCENARIOS.filter((s) => s.special && !s.hidden);
export const DOMAINS = ['Secours à personne', 'Incendie', 'Opérations diverses', 'Police / gendarmerie', 'Aide médicale urgente'];
export const TIERS = [{ id: 'bronze', label: 'de bronze', icon: '🥉', n: 3 }, { id: 'argent', label: 'd\'argent', icon: '🥈', n: 10 }, { id: 'or', label: 'd\'or', icon: '🥇', n: 25 }];
// Ce que chaque grade apporte
export const RESP = [
  'Missions de difficulté ★.',
  'Missions de difficulté ★★ débloquées.',
  'Missions de difficulté ★★★ débloquées : situations complexes.',
  'Titre d\'opérateur confirmé : référent pour les stagiaires.',
  'Adjoint au chef de salle.',
  'Chef de salle : responsable de l\'équipe de garde.',
  'Officier CTA-CODIS : plus haut grade de la salle.',
];

// ---------- État ----------
export function state() {
  const p = P.profile;
  p.items ||= {}; for (const k of ['joker', 'spin', 'express', 'cafe']) p.items[k] ||= 0;
  p.rare ||= {}; p.medals ||= {}; p.notes ||= []; p.diplomas ||= {}; p.parcels ||= 0;
  p.streak ||= { n: 0, best: 0, last: null, restWeek: null };
  p.wheel ||= {}; p.exam ||= { lastAt: 0, history: [] };
  p.stats.okByDomain ||= {};
  if (!p.diplomas[P.rank()]) p.diplomas[P.rank()] = Date.now();
  return p;
}
export function syncGame() { const p = state(); G.rareFound = Object.keys(p.rare); G.forceRare = !!p.forceRare; }
bus.on('rare:used', () => { if (P.profile) { P.profile.forceRare = false; P.saveProfile(); } });

// Au chargement du profil : on complète les nouvelles données à partir de l'historique
export async function init() {
  const p = state();
  if (!p.stats.okMigrated) {
    const ms = await P.listMissions();
    for (const m of ms) if (m.note >= 12 && m.domaine) p.stats.okByDomain[m.domaine] = (p.stats.okByDomain[m.domaine] || 0) + 1;
    for (const m of ms) if (byId[m.scenario]?.rare) p.rare[m.scenario] ||= Date.parse(m.date) || Date.now();
    for (const d of DOMAINS) for (const t of TIERS) if ((p.stats.okByDomain[d] || 0) >= t.n) p.medals[`${d}:${t.id}`] ||= Date.now();
    p.stats.okMigrated = true;
    P.saveProfile();
  }
  syncGame();
  // Rappel : cadeau du calendrier pas encore récupéré aujourd'hui
  if (!CAL.claimedToday(p)) {
    const n = CAL.pendingDay(p);
    setTimeout(() => toast(`📅 Cadeau du jour ${n} disponible (${CAL.dayGifts(n).map((g) => `${g.icon} ${g.label}`).join(' + ')}) : cliquez sur 🎁 en haut, puis « Récupérer mon cadeau ».`, 'ok', 9000), 2500);
  }
}

// ---------- Série « flamme » ----------
export function streakNow() {
  const s = state().streak;
  if (!s.last) return 0;
  const gap = Math.round((new Date(day()) - new Date(s.last)) / 864e5);
  return gap <= 1 || (gap === 2 && s.restWeek !== weekKey()) ? s.n : 0;
}
function streakUpdate(p) {
  const s = p.streak, today = day();
  if (s.last === today) return null;
  const gap = s.last ? Math.round((new Date(today) - new Date(s.last)) / 864e5) : null;
  if (gap === 1) s.n++;
  else if (gap === 2 && s.restWeek !== weekKey()) { s.n++; s.restWeek = weekKey(); } // jour de repos de la semaine
  else s.n = 1;
  s.last = today; s.best = Math.max(s.best, s.n);
  for (const k of [7, 30, 100]) if (s.n >= k && !p.medals[`flamme:${k}`]) { p.medals[`flamme:${k}`] = Date.now(); return `🔥 Médaille de la flamme : ${k} jours de garde d'affilée !`; }
  return s.n > 1 ? `🔥 Série : ${s.n} jours d'affilée` : null;
}

// ---------- Roue de la garde ----------
export const WHEEL = [
  { id: 'double', label: 'Double XP', icon: '✖2', desc: 'Toute l\'XP gagnée aujourd\'hui est doublée.', color: '#2f6fd6' },
  { id: 'rare', label: 'Appel insolite', icon: '✨', desc: 'Le prochain appel du mode libre sera un appel insolite.', color: '#8b47d6' },
  { id: 'calme', label: 'Garde tranquille', icon: '😌', desc: 'Aujourd\'hui, en mode libre, les appels arrivent calmement.', color: '#1f9d55' },
  { id: 'folie', label: 'Garde de folie', icon: '🔥', desc: 'Aujourd\'hui, les appels s\'enchaînent… mais l\'XP est multipliée par 1,5.', color: '#d63a3a' },
  { id: 'joker', label: 'Joker conseil', icon: '💡', desc: 'Un joker conseil en plus dans votre sac.', color: '#c99a06' },
  { id: 'colis', label: 'Colis garanti', icon: '📦', desc: 'Le chef vous enverra un colis après votre prochaine bonne intervention (15/20 ou plus).', color: '#e0701a' },
  { id: 'xp', label: '+100 XP', icon: '⭐', desc: '100 XP tout de suite.', color: '#0e9bb0' },
  { id: 'express', label: 'Renfort express', icon: '🚒', desc: 'Un renfort express en plus dans votre sac.', color: '#5b6577' },
];
const freeSpin = () => state().wheel.day !== day();
export const canSpin = () => freeSpin() || state().items.spin > 0;
export function spin() {
  const p = state();
  if (!freeSpin()) { if (p.items.spin <= 0) return null; p.items.spin--; }
  if (p.wheel.day !== day()) p.wheel = { day: day(), results: [] };
  const i = randInt(0, WHEEL.length - 1), s = WHEEL[i];
  p.wheel.results.push(s.id);
  if (s.id === 'rare') p.forceRare = true;
  else if (s.id === 'joker' || s.id === 'express') p.items[s.id]++;
  else if (s.id === 'colis') p.colisGuaranteed = true;
  else if (s.id === 'xp') p.xp += 100;
  save();
  bus.emit('profile', p);
  return i;
}
export const todayBuffs = () => { const w = state().wheel; return w.day === day() ? w.results || [] : []; };
export const xpMult = () => { const b = todayBuffs(); return (b.includes('double') ? 2 : 1) * (b.includes('folie') ? 1.5 : 1) * CAL.boostMult(state()); }; // roue + double XP du calendrier
export const dayPace = () => { const b = todayBuffs(); return b.includes('folie') ? 'soutenu' : b.includes('calme') ? 'calme' : null; };

// ---------- Colis du chef ----------
const PARCEL = [
  { id: 'joker', w: 3, label: 'un joker conseil 💡' }, { id: 'spin', w: 2, label: 'un tour de roue en plus 🎡' },
  { id: 'rare', w: 2, label: 'un appel insolite garanti ✨' }, { id: 'express', w: 2, label: 'un renfort express 🚒' },
  { id: 'cafe', w: 2, label: 'une pause café ☕' }, { id: 'mot', w: 2, label: 'un mot du chef 📝' },
];
const MOTS = [
  'Excellent travail aujourd\'hui, continuez comme ça.', 'Votre calme au téléphone a fait la différence.',
  'Les équipes sur le terrain vous remercient pour la précision de l\'adresse.', 'Belle gestion, je suis fier de mon équipe.',
  'Vous avez l\'étoffe d\'un futur chef de salle.', 'Merci pour votre rigueur : la fiche était parfaite.',
  'L\'appelant a rappelé pour vous remercier. Bravo.', 'Une garde comme ça, on en redemande.',
];
export function openParcel() {
  const p = state();
  if (p.parcels <= 0) return null;
  p.parcels--;
  let r = Math.random() * PARCEL.reduce((a, x) => a + x.w, 0);
  const it = PARCEL.find((x) => (r -= x.w) <= 0) || PARCEL[0];
  let text = `Dans le colis : ${it.label}`;
  if (it.id === 'mot') { const m = pick(MOTS); p.notes.unshift({ at: Date.now(), text: m }); text += ` — « ${m} »`; }
  else if (it.id === 'rare') p.forceRare = true;
  else p.items[it.id]++;
  save();
  return { it, text };
}

// ---------- Objets du sac ----------
export function useJoker(call) {
  const p = state();
  if (!call || p.items.joker <= 0) return null;
  const miss = (call.tpl.key || []).filter((k) => !['callback', 'gps', 'what'].includes(k) && !(k === 'where' && call.location) && !call.asked?.[k] && !call.revealed?.has?.(k));
  if (!miss.length) return 'Le chef regarde la fiche : vous avez déjà posé toutes les questions importantes. Joker gardé.';
  p.items.joker--; save();
  return `💡 Le chef vous souffle : pensez à demander « ${FACT_LABELS[miss[0]] || miss[0]} ».`;
}
export function useExpress(call) {
  const p = state();
  if (!call || p.items.express <= 0 || call.express) return false;
  p.items.express--; call.express = true; save();
  return true;
}
export function useCafe() {
  const p = state();
  if (p.items.cafe <= 0 || !G.mode) return false;
  p.items.cafe--; save();
  const was = G.callsPaused;
  G.callsPaused = true; G.cafeUntil = Date.now() + 120000;
  setTimeout(() => { if (G.cafeUntil) { G.callsPaused = was; G.cafeUntil = 0; toast('☕ Fin de la pause café : les appels reprennent.', 'ok'); bus.emit('rewards'); } }, 120000);
  return true;
}

// ---------- Après chaque mission ----------
export function afterMission(m) {
  const p = state(), news = [];
  const tpl = byId[m.scenario];
  if (tpl?.rare && !p.rare[tpl.id]) {
    p.rare[tpl.id] = Date.now();
    news.push(`✨ Nouvel appel insolite dans le carnet : ${tpl.titre} (${Object.keys(p.rare).length}/${RARES().length})`);
  }
  if (m.note >= 12 && m.domaine) {
    const c = (p.stats.okByDomain[m.domaine] = (p.stats.okByDomain[m.domaine] || 0) + 1);
    const t = TIERS.find((x) => x.n === c);
    if (t && !p.medals[`${m.domaine}:${t.id}`]) { p.medals[`${m.domaine}:${t.id}`] = Date.now(); news.push(`${t.icon} Médaille ${t.label} — ${m.domaine}`); }
  }
  const s = streakUpdate(p); if (s) news.push(s);
  CAL.useBoost(p); // cet appel a profité du double XP du calendrier
  const cal = CAL.claimDay(p); news.push(...cal); // cadeau du calendrier de présence (1 fois par jour)
  if (cal.length) bus.emit('money', p.money);
  if (m.note >= 15 && (p.colisGuaranteed || chance(0.25))) { p.colisGuaranteed = false; p.parcels++; news.push('📦 Le chef vous a laissé un colis ! Ouvrez-le dans 🎁 Récompenses.'); }
  save();
  return news;
}

// ---------- Examens de grade ----------
export const EXAM_GAP = 5;
export function examStatus() {
  const p = state(), next = P.nextGrade();
  const done = p.stats.missions - (p.exam.lastAt || 0);
  if (p.admin) return { next, ready: !!next, left: 0, admin: true }; // mode administrateur : examens à la suite
  return { next, ready: !!next && done >= EXAM_GAP, left: Math.max(0, EXAM_GAP - done) };
}
// Chaque examen a ses propres questions (niveau = grade visé, de plus en plus dur) : jamais une question
// d'un autre examen. Les réponses sont mélangées à chaque fois (la bonne n'est pas toujours au même endroit).
export function examQuestions(target = P.rank() + 1) {
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const lvl = Math.min(Math.max(target, 1), Math.max(...QUESTIONS.map((q) => q.n)));
  return shuffle(QUESTIONS.filter((q) => q.n === lvl)).slice(0, 8).map((q) => {
    const order = shuffle(q.r.map((_, k) => k));
    return { ...q, r: order.map((k) => q.r[k]), ok: order.indexOf(q.ok) };
  });
}
export function finishExam(score, total) {
  const p = state(), next = P.nextGrade();
  const passed = score >= Math.ceil(total * 0.75);
  p.exam.lastAt = p.stats.missions;
  p.exam.history.unshift({ grade: next?.nom, score, total, passed, at: Date.now() });
  if (passed && next) { p.rank = P.rank() + 1; p.diplomas[p.rank] = Date.now(); }
  save(); bus.emit('profile', p);
  return passed;
}

// ---------- Documents à imprimer (diplôme, rapport du mois) ----------
function printDoc(title, body) {
  const w = window.open('', '_blank');
  if (!w) { toast('Autorisez les fenêtres pour imprimer (ou enregistrer en PDF).', 'warn'); return; }
  w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><style>
    body{font-family:Georgia,serif;margin:0;padding:30px;color:#1c2333}
    .doc{border:10px double #8a1c1c;padding:40px 50px;max-width:900px;margin:auto;text-align:center}
    h1{font-size:38px;margin:10px 0;color:#8a1c1c;letter-spacing:2px} h2{font-weight:normal;margin:6px 0}
    .name{font-size:34px;font-weight:bold;margin:18px 0} .small{color:#555;font-size:14px} table{margin:16px auto;border-collapse:collapse}
    td,th{border:1px solid #bbb;padding:6px 12px;text-align:left;font-family:Arial,sans-serif;font-size:14px} .left{text-align:left}
    .sign{display:flex;justify-content:space-between;margin-top:40px;font-style:italic} @media print{button{display:none}}
  </style></head><body><div class="doc">${body}</div><p style="text-align:center"><button onclick="print()">🖨 Imprimer / enregistrer en PDF</button></p></body></html>`);
  w.document.close();
  setTimeout(() => { try { w.print(); } catch {} }, 400);
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fdate = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export function printDiploma(r) {
  const p = state(), g = P.GRADES[r];
  printDoc(`Diplôme — ${g.nom}`, `<div class="small">URGENCE 18 · Centre de traitement de l'alerte (fictif)</div>
    <h1>DIPLÔME</h1><h2>de ${esc(g.nom)}</h2><p>Il est attesté que</p><div class="name">${esc(p.name)}</div>
    <p>matricule <b>${esc(account?.matricule || '—')}</b>, a obtenu le grade de <b>${esc(g.nom)}</b><br>le ${fdate(p.diplomas[r] || Date.now())}.</p>
    <p class="small">${esc(RESP[r] || '')}</p>
    <div class="sign"><span>Le chef de salle</span><span>Le directeur du centre</span></div>
    <p class="small" style="margin-top:30px">Document de jeu, sans valeur officielle.</p>`);
}
// Tous les grades déjà atteints ont leur diplôme (même ceux obtenus avant l'enregistrement des dates)
export const diplomasOwned = () => P.GRADES.map((g, i) => i).filter((i) => i <= P.rank());
export function printAllDiplomas() {
  const p = state();
  const one = (r) => { const g = P.GRADES[r]; return `<div class="small">URGENCE 18 · Centre de traitement de l'alerte (fictif)</div>
    <h1>DIPLÔME</h1><h2>de ${esc(g.nom)}</h2><p>Il est attesté que</p><div class="name">${esc(p.name)}</div>
    <p>matricule <b>${esc(account?.matricule || '—')}</b>, a obtenu le grade de <b>${esc(g.nom)}</b><br>le ${fdate(p.diplomas[r] || Date.now())}.</p>
    <p class="small">${esc(RESP[r] || '')}</p><div class="sign"><span>Le chef de salle</span><span>Le directeur du centre</span></div>
    <p class="small" style="margin-top:30px">Document de jeu, sans valeur officielle.</p>`; };
  printDoc('Mes diplômes', diplomasOwned().map(one).join('<div style="page-break-after:always"></div>'));
}export async function monthReport(offset = 0) {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - offset);
  const key = d.toLocaleDateString('sv-SE').slice(0, 7);
  const ms = (await P.listMissions()).filter((m) => new Date(m.date).toLocaleDateString('sv-SE').slice(0, 7) === key);
  const avg = ms.length ? (ms.reduce((a, m) => a + m.note, 0) / ms.length).toFixed(1) : '—';
  const best = [...ms].sort((a, b) => b.note - a.note)[0];
  const by = {}; for (const m of ms) { by[m.domaine] ||= { n: 0, s: 0 }; by[m.domaine].n++; by[m.domaine].s += m.note; }
  return { key, label: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), ms, avg, best, by, xp: ms.reduce((a, m) => a + (m.xp || 0), 0), rare: ms.filter((m) => byId[m.scenario]?.rare).length };
}
export async function printMonthReport(offset = 0) {
  const r = await monthReport(offset), p = state();
  printDoc(`Rapport — ${r.label}`, `<div class="small">URGENCE 18 · Centre de traitement de l'alerte (fictif)</div>
    <h1 style="font-size:30px">Rapport de fin de mois</h1><h2>${esc(r.label)}</h2>
    <p>Opérateur : <b>${esc(p.name)}</b> · ${esc(P.grade().nom)} · matricule ${esc(account?.matricule || '—')}</p>
    <table><tr><th>Interventions</th><td>${r.ms.length}</td></tr><tr><th>Note moyenne</th><td>${r.avg}/20</td></tr><tr><th>XP gagnée</th><td>${r.xp}</td></tr><tr><th>Appels insolites</th><td>${r.rare}</td></tr></table>
    ${Object.keys(r.by).length ? `<table><tr><th>Domaine</th><th>Interventions</th><th>Moyenne</th></tr>${Object.entries(r.by).map(([d, x]) => `<tr><td>${esc(d)}</td><td>${x.n}</td><td>${(x.s / x.n).toFixed(1)}</td></tr>`).join('')}</table>` : ''}
    ${r.best ? `<p class="left"><b>Meilleure intervention :</b> ${esc(r.best.titre)} — ${r.best.note}/20, le ${fdate(r.best.date)}${r.best.adresse ? ` (${esc(r.best.adresse)})` : ''}.</p>` : '<p>Aucune intervention ce mois-ci.</p>'}
    <div class="sign"><span>Le chef de salle</span><span>Visa</span></div>`);
}

// =====================================================================
// Écran « Récompenses »
// =====================================================================
const section = (title, ...kids) => el('div', { class: 'rw-sec' }, el('h3', {}, title), ...kids);
function wheelView(redraw) {
  const n = WHEEL.length, step = 360 / n;
  const disc = el('div', { class: 'wheel-disc', style: `background:conic-gradient(${WHEEL.map((s, i) => `${s.color} ${i * step}deg ${(i + 1) * step}deg`).join(',')})` },
    ...WHEEL.map((s, i) => { const a = ((i + 0.5) * step - 90) * Math.PI / 180; return el('span', { class: 'wheel-ico', style: `left:${50 + 36 * Math.cos(a)}%;top:${50 + 36 * Math.sin(a)}%`, title: s.label }, s.icon); }));
  const out = el('div', { class: 'wheel-out' }, todayBuffs().length ? `Aujourd'hui : ${todayBuffs().map((id) => WHEEL.find((w) => w.id === id)?.label).join(', ')}` : '');
  const btn = el('button', { class: 'btn primary', disabled: !canSpin() || null }, freeSpin() ? '🎡 Tourner la roue' : state().items.spin > 0 ? `🎡 Tourner (tour bonus : ${state().items.spin})` : 'Déjà tournée aujourd\'hui — revenez demain');
  btn.onclick = () => {
    const i = spin(); if (i == null) return;
    btn.disabled = true;
    disc.style.transition = 'transform 3.2s cubic-bezier(.17,.67,.2,1)';
    disc.style.transform = `rotate(${360 * 6 - (i + 0.5) * step}deg)`;
    setTimeout(() => { const s = WHEEL[i]; out.textContent = `${s.icon} ${s.label} ! ${s.desc}`; toast(`🎡 ${s.label} : ${s.desc}`, 'ok', 6000); setTimeout(redraw, 2500); }, 3300);
  };
  return el('div', { class: 'wheel-box' }, el('div', { class: 'wheel-wrap' }, el('div', { class: 'wheel-pin' }, '▼'), disc), el('div', {}, btn, out,
    el('ul', { class: 'muted small wheel-legend' }, ...WHEEL.map((s) => el('li', {}, `${s.icon} ${s.label} : ${s.desc}`)))));
}

// ---------- Calendrier de présence ----------
export function printLoyalty() {
  const p = state();
  printDoc('Diplôme — Un an de garde', `<div class="small">URGENCE 18 · Centre de traitement de l'alerte (fictif)</div>
    <h1>DIPLÔME D'HONNEUR</h1><h2>Un an de garde</h2><p>Il est attesté que</p><div class="name">${esc(p.name)}</div>
    <p>matricule <b>${esc(account?.matricule || '—')}</b>, a assuré <b>${CAL.calState(p).n} jours de garde</b><br>et reçoit le titre de <b>${esc(CAL.TITLES.gardien)}</b> le ${fdate(p.titles.gardien || Date.now())}.</p>
    <div class="sign"><span>Le chef de salle</span><span>Le directeur du centre</span></div>
    <p class="small" style="margin-top:30px">Document de jeu, sans valeur officielle.</p>`);
}
// Bouton « Récupérer mon cadeau » (V3) : le cadeau se prend d'un clic, plus besoin de finir un appel.
export function claimGift(redraw) {
  const p = state(), msgs = CAL.claimDay(p);
  if (!msgs.length) return false;
  save(); bus.emit('money', p.money);
  for (const m of msgs) toast(m, 'ok', 7000);
  redraw?.();
  return true;
}
function calendarView(redraw) {  const p = state(), c = CAL.calState(p), done = CAL.claimedToday(p), next = CAL.pendingDay(p);
  const first = done ? c.n + 1 : next; // les 7 prochains cadeaux à venir
  const days = Array.from({ length: 7 }, (_, k) => first + k);
  const cell = (n) => {
    const g = CAL.dayGifts(n), big = g.length > 1;
    return el('div', { class: `cal-day ${big ? 'big' : ''} ${n === next && !done ? 'today' : ''}`, title: g.map((x) => x.label).join(' + ') },
      el('small', {}, n === next && !done ? 'Aujourd\'hui' : `Jour ${n}`), el('span', { class: 'cal-ico' }, g.map((x) => x.icon).join('')),
      el('small', { class: 'cal-lbl' }, big ? g.slice(1).map((x) => x.label).join(' + ') : g[0].label));
  };
  const nb = CAL.nextBig(done ? c.n : c.n);
  const left = nb.day - c.n;
  const owned = Object.keys(p.titles).filter((k) => CAL.TITLES[k]);
  const titleSel = owned.length ? (() => {
    const s = el('select', {}, el('option', { value: '' }, 'Aucun titre affiché'), ...owned.map((k) => el('option', { value: k, selected: p.title === k || null }, CAL.TITLES[k])));
    s.addEventListener('change', () => { p.title = s.value || null; save(); bus.emit('profile', p); });
    return el('div', { class: 'form-row' }, el('label', {}, '🏷 Titre affiché à côté du nom'), s);
  })() : null;
  const ins = Object.values(p.insignes);
  const v = p.vouchers || {};
  return section('📅 Calendrier de présence',
    done ? el('p', {}, `✅ Cadeau du jour ${c.n} récupéré. Revenez demain pour le jour ${c.n + 1} !`)
      : el('div', { class: 'cal-claim' }, el('button', { class: 'btn primary', onclick: () => claimGift(redraw) }, `🎁 Récupérer mon cadeau du jour ${next}`), el('span', { class: 'small' }, `  ${CAL.dayGifts(next).map((x) => `${x.icon} ${x.label}`).join(' + ')}`)),
    el('div', { class: 'cal-strip' }, ...days.map(cell)),
    el('p', { class: 'small' }, `⏳ Encore ${left} jour${left > 1 ? 's' : ''} de garde avant le jour ${nb.day} : `, el('b', {}, nb.gifts.map((x) => `${x.icon} ${x.label}`).join(' + '))),
    (v.engin || 0) + (v.HELI || 0) > 0 ? el('p', { class: 'small' }, `🎟 Bon${(v.engin || 0) + (v.HELI || 0) > 1 ? 's' : ''} cadeau à utiliser dans 🛒 Acheter des unités : `, el('b', {}, [v.engin ? `${v.engin} engin au choix (VSAV, VL ou ambulance)` : '', v.HELI ? `${v.HELI} hélicoptère` : ''].filter(Boolean).join(', '))) : null,
    titleSel,
    ins.length ? el('div', { class: 'cal-ins' }, ...ins.map((x) => el('span', { class: 'medal got', title: `Obtenu le ${new Date(x.at).toLocaleDateString('fr-FR')}` }, `🎖 ${x.label}`))) : null,
    p.titles.gardien ? el('button', { class: 'btn sm', onclick: printLoyalty }, '📜 Imprimer le diplôme d\'un an de garde') : null,
    el('p', { class: 'muted small' }, `Jours de garde : ${c.n}. Un jour manqué ne remet rien à zéro : le calendrier reprend là où vous en étiez.`));
}

export function showRewards() {
  const p = state();
  const redraw = () => showRewards();
  const sea = SEASONS[currentSeason()];
  const flame = streakNow();
  const ex = examStatus();
  const found = RARES().filter((s) => p.rare[s.id]).length;
  const content = el('div', { class: 'rewards' },
    el('button', { class: 'btn ghost close', onclick: ui.hideModal }, '✕'),
    el('h2', {}, '🎁 Récompenses'),
    el('p', { class: 'muted' }, `${sea.icon} Saison : ${sea.label} — les appels de saison arrivent plus souvent.`),
    calendarView(redraw),
    el('div', { class: 'rw-grid' },
      section('🔥 Série de gardes',
        el('div', { class: 'flame' }, el('b', {}, `${flame}`), ` jour${flame > 1 ? 's' : ''} d'affilée`),
        el('p', { class: 'muted small' }, `Record : ${p.streak.best} jours. Une intervention par jour suffit. Un jour de repos par semaine ne casse pas la série${p.streak.restWeek === weekKey() ? ' (déjà utilisé cette semaine)' : ''}.`),
        el('div', { class: 'medal-row' }, ...[7, 30, 100].map((k) => el('span', { class: `medal ${p.medals[`flamme:${k}`] ? 'got' : ''}`, title: `${k} jours d'affilée` }, `🔥 ${k} j`)))),
      section('📦 Colis du chef',
        p.parcels > 0 ? el('button', { class: 'btn primary', onclick: () => { const r = openParcel(); if (r) { toast(r.text, 'ok', 7000); redraw(); } } }, `Ouvrir le colis (${p.parcels})`) : el('p', { class: 'muted small' }, 'Pas de colis pour le moment. Le chef en laisse parfois un après une intervention à 15/20 ou plus.'),
        p.notes.length ? el('details', {}, el('summary', {}, `📝 Mots du chef (${p.notes.length})`), ...p.notes.slice(0, 10).map((n) => el('p', { class: 'small' }, `« ${n.text} » — ${new Date(n.at).toLocaleDateString('fr-FR')}`))) : null),
      section('🎒 Mon sac',
        el('div', { class: 'bag' },
          el('div', {}, el('b', {}, `💡 Joker conseil × ${p.items.joker}`), el('small', { class: 'muted' }, 'Pendant un appel : bouton « 💡 Joker » dans la barre de l\'appel.')),
          el('div', {}, el('b', {}, `🚒 Renfort express × ${p.items.express}`), el('small', { class: 'muted' }, 'Pendant un appel : les engins partent tout de suite.')),
          el('div', {}, el('b', {}, `☕ Pause café × ${p.items.cafe}`), el('small', { class: 'muted' }, 'Plus de nouveaux appels pendant 2 minutes.'),
            p.items.cafe > 0 ? el('button', { class: 'btn sm', disabled: !G.mode || G.cafeUntil || null, onclick: () => { if (useCafe()) { toast('☕ Pause café : pas de nouvel appel pendant 2 minutes.', 'ok'); redraw(); } } }, G.cafeUntil ? 'En cours…' : 'Prendre un café') : null),
          el('div', {}, el('b', {}, `🎡 Tour de roue bonus × ${p.items.spin}`)),
          p.xpBoost > 0 ? el('div', {}, el('b', {}, `⭐ Double XP : encore ${p.xpBoost} appel${p.xpBoost > 1 ? 's' : ''}`), el('small', { class: 'muted' }, 'Cadeau du calendrier : l\'XP des prochains appels est doublée.')) : null,
          p.forceRare ? el('div', {}, el('b', {}, '✨ Appel insolite garanti'), el('small', { class: 'muted' }, 'Le prochain appel du mode libre sera insolite.')) : null)),
      section('🎓 Examen de grade',
        el('p', {}, `Grade actuel : `, el('b', {}, P.grade().nom)),
        ex.next ? el('p', { class: 'small' }, `Prochain grade : ${ex.next.nom} — ${RESP[P.rank() + 1]}`) : el('p', { class: 'small' }, 'Vous avez atteint le plus haut grade. Bravo !'),
        ex.next ? el('button', { class: 'btn primary', disabled: !ex.ready || null, onclick: () => startExam() }, ex.ready ? '📝 Passer l\'examen (8 questions)' : `Encore ${ex.left} appel${ex.left > 1 ? 's' : ''} résolu${ex.left > 1 ? 's' : ''} avant de pouvoir le passer`) : null,
        el('p', { class: 'muted small' }, ex.admin ? '🔑 Mode administrateur : vous pouvez passer les examens à la suite, sans appels entre deux. Il faut toujours 6 bonnes réponses sur 8.' : `Il faut ${EXAM_GAP} appels résolus entre deux tentatives. Réussite : 6 bonnes réponses sur 8.`),
        p.exam.history.length ? el('details', {}, el('summary', {}, 'Mes examens'), ...p.exam.history.slice(0, 8).map((h) => el('p', { class: 'small' }, `${new Date(h.at).toLocaleDateString('fr-FR')} — ${h.grade} : ${h.score}/${h.total} ${h.passed ? '✅ réussi' : '❌ raté'}`))) : null),
      section('🎡 Roue de la garde (une fois par jour)', wheelView(redraw)),
      section('🏅 Médailles',
        el('p', { class: 'muted small' }, 'Interventions réussies (12/20 ou plus) par type : 3 = bronze, 10 = argent, 25 = or.'),
        ...DOMAINS.map((d) => { const n = p.stats.okByDomain[d] || 0; return el('div', { class: 'medal-row' }, el('span', { class: 'medal-dom' }, `${d} (${n})`), ...TIERS.map((t) => el('span', { class: `medal ${p.medals[`${d}:${t.id}`] ? 'got' : ''}`, title: `${t.n} interventions réussies` }, `${t.icon}`))); })),
      section(`✨ Carnet des appels insolites (${found}/${RARES().length})`,
        el('div', { class: 'carnet' }, ...RARES().map((s) => el('div', { class: `rare ${p.rare[s.id] ? 'got' : ''}` },
          el('span', { class: 'rare-ico' }, p.rare[s.id] ? s.emoji : '❔'), el('b', {}, p.rare[s.id] ? s.titre : '???'),
          el('small', { class: 'muted' }, p.rare[s.id] ? `Trouvé le ${new Date(p.rare[s.id]).toLocaleDateString('fr-FR')}` : 'Pas encore trouvé')))),
        el('p', { class: 'muted small' }, 'Ils tombent au hasard en garde, et sont toujours jouables dans « Missions → Appels insolites ».')),
      section(`📜 Mes diplômes (${diplomasOwned().length}/${P.GRADES.length + (p.titles?.gardien ? 1 : 0)})`,
        el('p', { class: 'muted small' }, 'Tous les diplômes que vous avez obtenus. Cliquez sur « Réimprimer » pour les imprimer à nouveau (ou les enregistrer en PDF).'),
        el('div', { class: 'dip-list' }, ...P.GRADES.map((g, i) => {
          const got = i <= P.rank();
          return el('div', { class: `dip ${got ? 'got' : ''}` }, el('span', { class: 'dip-ico' }, got ? '🎓' : '🔒'),
            el('div', {}, el('b', {}, g.nom), el('small', { class: 'muted' }, got ? (p.diplomas[i] ? `Obtenu le ${fdate(p.diplomas[i])}` : 'Obtenu') : 'Pas encore obtenu : réussissez l\'examen de grade')),
            got ? el('button', { class: 'btn sm', onclick: () => printDiploma(i) }, '🖨 Réimprimer') : null);
        }),
        p.titles?.gardien ? el('div', { class: 'dip got' }, el('span', { class: 'dip-ico' }, '🏅'), el('div', {}, el('b', {}, 'Diplôme d\'honneur — un an de garde'), el('small', { class: 'muted' }, `Obtenu le ${fdate(p.titles.gardien)}`)),
          el('button', { class: 'btn sm', onclick: printLoyalty }, '🖨 Réimprimer')) : null),
        diplomasOwned().length > 1 ? el('div', { class: 'docs' }, el('button', { class: 'btn sm', onclick: printAllDiplomas }, '🖨 Imprimer tous mes diplômes')) : null,
        el('div', { class: 'docs' }, el('button', { class: 'btn sm', onclick: () => printMonthReport(0) }, '📄 Rapport de ce mois'), el('button', { class: 'btn sm', onclick: () => printMonthReport(1) }, '📄 Rapport du mois dernier')))));
  ui.showModal(content);
}

function startExam() {
  const qs = examQuestions(), next = P.nextGrade();
  let i = 0, score = 0;
  const box = el('div', { class: 'exam' });
  const draw = () => {
    if (i >= qs.length) {
      const passed = finishExam(score, qs.length);
      box.replaceChildren(...[el('h2', {}, passed ? '🎉 Examen réussi !' : '❌ Examen raté'),
        el('p', {}, `${score}/${qs.length} bonnes réponses.`),
        passed ? el('p', {}, `Vous êtes maintenant `, el('b', {}, next.nom), `. ${RESP[P.rank()]}`) : el('p', {}, state().admin ? 'Il fallait 6 bonnes réponses. Mode administrateur : vous pouvez le repasser tout de suite.' : `Il fallait 6 bonnes réponses. Vous pourrez le repasser après ${EXAM_GAP} appels résolus.`),
        state().admin && examStatus().ready ? el('button', { class: 'btn primary', onclick: () => startExam() }, passed ? `📝 Examen suivant : ${P.nextGrade().nom}` : '📝 Repasser l\'examen') : null,
        passed ? el('button', { class: 'btn primary', onclick: () => printDiploma(P.rank()) }, '🎓 Imprimer mon diplôme') : null,
        el('button', { class: 'btn', onclick: () => showRewards() }, 'Retour aux récompenses')].filter(Boolean));
      if (passed) toast(`🎖 Promotion : ${next.nom} !`, 'ok', 7000);
      return;
    }
    const q = qs[i];
    box.replaceChildren(el('h2', {}, `📝 Examen : ${next.nom}`), el('p', { class: 'muted' }, `Question ${i + 1} / ${qs.length} · difficulté ${'★'.repeat(qs[i].n)}${'☆'.repeat(6 - qs[i].n)}`), el('h3', {}, q.q),
      el('div', { class: 'exam-ans' }, ...q.r.map((a, k) => el('button', { class: 'btn', onclick: (e) => {
        const good = k === q.ok; if (good) score++;
        for (const b of box.querySelectorAll('.exam-ans button')) b.disabled = true;
        e.currentTarget.classList.add(good ? 'ok' : 'ko');
        box.querySelectorAll('.exam-ans button')[q.ok].classList.add('ok');
        setTimeout(() => { i++; draw(); }, good ? 700 : 1600);
      } }, a))));
  };
  draw();
  ui.showModal(el('div', {}, el('button', { class: 'btn ghost close', onclick: () => { if (i >= qs.length) { ui.hideModal(); return; } if (confirm('Abandonner l\'examen ? Il comptera comme raté.')) { i = qs.length; score = 0; draw(); ui.hideModal(); } } }, '✕'), box));
}
