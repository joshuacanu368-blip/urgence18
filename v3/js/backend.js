// Mode AUTONOME (sans serveur Node) : utilisé quand le jeu est installé en PWA depuis GitHub Pages.
// Reproduit les routes /api/... du serveur local directement dans le navigateur :
// - géocodage : API Adresse (data.gouv.fr) puis Géoplateforme IGN en secours, puis répertoire hors ligne
// - itinéraires : OSRM public
// - IA : Ollama sur ce PC si présent (nécessite OLLAMA_ORIGINS, voir README)
// - sauvegardes : stockage local du navigateur (localStorage)

import { getRegion } from './region.js';
const REGION = getRegion(); // V3 : secteur choisi par le joueur (adresses réelles, centre de la carte)
const C = REGION?.city || { lat: 46.6, lon: 2.4, nom: 'Paris' };
const LS = {
  get: (k, d = null) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

let gazetteer = null;
async function gaz() {
  if (!gazetteer) gazetteer = REGION?.gazetteer || [];
  return gazetteer;
}

async function fetchJson(url, ms = 6000, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// petit cache persistant (limité) pour économiser les requêtes et aider hors ligne
const cache = LS.get('u3-cache', {});
function cacheGet(k) { return cache[k]?.v ?? null; }
function cacheSet(k, v) {
  cache[k] = { v, t: Date.now() };
  const keys = Object.keys(cache);
  if (keys.length > 300) keys.sort((a, b) => cache[a].t - cache[b].t).slice(0, 60).forEach((x) => delete cache[x]);
  LS.set('u3-cache', cache);
}

// Recherche d'adresse : seulement dans le secteur (sinon une « rue de la Gare » d'un autre département
// envoyait les engins à une heure de route). Les adresses des appels viennent du répertoire du secteur : on le consulte aussi.
const SECTOR_KM = 40;
const kmTo = (a) => { const r = Math.PI / 180, x = Math.sin(((a.lat - C.lat) * r) / 2) ** 2 + Math.cos(C.lat * r) * Math.cos(a.lat * r) * Math.sin(((a.lon - C.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
export const inSector = (a) => !REGION || kmTo(a) <= SECTOR_KM;
async function sectorSearch(text) {
  let found = null;
  for (const url of GEOCODERS) {
    try {
      const get = async (q) => ((await fetchJson(url(q))).features || []).map(mapFeature);
      let res = (await get(text))
        .filter((r) => inSector(r) && (r.score ?? 1) >= 0.4);
      if (!res.length && REGION && !norm(text).includes(norm(C.nom))) res = (await get(`${text} ${C.nom}`)).filter((r) => inSector(r) && (r.score ?? 1) >= 0.4); // on précise la ville
      found = res; break;
    } catch { /* serveur suivant */ }
  }
  const local = await localSearch(text);
  if (found === null) return { results: local, source: 'hors-ligne' };
  const seen = new Set(found.map((r) => norm(r.label)));
  const extra = local.filter((r) => r.score >= 0.7 && !seen.has(norm(r.label))); // adresse exacte du répertoire du secteur
  return { results: [...extra, ...found].slice(0, 8), source: 'api-adresse' };
}

const GEOCODERS = [
  (q) => `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=10&lat=${C.lat.toFixed(3)}&lon=${C.lon.toFixed(3)}`,
  (q) => `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=10&lat=${C.lat.toFixed(3)}&lon=${C.lon.toFixed(3)}`,
];
const REVERSERS = [
  (la, lo) => `https://api-adresse.data.gouv.fr/reverse/?lon=${lo}&lat=${la}`,
  (la, lo) => `https://data.geopf.fr/geocodage/reverse?lon=${lo}&lat=${la}`,
];
const mapFeature = (f) => ({
  label: f.properties.label, type: f.properties.type, numero: f.properties.housenumber || '',
  voie: f.properties.street || f.properties.name, cp: f.properties.postcode, commune: f.properties.city,
  insee: f.properties.citycode, score: f.properties.score, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], source: 'api-adresse',
});

async function localSearch(q, limit = 6) {
  const words = norm(q).split(' ').filter((w) => w.length > 1);
  if (!words.length) return [];
  return (await gaz()).map((a) => {
    const hay = norm(`${a.label} ${a.commune}`);
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += w.length > 3 ? 2 : 1;
    if (a.numero && words.includes(a.numero)) s += 2;
    return { a, s: s / (words.length * 2) };
  }).filter((x) => x.s > 0.35).sort((x, y) => y.s - x.s).slice(0, limit).map(({ a, s }) => ({ ...a, score: Math.min(0.95, s), source: 'local' }));
}

async function online() {
  const q = encodeURIComponent(C.nom);
  try { await fetchJson(`https://api-adresse.data.gouv.fr/search/?q=${q}&limit=1`, 3000); return true; }
  catch { try { await fetchJson(`https://data.geopf.fr/geocodage/search?q=${q}&limit=1`, 3000); return true; } catch { return false; } }
}

async function ollamaTags() {
  try { const j = await fetchJson('http://127.0.0.1:11434/api/tags', 1500); return (j.models || []).map((m) => m.name); } catch { return []; }
}

const routes = {
  async status() {
    const models = await ollamaTags();
    return { ollama: models.length > 0, models, piper: false, online: await online(), gazetteer: (await gaz()).length, standalone: true };
  },
  async 'geo/search'(q) {
    const text = q.get('q') || '';
    const key = 'secteur:' + norm(text);
    const c = cacheGet(key);
    if (c) return { results: c, source: 'cache' };
    const r = await sectorSearch(text);
    if (r.source !== 'hors-ligne' && REGION) cacheSet(key, r.results); // jamais sans le secteur chargé
    return r;
  },
  async 'geo/reverse'(q) {
    const lat = +q.get('lat'), lon = +q.get('lon');
    for (const url of REVERSERS) {
      try {
        const j = await fetchJson(url(lat, lon));
        const f = j.features?.[0];
        if (f) return { result: { label: f.properties.label, commune: f.properties.city, cp: f.properties.postcode, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] } };
      } catch {}
    }
    let best = null, bd = Infinity;
    for (const a of await gaz()) { const d = (a.lat - lat) ** 2 + (a.lon - lon) ** 2; if (d < bd) { bd = d; best = a; } }
    return { result: best ? { ...best, approx: true } : null };
  },
  async 'geo/random'(q) {
    const commune = q.get('commune'), type = q.get('type'), rural = q.get('rural');
    const all = await gaz();
    let pool = all.filter((a) => (!commune || a.commune === commune) && (!type || a.type === type) && (rural == null || (rural === '1' ? !!a.rural : !a.rural)));
    if (!pool.length) pool = all;
    return { result: pool[Math.floor(Math.random() * pool.length)] || null };
  },
  async route(q) {
    const a = (q.get('from') || '').split(',').map(Number), b = (q.get('to') || '').split(',').map(Number);
    const key = `route:${a.map((x) => x.toFixed(4))};${b.map((x) => x.toFixed(4))}`;
    const c = cacheGet(key);
    if (c) return { route: c };
    try {
      const j = await fetchJson(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, 7000);
      const r = j.routes?.[0];
      if (!r) return { route: null };
      // géométrie allégée pour le cache
      const coords = r.geometry.coordinates.filter((_, i, arr) => i % 2 === 0 || i === arr.length - 1).map(([lo, la]) => [la, lo]);
      const out = { distance: r.distance, duration: r.duration, coords, source: 'osrm' };
      cacheSet(key, out);
      return { route: out };
    } catch { return { route: null }; }
  },
  async 'ai/chat'(q, body) {
    const models = await ollamaTags();
    if (!models.length) return { ok: false };
    const model = models.find((m) => /mistral|llama|qwen|gemma/i.test(m)) || models[0];
    try {
      const j = await fetchJson('http://127.0.0.1:11434/api/chat', 20000, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: (body.messages || []).slice(-30), stream: false, options: { temperature: 0.8, num_predict: 120 } }),
      });
      return { ok: true, text: (j.message?.content || '').trim(), model };
    } catch { return { ok: false }; }
  },
  async profile(q, body, method) {
    if (method === 'POST') { LS.set('u3-profile', body); return { ok: true }; }
    return { profile: LS.get('u3-profile') };
  },
  async missions(q, body, method) {
    const arr = LS.get('u3-missions', []);
    if (method === 'POST') { const id = (arr[0]?.id || 0) + 1; arr.unshift({ id, date: new Date().toISOString(), ...body }); LS.set('u3-missions', arr.slice(0, 300)); return { ok: true, id }; }
    return { missions: arr.slice(0, +(q.get('limit') || 100)) };
  },
  async reset() { localStorage.removeItem('u3-profile'); localStorage.removeItem('u3-missions'); return { ok: true }; },
};

export async function localApi(path, opts = {}) {
  const u = new URL(path.replace(/^\/?api\//, ''), 'http://x/');
  const fn = routes[u.pathname.slice(1)];
  if (!fn) throw new Error(`${path} -> 404 (mode autonome)`);
  return fn(u.searchParams, opts.body || {}, opts.body ? 'POST' : 'GET');
}
