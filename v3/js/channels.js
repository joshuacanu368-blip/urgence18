// Canaux radio : qui est sur quel canal ?
// 1 = canal commun (tout le monde s'entend et peut parler), 2 à 4 = un canal par service,
// 5 à 8 = un canal par intervention en cours (les engins y passent dès leur départ).
import { G } from './game.js';
import { serviceOf } from './data/stations.js';

export const CHANNELS = [
  { n: 1, nom: 'Commun', long: 'Canal commun', desc: 'Tout le monde s\'entend et peut parler' },
  { n: 2, nom: 'Pompiers', long: 'Sapeurs-pompiers', desc: 'Engins à la caserne ou de retour', service: 'pompiers' },
  { n: 3, nom: 'Police', long: 'Police et gendarmerie', desc: 'Patrouilles disponibles ou de retour', service: 'police' },
  { n: 4, nom: 'SAMU', long: 'SAMU', desc: 'SMUR, ambulances, hélicoptère', service: 'samu' },
  { n: 5, nom: 'Inter 1', long: 'Intervention 1' }, { n: 6, nom: 'Inter 2', long: 'Intervention 2' },
  { n: 7, nom: 'Inter 3', long: 'Intervention 3' }, { n: 8, nom: 'Inter 4', long: 'Intervention 4' },
];
export const channel = (n) => CHANNELS[n - 1] || CHANNELS[0];
const SERVICE_CH = { pompiers: 2, police: 3, samu: 4 };
const ON_INTER = ['route', 'lieux', 'intervention'];

const slots = {}; // canal 5 à 8 -> id de l'appel
const busyCall = (id) => { const c = G.calls.find((x) => x.id === id); return !!c && !c.closedAt && G.vehicles.some((v) => v.callId === id && ON_INTER.includes(v.status)); };
function interChannel(callId) {
  for (const n of [5, 6, 7, 8]) if (slots[n] === callId) return n;
  for (const n of [5, 6, 7, 8]) if (!slots[n] || !busyCall(slots[n])) { slots[n] = callId; return n; }
  return null; // plus de 4 interventions en même temps : les engins restent sur le canal de leur service
}
export function channelOfVehicle(v) {
  return (v.callId && ON_INTER.includes(v.status) && interChannel(v.callId)) || SERVICE_CH[serviceOf(v.type)] || 2;
}
// Intervention suivie sur un canal 5 à 8 (null si le canal est libre)
export function callOnChannel(n) { return slots[n] && busyCall(slots[n]) ? G.calls.find((c) => c.id === slots[n]) : null; }
export function channelOfMessage(from, call) {
  const v = G.vehicles.find((x) => x.id === from);
  if (v) return channelOfVehicle(v);
  for (const n of [5, 6, 7, 8]) if (call && slots[n] === call.id) return n;
  return 1;
}
const ORDER = { intervention: 0, lieux: 1, route: 2, attente: 3, transport: 4, hopital: 5, retour: 6, selection: 7, dispo: 8, indispo: 9 };
export function members(n) {
  return G.vehicles.filter((v) => v.status !== 'indispo' && (n === 1 || channelOfVehicle(v) === n)).sort((a, b) => (ORDER[a.status] ?? 7) - (ORDER[b.status] ?? 7) || a.id.localeCompare(b.id));
}
export function channelTitle(n) {
  const c = callOnChannel(n);
  return n >= 5 ? (c ? (c.ticket.motif || c.location?.commune || 'Intervention') : 'Canal libre') : channel(n).long;
}

// Canal écouté sur l'ordinateur ; le canal commun entend tout le monde, et une demande urgente s'entend partout
export const tuned = { pc: 1 };
export const hears = (n, m) => n === 1 || m.ch === n || m.kind === 'renfort' || !!m.sos;
