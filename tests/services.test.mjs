// Tests : questions police / SAMU, moyens attendus selon le poste, scénarios de crise
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntents } from '../public/js/dialogue.js';
import { requiredFor, coverage, scenarioPostes } from '../public/js/data/stations.js';
import { SCENARIOS, byId } from '../public/js/data/scenarios.js';
import { QUALIF, BASE_MOYENS } from '../public/js/data/qualif.js';

const cases = [
  ['Est-ce que vous pouvez parler ?', { questions: ['can_talk'] }],
  ['Combien de personnes sont retenues en otage ?', { questions: ['hostages'] }],
  ['Il a une arme ?', { questions: ['weapon'] }],
  ['Vous avez entendu des coups de feu ?', { questions: ['shots'] }],
  ['Il est habillé comment, vous pouvez le décrire ?', { questions: ['suspect'] }],
  ['Il est parti dans quelle direction ?', { questions: ['fled'] }],
  ['Restez caché et ne faites aucun bruit', { advice: ['hide', 'silence'] }],
  ["N'intervenez surtout pas, ne vous interposez pas", { advice: ['no_confront'] }],
  ['Mettez votre téléphone en silencieux', { advice: ['silence'] }],
];
for (const [text, exp] of cases) {
  test(text, () => {
    const r = detectIntents(text);
    for (const k of ['questions', 'advice']) for (const id of exp[k] || []) assert.ok(r[k].includes(id), `${k} devrait contenir ${id} : ${JSON.stringify(r)}`);
  });
}

test('les anciens intents ne sont pas volés', () => {
  assert.ok(detectIntents('Que se passe-t-il ?').questions.includes('what'));
  assert.ok(!detectIntents('Que se passe-t-il ?').questions.includes('suspect'));
  assert.ok(detectIntents('Sortez tout de suite de la maison').advice.includes('evacuate'));
});

test('moyens : alternatives VSAV|AMBU et poste', () => {
  const call = { tpl: byId['agression-rue'] };
  const p112 = requiredFor(call, '112');
  assert.deepEqual(p112.need, { PS: 1, BAC: 1, 'VSAV|AMBU': 1 });
  assert.equal(coverage(p112.need, ['PS', 'PSIG', 'AMBU']).covered, 3); // PSIG vaut une BAC, AMBU vaut le VSAV
  assert.deepEqual(coverage(p112.need, ['GEND']).missing, { BAC: 1, 'VSAV|AMBU': 1 });
  const p17 = requiredFor(call, '17');
  assert.deepEqual(p17.need, { PS: 1, BAC: 1 });
  assert.deepEqual(p17.outside, { 'VSAV|AMBU': 1 });
  const p18 = requiredFor(call, '18');
  assert.deepEqual(p18.need, { 'VSAV|AMBU': 1 }); // au 18 : VSAV ou ambulance (SAMU joignable)
  assert.deepEqual(p18.outside, { PS: 1, BAC: 1 });
});

test('chaque scénario est cohérent (qualification, moyens, postes)', () => {
  for (const s of SCENARIOS) {
    for (const [d, c, m] of s.accept || [[s.domaine, s.categorie, s.motif]]) assert.ok(QUALIF[d]?.[c]?.includes(m), `${s.id} : qualification inconnue ${d} › ${c} › ${m}`);
    assert.ok(BASE_MOYENS[s.motif], `${s.id} : pas de moyens de base pour ${s.motif}`);
    assert.ok(scenarioPostes(s).length, s.id);
    for (const w of s.wave || []) assert.ok(byId[w.tpl]?.hidden, `${s.id} : vague ${w.tpl} introuvable`);
    const v = s.setup ? s.setup() : {};
    assert.ok(typeof v === 'object', s.id);
  }
  for (const p of ['112', '18', '17', '15']) assert.ok(SCENARIOS.filter((s) => !s.hidden && scenarioPostes(s).includes(p)).length >= 3, `poste ${p} : trop peu de scénarios`);
});
