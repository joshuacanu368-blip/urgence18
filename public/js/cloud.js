// Synchronisation des comptes dans le cloud (Supabase, offre gratuite).
// Le jeu marche toujours d'abord en local (hors ligne compris) ; quand Internet et le cloud sont
// disponibles, la progression est envoyée / récupérée pour retrouver le même compte sur un autre appareil.
// Si cloud-config.js est vide, rien de tout cela n'est utilisé.
import { CLOUD } from './cloud-config.js';
import { bus } from './util.js';

const cfg = () => {
  try { const t = JSON.parse(sessionStorage.getItem('u18-cloud-test')); if (t) return t.url ? t : { url: '', key: '' }; } catch {} // essais uniquement
  return CLOUD;
};
export const cloudEnabled = () => !!(cfg().url && cfg().key);
export const cloudState = { status: 'off', at: 0, msg: '' }; // off | sync | ok | offline | error
function setState(status, msg = '') { Object.assign(cloudState, { status, msg, at: Date.now() }); bus.emit('cloud', cloudState); }

// ---------- Identifiants ----------
// Le cloud demande une adresse e-mail : on en fabrique une à partir du nom d'opérateur (aucun e-mail n'est envoyé).
function fnv(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); }
export function cloudEmail(name) {
  const n = name.trim().toLowerCase();
  const slug = n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'op';
  return `${slug}-${fnv(n)}@${cfg().emailDomain || 'urgence18.jeu'}`;
}
const cloudPwd = (pwd) => `u18·${pwd}`; // le cloud exige au moins 6 caractères

// ---------- Appels au cloud ----------
class CloudError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
async function call(path, { method = 'GET', body, token, headers = {}, timeout = 8000 } = {}) {
  const c = cfg();
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  let r;
  try {
    r = await fetch(c.url.replace(/\/$/, '') + path, {
      method, signal: ctl.signal,
      // (les nouvelles clés « publishable » de Supabase ne vont que dans apikey ; Authorization = jeton de l'opérateur)
      headers: { apikey: c.key, ...(token || c.key.startsWith('eyJ') ? { Authorization: `Bearer ${token || c.key}` } : {}), 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new CloudError('offline', 'Pas de connexion au cloud.'); }
  finally { clearTimeout(t); }
  const txt = await r.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch {}
  if (!r.ok) {
    const m = `${data?.error_code || ''} ${data?.msg || data?.message || data?.error_description || data?.error || txt}`.toLowerCase();
    if (/already|exists|registered/.test(m)) throw new CloudError('taken', 'Ce nom d\'opérateur est déjà utilisé.');
    if (/invalid.*(credential|login|grant)|invalid_grant/.test(m)) throw new CloudError('badlogin', 'Nom ou mot de passe incorrect.');
    throw new CloudError('error', `Erreur du cloud (${r.status}).`);
  }
  return data;
}

// ---------- Session cloud (jetons gardés sur l'appareil, jamais le mot de passe) ----------
const TKEY = (acc) => `u18-cloud:${acc.id}`;
const readTok = (acc) => { try { return JSON.parse(localStorage.getItem(TKEY(acc))); } catch { return null; } };
function saveTok(acc, d) {
  const t = { uid: d.user?.id, access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  localStorage.setItem(TKEY(acc), JSON.stringify(t)); return t;
}
export const forgetCloud = (acc) => acc && localStorage.removeItem(TKEY(acc));
async function token(acc) {
  const t = readTok(acc);
  if (!t) return null;
  if (t.exp - Date.now() > 60000) return t;
  try { return saveTok(acc, await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: t.refresh } })); }
  catch (e) { if (e.code !== 'offline') forgetCloud(acc); throw e; }
}

// Connexion au cloud avec le nom et le mot de passe (création du compte cloud si besoin).
// mode 'create' : nouveau compte ; mode 'login' : compte existant (créé dans le cloud s'il n'y est pas encore).
export async function cloudSignIn(name, pwd, mode) {
  const body = { email: cloudEmail(name), password: cloudPwd(pwd) };
  if (mode === 'create') {
    const d = await call('/auth/v1/signup', { method: 'POST', body: { ...body, data: { name: name.trim() } } });
    if (!d?.access_token) throw new CloudError('confirm', 'Le cloud demande une confirmation par e-mail : désactivez « Confirm email » dans Supabase.');
    return d;
  }
  return await call('/auth/v1/token?grant_type=password', { method: 'POST', body });
}
export const linkCloud = (acc, d) => saveTok(acc, d);
export const cloudLinked = (acc) => !!readTok(acc);

// ---------- Données ----------
const PK = (acc) => `u18-profile:${acc.id}`, MK = (acc) => `u18-missions:${acc.id}`;
const getJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

// Fusion sans jamais perdre de progression : on garde la partie la plus avancée,
// et on additionne les succès, les défis et l'historique des missions des deux côtés.
export function mergeProfiles(a, b) {
  if (!a) return b; if (!b) return a;
  const na = a.stats?.missions || 0, nb = b.stats?.missions || 0;
  const base = nb > na || (nb === na && (b.updatedAt || 0) > (a.updatedAt || 0)) ? b : a;
  const other = base === a ? b : a;
  const union = (x = {}, y = {}) => { const o = { ...y, ...x }; for (const k in y) if (x[k]) o[k] = Math.min(x[k], y[k]); return o; };
  return { ...base, achievements: union(base.achievements, other.achievements), challengesDone: union(base.challengesDone, other.challengesDone), rare: union(base.rare, other.rare), medals: union(base.medals, other.medals), diplomas: union(base.diplomas, other.diplomas), rank: Math.max(base.rank ?? 0, other.rank ?? 0), updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0) };
}
export function mergeMissions(a = [], b = []) {
  const seen = new Map();
  for (const m of [...a, ...b]) { const k = `${m.date}|${m.num || m.titre || ''}`; if (!seen.has(k)) seen.set(k, m); }
  return [...seen.values()].sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 200);
}

// Fusionne les données du cloud dans l'appareil ; renvoie true si quelque chose a changé
function applyRemote(acc, remote) {
  if (!remote) return false;
  const before = localStorage.getItem(PK(acc)) + localStorage.getItem(MK(acc));
  const prof = mergeProfiles(getJ(PK(acc), null), remote.profile);
  if (prof) localStorage.setItem(PK(acc), JSON.stringify(prof));
  localStorage.setItem(MK(acc), JSON.stringify(mergeMissions(getJ(MK(acc), []), remote.missions)));
  if (remote.matricule && remote.matricule !== acc.matricule) { // même matricule sur tous les appareils
    acc.matricule = remote.matricule;
    const list = getJ('u18-accounts', []); localStorage.setItem('u18-accounts', JSON.stringify(list.map((a) => (a.id === acc.id ? { ...a, matricule: remote.matricule } : a))));
  }
  return before !== localStorage.getItem(PK(acc)) + localStorage.getItem(MK(acc));
}

// Récupère la progression du cloud et la fusionne avec celle de l'appareil (avant le chargement du profil)
export async function pull(acc) {
  if (!cloudEnabled() || !acc) return false;
  setState('sync');
  try {
    const t = await token(acc); if (!t) { setState('error', 'Reconnectez-vous pour synchroniser.'); return false; }
    const rows = await call(`/rest/v1/u18_progress?select=data,updated_at&user_id=eq.${t.uid}`, { token: t.access, timeout: 5000 });
    applyRemote(acc, rows?.[0]?.data);
    setState('ok'); return true;
  } catch (e) { setState(e.code === 'offline' ? 'offline' : 'error', e.message); return false; }
}

// Envoie la progression de l'appareil dans le cloud
// (replace : remplace ce qu'il y a en ligne, après « Remettre à zéro ma progression »)
export async function push(acc, { replace = false } = {}) {
  if (!cloudEnabled() || !acc) return false;
  try {
    const t = await token(acc); if (!t) return false;
    setState('sync');
    if (!replace) { // un autre appareil a peut-être joué entre-temps : on fusionne d'abord
      const rows = await call(`/rest/v1/u18_progress?select=data&user_id=eq.${t.uid}`, { token: t.access, timeout: 5000 });
      if (applyRemote(acc, rows?.[0]?.data)) bus.emit('cloud:pulled', acc);
    }
    const data = { profile: getJ(PK(acc), null), missions: getJ(MK(acc), []), name: acc.name, matricule: acc.matricule };
    await call('/rest/v1/u18_progress?on_conflict=user_id', {
      method: 'POST', token: t.access, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: { user_id: t.uid, name: acc.name, data, updated_at: new Date().toISOString() },
    });
    setState('ok'); return true;
  } catch (e) { setState(e.code === 'offline' ? 'offline' : 'error', e.message); return false; }
}

// Envoi groupé quelques secondes après un changement (fin de mission, réglages…)
let pushTimer = null, pending = null;
export function schedulePush(acc) {
  if (!cloudEnabled() || !acc || !cloudLinked(acc)) return;
  pending = acc; clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { const a = pending; pending = null; push(a); }, 2500);
}
// en revenant en ligne : on renvoie
if (typeof window !== 'undefined') window.addEventListener('online', () => { if (pending || cloudState.status === 'offline') bus.emit('cloud:retry'); });
