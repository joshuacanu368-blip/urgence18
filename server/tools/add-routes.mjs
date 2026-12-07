// Ajoute au répertoire hors ligne des routes réelles (API Adresse, type "street") pour les scénarios routiers.
// Usage : node server/tools/add-routes.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data', 'adresses.json');
const data = JSON.parse(readFileSync(OUT, 'utf8'));
const seen = new Set(data.map((a) => a.label));
// [recherche, commune de provenance, direction indiquée sur les panneaux]
const Q = [
  ['Route de Tarascon Arles', 'Arles', 'Tarascon'], ['Route de Fontvieille Arles', 'Arles', 'Fontvieille'],
  ['Route de Saint-Martin-de-Crau Arles', 'Arles', 'Saint-Martin-de-Crau'], ['Route de Salin Arles', 'Arles', 'Salin-de-Giraud'],
  ['Route des Saintes-Maries Arles', 'Arles', 'Saintes-Maries-de-la-Mer'], ['Route d\'Arles Fontvieille', 'Fontvieille', 'Arles'],
  ['Route d\'Arles Tarascon', 'Tarascon', 'Arles'], ['Route d\'Arles Saint-Martin-de-Crau', 'Saint-Martin-de-Crau', 'Arles'],
  ['Route de Maillane Saint-Rémy-de-Provence', 'Saint-Rémy-de-Provence', 'Maillane'], ['Route de Maussane Fontvieille', 'Fontvieille', 'Maussane'],
  ['Route d\'Arles Saintes-Maries-de-la-Mer', 'Saintes-Maries-de-la-Mer', 'Arles'], ['Route de Mouriès Saint-Martin-de-Crau', 'Saint-Martin-de-Crau', 'Mouriès'],
  ['Route de Tarascon Saint-Rémy-de-Provence', 'Saint-Rémy-de-Provence', 'Tarascon'], ['Route d\'Arles Mouriès', 'Mouriès', 'Arles'],
  ['Route de Saint-Rémy Tarascon', 'Tarascon', 'Saint-Rémy-de-Provence'], ['Route de Port-Saint-Louis Arles', 'Arles', 'Port-Saint-Louis-du-Rhône'],
];
let added = 0;
for (const [q, prov, dir] of Q) {
  try {
    const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&type=street&limit=1`);
    const j = await r.json();
    const f = j.features?.[0];
    await new Promise((res) => setTimeout(res, 150));
    if (!f || f.properties.score < 0.6 || seen.has(f.properties.label)) continue;
    const p = f.properties;
    seen.add(p.label);
    data.push({ label: p.label, type: 'street', rural: true, numero: '', voie: p.street || p.name, cp: p.postcode, commune: p.city, insee: p.citycode,
      provenance: prov, direction: dir, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
    added++;
    console.log('+', p.label);
  } catch (e) { console.error(q, e.message); }
}
writeFileSync(OUT, JSON.stringify(data, null, 1), 'utf8');
console.log(`${added} routes ajoutées, total ${data.length}`);
