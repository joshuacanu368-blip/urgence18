// Centres de secours FICTIFS du secteur d'Arles (positions approximatives, simulation pédagogique).
export const VEHICLE_TYPES = {
  VSAV: { label: 'Véhicule de secours et d\'assistance aux victimes', crew: 3, color: '#ff4d5e', speed: 1.0 },
  FPT: { label: 'Fourgon pompe-tonne', crew: 6, color: '#ff7a1a', speed: 0.9 },
  FPTL: { label: 'Fourgon pompe-tonne léger', crew: 4, color: '#ff7a1a', speed: 0.95 },
  EPA: { label: 'Échelle pivotante automatique', crew: 3, color: '#ffb020', speed: 0.85 },
  VSR: { label: 'Véhicule de secours routier', crew: 3, color: '#3aa0ff', speed: 0.95 },
  CCF: { label: 'Camion-citerne feux de forêts', crew: 4, color: '#2fbf71', speed: 0.85 },
  VL: { label: 'Véhicule léger (chef de groupe)', crew: 1, color: '#b0b8c8', speed: 1.1 },
  VTU: { label: 'Véhicule tous usages', crew: 2, color: '#8c7bff', speed: 1.0 },
  VPL: { label: 'Véhicule plongée / sauvetage aquatique', crew: 4, color: '#20c6d6', speed: 0.9 },
  SMUR: { label: 'Structure mobile d\'urgence et de réanimation (SAMU)', crew: 3, color: '#ffffff', speed: 1.1 },
};

// FPTL compte comme FPT pour l'évaluation
export const TYPE_EQUIV = { FPTL: 'FPT' };

const GRADES = ['Sap.', 'Cap.', 'Sgt', 'Adj.', 'Lt'];
const NOMS = ['Martin', 'Bernard', 'Roux', 'Fabre', 'Giraud', 'Blanc', 'Mercier', 'Chabert', 'Arnaud', 'Faure', 'Michel', 'Garcia', 'Pons',
  'Rey', 'Vidal', 'Boyer', 'Laurent', 'Morel', 'Durand', 'Barral', 'Gauthier', 'Brun', 'Rousset', 'Imbert', 'Granier', 'Rossi', 'Lopez', 'Mathieu'];
let nameIdx = 0;
function crew(n) {
  const out = [];
  for (let i = 0; i < n; i++) { out.push(`${GRADES[Math.min(GRADES.length - 1, n - 1 - i)] || 'Sap.'} ${NOMS[nameIdx++ % NOMS.length]}`); }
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
  { id: 'HOP', nom: 'SMUR – Centre hospitalier (fictif)', commune: 'Arles', lat: 43.6650, lon: 4.6330, smur: true, vehicles: ['SMUR', 'SMUR'] },
];

export const HOSPITALS = [
  { id: 'CHA', nom: 'Centre hospitalier d\'Arles (fictif)', lat: 43.6650, lon: 4.6330 },
  { id: 'CHT', nom: 'Hôpital de Tarascon (fictif)', lat: 43.8040, lon: 4.6580 },
];

export function buildFleet() {
  nameIdx = Math.floor(Math.random() * NOMS.length);
  const stations = [], vehicles = [];
  for (const s of STATIONS_DEF) {
    const st = { ...s, vehicleIds: [], history: [], statut: 'Opérationnel', activite: 0 };
    const counters = {};
    for (const type of s.vehicles) {
      counters[type] = (counters[type] || 0) + 1;
      const id = `${type} ${counters[type]} ${s.id}`;
      const v = {
        id, type, station: s.id, crew: crew(VEHICLE_TYPES[type].crew), status: 'dispo',
        pos: [s.lat, s.lon], dest: null, callId: null, history: [], route: null,
      };
      vehicles.push(v); st.vehicleIds.push(id);
    }
    stations.push(st);
  }
  // Quelques indisponibilités aléatoires (maintenance, formation) pour plus de réalisme
  const pool = vehicles.filter((v) => v.type !== 'SMUR');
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
