// URGENCE 18 V3 — « Ma ville » : le joueur choisit sa ville, et le jeu construit son secteur à partir de
// données publiques et gratuites :
//  - communes : API Découpage administratif (geo.api.gouv.fr) ;
//  - casernes de pompiers, commissariats, brigades de gendarmerie, hôpitaux avec urgences, hélistations :
//    OpenStreetMap (service Overpass) ;
//  - adresses réelles pour les appels : Base Adresse Nationale (api-adresse.data.gouv.fr, géocodage inverse).
// Le résultat est gardé sur l'appareil (clé « u3-region ») : on ne le télécharge qu'une fois par ville.
// Les engins, équipages et événements restent fictifs.

const KEY = 'u3-region';
export const REGION_VERSION = 1;
export const RADIUS_KM = 25; // secteur couvert autour de la ville

export function getRegion() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); return r && r.v === REGION_VERSION && r.stations?.length ? r : null; } catch { return null; }
}
export const saveRegion = (r) => localStorage.setItem(KEY, JSON.stringify(r));
export const clearRegion = () => localStorage.removeItem(KEY);

// ---------- Ville du compte ----------
// Chaque compte garde sa ville (secteur compressé), sur l'appareil et en ligne : sur un nouvel appareil,
// on se connecte et on retrouve sa ville sans la choisir de nouveau.
const AKEY = (acc) => `u3-city:${acc.id}`, OWNER = 'u3-region-owner';
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
export async function packRegion(r) {
  let z = null; try { z = b64(await pipe(JSON.stringify(r), new CompressionStream('gzip'))); } catch { /* vieux navigateur : seul le nom de la ville est gardé */ }
  return { at: r.builtAt, city: r.city, z };
}
export async function unpackRegion(p) {
  try { const r = JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(p.z), (c) => c.charCodeAt(0)), new DecompressionStream('gzip')))); return r.v === REGION_VERSION && r.stations?.length ? r : null; } catch { return null; }
}
export const accountCity = (acc) => { try { return JSON.parse(localStorage.getItem(AKEY(acc))); } catch { return null; } };
export async function keepRegion(acc, r = getRegion()) {
  if (!acc || !r) return;
  try { localStorage.setItem(OWNER, acc.id); localStorage.setItem(AKEY(acc), JSON.stringify(await packRegion(r))); } catch { /* mémoire pleine : la ville reste sur l'appareil */ }
}
// Après la connexion : 'ok' (secteur prêt), 'reload' (secteur du compte remis en place), { city } (à reconstruire) ou null (à choisir)
export async function regionFor(acc) {
  const cur = getRegion(), mine = accountCity(acc), owner = localStorage.getItem(OWNER);
  if (!mine?.city) { if (!cur || (owner && owner !== acc.id)) return null; await keepRegion(acc, cur); return 'ok'; }
  if (cur && cur.builtAt === mine.at) { localStorage.setItem(OWNER, acc.id); return 'ok'; }
  const r = await unpackRegion(mine);
  if (!r) return cur?.city.code === mine.city.code ? 'ok' : { city: mine.city };
  try { saveRegion(r); localStorage.setItem(OWNER, acc.id); } catch { /* mémoire pleine */ }
  return getRegion()?.builtAt === mine.at ? 'reload' : cur ? 'ok' : null;
}

// ---------- Outils ----------
const toRad = (d) => (d * Math.PI) / 180;
export function km(a, b) { // distance en km entre {lat, lon}
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x));
}
function offset(p, meters, angle) { // point à « meters » de p dans la direction « angle »
  return { lat: p.lat + (meters * Math.cos(angle)) / 111320, lon: p.lon + (meters * Math.sin(angle)) / (111320 * Math.cos(toRad(p.lat))) };
}
async function fetchJson(url, { ms = 15000, ...opts } = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ctrl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const de = (nom) => (/^[aeiouyéèêh]/i.test(norm(nom)) ? `d'${nom}` : `de ${nom}`);

// Petit lecteur CSV (guillemets gérés), pour le géocodage inverse groupé de la BAN
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0]) rows.push(row); row = []; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// ---------- 1. Recherche de la ville ----------
export async function searchCities(q) {
  q = String(q || '').trim();
  if (q.length < 2) return [];
  const f = 'fields=nom,code,centre,codesPostaux,population,codeDepartement&format=json';
  const url = /^\d{5}$/.test(q) ? `https://geo.api.gouv.fr/communes?codePostal=${q}&${f}` : `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&${f}&boost=population&limit=8`;
  const list = await fetchJson(url, { ms: 8000 });
  return list.filter((c) => c.centre).map((c) => ({
    nom: c.nom, code: c.code, dep: c.codeDepartement, pop: c.population || 0, cp: (c.codesPostaux || [])[0] || '',
    lat: c.centre.coordinates[1], lon: c.centre.coordinates[0],
  }));
}

// ---------- 2. Casernes, police, hôpitaux, hélistations (OpenStreetMap) ----------
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter', 'https://z.overpass-api.de/api/interpreter'];
export function overpassQuery(c) {
  const at = (r) => `(around:${r},${c.lat.toFixed(5)},${c.lon.toFixed(5)})`;
  return `[out:json][timeout:60];(nwr["amenity"="fire_station"]${at(RADIUS_KM * 1000 + 5000)};nwr["amenity"="police"]${at(RADIUS_KM * 1000 + 5000)};`
    + `nwr["amenity"="hospital"]["emergency"="yes"]${at(90000)};nwr["amenity"="hospital"]${at(35000)};nwr["aeroway"~"^(helipad|heliport)$"]${at(90000)};);out center tags;`;
}
async function overpass(c, ms = 50000) {
  const url = `?data=${encodeURIComponent(overpassQuery(c))}`;
  // on interroge plusieurs serveurs publics en même temps et on garde la première bonne réponse
  return Promise.any(OVERPASS.map(async (u) => {
    const j = await fetchJson(u + url, { ms });
    if (!Array.isArray(j.elements) || !j.elements.length) throw new Error('réponse vide');
    return j.elements;
  }));
}
// Secours si les serveurs Overpass sont saturés : recherche Nominatim (OpenStreetMap), une requête par seconde
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function box(c, kmR) { const d = offset(c, kmR * 1414, Math.PI / 4 * 3), u = offset(c, kmR * 1414, -Math.PI / 4); return [Math.min(d.lon, u.lon), Math.max(d.lat, u.lat), Math.max(d.lon, u.lon), Math.min(d.lat, u.lat)].map((x) => x.toFixed(4)).join(','); }
export function nominatimToElements(list) {
  return (list || []).map((x) => ({
    type: x.osm_type, id: x.osm_id, lat: +x.lat, lon: +x.lon,
    tags: { [x.category === 'aeroway' ? 'aeroway' : 'amenity']: x.type, name: x.name || '', ...(x.extratags || {}) },
  })).filter((e) => ['fire_station', 'police', 'hospital', 'helipad', 'heliport'].includes(e.tags.amenity || e.tags.aeroway));
}
async function nominatim(c) {
  const plan = [['fire_station', 8], ['fire_station', 30], ['police', 8], ['police', 30], ['hospital', 30], ['hospital', 90], ['helipad', 90]];
  const els = [];
  for (const [what, r] of plan) {
    try {
      const j = await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&bounded=1&limit=50&amenity=${what}&viewbox=${box(c, r)}`, { ms: 12000 });
      els.push(...nominatimToElements(j));
    } catch {}
    await wait(1100);
  }
  if (!els.length) throw new Error('Nominatim indisponible');
  return els;
}

const BAD_FIRE = /mus[ée]e|ancien|amicale|[ée]cole|formation|union d[ée]partementale|jeunes sapeurs|d[ée]saffect|historique/i;
const BAD_POLICE = /municipal|douane|p[ée]nitentiaire|prison|fourri[eè]re|objets trouv|pr[ée]fecture|garde champ|police rurale|ASVP|surveillance de la voie/i;
const GENERIC_FIRE = /^(sapeurs?[- ]pompiers?|pompiers?|caserne( des pompiers)?|centre de secours|centre d'incendie et de secours|cis|sdis\s*\d*)$/i;
const BAD_HOSP = /psychiatr|EHPAD|maison de retraite|r[ée][ée]ducation|soins de suite|SSR|dialyse|g[ée]riatr|long s[ée]jour|sant[ée] mentale|esth[ée]tique/i;

// Éléments OSM -> points classés (sans doublons : nœud + bâtiment d'une même caserne)
export function classify(elements) {
  const pts = [];
  for (const e of elements || []) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, t = e.tags || {};
    if (lat == null || lon == null) continue;
    const name = (t.name || t.official_name || '').trim(), op = t.operator || '';
    let kind = null;
    if (t.amenity === 'fire_station') { if (!BAD_FIRE.test(name)) kind = 'fire'; }
    else if (t.amenity === 'police') {
      const pf = t['police:FR'] || '';
      if (/municipale/.test(pf) || BAD_POLICE.test(name) || /municipal/i.test(op)) kind = null;
      else kind = /gendarmerie/i.test(`${name} ${op} ${pf}`) ? 'gend' : 'police';
    } else if (t.amenity === 'hospital') { if (!BAD_HOSP.test(name)) kind = t.emergency === 'yes' ? 'urg' : 'hosp'; }
    else if (t.aeroway === 'helipad' || t.aeroway === 'heliport') kind = 'heli';
    if (!kind) continue;
    const p = { kind, lat, lon, name, osm: `${e.type}/${e.id}` };
    const dup = pts.find((x) => (x.kind === kind || (['urg', 'hosp'].includes(x.kind) && ['urg', 'hosp'].includes(kind))) && km(x, p) < (kind === 'heli' ? 0.05 : 0.2));
    if (dup) { if (!dup.name && name) dup.name = name; if (kind === 'urg') dup.kind = 'urg'; continue; }
    pts.push(p);
  }
  return pts;
}

// ---------- 3. Géocodage inverse groupé (BAN) : commune de chaque point + adresses réelles ----------
async function reverseBatch(points) {
  if (!points.length) return [];
  const out = [];
  for (let i = 0; i < points.length; i += 400) {
    const part = points.slice(i, i + 400);
    const csv = 'lat,lon\n' + part.map((p) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`).join('\n') + '\n';
    const fd = new FormData(); fd.append('data', new Blob([csv], { type: 'text/csv' }), 'points.csv');
    let rows = [];
    for (const u of ['https://api-adresse.data.gouv.fr/reverse/csv/', 'https://data.geopf.fr/geocodage/reverse/csv']) {
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
        const r = await fetch(u, { method: 'POST', body: fd, signal: ctrl.signal }); clearTimeout(t);
        if (r.ok) { rows = parseCsv(await r.text()); break; }
      } catch {}
    }
    for (let k = 0; k < part.length; k++) out.push(rows[k] || null);
  }
  return out;
}
// Coordonnées exactes des adresses (le géocodage inverse groupé ne les donne pas) : géocodage direct groupé
async function geocodeLabels(labels) {
  const out = new Map();
  for (let i = 0; i < labels.length; i += 400) {
    const part = labels.slice(i, i + 400);
    const csv = 'adresse\n' + part.map((l) => `"${l.replace(/"/g, '""')}"`).join('\n') + '\n';
    const fd = new FormData(); fd.append('data', new Blob([csv], { type: 'text/csv' }), 'adresses.csv'); fd.append('columns', 'adresse');
    try {
      const r = await fetch('https://api-adresse.data.gouv.fr/search/csv/', { method: 'POST', body: fd });
      if (!r.ok) continue;
      for (const row of parseCsv(await r.text())) if (row.latitude && +row.result_score > 0.6) out.set(row.adresse, { lat: +row.latitude, lon: +row.longitude });
    } catch {}
  }
  return out;
}
export function rowToAddress(r, at = null) {
  const lat = +(r?.result_latitude || r?.latitude || at?.lat || 0), lon = +(r?.result_longitude || r?.longitude || at?.lon || 0);
  if (!r || !r.result_label || !lat) return null;
  return {
    label: r.result_label, type: r.result_type === 'housenumber' ? 'housenumber' : 'street', numero: r.result_housenumber || '',
    voie: r.result_street || r.result_name || '', cp: r.result_postcode || '', commune: r.result_city || '', insee: r.result_citycode || '',
    lat, lon, dist: +r.result_distance || 0,
  };
}

// ---------- 4. Communes du secteur ----------
async function communesAround(city, deps) {
  const all = [];
  for (const d of deps) {
    try {
      const list = await fetchJson(`https://geo.api.gouv.fr/departements/${d}/communes?fields=nom,code,centre,population,codesPostaux&format=json`, { ms: 12000 });
      for (const c of list) if (c.centre) all.push({ nom: c.nom, code: c.code, pop: c.population || 0, cps: c.codesPostaux || [], lat: c.centre.coordinates[1], lon: c.centre.coordinates[0] });
    } catch {}
  }
  const seen = new Set();
  return all.filter((c) => !seen.has(c.code) && seen.add(c.code)).map((c) => ({ ...c, d: km(city, c) })).filter((c) => c.d <= RADIUS_KM).sort((a, b) => a.d - b.d);
}
const depOf = (insee) => (/^97/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2));

// ---------- 5. Engins de chaque base (fictifs) ----------
export const FIRE_KITS = {
  grand: ['VSAV', 'VSAV', 'VSAV', 'FPT', 'FPT', 'EPA', 'VSR', 'VL', 'VTU', 'CCF', 'VPL'],
  moyen: ['VSAV', 'VSAV', 'FPT', 'VSR', 'CCF', 'VTU'],
  petit: ['VSAV', 'FPTL', 'CCF'],
};
// Identifiant court (3 lettres) à partir du nom de la commune : « Lyon » -> LYO
export function shortId(name, used) {
  const letters = norm(name).toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\b(LE|LA|LES|DE|DU|DES|SUR|SOUS|EN|SAINT|SAINTE|ST|STE)\b/g, ' ').replace(/\s+/g, '');
  const base = (letters || 'CEN').padEnd(3, 'X');
  const tries = [base.slice(0, 3), base[0] + base.slice(2, 4), base[0] + base[1] + base[base.length - 1], base.slice(0, 2) + base[3 % base.length]];
  for (const t of tries) if (t.length === 3 && !used.has(t)) { used.add(t); return t; }
  for (let n = 2; ; n++) { const t = base.slice(0, 2) + n; if (!used.has(t)) { used.add(t); return t; } }
}

// Assemble le secteur à partir des points classés et des communes (pur : testable sans réseau)
export function assemble(city, pts, places, communes) {
  const used = new Set(['RAI']);
  const near = (kind, maxKm) => pts.filter((p) => p.kind === kind || (kind === 'hospAll' && ['urg', 'hosp'].includes(p.kind)))
    .map((p) => ({ ...p, d: km(city, p), commune: places.get(p.osm)?.commune || city.nom })).filter((p) => p.d <= maxKm).sort((a, b) => a.d - b.d);
  const stations = [];
  const add = (s) => { stations.push(s); return s; };

  // Pompiers : les 10 casernes les plus proches (au moins une, fictive au besoin)
  let fire = near('fire', RADIUS_KM + 5).slice(0, 10);
  if (!fire.length) fire = [{ lat: city.lat, lon: city.lon, name: '', commune: city.nom, d: 0, fake: true }];
  const bigCity = city.pop > 100000;
  fire.forEach((p, i) => {
    const nom = p.name && !GENERIC_FIRE.test(p.name) ? p.name : `Centre de secours ${de(p.commune)}`;
    const kit = i === 0 || (bigCity && i === 1) ? FIRE_KITS.grand : i <= 3 ? FIRE_KITS.moyen : FIRE_KITS.petit;
    add({ id: shortId(p.commune, used), nom: p.fake ? `${nom} (fictif)` : nom, commune: p.commune, lat: p.lat, lon: p.lon, service: 'pompiers', vehicles: [...kit] });
  });

  // Police nationale et gendarmerie : 3 commissariats et 4 brigades au plus
  const pol = near('police', RADIUS_KM + 5).slice(0, 3), gend = near('gend', RADIUS_KM + 5).slice(0, 4);
  pol.forEach((p, i) => add({ id: shortId('P' + p.commune, used), nom: p.name && !/^(police|commissariat|police nationale|commissariat de police)$/i.test(p.name) ? p.name : `Commissariat ${de(p.commune)}`, commune: p.commune, lat: p.lat, lon: p.lon, service: 'police', vehicles: i === 0 ? ['PS', 'PS', 'PS', 'BAC', 'BAC'] : ['PS', 'PS', 'BAC'] }));
  gend.forEach((p, i) => add({ id: shortId('G' + p.commune, used), nom: p.name && !/^(gendarmerie|gendarmerie nationale|brigade de gendarmerie)$/i.test(p.name) ? p.name : `Brigade de gendarmerie ${de(p.commune)}`, commune: p.commune, lat: p.lat, lon: p.lon, service: 'police', vehicles: i === 0 ? ['GEND', 'GEND', 'PSIG'] : ['GEND', 'GEND'] }));
  if (!pol.length && !gend.length) add({ id: shortId('P' + city.nom, used), nom: `Commissariat ${de(city.nom)} (fictif)`, commune: city.nom, lat: city.lat + 0.004, lon: city.lon + 0.004, service: 'police', vehicles: ['PS', 'PS', 'PS', 'BAC'] });

  // Hôpitaux avec urgences (transport des victimes) ; le SMUR part de l'hôpital
  let urg = near('urg', 90);
  if (!urg.length) urg = near('hospAll', 35);
  const hospName = (p) => p.name || `Centre hospitalier ${de(p.commune)}`;
  const hospitals = urg.slice(0, 5).map((p, i) => ({ id: `H${i + 1}`, nom: hospName(p), lat: p.lat, lon: p.lon, commune: p.commune }));
  if (!hospitals.length) hospitals.push({ id: 'H1', nom: `Centre hospitalier ${de(city.nom)} (fictif)`, lat: city.lat - 0.006, lon: city.lon - 0.004, commune: city.nom });
  // le SMUR part d'un hôpital public de préférence (CHU, centre hospitalier), pas d'une clinique
  const pub = (h) => (/clinique|priv[ée]|arm[ée]es|mutualiste/i.test(h.nom) ? 1 : 0);
  const smurBases = hospitals.filter((h) => km(city, h) <= 40).sort((a, b) => pub(a) - pub(b) || km(city, a) - km(city, b)).slice(0, 2);
  if (!smurBases.length) smurBases.push(hospitals[0]);
  const smurSt = smurBases.map((h, i) => add({ id: shortId('S' + h.commune, used), nom: `SMUR – ${h.nom}`, commune: h.commune, lat: h.lat, lon: h.lon, smur: true, service: 'samu', vehicles: i === 0 ? ['SMUR', 'SMUR', 'AMBU', 'AMBU'] : ['SMUR', 'AMBU'] }));

  // Hélicoptère : hôpital d'urgences qui a une hélistation (à moins de 600 m), sinon le plus grand hôpital proche
  const helis = pts.filter((p) => p.kind === 'heli');
  const withPad = [];
  for (const h of urg.filter((x) => helis.some((p) => km(x, p) < 0.6) && !/arm[ée]es/i.test(x.name))) if (withPad.length < 2 && withPad.every((o) => km(o, h) > 20)) withPad.push(h); // 2 bases au plus, à plus de 20 km l'une de l'autre
  const heliHosp = withPad.length ? withPad : [urg.find((h) => /CHU|universitaire|centre hospitalier/i.test(h.name)) || urg[0] || hospitals[0]].filter(Boolean);
  const heliBases = [];
  for (const h of heliHosp) {
    const pad = helis.filter((x) => km(h, x) < 0.6).sort((a, b) => km(h, a) - km(h, b))[0] || h;
    const same = smurSt.find((s) => km(s, h) < 0.3);
    if (same) { same.vehicles.push('HELI'); same.nom = `SAMU – SMUR et Hélismur – ${hospName(h)}`; heliBases.push(same.nom); continue; }
    const s = add({ id: shortId('H' + (h.commune || city.nom), used), nom: `Hélismur – ${hospName(h)}`, commune: h.commune || city.nom, lat: pad.lat, lon: pad.lon, smur: true, service: 'samu', vehicles: ['HELI', 'SMUR'] });
    heliBases.push(s.nom);
  }

  // Unité d'intervention spécialisée (fictive) : au grand hôpital régional, loin du centre comme en vrai
  const raidAt = heliHosp[0] || hospitals[0];
  add({ id: 'RAI', nom: 'Antenne RAID / GIGN (fictif)', commune: raidAt.commune || city.nom, lat: raidAt.lat + 0.01, lon: raidAt.lon + 0.01, service: 'police', vehicles: ['RAID', 'RAID'] });

  // Communes du secteur et voisines (pour les appelants qui se trompent de commune)
  const names = [...new Set([city.nom, ...communes.slice(0, 60).map((c) => c.nom)])];
  const neighbors = {};
  for (const c of communes.slice(0, 60)) neighbors[c.nom] = communes.filter((o) => o.nom !== c.nom).sort((a, b) => km(c, a) - km(c, b)).slice(0, 3).map((o) => o.nom);
  const cps = [...new Set([city.cp, ...communes.flatMap((c) => c.cps)].filter(Boolean))];
  return { stations, hospitals, communes: names, neighbors, cps, heliBases };
}

// Points d'adresse à tirer : en ville près du centre des communes, et à la campagne
export function samplePoints(city, communes, nTown = 170, nCountry = 80) {
  const pool = communes.length ? communes : [{ ...city, pop: city.pop || 1000 }];
  const w = pool.map((c) => Math.sqrt(c.pop || 100));
  const tot = w.reduce((a, b) => a + b, 0);
  const pickC = () => { let r = Math.random() * tot; for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) return pool[i]; return pool[0]; };
  const pts = [];
  for (let i = 0; i < nTown; i++) {
    const c = pickC(), rMax = Math.min(1800, 250 + Math.sqrt(c.pop || 100) * 5);
    pts.push({ ...offset(c, Math.sqrt(Math.random()) * rMax, Math.random() * 2 * Math.PI), town: true });
  }
  for (let i = 0; i < nCountry; i++) pts.push({ ...offset(city, Math.sqrt(Math.random()) * RADIUS_KM * 900, Math.random() * 2 * Math.PI), town: false });
  return pts;
}
// Répertoire d'adresses du secteur (même format que la v2)
export function buildGazetteer(points, rows, communes, neighbors) {
  const out = [], seen = new Set();
  points.forEach((p, i) => {
    const a = rows[i]?.result_latitude ? rowToAddress(rows[i]) : null; // coordonnées exactes seulement
    if (!a || a.dist > 1500 || !a.commune) return;
    const c = communes.find((x) => x.nom === a.commune);
    const rural = !p.town || a.dist > 150 || (c ? km(c, a) > 2.5 : false);
    let e = { ...a };
    if (rural || (a.type === 'housenumber' && Math.random() < 0.25)) { // une rue (sans numéro) de temps en temps
      e = { ...e, type: 'street', numero: '', label: `${a.voie} ${a.cp} ${a.commune}`.trim() };
    }
    if (rural) { // route de campagne : on vient d'une commune voisine et on va vers une autre
      const near = communes.filter((x) => x.nom !== a.commune).sort((x, y) => km(a, x) - km(a, y)).slice(0, 2).map((x) => x.nom);
      Object.assign(e, { rural: true, provenance: near[0] || a.commune, direction: near[1] || (neighbors[a.commune] || [])[0] || a.commune });
    }
    if (!e.voie) return;
    const k = `${e.type}|${e.label}`;
    if (seen.has(k)) return; seen.add(k);
    delete e.dist; out.push(e);
  });
  return out;
}

// ---------- Construction complète ----------
// onStep(texte) : pour afficher l'avancement à l'écran
export async function buildRegion(city, onStep = () => {}) {
  onStep('🚒 Recherche des casernes, commissariats, gendarmeries et hôpitaux (OpenStreetMap)…');
  let elements = [];
  try { elements = await overpass(city); }
  catch {
    onStep('⏳ Serveurs OpenStreetMap chargés : recherche par une autre voie (une dizaine de secondes)…');
    try { elements = await nominatim(city); } catch { onStep('⚠ OpenStreetMap indisponible : bases fictives autour de la ville.'); }
  }
  const pts = classify(elements);

  onStep('🏘 Recherche des communes du secteur…');
  // commune de chaque base (et départements à charger)
  const keep = pts.filter((p) => km(city, p) <= 95);
  const rows = await reverseBatch(keep);
  const places = new Map();
  keep.forEach((p, i) => { const a = rowToAddress(rows[i], p); if (a) places.set(p.osm, a); });
  const deps = new Set([city.dep]);
  for (const a of places.values()) if (a.insee && km(city, a) <= RADIUS_KM + 5) deps.add(depOf(a.insee));
  const communes = await communesAround(city, [...deps]);

  onStep('📍 Tirage des adresses réelles pour les appels…');
  const asm = assemble(city, pts, places, communes);
  const samples = samplePoints(city, communes.slice(0, 40));
  const gazRows = await reverseBatch(samples);
  const coords = await geocodeLabels([...new Set(gazRows.filter((r) => r?.result_label).map((r) => r.result_label))]);
  for (const r of gazRows) { const c = r && coords.get(r.result_label); if (c) { r.result_latitude = c.lat; r.result_longitude = c.lon; } }
  const gazetteer = buildGazetteer(samples, gazRows, communes, asm.neighbors);
  if (gazetteer.length < 20) throw new Error('Pas assez d\'adresses trouvées autour de cette ville (connexion ?). Réessayez.');

  const region = {
    v: REGION_VERSION, builtAt: Date.now(),
    city: { nom: city.nom, code: city.code, dep: city.dep, cp: city.cp, pop: city.pop, lat: city.lat, lon: city.lon },
    ...asm, gazetteer,
    counts: { fire: asm.stations.filter((s) => s.service === 'pompiers').length, police: asm.stations.filter((s) => s.service === 'police' && s.id !== 'RAI').length, hosp: asm.hospitals.length, heli: asm.heliBases.length, adresses: gazetteer.length, osm: pts.length },
  };
  saveRegion(region);
  onStep('✅ Secteur prêt !');
  return region;
}
