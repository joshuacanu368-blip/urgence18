// Fenêtre « carte sur le 2e écran » : n'affiche que ce que le jeu (fenêtre principale) lui envoie.
// Aucune partie ne tourne ici : le jeu envoie 4 fois par seconde la position et l'état des engins
// et des interventions (BroadcastChannel « u18v3-carte »).
import { esc, fmtDuration } from './util.js';

const L = window.L;
const chan = new BroadcastChannel('u18v3-carte');
const post = (m) => { try { chan.postMessage(m); } catch { /* fenêtre en cours de fermeture */ } };
const $ = (s) => document.querySelector(s);

let STATUS = {}, stations = [], vehicles = new Map(), incidents = new Map(), activeId = null;
const vMarkers = {}, vRoutes = {}, routeCoords = {}, iMarkers = {}, sMarkers = {};
let lastData = 0, follow = true, firstFrame = true;

// ---------- Carte ----------
const IGN = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${fmt}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
const map = L.map('map2', { zoomControl: true }).setView([46.6, 2.4], 6);
const plan = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'dark-tiles', attribution: '© OpenStreetMap' }).addTo(map);
L.control.layers({
  'Plan (OpenStreetMap)': plan,
  'Plan IGN': L.tileLayer(IGN('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, className: 'dark-tiles', attribution: '© IGN Géoplateforme' }),
  'Satellite (IGN)': L.tileLayer(IGN('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 19, attribution: '© IGN Géoplateforme (orthophotos)' }),
}, {}, { position: 'topleft' }).addTo(map);
L.control.scale({ imperial: false }).addTo(map);
const candLayer = L.layerGroup().addTo(map), geoLayer = L.layerGroup().addTo(map);
map.on('click', (e) => post({ type: 'click', latlng: [e.latlng.lat, e.latlng.lng] }));
window.addEventListener('resize', () => map.invalidateSize());

// ---------- Casernes ----------
function drawStations() {
  for (const id in sMarkers) { map.removeLayer(sMarkers[id]); delete sMarkers[id]; }
  for (const s of stations) {
    const cls = s.service === 'samu' ? 'smur' : s.service === 'police' ? 'police' : '';
    const icon = L.divIcon({ className: '', html: `<div class="smark ${cls}">${s.service === 'samu' ? 'H' : s.service === 'police' ? '★' : esc(s.id)}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
    sMarkers[s.id] = L.marker([s.lat, s.lon], { icon, zIndexOffset: 100 }).addTo(map).bindPopup(() => stationPopup(s));
  }
}
function stationPopup(s) {
  return `<b>${esc(s.nom)}</b><br><small>${esc(s.commune || '')}${s.statut ? ` — ${esc(s.statut)}` : ''}</small><hr style="border-color:#353a40">` +
    s.vehicleIds.map((id) => vehicles.get(id)).filter(Boolean).map((v) => `<div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${st(v).color}"></span> <b>${esc(v.id)}</b> — ${esc(st(v).label)}</div>`).join('');
}

// ---------- Engins ----------
const st = (v) => STATUS[v.status] || { label: v.status, color: '#888' };
const HOME = ['dispo', 'indispo', 'selection', 'attente'];
const etaS = (v) => (v.eta ? Math.max(0, Math.round((v.eta - Date.now()) / 1000)) : null);
const vIcon = (v) => L.divIcon({ className: '', html: `<div class="vmark ${esc(v.status)}" style="background:${st(v).color}">${esc(v.type)}</div>`, iconSize: [26, 18], iconAnchor: [13, 9] });
const vLabel = (v) => { const s = etaS(v); return `${v.id} — ${st(v).label}${s != null ? ` · arrivée dans ${fmtDuration(s)}` : ''}`; };
function vPopup(v) {
  const s = etaS(v);
  const call = v.callId ? incidents.get(v.callId) : null;
  const dest = v.status === 'retour' ? 'à la caserne' : v.status === 'transport' ? 'à l\'hôpital' : call ? `sur ${esc(call.commune || call.num)}` : '';
  return `<b>${esc(v.id)}</b><br><span style="color:${st(v).color}">●</span> ${esc(st(v).label)}`
    + (v.note ? `<br><small>${esc(v.note)}</small>` : '')
    + (call ? `<br><small>Affaire ${esc(call.num)} — ${esc(call.motif)}</small>` : '')
    + (s != null ? `<div class="veh-eta">⏱ Arrivée ${dest} dans <b>${fmtDuration(s)}</b></div>` : '');
}
function updateVehicle(v) {
  if (HOME.includes(v.status) || !v.pos) { if (vMarkers[v.id]) { map.removeLayer(vMarkers[v.id]); delete vMarkers[v.id]; } return; }
  let m = vMarkers[v.id];
  if (!m) {
    m = vMarkers[v.id] = L.marker(v.pos, { icon: vIcon(v), zIndexOffset: 500 }).addTo(map)
      .bindTooltip(() => vLabel(vehicles.get(v.id) || v)).bindPopup(() => vPopup(vehicles.get(v.id) || v), { autoPan: false, className: 'veh-pop' });
    m._st = v.status;
  }
  m.setLatLng(v.pos);
  if (m._st !== v.status) { m.setIcon(vIcon(v)); m._st = v.status; drawRoute(v); }
  if (m.isPopupOpen()) m.setPopupContent(vPopup(v));
  if (m.isTooltipOpen()) m.setTooltipContent(vLabel(v));
}
function drawRoute(v) {
  if (vRoutes[v.id]) { map.removeLayer(vRoutes[v.id]); delete vRoutes[v.id]; }
  const c = routeCoords[v.id];
  if (c && c.length > 1) vRoutes[v.id] = L.polyline(c, { color: st(v).color, weight: 3, opacity: 0.65, dashArray: v.status === 'retour' ? '4 6' : null }).addTo(map);
}

// ---------- Interventions ----------
function updateIncidents(list) {
  const seen = new Set();
  for (const c of list) {
    if (c.lat == null) continue;
    seen.add(c.id);
    const key = `${c.sel ? 1 : 0}|${c.lat}|${c.lon}|${c.motif}`;
    const icon = () => L.divIcon({ className: '', html: `<div class="imark ${c.sel ? 'sel' : ''}"></div>`, iconSize: [30, 30], iconAnchor: [15, 30] });
    let m = iMarkers[c.id];
    if (!m) { m = iMarkers[c.id] = L.marker([c.lat, c.lon], { icon: icon(), zIndexOffset: 800 }).addTo(map); m._key = ''; }
    if (m._key !== key) {
      m.setLatLng([c.lat, c.lon]).setIcon(icon());
      m.bindPopup(`<b>${esc(c.num)}</b><br>${esc(c.motif)}<br><small>${esc(c.label)}</small><br>`
        + `<button class="btn sm" data-c2sel="${esc(c.id)}" style="margin-top:6px">📋 Ouvrir l'affaire dans le jeu</button> `
        + `<button class="btn sm" data-c2v3d="${esc(c.id)}" style="margin-top:6px">🎥 Voir en 3D</button>`);
      m._key = key;
    }
    m.bindTooltip(`${c.num} — ${c.motif}`);
  }
  for (const id in iMarkers) if (!seen.has(id)) { map.removeLayer(iMarkers[id]); delete iMarkers[id]; }
  incidents = new Map(list.map((c) => [c.id, c]));
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-c2sel]'); if (a) post({ type: 'select', id: a.dataset.c2sel });
  const b = e.target.closest('[data-c2v3d]'); if (b) post({ type: 'v3d', id: b.dataset.c2v3d });
});

// ---------- Légende ----------
function renderLegend() {
  const n = {};
  for (const v of vehicles.values()) n[v.status] = (n[v.status] || 0) + 1;
  $('#c2Legend').innerHTML = Object.entries(STATUS).filter(([k]) => n[k] || ['dispo', 'route', 'lieux', 'retour'].includes(k))
    .map(([k, s]) => `<span><i style="background:${s.color}"></i>${esc(s.label)} <b>${n[k] || 0}</b></span>`).join('')
    + `<span class="c2-inc"><i class="pin"></i>Interventions <b>${incidents.size}</b></span>`;
}

// ---------- Cadrages ----------
const fly = (ll, z = 15) => { try { map.flyTo(ll, z, { duration: 0.7 }); } catch { map.setView(ll, z); } };
function focusActive() { const c = activeId && incidents.get(activeId); if (c) fly([c.lat, c.lon], 15); }
function fitAll() {
  const pts = [...incidents.values()].map((c) => [c.lat, c.lon]);
  for (const v of vehicles.values()) if (!HOME.includes(v.status) && v.pos) pts.push(v.pos);
  if (!pts.length) pts.push(...stations.map((s) => [s.lat, s.lon]));
  if (pts.length) map.flyToBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 15, duration: 0.7 });
}
function focusVehicle(id) {
  const v = vehicles.get(id); if (!v) return;
  const s = stations.find((x) => x.id === v.station);
  const ll = HOME.includes(v.status) && s ? [s.lat, s.lon] : v.pos;
  if (!ll) return;
  fly(ll, 15);
  map.once('moveend', () => { (vMarkers[id] || (HOME.includes(v.status) && s && sMarkers[s.id]))?.openPopup(); });
}
function mirror(m) {
  if (m.k === 'cand') {
    candLayer.clearLayers();
    m.list.forEach((r, i) => L.marker([r.lat, r.lon], { icon: L.divIcon({ className: '', html: `<div class="cmark">${i + 1}</div>`, iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 900 }).addTo(candLayer).bindTooltip(esc(r.label)));
    if (m.list.length && follow) map.flyToBounds(L.latLngBounds(m.list.map((r) => [r.lat, r.lon])).pad(0.4), { maxZoom: 16, duration: 0.6 });
  } else if (m.k === 'focus' && follow && m.latlng?.[0] != null) fly(m.latlng, m.zoom || 15);
  else if (m.k === 'geo') {
    geoLayer.clearLayers();
    if (!m.g) return;
    const circle = L.circle([m.g.lat, m.g.lon], { radius: m.g.acc, color: '#20c6d6', weight: 2, fillOpacity: 0.12, dashArray: '6 4' }).addTo(geoLayer);
    L.marker([m.g.lat, m.g.lon], { icon: L.divIcon({ className: '', html: '<div class="geomark">📡</div>', iconSize: [24, 24], iconAnchor: [12, 12] }), zIndexOffset: 950 })
      .addTo(geoLayer).bindTooltip(`Téléphone de l'appelant (${esc(m.g.source)}) — précision ±${m.g.acc} m`);
    if (m.fly !== false && follow) map.flyToBounds(circle.getBounds().pad(0.6), { maxZoom: 16, duration: 0.6 });
  }
}

// ---------- Messages du jeu ----------
chan.onmessage = (e) => {
  const d = e.data || {};
  if (d.type === 'init') {
    lastData = Date.now();
    STATUS = d.status || {}; stations = d.stations || [];
    drawStations();
    if (d.center) map.setView(d.center, d.zoom || 11);
    setLive(true);
  } else if (d.type === 'frame') {
    lastData = Date.now();
    if (!stations.length) { post({ type: 'hello' }); return; } // le jeu a été rechargé : on redemande tout
    document.body.className = ['carte2', ...(d.look || [])].join(' ');
    activeId = d.activeId;
    updateIncidents(d.incidents || []);
    for (const [id, c] of Object.entries(d.routes || {})) routeCoords[id] = c;
    vehicles = new Map((d.vehicles || []).map((v) => [v.id, v]));
    for (const id of Object.keys(d.routes || {})) { const v = vehicles.get(id); if (v) drawRoute(v); }
    for (const v of vehicles.values()) updateVehicle(v);
    renderLegend();
    setLive(true);
    if (firstFrame) { firstFrame = false; if (incidents.size) fitAll(); }
  } else if (d.type === 'mirror') mirror(d.m || {});
  else if (d.type === 'focusV') focusVehicle(d.id);
  else if (d.type === 'focusCall') { const c = incidents.get(d.id); if (c) fly([c.lat, c.lon], 15); }
  else if (d.type === 'close') window.close();
  else if (d.type === 'main-hello') post({ type: 'hello' });
  else if (d.type === 'main-bye') setLive(false);
};

function setLive(on) {
  const s = $('#c2State');
  s.textContent = on ? '● En direct avec le jeu' : 'En attente du jeu…';
  s.classList.toggle('wait', !on);
  $('#c2Wait').classList.toggle('hidden', on);
}

// Signal de vie (un petit « travailleur » : il n'est pas ralenti quand la fenêtre est en arrière-plan)
const ping = () => { post({ type: 'ping' }); if (Date.now() - lastData > 4000) { setLive(false); post({ type: 'hello' }); } };
try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type: 'text/javascript' }))); w.onmessage = ping; }
catch { setInterval(ping, 1000); }
post({ type: 'hello' });
window.addEventListener('pagehide', () => post({ type: 'bye' }));

// ---------- Boutons ----------
$('#c2Focus').addEventListener('click', focusActive);
$('#c2All').addEventListener('click', fitAll);
const fBtn = $('#c2Follow');
fBtn.classList.toggle('active', follow);
fBtn.addEventListener('click', () => { follow = !follow; fBtn.classList.toggle('active', follow); });
$('#c2Full').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});
document.addEventListener('fullscreenchange', () => setTimeout(() => map.invalidateSize(), 100));
