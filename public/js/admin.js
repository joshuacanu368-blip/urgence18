// Mode administrateur (v2.14) : activé avec un code dans ⚙ Paramètres.
//  - toutes les missions sont débloquées dès le début (plus de 🔒) ;
//  - les examens de grade peuvent être passés à la suite, sans appels à faire entre deux (il faut toujours les réussir).
// Le code n'est pas écrit en clair ici : seule son empreinte (SHA-256) est gardée.
import { bus } from './util.js';
import * as P from './progress.js';

const HASH = 'a3b682bd25c982c896ea0276d1cf6964f61360c1a3b75c3f8c5499b6485c1bed';
async function sha256(s) {
  if (!crypto?.subtle) return '';
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const normAdminCode = (code) => String(code || '').trim().toUpperCase().replace(/\s+/g, '');
export const checkAdminCode = async (code) => (await sha256(`u18-admin|${normAdminCode(code)}`)) === HASH;

export const isAdmin = () => !!P.profile?.admin;
function setAdmin(on) {
  P.profile.admin = on; P.profile.adminAt = Date.now();
  P.saveProfile(); bus.emit('profile', P.profile);
}
export async function enableAdmin(code) {
  if (!(await checkAdminCode(code))) return false;
  setAdmin(true);
  return true;
}
export const disableAdmin = () => setAdmin(false);
