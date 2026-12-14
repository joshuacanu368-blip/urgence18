// L'appelant comprend les phrases courantes de l'opérateur, y compris dictées au téléphone sans apostrophes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIntents } from '../public/js/dialogue.js';

const CASES = [
  ['qu est ce qui se passe', 'what'], ['c est quoi le problème', 'what'], ['qu est-ce qu il a', 'what'], ['il a quoi', 'what'], ['c est grave', 'what'],
  ['ça s est passé comment', 'what'], ['c est où', 'where'], ['où vous trouvez vous', 'where'], ['dans quelle pièce', 'floor'],
  ['il s est fait mal', 'pain'], ['quelqu un est blessé', 'pain'], ['vous allez bien', 'pain'], ['c est qui pour vous', 'who'], ['vous êtes de la famille', 'who'],
  ['c est arrivé quand', 'since'], ['il y a quelqu un à l intérieur', 'inside'], ['les gens sont sortis', 'inside'], ['il y a quelqu un avec vous', 'with'],
  ['monsieur vous m entendez', 'conscious'], ['il bouge encore', 'conscious'], ['il est tombé dans les pommes', 'conscious'],
  ['comment va la victime', 'evolution'], ['il a déjà eu ça', 'history'], ['il a mangé quelque chose', 'danger'], ['vous êtes dehors', 'safe'],
  ['est ce que la personne respire', 'breathing'], ['d accord et il respire', 'breathing'], ['ok est-ce qu il saigne', 'bleeding'],
];
const ADVICE = [
  ['commencez le massage', 'cpr'], ['ne bougez pas', 'stay_still'], ['tenez sa tête', 'no_move'], ['rincez à l eau froide', 'cool'],
  ['attendez les pompiers dehors', 'open_access'], ['ils seront là dans 10 minutes', 'help_coming'], ['ne retirez pas le couteau', 'no_approach'],
  ['posez votre oreille près de sa bouche', 'breath_check'], ['ne le bougez pas', 'no_move'],
];

test('questions courantes (dictée sans apostrophes)', () => {
  for (const [p, k] of CASES) assert.ok(detectIntents(p).questions.includes(k), `« ${p} » → ${k} (reçu ${JSON.stringify(detectIntents(p))})`);
});
test('consignes courantes', () => {
  for (const [p, k] of ADVICE) assert.ok(detectIntents(p).advice.includes(k), `« ${p} » → ${k} (reçu ${JSON.stringify(detectIntents(p))})`);
});
test('« tout va bien se passer » / « respirez » rassurent, sans être une question', () => {
  for (const p of ['tout va bien se passer', 'respirez']) { const f = detectIntents(p); assert.ok(f.social.includes('reassure')); assert.equal(f.questions.length, 0); }
});
