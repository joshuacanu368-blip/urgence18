// v2.6 : plus de missions, et des variantes (même type d'appel, histoire différente).
import test from 'node:test';
import assert from 'node:assert';
import { SCENARIOS } from '../public/js/data/scenarios.js';

test('au moins 55 missions', () => assert.ok(SCENARIOS.length >= 55, `${SCENARIOS.length}`));
test('les variantes ont chacune un nom unique et une histoire', () => {
  for (const s of SCENARIOS.filter((x) => x.variants)) {
    const ids = s.variants.map((v) => v.vid);
    assert.equal(new Set(ids).size, ids.length, s.id);
    assert.ok(ids.length >= 2, `${s.id} : au moins 2 variantes`);
    for (const v of s.variants) assert.ok(v.intro || v.facts || v.setup, `${s.id}/${v.vid} : variante vide`);
  }
});
test('plusieurs missions avec des enfants', () => assert.ok(SCENARIOS.filter((s) => /enfant/i.test(s.titre)).length >= 4));
