// Cartographie Leaflet : fonds OSM / IGN (gratuits, sans clé), casernes, véhicules animés,
// interventions, itinéraires, secteurs, mesure de distance.
import { bus, haversine, fmtDist, esc, fmtDuration } from './util.js';
import { STATUS } from './data/stations.js';
import { G } from './game.js';
import { CITY } from './location.js';

let map, layers = {}, vMarkers = {}, vRoutes = {}, sMarkers = {}, iMarkers = {}, candLayer, sectorLayer, measure = null;
const L = window.L;

const IGN = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${fmt}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

// Fond de secours hors ligne : quadrillage
const OfflineGrid = L.GridLayer.extend({
  createTile(coords) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#0b1424'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#1b2b48'; g.strokeRect(0, 0, 256, 256);
    g.fillStyle = '#2a3d63'; g.font = '10px monospace'; g.fillText(`${coords.z}/${coords.x}/${coords.y}`, 6, 14);
    return c;
  },
});

export function initMap() {
  // trackResize désactivé : refreshSize() s'en charge, seulement quand la carte est visible
  map = L.map('map', { zoomControl: true, attributionControl: true, preferCanvas: false, trackResize: false }).setView(CITY ? [CITY.lat, CITY.lon] : [46.6, 2.4], CITY ? 11 : 6); // V3 : centrée sur la ville choisie
  layers.plan = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'dark-tiles', attribution: '© OpenStreetMap' });
  layers.ign = L.tileLayer(IGN('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, className: 'dark-tiles', attribution: '© IGN Géoplateforme' });
  layers.sat = L.tileLayer(IGN('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 19, attribution: '© IGN Géoplateforme (orthophotos)' });
  layers.offline = new OfflineGrid();
  layers.plan.addTo(map);
  L.control.layers({ 'Plan (OpenStreetMap)': layers.plan, 'Plan IGN': layers.ign, 'Satellite (IGN)': layers.sat, 'Hors ligne (quadrillage)': layers.offline }, {}, { position: 'topleft' }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  candLayer = L.layerGroup().addTo(map);
  map.on('click', onMapClick);
  return map;
}

export function useOffline() { if (layers.plan && map.hasLayer(layers.plan)) { map.removeLayer(layers.plan); layers.offline.addTo(map); } }

// ---------- Casernes ----------
export function drawStations() {
  for (const s of G.stations) {
    const cls = s.service === 'samu' ? 'smur' : s.service === 'police' ? 'police' : '';
    const icon = L.divIcon({ className: '', html: `<div class="smark ${cls}">${s.service === 'samu' ? 'H' : s.service === 'police' ? '★' : s.id}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
    sMarkers[s.id] = L.marker([s.lat, s.lon], { icon, zIndexOffset: 100 }).addTo(map).bindPopup(() => stationPopup(s));
  }
}
function stationPopup(s) {
  const vs = s.vehicleIds.map((id) => G.vehicles.find((v) => v.id === id));
  return `<b>${esc(s.nom)}</b><br><small>${esc(s.commune)} — ${esc(s.statut)}</small><hr style="border-color:#24375a">` +
    vs.map((v) => `<div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${STATUS[v.status].color}"></span> <b>${esc(v.id)}</b> — ${STATUS[v.status].label}</div>`).join('');
}

// ---------- Véhicules ----------
function vIcon(v) {
  const c = STATUS[v.status]?.color || '#888';
  return L.divIcon({ className: '', html: `<div class="vmark ${v.status}" style="background:${c}">${v.type}</div>`, iconSize: [26, 18], iconAnchor: [13, 9] });
}
// Temps restant avant que le véhicule arrive à destination (sur les lieux, ou à la caserne au retour)
function vEta(v) {
  if (!v.move || !v.eta) return null;
  return Math.max(0, Math.round((v.eta - Date.now()) / 1000));
}
const vLabel = (v) => { const s = vEta(v); return `${v.id} — ${STATUS[v.status].label}${s != null ? ` · arrivée dans ${fmtDuration(s)}` : ''}`; };
function vPopup(v) {
  const s = vEta(v);
  const call = v.callId ? G.calls.find((c) => c.id === v.callId) : null;
  const dest = v.status === 'retour' ? 'à la caserne' : call ? `sur ${esc(call.location?.commune || call.num)}` : '';
  const left = v.route?.total && v.move ? Math.max(0, v.route.total * (1 - v.move.elapsed / v.move.simDuration)) : null;
  return `<b>${esc(v.id)}</b><br><span style="color:${STATUS[v.status].color}">●</span> ${esc(STATUS[v.status].label)}`
    + (s != null ? `<div class="veh-eta">⏱ Arrivée ${dest} dans <b>${fmtDuration(s)}</b>${left != null ? `<br><small>${fmtDist(left)} restants</small>` : ''}</div>` : '<div class="veh-eta">Pas en déplacement</div>');
}
export function updateVehicle(v) {
  const home = ['dispo', 'indispo', 'selection', 'attente'].includes(v.status);
  if (home) { if (vMarkers[v.id]) { map.removeLayer(vMarkers[v.id]); delete vMarkers[v.id]; } return; }
  if (!vMarkers[v.id]) {
    vMarkers[v.id] = L.marker(v.pos, { icon: vIcon(v), zIndexOffset: 500 }).addTo(map)
      .bindTooltip(() => vLabel(v)).bindPopup(() => vPopup(v), { autoPan: false, className: 'veh-pop' });
    vMarkers[v.id]._st = v.status;
  }
  const m = vMarkers[v.id];
  m.setLatLng(v.pos);
  if (m._st !== v.status) { m.setIcon(vIcon(v)); m._st = v.status; }
  // temps avant l'arrivée, mis à jour en direct tant que la bulle est ouverte
  if (m.isPopupOpen()) m.setPopupContent(vPopup(v));
  if (m.isTooltipOpen()) m.setTooltipContent(vLabel(v));
}
export function updateRoute(v) {
  if (vRoutes[v.id]) { map.removeLayer(vRoutes[v.id]); delete vRoutes[v.id]; }
  if (v.route && v.move) {
    const color = STATUS[v.status]?.color || '#2f8cff';
    vRoutes[v.id] = L.polyline(v.route.coords, { color, weight: 3, opacity: 0.65, dashArray: v.status === 'retour' ? '4 6' : null }).addTo(map);
  }
}

// ---------- Interventions ----------
export function setIncident(call, selected = false) {
  if (!call.location) return;
  const done = !!call.closedAt || call.phase === 'terminée';
  if (done) { removeIncident(call.id); return; } // intervention finie : elle quitte la carte
  const icon = L.divIcon({ className: '', html: `<div class="imark ${done ? 'done' : selected ? 'sel' : ''}"></div>`, iconSize: [30, 30], iconAnchor: [15, 30] });
  if (iMarkers[call.id]) { iMarkers[call.id].setLatLng([call.location.lat, call.location.lon]).setIcon(icon); }
  else iMarkers[call.id] = L.marker([call.location.lat, call.location.lon], { icon, zIndexOffset: 800 }).addTo(map);
  iMarkers[call.id].bindPopup(`<b>${esc(call.num)}</b><br>${esc(call.ticket.motif || call.tpl.titre && 'Intervention')}<br><small>${esc(call.location.label)}</small><br><button class="btn sm" data-v3d="${esc(call.id)}" style="margin-top:6px">🎥 Voir en 3D</button>`);
}
export function removeIncident(id) { if (iMarkers[id]) { map.removeLayer(iMarkers[id]); delete iMarkers[id]; } }

// Une carte cachée (affichage téléphone) a une taille nulle : on mémorise le cadrage et on l'applique à l'affichage.
let pendingView = null;
const visible = () => map.getContainer().clientWidth > 0 && map.getContainer().clientHeight > 0;
let flying = null; // cadrage en cours d'animation
function applyView(v) {
  flying = v; map.once('moveend', () => { flying = null; });
  try {
    if (v.bounds) map.flyToBounds(v.bounds, { maxZoom: 16, duration: 0.6 });
    else map.flyTo(v.latlng, v.zoom, { duration: 0.8 });
  } catch { try { v.bounds ? map.fitBounds(v.bounds) : map.setView(v.latlng, v.zoom); } catch {} }
}
function view(v) { if (visible()) { pendingView = null; applyView(v); } else pendingView = v; }
export function refreshSize() {
  // Carte cachée : on arrête une éventuelle animation (sinon calculs sur une taille nulle → NaN)
  if (!visible()) { if (flying) { pendingView = flying; flying = null; try { map.stop(); } catch {} } return; }
  map.invalidateSize();
  if (pendingView) { const v = pendingView; pendingView = null; map.setView(v.latlng || v.bounds.getCenter(), v.zoom || 15); if (v.bounds) map.fitBounds(v.bounds, { maxZoom: 16 }); } }

export function focus(latlng, zoom = 15) { view({ latlng, zoom }); bus.emit('map:mirror', { k: 'focus', latlng: [latlng[0] ?? latlng.lat, latlng[1] ?? latlng.lng], zoom }); }

// ---------- Résultats de recherche ----------
export function showCandidates(results, onPick) {
  candLayer.clearLayers();
  bus.emit('map:mirror', { k: 'cand', list: results.map((r) => ({ lat: r.lat, lon: r.lon, label: r.label })) }); // 2e écran
  results.forEach((r, i) => {
    const icon = L.divIcon({ className: '', html: `<div class="cmark">${i + 1}</div>`, iconSize: [18, 18], iconAnchor: [9, 9] });
    L.marker([r.lat, r.lon], { icon, zIndexOffset: 900 }).addTo(candLayer).bindTooltip(r.label).on('click', () => onPick && onPick(r, i));
  });
  if (results.length) {
    view({ bounds: L.latLngBounds(results.map((r) => [r.lat, r.lon])).pad(0.4) });
  }
}
export function clearCandidates() { candLayer.clearLayers(); bus.emit('map:mirror', { k: 'cand', list: [] }); }

// ---------- Géolocalisation du téléphone (cercle de précision) ----------
let geoLayer = null;
export function showGeoloc(g, fly = true) {
  if (!geoLayer) geoLayer = L.layerGroup().addTo(map);
  geoLayer.clearLayers();
  bus.emit('map:mirror', { k: 'geo', g: g && !g.pending ? { lat: g.lat, lon: g.lon, acc: g.acc, source: g.source } : null, fly }); // 2e écran
  if (!g || g.pending) return;
  const circle = L.circle([g.lat, g.lon], { radius: g.acc, color: '#20c6d6', weight: 2, fillOpacity: 0.12, dashArray: '6 4' }).addTo(geoLayer);
  L.marker([g.lat, g.lon], { icon: L.divIcon({ className: '', html: '<div class="geomark">📡</div>', iconSize: [24, 24], iconAnchor: [12, 12] }), zIndexOffset: 950 })
    .addTo(geoLayer).bindTooltip(`Téléphone de l'appelant (${g.source}) — précision ±${g.acc} m`);
  if (fly) view({ bounds: circle.getBounds().pad(0.6) });
}
export function clearGeoloc() { geoLayer?.clearLayers(); bus.emit('map:mirror', { k: 'geo', g: null }); }

// ---------- Secteurs (zone de premier appel de chaque caserne) ----------
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = []; for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper = []; for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
export function toggleSectors() {
  if (sectorLayer) { map.removeLayer(sectorLayer); sectorLayer = null; return false; }
  sectorLayer = L.layerGroup();
  const st = G.stations.filter((s) => s.service === 'pompiers');
  const pts = {};
  for (let lat = 43.33; lat <= 43.92; lat += 0.008) {
    for (let lon = 4.36; lon <= 4.98; lon += 0.01) {
      let best = null, bd = Infinity;
      for (const s of st) { const d = haversine([lat, lon], [s.lat, s.lon]); if (d < bd) { bd = d; best = s.id; } }
      if (bd < 16000) (pts[best] ||= []).push([lat, lon]);
    }
  }
  const colors = ['#2f8cff', '#2fbf71', '#ff9f1a', '#a07bff', '#20c6d6', '#ff3b52', '#ffd23f', '#58b4ff', '#c264ff'];
  st.forEach((s, i) => {
    if (!pts[s.id] || pts[s.id].length < 3) return;
    L.polygon(hull(pts[s.id]), { color: colors[i % colors.length], weight: 1.5, fillOpacity: 0.07, dashArray: '5 5' }).addTo(sectorLayer);
    L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div class="sector-label">Secteur ${s.id}</div>`, iconSize: [80, 12], iconAnchor: [40, -14] }), interactive: false }).addTo(sectorLayer);
  });
  sectorLayer.addTo(map);
  return true;
}

// ---------- Mesure de distance ----------
export function toggleMeasure() {
  if (measure) { measure.layer.remove(); measure = null; map.getContainer().style.cursor = ''; return false; }
  measure = { pts: [], layer: L.layerGroup().addTo(map) };
  map.getContainer().style.cursor = 'crosshair';
  return true;
}
function onMapClick(e) {
  if (!measure) { bus.emit('map:click', e.latlng); return; }
  if (measure.pts.length >= 2) { measure.pts = []; measure.layer.clearLayers(); }
  measure.pts.push([e.latlng.lat, e.latlng.lng]);
  L.circleMarker(e.latlng, { radius: 4, color: '#ffd23f' }).addTo(measure.layer);
  if (measure.pts.length === 2) {
    const [a, b] = measure.pts;
    L.polyline([a, b], { color: '#ffd23f', weight: 2, dashArray: '6 4' }).addTo(measure.layer);
    L.marker([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { icon: L.divIcon({ className: '', html: `<span class="measure-label">${fmtDist(haversine(a, b))}</span>`, iconSize: [70, 16] }) }).addTo(measure.layer);
  }
}

export const getMap = () => map;
