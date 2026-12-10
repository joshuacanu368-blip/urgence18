// Connexion des opérateurs.
// Le jeu est un site statique gratuit (sans serveur) : les comptes sont enregistrés dans ce navigateur.
// Une fois connecté avec « Rester connecté », cet appareil est reconnu et la connexion est automatique.
// Déconnexion : Réglages → Compte.
import { el } from './util.js';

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
  // adresse locale non sécurisée (http://192.168…) : empreinte simple
  let h = 2166136261; for (const ch of salt + pwd) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `f${h.toString(16)}`;
}
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function session() { return read(SESSION) || read(SESSION, sessionStorage); }
function openSession(acc, remember) {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify({ id: acc.id, at: Date.now() }));
  acc.lastLogin = Date.now(); saveAccounts(accounts().map((a) => (a.id === acc.id ? acc : a)));
  account = acc;
}

export async function createAccount(name, pwd, remember = true) {
  name = name.trim();
  if (name.length < 2) throw new Error('Le nom d\'opérateur doit faire au moins 2 caractères.');
  if (pwd.length < 4) throw new Error('Le mot de passe doit faire au moins 4 caractères.');
  const list = accounts();
  if (list.some((a) => same(a.name, name))) throw new Error('Ce nom d\'opérateur existe déjà sur cet appareil : connectez-vous.');
  const salt = rid();
  const acc = { id: rid(), name, salt, hash: await hash(pwd, salt), createdAt: Date.now(), matricule: `OP-${String(1000 + Math.floor(Math.random() * 9000))}` };
  // premier compte : il récupère la progression déjà jouée sur cet appareil
  if (!list.length) {
    const old = localStorage.getItem('u18-profile'); if (old) localStorage.setItem(`u18-profile:${acc.id}`, old);
    const m = localStorage.getItem('u18-missions'); if (m) localStorage.setItem(`u18-missions:${acc.id}`, m);
  }
  saveAccounts([...list, acc]);
  openSession(acc, remember);
  return acc;
}

export async function login(name, pwd, remember = true) {
  const acc = accounts().find((a) => same(a.name, name));
  if (!acc) throw new Error('Aucun compte à ce nom sur cet appareil. Créez-le avec « Créer un compte ».');
  if (await hash(pwd, acc.salt) !== acc.hash) throw new Error('Mot de passe incorrect.');
  openSession(acc, remember);
  return acc;
}

export function logout() {
  localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  account = null;
  location.reload();
}

// Au lancement : connexion automatique si cet appareil est reconnu, sinon écran de connexion
export function ensureLogin() {
  const s = session();
  const acc = s && accounts().find((a) => a.id === s.id);
  if (acc) { account = acc; return Promise.resolve(acc); }
  return new Promise((resolve) => showLogin(resolve));
}

function showLogin(done) {
  const list = accounts();
  let mode = list.length ? 'login' : 'create';
  const root = el('div', { id: 'loginScreen', class: 'login-screen' });
  const draw = (msg = '') => {
    const name = el('input', { type: 'text', id: 'lgName', maxlength: 30, autocomplete: 'username', placeholder: 'ex : Alex', value: mode === 'login' && list.length === 1 ? list[0].name : '' });
    const pwd = el('input', { type: 'password', id: 'lgPwd', maxlength: 64, autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: '4 caractères minimum' });
    const pwd2 = el('input', { type: 'password', id: 'lgPwd2', maxlength: 64, autocomplete: 'new-password', placeholder: 'retapez le mot de passe' });
    const remember = el('input', { type: 'checkbox', id: 'lgRemember', checked: true });
    const err = el('div', { class: 'lg-err' }, msg);
    const submit = async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        if (mode === 'create' && pwd.value !== pwd2.value) throw new Error('Les deux mots de passe ne sont pas identiques.');
        const acc = mode === 'create' ? await createAccount(name.value, pwd.value, remember.checked) : await login(name.value, pwd.value, remember.checked);
        root.remove(); done(acc);
      } catch (x) { err.textContent = x.message; }
    };
    root.replaceChildren(el('form', { class: 'login-card', onsubmit: submit },
      el('div', { class: 'lg-brand' }, el('span', { class: 'logo' }, '18'), el('div', {}, el('b', {}, 'URGENCE 18'), el('small', {}, 'CTA-CODIS · accès opérateur'))),
      el('div', { class: 'lg-tabs' },
        el('button', { type: 'button', class: `tab ${mode === 'login' ? 'active' : ''}`, onclick: () => { mode = 'login'; draw(); } }, 'Se connecter'),
        el('button', { type: 'button', class: `tab ${mode === 'create' ? 'active' : ''}`, onclick: () => { mode = 'create'; draw(); } }, 'Créer un compte')),
      mode === 'login' && list.length > 1 ? el('div', { class: 'lg-known' }, el('small', { class: 'muted' }, 'Comptes sur cet appareil :'),
        ...list.map((a) => el('button', { type: 'button', class: 'btn sm', onclick: () => { name.value = a.name; pwd.focus(); } }, a.name))) : null,
      el('label', { for: 'lgName' }, 'Nom d\'opérateur'), name,
      el('label', { for: 'lgPwd' }, 'Mot de passe'), pwd,
      mode === 'create' ? el('label', { for: 'lgPwd2' }, 'Confirmer le mot de passe') : null, mode === 'create' ? pwd2 : null,
      el('label', { class: 'lg-chk' }, remember, ' Rester connecté sur cet appareil (connexion automatique)'),
      err,
      el('button', { type: 'submit', class: 'btn primary big' }, mode === 'create' ? 'Créer mon compte et prendre mon poste' : 'Prendre mon poste'),
      el('p', { class: 'muted small' }, mode === 'create'
        ? 'Le compte est enregistré sur cet appareil (ordinateur ou téléphone), avec votre progression. Le mot de passe n\'est jamais gardé en clair.'
        : 'Pour vous déconnecter plus tard : Réglages → Compte → Se déconnecter.')));
    setTimeout(() => (name.value ? pwd : name).focus(), 30);
  };
  draw();
  document.body.append(root);
}
