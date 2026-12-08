// L'appelant doit comprendre les tournures courantes de l'opérateur
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIntents } from '../public/js/dialogue.js';

const CASES = {
  "Qu'est-ce qui vous arrive ?": 'what', 'Vous appelez pour quelle raison ?': 'what', "Comment c'est arrivé ?": 'what',
  'Vous habitez où ?': 'where', 'Il a des problèmes de santé ?': 'history', 'Vous êtes combien ?': 'count',
  "Il y a quelqu'un d'autre avec vous ?": 'count', "C'est quelqu'un de votre famille ?": 'who', "C'est votre mari ?": 'who',
  'Il transpire ?': 'color', 'Il a de la fièvre ?': 'symptoms', 'Il est tout blanc ?': 'color', 'Il ressemble à quoi ?': 'suspect',
  'Il respire ?': 'breathing', 'Il est réveillé ?': 'conscious', 'Il a quel âge ?': 'age', 'Vous êtes à quel étage ?': 'floor',
};
const ADVICE = { 'Je vous envoie les pompiers': 'help_coming', 'Les secours arrivent': 'help_coming', "J'ai envoyé une ambulance": 'help_coming', 'Mettez-le sur le côté': 'pls' };

test('questions courantes comprises', () => {
  for (const [q, key] of Object.entries(CASES)) assert.ok(detectIntents(q).questions.includes(key), `« ${q} » devrait être compris comme ${key} (obtenu : ${JSON.stringify(detectIntents(q))})`);
});
test('consignes courantes comprises', () => {
  for (const [q, key] of Object.entries(ADVICE)) assert.ok(detectIntents(q).advice.includes(key), `« ${q} » devrait être compris comme ${key}`);
});
