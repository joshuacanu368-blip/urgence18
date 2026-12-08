// Tests : les scénarios police / gendarmerie (vigile, vol à l'arraché, rôdeur…) sont complets et jouables
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS } from '../public/js/data/scenarios.js';
import { VEHICLE_TYPES, scenarioPostes } from '../public/js/data/stations.js';
import { ADVICE_LABELS, detectIntents } from '../public/js/dialogue.js';

test('questions de flagrant délit comprises', () => {
  for (const q of ['Il est toujours avec vous ?', 'Elle est encore là ?', 'Vous le retenez toujours ?'])
    assert.ok(detectIntents(q).questions.includes('still_there'), q);
  for (const q of ['Vous êtes blessée ?', 'Vous avez mal quelque part ?'])
    assert.ok(detectIntents(q).questions.includes('pain'), q);
  for (const q of ['Il est parti dans quelle direction ?', 'Ils se sont enfuis par où ?'])
    assert.deepEqual(detectIntents(q).questions, ['fled'], q);
  // sur la route, « quelle direction » reste la question du sens de circulation
  assert.ok(detectIntents('Vous alliez dans quelle direction ?').questions.includes('road'));
});

const GENERIC = new Set(['where', 'commune', 'cp', 'number', 'street', 'signs', 'road', 'floor', 'access', 'building', 'gps', 'callback', 'name']);
const police = SCENARIOS.filter((s) => s.domaine === 'Police / gendarmerie' && !s.hidden);

test('assez de scénarios police variés', () => {
  assert.ok(police.length >= 15, `seulement ${police.length} scénarios police`);
  assert.ok(new Set(police.map((s) => s.motif)).size >= 12, 'trop peu de motifs différents');
  for (const s of police) assert.ok(scenarioPostes(s).includes('17'), `${s.id} n'arrive pas au 17`);
});

test('chaque scénario police répond à ses questions clés, sans erreur', () => {
  for (const s of police) {
    for (const k of s.key) assert.ok(GENERIC.has(k) || s.facts[k] != null, `${s.id} : pas de réponse pour « ${k} »`);
    for (const k of Object.keys(s.moyens.required || {}).concat(Object.keys(s.moyens.optional || {})))
      for (const t of k.split('|')) assert.ok(VEHICLE_TYPES[t], `${s.id} : engin inconnu ${t}`);
    for (const a of [...s.advice.expected, ...s.advice.good]) assert.ok(ADVICE_LABELS[a], `${s.id} : conseil inconnu ${a}`);
    for (const ev of s.events || []) for (const a of ev.need || []) assert.ok(ADVICE_LABELS[a], `${s.id} : conseil inconnu ${a}`);
    // on « joue » chaque réponse avec un appel fictif, avant et après les événements
    for (const flags of [{}, Object.assign({}, ...(s.events || []).map((e) => e.flags || {}))]) {
      const v = { il: 'il', Il: 'Il', le: 'le', e: '', ce: '', victimeNom: 'Léa Martin', ...(s.setup ? s.setup() : {}) };
      const c = { v, flags, advice: new Set(), caller: { age: 80, gender: 'f' }, hasType: () => false };
      for (const [k, f] of Object.entries(s.facts)) {
        const txt = typeof f === 'function' ? f(c) : f;
        assert.equal(typeof txt, 'string', `${s.id}.${k}`);
        assert.ok(!/undefined|NaN/.test(txt), `${s.id}.${k} : ${txt}`);
      }
      const b = typeof s.bilan === 'function' ? s.bilan(c) : s.bilan;
      assert.ok(b && !/undefined/.test(b), `${s.id} : bilan`);
    }
  }
});
