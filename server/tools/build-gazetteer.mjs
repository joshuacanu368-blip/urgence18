// Construit data/adresses.json : un répertoire d'adresses RÉELLES (API Adresse, reverse geocoding)
// utilisé par le mode hors ligne et par le générateur de scénarios.
// Usage : node server/tools/build-gazetteer.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', '..', 'public', 'data', 'adresses.json');

// Centres approximatifs des communes du secteur (le point exact est fourni par l'API).
const COMMUNES = [
  { nom: 'Arles', lat: 43.6766, lon: 4.6278, r: 0.018, n: 40 },
  { nom: 'Tarascon', lat: 43.8058, lon: 4.6603, r: 0.010, n: 14 },
  { nom: 'Saint-Martin-de-Crau', lat: 43.6397, lon: 4.8125, r: 0.010, n: 14 },
  { nom: 'Fontvieille', lat: 43.7272, lon: 4.7097, r: 0.006, n: 8 },
  { nom: 'Saint-Rémy-de-Provence', lat: 43.7892, lon: 4.8317, r: 0.010, n: 12 },
  { nom: 'Raphèle-lès-Arles', lat: 43.6083, lon: 4.7083, r: 0.005, n: 6 },
  { nom: 'Mouriès', lat: 43.6900, lon: 4.8700, r: 0.006, n: 6 },
  { nom: 'Maussane-les-Alpilles', lat: 43.7220, lon: 4.8050, r: 0.005, n: 6 },
  { nom: 'Salin-de-Giraud', lat: 43.4117, lon: 4.7317, r: 0.006, n: 6 },
  { nom: 'Port-Saint-Louis-du-Rhône', lat: 43.3870, lon: 4.8030, r: 0.008, n: 8 },
  { nom: 'Saintes-Maries-de-la-Mer', lat: 43.4520, lon: 4.4280, r: 0.006, n: 8 },
  { nom: 'Graveson', lat: 43.8500, lon: 4.7730, r: 0.006, n: 6 },
  { nom: 'Eyragues', lat: 43.8410, lon: 4.8430, r: 0.005, n: 5 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seen = new Set();
const out = [];

async function reverse(lat, lon, type) {
  const url = `https://api-adresse.data.gouv.fr/reverse/?lon=${lon}&lat=${lat}${type ? '&type=' + type : ''}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'urgence18-simulateur' } });
  if (!res.ok) return null;
  const j = await res.json();
  return j.features?.[0] || null;
}

for (const c of COMMUNES) {
  let got = 0, tries = 0;
  while (got < c.n && tries < c.n * 4) {
    tries++;
    const lat = c.lat + (Math.random() * 2 - 1) * c.r;
    const lon = c.lon + (Math.random() * 2 - 1) * c.r * 1.3;
    const wantStreet = Math.random() < 0.25;
    try {
      const f = await reverse(lat, lon, wantStreet ? 'street' : 'housenumber');
      await sleep(120);
      if (!f) continue;
      const p = f.properties;
      if (seen.has(p.label)) continue;
      seen.add(p.label);
      out.push({
        label: p.label, type: p.type, numero: p.housenumber || '', voie: p.street || p.name,
        cp: p.postcode, commune: p.city, insee: p.citycode,
        lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
      });
      got++;
    } catch (e) { console.error('erreur', e.message); await sleep(500); }
  }
  console.log(`${c.nom}: ${got} adresses`);
}
// Routes et chemins en zone rurale (entre deux communes) : pour les scénarios "sur la route" / "zone isolée"
const PAIRS = [[0, 1], [0, 2], [0, 3], [0, 5], [0, 8], [0, 10], [2, 6], [3, 7], [4, 11], [4, 12], [1, 11], [2, 9], [3, 4]];
for (const [i, j] of PAIRS) {
  const a = COMMUNES[i], b = COMMUNES[j];
  let got = 0;
  for (let k = 0; k < 6 && got < 3; k++) {
    const t = 0.25 + Math.random() * 0.5;
    const lat = a.lat + (b.lat - a.lat) * t + (Math.random() - 0.5) * 0.01;
    const lon = a.lon + (b.lon - a.lon) * t + (Math.random() - 0.5) * 0.01;
    try {
      const f = await reverse(lat, lon, 'street');
      await sleep(120);
      if (!f) continue;
      const p = f.properties;
      if (seen.has(p.label)) continue;
      // garde le point sur la route renvoyé par l'API (pas le point aléatoire)
      seen.add(p.label);
      out.push({
        label: p.label, type: 'street', rural: true, numero: '', voie: p.street || p.name,
        cp: p.postcode, commune: p.city, insee: p.citycode, direction: b.nom, provenance: a.nom,
        lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
      });
      got++;
    } catch (e) { await sleep(500); }
  }
  console.log(`Rural ${a.nom} -> ${b.nom}: ${got}`);
}

writeFileSync(OUT, JSON.stringify(out, null, 1), 'utf8');
console.log(`Total ${out.length} adresses -> ${OUT}`);
