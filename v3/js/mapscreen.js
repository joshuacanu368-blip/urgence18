// Carte sur un 2e écran : la carte s'ouvre dans une fenêtre à part (carte.html) que l'on pose sur le 2e écran.
// Le jeu reste dans la fenêtre principale (seule « source de vérité ») : il envoie l'état des engins et des
// interventions à la fenêtre de la carte par un BroadcastChannel, et la carte ne fait qu'afficher.
// Pendant ce temps, la place de la carte dans la fenêtre principale affiche le « Tableau des unités ».
import { $, el, esc, bus, fmtDuration, toast } from './util.js';
import { G, select } from './game.js';
import { STATUS, VEHICLE_TYPES, posteServices } from './data/stations.js';
import * as M from './map.js';

const CHANNEL = 'u18v3-carte';
let chan = null, win = null, detached = false, lastPing = 0, frameTimer = null, boardTimer = null;
let sentRoutes = {}; // id -> itinéraire déjà envoyé (on n'envoie les tracés que quand ils changent)
const board = { filter: 'tous', group: 'etat' };

export const mapDetached = () => detached;

export function initMapScreen() {
  if (!('BroadcastChannel' in window)) { $('#btnScreen2')?.remove(); return; }
  chan = new BroadcastChannel(CHANNEL);
  chan.onmessage = (e) => onMessage(e.data || {});
  $('#btnScreen2')?.addEventListener('click', openScreen);
  // Ce qui se passe sur la carte principale (recherche d'adresse, « Voir », géolocalisation) est recopié sur le 2e écran
  bus.on('map:mirror', (m) => { if (detached) post({ type: 'mirror', m }); });
  // Une fenêtre de carte déjà ouverte (par exemple après un rechargement du jeu) se signale d'elle-même
  post({ type: 'main-hello' });
  setInterval(watchdog, 1000);
  window.addEventListener('pagehide', () => post({ type: 'main-bye' }));
}

function post(msg) { try { chan?.postMessage(msg); } catch (e) { console.warn('2e écran', e); } }

// ---------- Ouverture de la fenêtre ----------
async function openScreen() {
  if (win && !win.closed) { win.focus(); toast('La carte est déjà ouverte dans une autre fenêtre : glissez-la sur votre 2e écran.', 'info', 6000); return; }
  const w = Math.min(1400, screen.availWidth || 1280), h = Math.min(900, screen.availHeight || 800);
  win = window.open('carte.html', 'u18-carte', `popup=yes,width=${w},height=${h}`);
  if (!win) { toast('Le navigateur a bloqué la nouvelle fenêtre. Autorisez les fenêtres « pop-up » pour ce site (icône à droite de la barre d\'adresse), puis recliquez sur « 🖥 2e écran ».', 'warn', 10000); return; }
  toast('Carte ouverte dans une nouvelle fenêtre : faites-la glisser sur votre 2e écran, puis agrandissez-la (ou bouton « Plein écran »).', 'ok', 8000);
  placeOnSecondScreen(win);
}

// Si le navigateur le permet (Chrome / Edge : « Gestion des fenêtres »), on place la fenêtre directement sur l'autre écran.
async function placeOnSecondScreen(w) {
  try {
    if (!('getScreenDetails' in window)) return;
    const sd = await window.getScreenDetails();
    const other = sd.screens.find((s) => s !== sd.currentScreen && !(s.left === sd.currentScreen.left && s.top === sd.currentScreen.top));
    if (!other || w.closed) return;
    w.moveTo(other.availLeft, other.availTop);
    w.resizeTo(other.availWidth, other.availHeight);
  } catch { /* refusé ou non pris en charge : on glisse la fenêtre à la main */ }
}

function onMessage(d) {
  if (d.type === 'hello' || d.type === 'ping') {
    lastPing = Date.now();
    if (!detached) detach();
    if (d.type === 'hello') sendInit();
  } else if (d.type === 'bye') attach();
  else if (d.type === 'select' && d.id) select(d.id);
  else if (d.type === 'click' && d.latlng) bus.emit('map:click', { lat: d.latlng[0], lng: d.latlng[1] });
  else if (d.type === 'v3d' && d.id) { const b = el('button', { 'data-v3d': d.id, style: 'display:none' }); document.body.append(b); b.click(); b.remove(); }
}

function watchdog() {
  if (!detached) return;
  if (win && win.closed) { attach(); return; }
  if ((!win || win.closed) && Date.now() - lastPing > 6000) attach();
}

// ---------- Bascule carte / tableau ----------
function detach() {
  detached = true;
  document.body.classList.add('map-detached');
  ensureBoard();
  renderBoard();
  clearInterval(frameTimer); frameTimer = setInterval(sendFrame, 250);
  clearInterval(boardTimer); boardTimer = setInterval(renderBoard, 1000);
}
function attach() {
  if (!detached) return;
  detached = false; win = null; sentRoutes = {};
  clearInterval(frameTimer); clearInterval(boardTimer);
  document.body.classList.remove('map-detached');
  setTimeout(() => M.refreshSize(), 60);
  toast('Fenêtre de la carte fermée : la carte revient ici.', 'info', 4000);
}

// ---------- Données envoyées à la carte ----------
const bodyLook = () => [...document.body.classList].filter((c) => c.startsWith('season-') || c === 'night');
function sendInit() {
  sentRoutes = {};
  const m = M.getMap();
  const c = m?.getCenter();
  post({
    type: 'init',
    status: STATUS,
    center: c ? [c.lat, c.lng] : null, zoom: m?.getZoom() || 11,
    stations: G.stations.map((s) => ({ id: s.id, nom: s.nom, commune: s.commune, statut: s.statut, service: s.service, lat: s.lat, lon: s.lon, vehicleIds: s.vehicleIds })),
  });
  sendFrame();
}
function callInfo(c) {
  return { id: c.id, num: c.num, motif: c.ticket?.motif || c.tpl?.titre || 'Intervention', label: c.location?.label || '', commune: c.location?.commune || '', lat: c.location?.lat, lon: c.location?.lon, sel: c.id === G.activeId };
}
function sendFrame() {
  const routes = {};
  for (const v of G.vehicles) {
    const r = v.route && v.move ? v.route : null;
    if (sentRoutes[v.id] !== r) { routes[v.id] = r ? r.coords : null; sentRoutes[v.id] = r; }
  }
  post({
    type: 'frame',
    look: bodyLook(),
    activeId: G.activeId || null,
    vehicles: G.vehicles.map((v) => ({ id: v.id, type: v.type, status: v.status, pos: v.pos, eta: v.move && v.eta ? v.eta : null, callId: v.callId || null, station: v.station, note: lastNote(v) })),
    incidents: G.calls.filter((c) => c.location && !c.closedAt && c.phase !== 'terminée').map(callInfo),
    routes,
  });
}

// ---------- Tableau des unités ----------
const lastNote = (v) => v.history?.length ? v.history[v.history.length - 1].note || '' : '';
const isFree = (v) => ['dispo', 'selection'].includes(v.status);
const cat = (v) => (isFree(v) ? 'dispo' : v.status === 'indispo' ? 'indispo' : 'engage');
const stationOf = (v) => G.stations.find((s) => s.id === v.station);
const stName = (s) => (s ? s.nom.replace(' (fictif)', '') : '—');
const etaTxt = (v) => (v.move && v.eta ? ` · arrivée dans ${fmtDuration((v.eta - Date.now()) / 1000)}` : '');

function activity(v) {
  switch (v.status) {
    case 'dispo': return 'Disponible en caserne';
    case 'selection': return 'Disponible — sélectionné pour un départ';
    case 'indispo': return `Indisponible${v.indispoReason ? ` : ${v.indispoReason}` : ''}`;
    case 'attente': return 'Alerté — l\'équipage s\'habille, départ imminent';
    case 'route': return (v.free ? `En route vers ${v.free.label || v.free.commune || 'un point demandé'}` : 'En route vers l\'intervention') + etaTxt(v);
    case 'lieux': return 'Sur les lieux';
    case 'intervention': return 'En intervention sur place';
    case 'transport': return (lastNote(v) || 'Transport d\'une victime vers l\'hôpital') + etaTxt(v);
    case 'hopital': return 'À l\'hôpital — victime confiée aux urgences';
    case 'retour': return 'Retour à la caserne' + etaTxt(v);
    default: return STATUS[v.status]?.label || v.status;
  }
}

function ensureBoard() {
  if ($('#unitBoard')) return;
  const box = el('div', { id: 'unitBoard', class: 'unit-board' },
    el('div', { class: 'ub-head' },
      el('b', {}, 'Tableau des unités'),
      el('span', { id: 'ubSum', class: 'ub-sum' }),
      el('span', { class: 'ub-tools' },
        el('span', { class: 'ub-filters', role: 'group', 'aria-label': 'Afficher' },
          ...[['tous', 'Toutes'], ['dispo', 'Disponibles'], ['engage', 'Engagées'], ['indispo', 'Indisponibles']].map(([k, t]) =>
            el('button', { class: `btn ghost sm ${board.filter === k ? 'active' : ''}`, 'data-ubf': k }, t))),
        el('select', { id: 'ubGroup', title: 'Classer les unités' },
          el('option', { value: 'etat' }, 'Classer par état'), el('option', { value: 'caserne' }, 'Classer par caserne'), el('option', { value: 'inter' }, 'Classer par intervention')),
        el('button', { class: 'btn sm', id: 'ubBack', title: 'Fermer la fenêtre de la carte et remettre la carte ici' }, '↩ Carte ici'))),
    el('div', { class: 'ub-cols' }, el('span', {}, 'Unité'), el('span', {}, 'État / ce qu\'elle fait'), el('span', {}, 'Intervention'), el('span', {}, 'Caserne')),
    el('div', { id: 'ubList', class: 'ub-list' }));
  $('#mapWrap').append(box);
  box.addEventListener('click', (e) => {
    const f = e.target.closest('[data-ubf]');
    if (f) { board.filter = f.dataset.ubf; box.querySelectorAll('[data-ubf]').forEach((b) => b.classList.toggle('active', b === f)); renderBoard(); return; }
    if (e.target.closest('#ubBack')) { post({ type: 'close' }); attach(); return; }
    const a = e.target.closest('[data-ubcall]');
    if (a) { e.stopPropagation(); select(a.dataset.ubcall); post({ type: 'focusCall', id: a.dataset.ubcall }); return; }
    const row = e.target.closest('[data-vid]');
    if (row) { post({ type: 'focusV', id: row.dataset.vid }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 700); }
  });
  $('#ubGroup').addEventListener('change', (e) => { board.group = e.target.value; renderBoard(); });
}

function rowHtml(v) {
  const st = STATUS[v.status] || { label: v.status, color: '#888' };
  const call = v.callId ? G.calls.find((c) => c.id === v.callId) : null;
  const s = stationOf(v);
  const inter = call
    ? `<button class="ub-call" data-ubcall="${esc(call.id)}" title="Ouvrir cette affaire"><b>${esc(call.num)}</b> · ${esc(call.ticket?.motif || call.tpl?.titre || 'Intervention')}<br><small>${esc(call.location?.label || 'adresse non validée')}</small></button>`
    : `<span class="muted">${isFree(v) ? 'Libre' : v.status === 'indispo' ? '—' : v.free ? 'Mission demandée à la radio' : '—'}</span>`;
  return `<div class="ub-row ${cat(v)}" data-vid="${esc(v.id)}" title="Cliquez pour voir cette unité sur la carte du 2e écran">
    <span class="ub-id"><i style="background:${st.color}"></i><b>${esc(v.id)}</b><small>${esc(VEHICLE_TYPES[v.type]?.label || v.type)}</small></span>
    <span class="ub-act" style="--c:${st.color}"><b>${esc(st.label)}</b><small>${esc(activity(v))}</small></span>
    <span class="ub-inter">${inter}</span>
    <span class="ub-st">${esc(stName(s))}${s?.commune ? `<small>${esc(s.commune)}</small>` : ''}</span>
  </div>`;
}

function renderBoard() {
  const list = $('#ubList'); if (!list) return;
  const svc = posteServices(G.poste);
  const all = G.vehicles.filter((v) => { const s = stationOf(v); return !s || svc.includes(s.service); });
  const n = { dispo: 0, engage: 0, indispo: 0 };
  for (const v of all) n[cat(v)]++;
  $('#ubSum').innerHTML = `<span class="g">${n.dispo} disponible${n.dispo > 1 ? 's' : ''}</span> · <span class="o">${n.engage} engagée${n.engage > 1 ? 's' : ''}</span> · <span class="d">${n.indispo} indisponible${n.indispo > 1 ? 's' : ''}</span>`;
  const vs = all.filter((v) => board.filter === 'tous' || cat(v) === board.filter);
  const groups = new Map();
  const add = (k, title, v) => { if (!groups.has(k)) groups.set(k, { title, items: [] }); groups.get(k).items.push(v); };
  if (board.group === 'caserne') {
    for (const s of G.stations) for (const v of vs) if (v.station === s.id) add(s.id, stName(s), v);
    for (const v of vs) if (!stationOf(v)) add('?', 'Autres', v);
  } else if (board.group === 'inter') {
    const order = vs.slice().sort((a, b) => (a.callId ? 0 : 1) - (b.callId ? 0 : 1));
    for (const v of order) {
      const c = v.callId ? G.calls.find((x) => x.id === v.callId) : null;
      if (c) add(c.id, `${c.num} — ${c.ticket?.motif || c.tpl?.titre || 'Intervention'}${c.location?.commune ? ` (${c.location.commune})` : ''}`, v);
      else add(cat(v), cat(v) === 'dispo' ? 'Disponibles' : cat(v) === 'indispo' ? 'Indisponibles' : 'Sans intervention', v);
    }
  } else {
    const rank = { route: 0, attente: 1, lieux: 2, intervention: 3, transport: 4, hopital: 5, retour: 6 };
    for (const v of vs.filter((x) => cat(x) === 'engage').sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9))) add('engage', 'Engagées sur une intervention', v);
    for (const v of vs.filter((x) => cat(x) === 'dispo')) add('dispo', 'Disponibles en caserne', v);
    for (const v of vs.filter((x) => cat(x) === 'indispo')) add('indispo', 'Indisponibles', v);
  }
  let html = '';
  for (const g of groups.values()) html += `<div class="ub-group"><h5>${esc(g.title)} <span class="muted">${g.items.length}</span></h5>${g.items.map(rowHtml).join('')}</div>`;
  list.innerHTML = html || '<div class="empty">Aucune unité dans ce filtre.</div>';
}

