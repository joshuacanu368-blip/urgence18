// Comptes en ligne (v2.11) : inscription pseudo + mot de passe (+ email facultatif) avec code de secours,
// connexion pseudo OU email, mot de passe oublié avec le code de secours, anciens comptes, synchro.
import test from 'node:test';
import assert from 'node:assert/strict';

class Store { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } clear() { this.m.clear(); } }
globalThis.localStorage = new Store();
globalThis.sessionStorage = new Store();
globalThis.window = globalThis.window || { addEventListener() {} };

// ----- faux serveur Supabase (« Confirm email » désactivé, comme en ligne) -----
const users = new Map(); // email -> { id, password, meta }
const pseudos = new Map(); // pseudo_key -> user id
const recovery = new Map(); // user id -> code
const rows = new Map(); // user_id -> row
const tokens = new Map(); // token -> user id
let online = true, n = 0;
const json = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
const byId = (id) => [...users.entries()].find(([, u]) => u.id === id);
const userObj = (email, u) => ({ id: u.id, email, user_metadata: u.meta, identities: [{ id: u.id }] });
const session = (email, u) => { const a = `acc${++n}`, r = `ref${n}`; tokens.set(a, u.id); tokens.set(r, u.id); return { access_token: a, refresh_token: r, expires_in: 3600, user: userObj(email, u) }; };
const find = (p) => { const k = p.trim().toLowerCase(); const id = pseudos.get(k); return id ? byId(id) : [...users.entries()].find(([e, u]) => e === k || u.meta?.contact === k); };
globalThis.fetch = async (url, opt = {}) => {
  if (!online) throw new TypeError('Failed to fetch');
  const u = new URL(url), body = opt.body ? JSON.parse(opt.body) : null, method = opt.method || 'GET';
  const who = tokens.get((opt.headers.Authorization || '').replace('Bearer ', ''));
  const p = u.pathname;
  if (p === '/auth/v1/signup') {
    if (users.has(body.email)) return json(422, { error_code: 'user_already_exists', msg: 'User already registered' });
    const key = body.data?.pseudo?.toLowerCase();
    if (key && pseudos.has(key)) return json(500, { msg: 'Database error saving new user' });
    const usr = { id: `uid-${users.size + 1}`, password: body.password, meta: body.data }; users.set(body.email, usr);
    if (key) pseudos.set(key, usr.id);
    return json(200, session(body.email, usr));
  }
  if (p === '/auth/v1/token') {
    if (u.searchParams.get('grant_type') === 'password') {
      const usr = users.get(body.email);
      if (!usr || usr.password !== body.password) return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return json(200, session(body.email, usr));
    }
    const [email, usr] = byId(tokens.get(body.refresh_token)) || []; return usr ? json(200, session(email, usr)) : json(400, { error: 'invalid_grant' });
  }
  if (p === '/rest/v1/rpc/u18_login_email') { const [email, usr] = find(body.p) || []; return json(200, usr && usr.password === body.pwd ? email : null); }
  if (p === '/rest/v1/rpc/u18_set_recovery') { if (!who) return json(401, {}); recovery.set(who, body.code.toUpperCase()); return json(200, true); }
  if (p === '/rest/v1/rpc/u18_has_recovery') { if (!who) return json(401, {}); return json(200, recovery.has(who)); }
  if (p === '/rest/v1/rpc/u18_reset_password') {
    const [email, usr] = find(body.p) || [];
    if (!usr || recovery.get(usr.id) !== body.code.toUpperCase()) return json(200, null);
    usr.password = body.newpwd; recovery.set(usr.id, body.newcode.toUpperCase()); return json(200, email);
  }
  if (p === '/rest/v1/u18_progress') {
    if (!who) return json(401, { message: 'JWT' });
    if (method === 'GET') { const want = u.searchParams.get('user_id').replace('eq.', ''); return json(200, want === who && rows.has(who) ? [rows.get(who)] : []); }
    if (body.user_id !== who) return json(403, { message: 'RLS' });
    rows.set(who, body); return json(201, null);
  }
  return json(404, {});
};
sessionStorage.setItem('u18-cloud-test', JSON.stringify({ url: 'https://test.supabase.co', key: 'anon' }));

const cloud = await import('../public/js/cloud.js');
const auth = await import('../public/js/auth.js');

const devA = new Store(), devB = new Store();
const use = (s) => { globalThis.localStorage = s; };
const prof = (acc) => JSON.parse(localStorage.getItem(`u18-profile:${acc.id}`));
const setProf = (acc, p) => localStorage.setItem(`u18-profile:${acc.id}`, JSON.stringify(p));
let codeAlex = null;

test('inscription : pseudo + mot de passe (+ email facultatif), et un code de secours', async () => {
  use(devA);
  await assert.rejects(auth.signUp('A', 'secret1', 'secret1'), /entre 2 et 20/);
  await assert.rejects(auth.signUp('Alex', 'secret1', 'autre'), /identiques/);
  await assert.rejects(auth.signUp('Alex', '123', '123'), /6 caractères/);
  await assert.rejects(auth.signUp('Alex', 'secret1', 'secret1', 'pas-un-email'), /email invalide/);
  const r = await auth.signUp('Alex', 'secret1', 'secret1', 'alex@mail.fr');
  assert.equal(r.acc.name, 'Alex'); assert.equal(r.acc.email, 'alex@mail.fr');
  assert.match(r.recovery, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(cloud.cloudLinked(r.acc));
  codeAlex = r.recovery;
  setProf(r.acc, { name: 'Alex', xp: 420, stats: { missions: 3 }, achievements: { a1: 5 }, challengesDone: {}, settings: { speed: 4 }, updatedAt: 10 });
  assert.equal(await cloud.push(r.acc), true);
});

test('pseudo déjà pris : refusé', async () => {
  use(new Store());
  await assert.rejects(auth.signUp('ALEX', 'secret1', 'secret1'), /déjà pris/);
});

test('appareil B : connexion avec le pseudo, même progression, pas de nouveau code', async () => {
  use(devB);
  const r = await auth.login('alex', 'secret1');
  assert.ok(r.acc); assert.equal(r.recovery, null);
  await cloud.pull(r.acc);
  assert.equal(prof(r.acc).xp, 420);
});

test('connexion avec l\'email facultatif ; mauvais mot de passe refusé', async () => {
  use(new Store());
  assert.ok((await auth.login('ALEX@mail.fr', 'secret1')).acc);
  use(new Store());
  await assert.rejects(auth.login('Alex', 'faux123'), /incorrect/);
  await assert.rejects(auth.login('Personne', 'secret1'), /incorrect/);
});

test('mot de passe oublié : pseudo + code de secours → nouveau mot de passe et nouveau code', async () => {
  use(devA);
  await assert.rejects(auth.resetPassword('Alex', 'AAAA-BBBB-CCCC', 'neuf12', 'neuf12'), /incorrect/);
  await assert.rejects(auth.resetPassword('Alex', 'trop court', 'neuf12', 'neuf12'), /12 caractères/);
  const r = await auth.resetPassword('Alex', codeAlex.toLowerCase().replace(/-/g, ' '), 'neuf12', 'neuf12'); // saisie en minuscules, avec espaces : accepté
  assert.notEqual(r.recovery, codeAlex);
  assert.equal(auth.accounts().length, 1); // même compte, pas de doublon
  assert.equal(prof(r.acc).xp, 420);
  await assert.rejects(auth.resetPassword('Alex', codeAlex, 'encore1', 'encore1'), /incorrect/); // l'ancien code ne marche plus
  use(new Store());
  assert.ok((await auth.login('Alex', 'neuf12')).acc);
  await assert.rejects(auth.login('Alex', 'secret1'), /incorrect/);
});

test('ancien compte en ligne sans code de secours : il en reçoit un à la connexion', async () => {
  const old = cloud.cloudEmail('Vieux');
  users.set(old, { id: 'uid-old', password: 'u18·vieux1', meta: { name: 'Vieux' } });
  rows.set('uid-old', { user_id: 'uid-old', data: { profile: { xp: 999, stats: { missions: 9 } }, missions: [] } });
  const dev = new Store(); use(dev);
  localStorage.setItem('u18-accounts', JSON.stringify([{ id: 'loc1', name: 'Vieux', salt: 's', hash: 'x' }]));
  const r = await auth.login('Vieux', 'vieux1'); // pas dans la table des pseudos : retrouvé par son ancien identifiant
  assert.equal(r.acc.id, 'loc1');
  assert.match(r.recovery, /^[A-Z2-9-]{14}$/);
  await cloud.pull(r.acc);
  assert.equal(prof(r.acc).xp, 999);
  assert.equal((await auth.login('Vieux', 'vieux1')).recovery, null); // déjà un code : rien de plus
});

test('ancien compte seulement sur l\'appareil : mis en ligne (nouveau pseudo si le sien est pris)', async () => {
  use(new Store());
  const salt = 'abc';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('local1'), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const hash = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('u18-accounts', JSON.stringify([{ id: 'loc2', name: 'Alex', salt, hash }]));
  setProf({ id: 'loc2' }, { xp: 50, stats: { missions: 1 } });
  const r = await auth.login('Alex', 'local1'); // « Alex » est pris en ligne par quelqu'un d'autre
  assert.equal(r.needPseudo, true); assert.match(r.msg, /déjà pris/);
  const r2 = await auth.goOnline('Alex le 2');
  assert.equal(r2.acc.id, 'loc2'); assert.equal(r2.acc.name, 'Alex le 2'); assert.ok(r2.recovery);
  await cloud.push(r2.acc);
  assert.equal(rows.get(r2.acc.uid).data.profile.xp, 50);
});

test('sans Internet : on se connecte quand même avec le compte de l\'appareil', async () => {
  use(devA);
  online = false;
  const r = await auth.login('Alex', 'neuf12');
  assert.ok(r.acc);
  assert.equal(await cloud.pull(r.acc), false);
  assert.equal(cloud.cloudState.status, 'offline');
  await assert.rejects(auth.signUp('Xavier', 'secret1', 'secret1'), /Pas d'Internet/);
  online = true;
});

test('code de secours : format et saisie souple', () => {
  const c = auth.newCode();
  assert.match(c, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(auth.normCode('k7qf m2xa 9pdh'), 'K7QF-M2XA-9PDH');
});

test('fusion : on garde la partie la plus avancée', () => {
  const m = cloud.mergeProfiles({ xp: 100, stats: { missions: 1 }, achievements: { x: 3 } }, { xp: 50, stats: { missions: 0 }, achievements: { y: 1 } });
  assert.equal(m.xp, 100);
  assert.deepEqual(Object.keys(m.achievements).sort(), ['x', 'y']);
  assert.match(cloud.cloudEmail('Élodie B.'), /^elodie-b-[0-9a-f]{8}@/);
});

test('sans configuration : comptes seulement sur l\'appareil', async () => {
  sessionStorage.setItem('u18-cloud-test', JSON.stringify({ off: true }));
  assert.equal(cloud.cloudEnabled(), false);
  use(new Store());
  const { acc } = await auth.signUp('Local', 'abcdef', 'abcdef');
  assert.equal(cloud.cloudLinked(acc), false);
  assert.ok((await auth.login('Local', 'abcdef')).acc);
  assert.equal(await cloud.pull(acc), false);
});
