// Mode administrateur : le bon code l'active, un mauvais code est refusé, et le choix suit le compte sur tous les appareils.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.window ||= { addEventListener() {} };
globalThis.localStorage ||= mem(); globalThis.sessionStorage ||= mem();
const { checkAdminCode } = await import('../public/js/admin.js');
const { mergeProfiles } = await import('../public/js/cloud.js');

test('le code administrateur : bon code accepté (majuscules / espaces indifférents), mauvais refusé', async () => {
  assert.equal(await checkAdminCode('091010'), true);
  assert.equal(await checkAdminCode(' 09 10 10 '), true);
  assert.equal(await checkAdminCode('CODIS-18-ADMIN'), false);
  assert.equal(await checkAdminCode('91010'), false);
  assert.equal(await checkAdminCode(''), false);
});

test('synchro : le dernier choix (activé ou désactivé) gagne', () => {
  const on = { stats: { missions: 1 }, admin: true, adminAt: 200 };
  const old = { stats: { missions: 50 }, admin: false, adminAt: 100 };
  assert.equal(mergeProfiles(old, on).admin, true); // activé sur le téléphone, même si l'autre appareil a plus de missions
  assert.equal(mergeProfiles({ stats: { missions: 50 } }, { stats: { missions: 1 }, admin: false, adminAt: 300 }).admin, false);
  assert.equal(mergeProfiles({ stats: { missions: 2 } }, { stats: { missions: 1 } }).admin, undefined);
});
