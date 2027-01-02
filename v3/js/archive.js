// Archives du poste : la main courante et l'historique radio restent sur l'appareil,
// même après avoir quitté le jeu ou après une mise à jour (chaque compte a les siens).
//  - Main courante : on ne peut pas la supprimer. Chaque ligne s'efface toute seule au bout de 10 ans
//    (durée d'utilité administrative d'une main courante de service de sécurité dans les tableaux
//    de gestion des archives publiques ; réglable ci-dessous).
//  - Historique radio : gardé aussi, mais on peut le supprimer soi-même (bouton dans l'historique).
import { bus } from './util.js';

export const MC_RETENTION_MS = 10 * 365.25 * 24 * 3600 * 1000; // 10 ans
const RADIO_MAX = 4000, MC_MAX = 8000; // limite de place sur l'appareil (les plus anciennes lignes partent d'abord)

const owner = () => { try { return JSON.parse(localStorage.getItem('u3-session') || globalThis.sessionStorage?.getItem('u3-session'))?.id || 'local'; } catch { return 'local'; } };
const MCK = () => `u3-mc:${owner()}`, RK = () => `u3-radiohist:${owner()}`;
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
function write(k, arr, max) {
  let a = arr.length > max ? arr.slice(-max) : arr;
  for (let i = 0; i < 6; i++) {
    try { localStorage.setItem(k, JSON.stringify(a)); return; } catch { a = a.slice(Math.ceil(a.length / 4)); } // mémoire pleine : on libère les plus anciennes
  }
}

// main courante : purge automatique des lignes de plus de 10 ans
export function mainCourante(now = Date.now()) {
  const a = read(MCK()), keep = a.filter((e) => now - e.t < MC_RETENTION_MS);
  if (keep.length !== a.length) write(MCK(), keep, MC_MAX);
  return keep;
}
export const radioHistory = () => read(RK());
export function clearRadioHistory() { try { localStorage.removeItem(RK()); } catch { /* rien */ } }

export function logMainCourante(kind, text, t = Date.now()) {
  if (!text) return;
  const a = read(MCK()); a.push({ t, kind, text: String(text).slice(0, 400) }); write(MCK(), a, MC_MAX);
}
export function logRadio(m) {
  if (!m?.text) return;
  const a = read(RK());
  a.push({ t: m.t || Date.now(), from: m.from || '', text: String(m.text).slice(0, 400), ch: m.ch || null, num: m.callNum || '', kind: m.kind || '', mine: !!m.mine });
  write(RK(), a, RADIO_MAX);
}

let started = false;
export function startArchive() {
  if (started) return; started = true;
  mainCourante(); // purge au démarrage
  bus.on('notify', (n) => logMainCourante(n.kind || 'info', n.text));
  bus.on('radio', (m) => logRadio(m));
}

// regroupe par jour, pour l'affichage (« jeudi 2 janvier 2027 »)
export function byDay(list) {
  const out = [];
  for (const e of list) {
    const d = new Date(e.t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (!out.length || out[out.length - 1].day !== d) out.push({ day: d, items: [] });
    out[out.length - 1].items.push(e);
  }
  return out;
}
