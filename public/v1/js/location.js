// Localisation : extraction des éléments d'adresse dans les paroles de l'appelant,
// recherche via l'API Adresse (ou le répertoire hors ligne), coordonnées GPS.
import { api, norm } from './util.js';

export const COMMUNES = ['Arles', 'Tarascon', 'Saint-Martin-de-Crau', 'Fontvieille', 'Saint-Rémy-de-Provence', 'Mouriès', 'Maussane-les-Alpilles',
  'Paradou', 'Graveson', 'Eyragues', 'Port-Saint-Louis-du-Rhône', 'Saintes-Maries-de-la-Mer', 'Fourques', 'Beaucaire', 'Maillane',
  'Raphèle-lès-Arles', 'Salin-de-Giraud', 'Les Baux-de-Provence', 'Mas-Thibert', 'Moulès', 'Boulbon', 'Barbentane'];

// Communes voisines (pour les appelants qui se trompent de commune)
export const NEIGHBORS = {
  'Arles': ['Fourques', 'Raphèle-lès-Arles', 'Fontvieille'], 'Tarascon': ['Beaucaire', 'Boulbon'], 'Saint-Martin-de-Crau': ['Arles', 'Mouriès'],
  'Fontvieille': ['Paradou', 'Arles'], 'Saint-Rémy-de-Provence': ['Eyragues', 'Maillane'], 'Mouriès': ['Maussane-les-Alpilles', 'Saint-Martin-de-Crau'],
  'Maussane-les-Alpilles': ['Paradou', 'Mouriès'], 'Port-Saint-Louis-du-Rhône': ['Fos-sur-Mer', 'Salin-de-Giraud'], 'Saintes-Maries-de-la-Mer': ['Arles'],
  'Graveson': ['Maillane', 'Tarascon'], 'Eyragues': ['Saint-Rémy-de-Provence', 'Graveson'], 'Paradou': ['Maussane-les-Alpilles', 'Fontvieille'],
  'Fourques': ['Arles', 'Beaucaire'],
};

const VOIE = '(?:rue|avenue|av\\.?|boulevard|bd|chemin|route|place|impasse|allée|allee|quai|cours|traverse|lotissement|montée|montee|square|passage|hameau|résidence|residence|rd ?\\d+|petite route|grande route)';
const STOP = /\s+(?:à|a|sur|vers|près|pres|juste|euh|en|dans|direction|au niveau|devant|derrière|derriere|pas)\s+.*$|[,.!?;…«»].*$/i;

const communeRe = COMMUNES.map((c) => ({ name: c, n: norm(c) }));

// Analyse les phrases de l'appelant et retourne les éléments trouvés
export function extractAddress(texts) {
  const all = texts.join(' \n ');
  const out = { numero: '', voie: '', commune: '', cp: '', gps: null, found: [] };
  // GPS
  const g = all.match(/(4[0-9][.,]\d{3,})\s*[,;]?\s+(-?[0-9][.,]\d{3,})/);
  if (g) { out.gps = [parseFloat(g[1].replace(',', '.')), parseFloat(g[2].replace(',', '.'))]; out.found.push('coordonnées GPS'); }
  // numéro + voie (on garde la dernière mention : les corrections arrivent après)
  const reNum = new RegExp(`\\b(\\d{1,4}\\s*(?:bis|ter)?)\\s*,?\\s+(${VOIE}\\b[^\\n]*)`, 'gi');
  let m, lastNum = null;
  while ((m = reNum.exec(all))) lastNum = m;
  if (lastNum) { out.numero = lastNum[1].replace(/\s+/g, ''); out.voie = lastNum[2].replace(STOP, '').trim(); }
  if (!out.voie) {
    const reVoie = new RegExp(`(?:^|[\\s«:,])(${VOIE}\\b[^\\n]*)`, 'gi');
    let last = null;
    while ((m = reVoie.exec(all))) last = m;
    if (last) out.voie = last[1].replace(STOP, '').trim();
  }
  // "c'est le 12" isolé
  if (!out.numero) { const n = all.match(/(?:c'est le|au|numéro)\s+(\d{1,4})\b(?!\s*(?:ans|étages?|e |ème|mètres|minutes|centim))/i); if (n) out.numero = n[1]; }
  if (out.voie && out.voie.length > 60) out.voie = out.voie.slice(0, 60);
  if (out.numero) out.found.push('numéro'); if (out.voie) out.found.push('voie');
  // code postal
  const cp = all.match(/\b(1[03]\d{3}|30\d{3}|84\d{3})\b/g);
  if (cp) { out.cp = cp[cp.length - 1]; out.found.push('code postal'); }
  // commune : priorité aux corrections ("pas à X" exclu) et aux formes "à X" / "sur X"
  const nAll = ' ' + norm(all) + ' ';
  const excluded = new Set();
  for (const c of communeRe) if (new RegExp(`pas (a|sur) ${c.n}\\b`).test(nAll)) excluded.add(c.name);
  let best = null, bestPos = -1;
  for (const c of communeRe) {
    if (excluded.has(c.name)) continue;
    const re = new RegExp(`(?:\\ba|\\bsur|commune de|on est a|c'est a|est a)\\s+(?:la commune de\\s+)?${c.n}\\b`, 'g');
    let mm; while ((mm = re.exec(nAll))) if (mm.index > bestPos) { bestPos = mm.index; best = c.name; }
  }
  if (!best) {
    for (const c of communeRe) {
      if (excluded.has(c.name)) continue;
      const re = new RegExp(`(?<!(?:vers|direction|direction de|venait de|venions de|vient de|de) )\\b${c.n}\\b`, 'g');
      let mm; while ((mm = re.exec(nAll))) if (mm.index > bestPos) { bestPos = mm.index; best = c.name; }
    }
  }
  if (best) { out.commune = best; out.found.push('commune'); }
  out.query = [out.numero, out.voie, out.cp, out.commune].filter(Boolean).join(' ').trim();
  return out;
}

export function parseGps(q) {
  const m = String(q).match(/^\s*(-?\d{1,2}[.,]\d+)\s*[,; ]\s*(-?\d{1,3}[.,]\d+)\s*$/);
  return m ? [parseFloat(m[1].replace(',', '.')), parseFloat(m[2].replace(',', '.'))] : null;
}

export async function searchAddress(q) {
  const gps = parseGps(q);
  if (gps) {
    const r = await api(`/api/geo/reverse?lat=${gps[0]}&lon=${gps[1]}`);
    const near = r.result;
    return { source: 'gps', results: [{ label: `Position GPS ${gps[0].toFixed(5)}, ${gps[1].toFixed(5)}${near ? ` (près de ${near.label})` : ''}`, lat: gps[0], lon: gps[1], commune: near?.commune || '', cp: near?.cp || '', voie: near?.label || '', numero: '', score: 1, type: 'gps' }] };
  }
  return api(`/api/geo/search?q=${encodeURIComponent(q)}`);
}

export const randomAddress = (params = {}) => api('/api/geo/random?' + new URLSearchParams(params)).then((r) => r.result);
