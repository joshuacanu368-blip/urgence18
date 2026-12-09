// v2.2 : l'appelant comprend plus de façons de poser les questions, et les fautes de frappe / de dictée.
import test from 'node:test';
import assert from 'node:assert';
import { detectIntents } from '../public/js/dialogue.js';

const cases = [
  ['Quelle est votre urgence ?', 'what'], ['Il s\'est passé quoi ?', 'what'], ['Vous appelez pour quoi ?', 'what'],
  ['Où se trouve la victime ?', 'where'], ['Vous m\'appelez d\'où ?', 'where'],
  ['C\'est un adulte ou un enfant ?', 'age'], ['C\'est un homme ou une femme ?', 'gender'],
  ['Il a des problèmes de cœur ?', 'history'], ['Ça fait longtemps ?', 'since'], ['Ça s\'aggrave ?', 'evolution'],
  ['Il portait quoi ?', 'suspect'], ['il y a combien de blessés', 'count'],
  // fautes
  ['il est concient ?', 'conscious'], ['est ce qu\'il respirr ?', 'breathing'], ['il saine ?', 'bleeding'],
  ['il a des antécédant ?', 'history'], ['quel adrese ?', 'where'], ['ya du sang ?', 'bleeding'],
];
for (const [q, key] of cases) {
  test(q, () => {
    const r = detectIntents(q);
    assert.ok(r.questions.includes(key), `${key} attendu : ${JSON.stringify(r)}`);
  });
}
