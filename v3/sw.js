// Service worker URGENCE 18 V3 (cache « u3- », séparé de la v2) : rend le jeu installable et jouable hors ligne,
// et permet les mises à jour sans réinstallation.
// VERSION est remplacée automatiquement par GitHub à chaque publication : un nouveau numéro
// = une nouvelle version détectée par l'application, qui propose « Mettre à jour ».
const VERSION = '__BUILD__';
const DEV = VERSION.startsWith('__');
const CACHE = 'u3-' + VERSION;

const SHELL = [
  './', 'index.html', 'carte.html', 'js/carte.js', 'js/mapscreen.js', 'js/archive.js', 'js/tutorial.js', 'manifest.webmanifest', 'version.json', 'css/app.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'js/app.js', 'js/ai.js', 'js/audio.js', 'js/backend.js', 'js/dialogue.js', 'js/emotion.js','js/fleet.js', 'js/game.js',
  'js/location.js', 'js/map.js', 'js/progress.js', 'js/pwa.js','js/scoring.js', 'js/ticket.js', 'js/util.js', 'js/voice.js',
  'js/data/people.js', 'js/data/qualif.js', 'js/data/scenarios.js', 'js/data/scenarios-crise.js', 'js/data/scenarios-plus.js', 'js/data/scenarios-more.js', 'js/admin.js', 'js/calendar.js', 'js/region.js', 'js/citypicker.js', 'js/data/stations.js', 'js/wizard.js', 'js/sttfix.js', 'js/neural.js', 'js/neural-worker.js', 'js/autofill.js', 'js/bilan.js', 'js/radiovoice.js', 'js/channels.js', 'js/radiotalk.js', 'js/tactical.js', 'js/radiobrain.js', 'js/radiohost.js', 'js/radiolink.js', 'js/radiofx.js', 'js/ptt.js', 'js/qr.js', 'js/radioui.js', 'js/shop.js', 'js/caserne.js', 'js/layout.js', 'js/auth.js', 'js/cloud.js', 'js/cloud-config.js', 'js/rewards.js', 'js/data/scenarios-extra.js', 'js/data/exams.js', 'js/data/scenarios-doublons.js', 'js/scene3d/kit.js', 'js/scene3d/decors.js', 'js/scene3d/missions.js', 'js/scene3d/viewer.js', 'js/vendor/three.module.min.js',
  'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
];

self.addEventListener('install', (e) => {
  // Télécharge toute la nouvelle version en arrière-plan, sans interrompre la partie en cours.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
  if (DEV) self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('u3-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// L'application demande l'activation quand le joueur clique « Mettre à jour ».
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'VERSION') e.source?.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Tout ce qui est externe (cartes, API Adresse, itinéraires, Ollama) ou dynamique (serveur local /api) : réseau direct.
  if (url.origin !== location.origin || url.pathname.includes('/api/')) return;  // Moteur des voix neuronales (gros fichiers) : cache séparé « voix-u18 », conservé d'une version à l'autre
  if (/\/vendor\/(ort|piper)\//.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open('voix-u18');
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    })());
    return;
  }
  const isPage = req.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (DEV || url.pathname.endsWith('/version.json')) {
      // Développement local : toujours la dernière version des fichiers, cache seulement en secours.
      try { const r = await fetch(req); if (r.ok) cache.put(req, r.clone()); return r; }
      catch { return (await cache.match(req, { ignoreSearch: true })) || (isPage && cache.match(/\/carte\.html$/.test(url.pathname) ? 'carte.html' : 'index.html')) || Response.error(); }
    }
    // pages : la page demandée (index.html ou carte.html du 2e écran), sinon le jeu
    const hit = isPage ? ((/\/carte\.html$/.test(url.pathname) && await cache.match('carte.html')) || await cache.match('index.html')) : await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { const r = await fetch(req); if (r.ok) cache.put(req, r.clone()); return r; }
    catch { return Response.error(); }
  })());
});
