// Centres de secours, commissariats, brigades et SAMU FICTIFS du secteur d'Arles (positions approximatives, simulation pédagogique).
// service : pompiers | police | samu
export const VEHICLE_TYPES = {
  VSAV: { label: 'Véhicule de secours et d\'assistance aux victimes', crew: 3, color: '#ff4d5e', speed: 1.0, service: 'pompiers' },
  FPT: { label: 'Fourgon pompe-tonne', crew: 6, color: '#ff7a1a', speed: 0.9, service: 'pompiers' },
  FPTL: { label: 'Fourgon pompe-tonne léger', crew: 4, color: '#ff7a1a', speed: 0.95, service: 'pompiers' },
  EPA: { label: 'Échelle pivotante automatique', crew: 3, color: '#ffb020', speed: 0.85, service: 'pompiers' },
  VSR: { label: 'Véhicule de secours routier', crew: 3, color: '#3aa0ff', speed: 0.95, service: 'pompiers' },
  CCF: { label: 'Camion-citerne feux de forêts', crew: 4, color: '#2fbf71', speed: 0.85, service: 'pompiers' },
  VL: { label: 'Véhicule léger (chef de groupe)', crew: 1, color: '#b0b8c8', speed: 1.1, service: 'pompiers' },
  VTU: { label: 'Véhicule tous usages', crew: 2, color: '#8c7bff', speed: 1.0, service: 'pompiers' },
  VPL: { label: 'Véhicule plongée / sauvetage aquatique', crew: 4, color: '#20c6d6', speed: 0.9, service: 'pompiers' },
  SMUR: { label: 'Structure mobile d\'urgence et de réanimation (SAMU)', crew: 3, color: '#ffffff', speed: 1.1, service: 'samu' },
  AMBU: { label: 'Ambulance agréée (transport sanitaire)', crew: 2, color: '#9be7ff', speed: 1.0, service: 'samu' },
  HELI: { label: 'Hélicoptère sanitaire (Hélismur)', crew: 4, color: '#ffd6f0', speed: 1, service: 'samu', air: true, kmh: 220 },
  PS: { label: 'Police secours (patrouille)', crew: 3, color: '#3d7bff', speed: 1.1, service: 'police' },
  BAC: { label: 'Brigade anti-criminalité', crew: 3, color: '#2449c4', speed: 1.15, service: 'police' },
  GEND: { label: 'Patrouille de gendarmerie', crew: 2, color: '#5b8ee6', speed: 1.05, service: 'police' },
  PSIG: { label: 'PSIG – peloton d\'intervention de la gendarmerie', crew: 4, color: '#2a4fa0', speed: 1.05, service: 'police' },
  RAID: { label: 'Unité d\'intervention spécialisée (RAID / GIGN) + négociateurs', crew: 8, color: '#0e2a6b', speed: 1.25, service: 'police' },
};

// Équivalences pour l'évaluation : FPTL = FPT, une patrouille de gendarmerie vaut une patrouille police secours, PSIG = BAC
export const TYPE_EQUIV = { FPTL: 'FPT', GEND: 'PS', PSIG: 'BAC' };
export const SERVICES = {
  pompiers: { label: 'Sapeurs-pompiers', num: '18', icon: '🚒' },
  police: { label: 'Police / gendarmerie', num: '17', icon: '🚓' },
  samu: { label: 'SAMU', num: '15', icon: '🚑' },
};
// Postes de jeu : quels services l'opérateur peut engager lui-même
export const POSTES = {
  112: { label: 'Plateforme 112 – tous services', short: '112', services: ['pompiers', 'police', 'samu'], desc: 'Vous recevez tous les appels et engagez pompiers, police, gendarmerie et SAMU.' },
  18: { label: 'CTA pompiers (18)', short: '18', services: ['pompiers', 'samu'], desc: 'Incendies, secours à personne, opérations diverses. Le SMUR est demandé au SAMU.' },
  17: { label: 'Centre police / gendarmerie (17)', short: '17', services: ['police'], desc: 'Cambriolages, agressions, violences, braquages, prises d\'otages.' },
  15: { label: 'SAMU – régulation médicale (15)', short: '15', services: ['samu', 'pompiers'], desc: 'Malaises, arrêts cardiaques, AVC, détresses vitales. Vous pouvez demander un VSAV aux pompiers.' },
};
export const serviceOf = (type) => VEHICLE_TYPES[type]?.service || 'pompiers';
export const baseType = (t) => TYPE_EQUIV[t] || t;
export const posteServices = (poste) => (POSTES[poste] || POSTES[112]).services;

// Postes qui reçoivent un scénario (par défaut selon son domaine)
const DOMAIN_POSTES = {
  'Incendie': ['112', '18'], 'Opérations diverses': ['112', '18'], 'Secours à personne': ['112', '18', '15'],
  'Police / gendarmerie': ['112', '17'], 'Aide médicale urgente': ['112', '15', '18'],
};
export const scenarioPostes = (tpl) => tpl.postes || DOMAIN_POSTES[tpl.domaine] || ['112', '18'];

// Moyens attendus d'un appel : les clés peuvent proposer des alternatives ('VSAV|AMBU').
// need = ce que ce poste engage lui-même ; outside = ce qui relève d'un autre service (à informer).
export function requiredFor(call, poste) {
  const req = { ...(call.tpl.moyens?.required || {}) };
  if (call.tpl.smurIf && call.tpl.smurIf(call)) req.SMUR = Math.max(req.SMUR || 0, 1);
  const svc = posteServices(poste);
  const need = {}, outside = {};
  for (const [k, n] of Object.entries(req)) {
    const ok = k.split('|').filter((t) => svc.includes(serviceOf(t)));
    if (ok.length) need[ok.join('|')] = (need[ok.join('|')] || 0) + n; else outside[k] = n;
  }
  return { need, outside };
}
// Compare des besoins avec une liste de types engagés -> { missing, covered, total }
export function coverage(need, types) {
  const have = {};
  for (const t of types) { const b = baseType(t); have[b] = (have[b] || 0) + 1; }
  const missing = {}; let covered = 0, total = 0;
  const keys = Object.keys(need).sort((a, b) => a.split('|').length - b.split('|').length); // types précis d'abord
  for (const k of keys) {
    const n = need[k]; let got = 0; total += n;
    for (const a of k.split('|')) { const take = Math.min(have[a] || 0, n - got); got += take; have[a] = (have[a] || 0) - take; }
    covered += got;
    if (got < n) missing[k] = n - got;
  }
  return { missing, covered, total };
}
export const needLabel = (k) => k.split('|').join(' ou ');
export const servicesOfKey = (k) => [...new Set(k.split('|').map(serviceOf))];

const GRADES = {
  pompiers: ['Sap.', 'Cap.', 'Sgt', 'Adj.', 'Lt'], police: ['GPX', 'Brig.', 'B/C', 'Lt'], gend: ['Gend.', 'MdL', 'Adj.', 'Lt'],
  samu: ['Amb.', 'IDE', 'Dr'], raid: ['Opér.', 'Opér.', 'Négociateur', 'Cdt'],
};
const NOMS = ['Martin', 'Bernard', 'Roux', 'Fabre', 'Giraud', 'Blanc', 'Mercier', 'Chabert', 'Arnaud', 'Faure', 'Michel', 'Garcia', 'Pons',
  'Rey', 'Vidal', 'Boyer', 'Laurent', 'Morel', 'Durand', 'Barral', 'Gauthier', 'Brun', 'Rousset', 'Imbert', 'Granier', 'Rossi', 'Lopez', 'Mathieu'];
let nameIdx = 0;
function crew(n, type) {
  const g = type === 'RAID' ? GRADES.raid : ['GEND', 'PSIG'].includes(type) ? GRADES.gend : GRADES[serviceOf(type)] || GRADES.pompiers;
  const out = [];
  for (let i = 0; i < n; i++) { out.push(`${g[Math.min(g.length - 1, n - 1 - i)] || g[0]} ${NOMS[nameIdx++ % NOMS.length]}`); }
  return out;
}

export const STATIONS_DEF = [
  { id: 'ARL', nom: 'CS Arles (fictif)', commune: 'Arles', lat: 43.6735, lon: 4.6405, vehicles: ['VSAV', 'VSAV', 'VSAV', 'FPT', 'FPT', 'EPA', 'VSR', 'VL', 'VTU', 'CCF', 'VPL'] },
  { id: 'TAR', nom: 'CS Tarascon (fictif)', commune: 'Tarascon', lat: 43.8010, lon: 4.6650, vehicles: ['VSAV', 'VSAV', 'FPT', 'VSR', 'CCF', 'VTU'] },
  { id: 'SMC', nom: 'CS Saint-Martin-de-Crau (fictif)', commune: 'Saint-Martin-de-Crau', lat: 43.6420, lon: 4.8060, vehicles: ['VSAV', 'FPTL', 'CCF', 'CCF', 'VSR', 'VL'] },
  { id: 'SRP', nom: 'CS Saint-Rémy-de-Provence (fictif)', commune: 'Saint-Rémy-de-Provence', lat: 43.7860, lon: 4.8300, vehicles: ['VSAV', 'VSAV', 'FPT', 'CCF', 'CCF', 'VL', 'EPA'] },
  { id: 'FON', nom: 'CS Fontvieille (fictif)', commune: 'Fontvieille', lat: 43.7250, lon: 4.7120, vehicles: ['VSAV', 'CCF', 'VTU'] },
  { id: 'MAU', nom: 'CS Maussane (fictif)', commune: 'Maussane-les-Alpilles', lat: 43.7200, lon: 4.8100, vehicles: ['VSAV', 'FPTL', 'CCF'] },
  { id: 'SAL', nom: 'CS Salin-de-Giraud (fictif)', commune: 'Arles', lat: 43.4130, lon: 4.7290, vehicles: ['VSAV', 'CCF', 'VTU'] },
  { id: 'SMM', nom: 'CS Saintes-Maries-de-la-Mer (fictif)', commune: 'Saintes-Maries-de-la-Mer', lat: 43.4540, lon: 4.4320, vehicles: ['VSAV', 'FPTL', 'CCF', 'VPL'] },
  { id: 'PSL', nom: 'CS Port-Saint-Louis (fictif)', commune: 'Port-Saint-Louis-du-Rhône', lat: 43.3890, lon: 4.8000, vehicles: ['VSAV', 'FPT', 'VSR', 'VTU'] },
  { id: 'HOP', nom: 'SAMU – SMUR d\'Arles (fictif)', commune: 'Arles', lat: 43.6650, lon: 4.6330, smur: true, service: 'samu', vehicles: ['SMUR', 'SMUR', 'AMBU', 'AMBU'] },
  { id: 'HTA', nom: 'SMUR de Tarascon (fictif)', commune: 'Tarascon', lat: 43.8040, lon: 4.6580, smur: true, service: 'samu', vehicles: ['SMUR', 'AMBU'] },
  { id: 'HMA', nom: 'SAMU 13 – Marseille, renforts et Hélismur (fictif)', commune: 'Marseille', lat: 43.2900, lon: 5.4000, smur: true, service: 'samu', vehicles: ['SMUR', 'SMUR', 'HELI'] },
  { id: 'HNI', nom: 'Hélismur de Nîmes, base hélicoptère du SAMU 30 (fictif)', commune: 'Nîmes', lat: 43.8330, lon: 4.3700, smur: true, service: 'samu', vehicles: ['HELI', 'SMUR'] },
  { id: 'HAV', nom: 'Hélismur d\'Avignon, base hélicoptère du SAMU 84 (fictif)', commune: 'Avignon', lat: 43.9180, lon: 4.8130, smur: true, service: 'samu', vehicles: ['HELI', 'SMUR'] },
  { id: 'PAR', nom: 'Commissariat d\'Arles (fictif)', commune: 'Arles', lat: 43.6795, lon: 4.6310, service: 'police', vehicles: ['PS', 'PS', 'PS', 'BAC', 'BAC'] },
  { id: 'PTA', nom: 'Commissariat de Tarascon (fictif)', commune: 'Tarascon', lat: 43.8065, lon: 4.6620, service: 'police', vehicles: ['PS', 'PS', 'BAC'] },
  { id: 'GSM', nom: 'Brigade de gendarmerie de Saint-Martin-de-Crau (fictif)', commune: 'Saint-Martin-de-Crau', lat: 43.6385, lon: 4.8150, service: 'police', vehicles: ['GEND', 'GEND', 'PSIG'] },
  { id: 'GSR', nom: 'Brigade de gendarmerie de Saint-Rémy (fictif)', commune: 'Saint-Rémy-de-Provence', lat: 43.7895, lon: 4.8345, service: 'police', vehicles: ['GEND', 'GEND'] },
  { id: 'GSS', nom: 'Brigade de gendarmerie des Saintes-Maries (fictif)', commune: 'Saintes-Maries-de-la-Mer', lat: 43.4525, lon: 4.4300, service: 'police', vehicles: ['GEND'] },
  { id: 'RAI', nom: 'Antenne RAID / GIGN – Marseille (fictif)', commune: 'Marseille', lat: 43.2965, lon: 5.3698, service: 'police', vehicles: ['RAID', 'RAID'] },
];

export const HOSPITALS = [
  { id: 'CHA', nom: 'Centre hospitalier d\'Arles (fictif)', lat: 43.6650, lon: 4.6330 },
  { id: 'CHT', nom: 'Hôpital de Tarascon (fictif)', lat: 43.8040, lon: 4.6580 },
  { id: 'CHN', nom: 'CHU de Nîmes (fictif)', lat: 43.8160, lon: 4.3440 },
];

// Un nouvel engin (achat) rattaché à une caserne / un commissariat / un SMUR
export function makeVehicle(type, st) {
  return { id: '', type, station: st.id, crew: crew(VEHICLE_TYPES[type].crew, type), status: 'dispo', pos: [st.lat, st.lon], dest: null, callId: null, history: [], route: null };
}

export function buildFleet() {
  nameIdx = Math.floor(Math.random() * NOMS.length);
  const stations = [], vehicles = [];
  for (const s of STATIONS_DEF) {
    const st = { service: 'pompiers', ...s, vehicleIds: [], history: [], statut: 'Opérationnel', activite: 0 };
    const counters = {};
    for (const type of s.vehicles) {
      counters[type] = (counters[type] || 0) + 1;
      const id = `${type} ${counters[type]} ${s.id}`;
      const v = {
        id, type, station: s.id, crew: crew(VEHICLE_TYPES[type].crew, type), status: 'dispo',
        pos: [s.lat, s.lon], dest: null, callId: null, history: [], route: null,
      };
      vehicles.push(v); st.vehicleIds.push(id);
    }
    stations.push(st);
  }
  // Quelques indisponibilités aléatoires (maintenance, formation) pour plus de réalisme
  const pool = vehicles.filter((v) => serviceOf(v.type) === 'pompiers');
  for (let i = 0; i < 3; i++) {
    const v = pool[Math.floor(Math.random() * pool.length)];
    v.status = 'indispo';
    v.indispoReason = ['Maintenance', 'Formation', 'Équipage incomplet'][i % 3];
  }
  return { stations, vehicles };
}

export const STATUS = {
  dispo: { label: 'Disponible', color: '#2fbf71' },
  selection: { label: 'Sélectionné', color: '#3aa0ff' },
  attente: { label: 'En attente (alerté)', color: '#ffd23f' },
  route: { label: 'En route', color: '#ff9f1a' },
  lieux: { label: 'Sur les lieux', color: '#ff4d5e' },
  intervention: { label: 'En intervention', color: '#e0315b' },
  transport: { label: 'En transport', color: '#c264ff' },
  hopital: { label: 'À l\'hôpital', color: '#8c7bff' },
  retour: { label: 'Retour caserne', color: '#20c6d6' },
  indispo: { label: 'Indisponible', color: '#5a6478' },
};
