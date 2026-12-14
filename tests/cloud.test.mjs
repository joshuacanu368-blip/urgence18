// Comptes en ligne (v2.10) : inscription email + pseudo + code, connexion email OU pseudo,
// mot de passe oublié, anciens comptes qui ajoutent un email, synchro entre deux « appareils ».
import test from 'node:test';
import assert from 'node:assert/strict';

class Store { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } clear() { this.m.clear(); } }
globalThis.localStorage = new Store();
globalThis.sessionStorage = new Store();
globalThis.window = globalThis.window || { addEventListener() {} };

// ----- faux serveur Supabase (avec « Confirm email » activé) -----
const users = new Map(); // email -> { id, password, meta, confirmed }
const pseudos = new Map(); // pseudo_key -> user id
const rows = new Map(); // user_id -> row
const tokens = new Map(); // token -> user id
const codes = new Map(); // `${type}|${email}` -> code
const mails = []; // emails « envoyés »
let online = true, n = 0;
const json = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
const byId = (id) => [...users.entries()].find(([, u]) => u.id === id);
const userObj = (email, u) => ({ id: u.id, email, user_metadata: u.meta, identities: [{ id: u.id }] });
const session = (email, u) => { const a = `acc${++n}`, r = `ref${n}`; tokens.set(a, u.id); tokens.set(r, u.id); return { access_token: a, refresh_token: r, expires_in: 3600, user: userObj(email, u) }; };
const sendCode = (type, email) => { const c = String(100000 + ++n); codes.set(`${type}|${email}`, c); mails.push({ type, email, code: c }); };
globalThis.fetch = async (url, opt = {}) => {
  if (!online) throw new TypeError('Failed to fetch');
  const u = new URL(url), body = opt.body ? JSON.parse(opt.body) : null, method = opt.method || 'GET';
  const who = tokens.get((opt.headers.Authorization || '').replace('Bearer ', ''));
  const p = u.pathname;
  if (p === '/auth/v1/signup') {
    const ex = users.get(body.email);
    if (ex?.confirmed) return json(200, { id: 'fake', identities: [] }); // anti-énumération
    const key = body.data?.pseudo?.toLowerCase();
    if (key && pseudos.has(key) && pseudos.get(key) !== ex?.id) return json(500, { msg: 'Database error saving new user' });
    const usr = ex || { id: `uid-${users.size + 1}`, confirmed: false };
    Object.assign(usr, { password: body.password, meta: body.data }); users.set(body.email, usr);
    if (key) pseudos.set(key, usr.id);
    sendCode('signup', body.email);
    return json(200, userObj(body.email, usr));
  }
  if (p === '/auth/v1/verify') {
    const k = `${body.type}|${body.email}`;
    if (codes.get(k) !== body.token) return json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    codes.delete(k);
    if (body.type === 'email_change') { const [old, usr] = byId(pendingChange.get(body.email)); users.delete(old); users.set(body.email, usr); usr.confirmed = true; return json(200, session(body.email, usr)); }
    const usr = users.get(body.email); usr.confirmed = true; return json(200, session(body.email, usr));
  }
  if (p === '/auth/v1/resend') { sendCode(body.type, body.email); return json(200, {}); }
  if (p === '/auth/v1/recover') { if (users.has(body.email)) sendCode('recovery', body.email); return json(200, {}); }
  if (p === '/auth/v1/user' && method === 'PUT') {
    const [email, usr] = byId(who) || [];
    if (!usr) return json(401, {});
    if (body.password) usr.password = body.password;
    if (body.email) { if (users.has(body.email)) return json(422, { error_code: 'email_exists', msg: 'already registered' }); pendingChange.set(body.email, usr.id); sendCode('email_change', body.email); }
    return json(200, userObj(email, usr));
  }
  if (p === '/auth/v1/token') {
    if (u.searchParams.get('grant_type') === 'password') {
      const usr = users.get(body.email);
      if (!usr || usr.password !== body.password) return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (!usr.confirmed) return json(400, { error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
      return json(200, session(body.email, usr));
    }
    const [email, usr] = byId(tokens.get(body.refresh_token)) || []; return usr ? json(200, session(email, usr)) : json(400, { error: 'invalid_grant' });
  }
  if (p === '/rest/v1/rpc/u18_pseudo_free') return json(200, !pseudos.has(body.p.toLowerCase()));
  if (p === '/rest/v1/rpc/u18_login_email') {
    const id = pseudos.get(body.p.toLowerCase()); const [email, usr] = (id && byId(id)) || [];
    return json(200, usr && usr.password === body.pwd ? email : null);
  }
  if (p === '/rest/v1/u18_pseudos' && method === 'PATCH') { if (!who) return json(401, {}); for (const [k, id] of [...pseudos]) if (id === who) pseudos.delete(k); pseudos.set(body.pseudo_key, who); return json(204, null); }
  if (p === '/rest/v1/u18_progress') {
    if (!who) return json(401, { message: 'JWT' });
    if (method === 'GET') { const want = u.searchParams.get('user_id').replace('eq.', ''); return json(200, want === who && rows.has(who) ? [rows.get(who)] : []); }
    if (body.user_id !== who) return json(403, { message: 'RLS' });
    rows.set(who, body); return json(201, null);
  }
  return json(404, {});
};
const pendingChange = new Map();
sessionStorage.setItem('u18-cloud-test', JSON.stringify({ url: 'https://test.supabase.co', key: 'anon' }));

const cloud = await import('../public/js/cloud.js');
const auth = await import('../public/js/auth.js');

const devA = new Store(), devB = new Store();
const use = (s) => { globalThis.localStorage = s; };
const prof = (acc) => JSON.parse(localStorage.getItem(`u18-profile:${acc.id}`));
const setProf = (acc, p) => localStorage.setItem(`u18-profile:${acc.id}`, JSON.stringify(p));
const lastCode = (email) => mails.filter((m) => m.email === email).at(-1).code;

test('inscription : email + pseudo + mot de passe, puis code reçu par email', async () => {
  use(devA);
  await assert.rejects(auth.signUp('pas-un-email', 'Alex', 'secret1', 'secret1'), /email invalide/);
  await assert.rejects(auth.signUp('alex@mail.fr', 'Alex', 'secret1', 'autre'), /identiques/);
  await assert.rejects(auth.signUp('alex@mail.fr', 'Alex', '123', '123'), /6 caractères/);
  const r = await auth.signUp('alex@mail.fr', 'Alex', 'secret1', 'secret1');
  assert.equal(r.needCode, true);
  assert.equal(auth.accounts().length, 0); // pas encore de compte tant que le code n'est pas validé
  await assert.rejects(auth.confirmCode('000000'), /Code incorrect/);
  const acc = await auth.confirmCode(lastCode('alex@mail.fr'));
  assert.equal(acc.name, 'Alex'); assert.equal(acc.email, 'alex@mail.fr');
  assert.ok(cloud.cloudLinked(acc));
  setProf(acc, { name: 'Alex', xp: 420, stats: { missions: 3 }, achievements: { a1: 5 }, challengesDone: {}, settings: { speed: 4 }, updatedAt: 10 });
  assert.equal(await cloud.push(acc), true);
});

test('pseudo ou email déjà pris : refusé', async () => {
  use(new Store());
  await assert.rejects(auth.signUp('autre@mail.fr', 'ALEX', 'secret1', 'secret1'), /pseudo est déjà pris/);
  await assert.rejects(auth.signUp('alex@mail.fr', 'Bob', 'secret1', 'secret1'), /déjà un compte/);
});

test('appareil B : connexion avec le PSEUDO, même progression', async () => {
  use(devB);
  const r = await auth.login('alex', 'secret1');
  assert.ok(r.acc); assert.equal(r.acc.email, 'alex@mail.fr');
  await cloud.pull(r.acc);
  assert.equal(prof(r.acc).xp, 420);
});

test('connexion avec l\'EMAIL ; mauvais mot de passe refusé', async () => {
  use(new Store());
  assert.ok((await auth.login('ALEX@mail.fr', 'secret1')).acc);
  use(new Store());
  await assert.rejects(auth.login('alex@mail.fr', 'faux123'), /incorrect/);
  await assert.rejects(auth.login('Alex', 'faux123'), /incorrect/);
});

test('email jamais vérifié : la connexion redemande le code', async () => {
  use(new Store());
  await auth.signUp('sam@mail.fr', 'Sam', 'secret2', 'secret2');
  const r = await auth.login('sam@mail.fr', 'secret2');
  assert.equal(r.needCode, true);
  const acc = await auth.confirmCode(lastCode('sam@mail.fr'));
  assert.equal(acc.name, 'Sam');
});

test('inscription refaite avec le même email et le même pseudo (email pas arrivé) : acceptée', async () => {
  use(new Store());
  await auth.signUp('lea@mail.fr', 'Léa', 'secret3', 'secret3');
  const r = await auth.signUp('lea@mail.fr', 'Léa', 'secret3', 'secret3');
  assert.equal(r.needCode, true);
  const acc = await auth.confirmCode(lastCode('lea@mail.fr'));
  assert.equal(acc.name, 'Léa');
});
test('mot de passe oublié : code par email puis nouveau mot de passe', async () => {
  use(devA);
  const r = await auth.forgotPassword('alex@mail.fr');
  assert.equal(r.needCode, true);
  await assert.rejects(auth.confirmCode(lastCode('alex@mail.fr'), 'neuf12', 'pasPareil'), /identiques/);
  const acc = await auth.confirmCode(lastCode('alex@mail.fr'), 'neuf12', 'neuf12');
  assert.equal(acc.email, 'alex@mail.fr');
  assert.equal(auth.accounts().length, 1); // même compte, pas de doublon
  assert.equal(prof(acc).xp, 420);
  use(new Store());
  assert.ok((await auth.login('Alex', 'neuf12')).acc);
  await assert.rejects(auth.login('Alex', 'secret1'), /incorrect/);
});

test('ancien compte en ligne (pseudo seul) : ajoute son email, garde sa progression et son pseudo', async () => {
  // compte créé avec l'ancienne version : faux email fabriqué à partir du pseudo, déjà vérifié
  const old = cloud.cloudEmail('Vieux');
  users.set(old, { id: 'uid-old', password: 'u18·vieux1', meta: { name: 'Vieux' }, confirmed: true });
  pseudos.set('vieux', 'uid-old');
  rows.set('uid-old', { user_id: 'uid-old', data: { profile: { xp: 999, stats: { missions: 9 } }, missions: [] } });
  const dev = new Store(); use(dev);
  localStorage.setItem('u18-accounts', JSON.stringify([{ id: 'loc1', name: 'Vieux', salt: 's', hash: 'x' }]));
  const r = await auth.login('Vieux', 'vieux1');
  assert.equal(r.needEmail, true);
  assert.deepEqual(await auth.addEmail('vieux@mail.fr'), { needCode: true, email: 'vieux@mail.fr' });
  const acc = await auth.confirmCode(lastCode('vieux@mail.fr'));
  assert.equal(acc.email, 'vieux@mail.fr'); assert.equal(acc.name, 'Vieux');
  assert.equal(acc.id, 'loc1'); // le compte de l'appareil est gardé
  assert.equal(prof(acc).xp, 999); // progression de l'ancien compte récupérée
  assert.notEqual(acc.uid, 'uid-old');
  use(new Store());
  assert.ok((await auth.login('vieux@mail.fr', 'vieux1')).acc);
  assert.ok((await auth.login('Vieux', 'vieux1')).acc);
});

test('ancien compte seulement sur l\'appareil : ajoute son email et part en ligne', async () => {
  use(new Store());
  // compte local d'avant le cloud (empreinte calculée comme le jeu)
  const salt = 'abc';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('local1'), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  const hash = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('u18-accounts', JSON.stringify([{ id: 'loc2', name: 'Alex', salt, hash }]));
  setProf({ id: 'loc2' }, { xp: 50, stats: { missions: 1 } });
  const r = await auth.login('Alex', 'local1'); // « Alex » est pris en ligne par quelqu'un d'autre
  assert.equal(r.needEmail, true);
  await assert.rejects(auth.addEmail('alex2@mail.fr', 'Alex'), /déjà pris/);
  await auth.addEmail('alex2@mail.fr', 'Alex le 2');
  const acc = await auth.confirmCode(lastCode('alex2@mail.fr'));
  assert.equal(acc.id, 'loc2'); assert.equal(acc.name, 'Alex le 2'); assert.equal(acc.email, 'alex2@mail.fr');
  await cloud.push(acc);
  assert.equal(rows.get(acc.uid).data.profile.xp, 50);
});

test('sans Internet : on se connecte quand même avec le compte de l\'appareil', async () => {
  use(devA);
  online = false;
  const r = await auth.login('Alex', 'neuf12');
  assert.ok(r.acc);
  assert.equal(await cloud.pull(r.acc), false);
  assert.equal(cloud.cloudState.status, 'offline');
  await assert.rejects(auth.signUp('x@mail.fr', 'Xavier', 'secret1', 'secret1'), /Pas d'Internet/);
  online = true;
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
  const { acc } = await auth.signUp('loc@mail.fr', 'Local', 'abcdef', 'abcdef');
  assert.equal(cloud.cloudLinked(acc), false);
  assert.ok((await auth.login('Local', 'abcdef')).acc);
  assert.equal(await cloud.pull(acc), false);
});
