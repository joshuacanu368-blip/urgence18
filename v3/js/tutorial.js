// Didacticiel : visite guidée de l'écran, pas à pas, qu'on peut passer à tout moment.
//  - nouveau compte : on propose le didacticiel complet (« Oui » ou « Passer ») ;
//  - après chaque mise à jour : on propose une petite visite des nouveautés (« Voir » ou « Passer ») ;
//  - les deux se relancent quand on veut depuis l'aide (❓).
import { el } from './util.js';

const KEY = (id) => `u3-tuto:${id || 'local'}`;
const read = (id) => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };
const save = (id, st) => { try { localStorage.setItem(KEY(id), JSON.stringify(st)); } catch { /* rien */ } };

// compare « 3.10.0 » et « 3.9.2 »
export const cmpVersion = (a, b) => { const x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };

// ---------- Didacticiel complet ----------
// view : onglet à ouvrir sur téléphone (Appels, Appel, Fiche, Carte, Radio) ; only : 'pc' ou 'tel' ; m : texte pour téléphone
export const FULL = [
  { title: '👋 Bienvenue au CTA-CODIS', text: 'Vous êtes opérateur au centre de traitement de l\'alerte. Votre travail : décrocher les appels, comprendre ce qui se passe, trouver l\'adresse, remplir la fiche et envoyer les bons secours. Ce didacticiel vous montre chaque partie de l\'écran. Vous pouvez le passer à tout moment.' },
  { sel: '#mnav', only: 'tel', title: '📱 Les onglets du bas', text: 'Sur téléphone, l\'écran est partagé en onglets : Appels, Appel (la conversation), Fiche, Carte et Radio. Touchez un onglet pour passer de l\'un à l\'autre. Un point rouge signale un appel qui sonne ou un message radio.' },
  { sel: '#topbar', title: 'La barre du haut', text: 'Votre poste (112, 18, 17 ou 15), l\'heure du jeu, la saison et les réglages. Tout reste utilisable même avant de commencer une partie.' },
  { sel: '#btnChangePoste', title: 'Changer de poste', text: 'Pour revenir à l\'écran du début et choisir un autre poste ou un autre mode (libre, missions, examens…).' },
  { sel: '#btnCalls', title: '📵 Stop appels', text: 'Plus de nouveaux appels, mais les engins, la radio et les interventions continuent. Pratique pour gérer la radio tranquillement.' },
  { sel: '#btnPause', title: '⏸ Pause du jeu', text: 'Tout s\'arrête : appels, engins, radio. Appuyez de nouveau pour reprendre.' },
  { sel: '#btnRewards', title: '🎁 Récompenses', text: 'La roue, les colis du chef, les examens, les médailles et votre carnet.' },
  { sel: '#btnSettings', title: '⚙ Réglages', text: 'Volume, voix, micro, remplissage automatique de la fiche… Sur ordinateur, c\'est à vous de remplir la fiche (seule l\'adresse se remplit toute seule).', m: 'Volume, voix, micro, remplissage automatique de la fiche… Sur téléphone, la fiche se remplit toute seule pendant l\'appel (vous pouvez la corriger).' },
  { sel: '#queue', view: 'appels', title: '☎ La téléphonie', text: 'Les appels arrivent ici et clignotent en rouge. Cliquez sur « Décrocher » (ou touche F4). Le bouton « Recevoir un appel » en fait sonner un tout de suite.', m: 'Onglet « Appels » : les appels arrivent ici et clignotent en rouge. Touchez « Décrocher ». Le bouton « Recevoir un appel » en fait sonner un tout de suite.' },
  { sel: '#center', view: 'conv', title: '💬 La communication', text: 'Vous parlez avec l\'appelant : au micro (🎙, touche F2) ou au clavier. Posez vos questions avec vos mots : il comprend. Les informations importantes s\'affichent au fur et à mesure.', m: 'Onglet « Appel » : vous parlez avec l\'appelant au micro (🎙) ou au clavier. Posez vos questions avec vos mots : il comprend. Les informations importantes s\'affichent au fur et à mesure.' },
  { sel: '[data-tab="loc"]', view: 'conv', title: '📍 La localisation', text: 'Les morceaux d\'adresse dits par l\'appelant sont repérés. Lancez la recherche, vérifiez, puis « Valider » : le point apparaît sur la carte et l\'adresse se met dans la fiche. Faites toujours répéter l\'adresse !' },
  { sel: '#fiche', view: 'fiche', title: '📋 La fiche', text: 'La fiche de traitement de l\'alerte : motif, victimes, gravité, douleur de 0 à 10, étage, digicode… Remplissez-la pendant l\'appel. Après avoir raccroché, vous avez 2 minutes pour la finir et la transmettre.', m: 'Onglet « Fiche » : motif, victimes, gravité, douleur de 0 à 10, étage, digicode… Sur téléphone, elle se remplit toute seule pendant l\'appel ; vérifiez-la et corrigez si besoin. Après avoir raccroché, vous avez 2 minutes pour la transmettre.' },
  { sel: '#mapWrap', view: 'carte', title: '🗺 La carte', text: 'Vos casernes, les engins qui roulent et les interventions. Le bouton « 🖥 2e écran » met la carte sur un deuxième écran : ici, vous aurez alors le tableau de toutes les unités.', m: 'Onglet « Carte » : vos casernes, les engins qui roulent et les interventions. Deux doigts pour zoomer.' },
  { sel: '#btnPropose', view: 'carte', title: '⚡ Les moyens', text: 'Choisissez les engins dans la liste (ou « ⚡ Proposition » pour une suggestion), puis « Engager ». Un clic sur 🎥 sur une intervention la montre en 3D, en temps réel.' },
  { sel: '#bottom', view: 'radio', title: '📻 La radio', text: 'Les équipes vous parlent ici : départs, arrivées, bilans, demandes de renfort. Répondez « Reçu », accordez ou refusez les renforts. Maintenez « Parler » (F3) pour leur parler. Les canaux Inter racontent l\'intervention en direct.', m: 'Onglet « Radio » : départs, arrivées, bilans, demandes de renfort. Répondez « Reçu », accordez ou refusez les renforts. Les canaux Inter racontent l\'intervention en direct.' },
  { sel: '#btnPtt', view: 'radio', title: '🎙 Parler à la radio', text: 'Maintenez le bouton, parlez, relâchez. Vous pouvez aussi écrire dans la case à côté. Le bouton « 📻 Téléphone » transforme votre téléphone en radio portative.' },
  { sel: '#notifLog', view: 'radio', title: '🗒 La main courante', text: 'Tout ce qui se passe y est noté, avec l\'heure. Elle est gardée même après avoir quitté le jeu (bouton « 📜 Historique ») et ne peut pas être supprimée : elle s\'efface seule au bout de 10 ans.' },
  { sel: '#btnHelp', telSel: '#btnSettings', view: 'appels', title: '❓ L\'aide', text: 'L\'aide complète, et de quoi relancer ce didacticiel ou revoir les nouveautés quand vous voulez. Bonne garde !', m: 'L\'aide, le didacticiel et les nouveautés se retrouvent dans les Réglages (⚙, en haut à droite). Bonne garde !' },
];

// ---------- Nouveautés de chaque version ----------
export const NEWS = {
  '3.8.0': [
    { sel: '#btnCalls', title: 'Deux boutons de pause', text: '« 📵 Stop appels » arrête seulement les nouveaux appels ; « ⏸ Pause du jeu » arrête tout.' },
    { sel: '#fiche', view: 'fiche', only: 'pc', title: 'La fiche sur ordinateur', text: 'Sur ordinateur, c\'est à vous de remplir la fiche. Seule l\'adresse se remplit toute seule quand l\'appelant la donne ou quand vous la validez. Vous pouvez aussi la taper vous-même.' },
    { sel: '#fiche', view: 'fiche', only: 'tel', title: 'La fiche sur téléphone', text: 'Sur téléphone, la fiche continue de se remplir toute seule pendant l\'appel. Vous pouvez aussi taper l\'adresse vous-même.' },
    { sel: '#mapWrap', view: 'carte', title: '3D façon jeu vidéo', text: 'Dans la vue 3D (🎥 sur une intervention) : ciel, reflets, gyrophares qui brillent, et une qualité qui s\'adapte pour rester fluide.' },
  ],
  '3.9.0': [
    { sel: '#btnScreen2', view: 'carte', only: 'pc', title: '🖥 Carte sur un 2e écran', text: 'La carte s\'ouvre dans sa propre fenêtre, pour un deuxième écran. Ici, le tableau de toutes les unités la remplace : disponibles, engagées, sur quelle intervention, ce qu\'elles font.' },
    { sel: '#chanBar', view: 'radio', title: 'Radio des interventions en direct', text: 'Sur les canaux Inter, les équipes racontent l\'intervention : suspect en fuite, interpellation, périmètre bouclé, feu maîtrisé… et parfois un bouton d\'alerte avec une vraie demande de renfort.' },
    { sel: '#btnMcHist', view: 'radio', title: '📜 Historique', text: 'La main courante et la radio sont gardées même après avoir quitté le jeu. L\'historique radio peut être supprimé, la main courante non.' },
  ],
  '3.10.0': [
    { sel: '#btnHelp', telSel: '#btnSettings', view: 'appels', title: '🎓 Didacticiel', text: 'Un didacticiel complet est disponible, et après chaque mise à jour une petite visite des nouveautés. On peut toujours les passer, et les relancer depuis l\'aide (❓).', m: 'Un didacticiel complet est disponible, et après chaque mise à jour une petite visite des nouveautés. On peut toujours les passer, et les relancer depuis les Réglages (⚙).' },
  ],
  '3.10.1': [
    { sel: '#mnav', only: 'tel', title: '📱 Didacticiel sur téléphone', text: 'Le didacticiel et les nouveautés marchent aussi sur téléphone : à chaque étape, le bon onglet s\'ouvre tout seul.' },
  ],
};export function newsSince(seen, current) {
  return Object.keys(NEWS).filter((v) => cmpVersion(v, seen) > 0 && cmpVersion(v, current) <= 0).sort(cmpVersion).flatMap((v) => NEWS[v].map((s) => ({ ...s, ver: v })));
}

// ---------- Visite guidée (projecteur sur l'élément + bulle) ----------
let running = null;
export const touring = () => !!running;
const phone = () => window.matchMedia('(max-width: 900px)').matches;
let viewHook = null; // fourni par l'appli : ouvre un onglet sur téléphone
export function setTourView(fn) { viewHook = fn; }
export function runTour(all, { title = 'Didacticiel', onEnd = () => {} } = {}) {
  const tel = phone();
  const steps = all.filter((s) => !s.only || s.only === (tel ? 'tel' : 'pc')).map((s) => (tel ? { ...s, text: s.m || s.text, sel: s.telSel || s.sel } : s));
  if (running || !steps.length) return;
  document.body.classList.add('touring');
  const hole = el('div', { class: 'tour-hole' });
  const bubble = el('div', { class: 'tour-bubble', role: 'dialog', 'aria-live': 'polite' });
  const veil = el('div', { class: 'tour' }, hole, bubble);
  document.body.append(veil);
  let i = 0;
  const visible = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(e).visibility !== 'hidden'; };
  const place = () => {
    const s = steps[i], t = s.sel ? document.querySelector(s.sel) : null, ok = visible(t);
    if (ok) {
      const r = t.getBoundingClientRect(), p = 6;
      Object.assign(hole.style, { display: 'block', left: `${r.left - p}px`, top: `${r.top - p}px`, width: `${r.width + 2 * p}px`, height: `${r.height + 2 * p}px` });
      const bw = Math.min(380, innerWidth - 24); bubble.style.width = `${bw}px`;
      const bh = bubble.offsetHeight || 180;
      let top = r.bottom + 14; if (top + bh > innerHeight - 10) top = r.top - bh - 14; if (top < 10) top = Math.max(10, Math.min(innerHeight - bh - 10, r.top + 10));
      const left = Math.max(12, Math.min(innerWidth - bw - 12, r.left + r.width / 2 - bw / 2));
      Object.assign(bubble.style, { left: `${left}px`, top: `${top}px`, transform: 'none' });
    } else {
      hole.style.display = 'none'; // élément absent (ex. sur téléphone) : bulle au milieu
      bubble.style.width = `${Math.min(420, innerWidth - 24)}px`;
      Object.assign(bubble.style, { left: '50%', top: '50%', transform: 'translate(-50%,-50%)' });
    }
    veil.classList.toggle('dim', !ok);
  };
  const draw = () => {
    const s = steps[i], last = i === steps.length - 1;
    if (tel && s.view && viewHook) viewHook(s.view);
    bubble.innerHTML = '';
    bubble.append(
      el('div', { class: 'tour-step' }, `${title}${s.ver ? ` · version ${s.ver}` : ''} — ${i + 1} / ${steps.length}`),
      el('h3', {}, s.title), el('p', {}, s.text),
      el('div', { class: 'tour-btns' },
        el('button', { class: 'btn ghost sm', onclick: () => end(false) }, 'Passer'),
        el('span', { class: 'sp' }),
        i > 0 ? el('button', { class: 'btn sm', onclick: () => { i--; draw(); } }, '◀ Précédent') : null,
        el('button', { class: 'btn sm primary', onclick: () => { if (last) end(true); else { i++; draw(); } } }, last ? 'Terminer ✔' : 'Suivant ▶')));
    const t = s.sel && document.querySelector(s.sel); if (t?.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    place(); requestAnimationFrame(place); setTimeout(place, 150);
    bubble.querySelector('.primary')?.focus({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); end(false); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); if (i === steps.length - 1) end(true); else { i++; draw(); } }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); i--; draw(); }
  };
  function end(done) {
    removeEventListener('resize', place); removeEventListener('keydown', onKey, true);
    veil.remove(); document.body.classList.remove('touring'); running = null;
    if (tel && viewHook) viewHook('appels'); // on revient au premier onglet
    onEnd(done);
  }
  addEventListener('resize', place); addEventListener('keydown', onKey, true);
  running = { end }; draw();
}

// petite fenêtre « Oui / Passer », au-dessus de tout (l'écran du début reste derrière)
export function askBox({ title, text, yes = 'Oui', no = 'Passer' }) {
  return new Promise((resolve) => {
    const done = (v) => { box.remove(); resolve(v); };
    const box = el('div', { class: 'tour-ask' }, el('div', { class: 'tour-bubble center' },
      el('h3', {}, title), el('p', {}, text),
      el('div', { class: 'tour-btns' }, el('button', { class: 'btn ghost', onclick: () => done(false) }, no), el('span', { class: 'sp' }), el('button', { class: 'btn primary', onclick: () => done(true) }, yes))));
    document.body.append(box); box.querySelector('.primary').focus();
  });
}

// ---------- Proposer le didacticiel ou les nouveautés ----------
// ask({title, text, yes, no}) -> Promise<boolean> : petite fenêtre fournie par l'appli
export async function offerTutorial({ accountId, version, isNew, ask = askBox, onDone = () => {} }) {
  let st = read(accountId);
  if (!st) {
    if (isNew) {
      st = { v: version, full: 'proposé' }; save(accountId, st);
      const yes = await ask({ title: '🎓 Didacticiel', text: 'Bienvenue ! Voulez-vous une visite guidée de l\'écran, pas à pas ? Vous pourrez la passer à tout moment, et la relancer plus tard depuis l\'aide (❓).', yes: 'Oui, montrez-moi', no: 'Passer' });
      if (yes) runTour(FULL, { title: 'Didacticiel', onEnd: (done) => { save(accountId, { ...read(accountId), full: done ? 'fini' : 'passé' }); onDone(); } });
      else { save(accountId, { ...st, full: 'passé' }); onDone(); }
      return;
    }
    st = { v: '3.9.0', full: 'ancien compte' }; // compte qui jouait déjà : on montre ce qui est nouveau depuis
  }
  const tel = phone(), news = newsSince(st.v, version).filter((s) => !s.only || s.only === (tel ? 'tel' : 'pc'));
  save(accountId, { ...st, v: version });
  if (!news.length) { onDone(); return; }
  const yes = await ask({ title: `✨ Nouveautés de la version ${version}`, text: `Le jeu a été mis à jour. Voulez-vous voir les nouveautés (${news.length} étape${news.length > 1 ? 's' : ''}) ? Vous pouvez passer, et les revoir plus tard depuis l'aide (❓).`, yes: 'Voir les nouveautés', no: 'Passer' });
  if (yes) runTour(news, { title: 'Nouveautés', onEnd: onDone }); else onDone();
}
export function replayFull(onEnd) { runTour(FULL, { title: 'Didacticiel', onEnd }); }
export function replayNews(version, onEnd) { const all = newsSince('0', version); runTour(all.slice(-8), { title: 'Nouveautés', onEnd }); }
