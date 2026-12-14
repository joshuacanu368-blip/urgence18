// Connexion des opérateurs (v2.10).
// - Inscription : email + pseudo + mot de passe, puis un code à 6 chiffres reçu par email.
// - Connexion : email OU pseudo + mot de passe (le compte est retrouvé sur n'importe quel appareil).
// - Mot de passe oublié : un code par email, puis un nouveau mot de passe.
// - Les anciens comptes (pseudo seul) ajoutent un email à la connexion : la progression est gardée.
// Sur un appareil déjà utilisé, on peut jouer hors ligne : la synchro se fera au retour d'Internet.
// Sans cloud configuré (cloud-config.js vide), les comptes restent seulement sur l'appareil.
import { el } from './util.js';
import {
  cloudEnabled, linkCloud, forgetCloud, cloudLinked, cloudEmail, isLegacyEmail, cloudSignUp, cloudLogin,
  emailForPseudo, pseudoFree, verifyCode, resendCode, sendRecovery, updateUser, legacyData, setPseudoKey, applyRemote,
} from './cloud.js';

const ACCOUNTS = 'u18-accounts', SESSION = 'u18-session';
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

function session() { return read(SESSION) || read(SESSION, sessionStorage); }
function openSession(acc, remember) {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify({ id: acc.id, at: Date.now() }));
  acc.lastLogin = Date.now(); saveAccounts([...accounts().filter((a) => a.id !== acc.id), acc]);
  account = acc;
}

// ---------- Vérifications ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function checkEmail(e) { if (!EMAIL_RE.test((e || '').trim())) throw new Error('Adresse email invalide.'); if (isLegacyEmail(e)) throw new Error('Utilisez votre vraie adresse email.'); }
function checkPseudo(p) {
  p = (p || '').trim();
  if (p.length < 2 || p.length > 20) throw new Error('Le pseudo doit faire entre 2 et 20 caractères.');
  if (/[@<>"]/.test(p)) throw new Error('Le pseudo ne peut pas contenir @, < > ou ".');
}
function checkPwd(p, p2) {
  if ((p || '').length < 6) throw new Error('Le mot de passe doit faire au moins 6 caractères.');
  if (p2 !== undefined && p !== p2) throw new Error('Les deux mots de passe ne sont pas identiques.');
}
const offlineMsg = 'Pas d\'Internet : cette étape a besoin d\'une connexion. Réessayez une fois connecté.';

// Étape en attente d'un code reçu par email
let pending = null; // { type: 'signup'|'recovery'|'email_change', email, pwd, pseudo, keep, remember, session }
export const pendingStep = () => pending && { type: pending.type, email: pending.email };

// Compte enregistré sur l'appareil (créé ou mis à jour) une fois le compte en ligne validé
async function finish(d, pwd, { pseudo, keep, remember = true } = {}) {
  const u = d.user || {};
  const list = accounts();
  let acc = keep ? list.find((a) => a.id === keep.id) || keep : list.find((a) => (a.uid && a.uid === u.id) || same(a.email, u.email));
  if (!acc) {
    acc = { id: rid(), createdAt: Date.now(), matricule: newMatricule() };
    if (!list.length) { // premier compte de l'appareil : il récupère la progression déjà jouée ici
      const old = localStorage.getItem('u18-profile'); if (old) localStorage.setItem(`u18-profile:${acc.id}`, old);
      const m = localStorage.getItem('u18-missions'); if (m) localStorage.setItem(`u18-missions:${acc.id}`, m);
    }
  }
  const salt = rid();
  Object.assign(acc, {
    name: pseudo || u.user_metadata?.pseudo || acc.name || u.user_metadata?.name || (u.email || 'Opérateur').split('@')[0],
    email: isLegacyEmail(u.email) ? acc.email : u.email, uid: u.id, salt, hash: await hash(pwd, salt),
  });
  openSession(acc, remember);
  if (d.access_token) linkCloud(acc, d);
  pending = null;
  return acc;
}

// ---------- Inscription ----------
export async function signUp(email, pseudo, pwd, pwd2, remember = true) {
  checkEmail(email); checkPseudo(pseudo); checkPwd(pwd, pwd2);
  pseudo = pseudo.trim(); email = email.trim().toLowerCase();
  if (!cloudEnabled()) return localOnly(email, pseudo, pwd, remember);
  try {
    if ((await pseudoFree(pseudo)) === false) throw new Error('Ce pseudo est déjà pris : choisissez-en un autre.');
    const d = await cloudSignUp(email, pwd, pseudo);
    pending = { type: 'signup', email, pwd, pseudo, remember };
    if (d?.access_token) return { acc: await finish(d, pwd, pending) }; // le serveur n'exige pas de code
    return { needCode: true, email };
  } catch (e) { throw new Error(e.code === 'offline' ? offlineMsg : e.message); }
}
// Sans cloud : compte seulement sur l'appareil
async function localOnly(email, pseudo, pwd, remember) {
  const list = accounts();
  if (list.some((a) => same(a.name, pseudo) || same(a.email, email))) throw new Error('Ce compte existe déjà sur cet appareil : connectez-vous.');
  return { acc: await finish({ user: { email, user_metadata: { pseudo } } }, pwd, { pseudo, remember }) };
}

// ---------- Code reçu par email ----------
export async function confirmCode(code, newPwd, newPwd2) {
  if (!pending) throw new Error('Aucune vérification en cours.');
  if (!/^\d{6,10}$/.test(String(code).replace(/\D/g, ''))) throw new Error('Entrez le code reçu par email (6 à 8 chiffres).');
  if (pending.type === 'recovery') checkPwd(newPwd, newPwd2);
  try {
    let d = await verifyCode(pending.email, code, pending.type);
    if (pending.type === 'recovery') { await updateUser(d.access_token, { password: newPwd }); pending.pwd = newPwd; d = await cloudLogin(pending.email, newPwd); }
    const legacy = pending.legacy;
    const acc = await finish(d, pending.pwd, pending);
    if (legacy) applyRemote(acc, legacy); // la progression de l'ancien compte passe dans le nouveau
    return acc;
  } catch (e) { throw new Error(e.code === 'offline' ? offlineMsg : e.message); }
}
export async function resend() {
  if (!pending) return;
  try { await resendCode(pending.email, pending.type); } catch (e) { throw new Error(e.code === 'offline' ? offlineMsg : e.message); }
}

// ---------- Mot de passe oublié ----------
export async function forgotPassword(email, remember = true) {
  checkEmail(email);
  if (!cloudEnabled()) throw new Error('Récupération impossible : les comptes ne sont pas en ligne sur ce site.');
  try { await sendRecovery(email); } catch (e) { throw new Error(e.code === 'offline' ? offlineMsg : e.message); }
  pending = { type: 'recovery', email: email.trim().toLowerCase(), remember };
  return { needCode: true, email };
}

// ---------- Connexion (email ou pseudo) ----------
// Renvoie { acc } si connecté, { needCode } si l'email doit encore être vérifié,
// { needEmail } pour un ancien compte qui doit ajouter son email.
export async function login(id, pwd, remember = true) {
  id = (id || '').trim();
  if (!id || !pwd) throw new Error('Entrez votre email (ou pseudo) et votre mot de passe.');
  const local = accounts().find((a) => same(a.name, id) || same(a.email, id));
  const okLocal = !!local && (await hash(pwd, local.salt)) === local.hash;
  if (!cloudEnabled()) {
    if (!local) throw new Error('Aucun compte à ce nom sur cet appareil. Créez-le avec « Créer un compte ».');
    if (!okLocal) throw new Error('Mot de passe incorrect.');
    openSession(local, remember); return { acc: local };
  }
  let d = null, email = null;
  try {
    email = id.includes('@') ? id : (await emailForPseudo(id, pwd)) || local?.email || cloudEmail(local?.name || id);
    d = await cloudLogin(email, pwd);
  } catch (e) {
    if (e.code === 'offline') { // hors ligne : on joue avec le compte de l'appareil
      if (okLocal) { openSession(local, remember); return { acc: local }; }
      throw new Error(local ? 'Mot de passe incorrect.' : 'Pas d\'Internet : impossible de retrouver votre compte en ligne. Réessayez une fois connecté.');
    }
    if (e.code === 'notconfirmed') {
      pending = { type: 'signup', email, pwd, pseudo: local?.name, keep: local, remember };
      await resendCode(email, 'signup').catch(() => null);
      return { needCode: true, email };
    }
    if (e.code !== 'badlogin') throw e;
  }
  if (!d) {
    // ancien compte jamais mis en ligne (pseudo seul, sur cet appareil) : il ajoute son email
    if (okLocal && !local.email) { pending = { type: 'signup', pwd, pseudo: local.name, keep: local, remember }; return { needEmail: true, pseudo: local.name }; }
    throw new Error('Email / pseudo ou mot de passe incorrect.');
  }
  if (isLegacyEmail(d.user?.email)) { // ancien compte en ligne (sans vrai email) : il ajoute son email
    const pseudo = d.user?.user_metadata?.pseudo || d.user?.user_metadata?.name || local?.name || id;
    pending = { type: 'email_change', pwd, pseudo, keep: local || null, remember, session: d };
    return { needEmail: true, pseudo };
  }
  return { acc: await finish(d, pwd, { keep: local && (local.uid === d.user?.id || !local.uid) ? local : null, remember }) };
}

// Ancien compte : ajout de l'email (on garde le compte et sa progression)
export async function addEmail(email, pseudo) {
  if (!pending) throw new Error('Reconnectez-vous d\'abord.');
  checkEmail(email); email = email.trim().toLowerCase();
  try {
    pseudo = (pseudo || pending.pseudo || '').trim(); checkPseudo(pseudo);
    const old = pending.session; // ancien compte en ligne (sans vrai email)
    let released = false;
    if (old) {
      pending.legacy = await legacyData(old).catch(() => null);
      if (same(pseudo, pending.pseudo)) { await setPseudoKey(old, `ancien-${old.user.id}`); released = true; } // libère son pseudo
    }
    try {
      if ((await pseudoFree(pseudo)) === false) throw Object.assign(new Error('Ce pseudo est déjà pris en ligne : choisissez-en un autre.'), { pseudoTaken: true });
      const d = await cloudSignUp(email, pending.pwd, pseudo);
      pending = { ...pending, type: 'signup', email, pseudo };
      if (pending.keep) pending.keep.name = pseudo;
      if (d?.access_token) { const legacy = pending.legacy; const acc = await finish(d, pending.pwd, pending); if (legacy) applyRemote(acc, legacy); return { acc }; }
    } catch (e) {
      if (released) await setPseudoKey(old, pending.pseudo.toLowerCase()).catch(() => null); // on rend le pseudo à l'ancien compte
      throw e;
    }
    return { needCode: true, email };
  } catch (e) {
    if (e.code === 'pseudotaken') throw Object.assign(new Error(e.message), { pseudoTaken: true });
    throw new Error(e.code === 'offline' ? offlineMsg : e.message);
  }
}

export function logout() {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  forgetCloud(account); // la reconnexion au cloud se refait avec le mot de passe
  account = null;
  location.reload();
}

// Au lancement : connexion automatique si cet appareil est reconnu, sinon écran de connexion.
// Un ancien compte sans email est invité à en ajouter un (il peut remettre à plus tard).
export function ensureLogin() {
  const s = session();
  const acc = s && accounts().find((a) => a.id === s.id);
  if (acc && (acc.email || !cloudEnabled() || !navigator.onLine || sessionStorage.getItem('u18-email-later'))) { account = acc; return Promise.resolve(acc); }
  return new Promise((resolve) => showLogin(resolve, acc));
}

// =====================================================================
// Écran de connexion
// =====================================================================
function showLogin(done, upgrade = null) {
  const list = accounts();
  let view = upgrade ? 'upgrade' : list.length ? 'login' : 'create';
  let remember = true;
  const root = el('div', { id: 'loginScreen', class: 'login-screen' });
  const brand = el('div', { class: 'lg-brand' }, el('span', { class: 'logo' }, '18'), el('div', {}, el('b', {}, 'URGENCE 18'), el('small', {}, 'CTA-CODIS · accès opérateur')));
  const field = (label, attrs) => { const i = el('input', { maxlength: 80, ...attrs }); return [el('label', { for: attrs.id }, label), i, i]; };
  const success = (acc) => { root.remove(); done(acc); };
  const go = (v, msg = '') => { view = v; draw(msg); };
  const handle = (r) => { if (r.acc) success(r.acc); else if (r.needCode) go('code'); else if (r.needEmail) go('email'); };

  const draw = (msg = '') => {
    const err = el('div', { class: 'lg-err' }, msg);
    const busy = (b) => { err.textContent = b ? 'Un instant…' : err.textContent; };
    const run = (fn) => async (e) => { e?.preventDefault?.(); busy(true); try { handle(await fn()); } catch (x) { err.textContent = x.message; if (x.pseudoTaken) go('email', x.message); } };
    const rememberBox = el('input', { type: 'checkbox', id: 'lgRemember', checked: remember, onchange: (e) => { remember = e.target.checked; } });
    const rememberRow = el('label', { class: 'lg-chk' }, rememberBox, ' Rester connecté sur cet appareil');
    const tabs = el('div', { class: 'lg-tabs' },
      el('button', { type: 'button', class: `tab ${view === 'login' ? 'active' : ''}`, onclick: () => go('login') }, 'Se connecter'),
      el('button', { type: 'button', class: `tab ${view === 'create' ? 'active' : ''}`, onclick: () => go('create') }, 'Créer un compte'));
    const back = (to = 'login') => el('button', { type: 'button', class: 'btn ghost sm', onclick: () => go(to) }, '← Retour');
    let form;

    if (view === 'login') {
      const [l1, id, idI] = field('Email ou pseudo', { type: 'text', id: 'lgId', autocomplete: 'username', placeholder: 'ex : alex@mail.fr ou Alex', value: list.length === 1 ? (list[0].email || list[0].name) : '' });
      const [l2, , pwd] = field('Mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'current-password' });
      form = el('form', { class: 'login-card', onsubmit: run(() => login(idI.value, pwd.value, remember)) }, brand, tabs,
        list.length > 1 ? el('div', { class: 'lg-known' }, el('small', { class: 'muted' }, 'Comptes sur cet appareil :'),
          ...list.map((a) => el('button', { type: 'button', class: 'btn sm', onclick: () => { idI.value = a.email || a.name; pwd.focus(); } }, a.name))) : null,
        l1, id, l2, pwd, rememberRow, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Prendre mon poste'),
        cloudEnabled() ? el('button', { type: 'button', class: 'btn ghost sm lg-link', onclick: () => go('forgot') }, 'Mot de passe oublié ?') : null,
        el('p', { class: 'muted small' }, cloudEnabled() ? 'Même compte sur tous vos appareils : connectez-vous avec votre email ou votre pseudo.' : 'Les comptes sont enregistrés sur cet appareil.'));
      setTimeout(() => (idI.value ? pwd : idI).focus(), 30);
    }

    if (view === 'create') {
      const [l1, , email] = field('Adresse email', { type: 'email', id: 'lgEmail', autocomplete: 'email', placeholder: 'vous@exemple.fr' });
      const [l2, , pseudo] = field('Pseudo (affiché dans le jeu)', { type: 'text', id: 'lgPseudo', maxlength: 20, autocomplete: 'nickname', placeholder: 'ex : Alex' });
      const [l3, , pwd] = field('Mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'new-password', placeholder: '6 caractères minimum' });
      const [l4, , pwd2] = field('Confirmer le mot de passe', { type: 'password', id: 'lgPwd2', autocomplete: 'new-password' });
      form = el('form', { class: 'login-card', onsubmit: run(() => signUp(email.value, pseudo.value, pwd.value, pwd2.value, remember)) }, brand, tabs,
        l1, email, l2, pseudo, l3, pwd, l4, pwd2, rememberRow, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Créer mon compte'),
        el('p', { class: 'muted small' }, cloudEnabled() ? 'Un code de vérification va être envoyé à votre adresse email.' : 'Le compte est enregistré sur cet appareil.'));
      setTimeout(() => email.focus(), 30);
    }

    if (view === 'code') {
      const st = pendingStep() || {};
      const [l1, , code] = field('Code reçu par email', { type: 'text', id: 'lgCode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 10, placeholder: '12345678', class: 'lg-code' });
      const rec = st.type === 'recovery';
      const [l2, , np] = field('Nouveau mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'new-password', placeholder: '6 caractères minimum' });
      const [l3, , np2] = field('Confirmer le nouveau mot de passe', { type: 'password', id: 'lgPwd2', autocomplete: 'new-password' });
      form = el('form', { class: 'login-card', onsubmit: run(async () => ({ acc: await confirmCode(code.value, np.value, np2.value) })) }, brand,
        el('h3', {}, rec ? '🔑 Nouveau mot de passe' : '✉️ Vérification de votre email'),
        el('p', {}, 'Un code a été envoyé à ', el('b', {}, st.email || 'votre adresse'), '. Regardez aussi dans les courriers indésirables (spam).'),
        l1, code, ...(rec ? [l2, np, l3, np2] : []), err,
        el('button', { type: 'submit', class: 'btn primary big' }, rec ? 'Changer mon mot de passe' : 'Valider le code'),
        el('div', { class: 'lg-row' },
          el('button', { type: 'button', class: 'btn ghost sm', onclick: async () => { try { await resend(); err.textContent = '📨 Nouveau code envoyé.'; } catch (x) { err.textContent = x.message; } } }, 'Renvoyer le code'),
          back(upgrade ? 'upgrade' : 'login')));
      setTimeout(() => code.focus(), 30);
    }

    if (view === 'forgot') {
      const [l1, , email] = field('Adresse email du compte', { type: 'email', id: 'lgEmail', autocomplete: 'email', placeholder: 'vous@exemple.fr' });
      form = el('form', { class: 'login-card', onsubmit: run(() => forgotPassword(email.value, remember)) }, brand,
        el('h3', {}, '🔑 Mot de passe oublié'),
        el('p', { class: 'muted small' }, 'Entrez l\'email de votre compte : vous recevrez un code pour choisir un nouveau mot de passe.'),
        l1, email, err, el('button', { type: 'submit', class: 'btn primary big' }, 'Recevoir un code'), back());
      setTimeout(() => email.focus(), 30);
    }

    if (view === 'upgrade') { // ancien compte connecté automatiquement : on lui demande son mot de passe pour ajouter l'email
      const [l1, , pwd] = field('Mot de passe', { type: 'password', id: 'lgPwd', autocomplete: 'current-password' });
      form = el('form', { class: 'login-card', onsubmit: run(() => login(upgrade.name, pwd.value, remember)) }, brand,
        el('h3', {}, `👋 Bonjour ${upgrade.name}`),
        el('p', {}, 'Nouveau : les comptes ont maintenant une adresse email (pour la vérification et le mot de passe oublié). Votre progression est gardée.'),
        el('p', { class: 'muted small' }, 'Entrez votre mot de passe pour continuer.'), l1, pwd, err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Continuer'),
        el('button', { type: 'button', class: 'btn ghost sm', onclick: () => { sessionStorage.setItem('u18-email-later', '1'); account = upgrade; success(upgrade); } }, 'Plus tard'));
      setTimeout(() => pwd.focus(), 30);
    }

    if (view === 'email') { // ancien compte : ajout de l'email
      const st = pending || {};
      const [l1, , email] = field('Votre adresse email', { type: 'email', id: 'lgEmail', autocomplete: 'email', placeholder: 'vous@exemple.fr' });
      const [l2, , pseudo] = field('Pseudo', { type: 'text', id: 'lgPseudo', maxlength: 20, value: st.pseudo || '' });
      const askPseudo = true;
      form = el('form', { class: 'login-card', onsubmit: run(() => addEmail(email.value, pseudo.value)) }, brand,
        el('h3', {}, '✉️ Ajoutez votre adresse email'),
        el('p', {}, 'Votre compte n\'a pas encore d\'email. Ajoutez-en un : vous recevrez un code de vérification. Votre progression est gardée.'),
        l1, email, ...(askPseudo ? [l2, pseudo] : []), err,
        el('button', { type: 'submit', class: 'btn primary big' }, 'Recevoir le code'),
        upgrade ? el('button', { type: 'button', class: 'btn ghost sm', onclick: () => { sessionStorage.setItem('u18-email-later', '1'); account = upgrade; success(upgrade); } }, 'Plus tard') : back());
      setTimeout(() => email.focus(), 30);
    }
    root.replaceChildren(form);
  };
  draw();
  document.body.append(root);
}
