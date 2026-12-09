// Disposition de l'écran (ordinateur) : l'opérateur range son poste comme il veut.
//  - séparateurs à tirer entre les colonnes (et entre le haut et le bas à gauche) ;
//  - mode « Disposition » : glisser un panneau sur un autre pour les échanger ;
//  - dispositions toutes prêtes ; tout est retenu dans le navigateur.
import { $, el, bus } from './util.js';

const KEY = 'u18-layout';
const PANELS = { queue: 'Téléphonie', center: 'Communication', fiche: 'Fiche', right: 'Carte et moyens', bottom: 'Radio et main courante' };
const DEFAULT_AREAS = { queue: 'queue', center: 'center', fiche: 'fiche', right: 'right', bottom: 'radio' };
const MIN_COL = 190, MIN_ROW = 120;

// largeurs proposées (proportions des 4 colonnes : appels | communication | fiche | carte)
export const PRESETS = {
  standard: { label: 'Standard', desc: 'Équilibré', areas: DEFAULT_AREAS },
  carte: { label: 'Carte large', desc: 'Pour suivre les engins', cols: [0.75, 1, 0.85, 1.5] },
  fiche: { label: 'Fiche large', desc: 'Pour remplir la fiche à l\'aise', cols: [0.75, 1, 1.3, 0.9] },
  com: { label: 'Communication large', desc: 'Pour lire la conversation', cols: [0.75, 1.45, 0.85, 0.9] },
  inverse: { label: 'Fiche à droite', desc: 'Carte au milieu, fiche à droite', areas: { ...DEFAULT_AREAS, fiche: 'right', right: 'fiche' } },
};

let L = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.areas) return s; } catch { /* rien */ }
  return { areas: { ...DEFAULT_AREAS } };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch { /* rien */ } }

const desk = () => $('#desk');
const isDesktop = () => window.matchMedia('(min-width: 901px)').matches;
const cols = () => getComputedStyle(desk()).gridTemplateColumns.split(' ').map(parseFloat).filter((x) => !Number.isNaN(x));
const rows = () => getComputedStyle(desk()).gridTemplateRows.split(' ').map(parseFloat).filter((x) => !Number.isNaN(x));
const prefix = () => (cols().length >= 4 ? 'c' : 't'); // 4 colonnes (grand écran) ou 3 colonnes

export function applyLayout() {
  const d = desk(); if (!d) return;
  for (const [id, area] of Object.entries(L.areas)) { const p = document.getElementById(id); if (p) p.style.gridArea = area; }
  for (const pre of ['c', 't']) {
    const w = L[pre];
    for (let i = 1; i <= (pre === 'c' ? 4 : 3); i++) d.style.setProperty(`--${pre}${i}`, w ? `minmax(0, ${w[i - 1]}fr)` : '');
    const r = L[`${pre}r`];
    d.style.setProperty(`--${pre}r1`, r ? `${r[0]}fr` : ''); d.style.setProperty(`--${pre}r2`, r ? `${r[1]}fr` : '');
  }
  requestAnimationFrame(placeSplitters);
  bus.emit('layout');
}

// ---------- séparateurs ----------
let gutters = [];
function placeSplitters() {
  const d = desk(); if (!d) return;
  gutters.forEach((g) => g.remove()); gutters = [];
  if (!isDesktop()) return;
  const cs = getComputedStyle(d), pad = parseFloat(cs.paddingLeft) || 4, gap = parseFloat(cs.columnGap) || 4;
  const w = cols(), h = rows();
  let x = pad;
  for (let i = 0; i < w.length - 1; i++) {
    x += w[i];
    const g = el('div', { class: 'splitter v', title: 'Tirer pour changer la largeur', style: `left:${x + gap / 2 - 4}px` });
    g.addEventListener('pointerdown', (e) => dragCol(e, i));
    d.append(g); gutters.push(g); x += gap;
  }
  // séparateur haut / bas sur les colonnes coupées en deux
  if (h.length === 2) {
    const span = w.length >= 4 ? w[0] : w[0] + gap + w[1];
    const g = el('div', { class: 'splitter h', title: 'Tirer pour changer la hauteur', style: `top:${pad + h[0] + gap / 2 - 4}px; left:${pad}px; width:${span}px` });
    g.addEventListener('pointerdown', dragRow);
    d.append(g); gutters.push(g);
  }
}
function dragCol(e, i) {
  e.preventDefault();
  const pre = prefix(), start = cols(), x0 = e.clientX;
  const move = (ev) => {
    const dx = Math.max(MIN_COL - start[i], Math.min(start[i + 1] - MIN_COL, ev.clientX - x0));
    const w = start.slice(); w[i] += dx; w[i + 1] -= dx;
    L[pre] = w.map((v) => +(v / 100).toFixed(3));
    applyLayout();
  };
  track(move);
}
function dragRow(e) {
  e.preventDefault();
  const pre = prefix(), start = rows(), y0 = e.clientY;
  const move = (ev) => {
    const dy = Math.max(MIN_ROW - start[0], Math.min(start[1] - MIN_ROW, ev.clientY - y0));
    L[`${pre}r`] = [+((start[0] + dy) / 100).toFixed(3), +((start[1] - dy) / 100).toFixed(3)];
    applyLayout();
  };
  track(move);
}
function track(move) {
  document.body.classList.add('resizing');
  const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); save(); };
  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
}

// ---------- mode « Disposition » : échanger les panneaux ----------
export function setPreset(k) {
  const p = PRESETS[k]; if (!p) return;
  L = { areas: { ...(p.areas || DEFAULT_AREAS) } };
  if (p.cols) L.c = p.cols.slice();
  save(); applyLayout(); renderEditBar();
}
function swap(a, b) {
  if (a === b) return;
  const t = L.areas[a]; L.areas[a] = L.areas[b]; L.areas[b] = t;
  save(); applyLayout();
}
export function editLayout(on = !document.body.classList.contains('layout-edit')) {
  document.body.classList.toggle('layout-edit', on);
  document.querySelectorAll('.panel-mover').forEach((m) => m.remove());
  $('#layoutBar')?.remove();
  if (!on) return;
  let dragging = null;
  for (const [id, name] of Object.entries(PANELS)) {
    const p = document.getElementById(id); if (!p) continue;
    const m = el('div', { class: 'panel-mover', draggable: 'true' }, el('b', {}, name), el('small', {}, 'Glissez ce panneau sur un autre pour les échanger'));
    m.addEventListener('dragstart', (e) => { dragging = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); m.classList.add('src'); });
    m.addEventListener('dragend', () => { m.classList.remove('src'); document.querySelectorAll('.panel-mover.over').forEach((x) => x.classList.remove('over')); });
    m.addEventListener('dragover', (e) => { e.preventDefault(); m.classList.add('over'); });
    m.addEventListener('dragleave', () => m.classList.remove('over'));
    m.addEventListener('drop', (e) => { e.preventDefault(); m.classList.remove('over'); swap(dragging || e.dataTransfer.getData('text/plain'), id); });
    p.append(m);
  }
  document.body.append(el('div', { id: 'layoutBar', class: 'layout-bar' }));
  renderEditBar();
}
function renderEditBar() {
  const bar = $('#layoutBar'); if (!bar) return;
  bar.replaceChildren(
    el('b', {}, 'Disposition du poste'),
    el('span', { class: 'muted small' }, 'Glissez un panneau sur un autre pour les échanger · tirez les traits entre les colonnes pour les élargir'),
    el('span', { class: 'lb-presets' }, ...Object.entries(PRESETS).map(([k, p]) => el('button', { class: 'btn sm', title: p.desc, onclick: () => setPreset(k) }, p.label))),
    el('button', { class: 'btn primary sm', onclick: () => editLayout(false) }, 'Terminé'));
}

export function initLayout() {
  applyLayout();
  window.addEventListener('resize', () => requestAnimationFrame(placeSplitters));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('layout-edit')) editLayout(false); });
}
