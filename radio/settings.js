// Paramètres de la radio (bouton orange, appui court) : sons, alarmes, fonction des touches 1 à 9, batterie.
// Enregistrés sur le téléphone. Les réglages de l'appli Android (mises à jour, bip du micro…) restent accessibles d'ici.
import { el } from '../../v3/js/util.js';
import { sound, tone, noise } from '../../v3/js/radiofx.js';

const KEY = 'u18-radio-prefs';
export const DEF_KEYS = [
  ['Reçu', 'Bien reçu.'], ['Répétez', 'Répétez votre message.'], ['Position', 'Quelle est votre position ?'], ['Bilan', 'Faites-moi un bilan.'],
  ['Délai', 'Dans combien de temps arrivez-vous ?'], ['Accordé', 'Renfort accordé.'], ['Refusé', 'Renfort refusé.'], ['Essai', 'Essai radio, me recevez-vous ?'], ['À tous', 'À tous, qui est à l\'écoute ?'],
].map(([l, t]) => ({ l, t, all: false, alarm: false }));
// idées de messages proposées dans la liste (on peut aussi écrire le sien)
const IDEAS = [
  ['Code rouge', 'À toutes les unités : code rouge.', true, true], ['Évacuation', 'À toutes les unités : évacuation immédiate.', true, true],
  ['Renfort', 'Demande de renfort immédiat.', false, true], ['Urgence', 'Urgence absolue, silence radio sur le canal.', false, true],
  ['Appréhendé', 'Suspect appréhendé.', false, false], ['Sur place', 'Arrivé sur les lieux.', false, false], ['Terminé', 'Mission terminée, disponible.', false, false],
  ['Fin alerte', 'À toutes les unités : fin d\'alerte, retour à la normale.', true, false], ['Retour', 'Retour au centre.', false, false],
  ['Silence', 'Silence radio, communication prioritaire.', true, false], ['Blessé', 'Un blessé, envoyez le SAMU.', false, false], ['Feu', 'Feu confirmé, engagez des moyens.', false, false],
  ...DEF_KEYS.map((k) => [k.l, k.t, false, false]),
];
const ORIG = { ...sound };
export const SOUNDS = {
  rx: { // début et fin d'un message reçu (quand quelqu'un parle)
    souffle: ['Souffle radio (par défaut)', ORIG.open, ORIG.close],
    bip: ['Bip court', () => { tone(1750, 0, 0.08, { gain: 0.3 }); return 140; }, () => tone(1300, 0, 0.07, { gain: 0.26 })],
    double: ['Double bip', () => { tone(1400, 0, 0.06, { gain: 0.3 }); tone(1900, 0.08, 0.07, { gain: 0.3 }); return 200; }, () => { tone(1900, 0, 0.06, { gain: 0.28 }); tone(1400, 0.08, 0.07, { gain: 0.28 }); noise(0.16, 0.08, 0.2, true); }],
    grave: ['Tonalité grave', () => { tone(620, 0, 0.12, { gain: 0.34, type: 'triangle' }); return 160; }, () => tone(520, 0, 0.1, { gain: 0.3, type: 'triangle' })],
    montee: ['Montée aiguë', () => { tone(900, 0, 0.14, { gain: 0.28, to: 2200 }); return 180; }, () => tone(2200, 0, 0.12, { gain: 0.26, to: 900 })],
    aucun: ['Aucun son', () => 0, () => {}],
  },
  alarm: { // alerte générale venant du jeu, et touches « alarme »
    sirene: ['Sirène (par défaut)', ORIG.alarm],
    rapide: ['Bips rapides', () => { for (let i = 0; i < 12; i++) tone(2400, i * 0.16, 0.08, { type: 'square', gain: 0.18 }); }],
    klaxon: ['Klaxon', () => { for (let i = 0; i < 4; i++) { tone([440, 554], i * 0.5, 0.36, { type: 'sawtooth', gain: 0.16 }); } }],
    deuxtons: ['Deux tons (pin-pon)', () => { for (let i = 0; i < 4; i++) { tone(435, i * 0.8, 0.38, { type: 'square', gain: 0.16 }); tone(580, i * 0.8 + 0.4, 0.38, { type: 'square', gain: 0.16 }); } }],
    longue: ['Tonalité longue', () => { for (let i = 0; i < 3; i++) tone(1000, i * 0.9, 0.7, { gain: 0.28 }); }],
  },
  call: { // demande de renfort reçue
    double: ['Double appel (par défaut)', ORIG.call],
    sonnerie: ['Sonnerie', () => { for (let i = 0; i < 6; i++) tone([1300, 1700][i % 2], i * 0.1, 0.09, { gain: 0.26 }); }],
    gong: ['Gong', () => { tone(880, 0, 0.5, { gain: 0.3, type: 'triangle' }); tone(660, 0.5, 0.7, { gain: 0.3, type: 'triangle' }); }],
    aucun: ['Aucun son', () => {}],
  },
};

const clone = (x) => JSON.parse(JSON.stringify(x));
export function loadPrefs() {
  let p = null; try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { p = null; }
  const d = { rx: 'souffle', alarm: 'sirene', call: 'double', pct: true, keys: clone(DEF_KEYS) };
  p = { ...d, ...(p || {}) };
  p.keys = DEF_KEYS.map((k, i) => ({ ...k, ...(p.keys?.[i] || {}) }));
  for (const w of ['rx', 'alarm', 'call']) if (!SOUNDS[w][p[w]]) p[w] = d[w];
  return p;
}
export function applySounds(p) {
  sound.open = SOUNDS.rx[p.rx][1]; sound.close = SOUNDS.rx[p.rx][2];
  sound.alarm = SOUNDS.alarm[p.alarm][1]; sound.call = SOUNDS.call[p.call][1];
}
const save = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* rien */ } };

let box = null;
export function openSettings(onChange) {
  if (box) return;
  const p = loadPrefs();
  const changed = () => { save(p); applySounds(p); onChange?.(p); };
  const pick = (w, title) => {
    const s = el('select', { onchange: () => { p[w] = s.value; changed(); } }, ...Object.entries(SOUNDS[w]).map(([k, [l]]) => el('option', { value: k, selected: p[w] === k ? true : undefined }, l)));
    const play = () => { const f = SOUNDS[w][s.value]; const r = f[1](); if (f[2]) setTimeout(f[2], 900 + (+r || 0)); };
    return el('div', { class: 'st-row' }, el('label', {}, title), el('div', { class: 'st-line' }, s, el('button', { class: 'st-play', onclick: play }, '▶ Écouter')));
  };
  const keyRows = el('div', {});
  const drawKeys = () => {
    keyRows.innerHTML = '';
    p.keys.forEach((k, i) => {
      const lab = el('input', { value: k.l, maxlength: 9, placeholder: 'Nom court', oninput: () => { k.l = lab.value.trim() || DEF_KEYS[i].l; changed(); } });
      const txt = el('input', { value: k.t, maxlength: 140, placeholder: 'Message envoyé', oninput: () => { k.t = txt.value.trim() || DEF_KEYS[i].t; changed(); } });
      const idea = el('select', { onchange: () => { const x = IDEAS[+idea.value]; if (!x) return; [k.l, k.t, k.all, k.alarm] = x; changed(); drawKeys(); } },
        el('option', { value: '' }, '💡 Choisir une idée…'), ...IDEAS.map(([l, t], j) => el('option', { value: j }, `${l} — ${t}`)));
      const chk = (f, l) => { const c = el('input', { type: 'checkbox', checked: k[f] ? true : undefined, onchange: () => { k[f] = c.checked; changed(); } }); return el('label', { class: 'st-chk' }, c, l); };
      keyRows.append(el('div', { class: 'st-key' }, el('b', { class: 'st-num' }, String(i + 1)),
        el('div', { class: 'st-kf' }, el('div', { class: 'st-line' }, lab, idea), txt,
          el('div', { class: 'st-line' }, chk('all', 'À toutes les unités (canal Commun)'), chk('alarm', 'Avec alarme')))));
    });
  };
  drawKeys();
  const pct = el('input', { type: 'checkbox', checked: p.pct ? true : undefined, onchange: () => { p.pct = pct.checked; changed(); } });
  const app = typeof window.U18Android?.settings === 'function';
  const close = () => { box.remove(); box = null; };
  box = el('div', { class: 'st' }, el('div', { class: 'st-in' },
    el('div', { class: 'st-head' }, el('h2', {}, '⚙ Paramètres de la radio'), el('button', { class: 'st-x', onclick: close, 'aria-label': 'Fermer' }, '✕')),
    el('h3', {}, '🔊 Sons'),
    pick('rx', 'Quand quelqu\'un parle (début et fin du message)'),
    pick('alarm', 'Alarme (alerte générale, touches « avec alarme »)'),
    pick('call', 'Demande de renfort reçue'),
    el('h3', {}, '⌨ Touches 1 à 9'),
    el('p', { class: 'st-help' }, 'Changez ce que fait chaque touche : son nom (affiché sous le chiffre) et le message envoyé. « À toutes les unités » l\'envoie sur le canal Commun, que tout le monde écoute. « Avec alarme » fait sonner l\'alarme quand vous l\'envoyez.'),
    keyRows,
    el('button', { class: 'st-btn', onclick: () => { if (confirm('Remettre les touches 1 à 9 comme au départ ?')) { p.keys = clone(DEF_KEYS); changed(); drawKeys(); } } }, '↺ Remettre les touches d\'origine'),
    el('h3', {}, '🔋 Écran'),
    el('label', { class: 'st-chk' }, pct, 'Afficher le pourcentage de batterie (celui du téléphone)'),
    el('h3', {}, '📱 Appli et aide'),
    app ? el('button', { class: 'st-btn', onclick: () => window.U18Android.settings() }, '⚙ Réglages de l\'appli (mises à jour, bip du micro, écran, vibrations)') : null,
    el('button', { class: 'st-btn', onclick: () => { close(); window.__u18tuto?.(); } }, '📖 Revoir le didacticiel'),
    el('button', { class: 'st-btn st-ok', onclick: close }, 'Terminé')));
  for (const ev of ['pointerdown', 'pointerup', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation());
  document.body.append(box);
}
