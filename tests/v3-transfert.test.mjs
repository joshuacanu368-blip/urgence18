// V3 : transfert d'appel vers le bon centre, fiche qui prend le type de la nature choisie,
// douleur de 0 à 10 comprise par l'appelant.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {};
globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, baseURI: 'https://exemple.fr/v3/' };

const { answer, detectIntents } = await import('../v3/js/dialogue.js');
const { transferTargets, canTransfer, transferRight } = await import('../v3/js/game.js');
const { evaluate } = await import('../v3/js/scoring.js');
const { ficheTypeFor } = await import('../v3/js/ticket.js');
const { audioState } = await import('../v3/js/audio.js'); audioState.muted = true;

const call = (facts = {}, v = { il: 'il', Il: 'Il', le: 'le', e: '' }) => ({
  tpl: { facts, domaine: 'Secours à personne' }, v, caller: { profile: 'calme', prenom: 'Luc', nom: 'Roux', phone: '06 00 00 00 00' },
  transcript: [], loc: { voie: 'rue des Lilas', commune: 'Arles', numero: '3' }, locMode: 'exact', locDetails: {}, flags: {},
  counters: { interruptions: 0, greet: 0, reassure: 0, repeats: 0, panicBlocks: 0, misunderstood: 0 },
  advice: new Set(), adviceTimes: {}, activeEvents: [], asked: {}, revealed: new Set(), lastAnswer: {}, lastVariant: {}, stress: 20, turns: 0,
});

test('douleur de 0 à 10 : la question est comprise, sous toutes ses formes', () => {
  for (const q of ['Sur une échelle de 0 à 10, il a mal à combien ?', 'De zéro à dix, vous avez mal comment ?', 'Vous pouvez évaluer sa douleur ?',
    'Entre 1 et 10, votre douleur ?', 'Combien sur 10 la douleur ?', 'Notez votre douleur de 1 à 10.']) {
    assert.ok(detectIntents(q).questions.includes('painscale'), q);
  }
  assert.ok(!detectIntents('Il est à quel étage ?').questions.includes('painscale'));
});

test('douleur de 0 à 10 : l\'appelant répond par un chiffre cohérent', () => {
  const fort = call({ pain: 'Il a très mal à la poitrine, ça le serre.' });
  const r = answer(fort, 'Sur une échelle de 0 à 10, il a mal à combien ?').text;
  const n = +r.match(/\b(10|\d)\b/)[1];
  assert.ok(n >= 8 && n <= 10, r);
  assert.ok(fort.revealed.has('painscale'));
  assert.match(answer(fort, 'Et de 0 à 10, toujours pareil ?').text, new RegExp(`\\b${n}\\b`)); // même chiffre à chaque fois
  const leger = call({ pain: 'Non, il n\'a pas mal, il ne se plaint de rien.' });
  const m = +answer(leger, 'Sa douleur de 0 à 10 ?').text.match(/\b(10|\d)\b/)[1];
  assert.ok(m <= 2);
  const moi = call({ pain: 'J\'ai mal au genou.' }, {}); // l'appelant est la victime
  assert.match(answer(moi, 'Sur 10, vous avez mal comment ?').text, /\b([5-7])\b/);
  const ko = call({ conscious: 'Non, il ne répond plus, il est inconscient.' });
  assert.match(answer(ko, 'Sa douleur de 0 à 10 ?').text, /ne peut pas|ne réagit/i);
});

test('fiche : le type suit la nature choisie, sans avoir à le choisir', () => {
  assert.equal(ficheTypeFor({ domaine: 'Police / gendarmerie' }, '18'), 'police');
  assert.equal(ficheTypeFor({ domaine: 'Incendie' }, '17'), 'pompiers');
  assert.equal(ficheTypeFor({ domaine: 'Aide médicale urgente' }, '18'), 'secours');
  assert.equal(ficheTypeFor({ domaine: 'Secours à personne' }, '15'), 'secours');
  assert.equal(ficheTypeFor({ domaine: 'Secours à personne' }, '18'), 'pompiers');
  assert.equal(ficheTypeFor({ domaine: '' }, '17'), 'police'); // rien choisi : le type du poste
  assert.equal(ficheTypeFor({ domaine: '' }, '112'), 'pompiers');
});

const tCall = (poste, domaine, to) => ({
  id: 'x', num: '1', poste, status: 'active', tpl: { domaine, titre: 'Essai', id: 'essai', difficulte: 1 }, caller: { profileLabel: 'calme' },
  firstRingAt: 0, pickupAt: 5000, endAt: 40000, closedAt: 41000, counters: { missed: 0, repeats: 0, silences: 0, greet: 1 }, engaged: [], loc: { label: 'Arles' },
  transferred: to ? { to, at: 35000, right: undefined } : null,
});

test('transfert : seulement aux postes 15, 17, 18, vers les deux autres centres', () => {
  assert.deepEqual(transferTargets(tCall('112', 'Incendie')), []);
  assert.deepEqual(transferTargets(tCall('17', 'Incendie')), ['18', '15']);
  assert.ok(canTransfer({ ...tCall('18', 'Police / gendarmerie'), closedAt: 0 }));
  assert.ok(!canTransfer({ ...tCall('18', 'Incendie'), status: 'ended' }));
});

test('transfert : bon centre bien noté, appel pour nous pénalisé', () => {
  assert.ok(transferRight(tCall('17', 'Incendie'), '18'));
  assert.ok(!transferRight(tCall('17', 'Incendie'), '15'));
  assert.ok(!transferRight(tCall('18', 'Incendie'), '17'));
  const good = tCall('17', 'Incendie', '18'); good.transferred.right = transferRight(good, '18');
  const r = evaluate(good);
  assert.equal(r.crit.length, 10);
  assert.ok(r.note >= 18, `note ${r.note}`);
  assert.ok(r.good.some((x) => /transféré/.test(x)));
  const bad = tCall('18', 'Incendie', '17'); bad.transferred.right = transferRight(bad, '17');
  const b = evaluate(bad);
  assert.ok(b.note <= 5, `note ${b.note}`);
  assert.ok(b.errors.some((x) => /relevait de votre centre/.test(x)));
  const wrong = tCall('17', 'Incendie', '15'); wrong.transferred.right = transferRight(wrong, '15');
  assert.ok(evaluate(wrong).errors.some((x) => /il fallait transférer aux pompiers/.test(x)));
});
