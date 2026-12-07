// Tests automatiques du moteur de compréhension (node --test tests/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntents } from '../public/js/dialogue.js';

const cases = [
  ['Bonjour, que se passe-t-il ?', { questions: ['what'], social: ['greet'] }],
  ['Vous êtes où exactement ?', { questions: ['where'] }],
  ['Pouvez-vous regarder les panneaux autour de vous ?', { questions: ['signs'] }],
  ["Est-ce qu'il respire ?", { questions: ['breathing'] }],
  ['Mettez-le en PLS et restez en ligne', { advice: ['pls', 'stay_line'] }],
  ['Ne le bougez pas. Il a quel âge ?', { advice: ['no_move'], questions: ['age'] }],
  ['Ne sortez pas, fermez la porte et mettez des serviettes mouillées', { advice: ['stay_inside', 'door', 'wet_towel'], notAdvice: ['evacuate'] }],
  ['Quel est votre numéro de téléphone ?', { questions: ['callback'], notQuestions: ['number'] }],
  ['calmez-vous madame, les secours arrivent', { social: ['reassure'], advice: ['help_coming'] }],
  ['il y a combien de blessés', { questions: ['count'] }],
  ['adresse ?', { questions: ['where'] }],
  ['Vous êtes en sécurité ?', { questions: ['safe'], notAdvice: ['secure'] }],
  ["Surtout ne jetez pas d'eau, mettez un couvercle", { advice: ['no_water', 'lid'] }],
  ['quel étage et le digicode', { questions: ['floor', 'access'] }],
  ["Est-ce qu'il est conscient, il vous répond ?", { questions: ['conscious'] }],
  ['On va faire un massage cardiaque, mettez vos mains au milieu de la poitrine', { advice: ['cpr'] }],
  ['Sortez tout de suite de la maison', { advice: ['evacuate'] }],
  ['Dans quelle commune ?', { questions: ['commune'] }],
  ['Quel est le code postal', { questions: ['cp'] }],
];

for (const [text, exp] of cases) {
  test(text, () => {
    const r = detectIntents(text);
    for (const k of ['questions', 'advice', 'social']) for (const id of exp[k] || []) assert.ok(r[k].includes(id), `${k} devrait contenir ${id} : ${JSON.stringify(r)}`);
    for (const id of exp.notAdvice || []) assert.ok(!r.advice.includes(id), `advice ne devrait pas contenir ${id} : ${JSON.stringify(r)}`);
    for (const id of exp.notQuestions || []) assert.ok(!r.questions.includes(id), `questions ne devrait pas contenir ${id} : ${JSON.stringify(r)}`);
  });
}
