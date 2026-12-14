// v2.13 : plus de 100 nouvelles missions, et l'hélicoptère sort plus souvent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS_MORE } from '../public/js/data/scenarios-more.js';
import { SCENARIOS } from '../public/js/data/scenarios.js';
import { fill } from '../public/js/util.js';

const variantsOf = (s) => (s.variants?.length ? s.variants.map((v) => ({ ...s, ...v, facts: { ...s.facts, ...(v.facts || {}) } })) : [s]);

test('plus de 100 nouvelles missions, toutes avec un titre différent', () => {
  const all = SCENARIOS_MORE.flatMap(variantsOf);
  assert.ok(all.length >= 100, `seulement ${all.length}`);
  const titres = all.map((m) => m.titre);
  assert.equal(new Set(titres).size, titres.length, 'deux missions ont le même titre');
  const ids = SCENARIOS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'identifiant de mission en double');
});

test('chaque histoire se lit sans trou ({…} non remplacé)', () => {
  const fakeCall = { flags: {}, advice: new Set(), hasType: () => false };
  for (const m of SCENARIOS_MORE.flatMap(variantsOf)) {
    const v = m.setup ? m.setup() : {};
    const texts = [...(m.intro || []), ...Object.values(m.facts).map((f) => (typeof f === 'function' ? f({ ...fakeCall, v }) : f)), ...(m.events || []).map((e) => e.say || e.radio)];
    for (const t of texts.filter((x) => typeof x === 'string')) assert.doesNotMatch(fill(t, v), /\{/, `${m.id} : « ${t} »`);
  }
});

test('l\'hélicoptère sert dans au moins 30 des nouvelles missions', () => {
  const heli = SCENARIOS_MORE.filter((s) => s.moyens.required?.HELI || s.moyens.optional?.HELI || s.events.some((e) => e.renfort?.HELI));
  assert.ok(heli.flatMap(variantsOf).length >= 30);
});
