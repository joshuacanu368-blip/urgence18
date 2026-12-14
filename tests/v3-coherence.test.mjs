// V3 : l'appelant ne se contredit plus (« c'est mon mari » puis « je ne connais pas la personne »)
// et le cadeau du calendrier se récupère d'un clic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answer, relationOf } from '../v3/js/dialogue.js';
import { claimDay, claimedToday } from '../v3/js/calendar.js';
import { mergeProfiles } from '../v3/js/cloud.js';

const call = (said, facts = {}) => ({
  tpl: { facts }, v: { il: 'il' }, caller: { profile: 'femme', prenom: 'Sophie', nom: 'Roche', phone: '06 39 98 00 00' },
  transcript: said.map((text) => ({ who: 'caller', text })), loc: { voie: 'rue des Lilas', commune: 'Villeneuve', numero: '3' }, locMode: 'exact', locDetails: {}, flags: {}, counters: { interruptions: 0, greet: 0, reassure: 0, repeats: 0, panicBlocks: 0 },
  advice: new Set(), adviceTimes: {}, activeEvents: [], asked: {}, revealed: new Set(), lastAnswer: {}, lastVariant: {}, stress: 20, turns: 0,
});

test('elle a parlé de son mari : elle ne dit plus qu\'elle ne le connaît pas', () => {
  const c = call(['Allô ! Mon mari vient de tomber dans la cuisine, il ne répond plus !'], { history: 'Je ne connais pas cette personne.' });
  assert.equal(relationOf(c).text, 'mon mari');
  const who = answer(c, 'Qui est la victime ?').text;
  assert.match(who, /mon mari/i);
  assert.doesNotMatch(who, /connais pas/i);
  const name = answer(c, 'Comment s\'appelle-t-il ?').text;
  assert.doesNotMatch(name, /connais pas/i);
  assert.match(name, /Roche/); // même nom de famille que sa femme
  const hist = answer(c, 'Est-ce qu\'il a des antécédents médicaux ?').text;
  assert.doesNotMatch(hist, /connais pas/i);
});

test('une passante qui ne connaît pas la victime peut toujours le dire', () => {
  const c = call(['Allô, il y a quelqu\'un par terre dans la rue !'], { history: 'Aucune idée, je le connais pas.' });
  assert.equal(relationOf(c), null);
  assert.match(answer(c, 'Est-ce qu\'il a des antécédents médicaux ?').text, /connais pas/i);
});

test('cadeau du calendrier : un clic le donne, une seule fois par jour', () => {
  const p = { money: 1000 };
  assert.ok(claimDay(p).length);
  assert.equal(p.money, 1200);
  assert.ok(claimedToday(p));
  assert.equal(claimDay(p).length, 0);
});

test('fusion en ligne : le calendrier le plus avancé est gardé', () => {
  const a = { stats: { missions: 10 }, cal: { n: 2, last: '2026-12-14' }, vouchers: {} };
  const b = { stats: { missions: 3 }, cal: { n: 5, last: '2026-12-15' }, vouchers: { engin: 1 }, titles: {} };
  const m = mergeProfiles(a, b);
  assert.equal(m.cal.n, 5);
  assert.equal(m.vouchers.engin, 1);
  assert.equal(m.stats.missions, 10);
});
