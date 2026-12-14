// Synchronisation en ligne : deux « appareils » (deux stockages locaux) et un faux cloud Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';

class Store { constructor() { this.m = new Map(); } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } clear() { this.m.clear(); } }
globalThis.localStorage = new Store();
globalThis.sessionStorage = new Store();
globalThis.window = globalThis.window || { addEventListener() {} };

// ----- faux cloud -----
const users = new Map(); // email -> { id, password, name }
const rows = new Map(); // user_id -> row
const tokens = new Map(); // token -> user id
let online = true, n = 0;
const json = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
const session = (u) => { const a = `acc${++n}`, r = `ref${n}`; tokens.set(a, u.id); tokens.set(r, u.id); return { access_token: a, refresh_token: r, expires_in: 3600, user: { id: u.id, user_metadata: { name: u.name } } }; };
globalThis.fetch = async (url, opt = {}) => {
  if (!online) throw new TypeError('Failed to fetch');
  const u = new URL(url), body = opt.body ? JSON.parse(opt.body) : null;
  const who = tokens.get((opt.headers.Authorization || '').replace('Bearer ', ''));
  if (u.pathname === '/auth/v1/signup') {
    if (users.has(body.email)) return json(422, { error_code: 'user_already_exists', msg: 'User already registered' });
    const usr = { id: `uid-${users.size + 1}`, password: body.password, name: body.data?.name }; users.set(body.email, usr); return json(200, session(usr));
  }
  if (u.pathname === '/auth/v1/token') {
    if (u.searchParams.get('grant_type') === 'password') { const usr = users.get(body.email); if (!usr || usr.password !== body.password) return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); return json(200, session(usr)); }
    const id = tokens.get(body.refresh_token); const usr = [...users.values()].find((x) => x.id === id); return usr ? json(200, session(usr)) : json(400, { error: 'invalid_grant' });
  }
  if (u.pathname === '/rest/v1/u18_progress') {
    if (!who) return json(401, { message: 'JWT' });
    if ((opt.method || 'GET') === 'GET') { const want = u.searchParams.get('user_id').replace('eq.', ''); return json(200, want === who && rows.has(who) ? [rows.get(who)] : []); }
    if (body.user_id !== who) return json(403, { message: 'RLS' }); // chacun ne peut écrire que ses données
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

test('création sur l\'appareil A : le compte est aussi créé en ligne', async () => {
  use(devA);
  const acc = await auth.createAccount('Alex', 'secret1');
  assert.ok(cloud.cloudLinked(acc));
  assert.equal(users.size, 1);
  setProf(acc, { name: 'Alex', xp: 420, stats: { missions: 3 }, achievements: { a1: 5 }, challengesDone: {}, settings: { speed: 4 }, updatedAt: 10 });
  localStorage.setItem(`u18-missions:${acc.id}`, JSON.stringify([{ date: '2026-12-01', num: '1', note: 15 }]));
  assert.equal(await cloud.push(acc), true);
  assert.equal(rows.get('uid-1').data.profile.xp, 420);
});

test('appareil B : même nom + même mot de passe = même progression', async () => {
  use(devB);
  const acc = await auth.login('alex', 'secret1');
  assert.ok(cloud.cloudLinked(acc));
  await cloud.pull(acc);
  assert.equal(prof(acc).xp, 420);
  assert.equal(prof(acc).settings.speed, 4);
  assert.equal(JSON.parse(localStorage.getItem(`u18-missions:${acc.id}`)).length, 1);
  assert.equal(acc.matricule, auth.accounts()[0].matricule);
});

test('mauvais mot de passe ou nom inconnu sur un nouvel appareil : refusé', async () => {
  use(new Store());
  await assert.rejects(auth.login('Alex', 'faux'), /mot de passe incorrect|Aucun compte/i);
  await assert.rejects(auth.login('Personne', 'secret1'), /Aucun compte/);
});

test('nom déjà pris en ligne : impossible de le recréer ailleurs', async () => {
  use(new Store());
  await assert.rejects(auth.createAccount('ALEX', 'autre123'), /déjà pris en ligne/);
});

test('B joue une mission, A récupère sans rien perdre', async () => {
  use(devB);
  const accB = auth.accounts()[0];
  setProf(accB, { ...prof(accB), xp: 600, stats: { missions: 4 }, achievements: { a1: 5, a2: 9 }, updatedAt: 20 });
  localStorage.setItem(`u18-missions:${accB.id}`, JSON.stringify([{ date: '2026-12-02', num: '2', note: 12 }, { date: '2026-12-01', num: '1', note: 15 }]));
  await cloud.push(accB);
  use(devA);
  const accA = auth.accounts()[0];
  await cloud.pull(accA);
  assert.equal(prof(accA).xp, 600);
  assert.deepEqual(Object.keys(prof(accA).achievements).sort(), ['a1', 'a2']);
  assert.equal(JSON.parse(localStorage.getItem(`u18-missions:${accA.id}`)).length, 2);
});

test('sans Internet : on se connecte quand même en local, la synchro attend', async () => {
  use(devA);
  online = false;
  const acc = await auth.login('Alex', 'secret1');
  assert.equal(await cloud.pull(acc), false);
  assert.equal(cloud.cloudState.status, 'offline');
  assert.equal(prof(acc).xp, 600); // la progression locale est toujours là
  online = true;
});

test('création hors ligne : compte local quand même', async () => {
  use(new Store());
  online = false;
  const acc = await auth.createAccount('Sam', 'abcd');
  assert.equal(cloud.cloudLinked(acc), false);
  online = true;
});

test('fusion : on garde la partie la plus avancée', () => {
  const m = cloud.mergeProfiles({ xp: 100, stats: { missions: 1 }, achievements: { x: 3 } }, { xp: 50, stats: { missions: 0 }, achievements: { y: 1 } });
  assert.equal(m.xp, 100);
  assert.deepEqual(Object.keys(m.achievements).sort(), ['x', 'y']);
  assert.equal(cloud.cloudEmail('Élodie B.'), cloud.cloudEmail('élodie b.'));
  assert.match(cloud.cloudEmail('Élodie B.'), /^elodie-b-[0-9a-f]{8}@/);
});

test('sans configuration : le cloud est désactivé (le jeu reste 100 % local)', async () => {
  sessionStorage.setItem('u18-cloud-test', JSON.stringify({ off: true })); // comme un site sans cloud configuré
  assert.equal(cloud.cloudEnabled(), false);
  use(new Store());
  const acc = await auth.createAccount('Local', 'abcd');
  assert.equal(cloud.cloudLinked(acc), false);
  assert.equal(await cloud.pull(acc), false);
});
