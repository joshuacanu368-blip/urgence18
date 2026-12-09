// URGENCE 18 — serveur local (aucune dépendance payante, aucune clé).
// - Sert l'interface (public/) et Leaflet (node_modules)
// - Proxy + cache SQLite : API Adresse (géocodage), OSRM (itinéraires)
// - Pont vers Ollama (IA locale) si présent
// - Synthèse vocale Piper si configurée (facultatif)
// - Sauvegardes (profil, missions) en SQLite
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const db = require('./db');
const config = require('./config');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const GAZETTEER = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(PUBLIC, 'data', 'adresses.json'), 'utf8')); }
  catch { return []; }
})();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.map': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.onnx': 'application/octet-stream',
};

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 2e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('trop gros')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('JSON invalide')); }
    });
    req.on('error', reject);
  });
}

function serveFile(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) return send(res, 403, { error: 'interdit' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'introuvable' });
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

async function fetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'urgence18-simulateur-local' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// ---------- Géocodage ----------
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function localSearch(q, limit = 6) {
  const words = norm(q).split(' ').filter((w) => w.length > 1);
  if (!words.length) return [];
  const scored = GAZETTEER.map((a) => {
    const hay = norm(`${a.label} ${a.commune}`);
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += w.length > 3 ? 2 : 1;
    if (a.numero && words.includes(a.numero)) s += 2;
    return { a, s: s / (words.length * 2) };
  }).filter((x) => x.s > 0.35).sort((x, y) => y.s - x.s).slice(0, limit);
  return scored.map(({ a, s }) => ({ ...a, score: Math.min(0.95, s), source: 'local' }));
}

async function geoSearch(q) {
  const key = 'search:' + norm(q);
  const cached = db.cacheGet(key);
  if (cached) return { results: cached, source: 'cache' };
  try {
    const qs = `q=${encodeURIComponent(q)}&limit=6&lat=43.68&lon=4.68`;
    // API Adresse, puis Géoplateforme IGN (même format) en secours
    const j = await fetchJson(`https://api-adresse.data.gouv.fr/search/?${qs}`).catch(() => fetchJson(`https://data.geopf.fr/geocodage/search?${qs}`));
    const results = (j.features || []).map((f) => ({
      label: f.properties.label, type: f.properties.type, numero: f.properties.housenumber || '',
      voie: f.properties.street || f.properties.name, cp: f.properties.postcode, commune: f.properties.city,
      insee: f.properties.citycode, score: f.properties.score,
      lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], source: 'api-adresse',
    }));
    db.cacheSet(key, results);
    return { results, source: 'api-adresse' };
  } catch {
    return { results: localSearch(q), source: 'hors-ligne' };
  }
}

async function geoReverse(lat, lon) {
  try {
    const j = await fetchJson(`https://api-adresse.data.gouv.fr/reverse/?lon=${lon}&lat=${lat}`);
    const f = j.features?.[0];
    if (!f) return null;
    return { label: f.properties.label, commune: f.properties.city, cp: f.properties.postcode, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  } catch {
    let best = null, bd = Infinity;
    for (const a of GAZETTEER) { const d = (a.lat - lat) ** 2 + (a.lon - lon) ** 2; if (d < bd) { bd = d; best = a; } }
    return best ? { ...best, approx: true } : null;
  }
}

// ---------- Itinéraires (OSRM public, gratuit) ----------
async function route(a, b) {
  const key = `route:${(+a[0]).toFixed(4)},${(+a[1]).toFixed(4)};${(+b[0]).toFixed(4)},${(+b[1]).toFixed(4)}`;
  const cached = db.cacheGet(key);
  if (cached) return cached;
  try {
    const j = await fetchJson(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, 7000);
    const r = j.routes?.[0];
    if (!r) throw new Error('pas de route');
    const out = { distance: r.distance, duration: r.duration, coords: r.geometry.coordinates.map(([lo, la]) => [la, lo]), source: 'osrm' };
    db.cacheSet(key, out);
    return out;
  } catch { return null; }
}

// ---------- IA locale (Ollama) ----------
let ollamaState = { ok: false, models: [], checked: 0 };
async function checkOllama(force = false) {
  if (!force && Date.now() - ollamaState.checked < 15000) return ollamaState;
  try {
    const j = await fetchJson(`${config.ollamaUrl}/api/tags`, 1500);
    const models = (j.models || []).map((m) => m.name);
    ollamaState = { ok: models.length > 0, models, checked: Date.now() };
  } catch { ollamaState = { ok: false, models: [], checked: Date.now() }; }
  return ollamaState;
}

async function ollamaChat(messages) {
  const st = await checkOllama();
  if (!st.ok) return null;
  const model = st.models.includes(config.ollamaModel) ? config.ollamaModel
    : (st.models.find((m) => /mistral|llama|qwen|gemma/i.test(m)) || st.models[0]);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), config.ollamaTimeoutMs);
  try {
    const r = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false, options: { temperature: 0.8, num_predict: 120 } }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return { text: (j.message?.content || '').trim(), model };
  } catch { return null; } finally { clearTimeout(t); }
}

// ---------- Synthèse vocale Piper (facultative) ----------
function piperAvailable() {
  return !!(config.piperPath && fs.existsSync(config.piperPath) && config.piperVoices && Object.keys(config.piperVoices).length);
}
function piperSpeak(text, voice) {
  return new Promise((resolve, reject) => {
    const model = config.piperVoices[voice] || Object.values(config.piperVoices)[0];
    const out = path.join(require('node:os').tmpdir(), `u18-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
    const p = spawn(config.piperPath, ['--model', model, '--output_file', out], { windowsHide: true });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('piper code ' + code));
      fs.readFile(out, (e, buf) => { fs.unlink(out, () => {}); e ? reject(e) : resolve(buf); });
    });
    p.stdin.end(text);
  });
}

// ---------- Routeur ----------
async function api(req, res, url) {
  const p = url.pathname;
  const q = url.searchParams;
  if (p === '/api/status') {
    const o = await checkOllama(q.has('refresh'));
    let online = false;
    try { await fetchJson('https://api-adresse.data.gouv.fr/search/?q=arles&limit=1', 2500); online = true; } catch {}
    return send(res, 200, { ollama: o.ok, models: o.models, piper: piperAvailable(), online, gazetteer: GAZETTEER.length });
  }
  if (p === '/api/geo/search') return send(res, 200, await geoSearch(q.get('q') || ''));
  if (p === '/api/geo/reverse') return send(res, 200, { result: await geoReverse(+q.get('lat'), +q.get('lon')) });
  if (p === '/api/geo/random') {
    const commune = q.get('commune');
    const type = q.get('type');
    const rural = q.get('rural');
    let pool = GAZETTEER.filter((a) => (!commune || a.commune === commune) && (!type || a.type === type)
      && (rural == null || (rural === '1' ? !!a.rural : !a.rural)));
    if (!pool.length) pool = GAZETTEER;
    return send(res, 200, { result: pool[Math.floor(Math.random() * pool.length)] || null });
  }
  if (p === '/api/route') {
    const a = (q.get('from') || '').split(',').map(Number), b = (q.get('to') || '').split(',').map(Number);
    if (a.length !== 2 || b.length !== 2 || a.some(isNaN) || b.some(isNaN)) return send(res, 400, { error: 'coordonnées invalides' });
    return send(res, 200, { route: await route(a, b) });
  }
  if (p === '/api/ai/chat' && req.method === 'POST') {
    const body = await readBody(req);
    const r = await ollamaChat(Array.isArray(body.messages) ? body.messages.slice(-30) : []);
    return send(res, 200, r ? { ok: true, ...r } : { ok: false });
  }
  if (p === '/api/tts' && req.method === 'POST') {
    if (!piperAvailable()) return send(res, 501, { error: 'Piper non configuré' });
    const body = await readBody(req);
    try { return send(res, 200, await piperSpeak(String(body.text || '').slice(0, 600), body.voice), 'audio/wav'); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (p === '/api/profile') {
    if (req.method === 'POST') { db.saveProfile(await readBody(req)); return send(res, 200, { ok: true }); }
    return send(res, 200, { profile: db.loadProfile() });
  }
  if (p === '/api/missions') {
    if (req.method === 'POST') { const id = db.addMission(await readBody(req)); return send(res, 200, { ok: true, id }); }
    return send(res, 200, { missions: db.listMissions(+(q.get('limit') || 100)) });
  }
  if (p === '/api/reset' && req.method === 'POST') { db.resetAll(); return send(res, 200, { ok: true }); }
  return send(res, 404, { error: 'route inconnue' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    // un dossier (ex. /v1/ = ancienne version) sert son index.html, comme sur GitHub Pages
    const rel = url.pathname.endsWith('/') ? decodeURIComponent(url.pathname.slice(1)) + 'index.html' : decodeURIComponent(url.pathname.slice(1));
    return serveFile(res, PUBLIC, rel);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

server.listen(config.port, config.host, async () => {
  const o = await checkOllama(true);
  console.log(`\n  URGENCE 18 — simulateur prêt : http://localhost:${config.port}\n`);
  if (config.host === '0.0.0.0') {
    const ips = Object.values(require('node:os').networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
    console.log('  Sur votre téléphone (même Wi-Fi), ouvrez :');
    for (const ip of ips) console.log(`     http://${ip}:${config.port}`);
    console.log('');
  }
  console.log(`  IA locale Ollama : ${o.ok ? 'OK (' + o.models.join(', ') + ')' : 'absente -> moteur de dialogue intégré'}`);
  console.log(`  Synthèse Piper   : ${piperAvailable() ? 'OK' : 'non configurée -> voix Windows du navigateur'}`);
  console.log(`  Adresses hors ligne : ${GAZETTEER.length}\n`);
});
