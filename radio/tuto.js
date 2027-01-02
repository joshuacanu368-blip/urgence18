// Didacticiel de la radio portative : visite guidée des boutons, qu'on peut passer à tout moment.
// Proposé à la première ouverture, puis une petite visite des nouveautés quand l'appli change.
// Se relance depuis les Paramètres de l'appli (bouton orange).
import { el } from '../../v3/js/util.js';

const APP = !!window.U18Android;
const KEY = 'u18-radio-tuto', VKEY = 'u18-radio-tuto-v';
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* rien */ } };

const STEPS = [
  { title: '📻 La radio portative', text: 'Cette radio se relie au jeu sur l\'ordinateur : vous entendez les équipes et vous leur parlez, comme avec une vraie radio. Voici les boutons, un par un. Vous pouvez passer à tout moment.' },
  { sel: '#power', title: 'Allumer / éteindre', text: 'Maintenez ce bouton 1 seconde pour allumer la radio, et de nouveau 1 seconde pour l\'éteindre.' },
  { sel: '.bezel', title: 'L\'écran', text: 'Il montre le canal écouté, les messages reçus et ce que vous pouvez faire. Tant que la radio n\'est pas reliée, il explique comment la relier.' },
  { sel: '#softL', title: 'Touche de gauche', text: APP ? 'Avant la liaison : elle ouvre l\'appareil photo pour scanner le QR code affiché par le jeu (ordinateur : bouton « 📻 Téléphone » dans la radio). Ensuite : la liste des messages prêts à envoyer.' : 'Avant la liaison : tapez avec le clavier le code à 9 chiffres affiché par le jeu (ordinateur : bouton « 📻 Téléphone » dans la radio). Ensuite, cette touche ouvre les messages prêts à envoyer.' },
  { sel: '#softR', title: 'Touche de droite', text: 'La liste des canaux : commun, pompiers, police, SAMU et les canaux des interventions.' },
  { sel: '#dpad', title: 'Les flèches', text: '◀ ▶ changent de canal, ▲ ▼ règlent le son, OK montre qui est sur le canal.' },
  { sel: '#knob', title: 'La molette du son', text: 'Touchez à droite pour monter le son, à gauche pour le baisser, ou faites-la glisser.' },
  { sel: '#ptt', title: 'PARLER', text: 'Maintenez le bouton, attendez que l\'écran indique que vous pouvez parler, dites votre message, puis relâchez : il part tout de suite au jeu.' },
  { sel: '#yes', title: 'Touche verte', text: '« Reçu » pour un message, ou « Accorder » pour une demande de renfort.' },
  { sel: '#no', title: 'Touche rouge', text: 'Couper la voix, refuser un renfort, ou revenir en arrière.' },
  { sel: '#keys', title: 'Le clavier', text: '1 à 9 : messages prêts (Reçu, Répétez, Position, Bilan…). * verrouille le clavier, 0 ouvre l\'historique, # fait réécouter le dernier message.' },
  { sel: '#sos', title: 'Le bouton orange', text: APP ? 'Touchez-le : il ouvre les Paramètres (sons quand quelqu\'un parle, alarmes, fonction des touches 1 à 9 comme « code rouge à toutes les unités », batterie, mises à jour de l\'appli, et ce didacticiel). Maintenez-le 1 seconde : appel d\'urgence à toutes les équipes.' : 'Touchez-le : il ouvre les Paramètres (sons, alarmes, fonction des touches 1 à 9). Maintenez-le 1 seconde : appel d\'urgence à toutes les équipes.' },
  { title: '✅ C\'est parti', text: APP ? 'Allumez la radio, scannez le QR code du jeu et bonne garde ! Le didacticiel se relance depuis le bouton orange (Paramètres).' : 'Allumez la radio, tapez le code du jeu et bonne garde !' },
];
// nouveautés par version de l'appli Android
const NEWS = {
  '1.2': [
    { sel: '#sos', title: 'Nouveau : le bouton orange', text: 'Un appui ouvre les Paramètres de l\'appli. Le maintenir 1 seconde fait toujours l\'appel d\'urgence.' },
    { sel: '#sos', title: 'Nouveau : mises à jour dans l\'appli', text: 'Plus besoin de réinstaller : quand une nouvelle version sort, l\'appli propose « Mettre à jour » et s\'installe toute seule. Vous pouvez aussi vérifier depuis les Paramètres.' },
  ],
  '1.4': [
    { sel: '#sos', title: 'Nouveau : Paramètres de la radio', text: 'Bouton orange : choisissez le son quand quelqu\'un parle, le son des alarmes, et ce que fait chaque touche 1 à 9 (par exemple « À toutes les unités : code rouge », avec alarme).' },
    { sel: '.bezel', title: 'Nouveau : vraie batterie', text: 'La batterie de la radio suit maintenant celle du téléphone, avec le pourcentage en haut de l\'écran.' },
  ],
  '1.3': [
    { sel: '#sos', title: 'Bouton orange plus facile', text: 'Un appui court sur le bouton orange ouvre les Paramètres, même si le doigt bouge un peu.' },
  ],
};

let on = false;
export function runTuto(steps = STEPS, title = 'Didacticiel') {
  if (on) return; on = true;
  const hole = el('div', { class: 'tt-hole' }), bub = el('div', { class: 'tt-bub' }), veil = el('div', { class: 'tt' }, hole, bub);
  document.body.append(veil);
  let i = 0;
  const place = () => {
    const s = steps[i], t = s.sel && document.querySelector(s.sel);
    const r = t?.getBoundingClientRect();
    if (r && r.width > 2) {
      Object.assign(hole.style, { display: 'block', left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
      const bh = bub.offsetHeight || 170, W = innerWidth, H = innerHeight;
      let top = r.bottom + 12; if (top + bh > H - 8) top = r.top - bh - 12; if (top < 8) top = Math.max(8, H - bh - 8);
      Object.assign(bub.style, { left: '12px', right: '12px', top: `${top}px`, transform: 'none' });
      veil.classList.remove('dim'); void W;
    } else {
      hole.style.display = 'none'; veil.classList.add('dim');
      Object.assign(bub.style, { left: '12px', right: '12px', top: '50%', transform: 'translateY(-50%)' });
    }
  };
  const draw = () => {
    const s = steps[i], last = i === steps.length - 1;
    bub.innerHTML = '';
    bub.append(el('small', {}, `${title} — ${i + 1} / ${steps.length}`), el('h3', {}, s.title), el('p', {}, s.text),
      el('div', { class: 'tt-b' },
        el('button', { class: 'tt-skip', onclick: () => end() }, 'Passer'), el('span', { class: 'sp' }),
        i > 0 ? el('button', { onclick: () => { i--; draw(); } }, '◀') : null,
        el('button', { class: 'tt-go', onclick: () => { if (last) end(); else { i++; draw(); } } }, last ? 'Terminer' : 'Suivant ▶')));
    place(); requestAnimationFrame(place);
  };
  const end = () => { veil.remove(); removeEventListener('resize', place); on = false; put(KEY, 'vu'); if (APP) put(VKEY, appVersion()); };
  // les boutons de la radio réagissent à « pointerdown » : on arrête ces appuis au voile
  for (const ev of ['pointerdown', 'pointerup', 'touchstart']) veil.addEventListener(ev, (e) => e.stopPropagation());
  addEventListener('resize', place);
  draw();
}

const appVersion = () => { try { return window.U18Android?.version?.() || ''; } catch { return ''; } };
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let k = 0; k < 3; k++) if ((x[k] || 0) !== (y[k] || 0)) return (x[k] || 0) - (y[k] || 0); return 0; };

function ask(title, text, yes, then) {
  const box = el('div', { class: 'tt dim' }, el('div', { class: 'tt-bub', style: 'left:12px;right:12px;top:50%;transform:translateY(-50%)' },
    el('h3', {}, title), el('p', {}, text),
    el('div', { class: 'tt-b' }, el('button', { class: 'tt-skip', onclick: () => { box.remove(); then(false); } }, 'Passer'), el('span', { class: 'sp' }), el('button', { class: 'tt-go', onclick: () => { box.remove(); then(true); } }, yes))));
  for (const ev of ['pointerdown', 'pointerup', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation());
  document.body.append(box);
}

// à l'ouverture : didacticiel (1re fois) ou nouveautés (après une mise à jour de l'appli)
export function offerTuto() {
  window.__u18tuto = () => runTuto();
  const v = appVersion();
  if (!get(KEY)) {
    ask('📻 Didacticiel', 'Voulez-vous voir comment marche la radio, bouton par bouton ? Vous pouvez passer.', 'Oui, montrez-moi', (ok) => { if (ok) runTuto(); else { put(KEY, 'passé'); if (APP) put(VKEY, v); } });
    return;
  }
  if (!APP || !v) return;
  const seen = get(VKEY) || '1.1';
  const news = Object.keys(NEWS).filter((k) => cmp(k, seen) > 0 && cmp(k, v) <= 0).sort(cmp).flatMap((k) => NEWS[k]);
  put(VKEY, v);
  if (news.length) ask(`✨ Nouveautés de la version ${v}`, `L'appli a été mise à jour. Voir les nouveautés (${news.length} étape${news.length > 1 ? 's' : ''}) ?`, 'Voir', (ok) => { if (ok) runTuto(news, 'Nouveautés'); });
}
