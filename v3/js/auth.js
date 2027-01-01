// Connexion des opérateurs (v2.11).
// - Inscription : pseudo + mot de passe (+ email facultatif). Le jeu donne un CODE DE SECOURS à noter.
// - Connexion : pseudo (ou email) + mot de passe, sur n'importe quel appareil.
// - Mot de passe oublié : pseudo + code de secours → nouveau mot de passe (et nouveau code).
// Le code de secours est gardé chiffré en ligne, comme un mot de passe : personne ne peut le lire.
// Sur un appareil déjà utilisé, on peut jouer hors ligne : la synchro se fera au retour d'Internet.
// Sans cloud configuré (cloud-config.js vide), les comptes restent seulement sur l'appareil.
import { el } from './util.js';
import {
  cloudEnabled, linkCloud, forgetCloud, cloudLinked, cloudEmail, cloudSignUp, cloudLogin, emailForPseudo,
  accessToken, setRecovery, hasRecovery, resetWithCode,
} from './cloud.js';

const ACCOUNTS = 'u3-accounts', SESSION = 'u3-session';
const read = (k, store = localStorage) => { try { return JSON.parse(store.getItem(k)); } catch { return null; } };
export const accounts = () => read(ACCOUNTS) || [];
const saveAccounts = (a) => localStorage.setItem(ACCOUNTS, JSON.stringify(a));
export let account = null;

// Empreinte du mot de passe (jamais stocké en clair)
async function hash(pwd, salt) {
  if (crypto?.subtle) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261; for (const ch of salt + pwd) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `f${h.toString(16)}`;
}
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const same = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const newMatricule = () => `OP-${String(1000 + Math.floor(Math.random() * 9000))}`;

// Code de secours : 12 caractères faciles à lire (sans 0/O, 1/I/L), ex. K7QF-M2XA-9PDH
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode() {
  const r = new Uint32Array(12); crypto.getRandomValues(r);
  const s = [...r].map((x) => ALPHA[x % ALPHA.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
export function normCode(c) { const s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length === 12 ? `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}` : s; }

function session() { return read(SESSION) || read(SESSION, sessionStorage); }
function openSession(acc, remember) {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify({ id: acc.id, at: Date.now() }));
  acc.lastLogin = Date.now(); saveAccounts([...accounts().filter((a) => a.id !== acc.id), acc]);
  account = acc;
}

// ---------- Vérifications ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function checkPseudo(p) {
  p = (p || '').trim();
  if (p.length < 2 || p.length > 20) throw new Error('Le pseudo doit faire entre 2 et 20 caractères.');
  if (/[@<>"]/.test(p)) throw new Error('Le pseudo ne peut pas contenir @, < > ou ".');
}
function checkPwd(p, p2) {
  if ((p || '').length < 6) throw new Error('Le mot de passe doit faire au moins 6 caractères.');
  if (p2 !== undefined && p !== p2) throw new Error('Les deux mots de passe ne sont pas identiques.');
}
const offlineMsg = 'Le serveur des comptes ne répond pas (pas d\'Internet, ou serveur momentanément en pause). Réessayez dans quelques minutes.';
const nice = (e) => new Error(e.code === 'offline' ? offlineMsg : e.message);

// Compte enregistré sur l'appareil (créé ou mis à jour) une fois le compte en ligne validé
async function finish(d, pwd, { pseudo, keep, remember = true, contact } = {}) {
  const u = d.user || {};
  const list = accounts();
  let acc = keep ? list.find((a) => a.id === keep.id) || keep : list.find((a) => (a.uid && a.uid === u.id) || same(a.name, pseudo || u.user_metadata?.pseudo));
  if (!acc) {
    acc = { id: rid(), createdAt: Date.now(), matricule: newMatricule() };
    if (!list.length) { // premier compte de l'appareil : il récupère la progression déjà jouée ici
      const old = localStorage.getItem('u3-profile'); if (old) localStorage.setItem(`u3-profile:${acc.id}`, old);
      const m = localStorage.getItem('u3-missions'); if (m) localStorage.setItem(`u3-missions:${acc.id}`, m);
    }
  }
  const salt = rid();
  Object.assign(acc, {
    name: pseudo || u.user_metadata?.pseudo || acc.name || u.user_metadata?.name || 'Opérateur',
    email: contact || u.user_metadata?.contact || acc.email || undefined, uid: u.id, salt, hash: await hash(pwd, salt),
  });
  openSession(acc, remember);
  if (d.access_token) linkCloud(acc, d);
  return acc;
}

// Donne un code de secours au compte en ligne s'il n'en a pas encore (renvoie le code à montrer, sinon null)
async function giveCode(access, force = false) {
  if (!force && (await hasRecovery(access).catch(() => true))) return null;
  const code = newCode();
  return (await setRecovery(access, code).catch(() => false)) ? code : null;
}

// ---------- Inscription ----------
export async function signUp(pseudo, pwd, pwd2, email = '', remember = true) {
  checkPseudo(pseudo); checkPwd(pwd, pwd2);
  pseudo = pseudo.trim(); email = (email || '').trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) throw new Error('Adresse email invalide (ou laissez la case vide).');
  const list = accounts();
  if (!cloudEnabled()) {
    if (list.some((a) => same(a.name, pseudo))) throw new Error('Ce pseudo existe déjà sur cet appareil : connectez-vous.');
    return { acc: await finish({ user: { user_metadata: { pseudo } } }, pwd, { pseudo, remember, contact: email }) };
  }
  try {
    const d = await cloudSignUp(cloudEmail(pseudo), pwd, pseudo, email);
    if (!d?.access_token) throw new Error('Le serveur demande une vérification par email : désactivez « Confirm email » dans Supabase.');
    const acc = await finish(d, pwd, { pseudo, remember, contact: email });
    return { acc, recovery: await giveCode(d.access_token, true) };
  } catch (e) {
    if (e.code === 'taken' || e.code === 'pseudotaken') throw new Error('Ce pseudo est déjà pris : choisissez-en un autre.');
    throw nice(e);
  }
}

// ---------- Connexion (pseudo ou email) ----------
// Renvoie { acc, recovery? } ; ou { needPseudo } si un ancien compte de l'appareil doit changer de pseudo pour passer en ligne.
let pendingLocal = null;
export async function login(id, pwd, remember = true) {
  id = (id || '').trim();
  if (!id || !pwd) throw new Error('Entrez votre pseudo (ou email) et votre mot de passe.');
  const local = accounts().find((a) => same(a.name, id) || same(a.email, id));
  const okLocal = !!local && (await hash(pwd, local.salt)) === local.hash;
  if (!cloudEnabled()) {
    if (!local) throw new Error('Aucun compte à ce nom sur cet appareil. Créez-le avec « Créer un compte ».');
    if (!okLocal) throw new Error('Mot de passe incorrect.');
    openSession(local, remember); return { acc: local };
  }
  let d = null;
  try {
    const email = (await emailForPseudo(id, pwd)) || (id.includes('@') ? id : cloudEmail(local?.name || id));
    d = await cloudLogin(email, pwd);
  } catch (e) {
    if (e.code === 'offline') { // hors ligne : on joue avec le compte de l'appareil
      if (okLocal) { openSession(local, remember); return { acc: local }; }
      throw new Error(local ? 'Mot de passe incorrect.' : 'Le serveur des comptes ne répond pas (pas d\'Internet, ou serveur momentanément en pause) : impossible de retrouver votre compte en ligne. Réessayez dans quelques minutes.');
    }
    if (e.code !== 'badlogin' && e.code !== 'notconfirmed') throw e;
  }
  if (!d) {
    // ancien compte jamais mis en ligne (seulement sur cet appareil) : on le met en ligne maintenant
    if (okLocal && !local.uid) { pendingLocal = { local, pwd, remember }; return await goOnline(local.name); }
    throw new Error('Pseudo / email ou mot de passe incorrect. Mot de passe oublié ? Utilisez votre code de secours.');
  }
  const acc = await finish(d, pwd, { keep: local && (local.uid === d.user?.id || !local.uid) ? local : null, remember });
  return { acc, recovery: await giveCode(d.access_token) };
}
// Ancien compte de l'appareil → compte en ligne (avec un autre pseudo si le sien est pris)
export async function goOnline(pseudo) {
  if (!pendingLocal) throw new Error('Reconnectez-vous d\'abord.');
  const { local, pwd, remember } = pendingLocal;
  try { checkPseudo(pseudo); } catch (e) { return { needPseudo: true, msg: e.message }; }
  try {
    const d = await cloudSignUp(cloudEmail(pseudo), pwd, pseudo.trim(), local.email || '');
    if (!d?.access_token) throw new Error('Le serveur demande une vérification par email : désactivez « Confirm email » dans Supabase.');
    pendingLocal = null;
    const acc = await finish(d, pwd, { pseudo: pseudo.trim(), keep: local, remember });
    return { acc, recovery: await giveCode(d.access_token, true) };
  } catch (e) {
    if (e.code === 'taken' || e.code === 'pseudotaken') return { needPseudo: true, msg: `Le pseudo « ${pseudo} » est déjà pris en ligne : choisissez-en un autre pour votre compte (votre progression est gardée).` };
    throw nice(e);
  }
}

// ---------- Mot de passe oublié : pseudo + code de secours ----------
export async function resetPassword(id, code, pwd, pwd2, remember = true) {
  id = (id || '').trim();
  if (!id) throw new Error('Entrez votre pseudo (ou email).');
  code = normCode(code);
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) throw new Error('Le code de secours a 12 caractères, par exemple K7QF-M2XA-9PDH.');
  checkPwd(pwd, pwd2);
  if (!cloudEnabled()) throw new Error('Récupération impossible : les comptes ne sont pas en ligne sur ce site.');
  const next = newCode();
  try {
    const email = await resetWithCode(id, code, pwd, next);
    if (!email) throw new Error('Pseudo ou code de secours incorrect.');
    const d = await cloudLogin(email, pwd);
    const local = accounts().find((a) => a.uid === d.user?.id || same(a.name, id));
    const acc = await finish(d, pwd, { keep: local, remember });
    return { acc, recovery: next };
  } catch (e) { throw nice(e); }
}

// Réglages → Compte : nouveau code de secours (l'ancien ne marche plus)
export async function renewCode() {
  if (!account || !cloudLinked(account)) throw new Error('Compte pas encore en ligne.');
  try {
    const t = await accessToken(account); if (!t) throw new Error('Reconnectez-vous pour continuer.');
    const code = await giveCode(t.access, true);
    if (!code) throw new Error('Impossible de créer le code pour le moment.');
    return code;
  } catch (e) { throw nice(e); }
}
// Au lancement : un compte en ligne sans code de secours en reçoit un (renvoie le code à montrer)
export async function ensureCode(acc) {
  if (!acc || !cloudEnabled() || !cloudLinked(acc)) return null;
  try { const t = await accessToken(acc); return t ? await giveCode(t.access) : null; } catch { return null; }
}

export function logout() {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  forgetCloud(account); // la reconnexion au cloud se refait avec le mot de passe
  account = null;
  location.reload();
}

// Au lancement : connexion automatique si cet appareil est reconnu, sinon écran de connexion.
export function ensureLogin() {
  const s = session();
  const acc = s && accounts().find((a) => a.id === s.id);
  if (acc) { account = acc; return Promise.resolve(acc); }
  return new Promise((resolve) => showLogin(resolve));
}

// ---------- Écran « Votre code de secours » ----------
export function showCode(code, { title = '🔑 Votre code de secours', intro } = {}) {
  return new Promise((resolve) => {
    const root = el('div', { class: 'login-screen code-screen' });
    const ok = el('input', { type: 'checkbox', id: 'lgNoted' });
    const go = el('button', { type: 'button', class: 'btn primary big', disabled: true, onclick: () => { root.remove(); resolve(); } }, 'Continuer');
    ok.onchange = () => { go.disabled = !ok.checked; };
    const msg = el('div', { class: 'lg-err' });
    root.append(el('div', { class: 'login-card' },
      el('div', { class: 'lg-brand' }, el('span', { class: 'logo' }, '18'), el('div', {}, el('b', {}, 'URGENCE 18'), el('small', {}, 'CTA-CODIS · accès opérateur'))),
      el('h3', {}, title),
      el('p', {}, intro || 'Notez ce code (papier, photo ou notes du téléphone). Il sert à choisir un nouveau mot de passe si vous oubliez le vôtre.'),
      el('div', { class: 'recovery-code' }, code),
      el('button', { type: 'button', class: 'btn sm', onclick: async () => { try { await navigator.clipboard.writeText(code); msg.textContent = '📋 Code copié.'; } catch { msg.textContent = 'Copie impossible ici : recopiez-le à la main.'; } } }, '📋 Copier le code'),
      el('p', { class: 'muted small' }, 'Il ne sera plus affiché. Vous pourrez en créer un nouveau dans Réglages → Compte.'),
      el('label', { class: 'lg-chk' }, ok, ' J\'ai bien noté mon code de secours'), msg, go));
    document.body.append(root);
  });
}

// =====================================================================
// Écran de connexion
// =====================================================================
function showLogin(done) {
  const list = accounts();
  let view = 'login'; // on se connecte d'abord : le compte retrouve sa ville et sa progression
  let remember = true, pseudoMsg = '';
  const root = el('div', { id: 'loginScreen', class: 'login-screen' });
  const brand = el('div', { class: 'lg-brand' }, el('span', { class: 'logo' }, '18'), el('div', {}, el('b', {}, 'URGENCE 18'), el('small', {}, 'CTA-CODIS · accès opérateur')));
  const field = (label, attrs) => { const i = el('input', { maxlength: 80, ...attrs }); return [el('label', { for: attrs.id }, label), i]; };
  const go = (v, msg = '') => { view = v; draw(msg); };
  const handle = async (r) => {
    if (r.needPseudo) { pseudoMsg = r.msg || ''; go('pseudo'); return; }
    root.remove();
    if (r.recovery) await showCode(r.recovery, r.renewed ? { title: '🔑 Votre nouveau code de secours', intro: 'L\'ancien code ne marche plus. Notez celui-ci : il servira si vous oubliez encore votre mot de passe.' } : {});
    done(r.acc);
  };

  const draw = (msg = '') => {
    const err = el('div', { class: 'lg-err' }, msg);
    const run = (fn) => async (e) => { e?.preventDefault?.(); err.textContent = 'Un instant…'; try { await handle(await fn()); } catch (x) { err.textContent = x.message; } };
    const rememberBox = el('input', { type: 'checkbox', id: 'lgRemember', checked: remember, onchange: (e) => { remember = e.target.checked; } });
    const rememberRow = el('label', { class: 'lg-chk' }, rememberBox, ' Rester connecté sur cet appareil');
    const tabs = el('div', { class: 'lg-tabs' },
      el('button', { type: 'button', class: `tab ${view === 'login' ? 'active' : ''}`, onclick: () => go('login') }, 'Se connecter'),
      el('button', { type: 'button', class: `tab ${view === 'create' ? 'active' : ''}`, onclick: () => go('create') }, 'Créer un compte'));
    const back = el('button', { type: 'button', class: 'btn ghost sm', onclick: () => go('login') }, '← Retour');
    let form, first;

    if (view === 'login') {
      const [l1, id] = field('Pseudo ou email', { type: 'text', id: 'lgId', autocomplete: 'username', placeholder: 'ex : Alex', value: list.length === 1 ? list[0].name : '' });
      const [l2, pwd] = field('Mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'current-password' });
      form = el('form', { class: 'login-card', onsubmit: run(() => login(id.value, pwd.value, remember)) }, brand, tabs,
        list.length > 1 ? el('div', { class: 'lg-known' }, el('small', { class: 'muted' }, 'Comptes sur cet appareil :'),
          ...list.map((a) => el('button', { type: 'button', class: 'btn sm', onclick: () => { id.value = a.name; pwd.focus(); } }, a.name))) : null,
        l1, id, l2, pwd, rememberRow, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Prendre mon poste'),
        el('button', { type: 'button', class: 'btn', onclick: () => go('create') }, 'Première fois ? Créer un compte'),
        cloudEnabled() ? el('button', { type: 'button', class: 'btn ghost sm lg-link', onclick: () => go('forgot') }, 'Mot de passe oublié ?') : null,
        el('p', { class: 'muted small' }, cloudEnabled() ? 'Même compte sur tous vos appareils : connectez-vous avec votre pseudo (ou votre email) et votre mot de passe.' : 'Les comptes sont enregistrés sur cet appareil.'));
      first = id.value ? pwd : id;
    }

    if (view === 'create') {
      const [l1, pseudo] = field('Pseudo (affiché dans le jeu)', { type: 'text', id: 'lgPseudo', maxlength: 20, autocomplete: 'username', placeholder: 'ex : Alex' });
      const [l2, pwd] = field('Mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'new-password', placeholder: '6 caractères minimum' });
      const [l3, pwd2] = field('Confirmer le mot de passe', { type: 'password', id: 'lgPwd2', autocomplete: 'new-password' });
      const [l4, email] = field('Email (facultatif)', { type: 'email', id: 'lgEmail', autocomplete: 'email', placeholder: 'pour vous connecter aussi avec votre email' });
      form = el('form', { class: 'login-card', onsubmit: run(() => signUp(pseudo.value, pwd.value, pwd2.value, email.value, remember)) }, brand, tabs,
        l1, pseudo, l2, pwd, l3, pwd2, l4, email, rememberRow, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Créer mon compte'),
        el('p', { class: 'muted small' }, cloudEnabled() ? 'Après la création, le jeu vous donne un code de secours à noter : il remplace l\'email si vous oubliez votre mot de passe.' : 'Le compte est enregistré sur cet appareil.'));
      first = pseudo;
    }

    if (view === 'forgot') {
      const [l1, id] = field('Pseudo (ou email)', { type: 'text', id: 'lgId', autocomplete: 'username' });
      const [l2, code] = field('Code de secours', { type: 'text', id: 'lgCode', autocomplete: 'off', placeholder: 'K7QF-M2XA-9PDH', class: 'lg-code', maxlength: 20 });
      const [l3, pwd] = field('Nouveau mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'new-password', placeholder: '6 caractères minimum' });
      const [l4, pwd2] = field('Confirmer le nouveau mot de passe', { type: 'password', id: 'lgPwd2', autocomplete: 'new-password' });
      form = el('form', { class: 'login-card', onsubmit: run(async () => ({ ...(await resetPassword(id.value, code.value, pwd.value, pwd2.value, remember)), renewed: true })) }, brand,
        el('h3', {}, '🔑 Mot de passe oublié'),
        el('p', { class: 'muted small' }, 'Entrez votre pseudo et le code de secours reçu à la création du compte, puis choisissez un nouveau mot de passe.'),
        l1, id, l2, code, l3, pwd, l4, pwd2, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Changer mon mot de passe'), back,
        el('p', { class: 'muted small' }, 'Code de secours perdu ? Si vous êtes encore connecté sur un autre appareil : Réglages → Compte → « Nouveau code de secours ».'));
      first = id;
    }

    if (view === 'pseudo') { // ancien compte de l'appareil dont le pseudo est déjà pris en ligne
      const [l1, pseudo] = field('Nouveau pseudo', { type: 'text', id: 'lgPseudo', maxlength: 20 });
      form = el('form', { class: 'login-card', onsubmit: run(() => goOnline(pseudo.value)) }, brand,
        el('h3', {}, '☁️ Mettre votre compte en ligne'), el('p', {}, pseudoMsg), l1, pseudo, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Continuer'), back);
      first = pseudo;
    }
    root.replaceChildren(form);
    setTimeout(() => first?.focus(), 30);
  };
  draw();
  document.body.append(root);
}
