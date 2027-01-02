// Archives : la main courante survit aux mises à jour, s'efface seule au bout de 10 ans ; l'historique radio peut être supprimé
import test from 'node:test';
import assert from 'node:assert/strict';
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
store['u3-session'] = JSON.stringify({ id: 'a1' });
const A = await import('../v3/js/archive.js');

test('main courante : gardée par compte, purgée après 10 ans, jamais supprimable à la main', () => {
  const now = Date.now();
  A.logMainCourante('info', 'Affaire 012 clôturée', now - 11 * 365 * 24 * 3600e3);
  A.logMainCourante('info', 'VSAV 1 sur les lieux', now - 2 * 365 * 24 * 3600e3);
  A.logMainCourante('warn', 'Renfort demandé', now);
  const mc = A.mainCourante(now);
  assert.deepEqual(mc.map((e) => e.text), ['VSAV 1 sur les lieux', 'Renfort demandé']);
  assert.ok(store['u3-mc:a1']);
  assert.equal(typeof A.clearMainCourante, 'undefined');
});

test('historique radio : gardé puis supprimable', () => {
  A.logRadio({ t: Date.now(), from: 'VSAV 1 ARL', text: 'Sur les lieux.', ch: 3, callNum: '2027-000012' });
  A.logRadio({ t: Date.now(), from: 'CTA', text: 'Bien reçu.', mine: true });
  assert.equal(A.radioHistory().length, 2);
  A.clearRadioHistory();
  assert.equal(A.radioHistory().length, 0);
  assert.equal(A.mainCourante().length, 2); // la main courante reste
});